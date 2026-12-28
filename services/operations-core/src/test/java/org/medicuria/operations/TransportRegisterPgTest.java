package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Clock;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/** V920 drawn transport registers and V921 manual vehicle availability on real PostgreSQL, restricted runtime role, FORCE RLS. Synthetic data only. */
final class TransportRegisterPgTest {
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),ward=UUID.randomUUID(),dispatcher=UUID.randomUUID(),crew=UUID.randomUUID();
 void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 DataSource ds(){return new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));}
 OperationsStore store(DataSource ds){return new OperationsStore(new JdbcTemplate(ds),JsonMapper.builder().build(),new DataSourceTransactionManager(ds),"medicuria_operations_runtime");}
 TransportRegisterService svc(){DataSource ds=ds();return new TransportRegisterService(store(ds),new JdbcTemplate(ds),false);}
 OperationWorkflow.Actor as(UUID u,String...p){return new OperationWorkflow.Actor(u,cell,facility,Set.of(p));}
 static final String[] ALL={"m25:read","m25:dispatch","m25:assign","m25:respond","m25:cancel","m25:track","m25:arrive","m25:handover","m25:escalate","m25:resolve"};
 String code(Runnable r){try{r.run();return "NO_ERROR";}catch(WorkflowViolation v){return v.getMessage();}}
 UUID id(Map<String,Object> m){return UUID.fromString((String)m.get("id"));}

 @Test void requestIsRecordedOnceAcceptedAndOtherFacilitiesSeeNothing(){
  ready();var s=svc();UUID cmd=UUID.randomUUID();
  var req=new TransportRegisterService.CreateRequest(cmd,"trequest",Map.of("f1","Ward B","f2","Regional hospital","f3","Oxygen","f4","14:30","f5","Nurse on ward B"),null);
  var c=s.create(as(ward,"m25:read"),req);
  assertEquals(c.get("id"),s.create(as(ward,"m25:read"),req).get("id"),"a retry makes no duplicate");
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.transport_register_cases WHERE cell_id=?",Integer.class,cell));
  assertEquals("capability_denied",code(()->s.step(as(ward,"m25:read"),id(c),new TransportRegisterService.StepRequest(UUID.randomUUID(),1,"a0",null))));
  assertEquals("PROGRESS",s.step(as(dispatcher,ALL),id(c),new TransportRegisterService.StepRequest(UUID.randomUUID(),1,"a0",null)).get("status"));
  assertEquals("reason_required",code(()->s.step(as(dispatcher,ALL),id(c),new TransportRegisterService.StepRequest(UUID.randomUUID(),2,"a1",null))));
  assertEquals("stale_version",code(()->s.step(as(dispatcher,ALL),id(c),new TransportRegisterService.StepRequest(UUID.randomUUID(),1,"a1","Cancelled by ward"))));
  assertTrue(s.list(new OperationWorkflow.Actor(dispatcher,cell,UUID.randomUUID(),Set.of("m25:read")),"trequest",50).isEmpty());
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE cell_id=? AND action='REGISTER_TREQUEST_A0'",Integer.class,cell));
 }

 /** A ward asks for an ambulance with m25:request: it sees and opens its own requests only, and takes no dispatcher's step. */
 @Test void aWardAsksForTransportAndSeesOnlyItsOwnRequests(){
  ready();var s=svc();var asker=as(ward,"m25:request");
  Map<String,String> f=Map.of("f1","Ward B","f2","Regional hospital","f3","Oxygen","f4","14:30","f5","Nurse on ward B");
  UUID mine=id(s.create(asker,new TransportRegisterService.CreateRequest(UUID.randomUUID(),"trequest",f,null)));
  UUID other=id(s.create(as(dispatcher,ALL),new TransportRegisterService.CreateRequest(UUID.randomUUID(),"trequest",f,null)));
  assertEquals(List.of(mine.toString()),s.list(asker,"trequest",50).stream().map(r->r.get("id")).toList());
  assertEquals(2,s.list(as(dispatcher,ALL),"trequest",50).size());
  assertEquals("Oxygen",((Map<?,?>)s.get(asker,mine).get("fields")).get("f3"));
  assertEquals("not_found",code(()->s.get(asker,other)));
  assertEquals("not_found",code(()->s.steps(asker,other)));
  assertEquals("capability_denied",code(()->s.list(asker,"trips",50)));
  assertEquals("capability_denied",code(()->s.create(asker,new TransportRegisterService.CreateRequest(UUID.randomUUID(),"assign",Map.of("f0","1","f1","LT 1","f2","c","f3","r","f4","s"),null))));
  assertEquals("capability_denied",code(()->s.step(asker,mine,new TransportRegisterService.StepRequest(UUID.randomUUID(),1,"a0",null))));
  assertEquals("capability_denied",code(()->s.list(as(ward,"m23:read"),"trequest",50)));
 }

 /** The payment is asked with "urgent" unless the request says that the trip is no emergency. */
 /** The arrival and the receiver are written on steps; the list of trips gives them, and no other register does. */
 @Test void aTripSaysWhenItArrivedAndWhoReceivedThePatient(){
  ready();var s=svc();
  var t=s.create(as(crew,ALL),new TransportRegisterService.CreateRequest(UUID.randomUUID(),"trips",Map.of("f0","LT 123","f1","14:40"),null));
  assertNull(t.get("arrived_at"));
  s.step(as(crew,ALL),id(t),new TransportRegisterService.StepRequest(UUID.randomUUID(),1,"a1",null));
  s.step(as(crew,ALL),id(t),new TransportRegisterService.StepRequest(UUID.randomUUID(),2,"a2","Received by / Reçu par : Nurse B, 15:10"));
  var row=s.list(as(dispatcher,ALL),"trips",50).getFirst();
  assertTrue(String.valueOf(row.get("arrived_at")).matches("\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\dZ"));
  assertEquals("Received by / Reçu par : Nurse B, 15:10",row.get("handover_note"));
 }
 @Test void onlyATripThatIsNoEmergencyAsksForThePayment(){
  ready();var s=svc();List<Boolean> urgent=new ArrayList<>();
  s.payments((a,kind,ref,patient,now,reason)->{urgent.add(now);return new org.medicuria.operations.api.ServicePaymentGate.Ground("PAYS_LATER",null,null);});
  for(String said:new String[]{"Yes","No",null}){
   Map<String,String> f=new HashMap<>(Map.of("f1","Ward B","f2","Regional hospital","f3","Oxygen","f4","14:30","f5","Nurse on ward B"));if(said!=null)f.put("f6",said);
   UUID request=id(s.create(as(ward,"m25:read"),new TransportRegisterService.CreateRequest(UUID.randomUUID(),"trequest",f,UUID.randomUUID())));
   s.step(as(dispatcher,ALL),request,new TransportRegisterService.StepRequest(UUID.randomUUID(),1,"a0",null));
   Map<String,Object> given=s.create(as(dispatcher,ALL),new TransportRegisterService.CreateRequest(UUID.randomUUID(),"assign",Map.of("f0",request.toString(),"f1","LT "+said,"f2","Crew","f3","Ward B - Regional hospital","f4","Regional hospital"),null));
   if("NEW".equals(given.get("status")))given=s.step(as(crew,ALL),id(given),new TransportRegisterService.StepRequest(UUID.randomUUID(),((Number)given.get("version")).longValue(),"a0",null));
   s.step(as(dispatcher,ALL),id(given),new TransportRegisterService.StepRequest(UUID.randomUUID(),((Number)given.get("version")).longValue(),"a1",null));
  }
  assertEquals(List.of(true,false,true),urgent);
  assertEquals("invalid_field",code(()->s.create(as(ward,"m25:read"),new TransportRegisterService.CreateRequest(UUID.randomUUID(),"trequest",Map.of("f1","a","f2","b","f3","c","f4","d","f5","e","f6","Perhaps"),null))));
 }

 @Test void exceptionResolutionNeedsAnotherPersonAndStepsAreAppendOnly(){
  ready();var s=svc();
  var c=s.create(as(crew,ALL),new TransportRegisterService.CreateRequest(UUID.randomUUID(),"exceptions",Map.of("f0","LT 123","f1","Flat tyre"),null));
  assertEquals("decider_must_be_independent",code(()->s.step(as(crew,ALL),id(c),new TransportRegisterService.StepRequest(UUID.randomUUID(),1,"a1","Tyre changed"))));
  assertEquals("CLOSED",s.step(as(dispatcher,ALL),id(c),new TransportRegisterService.StepRequest(UUID.randomUUID(),1,"a1","Tyre changed")).get("status"));
  assertEquals("invalid_transition",code(()->s.step(as(dispatcher,ALL),id(c),new TransportRegisterService.StepRequest(UUID.randomUUID(),2,"a0","again"))));
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.transport_register_steps SET note='x' WHERE cell_id=?",cell));
  assertThrows(Exception.class,()->admin().update("DELETE FROM medicuria_operations.transport_register_cases WHERE cell_id=?",cell));
  // The database itself refuses a second-person step by the creator when single person is not allowed.
  var c2=s.create(as(crew,ALL),new TransportRegisterService.CreateRequest(UUID.randomUUID(),"exceptions",Map.of("f0","LT 9","f1","Delay"),null));
  assertThrows(Exception.class,()->admin().execute("BEGIN;UPDATE medicuria_operations.transport_register_cases SET status='CLOSED',version=2,last_actor='"+crew+"' WHERE id='"+id(c2)+"';"+
   "INSERT INTO medicuria_operations.transport_register_steps(id,cell_id,facility_id,case_id,screen,step,from_status,to_status,actor_id,case_creator,previous_actor,second_person,single_person_allowed,note,version) "+
   "VALUES('"+UUID.randomUUID()+"','"+cell+"','"+facility+"','"+id(c2)+"','exceptions','a1','OPEN','CLOSED','"+crew+"','"+crew+"','"+crew+"',true,false,'self',2);COMMIT;"));
 }

 /** With one dispatcher an escalated delay can be closed by who escalated it; a hospital that asks for a second person gets one, also from the database. */
 /** The same check as the trip screen: an emergency leaves with a written reason, a planned trip never leaves with an unfit vehicle. */
 @Test void anUnfitVehicleLeavesTheRegisterOnlyForAnEmergencyWithAReason(){
  ready();var s=svc();
  admin().update("INSERT INTO medicuria_operations.transport_vehicles(vehicle_id,cell_id,facility_id,registration,kind,insurance_until,next_service_on,status,created_by,command_id) VALUES(?,?,?,'LT 9','AMBULANCE',current_date+90,current_date+30,'OUT_OF_SERVICE',?,?)",
   UUID.randomUUID(),cell,facility,dispatcher,UUID.randomUUID());
  for(String said:new String[]{"Yes","No"}){
   UUID request=id(s.create(as(ward,"m25:read"),new TransportRegisterService.CreateRequest(UUID.randomUUID(),"trequest",Map.of("f1","Ward B","f2","Regional hospital","f3","Oxygen","f4","14:30","f5","Nurse on ward B","f6",said),UUID.randomUUID())));
   s.step(as(dispatcher,ALL),request,new TransportRegisterService.StepRequest(UUID.randomUUID(),1,"a0",null));
   Map<String,Object> given=s.create(as(dispatcher,ALL),new TransportRegisterService.CreateRequest(UUID.randomUUID(),"assign",Map.of("f0",request.toString(),"f1","LT 9","f2","Crew","f3","Ward B - Regional hospital","f4","Regional hospital"),null));
   if("NEW".equals(given.get("status")))given=s.step(as(crew,ALL),id(given),new TransportRegisterService.StepRequest(UUID.randomUUID(),((Number)given.get("version")).longValue(),"a0",null));
   UUID trip=id(given);long version=((Number)given.get("version")).longValue();boolean emergency="Yes".equals(said);
   assertEquals(emergency?"vehicle_out_of_service_reason":"vehicle_out_of_service",code(()->s.step(as(dispatcher,ALL),trip,new TransportRegisterService.StepRequest(UUID.randomUUID(),version,"a1",null))));
   var anyway=new TransportRegisterService.StepRequest(UUID.randomUUID(),version,"a1",null,null,"No other vehicle");
   assertEquals(emergency?"NO_ERROR":"vehicle_out_of_service",code(()->s.step(as(dispatcher,ALL),trip,anyway)));
   if(emergency){var last=s.steps(as(dispatcher,ALL),trip).getLast();assertEquals("vehicle_out_of_service",last.get("vehicle_refusal"));assertEquals("No other vehicle",last.get("vehicle_override_reason"));}
  }
 }

 /** An assignment whose equipment was checked: the next step is Dispatch, at version 2. */
 private UUID ready(TransportRegisterService s,String vehicle,String people){
  UUID given=id(s.create(as(dispatcher,ALL),new TransportRegisterService.CreateRequest(UUID.randomUUID(),"assign",Map.of("f0","REQ-1","f1",vehicle,"f2",people,"f3","Ward B - Regional hospital","f4","Regional hospital"),null)));
  s.step(as(crew,ALL),given,new TransportRegisterService.StepRequest(UUID.randomUUID(),1,"a0",null));
  return given;
 }
 private String send(TransportRegisterService s,UUID given,String reason){
  return code(()->s.step(as(dispatcher,ALL),given,new TransportRegisterService.StepRequest(UUID.randomUUID(),2,"a1",null,null,reason)));
 }
 private UUID tripOf(UUID given){return admin().queryForObject("SELECT id FROM medicuria_operations.transport_register_cases WHERE source_case=? AND screen='trips'",UUID.class,given);}
 private static String number(UUID id){return id.toString().substring(0,8).toUpperCase(Locale.ROOT);}
 /** V1850: one vehicle and one crew member, one open trip, as on the dispatch board; the refusal names the other trip and no reason opens the way. */
 @Test void aVehicleOrACrewMemberOnAnOpenTripIsNotSentAgain(){
  ready();var s=svc();
  UUID first=ready(s,"LT 100 AB","Eyenga, Ndongo");
  assertEquals("NO_ERROR",send(s,first,null));
  UUID trip=tripOf(first),sameVehicle=ready(s,"lt  100 ab","Mballa"),sameDriver=ready(s,"LT 200 AB","Nurse B and EYENGA"),free=ready(s,"LT 300 AB","Driver, Fotso");
  assertEquals("vehicle_on_other_trip_"+number(trip),send(s,sameVehicle,null));
  assertEquals("vehicle_on_other_trip_"+number(trip),send(s,sameVehicle,"No other vehicle"),"a written reason does not open the way");
  assertEquals("crew_on_other_trip_"+number(trip),send(s,sameDriver,null));
  assertEquals("vehicle_on_other_trip_"+number(trip),code(()->s.create(as(crew,ALL),new TransportRegisterService.CreateRequest(UUID.randomUUID(),"trips",Map.of("f0",sameVehicle.toString(),"f1","14:40"),null))));
  assertEquals("OK",s.get(as(dispatcher,ALL),sameVehicle).get("status"),"nothing of a refused dispatch is kept");
  assertEquals("NO_ERROR",send(s,free,null));
  assertEquals("NO_ERROR",send(s,ready(s,"LT 400 AB","Driver, Talla"),null),"a word that names a job is nobody's name");
  // PostgreSQL refuses the same trip when the service is passed by.
  var refused=assertThrows(org.springframework.dao.DataAccessException.class,()->admin().update("INSERT INTO medicuria_operations.transport_register_cases(id,cell_id,facility_id,screen,status,fields,created_by,command_id,last_actor,source_case) VALUES(?,?,?,'trips','SENT','{}'::jsonb,?,?,?,?)",
   UUID.randomUUID(),cell,facility,crew,UUID.randomUUID(),crew,sameVehicle));
  assertTrue(refused.getMessage().contains("m25_vehicle_on_other_trip_"));
  s.step(as(crew,ALL),trip,new TransportRegisterService.StepRequest(UUID.randomUUID(),1,"a1",null));
  assertEquals("vehicle_on_other_trip_"+number(trip),send(s,sameVehicle,null),"arrived is not yet back");
  s.step(as(crew,ALL),trip,new TransportRegisterService.StepRequest(UUID.randomUUID(),2,"a2","Received by / Reçu par : Nurse B, 15:10"));
  assertEquals("NO_ERROR",send(s,sameVehicle,null));assertEquals("NO_ERROR",send(s,sameDriver,null));
 }
 /** A vehicle kept for an open trip of the dispatch board is not sent from the pages either. */
 @Test void aVehicleOnATripOfTheDispatchBoardIsNotSentFromThePages(){
  ready();var s=svc();UUID vehicle=UUID.randomUUID(),trip=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) VALUES(?,?,?,'M25','VEHICLE','ACTIVE',1,?,?,'{\"plate\":\"LT 500 AB\"}'::jsonb)",vehicle,cell,facility,dispatcher,dispatcher);
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) VALUES(?,?,?,'M25','TRIP','REQUESTED',1,?,?,'{}'::jsonb)",trip,cell,facility,dispatcher,dispatcher);
  admin().update("INSERT INTO medicuria_operations.transport_assignments(cell_id,facility_id,item_id,vehicle_ref,driver_ref,origin_ref,destination_ref) VALUES(?,?,?,?,?,?,?)",cell,facility,trip,vehicle.toString(),crew.toString(),"Ward B","Regional");
  UUID given=ready(s,"LT 500 AB","Eyenga");
  assertEquals("vehicle_on_other_trip_"+number(trip),send(s,given,null));
  admin().update("UPDATE medicuria_operations.transport_assignments SET active=false,state='CANCELLED',ended_at=clock_timestamp() WHERE item_id=?",trip);
  assertEquals("NO_ERROR",send(s,given,null));
 }
 /** V1850: transport_handover_check holds for the trips of the pages too, in the service and in PostgreSQL, and is stamped on the step. */
 @Test void theHandoverOfAPageTripFollowsTheHandoverCheck(){
  ready();var s=svc();UUID issuer=UUID.randomUUID();
  UUID before=ready(s,"LT 600 AB","Eyenga");send(s,before,null);UUID first=tripOf(before);
  s.step(as(crew,ALL),first,new TransportRegisterService.StepRequest(UUID.randomUUID(),1,"a1",null));
  assertEquals("DONE",s.step(as(crew,ALL),first,new TransportRegisterService.StepRequest(UUID.randomUUID(),2,"a2","Nurse B, 15:10")).get("status"),"off, as shipped");
  assertEquals(false,admin().queryForObject("SELECT handover_check_required FROM medicuria_operations.transport_register_steps WHERE case_id=? AND step='a2'",Boolean.class,first));
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M25','transport_handover_check','1'::jsonb,?)",cell,facility,issuer);
  UUID given=ready(s,"LT 600 AB","Eyenga");send(s,given,null);UUID trip=tripOf(given);
  s.step(as(crew,ALL),trip,new TransportRegisterService.StepRequest(UUID.randomUUID(),1,"a1",null));
  var handover=new TransportRegisterService.StepRequest(UUID.randomUUID(),2,"a2","Nurse B, 15:10");
  assertEquals("patient_transfer_consent_required",code(()->s.step(as(crew,ALL),trip,handover)));
  proof(trip,"PATIENT_TRANSFER_CONSENT",issuer);
  assertEquals("receiving_facility_acceptance_required",code(()->s.step(as(crew,ALL),trip,handover)));
  proof(trip,"RECEIVING_FACILITY_ACCEPTANCE",crew);
  assertEquals("receiving_facility_acceptance_required",code(()->s.step(as(crew,ALL),trip,handover)),"nobody confirms for themselves");
  var refused=assertThrows(org.springframework.dao.DataAccessException.class,()->admin().update("INSERT INTO medicuria_operations.transport_register_steps(id,cell_id,facility_id,case_id,screen,step,from_status,to_status,actor_id,case_creator,previous_actor,second_person,single_person_allowed,note,version,handover_check_required) "
   +"VALUES(?,?,?,?,'trips','a2','PROGRESS','DONE',?,?,?,false,false,'x',3,false)",UUID.randomUUID(),cell,facility,trip,crew,dispatcher,crew));
  assertTrue(refused.getMessage().contains("m25_receiving_facility_acceptance_required"));
  proof(trip,"RECEIVING_FACILITY_ACCEPTANCE",issuer);
  assertEquals("DONE",s.step(as(crew,ALL),trip,handover).get("status"));
  assertEquals(true,admin().queryForObject("SELECT handover_check_required FROM medicuria_operations.transport_register_steps WHERE case_id=? AND step='a2'",Boolean.class,trip));
 }
 private void proof(UUID trip,String kind,UUID approver){
  admin().update("INSERT INTO medicuria_operations.transport_transfer_proofs(proof_id,cell_id,facility_id,trip_ref,proof_kind,expected_version,external_ref,issuer_ref,approver_id,valid_from,valid_until,digest_sha256) "
   +"VALUES(?,?,?,?,?,1,?,'consent-system-synthetic',?,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 hour',repeat('c',64))",UUID.randomUUID(),cell,facility,trip,kind,"REF-"+UUID.randomUUID(),approver);
 }

 @Test void anEscalatedDelayIsResolvedByOnePersonUnlessTheHospitalAsksForASecond(){
  ready();var s=svc();
  java.util.function.Supplier<UUID> escalated=()->{UUID c=id(s.create(as(crew,ALL),new TransportRegisterService.CreateRequest(UUID.randomUUID(),"exceptions",Map.of("f0","LT 7","f1","Road closed"),null)));
   s.step(as(dispatcher,ALL),c,new TransportRegisterService.StepRequest(UUID.randomUUID(),1,"a0","Late"));return c;};
  UUID first=escalated.get();
  assertEquals("CLOSED",s.step(as(dispatcher,ALL),first,new TransportRegisterService.StepRequest(UUID.randomUUID(),2,"a1","Road open")).get("status"));
  var last=s.steps(as(dispatcher,ALL),first).getLast();
  assertEquals(true,last.get("self_approved"),"the history says that no second person was there");
  assertEquals(true,admin().queryForObject("SELECT single_person_allowed FROM medicuria_operations.transport_register_steps WHERE case_id=? AND step='a1'",Boolean.class,first));
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE cell_id=? AND action='REGISTER_EXCEPTIONS_A1'",Integer.class,cell));
  // Only the escalated delay: the reporter still does not close an own report that nobody looked at.
  UUID own=id(s.create(as(crew,ALL),new TransportRegisterService.CreateRequest(UUID.randomUUID(),"exceptions",Map.of("f0","LT 8","f1","Flat tyre"),null)));
  assertEquals("decider_must_be_independent",code(()->s.step(as(crew,ALL),own,new TransportRegisterService.StepRequest(UUID.randomUUID(),1,"a1","Done"))));
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M25','escalated_delay_second_person','1'::jsonb,?)",cell,facility,dispatcher);
  UUID second=escalated.get();
  assertEquals("decider_must_be_independent",code(()->s.step(as(dispatcher,ALL),second,new TransportRegisterService.StepRequest(UUID.randomUUID(),2,"a1","Road open"))));
  assertEquals("CLOSED",s.step(as(ward,ALL),second,new TransportRegisterService.StepRequest(UUID.randomUUID(),2,"a1","Road open")).get("status"));
  assertEquals(false,s.steps(as(dispatcher,ALL),second).getLast().get("self_approved"));
 }

 /** A vehicle added on the Fleet page stands on the dispatch board at once, once, and can be marked busy there. */
 @Test void aVehicleOfTheFleetPageStandsOnTheDispatchBoard(){
  ready();DataSource ds=ds();var st=store(ds);
  var tracking=new TransportTrackingService(st,new JdbcTemplate(ds),JsonMapper.builder().build(),Clock.systemUTC());
  UUID fleet=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.transport_vehicles(vehicle_id,cell_id,facility_id,registration,kind,insurance_until,next_service_on,created_by,command_id) VALUES(?,?,?,'LT 555 AB','AMBULANCE','2027-06-30','2027-03-01',?,?)",
   fleet,cell,facility,dispatcher,UUID.randomUUID());
  var rows=tracking.latestPositions(as(dispatcher,"m25:read"),15,50);
  assertEquals(1,rows.size());assertEquals(fleet,rows.getFirst().get("vehicle_id"));assertEquals("LT 555 AB",rows.getFirst().get("plate"));assertEquals("NO_FIX",rows.getFirst().get("freshness"));
  tracking.setAvailability(as(dispatcher,ALL),fleet,new TransportTrackingService.AvailabilityRequest(UUID.randomUUID(),"BUSY",null));
  assertEquals("BUSY",tracking.latestPositions(as(dispatcher,"m25:read"),15,50).getFirst().get("manual_availability"));
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE cell_id=? AND action='VEHICLE_MANUAL_BUSY'",Integer.class,cell));
  assertEquals("not_found",code(()->tracking.setAvailability(as(dispatcher,ALL),UUID.randomUUID(),new TransportTrackingService.AvailabilityRequest(UUID.randomUUID(),"BUSY",null))));
  // The same plate on the tracking list: one line, not two.
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) VALUES(?,?,?,'M25','VEHICLE','ACTIVE',1,?,?,'{\"plate\":\"lt 555 ab\"}'::jsonb)",
   UUID.randomUUID(),cell,facility,dispatcher,dispatcher);
  assertEquals(1,tracking.latestPositions(as(dispatcher,"m25:read"),15,50).size());
 }
 @Test void manualAvailabilityShowsUntilTheNextTripEventAndCrewComesFromTheLatestAssignment(){
  ready();DataSource ds=ds();var st=store(ds);
  var tracking=new TransportTrackingService(st,new JdbcTemplate(ds),JsonMapper.builder().build(),Clock.systemUTC());
  var reg=new TransportRegisterService(st,new JdbcTemplate(ds),false);
  UUID vehicle=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) VALUES(?,?,?,'M25','VEHICLE','ACTIVE',1,?,?,'{\"plate\":\"LT 123 AB\"}'::jsonb)",
   vehicle,cell,facility,dispatcher,dispatcher);
  reg.create(as(dispatcher,ALL),new TransportRegisterService.CreateRequest(UUID.randomUUID(),"assign",Map.of("f0","REQ-1","f1","lt 123 ab","f2","Driver A, Nurse B","f3","N5","f4","Regional"),null));
  UUID cmd=UUID.randomUUID();
  var ev=tracking.setAvailability(as(dispatcher,ALL),vehicle,new TransportTrackingService.AvailabilityRequest(cmd,"busy","Fuel run"));
  assertEquals(ev.get("eventId"),tracking.setAvailability(as(dispatcher,ALL),vehicle,new TransportTrackingService.AvailabilityRequest(cmd,"busy","Fuel run")).get("eventId"),"a retry replays");
  assertEquals("capability_denied",code(()->tracking.setAvailability(as(crew,"m25:read"),vehicle,new TransportTrackingService.AvailabilityRequest(UUID.randomUUID(),"FREE",null))));
  var row=tracking.latestPositions(as(dispatcher,"m25:read"),15,50).stream().filter(r->vehicle.equals(r.get("vehicle_id"))).findFirst().orElseThrow();
  assertEquals("BUSY",row.get("manual_availability"));
  assertEquals("Driver A, Nurse B",row.get("crew"));
  // A later trip assignment of the vehicle clears the override.
  UUID trip=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) VALUES(?,?,?,'M25','TRIP','REQUESTED',1,?,?,'{}'::jsonb)",
   trip,cell,facility,dispatcher,dispatcher);
  admin().update("INSERT INTO medicuria_operations.transport_assignments(cell_id,facility_id,item_id,vehicle_ref,driver_ref,origin_ref,destination_ref) VALUES(?,?,?,?,?,?,?)",cell,facility,trip,vehicle.toString(),crew.toString(),"Ward B","Regional");
  row=tracking.latestPositions(as(dispatcher,"m25:read"),15,50).stream().filter(r->vehicle.equals(r.get("vehicle_id"))).findFirst().orElseThrow();
  assertNull(row.get("manual_availability"));
  assertThrows(Exception.class,()->admin().update("DELETE FROM medicuria_operations.transport_vehicle_availability_events WHERE cell_id=?",cell));
 }
}
