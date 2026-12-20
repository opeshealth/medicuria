package org.medicuria.events;

import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** Durable outbox dispatcher (V026 + R006) and idempotent inbox consumer on a REAL PostgreSQL 18.6 as restricted, non-owner roles. Synthetic data only. */
final class OutboxDispatcherPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static String envOr(String k,String d){String v=System.getenv(k);return v==null?d:v;}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static Connection dispatcherConn()throws SQLException{
  Connection c=DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),envOr("MEDICURIA_CC_TEST_DISPATCHER_USER","medicuria_outbox_dispatcher"),envOr("MEDICURIA_CC_TEST_DISPATCHER_PASSWORD","cc-ci-only"));
  c.setAutoCommit(false);return c;
 }
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),tenant2=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final Instant t0=Instant.now();
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private void fixtures()throws SQLException{
  try(Connection c=admin()){
   exec(c,"UPDATE clinical_outbox SET delivered_at=now() WHERE delivered_at IS NULL AND dead_lettered_at IS NULL"); // isolate: events of earlier tests are not ours
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   for(UUID t:List.of(tenant,tenant2))exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",t,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"O1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant2,cell,fac2,"O2-"+fac2);
  }
 }
 // An aggregate type no production runner consumes: a runner left running by an earlier test in this JVM (e.g. the bed projection) must not take these events.
 private List<UUID> events(int n,UUID t,UUID f)throws SQLException{
  List<UUID> ids=new ArrayList<>();
  try(Connection c=admin()){
   for(int i=0;i<n;i++){UUID e=UUID.randomUUID();ids.add(e);
    exec(c,"INSERT INTO clinical_outbox(tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload,created_at) VALUES(?,?,?,'outbox_dispatch_test',?,1,'outbox_dispatch_test.sent',1,?,'{\"k\":1}'::jsonb,?)",
     t,f,e,UUID.randomUUID(),UUID.randomUUID(),Timestamp.from(t0.minusSeconds(3600+i)));}
  }
  return ids;
 }
 private ClinicalOutboxDispatcher dispatcher(int maxAttempts){return new ClinicalOutboxDispatcher(OutboxDispatcherPgIntegrationTest::dispatcherConn,maxAttempts,Duration.ofSeconds(1),Duration.ofSeconds(60));}

 @Test void claimsAreExclusiveFencedAndDeliveryIsAcknowledgedOnce()throws Exception{
  ready();fixtures();var ids=events(5,tenant,fac);var d=dispatcher(5);UUID a=UUID.randomUUID(),b=UUID.randomUUID();
  var first=d.claim(a,t0,3,60);assertEquals(3,first.size());
  var second=d.claim(b,t0,10,60);
  assertEquals(2,second.size(),"the other worker gets only the unclaimed rows");
  Set<UUID> seen=new HashSet<>();first.forEach(c->seen.add(c.event().eventId()));
  for(var c:second)assertFalse(seen.contains(c.event().eventId()),"no event is leased to two workers");
  assertEquals(1,first.get(0).event().attempt());assertEquals(1L,first.get(0).fence());
  assertTrue(d.markDelivered(first.get(0),t0));
  assertFalse(d.markDelivered(first.get(0),t0),"a second ack of the same claim does nothing");
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE event_id=? AND delivered_at IS NOT NULL AND lease_owner IS NULL",first.get(0).event().eventId()));
  assertTrue(d.claim(UUID.randomUUID(),t0,10,60).stream().noneMatch(c->c.event().eventId().equals(first.get(0).event().eventId())),"delivered events are never claimed again");
 }

 @Test void aLateWorkerCannotAcknowledgeAfterItsLeaseExpiredAndAnotherTookOver()throws Exception{
  ready();fixtures();var ids=events(1,tenant,fac);var d=dispatcher(5);UUID slow=UUID.randomUUID(),fast=UUID.randomUUID();
  var lost=d.claim(slow,t0,1,30).get(0);
  assertTrue(d.claim(fast,t0.plusSeconds(10),1,30).isEmpty(),"still leased");
  var took=d.claim(fast,t0.plusSeconds(31),1,30);assertEquals(1,took.size());assertEquals(2L,took.get(0).fence());assertEquals(2,took.get(0).event().attempt());
  assertFalse(d.markDelivered(lost,t0.plusSeconds(31)),"the slow worker's fence is stale");
  assertFalse(d.markFailed(lost,t0.plusSeconds(31),"SINK_ERROR"),"and it cannot fail the event either");
  assertTrue(d.markDelivered(took.get(0),t0.plusSeconds(32)));
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE event_id=? AND delivered_at IS NOT NULL",ids.get(0)));
 }

 @Test void manyConcurrentWorkersDeliverEveryEventExactlyOnce()throws Exception{
  ready();fixtures();var ids=events(60,tenant,fac);ids.addAll(events(20,tenant2,fac2));
  ConcurrentHashMap<UUID,AtomicInteger> deliveries=new ConcurrentHashMap<>();
  var pool=Executors.newFixedThreadPool(6);var go=new CountDownLatch(1);List<Future<Integer>> fs=new ArrayList<>();
  for(int w=0;w<6;w++){UUID worker=UUID.randomUUID();
   fs.add(pool.submit(()->{go.await();int total=0;var d=dispatcher(5);
    for(int round=0;round<30;round++){var r=d.runOnce(worker,Instant.now(),10,60,e->deliveries.computeIfAbsent(e.eventId(),k->new AtomicInteger()).incrementAndGet());total+=r.delivered();if(r.delivered()==0&&round>3)break;}
    return total;}));}
  go.countDown();int sum=0;for(var f:fs)sum+=f.get(120,TimeUnit.SECONDS);pool.shutdown();
  assertEquals(80,sum);
  for(UUID id:ids)assertEquals(1,deliveries.getOrDefault(id,new AtomicInteger()).get(),"event "+id+" published once");
  assertEquals(80L,count("SELECT count(*) FROM clinical_outbox WHERE delivered_at IS NOT NULL AND tenant_id IN (?,?)",tenant,tenant2));
 }

 @Test void failuresBackOffThenDeadLetterAndNeverFakeDelivery()throws Exception{
  ready();fixtures();var ids=events(1,tenant,fac);var d=dispatcher(3);UUID w=UUID.randomUUID();
  Instant now=t0;
  var r1=d.runOnce(w,now,5,30,e->{throw new IllegalStateException("broker down");});assertEquals(1,r1.failed());assertEquals(0,r1.deadLettered());
  assertEquals(0,d.runOnce(w,now,5,30,e->{throw new IllegalStateException("x");}).failed()+0,"not due yet: backoff holds the event back");
  assertEquals("SINK_ERROR",countStr("SELECT last_error_class FROM clinical_outbox WHERE event_id=?",ids.get(0)));
  now=now.plusSeconds(2);
  var r2=d.runOnce(w,now,5,30,e->{throw new IllegalStateException("broker down");});assertEquals(1,r2.failed());assertEquals(0,r2.deadLettered());
  now=now.plusSeconds(5);
  var r3=d.runOnce(w,now,5,30,e->{throw new IllegalStateException("broker down");});assertEquals(1,r3.deadLettered(),"the third failed attempt dead-letters");
  assertEquals(3L,count("SELECT delivery_attempts FROM clinical_outbox WHERE event_id=?",ids.get(0)));
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE event_id=? AND dead_lettered_at IS NOT NULL AND delivered_at IS NULL",ids.get(0)));
  assertTrue(d.claim(w,now.plusSeconds(3600),5,30).isEmpty(),"a dead-lettered event is never retried automatically");
 }
 private String countStr(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getString(1);}}}

 @Test void aSuccessfulRetryAfterFailureDelivers()throws Exception{
  ready();fixtures();var ids=events(1,tenant,fac);var d=dispatcher(5);UUID w=UUID.randomUUID();
  d.runOnce(w,t0,5,30,e->{throw new IllegalStateException("flaky");});
  var ok=d.runOnce(w,t0.plusSeconds(2),5,30,e->{});assertEquals(1,ok.delivered());
  assertEquals(2L,count("SELECT delivery_attempts FROM clinical_outbox WHERE event_id=? AND delivered_at IS NOT NULL",ids.get(0)));
 }

 @Test void theDispatcherRoleCanChangeDispatchStateOnlyAndTheContentIsImmutableEvenForTheOwner()throws Exception{
  ready();fixtures();var ids=events(1,tenant,fac);
  for(String sql:List.of("UPDATE clinical_outbox SET payload='{}'::jsonb","UPDATE clinical_outbox SET event_type='x.y'","UPDATE clinical_outbox SET tenant_id=gen_random_uuid()","DELETE FROM clinical_outbox",
    "INSERT INTO clinical_outbox(tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) SELECT tenant_id,facility_id,gen_random_uuid(),aggregate_type,aggregate_id,9,event_type,1,correlation_id,payload FROM clinical_outbox",
    "SELECT * FROM patient_master_index","SELECT * FROM encounter_diagnoses","UPDATE ward_units SET status='CLOSED'")){
   try(Connection c=dispatcherConn()){assertThrows(SQLException.class,()->{try(Statement st=c.createStatement()){st.execute(sql);}},sql);}
  }
  try(Connection c=admin()){assertThrows(SQLException.class,()->exec(c,"UPDATE clinical_outbox SET payload='{}'::jsonb WHERE event_id=?",ids.get(0)),"the content trigger applies to the owner too");}
  try(Connection c=runtime()){c.setAutoCommit(false);ScopedDbTransaction.bind(c,new TrustedAccessContext(tenant,fac,UUID.randomUUID(),Set.of(),Set.of()));
   assertThrows(SQLException.class,()->{try(Statement st=c.createStatement()){st.execute("UPDATE clinical_outbox SET delivered_at=now()");}},"the clinical runtime role cannot mark delivery");}
  var d=dispatcher(5);var c=d.claim(UUID.randomUUID(),t0,1,30).get(0);assertTrue(d.markDelivered(c,t0));
  try(Connection x=admin()){assertThrows(SQLException.class,()->exec(x,"UPDATE clinical_outbox SET delivered_at=NULL WHERE event_id=?",ids.get(0)),"delivery is final");}
 }

 // ---- inbox ----
 private ClinicalInboxConsumer inbox(UUID t,UUID f){
  return new ClinicalInboxConsumer(()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,new TrustedAccessContext(t,f,UUID.randomUUID(),Set.of(),Set.of()));return c;});
 }
 private ClinicalInboxConsumer.Handler wardEffect(UUID t,UUID f,String code){
  return c->exec(c,"INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,revision,created_at) VALUES(?,?,?,?,?,'ACTIVE',1,now())",t,f,UUID.randomUUID(),code,"Inbox Effect");
 }

 @Test void inboxProcessesOnceReplaysAreDuplicatesAndAFailingHandlerCanBeRetried()throws Exception{
  ready();fixtures();UUID ev=UUID.randomUUID();var in=inbox(tenant,fac);
  assertThrows(IllegalStateException.class,()->in.process(tenant,fac,"bed-projection",ev,t0,c->{wardEffect(tenant,fac,"FAIL1").handle(c);throw new SQLException("boom");}));
  assertEquals(0L,count("SELECT count(*) FROM ward_units WHERE ward_code='FAIL1'"+" AND tenant_id=?",tenant),"the failed handler's effects rolled back");
  assertEquals(0L,count("SELECT count(*) FROM clinical_inbox WHERE event_id=?",ev),"and so did the marker");
  assertEquals(ClinicalInboxConsumer.Outcome.PROCESSED,in.process(tenant,fac,"bed-projection",ev,t0,wardEffect(tenant,fac,"OK1")));
  assertEquals(ClinicalInboxConsumer.Outcome.DUPLICATE,in.process(tenant,fac,"bed-projection",ev,t0,wardEffect(tenant,fac,"OK2")));
  assertEquals(1L,count("SELECT count(*) FROM ward_units WHERE ward_code='OK1'"+" AND tenant_id=?",tenant));assertEquals(0L,count("SELECT count(*) FROM ward_units WHERE ward_code='OK2'"+" AND tenant_id=?",tenant),"the replay ran nothing");
  assertEquals(ClinicalInboxConsumer.Outcome.PROCESSED,in.process(tenant,fac,"another-consumer",ev,t0,wardEffect(tenant,fac,"OK3")),"consumers are independent");
  assertEquals(1L,count("SELECT count(*) FROM clinical_inbox WHERE event_id=? AND consumer_id='bed-projection' AND processed_at IS NOT NULL",ev));
  assertThrows(IllegalArgumentException.class,()->in.process(tenant,fac,"Bad Consumer!",ev,t0,c->{}));
 }

 @Test void concurrentDuplicateDeliveriesHaveExactlyOneEffectAndOtherFacilitiesCannotConsumeForUs()throws Exception{
  ready();fixtures();UUID ev=UUID.randomUUID();var in=inbox(tenant,fac);int n=6;var pool=Executors.newFixedThreadPool(n);var go=new CountDownLatch(1);List<Future<ClinicalInboxConsumer.Outcome>> fs=new ArrayList<>();
  for(int i=0;i<n;i++)fs.add(pool.submit(()->{go.await();return in.process(tenant,fac,"bed-projection",ev,t0,wardEffect(tenant,fac,"RACE"+UUID.randomUUID().toString().substring(0,6).toUpperCase()));}));
  go.countDown();int processed=0,dup=0;for(var f:fs){if(f.get(60,TimeUnit.SECONDS)==ClinicalInboxConsumer.Outcome.PROCESSED)processed++;else dup++;}pool.shutdown();
  assertEquals(1,processed);assertEquals(n-1,dup);assertEquals(1L,count("SELECT count(*) FROM ward_units WHERE ward_code LIKE 'RACE%' AND facility_id=?",fac));
  var wrongScope=inbox(tenant2,fac2);
  assertThrows(IllegalStateException.class,()->wrongScope.process(tenant,fac,"bed-projection",UUID.randomUUID(),t0,c->{}),"a connection bound to another facility cannot write this facility's inbox");
 }
}
