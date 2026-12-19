package org.medicuria.operations;

import com.zaxxer.hikari.HikariDataSource;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.mock.env.MockEnvironment;
import org.medicuria.operations.domain.OperationWorkflow;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/**
 * M39 cell write fence (V159) on PostgreSQL 18.6 through the real OperationsStore, the restricted runtime login and the pool as the service configures it.
 * A database that joined a fleet never leaves it, so every test migrates its own disposable database. Synthetic data only.
 */
final class CellWriteFencePgTest {
 private static final String ROUTE="m39-ops.synthetic",FENCE="medicuria_operations_fence.";
 private final UUID cell=UUID.randomUUID(),target=UUID.randomUUID(),fac=UUID.randomUUID();
 private final List<HikariDataSource> pools=new ArrayList<>();
 private String database;

 private static String env(String k){return System.getenv("MEDICURIA_OPS_TEST_"+k);}
 private static String in(String url,String db){return url.replaceFirst("/[A-Za-z0-9_-]+$","/"+db);}
 private Connection admin()throws SQLException{return DriverManager.getConnection(in(env("ADMIN_JDBC_URL"),database),env("ADMIN_USER"),env("ADMIN_PASSWORD"));}
 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.execute();}}
 private void admin(String sql,Object...a)throws SQLException{try(Connection c=admin()){exec(c,sql,a);}}
 private String one(String sql,Object...a)throws SQLException{
  try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getString(1);}}
 }

 @BeforeEach void migrate()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  String name="m39_ops_"+UUID.randomUUID().toString().replace("-","").substring(0,12);
  try(Connection c=DriverManager.getConnection(env("ADMIN_JDBC_URL"),env("ADMIN_USER"),env("ADMIN_PASSWORD"))){exec(c,"CREATE DATABASE "+name);}
  database=name;
  try(Connection c=admin();Statement s=c.createStatement();var files=Files.list(Path.of("db/migration"))){
   for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingInt((Path p)->Integer.parseInt(p.getFileName().toString().replaceAll("^V(\\d+)__.*$","$1")))).toList())s.execute(Files.readString(f));
  }
 }
 @AfterEach void drop()throws Exception{
  pools.forEach(HikariDataSource::close);
  if(database!=null)try(Connection c=DriverManager.getConnection(env("ADMIN_JDBC_URL"),env("ADMIN_USER"),env("ADMIN_PASSWORD"))){exec(c,"DROP DATABASE "+database+" WITH (FORCE)");}
 }

 private static MockEnvironment settings(UUID cellId,String placements){
  MockEnvironment e=new MockEnvironment();
  if(cellId!=null)e.setProperty("MEDICURIA_CELL_ID",cellId.toString());
  if(placements!=null)e.setProperty("MEDICURIA_CELL_PLACEMENTS",placements);
  return e;
 }
 /** The pool exactly as the running service gets it from the wiring. */
 private HikariDataSource pool(UUID cellId,String placements){
  HikariDataSource d=new HikariDataSource();d.setJdbcUrl(in(env("JDBC_URL"),database));d.setUsername(env("DB_USER"));d.setPassword(env("DB_PASSWORD"));
  d.setMaximumPoolSize(4);d.setMinimumIdle(0);d.setInitializationFailTimeout(-1);
  CellPlacementWiring.cellPlacementDeclaration(settings(cellId,placements)).postProcessBeforeInitialization(d,"dataSource");
  pools.add(d);return d;
 }
 private OperationsStore store(UUID cellId,String placements){
  var d=pool(cellId,placements);return new OperationsStore(new JdbcTemplate(d),JsonMapper.builder().build(),new DataSourceTransactionManager(d),"medicuria_operations_runtime");
 }
 private String attempt(OperationsStore s,UUID facility){
  var actor=new OperationWorkflow.Actor(UUID.randomUUID(),cell,facility,Set.of("m29:create"));
  try{
   s.create(actor,"M29",new OperationsApi.NewItem("CONFIGURATION",Map.of("title","Synthetic","locationRef","S-"+UUID.randomUUID(),"schemaVersion","v1","changeImpact","Directory"),UUID.randomUUID()));
   return "COMMITTED";
  }catch(org.springframework.dao.DataAccessException e){
   SQLException cause=(SQLException)e.getMostSpecificCause();assertEquals("55000",cause.getSQLState(),cause.getMessage());
   return cause.getMessage().replaceFirst("(?s)^ERROR: (\\w+).*","$1");
  }
 }
 private String attempt(OperationsStore s){return attempt(s,fac);}
 private void provision(UUID cellId,long epoch)throws SQLException{
  admin("INSERT INTO "+FENCE+"m39_cell_route_fence(route_key,cell_id,facility_id,placement_epoch,directory_version,state) VALUES(?,?,?,?,1,'ACTIVE')",ROUTE,cellId,fac,epoch);
 }
 private String deliver(UUID order,long no,UUID cellId,long epoch,String state)throws SQLException{
  return one("SELECT "+FENCE+"m39_deliver_cell_order(?,?,?,?,?,?,?)::text",order,no,ROUTE,cellId,epoch,no,state);
 }
 private String refusal(UUID order,long no,UUID cellId,long epoch,String state){
  return assertThrows(SQLException.class,()->deliver(order,no,cellId,epoch,state)).getMessage().replaceFirst("(?s)^ERROR: (\\w+).*","$1");
 }
 private void awaitWaiter(String query)throws Exception{
  for(int i=0;i<200;i++){
   if(!"0".equals(one("SELECT count(*) FROM pg_stat_activity WHERE datname=? AND wait_event_type='Lock' AND query LIKE ?",database,query+"%")))return;
   Thread.sleep(50);
  }
  fail(query+" never waited for the open transaction");
 }

 @Test void aStandaloneHospitalWritesWithoutAnySettingAndEveryUnclearStateIsRefused()throws Exception{
  assertEquals("COMMITTED",attempt(store(null,null)));
  assertEquals("COMMITTED",attempt(store(cell,null)),"a cell id alone declares nothing");
  assertEquals("cell_placement_not_provisioned",attempt(store(cell,ROUTE+"=1")));
  provision(cell,1);
  assertEquals("cell_placement_undeclared",attempt(store(null,null)));
  assertEquals("COMMITTED",attempt(store(cell,ROUTE+"=1")));
  assertEquals("cell_placement_unknown",attempt(store(cell,ROUTE+"=1"),UUID.randomUUID()));
 }
 @Test void aDeliveredFenceStopsTheOldProcessAndASwitchNeverLetsItBack()throws Exception{
  var old=store(cell,ROUTE+"=5");provision(cell,5);
  assertEquals("COMMITTED",attempt(old));
  UUID fence=UUID.randomUUID();String receipt=deliver(fence,10,cell,5,"FENCED");
  assertEquals(receipt,deliver(fence,10,cell,5,"FENCED"),"a repeated delivery returns the same receipt");
  assertTrue(receipt.contains("\"applied_state\": \"FENCED\"")&&receipt.contains("\"previous_state\": \"ACTIVE\""),receipt);
  assertEquals("cell_fenced",attempt(old));
  assertEquals("cell_order_conflict",refusal(fence,10,cell,5,"ACTIVE"));
  assertEquals("cell_order_superseded",refusal(UUID.randomUUID(),9,cell,5,"ACTIVE"),"an older order cannot reopen the cell");
  deliver(UUID.randomUUID(),11,cell,5,"ACTIVE");
  assertEquals("COMMITTED",attempt(old),"rollback before the switch");
  deliver(UUID.randomUUID(),12,cell,5,"FENCED");
  deliver(UUID.randomUUID(),13,target,6,"ACTIVE");
  assertEquals("cell_placement_stale",attempt(old));
  assertEquals("cell_placement_stale",attempt(store(target,ROUTE+"=5")));
  assertEquals("cell_placement_stale",attempt(store(cell,ROUTE+"=6")));
  assertEquals("COMMITTED",attempt(store(target,ROUTE+"=6")));
  assertEquals("cell_placement_mismatch",refusal(UUID.randomUUID(),14,cell,5,"FENCED"));
  assertEquals("3",one("SELECT count(*) FROM medicuria_operations.items"),"no refused write left a row");
  for(String sql:List.of("UPDATE ","DELETE FROM ","TRUNCATE "))
   assertThrows(SQLException.class,()->admin(sql+FENCE+"m39_cell_fence_receipts"+(sql.startsWith("UPDATE")?" SET covered_tables=1":"")),"receipts are permanent");
 }
 @Test void aFenceDeliveryWaitsForTheWriteInFlightAndStopsTheQueuedOne()throws Exception{
  provision(cell,5);var writer=store(cell,ROUTE+"=5");var raw=pool(cell,ROUTE+"=5");
  var pool=Executors.newFixedThreadPool(2);
  try(Connection open=raw.getConnection()){
   open.setAutoCommit(false);
   exec(open,"SELECT set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true)",cell.toString(),fac.toString());
   exec(open,"INSERT INTO medicuria_operations.command_idempotency(cell_id,facility_id,actor_id,command_id,request_hash) VALUES(?,?,?,?,?)",cell,fac,UUID.randomUUID(),UUID.randomUUID(),"a".repeat(64));
   var fence=pool.submit(()->deliver(UUID.randomUUID(),20,cell,5,"FENCED"));
   awaitWaiter("SELECT "+FENCE);
   assertFalse(fence.isDone(),"the fence must not overtake an open write");
   var late=pool.submit(()->attempt(writer));
   awaitWaiter("INSERT INTO medicuria_operations.command_idempotency");
   open.commit();
   fence.get(20,TimeUnit.SECONDS);
   assertEquals("cell_fenced",late.get(20,TimeUnit.SECONDS));
  }finally{pool.shutdownNow();}
 }
 @Test void concurrentWritersOfOldAndNewCellNeverBothCommitAfterTheSwitch()throws Exception{
  provision(cell,5);var old=store(cell,ROUTE+"=5");var next=store(target,ROUTE+"=6");
  var pool=Executors.newFixedThreadPool(5);var switched=new java.util.concurrent.atomic.AtomicBoolean();var stop=new java.util.concurrent.atomic.AtomicBoolean();
  try{
   List<Future<List<String>>> writers=new ArrayList<>();
   for(int i=0;i<4;i++){
    var mine=i<2?old:next;
    writers.add(pool.submit(()->{List<String> seen=new ArrayList<>();while(!stop.get()){boolean after=switched.get();String r=attempt(mine);if(after)seen.add(r);}return seen;}));
   }
   Thread.sleep(300);
   deliver(UUID.randomUUID(),30,cell,5,"FENCED");deliver(UUID.randomUUID(),31,target,6,"ACTIVE");
   switched.set(true);Thread.sleep(500);stop.set(true);
   for(int i=0;i<4;i++){
    Set<String> seen=new HashSet<>(writers.get(i).get(20,TimeUnit.SECONDS));
    assertEquals(Set.of(i<2?"cell_placement_stale":"COMMITTED"),seen);
   }
  }finally{stop.set(true);pool.shutdownNow();}
 }
 @Test void everyTableIsCoveredIncludingLaterOnesAndTheRuntimeLoginCannotTouchTheFence()throws Exception{
  assertEquals("0",one("SELECT count(*) FROM "+FENCE+"m39_unfenced_tables()"));
  admin("CREATE TABLE medicuria_operations.later_module_table(id int)");
  assertEquals("1",one("SELECT count(*) FROM "+FENCE+"m39_unfenced_tables()"));
  provision(cell,5);
  assertEquals("0",one("SELECT count(*) FROM "+FENCE+"m39_unfenced_tables()"),"joining a fleet covers tables added after V159");
  var placements=CellPlacements.from(settings(cell,ROUTE+"=5")::getProperty);
  try(Connection c=pool(cell,ROUTE+"=5").getConnection()){placements.verify(c);}
  try(Connection c=pool(null,null).getConnection()){assertEquals("cell_placement_not_declared",assertThrows(IllegalStateException.class,()->placements.verify(c)).getMessage());}
  admin("CREATE TABLE medicuria_operations.even_later_table(id int)");
  try(Connection c=pool(cell,ROUTE+"=5").getConnection()){
   assertEquals("cell_fence_incomplete",assertThrows(IllegalStateException.class,()->placements.verify(c)).getMessage());
   for(String sql:List.of("SELECT * FROM "+FENCE+"m39_cell_route_fence","UPDATE "+FENCE+"m39_cell_write_mode SET write_mode='STANDALONE'","SELECT "+FENCE+"m39_attach_cell_write_fence()",
     "SELECT "+FENCE+"m39_deliver_cell_order(gen_random_uuid(),1,'x',gen_random_uuid(),1,1,'ACTIVE')","ALTER TABLE medicuria_operations.items DISABLE TRIGGER m39_cell_write_fence"))
    assertEquals("42501",assertThrows(SQLException.class,()->exec(c,sql),sql).getSQLState(),sql);
  }
  String receipt=deliver(UUID.randomUUID(),40,cell,5,"FENCED");
  assertEquals("0",one("SELECT count(*) FROM "+FENCE+"m39_unfenced_tables()"),"a delivery covers late tables before it confirms");
  assertTrue(receipt.contains("\"covered_tables\": "+one("SELECT count(*) FROM pg_tables WHERE schemaname='medicuria_operations'")),receipt);
  for(String sql:List.of("DELETE FROM "+FENCE+"m39_cell_route_fence","UPDATE "+FENCE+"m39_cell_route_fence SET placement_epoch=4","UPDATE "+FENCE+"m39_cell_write_mode SET write_mode='STANDALONE'","TRUNCATE "+FENCE+"m39_cell_write_mode"))
   assertEquals("23514",assertThrows(SQLException.class,()->admin(sql),sql).getSQLState(),sql);
 }
 @Test void aMalformedDeclarationStopsTheProcess(){
  for(String bad:List.of("route","route=0","Route=1","route=1,","route=1,route=2","route=1 -c x=y"))
   assertEquals("cell_placements_invalid",assertThrows(IllegalStateException.class,()->CellPlacements.from(settings(cell,bad)::getProperty),bad).getMessage());
  assertEquals("cell_id_invalid",assertThrows(IllegalStateException.class,()->CellPlacements.from(settings(null,"route=1")::getProperty)).getMessage());
  assertNull(CellPlacements.from(settings(cell," ")::getProperty).options());
 }
}
