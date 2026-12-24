package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/** M25 receiving-facility handover with patient-transfer proofs, trip timeline and dispatch board. Real PostgreSQL, restricted runtime role, synthetic data. */
final class TransportHandoverPgTest {
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),maker=UUID.randomUUID(),dispatcher=UUID.randomUUID(),driver=UUID.randomUUID(),issuer=UUID.randomUUID();
 private void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private DataSource shared;
 private DataSource ds(){if(shared==null)shared=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));return shared;}
 private OperationsStore store(){DataSource d=ds();return new OperationsStore(new JdbcTemplate(d),JsonMapper.builder().build(),new DataSourceTransactionManager(d),"medicuria_operations_runtime");}
 private OperationWorkflow.Actor act(UUID who,UUID c,UUID f,String...p){return new OperationWorkflow.Actor(who,c,f,Set.of(p));}
 private OperationWorkflow.Actor maker(){return act(maker,cell,facility,"m25:create");}
 private OperationWorkflow.Actor dispatch(){return act(dispatcher,cell,facility,"m25:assign","m25:dispatch","m25:arrive","m25:handover","m25:complete","m25:read");}
 private OperationWorkflow.Item next(OperationsStore s,OperationWorkflow.Item i,String action,Map<String,Object> f){
  return s.transition(dispatch(),"M25",i.id(),new OperationsApi.TransitionItem(action,i.version(),f,UUID.randomUUID()));
 }
 private void evidence(UUID item,String action,long version,String kind,String ref){
  admin().update("INSERT INTO medicuria_operations.external_evidence(evidence_id,cell_id,facility_id,item_id,for_action,expected_version,evidence_kind,external_ref,issuer_ref,approver_id,valid_from,valid_until,digest_sha256) "+
   "VALUES(?,?,?,?,?,?,?,?,'external-synthetic',?,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 hour',repeat('b',64))",UUID.randomUUID(),cell,facility,item,action,version,kind,ref,issuer);
 }
 private UUID proof(UUID trip,String kind,long version,String ref,UUID approver,String from,String until){
  UUID id=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.transport_transfer_proofs(proof_id,cell_id,facility_id,trip_ref,proof_kind,expected_version,external_ref,issuer_ref,approver_id,valid_from,valid_until,digest_sha256) "+
   "VALUES(?,?,?,?,?,?,?,'consent-system-synthetic',?,clock_timestamp()+?::interval,clock_timestamp()+?::interval,repeat('c',64))",id,cell,facility,trip,kind,version,ref,approver,from,until);
  return id;
 }
 private String code(Runnable r){try{r.run();return "NO_ERROR";}catch(WorkflowViolation v){return v.getMessage();}}
 /** A trip at ARRIVED (version 4) with handover evidence already issued; kind is the ASSIGN-time declaration (null = undeclared). */
 private OperationWorkflow.Item arrivedTrip(OperationsStore s,String declared){
  var vehicle=s.create(maker(),"M25",new OperationsApi.NewItem("VEHICLE",Map.of("title","Ambulance","plate","LT-"+UUID.randomUUID().toString().substring(0,6),"vehicleType","ambulance","inspectionRef","VEH-CERT"),UUID.randomUUID()));
  evidence(vehicle.id(),"QUALIFY_VEHICLE",1,"vehicle_driver_qualified","VEH-CERT");
  vehicle=next(s,vehicle,"QUALIFY_VEHICLE",Map.of());
  admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,ARRAY['m25:respond']::text[],true,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 hour',clock_timestamp()+interval '2 hours',?,'synthetic-roster') ON CONFLICT DO NOTHING",cell,facility,driver,issuer);
  Map<String,Object> f=new LinkedHashMap<>(Map.of("title","Interfacility transfer","vehicleRef",vehicle.id().toString(),"driverRef",driver.toString(),"originRef","FAC-A","destinationRef","FAC-B","handoverRef","HAND-1"));
  if(declared!=null)f.put("transferKind",declared);
  var trip=s.create(maker(),"M25",new OperationsApi.NewItem("TRIP",f,UUID.randomUUID()));
  evidence(trip.id(),"ASSIGN",1,"vehicle_driver_qualified",vehicle.id().toString());
  trip=next(s,trip,"ASSIGN",Map.of());
  evidence(trip.id(),"DISPATCH",2,"vehicle_driver_qualified",vehicle.id().toString());
  trip=next(s,trip,"DISPATCH",Map.of());
  trip=next(s,trip,"ARRIVE",Map.of());
  evidence(trip.id(),"HANDOVER",4,"transport_handover","HAND-1");
  assertEquals(4,trip.version());
  return trip;
 }

 @Test void patientTripCannotBeHandedOverWithoutBothCurrentIndependentProofs(){
  ready();setting("1");var s=store();var t=arrivedTrip(s,"PATIENT");var trip=t;                                           // the check is off by default: switched on
  assertEquals("patient_transfer_consent_required",code(()->next(s,trip,"HANDOVER",Map.of())));                               // no consentRef at all
  Map<String,Object> refs=Map.of("consentRef","CONSENT-1","receivingFacilityRef","RECV-1");
  assertEquals("patient_transfer_consent_required",code(()->next(s,trip,"HANDOVER",refs)));                                    // refs but no proof
  proof(t.id(),"PATIENT_TRANSFER_CONSENT",4,"CONSENT-1",issuer,"-1 minute","1 hour");
  assertEquals("receiving_facility_acceptance_required",code(()->next(s,trip,"HANDOVER",refs)));                               // consent only
  UUID selfApproved=proof(t.id(),"RECEIVING_FACILITY_ACCEPTANCE",4,"RECV-S",dispatcher,"-1 minute","1 hour");                   // approver = the actor doing the handover
  assertEquals("receiving_facility_acceptance_required",code(()->next(s,trip,"HANDOVER",Map.of("consentRef","CONSENT-1","receivingFacilityRef","RECV-S"))));
  proof(t.id(),"RECEIVING_FACILITY_ACCEPTANCE",3,"RECV-2",issuer,"-1 minute","1 hour");                                         // wrong version and wrong reference
  assertEquals("receiving_facility_acceptance_required",code(()->next(s,trip,"HANDOVER",Map.of("consentRef","CONSENT-1","receivingFacilityRef","RECV-2"))));
  UUID expired=proof(t.id(),"RECEIVING_FACILITY_ACCEPTANCE",4,"RECV-3",issuer,"-2 hours","-1 hour");
  assertEquals("receiving_facility_acceptance_required",code(()->next(s,trip,"HANDOVER",Map.of("consentRef","CONSENT-1","receivingFacilityRef","RECV-3"))));
  UUID good=proof(t.id(),"RECEIVING_FACILITY_ACCEPTANCE",4,"RECV-1",issuer,"-1 minute","1 hour");
  admin().update("UPDATE medicuria_operations.transport_transfer_proofs SET revoked_at=clock_timestamp() WHERE proof_id=?",good);   // consent / acceptance withdrawn
  assertEquals("receiving_facility_acceptance_required",code(()->next(s,trip,"HANDOVER",refs)));
  admin().update("UPDATE medicuria_operations.transport_transfer_proofs SET revoked_at=NULL WHERE proof_id=?",good);
  assertEquals("stale_version",code(()->s.transition(dispatch(),"M25",trip.id(),new OperationsApi.TransitionItem("HANDOVER",3,refs,UUID.randomUUID()))));   // stale version
  var done=next(s,trip,"HANDOVER",refs);
  assertEquals("HANDED_OVER",done.status());
  assertEquals("HANDED_OVER",admin().queryForObject("SELECT state FROM medicuria_operations.transport_assignments WHERE item_id=?",String.class,t.id()));
  assertNotNull(selfApproved);assertNotNull(expired);
 }
 /** V1329: the check is a setting. Off (the default), the crew hands over alone and the trip keeps the stamp; on, the service and the database refuse. */
 @Test void theHandoverCheckIsASettingStampedOnTheTripAndReadByTheDatabase(){
  ready();var s=store();setting("0");var first=arrivedTrip(s,"PATIENT");
  assertEquals("HANDED_OVER",next(s,first,"HANDOVER",Map.of()).status());
  assertEquals(false,admin().queryForObject("SELECT handover_check_required FROM medicuria_operations.transport_assignments WHERE item_id=?",Boolean.class,first.id()));
  assertThrows(DataAccessException.class,()->admin().update("UPDATE medicuria_operations.transport_assignments SET handover_check_required=true WHERE item_id=?",first.id()));
  setting("1");
  try{
   var trip=arrivedTrip(s,"PATIENT");
   for(String stamp:List.of("false","true","NULL"))
    assertThrows(DataAccessException.class,()->admin().update("UPDATE medicuria_operations.transport_assignments SET state='HANDED_OVER',handover_check_required="+stamp+" WHERE item_id=?",trip.id()));
   assertEquals("patient_transfer_consent_required",code(()->next(s,trip,"HANDOVER",Map.of())));
   assertEquals(false,admin().queryForObject("SELECT handover_check_required FROM medicuria_operations.transport_assignments WHERE item_id=?",Boolean.class,first.id()));   // the earlier trip keeps its stamp
  }finally{setting("0");}
 }
 private void setting(String value){
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M25','transport_handover_check',?::jsonb,?) "+
   "ON CONFLICT(cell_id,facility_id,module_id,setting_key) DO UPDATE SET value=EXCLUDED.value,version=facility_settings.version+1",cell,facility,value,issuer);
 }
 @Test void declaringNonPatientAfterAssignDoesNotWaiveProofsAndKindIsImmutable(){
  ready();setting("1");var s=store();var t=arrivedTrip(s,null);var trip=t;                                                                  // undeclared => PATIENT
  assertEquals("PATIENT",admin().queryForObject("SELECT transfer_kind FROM medicuria_operations.transport_assignments WHERE item_id=?",String.class,t.id()));
  assertEquals("patient_transfer_consent_required",code(()->next(s,trip,"HANDOVER",Map.of("transferKind","NON_PATIENT"))));
  assertThrows(DataAccessException.class,()->admin().update("UPDATE medicuria_operations.transport_assignments SET transfer_kind='NON_PATIENT' WHERE item_id=?",t.id()));
  var np=arrivedTrip(s,"NON_PATIENT");
  assertEquals("HANDED_OVER",next(s,np,"HANDOVER",Map.of()).status());                                                          // declared at ASSIGN: only the ordinary handover evidence
 }
 @Test void runtimeRoleCannotIssueProofsAndProofsAreScopedByRls(){
  ready();var s=store();var t=arrivedTrip(s,"PATIENT");
  assertThrows(DataAccessException.class,()->new JdbcTemplate(ds()).update("INSERT INTO medicuria_operations.transport_transfer_proofs(proof_id,cell_id,facility_id,trip_ref,proof_kind,expected_version,external_ref,issuer_ref,approver_id,valid_from,valid_until,digest_sha256) "+
   "VALUES(?,?,?,?,'PATIENT_TRANSFER_CONSENT',4,'X','Y',?,clock_timestamp(),clock_timestamp()+interval '1 hour',repeat('d',64))",UUID.randomUUID(),cell,facility,t.id(),issuer));
  proof(t.id(),"PATIENT_TRANSFER_CONSENT",4,"CONSENT-9",issuer,"-1 minute","1 hour");
  // an actor from another facility sees neither the trip nor its timeline
  var foreign=act(UUID.randomUUID(),cell,UUID.randomUUID(),"m25:read","m25:handover");
  var board=new TransportBoardService(s,new JdbcTemplate(ds()));
  assertEquals("not_found",code(()->board.timeline(foreign,t.id(),50)));
  assertEquals("capability_denied",code(()->board.timeline(act(dispatcher,cell,facility,"m25:assign"),t.id(),50)));
  assertEquals("invalid_limit",code(()->board.timeline(dispatch(),t.id(),0)));
 }
 @Test void timelineAndBoardShowTransitionsResponsesAndProofStatusWithoutLeakingReferences(){
  ready();var s=store();var t=arrivedTrip(s,"PATIENT");
  proof(t.id(),"PATIENT_TRANSFER_CONSENT",4,"CONSENT-SECRET-REF",issuer,"-1 minute","1 hour");
  var board=new TransportBoardService(s,new JdbcTemplate(ds()));
  var tl=board.timeline(dispatch(),t.id(),100);
  List<String> kinds=tl.stream().map(r->r.get("kind").toString()).toList();
  assertTrue(kinds.containsAll(List.of("CREATE","ASSIGN","DISPATCH","ARRIVE","PATIENT_TRANSFER_CONSENT")),kinds.toString());
  assertFalse(tl.toString().contains("CONSENT-SECRET-REF"));
  var times=tl.stream().map(r->((java.sql.Timestamp)r.get("at")).toInstant()).toList();
  assertEquals(times.stream().sorted().toList(),times);
  var trips=board.activeTrips(dispatch(),20);
  assertEquals(1,trips.stream().filter(r->t.id().equals(r.get("trip_id"))).count());
  assertEquals("PATIENT",trips.stream().filter(r->t.id().equals(r.get("trip_id"))).findFirst().orElseThrow().get("transfer_kind"));
  assertEquals("NOT_CONFIGURED",board.gpsProviderStatus());
  assertEquals("capability_denied",code(()->board.activeTrips(act(dispatcher,cell,facility,"m25:assign"),20)));
 }
}
