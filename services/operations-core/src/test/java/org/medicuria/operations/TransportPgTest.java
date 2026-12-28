package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.*;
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

/** Real PostgreSQL + FORCE RLS as the restricted runtime role. Trips are seeded by the migration owner; synthetic data only. */
final class TransportPgTest {
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),driver=UUID.randomUUID(),dispatcher=UUID.randomUUID(),other=UUID.randomUUID();
 private final JsonMapper json=JsonMapper.builder().build();
 private void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private JdbcTemplate admin(){
  return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));
 }
 private TransportService svc(Clock clock){
  DataSource ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  JdbcTemplate jdbc=new JdbcTemplate(ds);
  return new TransportService(new OperationsStore(jdbc,json,new DataSourceTransactionManager(ds),"medicuria_operations_runtime"),jdbc,json,clock);
 }
 private TransportService svc(){return svc(Clock.systemUTC());}
 private OperationWorkflow.Actor act(UUID who,String...p){return new OperationWorkflow.Actor(who,cell,facility,Set.of(p));}
 private OperationWorkflow.Actor drv(){return act(driver,"m25:respond","m25:track","m25:read");}
 private OperationWorkflow.Actor disp(){return act(dispatcher,"m25:dispatch","m25:track","m25:read","m25:cost");}
 /** A trip with an active assignment in the given state. */
 private UUID trip(String status,UUID assignedDriver,String vehicle){
  UUID id=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) VALUES(?,?,?,'M25','TRIP',?,3,?,?,'{}'::jsonb)",
   id,cell,facility,status,dispatcher,dispatcher);
  admin().update("INSERT INTO medicuria_operations.transport_assignments(cell_id,facility_id,item_id,vehicle_ref,driver_ref,origin_ref,destination_ref,state) VALUES(?,?,?,?,?,'ward-a','ward-b',?)",
   cell,facility,id,vehicle,assignedDriver.toString(),switch(status){case "ASSIGNED"->"ASSIGNED";case "DISPATCHED"->"DISPATCHED";case "ARRIVED"->"ARRIVED";default->"ASSIGNED";});
  return id;
 }
 /** Event time is derived from the assigned_at the DATABASE stored (read back), never from the JVM clock: JVM/DB-container clock skew must not decide the outcome. */
 private TransportService.EventRequest ev(String type,UUID trip,String id,BigDecimal lat,BigDecimal lon){
  Instant assigned=admin().queryForObject("SELECT assigned_at FROM medicuria_operations.transport_assignments WHERE item_id=?",Timestamp.class,trip).toInstant();
  return new TransportService.EventRequest(type,assigned.plusSeconds(1).toString(),lat,lon,"driver-app",id);
 }
 private String code(Runnable r){try{r.run();return "NO_ERROR";}catch(WorkflowViolation v){return v.getMessage();}}

 @Test void onlyTheAssignedDriverRespondsOnceToADispatchedTripAndRejectionNeedsAReason(){
  ready();var s=svc();UUID t=trip("DISPATCHED",driver,"veh-"+UUID.randomUUID());
  assertEquals("not_assigned_driver",code(()->s.respondToDispatch(act(other,"m25:respond"),t,true,null)));
  assertEquals("capability_denied",code(()->s.respondToDispatch(act(driver,"m25:read"),t,true,null)));
  assertEquals("reason_required",code(()->s.respondToDispatch(drv(),t,false,"no")));
  assertEquals("ACCEPTED",s.respondToDispatch(drv(),t,true,null).get("decision"));
  assertEquals("already_responded",code(()->s.respondToDispatch(drv(),t,false,"changed my mind later")));
  assertEquals("DISPATCHED",admin().queryForObject("SELECT status FROM medicuria_operations.items WHERE id=?",String.class,t));   // state untouched
  UUID assignedOnly=trip("ASSIGNED",driver,"veh-"+UUID.randomUUID());
  assertEquals("trip_not_dispatched",code(()->s.respondToDispatch(drv(),assignedOnly,true,null)));
  UUID rejected=trip("DISPATCHED",driver,"veh-"+UUID.randomUUID());
  assertEquals("REJECTED",s.respondToDispatch(drv(),rejected,false,"Vehicle has a flat tyre").get("decision"));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.outbox WHERE item_id=? AND event_type='M25_DISPATCH_REJECTED'",Long.class,rejected));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE item_id=? AND action='DISPATCH_REJECTED'",Long.class,rejected));
 }
 /** The log and the exceptions of a trip must not wait while somebody changes the trip. */
 @Test void theLogOfATripIsShownWhileTheTripIsLocked()throws Exception{
  ready();var s=svc();UUID t=trip("DISPATCHED",driver,"veh-"+UUID.randomUUID());s.recordEvent(drv(),t,ev("PICKUP",t,"pick-1",null,null));
  try(var writer=admin().getDataSource().getConnection();var lock=writer.prepareStatement("SELECT 1 FROM medicuria_operations.items WHERE id=? FOR UPDATE")){
   writer.setAutoCommit(false);lock.setObject(1,t);assertTrue(lock.executeQuery().next());
   assertEquals(1,assertTimeoutPreemptively(Duration.ofSeconds(10),()->s.events(drv(),t,50)).size());
   assertTrue(assertTimeoutPreemptively(Duration.ofSeconds(10),()->s.exceptions(drv(),t,"ALL",10)).isEmpty());
   writer.rollback();
  }
 }
 @Test void tripEventsAreValidatedDeduplicatedAndLimitedToTheDriverOrADispatcher(){
  ready();var s=svc();UUID t=trip("DISPATCHED",driver,"veh-"+UUID.randomUUID());
  var pos=ev("POSITION",t,"fix-1",new BigDecimal("4.05110"),new BigDecimal("9.76790"));
  var first=s.recordEvent(drv(),t,pos);assertEquals(false,first.get("duplicate"));
  var dup=s.recordEvent(drv(),t,pos);assertEquals(true,dup.get("duplicate"));assertEquals(first.get("eventId"),dup.get("eventId"));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.transport_trip_events WHERE trip_ref=?",Long.class,t));
  s.recordEvent(disp(),t,ev("PICKUP",t,"pick-1",null,null));                                              // a dispatcher may record too
  assertEquals("not_assigned_driver",code(()->s.recordEvent(act(other,"m25:track"),t,ev("PICKUP",t,"pick-2",null,null))));
  assertEquals("capability_denied",code(()->s.recordEvent(act(driver,"m25:read"),t,ev("PICKUP",t,"pick-3",null,null))));
  assertEquals("invalid_position",code(()->s.recordEvent(drv(),t,ev("POSITION",t,"bad-1",new BigDecimal("95"),new BigDecimal("10")))));
  assertEquals("invalid_position",code(()->s.recordEvent(drv(),t,ev("POSITION",t,"bad-2",new BigDecimal("10"),new BigDecimal("181")))));
  assertEquals("invalid_position",code(()->s.recordEvent(drv(),t,ev("POSITION",t,"bad-3",null,null))));
  assertEquals("invalid_position",code(()->s.recordEvent(drv(),t,ev("PICKUP",t,"bad-4",new BigDecimal("10"),null))));
  assertEquals("invalid_event",code(()->s.recordEvent(drv(),t,new TransportService.EventRequest("TELEPORT",Instant.now().toString(),null,null,"driver-app","x"))));
  assertEquals("invalid_event",code(()->s.recordEvent(drv(),t,new TransportService.EventRequest("PICKUP","yesterday",null,null,"driver-app","x"))));
  assertEquals("invalid_event",code(()->s.recordEvent(drv(),t,new TransportService.EventRequest("PICKUP",Instant.now().toString(),null,null,"Bad Source!","x"))));
  assertEquals("event_in_future",code(()->s.recordEvent(drv(),t,new TransportService.EventRequest("PICKUP",Instant.now().plus(Duration.ofHours(1)).toString(),null,null,"driver-app","future-1"))));
  assertEquals("event_before_assignment",code(()->s.recordEvent(drv(),t,new TransportService.EventRequest("PICKUP",Instant.now().minus(Duration.ofDays(1)).toString(),null,null,"driver-app","past-1"))));
  assertEquals(2,s.events(drv(),t,50).size());
  assertThrows(DataAccessException.class,()->admin().update("INSERT INTO medicuria_operations.transport_trip_events(event_id,cell_id,facility_id,trip_ref,event_type,occurred_at,latitude,longitude,source,source_event_id,recorded_by) VALUES(?,?,?,?,'POSITION',now(),95,0,'x','y',?)",
   UUID.randomUUID(),cell,facility,t,driver));                                                           // the database refuses it as well
  // finished or not-yet-dispatched trips cannot be tracked
  UUID assignedOnly=trip("ASSIGNED",driver,"veh-"+UUID.randomUUID());
  assertEquals("trip_not_trackable",code(()->s.recordEvent(drv(),assignedOnly,ev("PICKUP",assignedOnly,"a-1",null,null))));
  UUID done=trip("DISPATCHED",driver,"veh-"+UUID.randomUUID());
  admin().update("UPDATE medicuria_operations.transport_assignments SET active=false,state='COMPLETED',ended_at=now() WHERE item_id=?",done);
  assertEquals("trip_not_trackable",code(()->s.recordEvent(drv(),done,ev("PICKUP",done,"a-2",null,null))));
  // runtime role cannot rewrite the evidence
  var rt=new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD")));
  assertThrows(DataAccessException.class,()->rt.update("UPDATE medicuria_operations.transport_trip_events SET latitude=0"));
  assertThrows(DataAccessException.class,()->rt.update("DELETE FROM medicuria_operations.transport_dispatch_responses"));
 }
 @Test void costReferencesAreAdministrativeIdempotentByKeyAndValidated(){
  ready();var s=svc();UUID t=trip("DISPATCHED",driver,"veh-"+UUID.randomUUID());
  var c=s.addCost(disp(),t,new TransportService.CostRequest(45000L,"XAF","TRANSPORT-CC-1","FUEL-9"));
  assertEquals(false,c.get("posted"));
  assertEquals("cost_already_recorded",code(()->s.addCost(disp(),t,new TransportService.CostRequest(45000L,"XAF","TRANSPORT-CC-1","FUEL-9"))));
  assertEquals("invalid_amount",code(()->s.addCost(disp(),t,new TransportService.CostRequest(-1L,"XAF","CC","n"))));
  assertEquals("invalid_currency",code(()->s.addCost(disp(),t,new TransportService.CostRequest(1L,"xaf","CC","n"))));
  assertEquals("invalid_reference",code(()->s.addCost(disp(),t,new TransportService.CostRequest(1L,"XAF","'; DROP TABLE x;--","n"))));
  assertEquals("capability_denied",code(()->s.addCost(drv(),t,new TransportService.CostRequest(1L,"XAF","CC","n"))));
  assertEquals("not_found",code(()->s.addCost(disp(),UUID.randomUUID(),new TransportService.CostRequest(1L,"XAF","CC","n"))));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.outbox WHERE item_id=? AND event_type='M25_TRIP_COST_REFERENCE_RECORDED' AND payload->>'posted'='false'",Long.class,t));
 }
 @Test void utilizationCountsTripsPerVehicleWithinTheWindowAndStaysInsideTheFacility(){
  ready();var s=svc();String v1="veh-a-"+UUID.randomUUID(),v2="veh-b-"+UUID.randomUUID();
  UUID a=trip("DISPATCHED",driver,v1),b=trip("DISPATCHED",driver,v2);
  admin().update("UPDATE medicuria_operations.transport_assignments SET active=false,state='COMPLETED',assigned_at=now()-interval '3 hours',ended_at=now()-interval '2 hours' WHERE item_id=?",a);
  UUID c=trip("DISPATCHED",driver,v1);
  admin().update("UPDATE medicuria_operations.transport_assignments SET active=false,state='CANCELLED',assigned_at=now()-interval '90 minutes',ended_at=now()-interval '60 minutes' WHERE item_id=?",c);
  UUID old=trip("DISPATCHED",driver,"veh-old-"+UUID.randomUUID());
  admin().update("UPDATE medicuria_operations.transport_assignments SET active=false,state='COMPLETED',assigned_at=now()-interval '40 days',ended_at=now()-interval '40 days' WHERE item_id=?",old);
  var rows=s.utilization(disp(),Instant.now().minus(Duration.ofDays(1)),Instant.now().plusSeconds(60),50);
  var r1=rows.stream().filter(r->v1.equals(r.get("vehicle_ref"))).findFirst().orElseThrow();
  assertEquals(2L,((Number)r1.get("trips")).longValue());assertEquals(1L,((Number)r1.get("completed")).longValue());assertEquals(1L,((Number)r1.get("cancelled")).longValue());
  assertEquals(90L,((Number)r1.get("active_minutes")).longValue());                                       // 60 + 30
  var r2=rows.stream().filter(r->v2.equals(r.get("vehicle_ref"))).findFirst().orElseThrow();
  assertEquals(1L,((Number)r2.get("in_progress")).longValue());
  assertTrue(rows.stream().noneMatch(r->String.valueOf(r.get("vehicle_ref")).startsWith("veh-old-")));  // outside the window
  assertEquals("invalid_range",code(()->s.utilization(disp(),Instant.now(),Instant.now().minusSeconds(1),10)));
  assertEquals("invalid_range",code(()->s.utilization(disp(),Instant.now().minus(Duration.ofDays(400)),Instant.now(),10)));
  assertEquals("invalid_limit",code(()->s.utilization(disp(),Instant.now().minusSeconds(60),Instant.now(),1000)));
  assertEquals("capability_denied",code(()->s.utilization(act(driver,"m25:respond"),Instant.now().minusSeconds(60),Instant.now(),10)));
  var otherFacility=new OperationWorkflow.Actor(dispatcher,cell,UUID.randomUUID(),Set.of("m25:read"));
  assertTrue(s.utilization(otherFacility,Instant.now().minus(Duration.ofDays(1)),Instant.now().plusSeconds(60),50).isEmpty());
  assertEquals("not_found",code(()->s.events(otherFacility,a,10)));                                       // IDOR: trip of another facility
  for(String t:List.of("transport_trip_events","transport_dispatch_responses","transport_cost_references"))
   assertEquals(Boolean.TRUE,admin().queryForObject("SELECT relforcerowsecurity FROM pg_class WHERE relnamespace='medicuria_operations'::regnamespace AND relname=?",Boolean.class,t));
 }
}
