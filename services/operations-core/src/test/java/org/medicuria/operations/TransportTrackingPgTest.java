package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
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

/** M25 vehicle telemetry on real PostgreSQL + FORCE RLS + the restricted runtime role. The "provider" is a test double of the signed callback contract. */
final class TransportTrackingPgTest {
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),other=UUID.randomUUID(),maker=UUID.randomUUID();
 private final JsonMapper json=JsonMapper.builder().build();
 private void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private TransportTrackingService svc(Clock clock){
  DataSource ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  JdbcTemplate jdbc=new JdbcTemplate(ds);
  return new TransportTrackingService(new OperationsStore(jdbc,json,new DataSourceTransactionManager(ds),"medicuria_operations_runtime"),jdbc,json,clock);
 }
 private TransportTrackingService svc(){return svc(Clock.systemUTC());}
 private OperationWorkflow.Actor reader(UUID c,UUID f){return new OperationWorkflow.Actor(maker,c,f,Set.of("m25:read"));}
 private UUID vehicle(UUID c,UUID f,String plate){
  UUID id=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) VALUES(?,?,?,'M25','VEHICLE','VEHICLE_AVAILABLE',1,?,?,?::jsonb)",
   id,c,f,maker,maker,"{\"plate\":\""+plate+"\"}");
  return id;
 }
 private byte[] body(String event,UUID vehicle,double lat,double lon,Instant at){
  return ("{\"eventId\":\""+event+"\",\"vehicleRef\":\""+vehicle+"\",\"latitude\":"+lat+",\"longitude\":"+lon+",\"accuracyM\":8,\"speedKmh\":42,\"headingDeg\":270,\"recordedAt\":\""+at+"\"}").getBytes(StandardCharsets.UTF_8);
 }
 private static void rejected(Runnable r){assertEquals("callback_rejected",assertThrows(WorkflowViolation.class,r::run).getMessage());}

 @Test void aFixIsStoredOnceReplaysAreIdempotentAndAForgedBodyUnderTheSameEventIsAConflict(){
  ready();var s=svc();UUID v=vehicle(cell,facility,"AMB-1");Instant at=Instant.now().minusSeconds(5);
  var b=body("evt-1",v,12.3456,-1.5,at);
  assertEquals(TransportTrackingService.PositionStatus.APPLIED,s.applyPosition(cell,facility,"gps1","k1",b));
  assertEquals(TransportTrackingService.PositionStatus.DUPLICATE,s.applyPosition(cell,facility,"gps1","k1",b));
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.vehicle_positions WHERE vehicle_ref=?",Integer.class,v));
  var forged=body("evt-1",v,50.0,5.0,at);
  assertEquals("position_conflict",assertThrows(WorkflowViolation.class,()->s.applyPosition(cell,facility,"gps1","k1",forged)).getMessage());
  assertEquals(TransportTrackingService.PositionStatus.APPLIED,s.applyPosition(cell,facility,"gps2","k1",b),"event ids are scoped per provider");
 }

 @Test void unknownOrForeignVehiclesImplausibleCoordinatesAndStaleOrFutureTimestampsAreRejectedBeforeAnythingIsStored(){
  ready();var s=svc();UUID v=vehicle(cell,facility,"AMB-2");UUID foreign=vehicle(other,UUID.randomUUID(),"AMB-X");Instant at=Instant.now().minusSeconds(5);
  rejected(()->s.applyPosition(cell,facility,"gps1","k1",body("e1",UUID.randomUUID(),1,1,at)));
  rejected(()->s.applyPosition(cell,facility,"gps1","k1",body("e2",foreign,1,1,at)));
  rejected(()->s.applyPosition(cell,facility,"gps1","k1",body("e3",v,91.0,1,at)));
  rejected(()->s.applyPosition(cell,facility,"gps1","k1",body("e4",v,1,181.0,at)));
  rejected(()->s.applyPosition(cell,facility,"gps1","k1",body("e5",v,1,1,Instant.now().plusSeconds(600))));
  rejected(()->s.applyPosition(cell,facility,"gps1","k1",body("e6",v,1,1,Instant.now().minus(Duration.ofHours(30)))));
  rejected(()->s.applyPosition(cell,facility,"gps1","k1","not json".getBytes(StandardCharsets.UTF_8)));
  rejected(()->s.applyPosition(cell,facility,"gps1","k1","{\"eventId\":\"e7\",\"vehicleRef\":\"nope\",\"latitude\":1,\"longitude\":1,\"accuracyM\":1,\"recordedAt\":\"2026-01-01T00:00:00Z\"}".getBytes(StandardCharsets.UTF_8)));
  rejected(()->s.applyPosition(cell,facility,"gps1","k1",("{\"eventId\":\"e8\",\"vehicleRef\":\""+v+"\",\"latitude\":1,\"longitude\":1,\"recordedAt\":\""+at+"\"}").getBytes(StandardCharsets.UTF_8)));
  assertEquals(0,admin().queryForObject("SELECT count(*) FROM medicuria_operations.vehicle_positions WHERE cell_id IN (?,?)",Integer.class,cell,other),"nothing was stored by any rejected call");
 }

 @Test void theDispatchBoardShowsTheLatestFixWithHonestFreshnessAndNeverInventsAPosition(){
  ready();var s=svc();UUID withFix=vehicle(cell,facility,"AMB-3"),old=vehicle(cell,facility,"AMB-4"),none=vehicle(cell,facility,"AMB-5");
  s.applyPosition(cell,facility,"gps1","k1",body("a1",withFix,10.0,10.0,Instant.now().minusSeconds(600)));
  s.applyPosition(cell,facility,"gps1","k1",body("a2",withFix,11.0,11.0,Instant.now().minusSeconds(20)));
  s.applyPosition(cell,facility,"gps1","k1",body("a3",old,5.0,5.0,Instant.now().minus(Duration.ofHours(2))));
  var rows=s.latestPositions(reader(cell,facility),15,50);
  Map<Object,Map<String,Object>> by=new HashMap<>();rows.forEach(r->by.put(r.get("vehicle_id"),r));
  assertEquals("CURRENT",by.get(withFix).get("freshness"));assertEquals(11.0,((Number)by.get(withFix).get("latitude")).doubleValue(),1e-6,"the newest fix wins");
  assertEquals("STALE",by.get(old).get("freshness"),"an old fix is never presented as current");
  assertEquals("NO_FIX",by.get(none).get("freshness"));assertNull(by.get(none).get("latitude"));
  assertEquals("AMB-3",by.get(withFix).get("plate"));assertEquals(false,by.get(withFix).get("on_trip"));
  assertEquals(3,s.latestPositions(reader(cell,facility),15,50).stream().filter(r->by.containsKey(r.get("vehicle_id"))).count());
  assertTrue(s.latestPositions(reader(other,UUID.randomUUID()),15,50).isEmpty(),"another facility sees no vehicles or positions");
  assertEquals("capability_denied",assertThrows(WorkflowViolation.class,()->s.latestPositions(new OperationWorkflow.Actor(maker,cell,facility,Set.of("m25:cancel")),15,50)).getMessage());
  assertThrows(WorkflowViolation.class,()->s.latestPositions(reader(cell,facility),0,50));
  assertThrows(WorkflowViolation.class,()->s.latestPositions(reader(cell,facility),15,101));
 }

 @Test void positionsAreAppendOnlyAndIsolatedByRowLevelSecurityEvenForTheRuntimeRole(){
  ready();var s=svc();UUID v=vehicle(cell,facility,"AMB-6");
  s.applyPosition(cell,facility,"gps1","k1",body("z1",v,1.0,1.0,Instant.now().minusSeconds(3)));
  assertThrows(DataAccessException.class,()->admin().update("UPDATE medicuria_operations.vehicle_positions SET latitude=0 WHERE vehicle_ref=?",v),"even the owner cannot rewrite a fix");
  assertThrows(DataAccessException.class,()->admin().update("DELETE FROM medicuria_operations.vehicle_positions WHERE vehicle_ref=?",v));
  var rt=new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD")));
  assertEquals(0,rt.queryForObject("SELECT count(*) FROM medicuria_operations.vehicle_positions",Integer.class),"an unscoped runtime session sees nothing (FORCE RLS)");
  assertThrows(DataAccessException.class,()->rt.update("DELETE FROM medicuria_operations.vehicle_positions"));
 }

 @Test void concurrentDuplicateDeliveriesOfOneFixStoreExactlyOneRow()throws Exception{
  ready();var s=svc();UUID v=vehicle(cell,facility,"AMB-7");var b=body("race-1",v,3.0,3.0,Instant.now().minusSeconds(2));
  var pool=Executors.newFixedThreadPool(6);var go=new CountDownLatch(1);List<Future<String>> fs=new ArrayList<>();
  for(int i=0;i<6;i++)fs.add(pool.submit(()->{go.await();try{return s.applyPosition(cell,facility,"gps1","k1",b).name();}catch(DataAccessException e){return "DB_"+e.getClass().getSimpleName();}}));
  go.countDown();int applied=0;List<String> others=new ArrayList<>();for(var f:fs){String r=f.get(60,TimeUnit.SECONDS);if(r.equals("APPLIED"))applied++;else others.add(r);}pool.shutdown();
  assertEquals(1,applied,"one winner; others: "+others);
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.vehicle_positions WHERE vehicle_ref=?",Integer.class,v));
 }
}
