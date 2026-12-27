package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * M25 lifecycle state machine under the restricted runtime role (Issue #338 gap): illegal transitions, wrong role per transition,
 * cross-facility / cross-cell access, stale versions, and concurrency (one winner for the same trip version; one winner for one vehicle).
 * Real PostgreSQL, FORCE RLS, synthetic data only. The lifecycle is exactly the one in ModuleCatalog; nothing here adds a transition.
 */
final class TransportLifecyclePgTest {
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),maker=UUID.randomUUID(),dispatcher=UUID.randomUUID(),driver=UUID.randomUUID(),issuer=UUID.randomUUID();
 private final JsonMapper json=JsonMapper.builder().build();
 private void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private DataSource shared;
 private DataSource ds(){if(shared==null)shared=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));return shared;}
 private OperationsStore store(){DataSource d=ds();return new OperationsStore(new JdbcTemplate(d),json,new DataSourceTransactionManager(d),"medicuria_operations_runtime");}
 private OperationWorkflow.Actor act(UUID who,UUID c,UUID f,String...p){return new OperationWorkflow.Actor(who,c,f,Set.of(p));}
 private OperationWorkflow.Actor maker(){return act(maker,cell,facility,"m25:create");}
 private OperationWorkflow.Actor dispatch(){return act(dispatcher,cell,facility,"m25:assign","m25:dispatch","m25:arrive","m25:handover","m25:complete","m25:read","m25:track","m25:escalate","m25:cancel","m25:resolve");}
 private OperationWorkflow.Item step(OperationsStore s,OperationWorkflow.Actor a,OperationWorkflow.Item i,String action){
  return s.transition(a,"M25",i.id(),new OperationsApi.TransitionItem(action,i.version(),Map.of(),UUID.randomUUID()));
 }
 private OperationWorkflow.Item next(OperationsStore s,OperationWorkflow.Item i,String action){return step(s,dispatch(),i,action);}
 private void evidence(UUID item,String action,long version,String ref){evidence(item,action,version,"vehicle_driver_qualified",ref);}
 private void evidence(UUID item,String action,long version,String kind,String ref){
  admin().update("INSERT INTO medicuria_operations.external_evidence(evidence_id,cell_id,facility_id,item_id,for_action,expected_version,evidence_kind,external_ref,issuer_ref,approver_id,valid_from,valid_until,digest_sha256) "+
   "VALUES(?,?,?,?,?,?,?,?,'external-synthetic',?,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 hour',repeat('b',64))",UUID.randomUUID(),cell,facility,item,action,version,kind,ref,issuer);
 }
 private String code(Runnable r){try{r.run();return "NO_ERROR";}catch(WorkflowViolation v){return v.getMessage();}catch(RuntimeException e){return "DB:"+e.getClass().getSimpleName();}}
 private OperationWorkflow.Item vehicle(OperationsStore s){
  var v=s.create(maker(),"M25",new OperationsApi.NewItem("VEHICLE",Map.of("title","Ambulance","plate","LT-"+UUID.randomUUID().toString().substring(0,6),"vehicleType","ambulance","inspectionRef","VEH-CERT"),UUID.randomUUID()));
  evidence(v.id(),"QUALIFY_VEHICLE",1,"VEH-CERT");
  return next(s,v,"QUALIFY_VEHICLE");
 }
 private void rosterDriver(){
  admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,ARRAY['m25:respond']::text[],true,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 hour',clock_timestamp()+interval '2 hours',?,'synthetic-roster') ON CONFLICT DO NOTHING",cell,facility,driver,issuer);
 }
 private OperationWorkflow.Item requested(OperationsStore s,OperationWorkflow.Item vehicle){
  return s.create(maker(),"M25",new OperationsApi.NewItem("TRIP",Map.of("title","Transfer","vehicleRef",vehicle.id().toString(),"driverRef",driver.toString(),"originRef","FAC-A","destinationRef","FAC-B","handoverRef","HAND-1","transferKind","NON_PATIENT"),UUID.randomUUID()));
 }
 private OperationWorkflow.Item assigned(OperationsStore s,OperationWorkflow.Item vehicle){
  rosterDriver();var t=requested(s,vehicle);
  evidence(t.id(),"ASSIGN",1,vehicle.id().toString());
  return next(s,t,"ASSIGN");
 }
 private OperationWorkflow.Item dispatched(OperationsStore s,OperationWorkflow.Item vehicle){
  var t=assigned(s,vehicle);
  evidence(t.id(),"DISPATCH",2,vehicle.id().toString());
  return next(s,t,"DISPATCH");
 }

 /** A vehicle out of service leaves for an emergency only, with a written reason and the name of who sent it; the hospital can close that way out. */
 @Test void anUnfitVehicleLeavesOnlyForAnEmergencyWithAReason(){
  ready();var s=store();var v=vehicle(s);var t=assigned(s,v);
  admin().update("INSERT INTO medicuria_operations.transport_vehicles(vehicle_id,cell_id,facility_id,registration,kind,insurance_until,next_service_on,status,created_by,command_id) VALUES(?,?,?,upper(?),'AMBULANCE',current_date+90,current_date+30,'OUT_OF_SERVICE',?,?)",
   UUID.randomUUID(),cell,facility,v.fields().get("plate"),dispatcher,UUID.randomUUID());
  evidence(t.id(),"DISPATCH",2,v.id().toString());
  assertEquals("vehicle_out_of_service_reason",code(()->next(s,t,"DISPATCH")));
  assertEquals("ASSIGNED",admin().queryForObject("SELECT status FROM medicuria_operations.items WHERE id=?",String.class,t.id()));
  assertThrows(RuntimeException.class,()->admin().update("UPDATE medicuria_operations.transport_assignments SET state='DISPATCHED' WHERE item_id=?",t.id()),"the database refuses it too");
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M25','emergency_leaves_with_reason','0'::jsonb,?)",cell,facility,dispatcher);
  assertEquals("vehicle_out_of_service",code(()->next(s,t,"DISPATCH")));
  admin().update("UPDATE medicuria_operations.facility_settings SET value='1'::jsonb,version=version+1 WHERE cell_id=? AND setting_key='emergency_leaves_with_reason'",cell);
  assertEquals("DISPATCHED",s.transition(dispatch(),"M25",t.id(),new OperationsApi.TransitionItem("DISPATCH",t.version(),Map.of("vehicleOverrideReason","No other vehicle, patient bleeding"),UUID.randomUUID())).status());
  var kept=admin().queryForMap("SELECT vehicle_refusal,vehicle_override_reason,vehicle_override_by FROM medicuria_operations.transport_assignments WHERE item_id=?",t.id());
  assertEquals("vehicle_out_of_service",kept.get("vehicle_refusal"));assertEquals("No other vehicle, patient bleeding",kept.get("vehicle_override_reason"));assertEquals(dispatcher,kept.get("vehicle_override_by"));
 }

 @Test void fullLifecycleReachesCompletedFreesTheVehicleAndEveryTransitionIsAudited(){
  ready();var s=store();var v=vehicle(s);var t=dispatched(s,v);
  assertEquals("DISPATCHED",t.status());
  t=next(s,t,"ARRIVE");assertEquals("ARRIVED",t.status());
  evidence(t.id(),"HANDOVER",t.version(),"transport_handover","HAND-1");
  t=next(s,t,"HANDOVER");assertEquals("HANDED_OVER",t.status());   // NON_PATIENT declared at ASSIGN: no transfer proofs required; transport_handover evidence rules are unchanged
  t=next(s,t,"COMPLETE");assertEquals("COMPLETED",t.status());
  assertEquals(0L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.transport_assignments WHERE item_id=? AND active",Long.class,t.id()));
  var second=requested(s,v);   // vehicle is reusable once the first trip ended
  evidence(second.id(),"ASSIGN",1,v.id().toString());
  assertEquals("ASSIGNED",next(s,second,"ASSIGN").status());
  assertTrue(admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE item_id=?",Long.class,t.id())>=4L);
 }

 @Test void illegalTransitionsAreRefusedAndDoNotMoveTheTrip(){
  ready();var s=store();var v=vehicle(s);var t=assigned(s,v);
  var a=t;
  // ASSIGNED: cannot ARRIVE, HANDOVER, COMPLETE, ESCALATE or RESUME (ESCALATE exists only from DISPATCHED in the catalogue).
  for(String bad:List.of("ARRIVE","HANDOVER","COMPLETE","ESCALATE","RESUME"))assertNotEquals("NO_ERROR",code(()->next(s,a,bad)),bad+" from ASSIGNED");
  evidence(t.id(),"DISPATCH",2,v.id().toString());
  var d=next(s,t,"DISPATCH");
  for(String bad:List.of("ASSIGN","DISPATCH","HANDOVER","COMPLETE","RESUME"))assertNotEquals("NO_ERROR",code(()->next(s,d,bad)),bad+" from DISPATCHED");
  var arrived=next(s,d,"ARRIVE");
  assertNotEquals("NO_ERROR",code(()->next(s,arrived,"ESCALATE")),"ESCALATE from ARRIVED is not in the catalogue");
  assertEquals("ARRIVED",admin().queryForObject("SELECT status FROM medicuria_operations.items WHERE id=?",String.class,t.id()));
  evidence(t.id(),"HANDOVER",arrived.version(),"transport_handover","HAND-1");
  var done=next(s,next(s,arrived,"HANDOVER"),"COMPLETE");
  for(String bad:List.of("CANCEL","ARRIVE","ESCALATE","DISPATCH"))assertNotEquals("NO_ERROR",code(()->next(s,done,bad)),bad+" from COMPLETED");
  assertEquals("COMPLETED",admin().queryForObject("SELECT status FROM medicuria_operations.items WHERE id=?",String.class,t.id()));
 }

 @Test void eachTransitionNeedsItsOwnCapabilityAndAStaleVersionIsRefused(){
  ready();var s=store();var v=vehicle(s);rosterDriver();var t=requested(s,v);
  var reader=act(UUID.randomUUID(),cell,facility,"m25:read");
  var dispatchOnly=act(UUID.randomUUID(),cell,facility,"m25:dispatch");
  evidence(t.id(),"ASSIGN",1,v.id().toString());
  var r=t;
  assertEquals("capability_denied",code(()->step(s,reader,r,"ASSIGN")));
  assertEquals("capability_denied",code(()->step(s,dispatchOnly,r,"ASSIGN")));
  assertEquals("capability_denied",code(()->step(s,reader,r,"CANCEL")));
  var stale=new OperationsApi.TransitionItem("ASSIGN",r.version()+5,Map.of(),UUID.randomUUID());
  assertEquals("stale_version",code(()->s.transition(dispatch(),"M25",r.id(),stale)));
  assertEquals("REQUESTED",admin().queryForObject("SELECT status FROM medicuria_operations.items WHERE id=?",String.class,t.id()));
  var a=next(s,t,"ASSIGN");
  evidence(a.id(),"DISPATCH",2,v.id().toString());
  assertEquals("capability_denied",code(()->step(s,reader,a,"DISPATCH")));
  assertEquals("capability_denied",code(()->step(s,act(UUID.randomUUID(),cell,facility,"m25:assign"),a,"DISPATCH")));
  var d=next(s,a,"DISPATCH");
  assertEquals("capability_denied",code(()->step(s,reader,d,"ESCALATE")));
  assertEquals("capability_denied",code(()->step(s,act(UUID.randomUUID(),cell,facility,"m25:dispatch"),d,"ARRIVE")));
  assertEquals("DISPATCHED",admin().queryForObject("SELECT status FROM medicuria_operations.items WHERE id=?",String.class,t.id()));
 }

 @Test void aForeignFacilityOrCellCannotSeeOrMoveATrip(){
  ready();var s=store();var v=vehicle(s);var t=assigned(s,v);
  var otherFacility=act(dispatcher,cell,UUID.randomUUID(),"m25:assign","m25:dispatch","m25:arrive","m25:cancel","m25:read","m25:escalate");
  var otherCell=act(dispatcher,UUID.randomUUID(),facility,"m25:assign","m25:dispatch","m25:arrive","m25:cancel","m25:read","m25:escalate");
  var x=t;
  evidence(t.id(),"DISPATCH",2,v.id().toString());
  for(var foreign:List.of(otherFacility,otherCell)){
   assertEquals("not_found",code(()->step(s,foreign,x,"DISPATCH")));
   assertEquals("not_found",code(()->step(s,foreign,x,"CANCEL")));
  }
  assertEquals("ASSIGNED",admin().queryForObject("SELECT status FROM medicuria_operations.items WHERE id=?",String.class,t.id()));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.transport_assignments WHERE item_id=? AND active",Long.class,t.id()));
 }

 @Test void twoSimultaneousDispatchesOfTheSameTripVersionProduceExactlyOneWinner() throws Exception {
  ready();var s=store();var v=vehicle(s);var t=assigned(s,v);
  evidence(t.id(),"DISPATCH",2,v.id().toString());
  var pool=Executors.newFixedThreadPool(2);var gate=new CountDownLatch(1);
  var base=t;List<Future<String>> f=new ArrayList<>();
  for(int i=0;i<2;i++)f.add(pool.submit(()->{gate.await();return code(()->next(s,base,"DISPATCH"));}));
  gate.countDown();
  List<String> out=new ArrayList<>();for(var x:f)out.add(x.get(30,TimeUnit.SECONDS));pool.shutdown();
  assertEquals(1L,out.stream().filter("NO_ERROR"::equals).count(),out.toString());
  assertEquals("DISPATCHED",admin().queryForObject("SELECT status FROM medicuria_operations.items WHERE id=?",String.class,t.id()));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.transport_assignments WHERE item_id=? AND state='DISPATCHED' AND active",Long.class,t.id()));
 }

 @Test void twoTripsRacingForOneVehicleLeaveExactlyOneActiveAssignment() throws Exception {
  ready();var s=store();var v=vehicle(s);rosterDriver();
  var t1=requested(s,v);var t2=requested(s,v);
  evidence(t1.id(),"ASSIGN",1,v.id().toString());evidence(t2.id(),"ASSIGN",1,v.id().toString());
  var pool=Executors.newFixedThreadPool(2);var gate=new CountDownLatch(1);
  List<Future<String>> f=new ArrayList<>();
  for(var trip:List.of(t1,t2))f.add(pool.submit(()->{gate.await();return code(()->next(s,trip,"ASSIGN"));}));
  gate.countDown();
  List<String> out=new ArrayList<>();for(var x:f)out.add(x.get(30,TimeUnit.SECONDS));pool.shutdown();
  assertEquals(1L,out.stream().filter("NO_ERROR"::equals).count(),out.toString());
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.transport_assignments WHERE vehicle_ref=? AND active",Long.class,v.id().toString()));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.items WHERE id IN (?,?) AND status='ASSIGNED'",Long.class,t1.id(),t2.id()));
 }

 @org.junit.jupiter.api.Test void nonPatientLogisticsFieldsAreStoredAndUnknownFieldsStayRefused(){
  ready();var s=store();
  var trip=s.create(maker(),"M25",new OperationsApi.NewItem("TRIP",Map.of("title","Transfer","requesterRef","REQ-1","routeRef","R-7","crewRef","CREW-2","equipmentCheckRef","EQ-9","delayReason","TRAFFIC","receiverRef","RCV-1","cancellationReason","NONE"),UUID.randomUUID()));
  org.junit.jupiter.api.Assertions.assertEquals("R-7",trip.fields().get("routeRef"));
  org.junit.jupiter.api.Assertions.assertEquals("CREW-2",trip.fields().get("crewRef"));
  org.junit.jupiter.api.Assertions.assertEquals("field_not_allowed",org.junit.jupiter.api.Assertions.assertThrows(org.medicuria.operations.domain.WorkflowViolation.class,()->s.create(maker(),"M25",new OperationsApi.NewItem("TRIP",Map.of("title","x","patientId","P-1"),UUID.randomUUID()))).getMessage(),"a patient identifier is not a transport field");
 }
}
