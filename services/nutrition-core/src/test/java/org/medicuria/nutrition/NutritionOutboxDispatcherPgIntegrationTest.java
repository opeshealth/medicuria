package org.medicuria.nutrition;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.nutrition.domain.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * M26 V002: audited clinical feeds and the fenced outbox relay against real PostgreSQL 18.x as the restricted runtime role and the
 * dispatcher role. Opt-in via MEDICURIA_NUTRITION_PG_TEST=1. All identities are SYNTHETIC.
 */
class NutritionOutboxDispatcherPgIntegrationTest {
 static String url,adminUser,adminPassword;
 static final String RUNTIME_PASSWORD="m26-ci-only",DISPATCH_PASSWORD="m26-dispatch-ci";
 JdbcTemplate admin;DriverManagerDataSource dispatcherDs;OrderService orders;
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID();
 Actor integrator;

 @BeforeAll static void env(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_NUTRITION_PG_TEST")));
  url=System.getenv("MEDICURIA_NUTRITION_TEST_JDBC_URL");
  adminUser=System.getenv("MEDICURIA_NUTRITION_TEST_ADMIN_USER");
  adminPassword=System.getenv("MEDICURIA_NUTRITION_TEST_ADMIN_PASSWORD");
 }
 @BeforeEach void setUp()throws Exception{
  DriverManagerDataSource ads=new DriverManagerDataSource(url,adminUser,adminPassword);
  admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_nutrition_runtime') THEN "+
   "CREATE ROLE medicuria_nutrition_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+RUNTIME_PASSWORD+"'; END IF; END $$");
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_nutrition_dispatcher') THEN "+
   "CREATE ROLE medicuria_nutrition_dispatcher LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+DISPATCH_PASSWORD+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_nutrition CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted().toList())s.execute(Files.readString(f));
  }
  DriverManagerDataSource rds=new DriverManagerDataSource(url,"medicuria_nutrition_runtime",System.getenv().getOrDefault("MEDICURIA_NUTRITION_TEST_DB_PASSWORD",RUNTIME_PASSWORD));
  Db db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),Clock.systemUTC(),"medicuria_nutrition_runtime",24,120,"UTC");
  orders=new OrderService(db);
  integrator=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.CLINICAL_FEED));
  dispatcherDs=new DriverManagerDataSource(url,"medicuria_nutrition_dispatcher",DISPATCH_PASSWORD);
 }
 static UUID k(){return UUID.randomUUID();}
 long count(String sql,Object...args){return admin.queryForObject(sql,Long.class,args);}
 NutritionOutboxDispatcher dispatcher(int maxAttempts){
  return new NutritionOutboxDispatcher(()->{Connection c=dispatcherDs.getConnection();c.setAutoCommit(false);return c;},maxAttempts,Duration.ofSeconds(1),Duration.ofSeconds(8));
 }
 UUID patient(String ward,String bed,long version){
  UUID p=UUID.randomUUID();
  assertEquals(200,orders.feedPatient(integrator,k(),p,new OrderService.PatientContext(k(),version,"SYNTHETIC-"+p.toString().substring(0,6),ward,bed,true,Instant.now())).status());
  return p;
 }

 @Test void everyAppliedFeedIsAuditedWithAnOutboxEventThatCarriesNoClinicalContent(){
  UUID p=patient("W1","B01",1);
  assertEquals(1L,count("SELECT count(*) FROM medicuria_nutrition.audit_events WHERE action='FEED_APPLIED' AND aggregate_type='PATIENT_CONTEXT'"));
  UUID same=k();
  var ctx=new OrderService.PatientContext(same,2,"SYNTHETIC-MOVED","W2","B07",true,Instant.now());
  assertEquals(200,orders.feedPatient(integrator,k(),p,ctx).status());
  assertEquals(200,orders.feedPatient(integrator,k(),p,ctx).status(),"redelivery of the same source event is a no-op");
  assertEquals(2L,count("SELECT count(*) FROM medicuria_nutrition.audit_events WHERE aggregate_id=?",p));
  assertEquals("true",admin.queryForObject("SELECT details->>'locationChanged' FROM medicuria_nutrition.audit_events WHERE aggregate_id=? ORDER BY occurred_at DESC LIMIT 1",String.class,p),
   "a bed move is visible to downstream review");
  assertEquals("false",admin.queryForObject("SELECT details->>'locationChanged' FROM medicuria_nutrition.audit_events WHERE aggregate_id=? ORDER BY occurred_at ASC LIMIT 1",String.class,p));
  assertEquals(200,orders.feedAllergies(integrator,k(),p,new OrderService.Allergies(k(),1,List.of("PEANUT","MILK"),Instant.now())).status());
  assertEquals(200,orders.feedFasting(integrator,k(),UUID.randomUUID(),new OrderService.FastingFeed(k(),p,1,"ACTIVE","PRE_PROCEDURE",Instant.now(),null,Instant.now())).status());
  assertEquals(count("SELECT count(*) FROM medicuria_nutrition.audit_events"),count("SELECT count(*) FROM medicuria_nutrition.outbox"));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_nutrition.outbox WHERE payload::text ILIKE '%PEANUT%' OR payload::text ILIKE '%SYNTHETIC%' OR payload::text ILIKE '%W2%'"),
   "outbox payloads hold ids, status and version only");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_nutrition.audit_events WHERE aggregate_type='ALLERGY_SNAPSHOT'"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_nutrition.audit_events WHERE aggregate_type='FASTING'"));
 }

 @Test void theRelayDeliversOnceFencesStaleWorkersBacksOffAndDeadLetters()throws Exception{
  for(int i=0;i<4;i++)patient("W1","B0"+i,1);
  long events=count("SELECT count(*) FROM medicuria_nutrition.outbox");assertEquals(4,events);
  var d=dispatcher(2);List<UUID> seen=new ArrayList<>();Instant now=Instant.now();
  var run=d.runOnce(k(),now,100,60,e->seen.add(e.eventId()));
  assertEquals(4,run.delivered());assertEquals(4,new HashSet<>(seen).size());
  assertEquals(0,d.runOnce(k(),now,100,60,e->fail("published events are final")).delivered());
  assertEquals(4L,count("SELECT count(*) FROM medicuria_nutrition.outbox WHERE published_at IS NOT NULL"));
  // failure path
  patient("W1","B09",1);
  var failing=dispatcher(2);
  var r1=failing.runOnce(k(),now,100,60,e->{throw new IllegalStateException("sink down");});
  assertEquals(1,r1.failed());assertEquals(0,r1.deadLettered());
  assertEquals(0,failing.runOnce(k(),now,100,60,e->fail("not due")).delivered(),"backoff holds the retry back");
  assertEquals(1,failing.runOnce(k(),now.plusSeconds(30),100,60,e->{throw new IllegalStateException("still down");}).deadLettered());
  assertEquals(1L,count("SELECT count(*) FROM medicuria_nutrition.outbox WHERE dead_lettered_at IS NOT NULL AND published_at IS NULL"));
  assertEquals(0,failing.runOnce(k(),now.plusSeconds(300),100,60,e->fail("dead")).delivered());
  // fencing
  patient("W1","B10",1);
  UUID slow=k(),fast=k();
  var stale=d.claim(slow,now,10,5);assertEquals(1,stale.size());
  var takeover=d.claim(fast,now.plusSeconds(10),10,60);assertEquals(1,takeover.size());
  assertTrue(takeover.get(0).fence()>stale.get(0).fence());
  assertFalse(d.markPublished(stale.get(0),now.plusSeconds(11)),"a worker whose lease lapsed cannot acknowledge");
  assertTrue(d.markPublished(takeover.get(0),now.plusSeconds(11)));
  // concurrent relays never claim the same event twice
  for(int i=0;i<8;i++)patient("W3","B"+i,1);
  var pool=Executors.newFixedThreadPool(4);var go=new CountDownLatch(1);List<Future<List<NutritionOutboxDispatcher.Claim>>> fs=new ArrayList<>();
  for(int i=0;i<4;i++)fs.add(pool.submit(()->{go.await();return dispatcher(3).claim(k(),Instant.now().plusSeconds(500),100,60);}));
  go.countDown();Set<UUID> claimed=new HashSet<>();int total=0;
  for(var f:fs)for(var c:f.get(60,TimeUnit.SECONDS)){total++;claimed.add(c.event().eventId());}
  pool.shutdown();assertEquals(8,total);assertEquals(total,claimed.size());
 }

 @Test void relayAndRuntimeRolesKeepTheirOwnAuthorityAndEventContentIsImmutable()throws Exception{
  patient("W1","B01",1);dispatcher(2).claim(k(),Instant.now(),10,60);
  try(Connection c=dispatcherDs.getConnection();Statement st=c.createStatement()){
   assertThrows(SQLException.class,()->st.execute("UPDATE medicuria_nutrition.outbox SET payload='{}'::jsonb"),"relay cannot change event content");
   assertThrows(SQLException.class,()->st.execute("DELETE FROM medicuria_nutrition.outbox"));
   assertThrows(SQLException.class,()->st.execute("SELECT 1 FROM medicuria_nutrition.patient_context LIMIT 1"));
   assertThrows(SQLException.class,()->st.execute("INSERT INTO medicuria_nutrition.outbox(event_id,cell_id,facility_id,event_type,aggregate_id,payload) VALUES(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'x',gen_random_uuid(),'{}')"));
  }
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("UPDATE medicuria_nutrition.outbox SET payload='{\"x\":1}'::jsonb"),"even the owner cannot edit event content");
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("DELETE FROM medicuria_nutrition.outbox"));
  var d=dispatcher(2);var claims=d.claim(k(),Instant.now().plusSeconds(500),10,60);
  assertTrue(d.markPublished(claims.get(0),Instant.now().plusSeconds(501)));
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("UPDATE medicuria_nutrition.outbox SET published_at=NULL"),"a published event is final");
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("UPDATE medicuria_nutrition.outbox SET fence=0"),"fence only moves forward");
  var runtime=new DriverManagerDataSource(url,"medicuria_nutrition_runtime",System.getenv().getOrDefault("MEDICURIA_NUTRITION_TEST_DB_PASSWORD",RUNTIME_PASSWORD));
  try(Connection c=runtime.getConnection();Statement st=c.createStatement()){
   assertThrows(SQLException.class,()->st.execute("UPDATE medicuria_nutrition.outbox SET published_at=now()"),"the request path cannot mark events published");
  }
 }
}
