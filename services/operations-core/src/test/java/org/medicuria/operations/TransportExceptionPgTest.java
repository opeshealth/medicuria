package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.util.*;
import java.util.concurrent.*;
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

/** M25 trip exceptions, independent resolution and the guarded RESUME / post-dispatch CANCEL. Real PostgreSQL, restricted runtime role, synthetic data. */
final class TransportExceptionPgTest {
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),maker=UUID.randomUUID(),dispatcher=UUID.randomUUID(),driver=UUID.randomUUID(),issuer=UUID.randomUUID(),supervisor=UUID.randomUUID(),other=UUID.randomUUID();
 private final JsonMapper json=JsonMapper.builder().build();
 private void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private DataSource shared;
 private DataSource ds(){if(shared==null)shared=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));return shared;}
 private OperationsStore store(){DataSource d=ds();return new OperationsStore(new JdbcTemplate(d),json,new DataSourceTransactionManager(d),"medicuria_operations_runtime");}
 private TransportService svc(OperationsStore s){return new TransportService(s,new JdbcTemplate(ds()),json);}
 private OperationWorkflow.Actor act(UUID who,UUID c,UUID f,String...p){return new OperationWorkflow.Actor(who,c,f,Set.of(p));}
 private OperationWorkflow.Actor maker(){return act(maker,cell,facility,"m25:create");}
 private OperationWorkflow.Actor dispatch(){return act(dispatcher,cell,facility,"m25:assign","m25:dispatch","m25:arrive","m25:handover","m25:complete","m25:read","m25:track","m25:escalate","m25:cancel","m25:resolve");}
 private OperationWorkflow.Actor driverActor(){return act(driver,cell,facility,"m25:track","m25:read","m25:respond");}
 private OperationWorkflow.Actor supervisor(){return act(supervisor,cell,facility,"m25:resolve","m25:read");}
 private OperationWorkflow.Item next(OperationsStore s,OperationWorkflow.Item i,String action){
  return s.transition(dispatch(),"M25",i.id(),new OperationsApi.TransitionItem(action,i.version(),Map.of(),UUID.randomUUID()));
 }
 private void evidence(UUID item,String action,long version,String ref){
  admin().update("INSERT INTO medicuria_operations.external_evidence(evidence_id,cell_id,facility_id,item_id,for_action,expected_version,evidence_kind,external_ref,issuer_ref,approver_id,valid_from,valid_until,digest_sha256) "+
   "VALUES(?,?,?,?,?,?,'vehicle_driver_qualified',?,'external-synthetic',?,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 hour',repeat('b',64))",UUID.randomUUID(),cell,facility,item,action,version,ref,issuer);
 }
 private String code(Runnable r){try{r.run();return "NO_ERROR";}catch(WorkflowViolation v){return v.getMessage();}}
 private static TransportService.ExceptionRequest req(String kind,Integer delay,String detail,String key){return new TransportService.ExceptionRequest(kind,delay,detail,key);}
 /** A DISPATCHED trip (version 3) assigned to the driver. */
 private OperationWorkflow.Item dispatched(OperationsStore s){
  var vehicle=s.create(maker(),"M25",new OperationsApi.NewItem("VEHICLE",Map.of("title","Ambulance","plate","LT-"+UUID.randomUUID().toString().substring(0,6),"vehicleType","ambulance","inspectionRef","VEH-CERT"),UUID.randomUUID()));
  evidence(vehicle.id(),"QUALIFY_VEHICLE",1,"VEH-CERT");
  vehicle=next(s,vehicle,"QUALIFY_VEHICLE");
  admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,ARRAY['m25:respond']::text[],true,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 hour',clock_timestamp()+interval '2 hours',?,'synthetic-roster') ON CONFLICT DO NOTHING",cell,facility,driver,issuer);
  var trip=s.create(maker(),"M25",new OperationsApi.NewItem("TRIP",Map.of("title","Transfer","vehicleRef",vehicle.id().toString(),"driverRef",driver.toString(),"originRef","FAC-A","destinationRef","FAC-B","transferKind","NON_PATIENT"),UUID.randomUUID()));
  evidence(trip.id(),"ASSIGN",1,vehicle.id().toString());
  trip=next(s,trip,"ASSIGN");
  evidence(trip.id(),"DISPATCH",2,vehicle.id().toString());
  trip=next(s,trip,"DISPATCH");
  assertEquals("DISPATCHED",trip.status());assertEquals(3,trip.version());
  return trip;
 }
 private UUID raise(TransportService t,OperationWorkflow.Actor a,UUID trip,String kind){
  return UUID.fromString(t.raiseException(a,trip,req(kind,"DELAY".equals(kind)?20:null,"Operational note for "+kind,"key-"+UUID.randomUUID())).get("exceptionId").toString());
 }

 private void secondPersonForDelays(){admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M25','escalated_delay_second_person','1'::jsonb,?)",cell,facility,supervisor);}

 @Test void escalatedTripCanOnlyResumeAfterAnIndependentResolutionForThatEpisode(){
  ready();secondPersonForDelays();var s=store();var t=svc(s);var trip=dispatched(s);
  trip=next(s,trip,"ESCALATE");
  assertEquals("ESCALATED",trip.status());
  var esc=trip;
  assertEquals("escalation_resolution_required",code(()->next(s,esc,"RESUME")));
  UUID ex=raise(t,dispatch(),trip.id(),"ESCALATION");
  assertEquals("escalation_resolution_required",code(()->next(s,esc,"RESUME")));
  assertEquals("maker_checker_denied",code(()->t.resolveException(dispatch(),ex,"RESOLVED","Cleared with the receiving site")));
  assertEquals("capability_denied",code(()->t.resolveException(act(other,cell,facility,"m25:read"),ex,"RESOLVED","Cleared with the receiving site")));
  assertEquals("invalid_outcome",code(()->t.resolveException(supervisor(),ex,"DONE","Cleared with the receiving site")));
  assertEquals("invalid_note",code(()->t.resolveException(supervisor(),ex,"RESOLVED","no")));
  t.resolveException(supervisor(),ex,"DISMISSED","Raised against the wrong trip");
  assertEquals("escalation_resolution_required",code(()->next(s,esc,"RESUME")));
  UUID ex2=raise(t,dispatch(),trip.id(),"ESCALATION");
  assertEquals("already_resolved",code(()->t.resolveException(supervisor(),ex,"RESOLVED","Second attempt at the same one")));
  t.resolveException(supervisor(),ex2,"RESOLVED","Cleared with the receiving site");
  var supervisorTransition=act(supervisor,cell,facility,"m25:resolve");
  assertEquals("escalation_resolution_required",code(()->s.transition(supervisorTransition,"M25",esc.id(),new OperationsApi.TransitionItem("RESUME",esc.version(),Map.of(),UUID.randomUUID()))));
  var resumed=next(s,trip,"RESUME");
  assertEquals("DISPATCHED",resumed.status());
  assertEquals("DISPATCHED",admin().queryForObject("SELECT state FROM medicuria_operations.transport_assignments WHERE item_id=?",String.class,trip.id()));
  assertEquals(Boolean.TRUE,admin().queryForObject("SELECT active FROM medicuria_operations.transport_assignments WHERE item_id=?",Boolean.class,trip.id()));
  var again=next(s,resumed,"ESCALATE");
  assertEquals("escalation_resolution_required",code(()->next(s,again,"RESUME")));
  assertEquals(2L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.outbox WHERE item_id=? AND event_type IN('M25_EXCEPTION_RESOLVED','M25_EXCEPTION_DISMISSED')",Long.class,trip.id()));
 }

 /** As shipped one dispatcher raises and answers an escalation, as on the drawn register; a delay nobody escalated and every other kind still need another person. */
 @Test void oneDispatcherAnswersAnEscalationAsShippedAndTheHistorySaysSo(){
  ready();var s=store();var t=svc(s);var trip=dispatched(s);
  UUID delay=raise(t,dispatch(),trip.id(),"DELAY"),issue=raise(t,dispatch(),trip.id(),"VEHICLE_ISSUE");
  next(s,trip,"ESCALATE");
  UUID escalation=raise(t,dispatch(),trip.id(),"ESCALATION");
  t.resolveException(dispatch(),escalation,"RESOLVED","The road is open again");
  assertEquals("maker_checker_denied",code(()->t.resolveException(dispatch(),delay,"RESOLVED","Closed by the same person")));
  assertEquals(Boolean.TRUE,admin().queryForObject("SELECT single_person_allowed FROM medicuria_operations.transport_exception_resolutions WHERE exception_id=?",Boolean.class,escalation));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE cell_id=? AND action='EXCEPTION_WITHOUT_SECOND_PERSON'",Long.class,cell));
  assertEquals("maker_checker_denied",code(()->t.resolveException(dispatch(),issue,"RESOLVED","Closed by the same person")));
 }

 @Test void cancellingADispatchedTripNeedsAnIndependentlyResolvedCancellationRequestAndFreesTheVehicle(){
  ready();var s=store();var t=svc(s);var trip=dispatched(s);
  var d=trip;
  assertEquals("cancellation_approval_required",code(()->next(s,d,"CANCEL")));
  UUID ex=raise(t,driverActor(),trip.id(),"CANCELLATION_REQUEST");
  t.resolveException(supervisor(),ex,"DISMISSED","Patient is still waiting at the pickup point");
  assertEquals("cancellation_approval_required",code(()->next(s,d,"CANCEL")));
  UUID ex2=raise(t,driverActor(),trip.id(),"CANCELLATION_REQUEST");
  t.resolveException(supervisor(),ex2,"RESOLVED","Cancellation confirmed by the requesting ward");
  var cancelled=next(s,trip,"CANCEL");
  assertEquals("CANCELLED",cancelled.status());
  var row=admin().queryForMap("SELECT active,state,ended_at FROM medicuria_operations.transport_assignments WHERE item_id=?",trip.id());
  assertEquals(false,row.get("active"));assertEquals("CANCELLED",row.get("state"));assertNotNull(row.get("ended_at"));
  assertEquals("trip_not_trackable",code(()->t.raiseException(driverActor(),d.id(),req("DELAY",5,"Too late to raise anything","key-after-end"))));
  var early=s.create(maker(),"M25",new OperationsApi.NewItem("TRIP",Map.of("title","Never dispatched"),UUID.randomUUID()));
  assertEquals("CANCELLED",next(s,early,"CANCEL").status());
 }

 @Test void exceptionIntakeIsValidatedIdempotentScopedAndAppearsOnTheTimeline(){
  ready();var s=store();var t=svc(s);var trip=dispatched(s);var id=trip.id();
  assertEquals("invalid_exception",code(()->t.raiseException(dispatch(),id,req("TELEPORT",null,"Some operational detail","key-00000001"))));
  assertEquals("invalid_delay",code(()->t.raiseException(dispatch(),id,req("DELAY",null,"Some operational detail","key-00000002"))));
  assertEquals("invalid_delay",code(()->t.raiseException(dispatch(),id,req("DELAY",1441,"Some operational detail","key-00000003"))));
  assertEquals("invalid_delay",code(()->t.raiseException(dispatch(),id,req("OTHER",5,"Some operational detail","key-00000004"))));
  assertEquals("invalid_detail",code(()->t.raiseException(dispatch(),id,req("OTHER",null,"abc","key-00000005"))));
  assertEquals("invalid_detail",code(()->t.raiseException(dispatch(),id,req("OTHER",null,"x".repeat(301),"key-00000006"))));
  assertEquals("invalid_idempotency_key",code(()->t.raiseException(dispatch(),id,req("OTHER",null,"Some operational detail","k"))));
  assertEquals("trip_not_escalated",code(()->t.raiseException(dispatch(),id,req("ESCALATION",null,"Some operational detail","key-00000007"))));
  assertEquals("not_assigned_driver",code(()->t.raiseException(act(other,cell,facility,"m25:track"),id,req("DELAY",5,"Some operational detail","key-00000008"))));
  assertEquals("capability_denied",code(()->t.raiseException(act(driver,cell,facility,"m25:read"),id,req("DELAY",5,"Some operational detail","key-00000009"))));
  var first=t.raiseException(driverActor(),id,req("DELAY",25,"Road closure on the ring road","key-delay-0001"));
  assertEquals(false,first.get("duplicate"));
  var replay=t.raiseException(driverActor(),id,req("DELAY",25,"Road closure on the ring road","key-delay-0001"));
  assertEquals(true,replay.get("duplicate"));assertEquals(first.get("exceptionId"),replay.get("exceptionId"));
  assertEquals("idempotency_key_reused",code(()->t.raiseException(driverActor(),id,req("DELAY",25,"A different description","key-delay-0001"))));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.transport_exceptions WHERE trip_ref=?",Long.class,id));
  var foreign=act(supervisor,cell,UUID.randomUUID(),"m25:resolve","m25:read","m25:track");
  assertEquals("not_found",code(()->t.resolveException(foreign,UUID.fromString(first.get("exceptionId").toString()),"RESOLVED","Cross-facility attempt here")));
  assertEquals("not_found",code(()->t.exceptions(foreign,id,"ALL",10)));
  assertTrue(t.exceptions(foreign,null,"ALL",10).isEmpty());
  assertEquals("not_found",code(()->t.raiseException(foreign,id,req("DELAY",5,"Cross-facility attempt here","key-00000010"))));
  assertEquals(1,t.exceptions(supervisor(),id,"OPEN",10).size());
  assertEquals(0,t.exceptions(supervisor(),id,"CLOSED",10).size());
  t.resolveException(supervisor(),UUID.fromString(first.get("exceptionId").toString()),"RESOLVED","Road reopened, driver proceeding");
  assertEquals(0,t.exceptions(supervisor(),id,"OPEN",10).size());
  var closed=t.exceptions(supervisor(),id,"CLOSED",10);
  assertEquals(1,closed.size());assertEquals("RESOLVED",closed.getFirst().get("outcome"));
  assertEquals("invalid_state",code(()->t.exceptions(supervisor(),id,"EVERYTHING",10)));
  assertEquals("invalid_limit",code(()->t.exceptions(supervisor(),id,"ALL",0)));
  assertEquals("capability_denied",code(()->t.exceptions(act(driver,cell,facility,"m25:track"),id,"ALL",10)));
  var tl=new TransportBoardService(s,new JdbcTemplate(ds())).timeline(dispatch(),id,100);
  assertEquals(1,tl.stream().filter(r->"EXCEPTION".equals(r.get("source"))).count());
  assertEquals(1,tl.stream().filter(r->"EXCEPTION_RESOLUTION".equals(r.get("source"))).count());
  assertTrue(tl.stream().noneMatch(r->String.valueOf(r.get("kind")).startsWith("EXCEPTION_")));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.outbox WHERE item_id=? AND event_type='M25_EXCEPTION_RAISED'",Long.class,id));
 }

 @Test void exceptionEvidenceIsAppendOnlyForcedRlsAndSelfResolutionIsRefusedByTheDatabaseToo(){
  ready();var s=store();var t=svc(s);var trip=dispatched(s);
  UUID ex=raise(t,driverActor(),trip.id(),"VEHICLE_ISSUE");
  var rt=new JdbcTemplate(ds());
  assertThrows(DataAccessException.class,()->rt.update("UPDATE medicuria_operations.transport_exceptions SET detail='rewritten history'"));
  assertThrows(DataAccessException.class,()->rt.update("DELETE FROM medicuria_operations.transport_exceptions"));
  assertThrows(DataAccessException.class,()->admin().update("UPDATE medicuria_operations.transport_exceptions SET detail='rewritten history' WHERE exception_id=?",ex));
  assertThrows(DataAccessException.class,()->admin().update("INSERT INTO medicuria_operations.transport_exception_resolutions(exception_id,cell_id,facility_id,outcome,note,resolved_by) VALUES(?,?,?,'RESOLVED','self resolved by raiser',?)",ex,cell,facility,driver));
  t.resolveException(supervisor(),ex,"RESOLVED","Vehicle swapped, issue closed");
  assertThrows(DataAccessException.class,()->rt.update("UPDATE medicuria_operations.transport_exception_resolutions SET outcome='DISMISSED'"));
  assertThrows(DataAccessException.class,()->rt.update("DELETE FROM medicuria_operations.transport_exception_resolutions"));
  for(String tbl:List.of("transport_exceptions","transport_exception_resolutions"))
   assertEquals(Boolean.TRUE,admin().queryForObject("SELECT relforcerowsecurity FROM pg_class WHERE relnamespace='medicuria_operations'::regnamespace AND relname=?",Boolean.class,tbl));
  assertEquals(0L,rt.queryForObject("SELECT count(*) FROM medicuria_operations.transport_exceptions",Long.class));
 }

 @Test void twoSimultaneousResolversProduceExactlyOneResolution() throws Exception {
  ready();var s=store();var t=svc(s);var trip=dispatched(s);
  UUID ex=raise(t,driverActor(),trip.id(),"OTHER");
  var second=act(UUID.randomUUID(),cell,facility,"m25:resolve","m25:read");
  var pool=Executors.newFixedThreadPool(2);var gate=new CountDownLatch(1);
  List<Future<String>> f=new ArrayList<>();
  for(var who:List.of(supervisor(),second))f.add(pool.submit(()->{gate.await();return code(()->t.resolveException(who,ex,"RESOLVED","Handled by the on-call supervisor"));}));
  gate.countDown();
  List<String> out=new ArrayList<>();for(var x:f)out.add(x.get(30,TimeUnit.SECONDS));pool.shutdown();
  Collections.sort(out);
  assertEquals(List.of("NO_ERROR","already_resolved"),out);
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.transport_exception_resolutions WHERE exception_id=?",Long.class,ex));
 }
}
