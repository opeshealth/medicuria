package org.medicuria.fleet.edge;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.Statement;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * PostgreSQL 18.6 real row-lock, rollback and replay tests.
 * Only disposable CI database is used; this does not instantiate a real
 * clinical command processor or deploy any hospital cell.
 */
class PgCellFenceLeaseIntegrationTest {
 private static final String ROUTE="m39-epoch-lab.example";
 private static final String JWT="synthetic-signed-staff-token";
 private static final String METHOD="POST";
 private static final String PATH="/api/v1/clinical/synthetic-encounter";
 private static final byte[] PAYLOAD="{\"ci\":true}".getBytes(StandardCharsets.UTF_8);
 private static final byte[] KEY="disposable-test-proof-key-not-a-secret-123456789".getBytes(StandardCharsets.UTF_8);
 private static final Instant NOW=Instant.parse("2026-11-07T20:00:00Z");
 private static final Clock CLOCK=Clock.fixed(NOW,ZoneOffset.UTC);
 private static final UUID CELL=UUID.fromString("00000000-0000-4000-8000-0000000000a1");
 private static final UUID FACILITY=UUID.fromString("00000000-0000-4000-8000-0000000000b1");
 private static DataSource datasource;
 private static JdbcTemplate jdbc;
 private PgCellFenceLease lease;
 private CellEpochProof.Issuer issuer;
 private CellEpochProof.Guard guard;
 private CellEpochProof.Binding binding;

 @BeforeAll static void configure() throws Exception {
  assumeTrue("1".equals(System.getenv("MEDICURIA_FLEET_PG_TEST")),
   "requires a disposable PG18.6 container");
  datasource=new DriverManagerDataSource(
   System.getenv("MEDICURIA_FLEET_TEST_JDBC_URL"),
   System.getenv("MEDICURIA_FLEET_TEST_ADMIN_USER"),
   System.getenv("MEDICURIA_FLEET_TEST_ADMIN_PASSWORD"));
  jdbc=new JdbcTemplate(datasource);
  try(Connection c=datasource.getConnection(); Statement statement=c.createStatement()){
   statement.execute(Files.readString(Path.of("db","cell-ingress","V001__m39_cell_epoch_fence.sql")));
   // Twice: the row-security script must be safe to apply again.
   for(int i=0;i<2;i++)statement.execute(Files.readString(Path.of("db","cell-ingress","V002__m39_cell_ingress_row_security.sql")));
  }
 }

 @BeforeEach void reset() {
  jdbc.update("DELETE FROM public.m39_cell_proof_replay WHERE cell_id=?",CELL);
  jdbc.update("DELETE FROM public.m39_cell_route_fence WHERE route_key=?",ROUTE);
  jdbc.update("INSERT INTO public.m39_cell_route_fence(route_key,cell_id,facility_id,"+
    "placement_epoch,directory_version,state) VALUES(?,?,?,?,?,'ACTIVE')",
    ROUTE,CELL,FACILITY,5,9);
  binding=new CellEpochProof.Binding(ROUTE,CELL,FACILITY,5,9);
  lease=new PgCellFenceLease(jdbc,new TransactionTemplate(new DataSourceTransactionManager(datasource)));
  issuer=new CellEpochProof.Issuer("cell-key-ci",KEY,CLOCK);
  guard=new CellEpochProof.Guard(Map.of("cell-key-ci",KEY),CLOCK,lease,lease);
 }
 private String issue(CellEpochProof.Binding b){
  return issuer.issue(b,METHOD,PATH,null,JWT,PAYLOAD);
 }
 private <T> T execute(String proof,CellEpochProof.Binding b,Callable<T> work){
  return guard.execute(proof,b,METHOD,PATH,null,JWT,PAYLOAD,work);
 }
 private String code(Runnable r){
  try{r.run();return "NO_FAILURE";}
  catch(CellEpochProof.Denied e){return e.getMessage();}
 }

 @Test void realPgTransactionAcceptsFirstProofAndPermanentlyRejectsReplay(){
  String p=issue(binding);
  assertEquals("committed",execute(p,binding,()->"committed"));
  assertEquals("cell_proof_replay",code(()->execute(p,binding,()->"never")));
  assertEquals(1,jdbc.queryForObject(
   "SELECT count(*) FROM m39_cell_proof_replay WHERE cell_id=?",Integer.class,CELL));
 }
 @Test void bothFenceTablesForceRowSecurityAndOnlyTheOwnerHasAPolicy(){
  assertEquals(2,jdbc.queryForObject("SELECT count(*) FROM pg_class WHERE oid IN ('public.m39_cell_route_fence'::regclass,'public.m39_cell_proof_replay'::regclass) AND relrowsecurity AND relforcerowsecurity",Integer.class));
  assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM pg_policies p JOIN pg_tables t ON t.schemaname=p.schemaname AND t.tablename=p.tablename "+
   "WHERE p.schemaname='public' AND p.tablename='m39_cell_route_fence' AND p.policyname='m39_cell_route_fence_owner' AND p.cmd='ALL' AND p.roles=ARRAY[t.tableowner]::name[]",Integer.class));
  assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename IN ('m39_cell_route_fence','m39_cell_proof_replay')",Integer.class),"no other policy on either table");
  assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM information_schema.role_table_grants WHERE table_schema='public' AND table_name IN ('m39_cell_route_fence','m39_cell_proof_replay') AND grantee='PUBLIC'",Integer.class));
 }
 @Test void aLoginWithTableGrantsButNoPolicySeesNoPlacementAndCannotRecordANonce(){
  jdbc.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='m39_ingress_probe') THEN CREATE ROLE m39_ingress_probe NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS; END IF; END $$");
  jdbc.execute("GRANT SELECT,UPDATE ON public.m39_cell_route_fence TO m39_ingress_probe");
  jdbc.execute("GRANT SELECT,INSERT ON public.m39_cell_proof_replay TO m39_ingress_probe");
  var tx=new TransactionTemplate(new DataSourceTransactionManager(datasource));
  try{
   // Typed locals: a bare lambda result leaves assertEquals(int,Integer) and assertEquals(long,Long) both applicable.
   Integer visible=tx.execute(st->{jdbc.execute("SET LOCAL ROLE m39_ingress_probe");
    return jdbc.queryForObject("SELECT count(*) FROM public.m39_cell_route_fence",Integer.class);});
   assertEquals(0,visible,"the placement row exists but row security hides it");
   Integer updated=tx.execute(st->{jdbc.execute("SET LOCAL ROLE m39_ingress_probe");
    return jdbc.update("UPDATE public.m39_cell_route_fence SET state='FENCED' WHERE route_key=?",ROUTE);});
   assertEquals(0,updated);
   assertThrows(org.springframework.dao.DataAccessException.class,()->tx.execute(st->{jdbc.execute("SET LOCAL ROLE m39_ingress_probe");
    return jdbc.update("INSERT INTO public.m39_cell_proof_replay(cell_id,nonce,expires_at) VALUES(?,?,now())",CELL,"B".repeat(22));}));
   assertEquals("ACTIVE",jdbc.queryForObject("SELECT state FROM public.m39_cell_route_fence WHERE route_key=?",String.class,ROUTE));
  }finally{
   jdbc.execute("REVOKE ALL ON public.m39_cell_route_fence, public.m39_cell_proof_replay FROM m39_ingress_probe");
  }
 }
 @Test void missingPlacementRowFailsBeforeCommandOrNonceInsert(){
  jdbc.update("DELETE FROM m39_cell_route_fence WHERE route_key=?",ROUTE);
  AtomicInteger commands=new AtomicInteger();
  assertEquals("cell_fence_unknown",code(()->execute(issue(binding),binding,()->{
   commands.incrementAndGet();return "never";})));
  assertEquals(0,commands.get());
  assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM m39_cell_proof_replay",Integer.class));
 }
 @Test void staleEpochOrRouteStateFailsBeforeAnyCommand(){
  String proof=issue(binding);
  jdbc.update("UPDATE m39_cell_route_fence SET placement_epoch=6,directory_version=10 WHERE route_key=?",ROUTE);
  assertEquals("cell_fence_stale",code(()->execute(proof,binding,()->"never")));
  jdbc.update("UPDATE m39_cell_route_fence SET placement_epoch=5,directory_version=9,state='FENCED' WHERE route_key=?",ROUTE);
  assertEquals("cell_fence_stale",code(()->execute(proof,binding,()->"never")));
  assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM m39_cell_proof_replay",Integer.class));
 }
 @Test void replayNonceIsTransactionalAndRolledBackWithFailedClinicalCommand(){
  String proof=issue(binding);
  assertEquals("cell_fenced_command_failed",code(()->execute(proof,binding,
   ()->{throw new IllegalStateException("synthetic clinical failure");})));
  assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM m39_cell_proof_replay",Integer.class));
  assertEquals("retried",execute(proof,binding,()->"retried"));
  assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM m39_cell_proof_replay",Integer.class));
 }
 @Test void replayInsertOutsideAtomicTransactionFailsClosed(){
  var ex=assertThrows(CellEpochProof.Denied.class,
   ()->lease.markFirst(CELL,"A".repeat(22),NOW.plusSeconds(8)));
  assertEquals("cell_fence_unavailable",ex.getMessage());
 }
 @Test void transactionLongReadLockPreventsConcurrentRouteSwitchUntilOperationCommits()throws Exception{
  ExecutorService pool=Executors.newFixedThreadPool(2);
  CountDownLatch entered=new CountDownLatch(1);
  CountDownLatch release=new CountDownLatch(1);
  try{
   String proof=issue(binding);
   Future<String> inFlight=pool.submit(()->execute(proof,binding,()->{
    entered.countDown();
    if(!release.await(10,TimeUnit.SECONDS))
     throw new IllegalStateException("test command timed out");
    return "clinical-write-committed";
   }));
   assertTrue(entered.await(10,TimeUnit.SECONDS),"clinical command obtained FOR SHARE lock");
   Future<Integer> switchCell=pool.submit(()->jdbc.update(
    "UPDATE m39_cell_route_fence SET state='FENCED', placement_epoch=6,"+
     "directory_version=10 WHERE route_key=?",ROUTE));
   // Postgres should report lock waits while clinical transaction holds row.
   boolean sawWait=false;
   for(int i=0;i<60;i++){
    int waiters=jdbc.queryForObject(
     "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type='Lock' "+
     "AND query LIKE 'UPDATE m39_cell_route_fence SET state=%'",Integer.class);
    if(waiters>0){sawWait=true;break;}
    Thread.sleep(100);
   }
   assertTrue(sawWait,"route-switch UPDATE waits for transaction-long fence lock");
   assertFalse(switchCell.isDone(),"a route switch must not overtake a clinical commit");
   release.countDown();
   assertEquals("clinical-write-committed",inFlight.get(15,TimeUnit.SECONDS));
   assertEquals(1,switchCell.get(15,TimeUnit.SECONDS));
   assertEquals("cell_fence_stale",
     code(()->execute(issue(binding),binding,()->"must-not-run")));
  }finally{
   release.countDown();
   pool.shutdownNow();
  }
 }
}
