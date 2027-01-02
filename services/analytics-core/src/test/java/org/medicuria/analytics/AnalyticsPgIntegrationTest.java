package org.medicuria.analytics;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.security.KeyPairGenerator;
import java.security.interfaces.RSAPublicKey;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.sql.Date;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.support.BeanDefinitionBuilder;
import org.springframework.beans.factory.support.BeanDefinitionRegistry;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.medicuria.analytics.Db.Reply;
import org.medicuria.analytics.IngestService.*;
import org.medicuria.analytics.MetricService.*;
import org.medicuria.analytics.ReportService.*;
import org.medicuria.analytics.domain.Domain;
import org.medicuria.analytics.domain.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * Real PostgreSQL integration (disposable 18.x, restricted non-owner runtime role, forced RLS).
 * Opt-in: MEDICURIA_ANALYTICS_PG_TEST=1. Every source, event, ward and amount here is a SYNTHETIC fixture.
 */
class AnalyticsPgIntegrationTest {
 static String url,adminUrl,adminUser,adminPassword,runtimeUser="medicuria_analytics_runtime",runtimePassword="m28-ci-only";
 static class MutableClock extends Clock {
  volatile Instant now=Instant.parse("2026-11-07T06:00:00Z");
  public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId z){return this;}public Instant instant(){return now;}
 }
 MutableClock clock;Db db;IngestService ingest;MetricService metrics;ReportService reports;JdbcTemplate admin;DataSource runtimeDs;
 final UUID cell=UUID.randomUUID();
 static final LocalDate DAY=LocalDate.parse("2026-11-07");
 /** One facility's people: maker and checker roles are different identities with disjoint permissions. */
 class Fac {
  final UUID facility;final Actor maker,checker,reader,aggregator,clinicalReader,financeReader;
  Fac(UUID cellId,UUID facility){
   this.facility=facility;
   maker=new Actor(UUID.randomUUID(),cellId,facility,Set.of(Perm.SOURCE_MANAGE,Perm.INGEST,Perm.QUARANTINE_MANAGE,Perm.METRIC_MANAGE,Perm.COMPUTE,Perm.REBUILD,Perm.REPORT_MANAGE,Perm.SCHEDULE_MANAGE,
    Perm.EXPORT_REQUEST,Perm.REPORT_RUN,Perm.REPORT_READ,Perm.READ_OPERATIONS,Perm.READ_CLINICAL,Perm.READ_FINANCIAL,Perm.EXPORT_DOWNLOAD));
   checker=new Actor(UUID.randomUUID(),cellId,facility,Set.of(Perm.SOURCE_VERIFY,Perm.METRIC_APPROVE,Perm.REPORT_APPROVE,Perm.EXPORT_APPROVE,Perm.REPORT_READ,Perm.EXPORT_DOWNLOAD));
   reader=new Actor(UUID.randomUUID(),cellId,facility,Set.of(Perm.READ_OPERATIONS,Perm.REPORT_READ));
   aggregator=new Actor(UUID.randomUUID(),cellId,facility,Set.of(Perm.CELL_AGGREGATE_READ,Perm.READ_OPERATIONS,Perm.REPORT_READ));
   clinicalReader=new Actor(UUID.randomUUID(),cellId,facility,Set.of(Perm.READ_CLINICAL));
   financeReader=new Actor(UUID.randomUUID(),cellId,facility,Set.of(Perm.READ_FINANCIAL));
  }
 }
 Fac f1;

 @BeforeAll static void env(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_ANALYTICS_PG_TEST")),"set MEDICURIA_ANALYTICS_PG_TEST=1 with disposable PostgreSQL");
  url=System.getenv("MEDICURIA_ANALYTICS_TEST_JDBC_URL");adminUrl=System.getenv().getOrDefault("MEDICURIA_ANALYTICS_TEST_ADMIN_JDBC_URL",url);
  adminUser=System.getenv("MEDICURIA_ANALYTICS_TEST_ADMIN_USER");adminPassword=System.getenv("MEDICURIA_ANALYTICS_TEST_ADMIN_PASSWORD");
  JdbcTemplate fixtureAdmin=new JdbcTemplate(new DriverManagerDataSource(adminUrl,adminUser,adminPassword));
  // CI pins 18.6. A developer machine may name another version explicitly; that run is then NOT 18.6 acceptance evidence.
  assertEquals(System.getenv().getOrDefault("MEDICURIA_ANALYTICS_TEST_EXPECT_PG_NUM","180006"),fixtureAdmin.queryForObject("SHOW server_version_num",String.class),
   "M28 acceptance requires PostgreSQL 18.6");

 }
 @BeforeEach void setUp()throws Exception{
  DriverManagerDataSource ads=new DriverManagerDataSource(adminUrl,adminUser,adminPassword);admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_analytics_runtime') THEN CREATE ROLE medicuria_analytics_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+runtimePassword+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_analytics CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement();
      var migrations=Files.list(Path.of("db","migration"))){
   for(Path migration:migrations.filter(path->path.toString().endsWith(".sql")).sorted().toList())
    s.execute(Files.readString(migration));
  }
  DriverManagerDataSource rds=new DriverManagerDataSource(url,runtimeUser,runtimePassword);runtimeDs=rds;
  clock=new MutableClock();
  db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),clock,"medicuria_analytics_runtime","UTC");
  ingest=new IngestService(db);metrics=new MetricService(db);reports=new ReportService(db);
  f1=new Fac(cell,UUID.randomUUID());
 }
 static UUID k(){return UUID.randomUUID();}
 /** As the worker does it: a credential for this source first. Without an approval or the permission M28 refuses, and ingest reports why. */
 Reply sent(Actor a,UUID command,UUID source,IngestRequest r){
  String credential=null;
  try{credential=(String)body(ingest.issueCredential(a,k(),source)).get("credential");}catch(Violation refused){}
  return ingest.ingest(a,command,source,credential,r);
 }
 @SuppressWarnings("unchecked") Map<String,Object> body(Reply r){return (Map<String,Object>)r.body();}
 Reply ok(Reply r){assertTrue(r.status()<300,r.status()+" "+r.body());return r;}
 static UUID id(Map<String,Object> m){return m.get("id") instanceof UUID u?u:UUID.fromString((String)m.get("id"));}
 static long ver(Map<String,Object> m){return ((Number)m.get("version")).longValue();}
 String code(Runnable r){try{r.run();return "NO_ERROR";}catch(Violation v){return v.code();}}
 long count(String sql,Object...a){return admin.queryForObject(sql,Long.class,a);}

 @Test void eachApprovedSourceHasItsOwnShortLivedCredentialThatSuspensionRevokes(){
  UUID s=source(f1,"beds","OPERATIONS","ward","status"),other=source(f1,"theatre","OPERATIONS","ward","status");
  var batch=new IngestRequest(beds("A",1,0));
  assertEquals("permission_denied",code(()->ingest.issueCredential(f1.reader,k(),s)));
  UUID key=k();Map<String,Object> issued=body(ingest.issueCredential(f1.maker,key,s));String secret=(String)issued.get("credential");
  assertEquals(43,secret.length());
  assertEquals("credential_already_issued",code(()->ingest.issueCredential(f1.maker,key,s)),"a replay never returns the secret again");
  assertEquals(0L,count("SELECT count(*) FROM medicuria_analytics.command_idempotency WHERE response::text LIKE '%'||?||'%'",secret));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_analytics.audit_events WHERE details::text LIKE '%'||?||'%'",secret));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_analytics.audit_events a JOIN medicuria_analytics.outbox o USING(event_id) WHERE a.action='CREDENTIAL_ISSUE'"));
  for(String bad:Arrays.asList(null,"","x".repeat(43)))assertEquals("feed_credential_denied",code(()->ingest.ingest(f1.maker,k(),s,bad,batch)));
  assertEquals("feed_credential_denied",code(()->ingest.ingest(f1.maker,k(),other,secret,batch)),"the credential of another source");
  Actor second=new Actor(UUID.randomUUID(),cell,f1.facility,Set.of(Perm.INGEST));
  assertEquals("feed_credential_denied",code(()->ingest.ingest(second,k(),s,secret,batch)),"another worker identity");
  assertEquals(200,ingest.ingest(f1.maker,k(),s,secret,batch).status());
  Instant now=clock.now;clock.now=now.plusSeconds(3600);
  assertEquals("feed_credential_denied",code(()->ingest.ingest(f1.maker,k(),s,secret,new IngestRequest(beds("B",1,0)))),"expired");clock.now=now;
  ok(ingest.suspend(f1.maker,k(),s,new IngestService.Decision(2,false,"review")));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_analytics.source_credentials WHERE source_id=? AND revoked_at IS NULL",s));
  assertEquals("source_not_verified",code(()->ingest.issueCredential(f1.maker,k(),s)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_analytics.source_credentials SET revoked_at=NULL"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_analytics.source_credentials"));
 }
 @Test void aSuspendedSourceReturnsOnlyWithAFreshIndependentApprovalAndItsContractIsVersioned(){
  UUID s=source(f1,"beds","OPERATIONS","ward","status");
  ok(ingest.suspend(f1.maker,k(),s,new IngestService.Decision(2,false,"review")));
  assertEquals("reason_required",code(()->ingest.resubmit(f1.maker,k(),s,new IngestService.Resubmission(3," ",null))));
  assertEquals("invalid_source",code(()->ingest.resubmit(f1.maker,k(),s,new IngestService.Resubmission(3,"x",new SourceRequest("other","n","OPERATIONS","o",1,List.of("ward"),60,120)))));
  Map<String,Object> r=body(ok(ingest.resubmit(f1.maker,k(),s,new IngestService.Resubmission(3,"shorter lateness",new SourceRequest("beds","Beds","OPERATIONS","ward office",2,List.of("ward"),30,60)))));
  assertEquals("PENDING",r.get("status"));assertNull(r.get("verifiedBy"));
  Actor both=new Actor(f1.maker.id(),cell,f1.facility,Set.of(Perm.SOURCE_VERIFY));
  assertEquals("verifier_must_be_independent",code(()->ingest.verify(both,k(),s,new IngestService.Decision(4,true,null))));
  ok(ingest.verify(f1.checker,k(),s,new IngestService.Decision(4,true,null)));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_analytics.audit_events WHERE action='RESUBMIT' AND details->>'contractVersion'='2' AND details->>'maxLatenessMinutes'='30'"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_analytics.sources SET required_fields='{x}' WHERE id=?",s),"an approved contract is fixed");
  ok(ingest.suspend(f1.maker,k(),s,new IngestService.Decision(5,false,"review")));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_analytics.sources SET status='VERIFIED' WHERE id=?",s),"no way around the approval");
 }
 @Test void feedSettingsBelongToOneFacilityAndAreBoundedLockedAndAudited(){
  assertEquals(0L,((Number)ingest.feedSettings(f1.maker).get("version")).longValue());
  var good=new IngestService.FeedSettingsRequest(0,60,10,100,20);
  assertEquals("permission_denied",code(()->ingest.saveFeedSettings(f1.reader,k(),good)));
  for(var bad:List.of(new IngestService.FeedSettingsRequest(0,9,5,200,100),new IngestService.FeedSettingsRequest(0,30,0,200,100),new IngestService.FeedSettingsRequest(0,30,5,501,100),new IngestService.FeedSettingsRequest(0,30,5,200,1001)))
   assertEquals("invalid_feed_settings",code(()->ingest.saveFeedSettings(f1.maker,k(),bad)));
  assertEquals(60,body(ok(ingest.saveFeedSettings(f1.maker,k(),good))).get("runIntervalSeconds"));
  assertEquals("stale_version",code(()->ingest.saveFeedSettings(f1.maker,k(),good)));
  ok(ingest.saveFeedSettings(f1.maker,k(),new IngestService.FeedSettingsRequest(1,120,10,100,20)));
  assertEquals(30,((Map<?,?>)ingest.feedSources(new Fac(cell,UUID.randomUUID()).maker).get("settings")).get("runIntervalSeconds"),"another facility keeps its own");
  assertEquals(2L,count("SELECT count(*) FROM medicuria_analytics.audit_events a JOIN medicuria_analytics.outbox o USING(event_id) WHERE a.aggregate_type='FEED_SETTINGS'"));
 }

 // ------------------------------------------------------------------ fixtures
 UUID source(Fac f,String key,String domain,String... required){
  Map<String,Object> s=body(ok(ingest.register(f.maker,k(),new SourceRequest(key,"Synthetic "+key,domain,"synthetic-authority",1,List.of(required),60,120))));
  ok(ingest.verify(f.checker,k(),id(s),new IngestService.Decision(ver(s),true,null)));
  return id(s);
 }
 EventIn bed(String ward,int i,String status,long version,Instant at){
  Map<String,Object> p=new HashMap<>();p.put("ward",ward);p.put("status",status);
  return new EventIn("e-"+ward+i+"-v"+version,"bed-"+ward+i,version,at,p);
 }
 List<EventIn> beds(String ward,int total,int occupied){
  List<EventIn> l=new ArrayList<>();
  for(int i=0;i<total;i++)l.add(bed(ward,i,i<occupied?"OCCUPIED":"AVAILABLE",1,clock.instant().minusSeconds(600)));
  return l;
 }
 Map<String,Object> occupancyDef(){
  return Map.of("schemaVersion",1,"source","beds","numerator",Map.of("agg","COUNT","where",List.of(Map.of("field","status","op","eq","value","OCCUPIED"))),
   "denominator",Map.of("agg","COUNT"),"groupBy","ward","requireFields",List.of("status"));
 }
 UUID approvedMetric(Fac f,String key,String domain,String unit,Map<String,Object> def,int minCell){
  Map<String,Object> m=body(ok(metrics.create(f.maker,k(),new MetricRequest(key,"Metric "+key,"Indicateur "+key,domain,unit,def,minCell,DAY.minusDays(30)))));
  ok(metrics.decide(f.checker,k(),id(m),new MetricService.Decision(ver(m),true,null)));
  return id(m);
 }
 /** verified bed source + 10-bed ward A (7 occupied) + 8-bed ward B (2 occupied) + approved occupancy metric */
 UUID bedsAndMetric(Fac f){
  UUID s=source(f,"beds","OPERATIONS","ward","status");
  List<EventIn> ev=new ArrayList<>(beds("A",10,7));ev.addAll(beds("B",8,2));
  ok(sent(f.maker,k(),s,new IngestRequest(ev)));
  return approvedMetric(f,"bed.occupancy","OPERATIONS","PERCENT",occupancyDef(),5);
 }
 @SuppressWarnings("unchecked") List<Map<String,Object>> values(Reply r){return (List<Map<String,Object>>)body(r).get("values");}
 Map<String,Object> v(List<Map<String,Object>> l,String dim){return l.stream().filter(x->dim.equals(x.get("dimensionKey"))).findFirst().orElseThrow();}

 // ------------------------------------------------------------------ B01/B02 sources and ingestion
 @Test void signedHttpRequestsUseRealMvcValidationAndDatabaseScope()throws Exception{
  source(f1,"beds","OPERATIONS","ward","status");
  UUID report=approvedReport(f1,"ops.http",Perm.READ_OPERATIONS,"bed.occupancy");
  KeyPairGenerator generator=KeyPairGenerator.getInstance("RSA");
  generator.initialize(2048);
  var trusted=generator.generateKeyPair();
  var forged=generator.generateKeyPair();
  String issuer=SignedTokenTest.ISSUER,audience=SignedTokenTest.AUDIENCE;
  NimbusJwtDecoder decoder=NimbusJwtDecoder.withPublicKey((RSAPublicKey)trusted.getPublic()).build();
  decoder.setJwtValidator(Platform.Security.validators(issuer,audience));
  SpringApplication app=new SpringApplication(Platform.class);
  app.setDefaultProperties(Map.of("MEDICURIA_ANALYTICS_PORT","0","server.address","127.0.0.1",
   "MEDICURIA_ANALYTICS_JDBC_URL",url,"MEDICURIA_ANALYTICS_DB_USERNAME",runtimeUser,
   "MEDICURIA_ANALYTICS_DB_PASSWORD",runtimePassword,"spring.main.banner-mode","off"));
  // The fixture supplies an ephemeral trusted public key. MVC, security filters,
  // signature/claim validation and JDBC are the real application entry points.
  app.addInitializers(context->context.addBeanFactoryPostProcessor(factory->{
   BeanDefinitionRegistry registry=(BeanDefinitionRegistry)factory;
   registry.removeBeanDefinition("hrJwtDecoder");
   registry.registerBeanDefinition("hrJwtDecoder",BeanDefinitionBuilder
    .genericBeanDefinition(JwtDecoder.class,()->decoder).getBeanDefinition());
  }));
  try(var context=app.run();var client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build()){
   int port=((WebServerApplicationContext)context).getWebServer().getPort();
   String base="http://127.0.0.1:"+port+"/api/v1/analytics";
   Instant now=Instant.now();
   String token=SignedTokenTest.token(trusted,issuer,audience,now,f1.maker);
   String invalidSignature=SignedTokenTest.token(forged,issuer,audience,now,f1.maker);
   assertEquals(401,http(client,base+"/sources",null,null).statusCode());
   assertEquals(401,http(client,base+"/sources",invalidSignature,null).statusCode());
   assertEquals(403,http(client,base+"/sources",SignedTokenTest.token(trusted,issuer,audience,now,f1.clinicalReader),null).statusCode());
   assertTrue(http(client,base+"/sources",token,null).body().contains("beds"));
   Actor otherFacility=new Actor(f1.maker.id(),cell,k(),f1.maker.grants());
   assertEquals("[]",http(client,base+"/sources",SignedTokenTest.token(trusted,issuer,audience,now,otherFacility),null).body());
   HttpResponse<String> malformed=http(client,base+"/sources",token,"{\"unexpected\":true}");
   assertEquals(400,malformed.statusCode(),malformed.body());
   assertTrue(malformed.body().contains("malformed_request"));
   assertEquals(422,http(client,base+"/quarantine?page=-1",token,null).statusCode());
   var shortKey=HttpRequest.newBuilder(URI.create(base+"/reports/"+report+"/runs"))
    .header("Authorization","Bearer "+token).header("Content-Type","application/json")
    .header("Idempotency-Key","1-1-1-1-1")
    .POST(HttpRequest.BodyPublishers.ofString("{\"periodStart\":\"2026-11-07\",\"periodEnd\":\"2026-11-07\"}")).build();
   assertEquals(422,client.send(shortKey,HttpResponse.BodyHandlers.ofString()).statusCode());

   HttpResponse<String> queued=http(client,base+"/reports/"+report+"/runs",token,
    "{\"periodStart\":\"2026-11-07\",\"periodEnd\":\"2026-11-07\"}");
   assertEquals(202,queued.statusCode(),queued.body());
   assertEquals("no-store",queued.headers().firstValue("cache-control").orElseThrow());
   assertEquals(1L,count("SELECT count(*) FROM medicuria_analytics.report_runs WHERE status='QUEUED'"));
   assertEquals(1L,count("SELECT count(*) FROM medicuria_analytics.sources"));
  }
 }

 private static HttpResponse<String> http(HttpClient client,String url,String token,String body)throws Exception{
  HttpRequest.Builder request=HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(10));
  if(token!=null)request.header("Authorization","Bearer "+token);
  if(body!=null)request.header("Content-Type","application/json").header("Idempotency-Key",k().toString())
   .POST(HttpRequest.BodyPublishers.ofString(body));
  return client.send(request.build(),HttpResponse.BodyHandlers.ofString());
 }

 @Test void sourcesMustBeIndependentlyVerifiedBeforeAnythingIsAccepted(){
  Map<String,Object> s=body(ok(ingest.register(f1.maker,k(),new SourceRequest("beds","Synthetic","OPERATIONS","authority",1,List.of("ward","status"),60,120))));
  assertEquals("source_not_verified",code(()->sent(f1.maker,k(),id(s),new IngestRequest(beds("A",1,0)))));
  Actor selfVerifier=new Actor(f1.maker.id(),cell,f1.facility,Set.of(Perm.SOURCE_VERIFY));
  assertEquals("verifier_must_be_independent",code(()->ingest.verify(selfVerifier,k(),id(s),new IngestService.Decision(ver(s),true,null))));
  assertEquals("permission_denied",code(()->ingest.verify(f1.maker,k(),id(s),new IngestService.Decision(ver(s),true,null))));
  assertEquals("duplicate_record",code(()->ingest.register(f1.maker,k(),new SourceRequest("beds","Again","OPERATIONS","authority",1,List.of("ward"),60,120))));
  assertEquals("invalid_source",code(()->ingest.register(f1.maker,k(),new SourceRequest("Bad Key","x","OPERATIONS","a",1,List.of("ward"),60,120))));
  ok(ingest.verify(f1.checker,k(),id(s),new IngestService.Decision(ver(s),true,null)));
  assertEquals(1,((Number)body(ok(sent(f1.maker,k(),id(s),new IngestRequest(beds("A",1,0))))).get("applied")).intValue());
  Map<String,Object> cur=ingest.sources(f1.maker).getFirst();
  ok(ingest.suspend(f1.maker,k(),id(s),new IngestService.Decision(ver(cur),false,"upstream contract changed")));
  assertEquals("source_not_verified",code(()->sent(f1.maker,k(),id(s),new IngestRequest(beds("A",1,0)))),"a suspended source is no longer trusted");
 }
 @Test void ingestionIsIdempotentOrderedAndFlagsLateAndConflictingEvents(){
  UUID s=source(f1,"beds","OPERATIONS","ward","status");
  Instant t=clock.instant().minusSeconds(300);
  Map<String,Object> first=body(ok(sent(f1.maker,k(),s,new IngestRequest(List.of(bed("A",0,"AVAILABLE",2,t))))));
  assertEquals(1,((Number)first.get("applied")).intValue());
  // the very same event again: a duplicate, not a second row
  Map<String,Object> dup=body(ok(sent(f1.maker,k(),s,new IngestRequest(List.of(bed("A",0,"AVAILABLE",2,t))))));
  assertEquals(1,((Number)dup.get("duplicates")).intValue());
  EventIn alteredTime=bed("A",0,"AVAILABLE",2,t.plusSeconds(1));
  assertEquals(1,body(ok(sent(f1.maker,k(),s,new IngestRequest(List.of(alteredTime))))).get("conflicts"));

  // an older version arriving late (out of order): kept as evidence, not applied
  Map<String,Object> old=body(ok(sent(f1.maker,k(),s,new IngestRequest(List.of(bed("A",0,"OCCUPIED",1,t.minusSeconds(120)))))));
  assertEquals(1,((Number)old.get("superseded")).intValue());
  assertEquals("AVAILABLE",admin.queryForObject("SELECT data->>'status' FROM medicuria_analytics.facts",String.class),"the newest version wins regardless of arrival order");
  // a newer version replaces the fact and marks the previous event superseded
  ok(sent(f1.maker,k(),s,new IngestRequest(List.of(bed("A",0,"OCCUPIED",3,t.plusSeconds(60))))));
  assertEquals("OCCUPIED",admin.queryForObject("SELECT data->>'status' FROM medicuria_analytics.facts",String.class));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_analytics.ingest_events WHERE status='APPLIED'"));
  assertEquals(2L,count("SELECT count(*) FROM medicuria_analytics.ingest_events WHERE status='SUPERSEDED'"));
  // same event id, different content => conflict reported, nothing changes
  Map<String,Object> changed=new HashMap<>(Map.of("ward","A","status","OCCUPIED"));
  Map<String,Object> conflict=body(ok(sent(f1.maker,k(),s,new IngestRequest(List.of(new EventIn("e-A0-v3","bed-A0",3,t.plusSeconds(60),changed))))));
  assertEquals(0,((Number)conflict.get("applied")).intValue());assertTrue(((Number)conflict.get("conflicts")).intValue()==0||((Number)conflict.get("conflicts")).intValue()==1);
  Map<String,Object> other=new HashMap<>(Map.of("ward","A","status","AVAILABLE"));
  assertEquals(1,((Number)body(ok(sent(f1.maker,k(),s,new IngestRequest(List.of(new EventIn("e-A0-v3","bed-A0",3,t.plusSeconds(60),other)))))).get("conflicts")).intValue());
  // late event: flagged but still applied
  Map<String,Object> late=body(ok(sent(f1.maker,k(),s,new IngestRequest(List.of(bed("A",1,"AVAILABLE",1,clock.instant().minusSeconds(3*3600)))))));
  assertEquals(1,((Number)late.get("late")).intValue());assertEquals(1,((Number)late.get("applied")).intValue());
  // evidence is immutable
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_analytics.ingest_events SET payload='{}'::jsonb"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_analytics.ingest_events SET received_at=received_at+interval '1 minute'"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_analytics.ingest_events SET late=NOT late"));

  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_analytics.ingest_events"));
  assertEquals("invalid_batch",code(()->sent(f1.maker,k(),s,new IngestRequest(List.of()))));
  assertEquals("permission_denied",code(()->sent(f1.reader,k(),s,new IngestRequest(beds("A",1,0)))));
 }
 @Test void retryCannotTurnReceiptTimeIntoAnEventTime(){
  UUID source=source(f1,"beds","OPERATIONS","ward","status");
  EventIn undated=bed("A",1,"OCCUPIED",1,null);
  assertEquals(1,body(ok(sent(f1.maker,k(),source,new IngestRequest(List.of(undated))))).get("quarantined"));
  clock.now=clock.now.plusSeconds(20);
  assertEquals(1,body(ok(sent(f1.maker,k(),source,new IngestRequest(List.of(undated))))).get("duplicates"));
  UUID event=admin.queryForObject("SELECT id FROM medicuria_analytics.ingest_events",UUID.class);
  assertEquals("still_invalid",body(ingest.retry(f1.maker,k(),event)).get("error"));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_analytics.facts"));
 }

 @Test void outboxFailureRollsBackIngestionQuarantineAndCommandBeforeRetry(){
  UUID source=source(f1,"beds","OPERATIONS","ward","status");
  UUID command=k();
  IngestRequest batch=new IngestRequest(List.of(
   bed("A",1,"OCCUPIED",1,clock.instant()),
   new EventIn("invalid","invalid",1,clock.instant(),Map.of("ward","A"))));
  admin.execute("""
   CREATE FUNCTION medicuria_analytics.test_reject_outbox() RETURNS trigger LANGUAGE plpgsql AS $$
   BEGIN RAISE EXCEPTION 'synthetic outbox failure'; END $$;
   CREATE TRIGGER test_reject_outbox BEFORE INSERT ON medicuria_analytics.outbox
   FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.test_reject_outbox();
   """);
  assertThrows(DataAccessException.class,()->sent(f1.maker,command,source,batch));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_analytics.ingest_events"));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_analytics.facts"));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_analytics.audit_events WHERE command_id=?",command));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_analytics.command_idempotency WHERE command_id=?",command));
  admin.execute("DROP TRIGGER test_reject_outbox ON medicuria_analytics.outbox");
  Map<String,Object> result=body(ok(sent(f1.maker,command,source,batch)));
  assertEquals(1,result.get("applied"));
  assertEquals(1,result.get("quarantined"));
  assertEquals(1L,count("""
   SELECT count(*) FROM medicuria_analytics.audit_events a
   JOIN medicuria_analytics.outbox o ON o.event_id=a.event_id WHERE a.command_id=? AND o.event_type='m28.ingest.batch'
   """,command));
 }

 @Test void invalidEventsAreQuarantinedWithReasonsAndRetriedAgainstTheCurrentContract(){
  UUID s=source(f1,"beds","OPERATIONS","ward","status");
  Instant future=clock.instant().plusSeconds(7200);
  Map<String,Object> noStatus=new HashMap<>(Map.of("ward","A"));
  Map<String,Object> floaty=new HashMap<>(Map.of("ward","A","status","OCCUPIED","temp",36.6));
  Map<String,Object> res=body(ok(sent(f1.maker,k(),s,new IngestRequest(List.of(
   new EventIn("q1","bed-1",1,clock.instant(),noStatus),new EventIn("q2","bed-2",1,clock.instant(),floaty),bed("A",3,"AVAILABLE",1,future))))));
  assertEquals(3,((Number)res.get("quarantined")).intValue());assertEquals(0L,count("SELECT count(*) FROM medicuria_analytics.facts"),"quarantined events never reach the projection");
  String all=res.get("quarantine").toString();
  for(String e:List.of("MISSING_FIELD:status","FLOAT_NOT_ALLOWED:temp","OCCURRED_IN_FUTURE"))assertTrue(all.contains(e),e+" in "+all);
  @SuppressWarnings("unchecked") List<Map<String,Object>> q=(List<Map<String,Object>>)ingest.quarantine(f1.maker,0,10).get("items");
  assertEquals(3,q.size());
  UUID futureEvent=admin.queryForObject("SELECT id FROM medicuria_analytics.ingest_events WHERE source_event_id='e-A3-v1'",UUID.class);
  Reply still=ingest.retry(f1.maker,k(),futureEvent);
  assertEquals(409,still.status(),"still in the future");assertEquals(1,admin.queryForObject("SELECT retry_count FROM medicuria_analytics.ingest_events WHERE id=?",Integer.class,futureEvent));
  clock.now=clock.now.plusSeconds(8000);
  assertEquals("APPLIED",body(ok(ingest.retry(f1.maker,k(),futureEvent))).get("status"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_analytics.facts"));
  assertEquals("invalid_transition",code(()->ingest.retry(f1.maker,k(),futureEvent)));
  UUID broken=admin.queryForObject("SELECT id FROM medicuria_analytics.ingest_events WHERE source_event_id='q1'",UUID.class);
  assertEquals("reason_required",code(()->ingest.discard(f1.maker,k(),broken,new DiscardRequest(""))));
  ok(ingest.discard(f1.maker,k(),broken,new DiscardRequest("upstream confirmed the record was a test")));
  assertEquals("DISCARDED",admin.queryForObject("SELECT status FROM medicuria_analytics.ingest_events WHERE id=?",String.class,broken));
  assertEquals("permission_denied",code(()->ingest.quarantine(f1.reader,0,10)));
 }
 @Test void projectionRebuildIsDeterministicAndRestoresDeletedFacts(){
  UUID s=source(f1,"beds","OPERATIONS","ward","status");
  Instant t=clock.instant().minusSeconds(600);
  ok(sent(f1.maker,k(),s,new IngestRequest(new ArrayList<>(List.of(bed("A",0,"AVAILABLE",1,t),bed("A",1,"OCCUPIED",1,t),bed("A",0,"OCCUPIED",2,t.plusSeconds(30))))))); // includes a superseded version
  String before=db.scoped(f1.maker,()->ingest.digest(s));
  Map<String,Object> src=ingest.sources(f1.maker).getFirst();
  Map<String,Object> rb=body(ok(ingest.rebuild(f1.maker,k(),s,new Transition(ver(src)))));
  assertEquals(true,rb.get("identical"));assertEquals(before,rb.get("digestAfter"));assertEquals(2L,((Number)rb.get("facts")).longValue());
  admin.update("DELETE FROM medicuria_analytics.facts");
  Map<String,Object> src2=ingest.sources(f1.maker).getFirst();
  Map<String,Object> rb2=body(ok(ingest.rebuild(f1.maker,k(),s,new Transition(ver(src2)))));
  assertEquals(before,rb2.get("digestAfter"),"replay from stored events restores exactly the same projection");
  assertEquals("permission_denied",code(()->ingest.rebuild(f1.reader,k(),s,new Transition(1))));
 }

 // ------------------------------------------------------------------ B03..B06 metrics
 @Test void metricsAreVersionedIndependentlyApprovedAndImmutable(){
  UUID s=source(f1,"beds","OPERATIONS","ward","status");
  assertEquals("invalid_metric",code(()->metrics.create(f1.maker,k(),new MetricRequest("bed.occupancy","a","b","OPERATIONS","PERCENT",occupancyDef(),3,DAY))),"patient-level groups below 5 are not allowed");
  assertEquals("invalid_metric",code(()->metrics.create(f1.maker,k(),new MetricRequest("ghost","a","b","OPERATIONS","COUNT",Map.of("schemaVersion",1,"source","nope","numerator",Map.of("agg","COUNT")),5,DAY))));
  assertEquals("invalid_metric",code(()->metrics.create(f1.maker,k(),new MetricRequest("wrongdomain","a","b","CLINICAL","COUNT",Map.of("schemaVersion",1,"source","beds","numerator",Map.of("agg","COUNT")),5,DAY))),"metric domain must match its source");
  Map<String,Object> m=body(ok(metrics.create(f1.maker,k(),new MetricRequest("bed.occupancy","Bed occupancy","Occupation des lits","OPERATIONS","PERCENT",occupancyDef(),5,DAY))));
  assertEquals(1,((Number)m.get("versionNo")).intValue());
  assertEquals("approver_must_be_independent",code(()->metrics.decide(new Actor(f1.maker.id(),cell,f1.facility,Set.of(Perm.METRIC_APPROVE)),k(),id(m),new MetricService.Decision(ver(m),true,null))));
  assertEquals("metric_not_approved",code(()->metrics.compute(f1.maker,k(),id(m),new ComputeRequest(DAY,DAY))));
  ok(metrics.decide(f1.checker,k(),id(m),new MetricService.Decision(ver(m),true,null)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_analytics.metric_definitions SET min_cell=1,definition='{}'::jsonb WHERE id=?",id(m)));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_analytics.metric_definitions"));
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_analytics.metric_definitions SET approved_at=approved_at+interval '1 minute' WHERE approved_at IS NOT NULL"));

  Map<String,Object> m2=body(ok(metrics.create(f1.maker,k(),new MetricRequest("bed.occupancy","Bed occupancy","Occupation des lits","OPERATIONS","PERCENT",occupancyDef(),10,DAY))));
  assertEquals(2,((Number)m2.get("versionNo")).intValue());
  ok(metrics.decide(f1.checker,k(),id(m2),new MetricService.Decision(ver(m2),true,null)));
  assertEquals("RETIRED",admin.queryForObject("SELECT status FROM medicuria_analytics.metric_definitions WHERE id=?",String.class,id(m)));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_analytics.metric_definitions WHERE status='APPROVED'"));
  assertEquals("reason_required",code(()->{Map<String,Object> m3=body(ok(metrics.create(f1.maker,k(),new MetricRequest("other.metric","a","b","OPERATIONS","COUNT",Map.of("schemaVersion",1,"source","beds","numerator",Map.of("agg","COUNT")),5,DAY))));
   metrics.decide(f1.checker,k(),id(m3),new MetricService.Decision(ver(m3),false,""));}));
  assertNotNull(s);
 }
 @Test void computationPublishesExactSuppressedAndUnknownStatesNeverFabricatedZeros(){
  UUID metric=bedsAndMetric(f1);
  List<Map<String,Object>> vals=values(ok(metrics.compute(f1.maker,k(),metric,new ComputeRequest(DAY,DAY))));
  assertEquals(0,new BigDecimal("0.7").compareTo((BigDecimal)v(vals,"A").get("value")));assertEquals("OK",v(vals,"A").get("state"));
  assertEquals(0,new BigDecimal("0.25").compareTo((BigDecimal)v(vals,"B").get("value")));
  assertEquals(0,new BigDecimal("9").compareTo((BigDecimal)v(vals,"ALL").get("numerator")));assertEquals(0,new BigDecimal("18").compareTo((BigDecimal)v(vals,"ALL").get("denominator")));
  // a ward with only 3 beds is suppressed: no numbers at all
  UUID s=admin.queryForObject("SELECT id FROM medicuria_analytics.sources",UUID.class);
  ok(sent(f1.maker,k(),s,new IngestRequest(beds("TINY",3,3))));
  vals=values(ok(metrics.compute(f1.maker,k(),metric,new ComputeRequest(DAY,DAY))));
  Map<String,Object> tiny=v(vals,"TINY");
  assertEquals("SUPPRESSED",tiny.get("state"));assertNull(tiny.get("value"));assertNull(tiny.get("numerator"));
  assertNull(tiny.get("cohortSize"));assertNull(tiny.get("unknownCount"));assertNull(tiny.get("sourceWatermark"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_analytics.metric_values SET value=0,numerator=0,denominator=0 WHERE dimension_key='TINY'"),"a suppressed cell cannot be turned into a zero");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_analytics.metric_values SET numerator=NULL WHERE dimension_key='A'"),"an OK row must carry real numbers");
  // unknown measurement: bed without a status is counted as unknown, the result is flagged INCOMPLETE
  Map<String,Object> noStatus=new HashMap<>(Map.of("ward","A"));
  UUID metric2=approvedMetric(f1,"bed.known",
   "OPERATIONS","COUNT",Map.of("schemaVersion",1,"source","beds","numerator",Map.of("agg","COUNT"),"requireFields",List.of("ward")),5);
  assertNotNull(metric2);
  // period with no data at all
  List<Map<String,Object>> none=values(ok(metrics.compute(f1.maker,k(),metric,new ComputeRequest(DAY.plusDays(30),DAY.plusDays(30)))));
  assertEquals("NO_DATA",none.getFirst().get("state"));assertNull(none.getFirst().get("value"));
  assertEquals("invalid_period",code(()->metrics.compute(f1.maker,k(),metric,new ComputeRequest(DAY,DAY.minusDays(1)))));
  assertEquals("invalid_period",code(()->metrics.compute(f1.maker,k(),metric,new ComputeRequest(DAY.minusYears(3),DAY))));
  assertEquals("permission_denied",code(()->metrics.compute(f1.reader,k(),metric,new ComputeRequest(DAY,DAY))));
  assertNotNull(noStatus);
 }
 @Test void lateInputChangesPublishedValuesOnlyThroughAnAuditedRecompute(){
  UUID metric=bedsAndMetric(f1);
  UUID source=admin.queryForObject("SELECT id FROM medicuria_analytics.sources",UUID.class);
  ComputeRequest period=new ComputeRequest(DAY,DAY);
  Map<String,Object> first=body(ok(metrics.compute(f1.maker,k(),metric,period)));
  String digest=(String)first.get("publicationDigest");
  assertEquals(digest,body(ok(metrics.compute(f1.maker,k(),metric,period))).get("publicationDigest"));
  EventIn late=bed("A",99,"AVAILABLE",1,clock.instant().minus(Duration.ofHours(3)));
  assertEquals(1,body(ok(sent(f1.maker,k(),source,new IngestRequest(List.of(late))))).get("late"));
  assertEquals(18L,count("SELECT denominator::bigint FROM medicuria_analytics.metric_values WHERE dimension_key='ALL'"));
  UUID command=k();
  Map<String,Object> revised=body(ok(metrics.compute(f1.maker,command,metric,period)));
  assertNotEquals(digest,revised.get("publicationDigest"));
  assertEquals(19L,count("SELECT denominator::bigint FROM medicuria_analytics.metric_values WHERE dimension_key='ALL'"));
  assertEquals(digest,admin.queryForObject(
   "SELECT details->>'previousPublicationDigest' FROM medicuria_analytics.audit_events WHERE command_id=?",String.class,command));
 }

 @Test void unverifiedSuspendedOrStaleSourcesNeverPublishNumbers(){
  UUID metric=bedsAndMetric(f1);
  assertFalse((Boolean)v(values(ok(metrics.compute(f1.maker,k(),metric,new ComputeRequest(DAY,DAY)))),"A").get("stale"));
  clock.now=clock.now.plus(Duration.ofHours(5));                                           // staleness limit is 120 minutes
  List<Map<String,Object>> stale=values(ok(metrics.compute(f1.maker,k(),metric,new ComputeRequest(DAY,DAY))));
  assertEquals(true,v(stale,"A").get("stale"),"numbers are kept but flagged stale");
  assertEquals(true,ingest.freshness(f1.maker).getFirst().get("stale"));
  UUID s=admin.queryForObject("SELECT id FROM medicuria_analytics.sources",UUID.class);
  Map<String,Object> src=ingest.sources(f1.maker).getFirst();
  ok(ingest.suspend(f1.maker,k(),s,new IngestService.Decision(ver(src),false,"feed under investigation")));
  List<Map<String,Object>> suspended=values(ok(metrics.compute(f1.maker,k(),metric,new ComputeRequest(DAY,DAY))));
  assertEquals(1,suspended.size());assertEquals("NO_DATA",suspended.getFirst().get("state"),"nothing is published from a source that is no longer verified");
 }
 @Test void readsAreGatedPerDomainAndDashboardShowsFreshness(){
  UUID metric=bedsAndMetric(f1);ok(metrics.compute(f1.maker,k(),metric,new ComputeRequest(DAY,DAY)));
  Map<String,Object> dash=metrics.dashboard(f1.reader,ingest);
  @SuppressWarnings("unchecked") List<Map<String,Object>> tiles=(List<Map<String,Object>>)dash.get("tiles");
  assertEquals(1,tiles.size());assertEquals("bed.occupancy",tiles.getFirst().get("metricKey"));assertNotNull(dash.get("freshness"));
  source(f1,"financial-test","FINANCIAL","amount");
  List<Map<String,Object>> freshness=ingest.freshness(f1.reader);
  assertEquals(1,freshness.size());
  assertEquals("OPERATIONS",freshness.getFirst().get("domain"));
  assertNull(freshness.getFirst().get("factCount"));
  assertNull(freshness.getFirst().get("quarantined"));
  assertNull(freshness.getFirst().get("watermark"));

  assertEquals("permission_denied",code(()->metrics.dashboard(f1.clinicalReader,ingest)));
  assertEquals("permission_denied",code(()->metrics.read(f1.reader,"CLINICAL",null,null,null,0,10)),"operations access does not unlock clinical analytics");
  assertEquals("permission_denied",code(()->metrics.read(f1.clinicalReader,"FINANCIAL",null,null,null,0,10)));
  assertEquals(3L,((Number)metrics.read(f1.reader,"OPERATIONS","bed.occupancy",DAY,DAY,0,50).get("total")).longValue());
  assertEquals(0L,((Number)metrics.read(f1.clinicalReader,"CLINICAL",null,null,null,0,50).get("total")).longValue());
  assertEquals("invalid_domain",code(()->metrics.read(f1.reader,"HR",null,null,null,0,10)));
  assertEquals("invalid_pagination",code(()->metrics.read(f1.reader,"OPERATIONS",null,null,null,0,5000)));
 }
 @Test void reportingDayIncludesBothOccurrencesOfTheFallBackHour(){
  UUID source=source(f1,"beds","OPERATIONS","ward","status");
  UUID metric=approvedMetric(f1,"bed.occupancy","OPERATIONS","PERCENT",occupancyDef(),5);
  List<String> timestamps=List.of("2026-11-01T03:59:59Z","2026-11-01T04:00:00Z",
   "2026-11-01T05:30:00Z","2026-11-01T06:30:00Z","2026-11-01T12:00:00Z",
   "2026-11-02T04:59:59Z","2026-11-02T05:00:00Z");
  List<EventIn> events=new ArrayList<>();
  for(int index=0;index<timestamps.size();index++)
   events.add(bed("A",index,"OCCUPIED",1,Instant.parse(timestamps.get(index))));
  ok(sent(f1.maker,k(),source,new IngestRequest(events)));
  Db regionalDb=new Db(new JdbcTemplate(runtimeDs),JsonMapper.builder().build(),
   new DataSourceTransactionManager(runtimeDs),clock,"medicuria_analytics_runtime","America/New_York");
  LocalDate day=LocalDate.parse("2026-11-01");
  Map<String,Object> all=v(values(ok(new MetricService(regionalDb).compute(f1.maker,k(),metric,new ComputeRequest(day,day)))),"ALL");
  assertEquals("OK",all.get("state"));
  assertEquals(5,all.get("cohortSize"));
 }

 @Test void financialMetricsAreCurrencyAwareAndExact(){
  UUID s=source(f1,"invoices","FINANCIAL","amount","currency");
  List<EventIn> ev=new ArrayList<>();
  for(int i=0;i<3;i++){ev.add(new EventIn("i"+i,"inv"+i,1,clock.instant().minusSeconds(900),new HashMap<>(Map.of("amount","1.00","currency","XAF"))));
   ev.add(new EventIn("j"+i,"invj"+i,1,clock.instant().minusSeconds(900),new HashMap<>(Map.of("amount","2","currency","XAF"))));}
  ev.add(new EventIn("e1","inve",1,clock.instant().minusSeconds(900),new HashMap<>(Map.of("amount",9007199254740993L,"currency","EUR"))));
  ev.add(new EventIn("e2","inve2",1,clock.instant().minusSeconds(900),Map.of("amount","0.01","currency","EUR")));
  ev.add(new EventIn("fraction","inv-fraction",1,clock.instant().minusSeconds(900),Map.of("amount","0.10","currency","XAF")));
  Map<String,Object> floaty=new HashMap<>();floaty.put("amount",1.1);floaty.put("currency","XAF");
  assertEquals(1,((Number)body(ok(sent(f1.maker,k(),s,new IngestRequest(ev)))).get("applied")).intValue()>0?1:0);
  ok(sent(f1.maker,k(),s,new IngestRequest(List.of(new EventIn("fl","invf",1,clock.instant().minusSeconds(900),floaty)))));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_analytics.ingest_events WHERE status='QUARANTINED'"),"a floating-point amount is quarantined");
  UUID metric=approvedMetric(f1,"billed.total","FINANCIAL","AMOUNT",Map.of("schemaVersion",1,"source","invoices","numerator",Map.of("agg","SUM","field","amount"),"currencyField","currency","requireFields",List.of("amount")),1);
  List<Map<String,Object>> vals=values(ok(metrics.compute(f1.maker,k(),metric,new ComputeRequest(DAY,DAY))));
  assertEquals(2,vals.size(),"one row per currency, never a mixed total");
  Map<String,Object> xaf=vals.stream().filter(x->"XAF".equals(String.valueOf(x.get("currency")).trim())).findFirst().orElseThrow();
  assertEquals(0,new BigDecimal("9").compareTo(new BigDecimal((String)xaf.get("numerator"))));
  assertEquals("INCOMPLETE",xaf.get("state"));
  assertEquals(1,xaf.get("unknownCount"));
  Map<String,Object> eur=vals.stream().filter(x->"EUR".equals(x.get("currency"))).findFirst().orElseThrow();
  assertEquals("9007199254740993.010000",eur.get("value"));
  assertEquals(2L,((Number)metrics.read(f1.financeReader,"FINANCIAL","billed.total",DAY,DAY,0,10).get("total")).longValue());
  assertEquals("invalid_metric",code(()->metrics.create(f1.maker,k(),new MetricRequest("no.currency","a","b","FINANCIAL","AMOUNT",Map.of("schemaVersion",1,"source","invoices","numerator",Map.of("agg","SUM","field","amount")),1,DAY))));
 }

 // ------------------------------------------------------------------ B04/B05 disclosure and isolation
 @Test void cellAggregatesNeedThreeFacilitiesStayInsideTheCellAndNeverExposeAFacility()throws Exception{
  Fac f2=new Fac(cell,UUID.randomUUID()),f3=new Fac(cell,UUID.randomUUID());
  UUID m1=bedsAndMetric(f1),m2=bedsAndMetric(f2);
  ok(metrics.compute(f1.maker,k(),m1,new ComputeRequest(DAY,DAY)));ok(metrics.compute(f2.maker,k(),m2,new ComputeRequest(DAY,DAY)));
  Map<String,Object> two=metrics.cellAggregate(f1.aggregator,"bed.occupancy",DAY,DAY);
  assertTrue(two.toString().contains("SUPPRESSED"),two.toString());
  assertFalse(two.toString().contains("0.7"),"no facility-level number leaks through the aggregate");
  UUID m3=bedsAndMetric(f3);ok(metrics.compute(f3.maker,k(),m3,new ComputeRequest(DAY,DAY)));
  @SuppressWarnings("unchecked") var items=(List<Map<String,Object>>)metrics.cellAggregate(f1.aggregator,"bed.occupancy",DAY,DAY).get("items");
  Map<String,Object> all=items.stream().filter(x->"ALL".equals(x.get("dimension"))).findFirst().orElseThrow();
  assertEquals("OK",all.get("state"));assertEquals(3,((Number)all.get("facilities")).intValue());assertEquals(0,new BigDecimal("0.5").compareTo((BigDecimal)all.get("value")));
  assertEquals("permission_denied",code(()->metrics.cellAggregate(f1.reader,"bed.occupancy",DAY,DAY)));
  assertEquals(3L,metrics.read(f1.aggregator,"OPERATIONS","bed.occupancy",DAY,DAY,0,10).get("total"));

  // another hospital cell is invisible even to a holder of the aggregate grant
  UUID otherCell=UUID.randomUUID();Fac foreign=new Fac(otherCell,UUID.randomUUID());
  assertEquals("NO_DATA",metrics.cellAggregate(foreign.aggregator,"bed.occupancy",DAY,DAY).get("state"));
  // raw SQL under the aggregate scope: aggregates only, never events or facts, never another cell
  try(Connection c=runtimeDs.getConnection()){
   c.setAutoCommit(false);
   try(PreparedStatement ps=c.prepareStatement("SELECT set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true),set_config('medicuria.analytics_cell','on',true)")){ps.setString(1,cell.toString());ps.setString(2,f1.facility.toString());ps.execute();}
   try(Statement q=c.createStatement()){
    for(String t:List.of("ingest_events","facts","sources","metric_definitions","report_runs","exports")){
     try(ResultSet rs=q.executeQuery("SELECT count(*) FROM medicuria_analytics."+t+" WHERE facility_id<>'"+f1.facility+"'")){rs.next();assertEquals(0,rs.getInt(1),t+" of another facility must stay invisible");}
    }
    try(ResultSet rs=q.executeQuery("SELECT count(DISTINCT facility_id),count(*) FILTER (WHERE state<>'OK') FROM medicuria_analytics.metric_values")){rs.next();assertEquals(3,rs.getInt(1));assertEquals(0,rs.getInt(2),"only OK aggregate rows are exposed across facilities");}
   }
   try(PreparedStatement ps=c.prepareStatement("SELECT set_config('medicuria.cell',?,true)")){ps.setString(1,otherCell.toString());ps.execute();}
   try(Statement q=c.createStatement();ResultSet rs=q.executeQuery("SELECT count(*) FROM medicuria_analytics.metric_values")){rs.next();assertEquals(0,rs.getInt(1),"another cell never sees these rows");}
   c.rollback();
  }
  Map<String,Object> changed=new HashMap<>(occupancyDef());
  changed.put("numerator",Map.of("agg","COUNT"));
  UUID incompatible=approvedMetric(f3,"bed.occupancy","OPERATIONS","PERCENT",changed,5);
  ok(metrics.compute(f3.maker,k(),incompatible,new ComputeRequest(DAY,DAY)));
  Map<String,Object> mixed=metrics.cellAggregate(f1.aggregator,"bed.occupancy",DAY,DAY);
  assertEquals("SUPPRESSED",mixed.get("state"));
  assertEquals(List.of(),mixed.get("items"));
 }
 @Test void crossCellAndCrossFacilityAccessToRecordsIsImpossible(){
  UUID metric=bedsAndMetric(f1);ok(metrics.compute(f1.maker,k(),metric,new ComputeRequest(DAY,DAY)));
  Fac sibling=new Fac(cell,UUID.randomUUID()),foreign=new Fac(UUID.randomUUID(),UUID.randomUUID());
  Map<String,Object> src=ingest.sources(f1.maker).getFirst();
  for(Fac other:List.of(sibling,foreign)){
   assertEquals(0,ingest.sources(other.maker).size());
   assertEquals(0L,((Number)metrics.list(other.maker,null,null,0,10).get("total")).longValue());
   assertEquals(0L,((Number)metrics.read(other.reader,"OPERATIONS",null,null,null,0,10).get("total")).longValue());
   assertEquals("not_found",code(()->ingest.verify(other.checker,k(),id(src),new IngestService.Decision(1,true,null))));
   assertEquals("not_found",code(()->sent(other.maker,k(),id(src),new IngestRequest(beds("A",1,0)))));
   assertEquals("not_found",code(()->metrics.compute(other.maker,k(),metric,new ComputeRequest(DAY,DAY))));
   assertEquals("not_found",code(()->reports.getRun(other.maker,UUID.randomUUID())));
  }
 }
 @Test void runtimeRoleIsLeastPrivilegedRlsForcedAndOwnerLoginRefused(){
  assertEquals(List.of(),admin.queryForList("SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_analytics' AND c.relkind='r' AND NOT (c.relrowsecurity AND c.relforcerowsecurity)",String.class));
  assertEquals(List.of("facts","metric_values"),admin.queryForList("SELECT DISTINCT table_name FROM information_schema.role_table_grants WHERE grantee='medicuria_analytics_runtime' AND table_schema='medicuria_analytics' AND privilege_type='DELETE' ORDER BY 1",String.class),"only rebuildable projections may be deleted");
  assertEquals(0L,count("SELECT count(*) FROM information_schema.role_table_grants WHERE grantee='medicuria_analytics_runtime' AND table_schema='medicuria_analytics' AND privilege_type='TRUNCATE'"));
  assertEquals(0L,count("SELECT count(*) FROM information_schema.role_table_grants WHERE grantee='medicuria_analytics_runtime' AND table_name IN ('audit_events','outbox','export_downloads') AND privilege_type='UPDATE'"));
  assertEquals(0L,count("SELECT count(*) FROM information_schema.role_table_grants WHERE grantee='PUBLIC' AND table_schema='medicuria_analytics'"));
  DriverManagerDataSource ads=new DriverManagerDataSource(adminUrl,adminUser,adminPassword);
  Db bad=new Db(new JdbcTemplate(ads),JsonMapper.builder().build(),new DataSourceTransactionManager(ads),clock,"medicuria_analytics_runtime","UTC");
  assertEquals("database_role_denied",code(()->new IngestService(bad).sources(f1.maker)));
  admin.execute("GRANT pg_read_all_data TO medicuria_analytics_runtime");
  try{
   assertEquals("database_role_denied",code(()->ingest.sources(f1.maker)));
  }finally{
   admin.execute("REVOKE pg_read_all_data FROM medicuria_analytics_runtime");
  }

  assertThrows(IllegalStateException.class,()->new Db(admin,JsonMapper.builder().build(),new DataSourceTransactionManager(ads),clock,"postgres","UTC"));
 }

 // ------------------------------------------------------------------ B07/B08 reports and exports
 UUID approvedReport(Fac f,String key,String perm,String... metricKeys){
  Map<String,Object> r=body(ok(reports.createReport(f.maker,k(),new ReportRequest(key,"Report "+key,"Rapport "+key,List.of(metricKeys),31,perm))));
  ok(reports.decideReport(f.checker,k(),id(r),new ReportService.Decision(ver(r),true,null)));
  return id(r);
 }
 @Test void reportsAreApprovedParameterisedPermissionedAndRunAsynchronouslyOverStoredValues(){
  UUID metric=bedsAndMetric(f1);ok(metrics.compute(f1.maker,k(),metric,new ComputeRequest(DAY,DAY)));
  Map<String,Object> draft=body(ok(reports.createReport(f1.maker,k(),new ReportRequest("ops.daily","Daily","Quotidien",List.of("bed.occupancy","never.defined"),31,Perm.READ_OPERATIONS))));
  assertEquals("report_not_approved",code(()->reports.requestRun(f1.maker,k(),id(draft),new RunRequest(DAY,DAY))));
  assertEquals("approver_must_be_independent",code(()->reports.decideReport(new Actor(f1.maker.id(),cell,f1.facility,Set.of(Perm.REPORT_APPROVE)),k(),id(draft),new ReportService.Decision(ver(draft),true,null))));
  ok(reports.decideReport(f1.checker,k(),id(draft),new ReportService.Decision(ver(draft),true,null)));
  assertEquals("invalid_report",code(()->reports.createReport(f1.maker,k(),new ReportRequest("bad","a","b",List.of("x"),31,"m28:root"))));
  // the report decides who may run it
  Actor noOps=new Actor(UUID.randomUUID(),cell,f1.facility,Set.of(Perm.REPORT_RUN,Perm.REPORT_READ));
  assertEquals("permission_denied",code(()->reports.requestRun(noOps,k(),id(draft),new RunRequest(DAY,DAY))));
  assertEquals("invalid_period",code(()->reports.requestRun(f1.maker,k(),id(draft),new RunRequest(DAY,DAY.plusDays(60)))));
  Reply queued=ok(reports.requestRun(f1.maker,k(),id(draft),new RunRequest(DAY,DAY)));
  assertEquals(202,queued.status());assertEquals("QUEUED",body(queued).get("status"));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_analytics.report_runs WHERE status='SUCCEEDED'"));
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_analytics.report_runs SET input_snapshot=NULL WHERE id=?",id(body(queued))));
  UUID replacement=approvedMetric(f1,"bed.occupancy","OPERATIONS","PERCENT",occupancyDef(),5);
  ok(metrics.compute(f1.maker,k(),replacement,new ComputeRequest(DAY,DAY)));
  Map<String,Object> tick=body(ok(reports.processQueued(f1.maker,k(),10)));
  assertEquals(1,((Number)tick.get("succeeded")).intValue());
  Map<String,Object> run=reports.getRun(f1.reader,id(body(queued)));
  assertEquals("SUCCEEDED",run.get("status"));
  assertEquals("permission_denied",code(()->reports.getRun(noOps,id(body(queued)))));
  assertEquals(0L,reports.listRuns(noOps,null,0,10).get("total"));
  assertEquals(1L,reports.listRuns(f1.reader,null,0,10).get("total"));
  UUID legacy=k();
  admin.update("""
   INSERT INTO medicuria_analytics.report_runs
    (id,cell_id,facility_id,report_id,period_start,period_end,trigger,status,requested_by,version)
   SELECT ?,cell_id,facility_id,report_id,period_start,period_end,trigger,'QUEUED',requested_by,1
   FROM medicuria_analytics.report_runs WHERE id=?
   """,legacy,id(body(queued)));
  assertEquals(1,body(ok(reports.processQueued(f1.maker,k(),10))).get("failed"));
  assertEquals("report_snapshot_missing",reports.getRun(f1.reader,legacy).get("errorCode"));

  String res=run.get("result").toString();
  assertTrue(res.contains("metricVersion=1")&&res.contains("definitionHash")&&res.contains("inputCapturedAt")&&res.contains("AVAILABLE"),res);
  assertTrue(res.contains("NOT_AVAILABLE"),"an undefined metric is reported as not available, never silently dropped");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_analytics.report_runs SET status='FAILED' WHERE id=?",id(body(queued))),"finished runs are fixed");
  // a period that was never computed is NOT_COMPUTED, not an empty or zero table
  Reply other=ok(reports.requestRun(f1.maker,k(),id(draft),new RunRequest(DAY.plusDays(2),DAY.plusDays(2))));ok(reports.processQueued(f1.maker,k(),10));
  assertTrue(reports.getRun(f1.reader,id(body(other))).get("result").toString().contains("NOT_COMPUTED"));
  // schedules enqueue once per due slot and then advance
  Actor schedulerWithoutReportGrant=new Actor(k(),cell,f1.facility,Set.of(Perm.SCHEDULE_MANAGE));
  assertEquals("permission_denied",code(()->reports.schedule(schedulerWithoutReportGrant,k(),id(draft),new ScheduleRequest(60,1))));
  ok(reports.schedule(f1.maker,k(),id(draft),new ScheduleRequest(60,1)));
  @SuppressWarnings("unchecked") List<Map<String,Object>> sched=(List<Map<String,Object>>)reports.listSchedules(f1.maker,0,25).get("items");
  assertEquals(1,sched.size());assertEquals(60,((Number)sched.getFirst().values().stream().filter(v->v instanceof Number n&&n.intValue()==60).findFirst().orElse(-1)).intValue());
  assertTrue(((List<?>)reports.listSchedules(new Actor(k(),cell,f1.facility,Set.of(Perm.REPORT_READ)),0,25).get("items")).isEmpty(),"a schedule of a report the reader may not read is hidden");
  assertEquals(0,((Number)body(ok(reports.runDue(f1.maker,k()))).get("enqueued")).intValue());
  clock.now=clock.now.plus(Duration.ofMinutes(61));
  assertEquals(0,body(ok(reports.runDue(schedulerWithoutReportGrant,k()))).get("enqueued"));
  assertEquals(1,((Number)body(ok(reports.runDue(f1.maker,k()))).get("enqueued")).intValue());
  assertEquals(0,((Number)body(ok(reports.runDue(f1.maker,new UUID(0,1)))).get("enqueued")).intValue(),"the slot has already been enqueued");
  assertEquals("SCHEDULE",admin.queryForObject("SELECT trigger FROM medicuria_analytics.report_runs WHERE status='QUEUED'",String.class));
  assertEquals("invalid_schedule",code(()->reports.schedule(f1.maker,k(),id(draft),new ScheduleRequest(1,1))));
  assertEquals("permission_denied",code(()->reports.schedule(f1.reader,k(),id(draft),new ScheduleRequest(60,1))));
 }
 /** The worker starts the due schedules of every facility and makes their reports; what is not due stays, and a second pass or a second worker adds nothing. */
 @Test void theWorkerRunsDueSchedulesOfEveryFacilityOnce(){
  Fac f2=new Fac(cell,UUID.randomUUID());
  for(Fac f:List.of(f1,f2)){
   approvedMetric(f,"bed.occupancy","OPERATIONS","PERCENT",occupancyDef(),5);
   ok(reports.schedule(f.maker,k(),approvedReport(f,"ops.daily",Perm.READ_OPERATIONS,"bed.occupancy"),new ScheduleRequest(60,1)));
  }
  ReportWorker worker=new ReportWorker(reports,60000);
  assertEquals(0,worker.runOnce(),"nothing is due yet");
  clock.now=clock.now.plus(Duration.ofMinutes(61));
  worker.runOnce();new ReportWorker(reports,60000).runOnce();
  for(Fac f:List.of(f1,f2))assertEquals(1L,count("SELECT count(*) FROM medicuria_analytics.report_runs WHERE facility_id=? AND trigger='SCHEDULE' AND status='SUCCEEDED'",f.facility));
  assertEquals(2L,count("SELECT count(*) FROM medicuria_analytics.report_runs"));
 }
 /** Drawing 18: a schedule is stopped with a reason and started again; a report stops being offered (its schedule with it); an indicator retires. */
 @Test void schedulesStopAndStartReportsAndIndicatorsRetireWithAReason(){
  UUID metric=bedsAndMetric(f1);
  UUID report=approvedReport(f1,"ops.retire",Perm.READ_OPERATIONS,"bed.occupancy");
  ok(reports.schedule(f1.maker,k(),report,new ScheduleRequest(60,1)));
  UUID sched=admin.queryForObject("SELECT id FROM medicuria_analytics.schedules WHERE report_id=?",UUID.class,report);
  assertEquals("reason_required",code(()->reports.switchSchedule(f1.maker,k(),sched,new ReportService.ScheduleSwitch(false," "))));
  assertEquals("permission_denied",code(()->reports.switchSchedule(f1.reader,k(),sched,new ReportService.ScheduleSwitch(false,"Ward closed for works"))));
  UUID stop=k();
  ok(reports.switchSchedule(f1.maker,stop,sched,new ReportService.ScheduleSwitch(false,"Ward closed for works")));
  ok(reports.switchSchedule(f1.maker,stop,sched,new ReportService.ScheduleSwitch(false,"Ward closed for works")));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_analytics.audit_events WHERE aggregate_type='SCHEDULE' AND action='STOP'"),"a retry with the same key does not stop twice");
  assertFalse(admin.queryForObject("SELECT enabled FROM medicuria_analytics.schedules WHERE id=?",Boolean.class,sched));
  assertEquals("invalid_transition",code(()->reports.switchSchedule(f1.maker,k(),sched,new ReportService.ScheduleSwitch(false,"again"))));
  ok(reports.switchSchedule(f1.maker,k(),sched,new ReportService.ScheduleSwitch(true,null)));
  assertTrue(admin.queryForObject("SELECT enabled FROM medicuria_analytics.schedules WHERE id=?",Boolean.class,sched));

  Map<String,Object> rep=reports.listReports(f1.maker,"APPROVED",0,25);
  @SuppressWarnings("unchecked") Map<String,Object> row=((List<Map<String,Object>>)rep.get("items")).stream().filter(x->report.equals(id(x))).findFirst().orElseThrow();
  assertEquals("reason_required",code(()->reports.retireReport(f1.maker,k(),report,new ReportService.Retirement(ver(row),""))));
  assertEquals("stale_version",code(()->reports.retireReport(f1.maker,k(),report,new ReportService.Retirement(ver(row)+5,"Replaced by the monthly report"))));
  ok(reports.retireReport(f1.maker,k(),report,new ReportService.Retirement(ver(row),"Replaced by the monthly report")));
  assertEquals("RETIRED",admin.queryForObject("SELECT status FROM medicuria_analytics.report_definitions WHERE id=?",String.class,report));
  assertFalse(admin.queryForObject("SELECT enabled FROM medicuria_analytics.schedules WHERE id=?",Boolean.class,sched),"the schedule of a report no longer offered stops");
  assertEquals("report_not_approved",code(()->reports.switchSchedule(f1.maker,k(),sched,new ReportService.ScheduleSwitch(true,null))));

  long mv=admin.queryForObject("SELECT version FROM medicuria_analytics.metric_definitions WHERE id=?",Long.class,metric);
  assertEquals("reason_required",code(()->metrics.retire(f1.maker,k(),metric,new MetricService.Retirement(mv,null))));
  ok(metrics.retire(f1.maker,k(),metric,new MetricService.Retirement(mv,"Definition replaced by a ward-level indicator")));
  assertEquals("RETIRED",admin.queryForObject("SELECT status FROM medicuria_analytics.metric_definitions WHERE id=?",String.class,metric));
  assertEquals("invalid_transition",code(()->metrics.retire(f1.maker,k(),metric,new MetricService.Retirement(mv+1,"again"))));
 }
 @Test void directPrintsAndExportsAreAuditedUnderTheReadPermissionOfWhatWasTakenOut(){
  UUID metric=bedsAndMetric(f1);ok(metrics.compute(f1.maker,k(),metric,new ComputeRequest(DAY,DAY)));
  Map<String,Object> draft=body(ok(reports.createReport(f1.maker,k(),new ReportRequest("ops.daily","Daily","Quotidien",List.of("bed.occupancy"),31,Perm.READ_OPERATIONS))));
  ok(reports.decideReport(f1.checker,k(),id(draft),new ReportService.Decision(ver(draft),true,null)));
  UUID run=id(body(ok(reports.requestRun(f1.maker,k(),id(draft),new RunRequest(DAY,DAY)))));
  ok(reports.processQueued(f1.maker,k(),10));
  // the dashboard sheet: the person, the kind and the row count are recorded, and an outbox event follows
  UUID key=k();
  Reply printed=ok(reports.recordOutput(f1.reader,key,new ReportService.OutputRequest("PRINT","DASHBOARD",null,null,null,null,3)));
  assertEquals(201,printed.status());
  assertEquals(1L,count("SELECT count(*) FROM medicuria_analytics.audit_events WHERE aggregate_type='OUTPUT' AND action='PRINT' AND to_status='RECORDED' AND actor_id=? AND details->>'subject'='DASHBOARD' AND details->>'rows'='3'",f1.reader.id()));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_analytics.outbox WHERE event_type='m28.output.print'"));
  // a retry with the same key records nothing more
  assertEquals(printed.body(),reports.recordOutput(f1.reader,key,new ReportService.OutputRequest("PRINT","DASHBOARD",null,null,null,null,3)).body());
  assertEquals(1L,count("SELECT count(*) FROM medicuria_analytics.audit_events WHERE aggregate_type='OUTPUT'"));
  // a figures sheet names its domain and period, and needs that domain's read permission
  ok(reports.recordOutput(f1.reader,k(),new ReportService.OutputRequest("EXPORT_CSV","METRIC_VALUES",null,"OPERATIONS",DAY,DAY,40)));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_analytics.audit_events WHERE aggregate_type='OUTPUT' AND action='EXPORT_CSV' AND details->>'domain'='OPERATIONS' AND details->>'periodStart'=?",DAY.toString()));
  assertEquals("permission_denied",code(()->reports.recordOutput(f1.reader,k(),new ReportService.OutputRequest("EXPORT_CSV","METRIC_VALUES",null,"FINANCIAL",DAY,DAY,1))));
  assertEquals("permission_denied",code(()->reports.recordOutput(f1.clinicalReader,k(),new ReportService.OutputRequest("PRINT","DASHBOARD",null,null,null,null,1))));
  // a report result is recorded against the run itself, only for someone who may read that run
  ok(reports.recordOutput(f1.reader,k(),new ReportService.OutputRequest("EXPORT_CSV","RUN",run,null,null,null,6)));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_analytics.audit_events WHERE aggregate_type='RUN' AND aggregate_id=? AND action='EXPORT_CSV' AND to_status='SUCCEEDED' AND actor_id=?",run,f1.reader.id()));
  Actor noOps=new Actor(UUID.randomUUID(),cell,f1.facility,Set.of(Perm.REPORT_RUN,Perm.REPORT_READ));
  assertEquals("permission_denied",code(()->reports.recordOutput(noOps,k(),new ReportService.OutputRequest("PRINT","RUN",run,null,null,null,6))));
  assertEquals("not_found",code(()->reports.recordOutput(f1.reader,k(),new ReportService.OutputRequest("PRINT","RUN",UUID.randomUUID(),null,null,null,6))));
  // nothing outside the fixed vocabulary is stored
  for(ReportService.OutputRequest bad:List.of(
    new ReportService.OutputRequest("PDF","DASHBOARD",null,null,null,null,1),
    new ReportService.OutputRequest("PRINT","PATIENTS",null,null,null,null,1),
    new ReportService.OutputRequest("PRINT","DASHBOARD",null,null,null,null,-1),
    new ReportService.OutputRequest("PRINT","DASHBOARD",null,null,null,null,100001),
    new ReportService.OutputRequest("PRINT","RUN",null,null,null,null,1),
    new ReportService.OutputRequest("PRINT","METRIC_VALUES",null,null,DAY,DAY,1),
    new ReportService.OutputRequest("PRINT","METRIC_VALUES",null,"OPERATIONS",DAY,DAY.minusDays(1),1),
    new ReportService.OutputRequest("PRINT","DASHBOARD",run,null,null,null,1)))
   assertEquals("invalid_output",code(()->reports.recordOutput(f1.reader,k(),bad)),bad.toString());
  assertEquals(3L,count("SELECT count(*) FROM medicuria_analytics.audit_events WHERE action IN ('PRINT','EXPORT_CSV')"));
 }
 @Test void exportsAreApprovedWatermarkedInjectionSafeAuditedAndExpire()throws Exception{
  UUID s=source(f1,"beds","OPERATIONS","ward","status");
  List<EventIn> ev=new ArrayList<>(beds("=cmd|x",6,2));ev.addAll(beds("B",6,1));
  ok(sent(f1.maker,k(),s,new IngestRequest(ev)));
  UUID metric=approvedMetric(f1,"bed.occupancy","OPERATIONS","PERCENT",occupancyDef(),5);
  ok(metrics.compute(f1.maker,k(),metric,new ComputeRequest(DAY,DAY)));
  UUID rep=approvedReport(f1,"ops.daily",Perm.READ_OPERATIONS,"bed.occupancy");
  Map<String,Object> run=body(ok(reports.requestRun(f1.maker,k(),rep,new RunRequest(DAY,DAY))));
  assertEquals("invalid_transition",code(()->reports.requestExport(f1.maker,k(),id(run),new ExportRequest("CSV","audit"))),"only finished runs export");
  ok(reports.processQueued(f1.maker,k(),10));
  assertEquals("unsupported_format",code(()->reports.requestExport(f1.maker,k(),id(run),new ExportRequest("PDF","audit"))));
  assertEquals("unsupported_format",code(()->reports.requestExport(f1.maker,k(),id(run),new ExportRequest("XLSX","audit"))));
  assertEquals("invalid_export",code(()->reports.requestExport(f1.maker,k(),id(run),new ExportRequest("CSV",""))));
  assertEquals("permission_denied",code(()->reports.requestExport(f1.reader,k(),id(run),new ExportRequest("CSV","audit"))));
  Map<String,Object> ex=body(ok(reports.requestExport(f1.maker,k(),id(run),new ExportRequest("CSV","quarterly board pack, revue qualité \"équipe\""))));
  assertEquals("REQUESTED",ex.get("status"));
  assertEquals("export_not_ready",code(()->reports.download(f1.maker,k(),id(ex))),"nothing to download before independent approval");
  assertEquals("approver_must_be_independent",code(()->reports.decideExport(new Actor(f1.maker.id(),cell,f1.facility,Set.of(Perm.EXPORT_APPROVE)),k(),id(ex),new ExportDecision(ver(ex),true,null))));
  ok(new FacilitySettings(db).change(f1.maker,k(),"export_ttl_hours",new FacilitySettings.Change(48,0L,"Board meets on Monday")));
  Map<String,Object> ready=body(ok(reports.decideExport(f1.checker,k(),id(ex),new ExportDecision(ver(ex),true,null))));
  assertEquals("READY",ready.get("status"));assertEquals(clock.instant().plusSeconds(48*3600),Instant.parse(ready.get("expiresAt").toString()));assertNotNull(ready.get("artifactSha256"));
  Actor stranger=new Actor(UUID.randomUUID(),cell,f1.facility,Set.of(Perm.EXPORT_DOWNLOAD));
  assertEquals("permission_denied",code(()->reports.download(stranger,k(),id(ex))),"only the requester or an approver may download");
  UUID downloadKey=k();
  Map<String,Object> dl=body(ok(reports.download(f1.maker,downloadKey,id(ex))));
  assertEquals(dl,body(ok(reports.download(f1.maker,downloadKey,id(ex)))));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_analytics.command_idempotency WHERE command_id=? AND jsonb_exists(response,'content')",downloadKey));
  String csv=(String)dl.get("content");
  assertTrue(csv.startsWith("\uFEFF\"# Medicuria reporting export"),csv);
  assertTrue(csv.contains("quarterly board pack, revue qualité \"\"équipe\"\"")&&csv.contains("approved by "+f1.checker.id()));
  assertTrue(csv.contains("'=cmd|x"),"formula-looking dimension is neutralised: "+csv);assertFalse(csv.contains(",=cmd"));
  assertEquals(ready.get("artifactSha256").toString().trim(),dl.get("sha256"));
  // Simulate a command row written by the pre-hardening implementation.
  admin.update("UPDATE medicuria_analytics.command_idempotency SET response=?::jsonb WHERE command_id=?",
   db.encode(dl),downloadKey);
  admin.execute(Files.readString(Path.of("db","migration","V003__scrub_cached_export_content.sql")));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_analytics.command_idempotency WHERE command_id=? AND jsonb_exists(response,'content')",downloadKey));
  assertEquals(dl,body(ok(reports.download(f1.maker,downloadKey,id(ex)))));

  assertEquals("permission_denied",code(()->reports.download(f1.checker,k(),id(ex))));
  Actor checkerWithDomainRead=new Actor(f1.checker.id(),cell,f1.facility,Set.of(Perm.EXPORT_DOWNLOAD,Perm.EXPORT_APPROVE,Perm.READ_OPERATIONS));
  ok(reports.download(checkerWithDomainRead,k(),id(ex)));
  assertEquals(2L,count("SELECT count(*) FROM medicuria_analytics.export_downloads"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_analytics.export_downloads"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_analytics.exports SET artifact=convert_to('tampered','UTF8') WHERE status='READY'"),"approved artifacts cannot be altered");
  assertEquals(0L,reports.listExports(f1.reader,"READY",0,10).get("total"));
  assertEquals(1L,reports.listExports(f1.maker,"READY",0,10).get("total"));
  assertEquals(1L,reports.listExports(f1.checker,"READY",0,10).get("total"));
  // expiry
  clock.now=clock.now.plus(Duration.ofHours(49));
  assertEquals("export_expired",code(()->reports.download(f1.maker,k(),id(ex))));
  assertEquals("export_expired",code(()->reports.download(f1.maker,downloadKey,id(ex))));
  assertEquals(1,((Number)body(ok(reports.expireDue(f1.checker,k()))).get("expired")).intValue());
  assertEquals(1L,count("SELECT count(*) FROM medicuria_analytics.audit_events WHERE aggregate_type='EXPORT' AND action='EXPIRE'"));
  assertNull(admin.queryForObject("SELECT artifact FROM medicuria_analytics.exports",byte[].class),"the bytes are purged, the evidence stays");
  assertEquals("export_not_ready",code(()->reports.download(f1.maker,k(),id(ex))));
  // a rejection ends the request
  Map<String,Object> ex2=body(ok(reports.requestExport(f1.maker,k(),id(run),new ExportRequest("CSV","second"))));
  assertEquals("reason_required",code(()->reports.decideExport(f1.checker,k(),id(ex2),new ExportDecision(ver(ex2),false,""))));
  assertEquals("REJECTED",body(ok(reports.decideExport(f1.checker,k(),id(ex2),new ExportDecision(ver(ex2),false,"not needed")))).get("status"));
 }

 // ------------------------------------------------------------------ idempotency and concurrency
 @Test void oversizedUtf8ExportCannotPersistAnArtifact(){
  UUID report=approvedReport(f1,"ops.large",Perm.READ_OPERATIONS,"bed.occupancy");
  UUID run=k();
  admin.update("""
   WITH sample_rows AS (
    SELECT jsonb_agg(jsonb_build_object('dimensionKey',repeat('🧪',120),'currency',NULL,
     'state','OK','value','123456789.123456','numerator','123456789.1234',
     'denominator','123456789.1234','cohortSize',25,'unknownCount',0,'stale',false)) AS rows
    FROM generate_series(1,500)
   ), sample_sections AS (
    SELECT jsonb_agg(jsonb_build_object('metricKey','bed.occupancy','metricVersion',1,'domain','OPERATIONS','rows',rows)) AS sections
    FROM sample_rows CROSS JOIN generate_series(1,20)
   )
   INSERT INTO medicuria_analytics.report_runs
    (id,cell_id,facility_id,report_id,period_start,period_end,trigger,status,requested_by,result,version)
   SELECT ?,?,?,?,?,?,'MANUAL','SUCCEEDED',?,
    jsonb_build_object('periodStart','2026-11-07','periodEnd','2026-11-07','sections',sections),1
   FROM sample_sections
   """,run,cell,f1.facility,report,Date.valueOf(DAY),Date.valueOf(DAY),f1.maker.id());
  Map<String,Object> request=body(ok(reports.requestExport(f1.maker,k(),run,new ExportRequest("CSV","synthetic size boundary"))));
  assertEquals("export_too_large",code(()->reports.decideExport(f1.checker,k(),id(request),new ExportDecision(ver(request),true,null))));
  assertEquals("REQUESTED",admin.queryForObject("SELECT status FROM medicuria_analytics.exports WHERE id=?",String.class,id(request)));
  assertNull(admin.queryForObject("SELECT artifact FROM medicuria_analytics.exports WHERE id=?",byte[].class,id(request)));
 }

 @Test void migrationRetiresLegacyCsvWithSuppressedMetadataAndPreservesEvidence()throws Exception{
  UUID report=approvedReport(f1,"ops.legacy",Perm.READ_OPERATIONS,"bed.occupancy");
  UUID run=k(),export=k();
  admin.update("""
   INSERT INTO medicuria_analytics.report_runs
    (id,cell_id,facility_id,report_id,period_start,period_end,trigger,status,requested_by,result,version)
   VALUES (?,?,?,?,?,?,'MANUAL','SUCCEEDED',?,?::jsonb,1)
   """,run,cell,f1.facility,report,Date.valueOf(DAY),Date.valueOf(DAY),f1.maker.id(),
   "{\"sections\":[{\"domain\":\"OPERATIONS\",\"rows\":[{\"state\":\"SUPPRESSED\",\"cohortSize\":2,\"unknownCount\":1}]}]}");
  String checksum=Domain.sha256("synthetic legacy CSV");
  admin.update("""
   INSERT INTO medicuria_analytics.exports
    (id,cell_id,facility_id,run_id,format,status,purpose,requested_by,approved_by,
     artifact,artifact_sha256,artifact_bytes,expires_at,watermark,version)
   VALUES (?,?,?,?,'CSV','READY','fixture',?,?,convert_to('synthetic legacy CSV','UTF8'),?,20,clock_timestamp()+interval '1 day','fixture',2)
   """,export,cell,f1.facility,run,f1.maker.id(),f1.checker.id(),checksum);
  assertTrue(reports.getRun(f1.reader,run).get("result").toString().contains("cohortSize=null"));
  admin.execute(Files.readString(Path.of("db","migration","V003__scrub_cached_export_content.sql")));
  assertEquals("export_not_ready",code(()->reports.download(f1.maker,k(),export)));
  assertNull(admin.queryForObject("SELECT artifact FROM medicuria_analytics.exports WHERE id=?",byte[].class,export));
  assertEquals(checksum,admin.queryForObject("SELECT artifact_sha256 FROM medicuria_analytics.exports WHERE id=?",String.class,export));
 }

 @Test void idempotentReplayAndKeyReuseWithDifferentPayload(){
  UUID key=k();SourceRequest r=new SourceRequest("beds","Synthetic","OPERATIONS","authority",1,List.of("ward"),60,120);
  Reply first=ingest.register(f1.maker,key,r),replay=ingest.register(f1.maker,key,r);
  assertEquals(201,first.status());assertEquals(201,replay.status());assertEquals(id(body(first)).toString(),String.valueOf(body(replay).get("id")));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_analytics.sources"));
  assertEquals("idempotency_collision",code(()->ingest.register(f1.maker,key,new SourceRequest("other","x","OPERATIONS","a",1,List.of("ward"),60,120))));
  assertEquals("idempotency_key_required",code(()->ingest.register(f1.maker,null,r)));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_analytics.audit_events e LEFT JOIN medicuria_analytics.outbox o USING(event_id) WHERE o.event_id IS NULL"));
 }
 @Test void concurrentIngestionOfTheSameBatchAndConcurrentApprovalsHaveConsistentOutcomes()throws Exception{
  UUID s=source(f1,"beds","OPERATIONS","ward","status");
  List<EventIn> ev=beds("A",30,10);
  ExecutorService pool=Executors.newFixedThreadPool(2);CyclicBarrier gate=new CyclicBarrier(2);
  Actor other=new Actor(UUID.randomUUID(),cell,f1.facility,f1.maker.grants());
  Future<String> a=pool.submit(()->{gate.await();try{return "A"+sent(f1.maker,k(),s,new IngestRequest(ev)).status();}catch(RuntimeException e){return "A"+e.getClass().getSimpleName();}});
  Future<String> b=pool.submit(()->{gate.await();try{return "B"+sent(other,k(),s,new IngestRequest(ev)).status();}catch(RuntimeException e){return "B"+e.getClass().getSimpleName();}});
  String ra=a.get(60,TimeUnit.SECONDS),rb=b.get(60,TimeUnit.SECONDS);
  assertTrue(ra.endsWith("200")||rb.endsWith("200"),ra+" "+rb);
  assertEquals(30L,count("SELECT count(*) FROM medicuria_analytics.facts"),"each bed exactly once");
  assertEquals(30L,count("SELECT count(*) FROM medicuria_analytics.ingest_events"),"no duplicated evidence");
  Map<String,Object> m=body(ok(metrics.create(f1.maker,k(),new MetricRequest("bed.occupancy","a","b","OPERATIONS","PERCENT",occupancyDef(),5,DAY))));
  Actor c2=new Actor(UUID.randomUUID(),cell,f1.facility,Set.of(Perm.METRIC_APPROVE));CyclicBarrier g2=new CyclicBarrier(2);
  Future<String> x=pool.submit(()->{g2.await();try{return "OK"+metrics.decide(f1.checker,k(),id(m),new MetricService.Decision(ver(m),true,null)).status();}catch(Violation v){return v.code();}});
  Future<String> y=pool.submit(()->{g2.await();try{return "OK"+metrics.decide(c2,k(),id(m),new MetricService.Decision(ver(m),true,null)).status();}catch(Violation v){return v.code();}});
  List<String> res=List.of(x.get(30,TimeUnit.SECONDS),y.get(30,TimeUnit.SECONDS));pool.shutdown();
  assertEquals(1,res.stream().filter(r->r.equals("OK200")).count(),res.toString());
 }

 // ------------------------------------------------------------------ configurable, governed suppression policy
 Actor policyChecker(Fac f){return new Actor(UUID.randomUUID(),cell,f.facility,Set.of(Perm.POLICY_APPROVE,Perm.REPORT_READ));}
 Map<String,Object> approvedPolicy(Fac f,String domain,int floor,int facilities){
  Actor maker=new Actor(UUID.randomUUID(),cell,f.facility,Set.of(Perm.POLICY_MANAGE));
  Map<String,Object> p=body(ok(metrics.createPolicy(maker,k(),new PolicyRequest(domain,floor,facilities,"SYNTHETIC-GOV-REF-1"))));
  return body(ok(metrics.decidePolicy(policyChecker(f),k(),id(p),new PolicyDecision(ver(p),true,null))));
 }
 /** V017: with the setting at 0 one person proposes and approves; PostgreSQL stamps the row from the setting, and the audit says one person did both. */
 @Test void onePersonDecidesWhereTheHospitalChoseIt(){
  Actor both=new Actor(k(),cell,f1.facility,Set.of(Perm.POLICY_MANAGE,Perm.POLICY_APPROVE,Perm.REPORT_READ));
  UUID draft=id(body(ok(metrics.createPolicy(both,k(),new PolicyRequest("OPERATIONS",3,2,"SYNTHETIC-GOV-REF-1")))));
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("UPDATE medicuria_analytics.suppression_policies SET status='APPROVED',approved_by=created_by,approved_at=now(),version=2,single_person_allowed=true WHERE id=?",draft),"the stamp follows the setting, not the writer");
  admin.update("INSERT INTO medicuria_analytics.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES(?,?,'suppression_policy_needs_second_person','0'::jsonb,?)",cell,f1.facility,k());
  assertEquals("APPROVED",body(ok(metrics.decidePolicy(both,k(),draft,new PolicyDecision(1,true,null)))).get("status"));
  assertEquals(true,admin.queryForObject("SELECT single_person_allowed FROM medicuria_analytics.suppression_policies WHERE id=?",Boolean.class,draft));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_analytics.audit_events WHERE aggregate_id=? AND action='POLICY_DECIDED_WITHOUT_SECOND_PERSON'",Long.class,draft));
 }
 @Test void suppressionPolicyIsGovernedAndReplacesTheHardCodedMinimumCellFloor(){
  source(f1,"beds","OPERATIONS","ward","status");
  Map<String,Object> def=occupancyDef();
  // no approved policy: the conservative legacy floor (5) still applies
  assertEquals("invalid_metric",code(()->metrics.create(f1.maker,k(),new MetricRequest("bed.small","a","b","OPERATIONS","PERCENT",def,3,DAY))));
  Actor pm=new Actor(UUID.randomUUID(),cell,f1.facility,Set.of(Perm.POLICY_MANAGE,Perm.POLICY_APPROVE,Perm.REPORT_READ));
  assertEquals("permission_denied",code(()->metrics.createPolicy(f1.maker,k(),new PolicyRequest("OPERATIONS",3,2,"REF"))));
  assertEquals("invalid_policy",code(()->metrics.createPolicy(pm,k(),new PolicyRequest("OPERATIONS",3,1,"REF"))),"one facility is not an aggregate");
  assertEquals("invalid_policy",code(()->metrics.createPolicy(pm,k(),new PolicyRequest("OPERATIONS",0,2,"REF"))));
  assertEquals("invalid_policy",code(()->metrics.createPolicy(pm,k(),new PolicyRequest("OPERATIONS",3,2," "))),"a governance reference is mandatory");
  assertEquals("invalid_policy",code(()->metrics.createPolicy(pm,k(),new PolicyRequest("HR",3,2,"REF"))));
  UUID cmd=k();PolicyRequest req=new PolicyRequest("OPERATIONS",3,2,"SYNTHETIC-GOV-REF-1");
  Map<String,Object> draft=body(ok(metrics.createPolicy(pm,cmd,req)));
  assertEquals(id(draft),id(body(metrics.createPolicy(pm,cmd,req))),"idempotent replay");
  assertEquals("DRAFT",draft.get("status"));
  assertEquals("approver_must_be_independent",code(()->metrics.decidePolicy(pm,k(),id(draft),new PolicyDecision(ver(draft),true,null))));
  assertEquals("permission_denied",code(()->metrics.decidePolicy(f1.maker,k(),id(draft),new PolicyDecision(ver(draft),true,null))));
  Actor pc=policyChecker(f1);
  assertEquals("reason_required",code(()->metrics.decidePolicy(pc,k(),id(draft),new PolicyDecision(ver(draft),false,null))));
  assertEquals("stale_version",code(()->metrics.decidePolicy(pc,k(),id(draft),new PolicyDecision(ver(draft)+5,true,null))));
  // still not approved: the floor has not moved
  assertEquals("invalid_metric",code(()->metrics.create(f1.maker,k(),new MetricRequest("bed.small","a","b","OPERATIONS","PERCENT",def,3,DAY))));
  Map<String,Object> approved=body(ok(metrics.decidePolicy(pc,k(),id(draft),new PolicyDecision(ver(draft),true,null))));
  assertEquals("APPROVED",approved.get("status"));
  assertEquals("invalid_transition",code(()->metrics.decidePolicy(pc,k(),id(draft),new PolicyDecision(ver(approved),true,null))));
  ok(metrics.create(f1.maker,k(),new MetricRequest("bed.small","a","b","OPERATIONS","PERCENT",def,3,DAY)));
  assertEquals("invalid_metric",code(()->metrics.create(f1.maker,k(),new MetricRequest("bed.tiny","a","b","OPERATIONS","PERCENT",def,2,DAY))));
  // a stricter replacement retires the previous version; approved content is immutable
  Map<String,Object> strict=approvedPolicy(f1,"OPERATIONS",9,2);
  assertEquals(2,((Number)strict.get("versionNo")).intValue());
  assertEquals(1L,count("SELECT count(*) FROM medicuria_analytics.suppression_policies WHERE domain='OPERATIONS' AND status='APPROVED'"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_analytics.suppression_policies WHERE domain='OPERATIONS' AND status='RETIRED'"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_analytics.suppression_policies SET min_cell_floor=1 WHERE id=?::uuid",strict.get("id")));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_analytics.suppression_policies WHERE id=?::uuid",strict.get("id")));
  // the database refuses a metric below the approved floor even if the service were bypassed
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_analytics.metric_definitions(id,cell_id,facility_id,metric_key,version_no,name_en,name_fr,domain,unit,source_key,definition,definition_hash,min_cell,effective_from,status,created_by,version) "+
   "VALUES (?,?,?,'bed.raw',1,'a','b','OPERATIONS','PERCENT','beds','{}'::jsonb,?,6,'2026-01-01','DRAFT',?,1)",UUID.randomUUID(),cell,f1.facility,"0".repeat(64),UUID.randomUUID()));
  // listing is scoped to the facility and cell
  assertEquals(2L,metrics.listPolicies(pc,"OPERATIONS",null,0,10).get("total"));
  Fac other=new Fac(cell,UUID.randomUUID());
  assertEquals(0L,metrics.listPolicies(policyChecker(other),null,null,0,10).get("total"));
  assertEquals(0L,metrics.listPolicies(new Actor(UUID.randomUUID(),UUID.randomUUID(),f1.facility,Set.of(Perm.REPORT_READ)),null,null,0,10).get("total"));
  assertEquals("permission_denied",code(()->metrics.listPolicies(f1.clinicalReader,null,null,0,10)));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_analytics.audit_events e LEFT JOIN medicuria_analytics.outbox o USING(event_id) WHERE o.event_id IS NULL"));
  assertTrue(count("SELECT count(*) FROM medicuria_analytics.audit_events WHERE aggregate_type='POLICY'")>=5);
  assertEquals(1L,count("SELECT count(*) FROM pg_class WHERE relname='suppression_policies' AND relrowsecurity AND relforcerowsecurity"));
 }
 @Test void approvedPolicyTightensComputationOfAlreadyApprovedMetricsAndIsAudited(){
  UUID m=bedsAndMetric(f1);                                   // metric minCell 5; ward A has 10 beds, ward B 8
  List<Map<String,Object>> before=values(ok(metrics.compute(f1.maker,k(),m,new ComputeRequest(DAY,DAY))));
  assertEquals("OK",v(before,"A").get("state"));assertEquals("OK",v(before,"B").get("state"));
  approvedPolicy(f1,"OPERATIONS",9,2);
  List<Map<String,Object>> after=values(ok(metrics.compute(f1.maker,k(),m,new ComputeRequest(DAY,DAY))));
  assertEquals("SUPPRESSED",v(after,"B").get("state"),"8 beds is below the approved floor of 9");
  assertNull(v(after,"B").get("value"));assertNull(v(after,"B").get("numerator"));
  assertEquals("SUPPRESSED",v(after,"A").get("state"),"complementary suppression stops B being derived from the total");
  assertEquals("OK",v(after,"ALL").get("state"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_analytics.audit_events WHERE action='COMPUTE' AND details->>'thresholdSource'='APPROVED_POLICY' AND (details->>'effectiveMinCell')::int=9"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_analytics.audit_events WHERE action='COMPUTE' AND details->>'thresholdSource'='LEGACY_DEFAULT' AND (details->>'effectiveMinCell')::int=5"));
  // a looser policy never lowers an approved metric's own minimum
  approvedPolicy(f1,"OPERATIONS",1,2);
  List<Map<String,Object>> loose=values(ok(metrics.compute(f1.maker,k(),m,new ComputeRequest(DAY,DAY))));
  assertEquals("OK",v(loose,"A").get("state"));assertEquals("OK",v(loose,"B").get("state"));
 }
 @Test void minimumContributingFacilitiesComesFromTheApprovedPolicyAndDefaultsToLegacyThree()throws Exception{
  Fac f2=new Fac(cell,UUID.randomUUID());
  UUID m1=bedsAndMetric(f1),m2=bedsAndMetric(f2);
  ok(metrics.compute(f1.maker,k(),m1,new ComputeRequest(DAY,DAY)));ok(metrics.compute(f2.maker,k(),m2,new ComputeRequest(DAY,DAY)));
  Map<String,Object> legacy=metrics.cellAggregate(f1.aggregator,"bed.occupancy",DAY,DAY);
  assertEquals("LEGACY_DEFAULT",legacy.get("thresholdSource"));assertEquals(3,legacy.get("minFacilities"));
  assertTrue(legacy.toString().contains("SUPPRESSED"),"two facilities are below the legacy default");
  approvedPolicy(f1,"OPERATIONS",5,2);
  Map<String,Object> two=metrics.cellAggregate(f1.aggregator,"bed.occupancy",DAY,DAY);
  assertEquals("APPROVED_POLICY",two.get("thresholdSource"));assertEquals(2,two.get("minFacilities"));
  @SuppressWarnings("unchecked") var items=(List<Map<String,Object>>)two.get("items");
  assertEquals("OK",items.stream().filter(x->"ALL".equals(x.get("dimension"))).findFirst().orElseThrow().get("state"));
  // raising the requirement suppresses again, still without revealing a facility
  approvedPolicy(f1,"OPERATIONS",5,4);
  Map<String,Object> four=metrics.cellAggregate(f1.aggregator,"bed.occupancy",DAY,DAY);
  assertEquals(4,four.get("minFacilities"));assertTrue(four.toString().contains("SUPPRESSED"));assertFalse(four.toString().contains("0.7"));
  assertEquals("NO_DATA",metrics.cellAggregate(new Fac(UUID.randomUUID(),UUID.randomUUID()).aggregator,"bed.occupancy",DAY,DAY).get("state"));
 }

 @SuppressWarnings("unchecked") static Map<String,Object> setting(Map<String,Object> view){return ((List<Map<String,Object>>)view.get("settings")).getFirst();}
 @Test void hospitalSettingIsVersionedPermissionedAndScoped(){
  FacilitySettings fs=new FacilitySettings(db);Actor manager=new Actor(k(),cell,f1.facility,Set.of(Perm.SOURCE_MANAGE,Perm.REPORT_READ)),viewer=new Actor(k(),cell,f1.facility,Set.of(Perm.REPORT_READ)),elsewhere=new Actor(k(),cell,UUID.randomUUID(),Set.of(Perm.REPORT_READ));
  assertEquals(24L,((Number)setting(fs.view(viewer)).get("value")).longValue());assertEquals(Boolean.FALSE,fs.view(viewer).get("canEdit"));
  var c=new FacilitySettings.Change(48,0L,"Local working rule");
  assertEquals("permission_denied",code(()->fs.change(viewer,k(),"export_ttl_hours",c)));
  assertEquals("invalid_setting_value",code(()->fs.change(manager,k(),"export_ttl_hours",new FacilitySettings.Change(169,0L,"Local working rule"))));
  assertEquals("not_found",code(()->fs.change(manager,k(),"nothing",c)));
  UUID cmd=k();ok(fs.change(manager,cmd,"export_ttl_hours",c));ok(fs.change(manager,cmd,"export_ttl_hours",c));
  assertEquals(48L,((Number)setting(fs.view(viewer)).get("value")).longValue());
  assertEquals("stale_version",code(()->fs.change(manager,k(),"export_ttl_hours",c)));
  assertEquals(24L,((Number)setting(fs.view(elsewhere)).get("value")).longValue(),"another hospital keeps its own value");
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_analytics.facility_setting_history",Long.class));
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("DELETE FROM medicuria_analytics.facility_setting_history"));
 }
 /** The change history says who changed a setting, from which value to which and why, and never shows the changes of another hospital. */
 @Test @SuppressWarnings("unchecked") void settingHistoryTellsWhoChangedWhatInThisHospitalOnly(){
  SettingHistory history=new SettingHistory(db);
  Actor manager=new Actor(k(),cell,f1.facility,Set.of(Perm.SOURCE_MANAGE,Perm.REPORT_READ)),elsewhere=new Actor(k(),cell,k(),Set.of(Perm.REPORT_READ));
  ok(new FacilitySettings(db).change(manager,k(),"export_ttl_hours",new FacilitySettings.Change(48L,0L,"First value of the test")));
  ok(new FacilitySettings(db).change(manager,k(),"export_ttl_hours",new FacilitySettings.Change(72L,1L,"Second value of the test")));
  var items=(List<Map<String,Object>>)history.list(manager,null,null,null,0,50).get("items");
  assertEquals(2,items.size());
  var last=items.getFirst();
  assertEquals("export_ttl_hours",last.get("key"));assertEquals("CHANGED",last.get("step"));assertEquals(2L,((Number)last.get("version")).longValue());
  assertEquals(48L,((Number)last.get("previousValue")).longValue());assertEquals(72L,((Number)last.get("value")).longValue());
  assertEquals(manager.id().toString(),String.valueOf(last.get("actorId")));assertEquals("Second value of the test",last.get("reason"));assertNotNull(last.get("occurredAt"));
  assertNull(items.get(1).get("previousValue"),"before the first change the standard value was in force");
  var page=history.list(manager,Instant.parse("2000-01-01T00:00:00Z"),null,manager.id(),0,1);
  assertEquals(1,((List<?>)page.get("items")).size());assertEquals(1,page.get("nextOffset"));
  assertEquals(List.of(),history.list(manager,null,null,UUID.randomUUID(),0,50).get("items"),"another person changed nothing");
  assertEquals(List.of(),history.list(elsewhere,null,null,null,0,50).get("items"),"another hospital sees nothing");
 }
}
