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
   Map<String,Object> given=s.create(as(dispatcher,ALL),new TransportRegisterService.CreateRequest(UUID.randomUUID(),"assign",Map.of("f0",request.toString(),"f1","LT 1"+urgent.size(),"f2","Crew","f3","Ward B - Regional hospital","f4","Regional hospital"),null));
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

 private Map<String,Object> given(TransportRegisterService s,String vehicle){
  var g=s.create(as(dispatcher,ALL),new TransportRegisterService.CreateRequest(UUID.randomUUID(),"assign",Map.of("f0","No request","f1",vehicle,"f2","Crew","f3","Ward B - Regional hospital","f4","Regional hospital"),null));
  return "NEW".equals(g.get("status"))?s.step(as(crew,ALL),id(g),new TransportRegisterService.StepRequest(UUID.randomUUID(),((Number)g.get("version")).longValue(),"a0",null)):g;
 }
 private Runnable sends(TransportRegisterService s,Map<String,Object> g){return ()->s.step(as(dispatcher,ALL),id(g),new TransportRegisterService.StepRequest(UUID.randomUUID(),((Number)g.get("version")).longValue(),"a1",null));}
 /** V1994: one vehicle has one open trip, whichever page sent it, and the dispatch board shows the trips of the pages. */
 @Test void oneVehicleIsNeverSentTwiceWhicheverPageSendsIt(){
  ready();var s=svc();DataSource ds=ds();var board=new TransportBoardService(store(ds),new JdbcTemplate(ds));
  var first=given(s,"LT 700 AB");var second=given(s,"lt  700 ab");
  assertEquals("NO_ERROR",code(sends(s,first)));
  assertEquals("vehicle_on_trip",code(sends(s,second)),"the same plate written otherwise");
  assertEquals("vehicle_on_trip",code(()->s.create(as(crew,ALL),new TransportRegisterService.CreateRequest(UUID.randomUUID(),"trips",Map.of("f0",second.get("id").toString(),"f1","14:40"),null))));
  var seen=board.registerTrips(as(dispatcher,ALL),50);
  assertEquals(1,seen.size());assertEquals("LT 700 AB",seen.getFirst().get("plate"));assertEquals("DISPATCHED",seen.getFirst().get("status"));
  // The earlier dispatch board: its reservation is refused by the database while the trip of the page is open.
  UUID vehicle=UUID.randomUUID(),trip=UUID.randomUUID();
  for(String[] x:new String[][]{{vehicle.toString(),"VEHICLE","{\"plate\":\"LT 700 AB\"}"},{trip.toString(),"TRIP","{}"}})
   admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) VALUES(?::uuid,?,?,'M25',?,'REQUESTED',1,?,?,?::jsonb)",x[0],cell,facility,x[1],dispatcher,dispatcher,x[2]);
  Runnable reserve=()->admin().update("INSERT INTO medicuria_operations.transport_assignments(cell_id,facility_id,item_id,vehicle_ref,driver_ref,origin_ref,destination_ref) VALUES(?,?,?,?,?,?,?)",cell,facility,trip,vehicle.toString(),crew.toString(),"Ward B","Regional");
  assertTrue(assertThrows(Exception.class,reserve::run).getMessage().contains("m25_vehicle_on_trip"));
  UUID open=(UUID)seen.getFirst().get("trip_id");
  s.step(as(crew,ALL),open,new TransportRegisterService.StepRequest(UUID.randomUUID(),1,"a1",null));
  assertEquals("vehicle_on_trip",code(sends(s,second)),"arrived is not finished");
  s.step(as(crew,ALL),open,new TransportRegisterService.StepRequest(UUID.randomUUID(),2,"a2","Received by / Reçu par : Nurse B, 15:10"));
  assertTrue(board.registerTrips(as(dispatcher,ALL),50).isEmpty());
  // And the other way round: reserved on the board, refused on the page, free once that trip ended.
  reserve.run();
  assertEquals("vehicle_on_trip",code(sends(s,second)));
  admin().update("UPDATE medicuria_operations.transport_assignments SET state='CANCELLED',active=false,ended_at=clock_timestamp() WHERE item_id=?",trip);
  assertEquals("NO_ERROR",code(sends(s,second)));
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
