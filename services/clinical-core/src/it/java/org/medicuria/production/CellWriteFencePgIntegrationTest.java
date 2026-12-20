package org.medicuria.production;

import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.*;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.facility.*;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

/**
 * M39 cell write fence (V145) on PostgreSQL 18.6 with the restricted runtime and dispatcher roles and the connection settings the production root uses.
 * A database that has joined a fleet never leaves it, so each test migrates its own disposable database instead of using the shared one. Synthetic data only.
 */
final class CellWriteFencePgIntegrationTest {
 private static final String ROUTE="m39-fence.synthetic";
 private final UUID cell=UUID.randomUUID(),target=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID();
 private String database;

 private static String env(String k){return System.getenv(k);}
 private static String envOr(String k,String d){String v=System.getenv(k);return v==null?d:v;}
 private static String in(String url,String db){return url.replaceFirst("/[A-Za-z0-9_-]+$","/"+db);}
 private static Connection server()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private Connection admin()throws SQLException{return DriverManager.getConnection(in(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),database),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.execute();}}
 private void admin(String sql,Object...a)throws SQLException{try(Connection c=admin()){exec(c,sql,a);}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}

 @BeforeEach void migrate()throws Exception{
  assumeTrue("1".equals(env("MEDICURIA_CC_PG_TEST")));
  String name="m39_fence_"+UUID.randomUUID().toString().replace("-","").substring(0,12);
  try(Connection c=server()){exec(c,"CREATE DATABASE "+name);}
  database=name;
  try(Connection c=admin();Statement s=c.createStatement()){
   for(String dir:List.of("db/migration","db/runtime-authority"))try(var files=Files.list(Path.of(dir))){
    for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingInt((Path p)->Integer.parseInt(p.getFileName().toString().replaceFirst("^[A-Za-z](\\d+)__.*$","$1")))).toList())s.execute(Files.readString(f));
   }
  }
  admin("INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
  admin("INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
  admin("INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,'M39','ACTIVE')",tenant,cell,fac);
 }
 @AfterEach void drop()throws Exception{
  if(database!=null)try(Connection c=server()){exec(c,"DROP DATABASE "+database+" WITH (FORCE)");}
 }

 private ProductionConfig config(UUID cellId,String placements){
  Map<String,String> e=new HashMap<>();
  e.put("MEDICURIA_DEPLOYMENT_PROFILE","nonproduction");e.put("MEDICURIA_CELL_ID",cellId.toString());e.put("MEDICURIA_CELL_TENANT_ID",tenant.toString());
  e.put("MEDICURIA_CLINICAL_BIND","127.0.0.1");e.put("MEDICURIA_CLINICAL_PORT","8480");
  String url=in(env("MEDICURIA_CC_TEST_JDBC_URL"),database);
  for(String db:List.of("MEDICURIA_CLINICAL_DB","MEDICURIA_ROSTER_DB")){e.put(db+"_URL",url);e.put(db+"_USER",env("MEDICURIA_CC_TEST_DB_USER"));e.put(db+"_PASSWORD",env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
  e.put("MEDICURIA_OUTBOX_DB_URL",url);e.put("MEDICURIA_OUTBOX_DB_USER",envOr("MEDICURIA_CC_TEST_DISPATCHER_USER","medicuria_outbox_dispatcher"));e.put("MEDICURIA_OUTBOX_DB_PASSWORD",envOr("MEDICURIA_CC_TEST_DISPATCHER_PASSWORD","cc-ci-only"));
  e.put("MEDICURIA_OIDC_ISSUER","https://idp.synthetic.invalid/realm");e.put("MEDICURIA_OIDC_AUDIENCE","medicuria-clinical");e.put("MEDICURIA_OIDC_JWKS_URI","https://idp.synthetic.invalid/realm/jwks");
  e.put("MEDICURIA_OIDC_JWKS_PINS","pinned-key-0001="+"A".repeat(43));e.put("MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS","3600");
  byte[] key=new byte[32];for(int i=0;i<key.length;i++)key[i]=(byte)(i+1);
  e.put("MEDICURIA_KMS_PROVIDER","file-nonprod");e.put(NonProductionFileKmsProvider.ACK_VARIABLE,NonProductionFileKmsProvider.ACK_PHRASE);
  e.put("MEDICURIA_NONPROD_KMS_KEYS","nonprod-k1="+Base64.getEncoder().encodeToString(key));
  for(String n:List.of("LONGITUDINAL","TRIAGE","FINGERPRINT","QUARANTINE"))e.put("MEDICURIA_KMS_"+n+"_KEY_ID","nonprod-k1");
  if(placements!=null)e.put("MEDICURIA_CELL_PLACEMENTS",placements);
  return ProductionConfig.fromEnvironment(e);
 }
 /** The runtime connection exactly as the production process opens it. */
 private DataSource runtime(UUID cellId,String placements){var cfg=config(cellId,placements);return ProductionCompositionRoot.driverManager(cfg,cfg.clinicalDb());}
 private Connection scoped(DataSource ds,UUID facility,int isolation)throws SQLException{
  Connection c=ds.getConnection();c.setAutoCommit(false);c.setTransactionIsolation(isolation);
  ScopedDbTransaction.bind(c,new TrustedAccessContext(tenant,facility,UUID.randomUUID(),Set.of("patient:register"),Set.of()));return c;
 }
 private Connection scoped(DataSource ds)throws SQLException{return scoped(ds,fac,Connection.TRANSACTION_READ_COMMITTED);}
 /** A real clinical write by the restricted runtime role: a new patient identity. */
 private void write(Connection c,UUID facility)throws SQLException{
  exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,UUID.randomUUID(),facility);
 }
 private void write(Connection c)throws SQLException{write(c,fac);}
 private String attempt(DataSource ds,UUID facility)throws SQLException{
  try(Connection c=scoped(ds,facility,Connection.TRANSACTION_READ_COMMITTED)){write(c,facility);c.commit();return "COMMITTED";}
  catch(SQLException e){assertEquals("55000",e.getSQLState(),e.getMessage());return e.getMessage().replaceFirst("(?s)^ERROR: (\\w+).*","$1");}
 }
 private String attempt(DataSource ds)throws SQLException{return attempt(ds,fac);}
 private long patients()throws SQLException{return count("SELECT count(*) FROM patient_master_index");}
 private void provision(UUID cellId,long epoch)throws SQLException{
  admin("INSERT INTO m39_cell_route_fence(route_key,cell_id,facility_id,placement_epoch,directory_version,state) VALUES(?,?,?,?,1,'ACTIVE')",ROUTE,cellId,fac,epoch);
 }
 private void fence()throws SQLException{admin("UPDATE m39_cell_route_fence SET state='FENCED' WHERE route_key=?",ROUTE);}
 private void reactivate()throws SQLException{admin("UPDATE m39_cell_route_fence SET state='ACTIVE' WHERE route_key=?",ROUTE);}
 private void awaitWaiter(String query)throws Exception{
  for(int i=0;i<200;i++){
   if(count("SELECT count(*) FROM pg_stat_activity WHERE datname=? AND wait_event_type='Lock' AND query LIKE ?",database,query+"%")>0)return;
   Thread.sleep(50);
  }
  fail(query+" never waited for the open transaction");
 }

 @Test void aFencedOrSwitchedCellRefusesTheOldWriter()throws Exception{
  var writer=runtime(cell,ROUTE+"=5");
  provision(cell,5);
  assertEquals("COMMITTED",attempt(writer));
  fence();
  assertEquals("cell_fenced",attempt(writer));
  reactivate();
  assertEquals("COMMITTED",attempt(writer),"rollback before the switch restores the same placement");
  fence();
  admin("UPDATE m39_cell_route_fence SET cell_id=?,placement_epoch=6,directory_version=2,state='ACTIVE' WHERE route_key=?",target,ROUTE);
  assertEquals("cell_placement_stale",attempt(writer),"old cell, old epoch");
  assertEquals("cell_placement_stale",attempt(runtime(target,ROUTE+"=5")),"right cell, old epoch");
  assertEquals("cell_placement_stale",attempt(runtime(cell,ROUTE+"=6")),"wrong cell, right epoch");
  assertEquals("COMMITTED",attempt(runtime(target,ROUTE+"=6")));
  assertEquals(3L,patients(),"no refused write left a row");
 }

 @Test void aStandaloneHospitalKeepsWritingAndEveryUnclearStateIsRefused()throws Exception{
  assertEquals("COMMITTED",attempt(runtime(cell,null)),"no placement was ever provisioned and none is declared");
  assertEquals("cell_placement_not_provisioned",attempt(runtime(cell,ROUTE+"=1")),"a fleet process on a database without a placement");
  provision(cell,1);
  assertEquals("cell_placement_undeclared",attempt(runtime(cell,null)),"a standalone process on a fleet database");
  assertEquals("COMMITTED",attempt(runtime(cell,ROUTE+"=1")));
  assertEquals("cell_placement_unknown",attempt(runtime(cell,ROUTE+"=1"),UUID.randomUUID()),"a facility without a placement");
 }

 @Test void aFenceWaitsForTheWriteInFlightAndStopsTheNextOne()throws Exception{
  provision(cell,5);var writer=runtime(cell,ROUTE+"=5");
  var pool=Executors.newFixedThreadPool(2);
  try(Connection open=scoped(writer)){
   write(open);
   var fence=pool.submit(()->{fence();return null;});
   awaitWaiter("UPDATE m39_cell_route_fence");
   assertFalse(fence.isDone(),"the fence must not overtake an open clinical write");
   var late=pool.submit(()->attempt(writer));
   awaitWaiter("INSERT INTO patient_master_index");
   write(open);
   open.commit();
   fence.get(20,TimeUnit.SECONDS);
   assertEquals("cell_fenced",late.get(20,TimeUnit.SECONDS),"a write that queued behind the fence is refused");
  }finally{pool.shutdownNow();}
  assertEquals(2L,patients(),"only the transaction that held the lease committed");
 }

 @Test void aSnapshotTakenBeforeTheFenceCannotWriteAfterIt()throws Exception{
  provision(cell,5);var writer=runtime(cell,ROUTE+"=5");
  for(int isolation:new int[]{Connection.TRANSACTION_READ_COMMITTED,Connection.TRANSACTION_REPEATABLE_READ,Connection.TRANSACTION_SERIALIZABLE}){
   try(Connection c=scoped(writer,fac,isolation)){
    exec(c,"SELECT count(*) FROM patient_master_index");
    fence();
    assertEquals(isolation==Connection.TRANSACTION_READ_COMMITTED?"55000":"40001",assertThrows(SQLException.class,()->write(c)).getSQLState());
   }
   reactivate();
  }
  assertEquals(0L,patients());
 }

 @Test void firstProvisioningWaitsForStandaloneWritersAndOldSnapshotsCannotMissIt()throws Exception{
  var standalone=runtime(cell,null);var pool=Executors.newSingleThreadExecutor();
  try(Connection open=scoped(standalone);Connection old=scoped(standalone,fac,Connection.TRANSACTION_SERIALIZABLE)){
   exec(old,"SELECT count(*) FROM patient_master_index");
   write(open);
   var provisioning=pool.submit(()->{provision(cell,1);return null;});
   awaitWaiter("INSERT INTO m39_cell_route_fence");
   open.commit();provisioning.get(20,TimeUnit.SECONDS);
   assertEquals("40001",assertThrows(SQLException.class,()->write(old)).getSQLState());
  }finally{pool.shutdownNow();}
  assertEquals(1L,patients());
 }

 @Test void theUnscopedOutboxDispatcherIsFencedToo()throws Exception{
  UUID event=UUID.randomUUID();
  admin("INSERT INTO clinical_outbox(tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES(?,?,?,'bed',?,1,'bed.assigned',1,?,'{}'::jsonb)",tenant,fac,event,UUID.randomUUID(),UUID.randomUUID());
  provision(cell,5);var cfg=config(cell,ROUTE+"=5");
  var dispatcher=new ClinicalOutboxDispatcher(BedProjectionOutbox.connections(ProductionCompositionRoot.driverManager(cfg,cfg.outboxDb())),5,Duration.ofSeconds(1),Duration.ofSeconds(60));
  Instant now=Instant.now().plusSeconds(1);
  assertEquals(1,dispatcher.claim(UUID.randomUUID(),now,5,1).size(),"the active cell dispatches");
  fence();
  assertThrows(Exception.class,()->dispatcher.claim(UUID.randomUUID(),now.plusSeconds(60),5,30));
  assertEquals(1L,count("SELECT delivery_attempts FROM clinical_outbox WHERE event_id=?",event),"the fenced cell claims nothing");
 }

 @Test void everyClinicalTableIsCoveredAndTheRuntimeRoleCannotTouchTheFence()throws Exception{
  assertEquals(0L,count("SELECT count(*) FROM m39_unfenced_clinical_tables()"));
  assertEquals(count("SELECT count(*)-2 FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('r','p')"),count("SELECT count(*) FROM pg_trigger WHERE tgname='m39_cell_write_fence'"));
  admin("CREATE TABLE later_module_table(id int)");
  assertEquals(1L,count("SELECT count(*) FROM m39_unfenced_clinical_tables()"));
  provision(cell,5);
  assertEquals(0L,count("SELECT count(*) FROM m39_unfenced_clinical_tables()"),"joining a fleet covers tables added after V145");
  var runtime=runtime(cell,ROUTE+"=5");
  for(String sql:List.of("SELECT * FROM m39_cell_route_fence","UPDATE m39_cell_route_fence SET state='ACTIVE'","UPDATE m39_cell_write_mode SET write_mode='STANDALONE'",
    "SELECT m39_attach_cell_write_fence()","ALTER TABLE patient_master_index DISABLE TRIGGER m39_cell_write_fence"))
   try(Connection c=runtime.getConnection()){assertEquals("42501",assertThrows(SQLException.class,()->exec(c,sql),sql).getSQLState(),sql);}
  for(String sql:List.of("DELETE FROM m39_cell_route_fence","TRUNCATE m39_cell_route_fence","UPDATE m39_cell_route_fence SET placement_epoch=4","UPDATE m39_cell_route_fence SET cell_id=gen_random_uuid()",
    "UPDATE m39_cell_write_mode SET write_mode='STANDALONE'","DELETE FROM m39_cell_write_mode","TRUNCATE m39_cell_write_mode"))
   assertEquals("23514",assertThrows(SQLException.class,()->admin(sql),sql).getSQLState(),sql+" is refused even for the owner");
 }

 @Test void aFleetProcessRefusesToStartOnAnUncoveredDatabaseOrWithoutItsDeclaration()throws Exception{
  var cfg=config(cell,ROUTE+"=5");var db=ProductionCompositionRoot.driverManager(cfg,cfg.clinicalDb());
  assertEquals("cell_placement_not_declared",refusal(cfg,runtime(cell,null)));
  admin("CREATE TABLE later_module_table(id int)");
  assertEquals("cell_fence_incomplete",refusal(cfg,db));
  admin("SELECT m39_attach_cell_write_fence()");
  assertEquals("roster_unavailable",refusal(cfg,db),"the fence check passed; this test has no roster database");
  for(String bad:List.of("route","route=0","Route=1","route=1,","route=1,route=2","route=1 -c x=y"))
   assertEquals("cell_placements_invalid",assertThrows(ProductionStartupRefused.class,()->config(cell,bad),bad).code());
 }
 private static String refusal(ProductionConfig cfg,DataSource clinical){
  return assertThrows(ProductionStartupRefused.class,()->ProductionCompositionRoot.assemble(cfg,ProductionPorts.discover(),clinical,clinical,PinnedJwksVerifier.https(javax.net.ssl.SSLContext.getDefault()),Clock.systemUTC())).code();
 }
 /** V158: an order of the management plane, delivered by the restricted epoch worker, and its receipt. */
 private String deliver(UUID order,long no,UUID cellId,long epoch,String state)throws SQLException{
  try(Connection c=admin()){
   exec(c,"SET ROLE medicuria_cell_epoch_worker");
   try(PreparedStatement s=c.prepareStatement("SELECT medicuria_clinical_fence.m39_deliver_cell_order(?,?,?,?,?,?,?)::text")){
    Object[] a={order,no,ROUTE,cellId,epoch,no,state};for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);
    try(ResultSet r=s.executeQuery()){r.next();return r.getString(1);}
   }
  }
 }
 @Test void aDeliveredOrderFencesTheClinicalDatabaseOnceAndReportsItsCoverage()throws Exception{
  admin("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_cell_epoch_worker') THEN CREATE ROLE medicuria_cell_epoch_worker LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS; END IF; END $$");
  admin(Files.readString(Path.of("../cell-lifecycle-core/db/cell-ingress/R001__cell_epoch_worker_authority.sql")));
  provision(cell,1);DataSource old=runtime(cell,ROUTE+"=1");assertEquals("COMMITTED",attempt(old));
  admin("CREATE TABLE late_clinical_table(id int)");
  UUID order=UUID.randomUUID();String receipt=deliver(order,5,cell,1,"FENCED");
  assertEquals(receipt,deliver(order,5,cell,1,"FENCED"),"a repeated delivery returns the first receipt");
  assertEquals(0L,count("SELECT count(*) FROM m39_unfenced_clinical_tables()"),"the late table was covered before the receipt");
  assertEquals("cell_fenced",attempt(old));
  assertTrue(assertThrows(SQLException.class,()->deliver(UUID.randomUUID(),4,cell,1,"ACTIVE")).getMessage().contains("cell_order_superseded"));
  deliver(UUID.randomUUID(),6,target,2,"ACTIVE");
  assertEquals("cell_placement_stale",attempt(old));assertEquals("COMMITTED",attempt(runtime(target,ROUTE+"=2")));
  try(Connection c=admin()){
   exec(c,"SET ROLE medicuria_cell_epoch_worker");
   for(String sql:List.of("SELECT 1 FROM patient_master_index","SELECT 1 FROM m39_cell_route_fence","SELECT 1 FROM medicuria_clinical_fence.m39_cell_fence_receipts"))
    assertEquals("42501",assertThrows(SQLException.class,()->exec(c,sql),sql).getSQLState(),sql);
  }
  try(Connection c=old.getConnection()){
   assertEquals("42501",assertThrows(SQLException.class,()->exec(c,"SELECT medicuria_clinical_fence.m39_deliver_cell_order(gen_random_uuid(),9,'x',gen_random_uuid(),1,1,'ACTIVE')")).getSQLState());
  }
 }
}
