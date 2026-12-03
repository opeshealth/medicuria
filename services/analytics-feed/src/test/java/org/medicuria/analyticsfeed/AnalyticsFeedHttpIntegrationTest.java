package org.medicuria.analyticsfeed;

import static org.junit.jupiter.api.Assertions.*;

import com.nimbusds.jose.*;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.*;
import java.net.URI;
import java.net.http.*;
import java.nio.file.*;
import java.security.*;
import java.security.interfaces.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.Date;
import java.util.concurrent.*;
import java.util.regex.*;
import java.util.stream.Stream;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.support.*;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.web.server.servlet.context.ServletWebServerApplicationContext;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.*;
import org.springframework.security.oauth2.jwt.*;
import org.medicuria.analytics.Platform;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** The feed against the real analytics-core over HTTP, reading the real privacy-core outbox on real PostgreSQL. Synthetic data only. */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class AnalyticsFeedHttpIntegrationTest {
 static final UUID CELL=UUID.fromString("38000000-0000-4000-8000-000000000001"),FAC=UUID.fromString("38000000-0000-4000-8000-000000000002"),OTHER=UUID.fromString("38000000-0000-4000-8000-000000000003"),
  REGISTRAR=UUID.fromString("38000000-0000-4000-8000-000000000004"),VERIFIER=UUID.fromString("38000000-0000-4000-8000-000000000005"),FEED=UUID.fromString("38000000-0000-4000-8000-000000000006");
 static final String PW=System.getenv().getOrDefault("MEDICURIA_ANALYTICS_FEED_TEST_RUNTIME_PASSWORD","feed-ci-only"),PRIVACY_PW=System.getenv().getOrDefault("MEDICURIA_ANALYTICS_FEED_TEST_PRIVACY_PASSWORD","feed-ci-only"),FEED_PW="feed-ci-only";
 static RSAPublicKey publicKey;
 static final JsonMapper JSON=JsonMapper.builder().build();
 final HttpClient http=HttpClient.newHttpClient();
 final Feed.Scope scope=new Feed.Scope(CELL,FAC);
 final Feed.Source source=Feed.loadSources(Path.of("config","feed-sources.json")).stream().filter(s->s.key().equals("m32.privacy")).findFirst().orElseThrow();
 RSAPrivateKey privateKey;ConfigurableApplicationContext app;String base;
 static String env(String n){return System.getenv(n);}
 static String url(){return env("MEDICURIA_ANALYTICS_FEED_TEST_JDBC_URL");}
 Connection admin()throws SQLException{return DriverManager.getConnection(url(),env("MEDICURIA_ANALYTICS_FEED_TEST_ADMIN_USER"),env("MEDICURIA_ANALYTICS_FEED_TEST_ADMIN_PASSWORD"));}
 void exec(String sql)throws Exception{try(Connection c=admin();Statement s=c.createStatement()){s.execute(sql);}}
 void role(String n,String pw)throws Exception{exec("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='"+n+"') THEN CREATE ROLE "+n+" LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD '"+pw+"';END IF;END $$");}
 long count(String sql)throws Exception{try(Connection c=admin();Statement s=c.createStatement();ResultSet r=s.executeQuery(sql)){r.next();return r.getLong(1);}}
 @Configuration(proxyBeanMethods=false)
 static class LocalVerification{
  @Bean static BeanDefinitionRegistryPostProcessor replaceDecoder(){
   return new BeanDefinitionRegistryPostProcessor(){
    @Override public void postProcessBeanDefinitionRegistry(BeanDefinitionRegistry r){
     r.removeBeanDefinition("hrJwtDecoder");
     r.registerBeanDefinition("hrJwtDecoder",BeanDefinitionBuilder.genericBeanDefinition(JwtDecoder.class,()->NimbusJwtDecoder.withPublicKey(publicKey).build()).getBeanDefinition());
    }
    @Override public void postProcessBeanFactory(org.springframework.beans.factory.config.ConfigurableListableBeanFactory f){}
   };
  }
 }
 @BeforeAll void start()throws Exception{
  Assumptions.assumeTrue("1".equals(env("MEDICURIA_ANALYTICS_FEED_PG_TEST")));
  KeyPairGenerator g=KeyPairGenerator.getInstance("RSA");g.initialize(2048);KeyPair kp=g.generateKeyPair();publicKey=(RSAPublicKey)kp.getPublic();privateKey=(RSAPrivateKey)kp.getPrivate();
  role("medicuria_analytics_runtime",PW);role("medicuria_privacy_runtime",PRIVACY_PW);role("medicuria_analytics_feed_runtime",FEED_PW);role("medicuria_analytics_feed_reader",FEED_PW);
  app=new SpringApplicationBuilder(Platform.class,LocalVerification.class).properties(Map.of("server.port","0","spring.datasource.url",url(),"spring.datasource.username","medicuria_analytics_runtime","spring.datasource.password",PW,"spring.sql.init.mode","never","medicuria.analytics.db-runtime-role","medicuria_analytics_runtime","medicuria.analytics.facility-zone","UTC")).run();
  base="http://127.0.0.1:"+((ServletWebServerApplicationContext)app).getWebServer().getPort();
 }
 @AfterAll void stop(){if(app!=null)app.close();}
 @BeforeEach void schema()throws Exception{
  Assumptions.assumeTrue("1".equals(env("MEDICURIA_ANALYTICS_FEED_PG_TEST")));
  exec("DROP SCHEMA IF EXISTS medicuria_analytics CASCADE;DROP SCHEMA IF EXISTS medicuria_privacy CASCADE;DROP SCHEMA IF EXISTS medicuria_analytics_feed CASCADE;");
  for(String dir:List.of("../analytics-core/db/migration","../privacy-core/db/migration","db/migration"))
   try(Stream<Path> f=Files.list(Path.of(dir))){for(Path p:f.filter(x->x.toString().endsWith(".sql")).sorted().toList())exec(Files.readString(p));}
  exec(Feed.authoritySql(source,"medicuria_analytics_feed_reader"));
 }
 String token(UUID actor,UUID facility,String... grants)throws Exception{
  var c=new JWTClaimsSet.Builder().subject(actor.toString()).claim("medicuria_cell",CELL.toString()).claim("medicuria_facility",facility.toString()).claim("medicuria_permissions",List.of(grants)).claim("medicuria_grant_expires",Instant.now().getEpochSecond()+600).expirationTime(Date.from(Instant.now().plusSeconds(600))).build();
  SignedJWT j=new SignedJWT(new JWSHeader(JWSAlgorithm.RS256),c);j.sign(new RSASSASigner(privateKey));return j.serialize();
 }
 HttpResponse<String> post(String path,String token,Object body)throws Exception{
  return http.send(HttpRequest.newBuilder(URI.create(base+path)).header("Authorization","Bearer "+token).header("Idempotency-Key",UUID.randomUUID().toString()).header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(body))).build(),HttpResponse.BodyHandlers.ofString());
 }
 /** Registers through the real API. verify=false leaves the source unverified, which M28 must refuse. */
 UUID register(boolean verify)throws Exception{
  var r=post("/api/v1/analytics/sources",token(REGISTRAR,FAC,"m28:source_manage"),Map.of("sourceKey",source.key(),"name","Synthetic privacy outbox","domain","OPERATIONS","ownerRef","synthetic-owner","contractVersion",1,"requiredFields",List.of("event_type"),"maxLatenessMinutes",1440,"maxStalenessMinutes",1440));
  assertEquals(201,r.statusCode(),r.body());
  JsonNode n=JSON.readTree(r.body());UUID id=UUID.fromString(n.get("id").asString());
  if(verify){var v=post("/api/v1/analytics/sources/"+id+"/verification",token(VERIFIER,FAC,"m28:source_verify"),Map.of("expectedVersion",n.get("version").asLong(),"approve",true,"note","synthetic"));assertEquals(200,v.statusCode(),v.body());}
  return id;
 }
 Feed feed(UUID target,String baseUrl){
  Feed.Connections reader=()->DriverManager.getConnection(url(),"medicuria_analytics_feed_reader",FEED_PW);
  return new Feed(()->DriverManager.getConnection(url(),"medicuria_analytics_feed_runtime",FEED_PW),Map.of(source.key(),reader),List.of(source),List.of(scope),baseUrl,s->token(FEED,s.facility(),"m28:ingest"),Duration.ofMinutes(5),200,100);
 }
 UUID outbox(UUID facility,String type)throws Exception{
  UUID id=UUID.randomUUID();
  try(Connection c=admin()){
   c.setAutoCommit(false);
   try(PreparedStatement p=c.prepareStatement("INSERT INTO medicuria_privacy.audit_events(event_id,cell_id,facility_id,aggregate_type,aggregate_id,action,aggregate_version,actor_id,command_id,digest_sha256) VALUES(?,?,?,'directive',?,'DIRECTIVE_CREATE',1,?,?,repeat('b',64))")){
    p.setObject(1,id);p.setObject(2,CELL);p.setObject(3,facility);p.setObject(4,UUID.randomUUID());p.setObject(5,REGISTRAR);p.setObject(6,UUID.randomUUID());p.executeUpdate();
   }
   try(PreparedStatement p=c.prepareStatement("INSERT INTO medicuria_privacy.outbox(event_id,cell_id,facility_id,aggregate_id,event_type,payload) VALUES(?,?,?,?,?,'{\"patient_note\":\"SYNTHETIC-SECRET\"}'::jsonb)")){
    p.setObject(1,id);p.setObject(2,CELL);p.setObject(3,facility);p.setObject(4,UUID.randomUUID());p.setString(5,type);p.executeUpdate();
   }
   c.commit();
  }
  return id;
 }
 Feed feed(UUID target,int batch,int maxPages){
  return feed(target,batch,maxPages,s->token(FEED,s.facility(),"m28:ingest"));
 }
 Feed feed(UUID target,int batch,int maxPages,Feed.Tokens tokens){
  Feed.Connections reader=()->DriverManager.getConnection(url(),"medicuria_analytics_feed_reader",FEED_PW);
  return new Feed(()->DriverManager.getConnection(url(),"medicuria_analytics_feed_runtime",FEED_PW),Map.of(source.key(),reader),List.of(source),List.of(scope),base,tokens,Duration.ofMinutes(5),batch,maxPages);
 }
 /** Commits n events with explicit times at start, start+step, ... in one transaction. */
 void outboxAt(int n,Instant start,Duration step)throws Exception{
  try(Connection c=admin();PreparedStatement a=c.prepareStatement("INSERT INTO medicuria_privacy.audit_events(event_id,cell_id,facility_id,aggregate_type,aggregate_id,action,aggregate_version,actor_id,command_id,digest_sha256) VALUES(?,?,?,'directive',?,'DIRECTIVE_CREATE',1,?,?,repeat('b',64))");
    PreparedStatement o=c.prepareStatement("INSERT INTO medicuria_privacy.outbox(event_id,cell_id,facility_id,aggregate_id,event_type,payload,created_at) VALUES(?,?,?,?,'m32.directive.CREATE','{}'::jsonb,?)")){
   c.setAutoCommit(false);
   for(int i=0;i<n;i++){
    UUID id=UUID.randomUUID();
    a.setObject(1,id);a.setObject(2,CELL);a.setObject(3,FAC);a.setObject(4,UUID.randomUUID());a.setObject(5,REGISTRAR);a.setObject(6,UUID.randomUUID());a.addBatch();
    o.setObject(1,id);o.setObject(2,CELL);o.setObject(3,FAC);o.setObject(4,UUID.randomUUID());o.setTimestamp(5,java.sql.Timestamp.from(start.plus(step.multipliedBy(i))));o.addBatch();
   }
   a.executeBatch();o.executeBatch();c.commit();
  }
 }
 void assertDeliveredOnce(long n)throws Exception{
  assertEquals(n,facts());
  assertEquals(n,count("SELECT count(*) FROM medicuria_analytics.ingest_events"));
  assertEquals(n,count("SELECT count(DISTINCT source_event_id) FROM medicuria_analytics.ingest_events"));
 }
 long facts()throws Exception{return count("SELECT count(*) FROM medicuria_analytics.facts");}

 @Test void outboxEventsReachM28WithoutThePayload()throws Exception{
  UUID src=register(true);for(int i=0;i<3;i++)outbox(FAC,"m32.directive.CREATE");
  var r=feed(src,base).runOnce();
  assertEquals(3,r.sent());assertEquals(0,r.failed());assertEquals(3,facts());
  assertEquals(0,count("SELECT count(*) FROM medicuria_analytics.ingest_events WHERE payload::text LIKE '%SYNTHETIC-SECRET%'"),"source payload must never leave the source");
  assertEquals(3,count("SELECT count(*) FROM medicuria_analytics.ingest_events WHERE payload->>'event_type'='m32.directive.CREATE'"));
  assertTrue(Feed.healthy(feed(src,base).status()));
 }
 @Test void rereadingTheOverlapWindowDoesNotDoubleCount()throws Exception{
  UUID src=register(true);outbox(FAC,"m32.directive.CREATE");
  feed(src,base).runOnce();feed(src,base).runOnce();feed(src,base).runOnce();
  assertEquals(1,facts());assertEquals(1,count("SELECT count(*) FROM medicuria_analytics.ingest_events"));
 }
 /** The events commit behind an existing watermark, as late commits do, and exceed one page: the old read returned the same 200 forever. */
 @Test void lateCommitsLargerThanAPageAreAllDeliveredOnceInOnePass()throws Exception{
  UUID src=register(true);Instant t=Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MILLIS);
  outboxAt(1,t,Duration.ZERO);
  assertEquals(1,feed(src,base).runOnce().sent());
  outboxAt(450,t.minus(Duration.ofMinutes(4)),Duration.ofMillis(10));
  var r=feed(src,base).runOnce();
  assertEquals(451,r.sent());assertEquals(0,r.failed());assertDeliveredOnce(451);
  for(int i=0;i<2;i++)assertEquals(0,feed(src,base).runOnce().failed());
  assertDeliveredOnce(451);
  var st=feed(src,base).status().getFirst();
  assertEquals(t,st.watermark());assertTrue(Feed.healthy(List.of(st)));
 }
 @Test void equalTimestampsAcrossPageBoundariesAreNotLostOrRepeated()throws Exception{
  UUID src=register(true);Instant t=Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MILLIS);
  outboxAt(120,t,Duration.ZERO);
  var r=feed(src,50,Feed.DEFAULT_MAX_PAGES).runOnce();
  assertEquals(120,r.sent());assertEquals(0,r.failed());assertDeliveredOnce(120);
  assertEquals(0,feed(src,50,Feed.DEFAULT_MAX_PAGES).runOnce().failed());assertDeliveredOnce(120);
  assertTrue(Feed.healthy(feed(src,base).status()));
 }
 @Test void boundedPassesResumeEqualTimestampsAfterRestartAndOutage()throws Exception{
  UUID src=register(true);
  Instant t=Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MILLIS);
  outboxAt(120,t,Duration.ZERO);
  assertEquals(50,feed(src,50,1).runOnce().sent());
  assertDeliveredOnce(50);
  assertEquals(1,feed(src,"http://127.0.0.1:1").runOnce().failed());
  assertEquals("M28_UNREACHABLE",feed(src,base).status().getFirst().lastError());
  assertDeliveredOnce(50);

  var resumed=feed(src,50,1).runOnce();
  assertEquals(0,resumed.failed());assertEquals(50,resumed.sent());assertDeliveredOnce(100);
  var last=feed(src,50,1).runOnce();
  assertEquals(0,last.failed());assertEquals(20,last.sent());assertDeliveredOnce(120);
  assertEquals(t,feed(src,base).status().getFirst().watermark());
  assertTrue(Feed.healthy(feed(src,base).status()));
  // A completed scan starts the normal overlap again. M28 must still store one fact per source event.
  assertEquals(120,feed(src,base).runOnce().sent());assertDeliveredOnce(120);
 }
 @Test void aFixedScanCompletesDuringWritesAndTheNextScanFindsALateCommit()throws Exception{
  UUID src=register(true);
  Instant t=Instant.now().minusSeconds(120).truncatedTo(java.time.temporal.ChronoUnit.MILLIS);
  outboxAt(5,t,Duration.ofSeconds(1));
  assertEquals(2,feed(src,2,1).runOnce().sent());
  outboxAt(1,t.minusSeconds(30),Duration.ZERO); // commits behind the stored position, inside overlap
  outboxAt(2,t.plusSeconds(6),Duration.ofSeconds(1)); // beyond the scan's fixed end
  assertEquals(2,feed(src,2,1).runOnce().sent());
  outboxAt(1,t.plusSeconds(9),Duration.ZERO);
  assertEquals(1,feed(src,2,1).runOnce().sent());assertDeliveredOnce(5);
  assertEquals(t.plusSeconds(4),feed(src,base).status().getFirst().watermark());
  assertEquals(2,feed(src,2,1).runOnce().sent());assertDeliveredOnce(6);
  for(int i=0;i<4;i++)assertEquals(0,feed(src,2,1).runOnce().failed());
  assertDeliveredOnce(9);
  assertEquals(t.plusSeconds(9),feed(src,base).status().getFirst().watermark());
 }
 @Test void failureOnTheSecondPagePersistsOnlyTheFirstAcknowledgedPage()throws Exception{
  UUID src=register(true);
  Instant t=Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MILLIS);
  outboxAt(5,t,Duration.ZERO);
  var attempts=new java.util.concurrent.atomic.AtomicInteger();
  Feed interrupted=feed(src,2,3,s->{
   if(attempts.incrementAndGet()==4) // registry, credential, first page, second page
   throw new java.io.IOException("test issuer unavailable");
   return token(FEED,s.facility(),"m28:ingest");
  });
  var partial=interrupted.runOnce();
  assertEquals(1,partial.failed());assertEquals(2,partial.sent());assertDeliveredOnce(2);
  assertEquals(2,feed(src,2,1).runOnce().sent());assertDeliveredOnce(4);
  assertEquals(1,feed(src,2,1).runOnce().sent());assertDeliveredOnce(5);
 }
 @Test void aPreMigrationWatermarkResumesAtTheInclusiveOverlapBoundary()throws Exception{
  UUID src=register(true);
  Instant t=Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MILLIS);
  exec("DROP SCHEMA medicuria_analytics_feed CASCADE");
  exec(Files.readString(Path.of("db/migration/V001__m28_analytics_feed_state.sql")));
  try(Connection c=admin();PreparedStatement p=c.prepareStatement(
   "INSERT INTO medicuria_analytics_feed.cursors(cell_id,facility_id,source_key,watermark,last_error) VALUES(?,?,?,?,?)")){
   p.setObject(1,CELL);p.setObject(2,FAC);p.setString(3,source.key());p.setTimestamp(4,java.sql.Timestamp.from(t));
   p.setString(5,"FEED_STALLED");p.executeUpdate();
  }
  exec(Files.readString(Path.of("db/migration/V002__m28_resumable_feed_scan.sql")));exec(Files.readString(Path.of("db/migration/V004__source_head.sql")));
  outboxAt(1,t.minusSeconds(301),Duration.ZERO);
  outboxAt(3,t.minusSeconds(300),Duration.ZERO);
  assertEquals(2,feed(src,2,1).runOnce().sent());
  assertEquals(1,feed(src,2,1).runOnce().sent());assertDeliveredOnce(3);
  var status=feed(src,base).status().getFirst();
  assertNull(status.lastError());assertEquals(t,status.watermark());
 }
 @Test void concurrentWorkersDoNotDoubleCount()throws Exception{
  UUID src=register(true);for(int i=0;i<25;i++)outbox(FAC,"m32.directive.CREATE");
  try(ExecutorService p=Executors.newFixedThreadPool(4)){List<Future<Feed.Summary>> f=new ArrayList<>();for(int i=0;i<4;i++)f.add(p.submit(()->feed(src,base).runOnce()));for(var x:f)x.get(60,TimeUnit.SECONDS);}
  feed(src,base).runOnce();
  assertEquals(25,facts());
 }
 @Test void outageKeepsTheWatermarkAndIsVisibleThenCatchesUp()throws Exception{
  UUID src=register(true);outbox(FAC,"m32.directive.CREATE");
  var down=feed(src,"http://127.0.0.1:1");
  assertEquals(1,down.runOnce().failed());assertEquals(0,facts());
  var st=down.status().getFirst();
  assertEquals("M28_UNREACHABLE",st.lastError());assertNull(st.watermark());assertFalse(Feed.healthy(List.of(st)));
  assertEquals(1,feed(src,base).runOnce().sent());assertEquals(1,facts());assertTrue(Feed.healthy(feed(src,base).status()));
 }
 @Test void unverifiedSourceIsRefusedAndVisible()throws Exception{
  UUID src=register(false);outbox(FAC,"m32.directive.CREATE");
  assertEquals(1,feed(src,base).runOnce().failed());assertEquals(0,facts());
  assertEquals("SOURCE_NOT_VERIFIED",feed(src,base).status().getFirst().lastError());
 }
 /** One running worker: approval, suspension and a new approval take effect without a new configuration or a restart, and no event is lost. */
 @Test void aRunningWorkerFollowsApprovalAndSuspensionAndKeepsEveryEvent()throws Exception{
  Feed worker=feed(null,base);
  outbox(FAC,"m32.directive.CREATE");
  assertEquals(1,worker.runOnce().failed());assertEquals("SOURCE_NOT_REGISTERED",worker.status().getFirst().lastError());
  UUID id=register(true);
  assertEquals(1,worker.runOnce().sent());assertEquals(1,facts());
  assertEquals(0L,worker.status().getFirst().lagSeconds());
  assertEquals(0,count("SELECT count(*) FROM medicuria_analytics.command_idempotency WHERE response ? 'credential'"),"the secret is stored nowhere");
  var s=post("/api/v1/analytics/sources/"+id+"/suspension",token(REGISTRAR,FAC,"m28:source_manage"),Map.of("expectedVersion",2,"approve",false,"note","synthetic review"));assertEquals(200,s.statusCode(),s.body());
  assertEquals(0,count("SELECT count(*) FROM medicuria_analytics.source_credentials WHERE revoked_at IS NULL"));
  var mark=worker.status().getFirst().watermark();
  outboxAt(2,mark.plusSeconds(60),Duration.ofSeconds(1));
  assertEquals(1,worker.runOnce().failed());
  var paused=worker.status().getFirst();
  assertEquals("SOURCE_SUSPENDED",paused.lastError());assertEquals(mark,paused.watermark());assertEquals(61L,paused.lagSeconds());assertEquals(1,facts());
  var again=post("/api/v1/analytics/sources/"+id+"/resubmission",token(VERIFIER,FAC,"m28:source_manage"),Map.of("expectedVersion",3,"note","review finished"));assertEquals(200,again.statusCode(),again.body());
  assertEquals(403,post("/api/v1/analytics/sources/"+id+"/verification",token(VERIFIER,FAC,"m28:source_verify"),Map.of("expectedVersion",4,"approve",true)).statusCode(),"who asked again cannot approve");
  worker.runOnce();assertEquals("SOURCE_NOT_VERIFIED",worker.status().getFirst().lastError());
  assertEquals(200,post("/api/v1/analytics/sources/"+id+"/verification",token(REGISTRAR,FAC,"m28:source_verify"),Map.of("expectedVersion",4,"approve",true)).statusCode());
  assertEquals(0,worker.runOnce().failed());assertEquals(3,facts());assertEquals(0L,worker.status().getFirst().lagSeconds());
 }
 @Test void theFacilitySettingsOfM28ApplyWithoutARestart()throws Exception{
  register(true);Instant t=Instant.now().minusSeconds(600).truncatedTo(java.time.temporal.ChronoUnit.MILLIS);outboxAt(5,t,Duration.ofSeconds(1));
  Feed.Connections reader=()->DriverManager.getConnection(url(),"medicuria_analytics_feed_reader",FEED_PW);
  Feed worker=new Feed(()->DriverManager.getConnection(url(),"medicuria_analytics_feed_runtime",FEED_PW),Map.of(source.key(),reader),List.of(source),List.of(scope),base,s->token(FEED,s.facility(),"m28:ingest"));
  assertEquals(Duration.ofSeconds(30),worker.interval());
  var set=post("/api/v1/analytics/feed-settings",token(REGISTRAR,FAC,"m28:source_manage"),Map.of("expectedVersion",0,"runIntervalSeconds",60,"overlapMinutes",1,"batchSize",2,"maxPages",1));assertEquals(200,set.statusCode(),set.body());
  assertEquals(2,worker.runOnce().sent());assertEquals(Duration.ofSeconds(60),worker.interval());
 }
 @Test void unregisteredSourceSendsNothingAndIsVisible()throws Exception{
  outbox(FAC,"m32.directive.CREATE");
  assertEquals(1,feed(null,base).runOnce().failed());
  assertEquals("SOURCE_NOT_REGISTERED",feed(null,base).status().getFirst().lastError());
 }
 @Test void otherFacilityEventsAreNotRead()throws Exception{
  UUID src=register(true);outbox(OTHER,"m32.directive.CREATE");outbox(FAC,"m32.directive.CREATE");
  assertEquals(1,feed(src,base).runOnce().sent());assertEquals(1,facts());
 }
 @Test void wrongRoleCannotReachFeedStateOrWrite()throws Exception{
  register(true);outbox(FAC,"m32.directive.CREATE");
  try(Connection c=DriverManager.getConnection(url(),"medicuria_analytics_feed_reader",FEED_PW);Statement s=c.createStatement()){
   assertThrows(SQLException.class,()->s.execute("SELECT 1 FROM medicuria_analytics_feed.cursors"));
   assertThrows(SQLException.class,()->s.execute("UPDATE medicuria_privacy.outbox SET event_type='X'"));
   try(ResultSet r=s.executeQuery("SELECT count(*) FROM medicuria_privacy.outbox")){r.next();assertEquals(0,r.getLong(1),"no scope, no rows");}
  }
  try(Connection c=DriverManager.getConnection(url(),"medicuria_analytics_feed_runtime",FEED_PW);Statement s=c.createStatement()){
   assertThrows(SQLException.class,()->s.execute("SELECT 1 FROM medicuria_privacy.outbox"),"the state role cannot read sources");
   assertThrows(SQLException.class,()->s.execute("SELECT 1 FROM medicuria_analytics.facts"),"the state role cannot touch M28");
   try(ResultSet r=s.executeQuery("SELECT count(*) FROM medicuria_analytics_feed.cursors")){r.next();assertEquals(0,r.getLong(1));}
  }
 }
 @Test void proposedDefinitionsAreAcceptedAsDraftsAndNeverApprovedByTheFeed()throws Exception{
  register(true);
  JsonNode cfg=JSON.readTree(Files.readString(Path.of("config","metric-definitions.proposed.json")));
  assertEquals("PROPOSED_NOT_AGREED",cfg.get("status").asString());
  int n=0;
  for(JsonNode m:cfg.get("metrics")){
   var r=post("/api/v1/analytics/metrics",token(REGISTRAR,FAC,"m28:metric_manage"),JSON.treeToValue(m,Object.class));
   assertEquals(201,r.statusCode(),r.body());assertEquals("DRAFT",JSON.readTree(r.body()).get("status").asString());n++;
  }
  assertTrue(n>0);
  assertEquals(0,count("SELECT count(*) FROM medicuria_analytics.metric_definitions WHERE status<>'DRAFT'"),"approval stays with M28 maker-checker");
 }
 @Test void everyOutboxIsMappedOrExcluded()throws Exception{
  Pattern table=Pattern.compile("CREATE\\s+TABLE(?:\\s+IF\\s+NOT\\s+EXISTS)?\\s+([a-z_.0-9]*outbox[a-z_.0-9]*)\\s*\\((.*?)\\n?\\s*\\);",Pattern.CASE_INSENSITIVE|Pattern.DOTALL);
  Map<String,String> found=new TreeMap<>();
  try(Stream<Path> f=Files.walk(Path.of(".."))){
   for(Path p:f.filter(x->x.toString().replace('\\','/').contains("/db/migration/")&&x.toString().endsWith(".sql")&&!x.toString().replace('\\','/').contains("/analytics-feed/")).toList()){
    Matcher m=table.matcher(Files.readString(p));while(m.find())found.merge(m.group(1),m.group(2),(a,b)->a+"\n"+b);
   }
  }
  JsonNode cfg=JSON.readTree(Files.readString(Path.of("config","feed-sources.json")));
  Set<String> unaccounted=new TreeSet<>(found.keySet());
  cfg.get("excluded").properties().forEach(e->unaccounted.remove(e.getKey()));
  for(var s:Feed.loadSources(Path.of("config","feed-sources.json"))){
   unaccounted.remove(s.table());
   String body=found.get(s.table());assertNotNull(body,s.table());
   for(String c:List.of(s.eventId(),s.eventType(),s.occurredAt(),s.scopeColumns().get(0),s.scopeColumns().get(1)))assertTrue(Pattern.compile("(^|[\\s,(])"+c+"\\s").matcher(body).find(),s.table()+"."+c);
  }
  assertEquals(Set.of(),unaccounted,"outbox tables with no feed decision");
 }
}
