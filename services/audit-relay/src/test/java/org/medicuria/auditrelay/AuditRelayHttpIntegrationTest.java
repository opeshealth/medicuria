package org.medicuria.auditrelay;

import static org.junit.jupiter.api.Assertions.*;

import com.nimbusds.jose.*;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.*;
import java.nio.file.*;
import java.security.*;
import java.security.interfaces.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.Date;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.support.*;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.web.server.servlet.context.ServletWebServerApplicationContext;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.*;
import org.springframework.security.oauth2.jwt.*;
import org.medicuria.auditcore.AuditPlatform;

/** Real relay, real audit-core over HTTP with signature-checked JWTs, real PostgreSQL and restricted roles. Synthetic data only. */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class AuditRelayHttpIntegrationTest {
 static final UUID CELL=UUID.fromString("35000000-0000-4000-8000-000000000001"),FAC=UUID.fromString("35000000-0000-4000-8000-000000000002"),
  OTHER_FAC=UUID.fromString("35000000-0000-4000-8000-000000000003"),RELAY_ACTOR=UUID.fromString("35000000-0000-4000-8000-000000000004"),
  ISSUER_ACTOR=UUID.fromString("35000000-0000-4000-8000-000000000005"),SOURCE_ACTOR=UUID.fromString("35000000-0000-4000-8000-000000000006");
 static final String RUNTIME_PW="relay-ci-only",READER_PW="reader-ci-only";
 static RSAPublicKey publicKey;
 RSAPrivateKey privateKey;KeyPair signing;ConfigurableApplicationContext app;String base;
 final Registry.Source source=Registry.load(Path.of("config","sources.json")).sources().stream().filter(s->s.key().equals("m32.privacy")).findFirst().orElseThrow();
 final Evidence.Scope scope=new Evidence.Scope(CELL,FAC);
 final AtomicBoolean tokenRejected=new AtomicBoolean();

 static String env(String n){return System.getenv(n);}
 static String url(){return env("MEDICURIA_AUDIT_RELAY_TEST_JDBC_URL");}
 Connection admin()throws SQLException{return DriverManager.getConnection(url(),env("MEDICURIA_AUDIT_RELAY_TEST_ADMIN_USER"),env("MEDICURIA_AUDIT_RELAY_TEST_ADMIN_PASSWORD"));}
 Connection as(String role,String pw)throws SQLException{return DriverManager.getConnection(url(),role,pw);}
 void exec(String sql)throws Exception{try(Connection c=admin();Statement s=c.createStatement()){s.execute(sql);}}
 void role(String name,String pw)throws Exception{
  exec("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='"+name+"') THEN CREATE ROLE "+name+" LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD '"+pw+"';END IF;END $$");
 }
 void apply(String file)throws Exception{exec(Files.readString(Path.of(file)));}

 @Configuration(proxyBeanMethods=false)
 static class LocalVerification{
  @Bean static BeanDefinitionRegistryPostProcessor replaceDecoder(){
   return new BeanDefinitionRegistryPostProcessor(){
    @Override public void postProcessBeanDefinitionRegistry(BeanDefinitionRegistry r){
     r.removeBeanDefinition("jwtDecoder");
     r.registerBeanDefinition("jwtDecoder",BeanDefinitionBuilder.genericBeanDefinition(JwtDecoder.class,
      ()->NimbusJwtDecoder.withPublicKey(publicKey).build()).getBeanDefinition());
    }
    @Override public void postProcessBeanFactory(org.springframework.beans.factory.config.ConfigurableListableBeanFactory f){}
   };
  }
 }
 @BeforeAll void start()throws Exception{
  Assumptions.assumeTrue("1".equals(env("MEDICURIA_AUDIT_RELAY_PG_TEST")));
  KeyPairGenerator g=KeyPairGenerator.getInstance("RSA");g.initialize(2048);KeyPair kp=g.generateKeyPair();
  publicKey=(RSAPublicKey)kp.getPublic();privateKey=(RSAPrivateKey)kp.getPrivate();
  signing=KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
  role("medicuria_audit_runtime",RUNTIME_PW);role("medicuria_audit_relay_runtime",RUNTIME_PW);role("medicuria_audit_relay_reader",READER_PW);role("medicuria_privacy_runtime",RUNTIME_PW);
  app=new SpringApplicationBuilder(AuditPlatform.class,LocalVerification.class).properties(Map.of(
   "server.port","0","spring.datasource.url",url(),"spring.datasource.username","medicuria_audit_runtime","spring.datasource.password",RUNTIME_PW,
   "spring.sql.init.mode","never","medicuria.audit.db-runtime-role","medicuria_audit_runtime")).run();
  base="http://127.0.0.1:"+((ServletWebServerApplicationContext)app).getWebServer().getPort();
 }
 @AfterAll void stop(){if(app!=null)app.close();}
 @BeforeEach void schemas()throws Exception{
  Assumptions.assumeTrue("1".equals(env("MEDICURIA_AUDIT_RELAY_PG_TEST")));
  tokenRejected.set(false);
  exec("DROP SCHEMA IF EXISTS medicuria_audit CASCADE;DROP SCHEMA IF EXISTS medicuria_audit_relay CASCADE;DROP SCHEMA IF EXISTS medicuria_privacy CASCADE;");
  for(String v:List.of("V001__m34_audit_provenance_evidence","V002__m34_attested_envelope_and_chain_guards","V003__m34_evidence_admission_integrity","V004__m34_legal_hold_placement","V008__m34_local_sealing","V009__m34_activity_log","V012__m34_who_reviews_exports_holds_and_retention"))apply("../audit-core/db/migration/"+v+".sql");
  // These tests stand in for an outside proof publisher, so both facilities have local sealing switched off.
  for(UUID f:List.of(FAC,OTHER_FAC))exec("INSERT INTO medicuria_audit.sealing_settings(cell_id,facility_id,version,local_sealing,changed_by,reason) VALUES('"+CELL+"','"+f+"',1,false,'"+ISSUER_ACTOR+"','synthetic setting')");
  apply("db/migration/V001__m34_audit_relay_state.sql");apply("db/migration/V002__m34_capture_blocked.sql");apply("db/migration/V003__m34_source_poll_freshness.sql");
  for(String v:List.of("V001__m32_consent_privacy_governance","V002__m32_evidence_revocation_advisory_fence","V003__m32_retention_erasure_legal_hold"))apply("../privacy-core/db/migration/"+v+".sql");
  exec(Registry.authoritySql(source,"medicuria_audit_relay_reader"));
 }
 String token(Evidence.Scope s)throws Exception{
  if(tokenRejected.get())return "not.a.jwt";
  var claims=new JWTClaimsSet.Builder().subject(RELAY_ACTOR.toString()).claim("medicuria_cell",s.cell().toString()).claim("medicuria_facility",s.facility().toString())
   .claim("medicuria_permissions",List.of("m34:ingest")).claim("medicuria_grant_expires",Instant.now().getEpochSecond()+600).expirationTime(Date.from(Instant.now().plusSeconds(600))).build();
  SignedJWT jwt=new SignedJWT(new JWSHeader(JWSAlgorithm.RS256),claims);jwt.sign(new RSASSASigner(privateKey));return jwt.serialize();
 }
 Relay relay(String target,Duration backoff){
  return new Relay(()->as("medicuria_audit_relay_runtime",RUNTIME_PW),Map.of(source.key(),()->as("medicuria_audit_relay_reader",READER_PW)),List.of(source),List.of(scope),
   new Http.AuditClient(target,this::token),new Evidence.Signer("synthetic-relay-key",signing.getPrivate()),
   new Relay.Policy(Duration.ofMinutes(5),200,60,100,backoff,backoff),Clock.systemUTC());
 }
 Relay relay(){return relay(base,Duration.ZERO.plusMillis(1));}
 UUID sourceEvent(UUID facility,String action)throws Exception{
  UUID id=UUID.randomUUID();
  try(Connection c=admin();PreparedStatement p=c.prepareStatement("INSERT INTO medicuria_privacy.audit_events(event_id,cell_id,facility_id,aggregate_type,aggregate_id,action,aggregate_version,actor_id,command_id,digest_sha256) VALUES(?,?,?,'directive',?,?,1,?,?,?)")){
   p.setObject(1,id);p.setObject(2,CELL);p.setObject(3,facility);p.setObject(4,UUID.randomUUID());p.setString(5,action);p.setObject(6,SOURCE_ACTOR);p.setObject(7,UUID.randomUUID());p.setString(8,"b".repeat(64));p.executeUpdate();
  }
  return id;
 }
 /** Stands in for the external proof publisher: it attests exactly what the relay signed. */
 int attestAll()throws Exception{
  try(Connection c=admin();Statement s=c.createStatement()){
   return s.executeUpdate("INSERT INTO medicuria_audit.ingest_attestations(proof_id,cell_id,facility_id,source_id,source_event_id,stream_id,sequence,payload_sha256,issuer,approved_by,valid_from,valid_until,source_actor,subject_ref,event_action,event_outcome,occurred_at,envelope_sha256) "+
    "SELECT d.proof_id,d.cell_id,d.facility_id,d.source_id,d.source_event_id,d.stream_id,d.sequence,d.payload_sha256,'synthetic-audit-issuer','"+ISSUER_ACTOR+"',clock_timestamp()-interval '5 minutes',clock_timestamp()+interval '2 hours',d.source_actor,d.subject_ref,d.action,d.outcome,d.occurred_at,d.envelope_sha256 "+
    "FROM medicuria_audit_relay.deliveries d WHERE NOT EXISTS(SELECT 1 FROM medicuria_audit.ingest_attestations a WHERE a.proof_id=d.proof_id)");
  }
 }
 long count(String sql)throws Exception{try(Connection c=admin();Statement s=c.createStatement();ResultSet r=s.executeQuery(sql)){r.next();return r.getLong(1);}}
 long evidence()throws Exception{return count("SELECT count(*) FROM medicuria_audit.evidence_events");}
 long status(String st)throws Exception{return count("SELECT count(*) FROM medicuria_audit_relay.deliveries WHERE status='"+st+"'");}

 @Test void withLocalSealingTheRecordsArriveWithoutAnOutsidePublisher()throws Exception{
  sourceEvent(FAC,"DIRECTIVE_CREATE");
  exec("INSERT INTO medicuria_audit.sealing_settings(cell_id,facility_id,version,local_sealing,changed_by,reason) VALUES('"+CELL+"','"+FAC+"',2,true,'"+ISSUER_ACTOR+"','synthetic setting')");
  var r=relay().runOnce();
  assertEquals(1,r.delivered());assertEquals(0,r.awaitingAttestation());assertEquals(1,evidence());
 }
 @Test void theRelayReportsItsSourcesAndTheDepartmentsOfTheStaff()throws Exception{
  UUID headRef=UUID.randomUUID();
  exec("DROP SCHEMA IF EXISTS medicuria_hr CASCADE;CREATE SCHEMA medicuria_hr;"+
   "CREATE TABLE medicuria_hr.departments(id uuid,cell_id uuid,facility_id uuid,code text,name text);"+
   "CREATE TABLE medicuria_hr.staff(id uuid,cell_id uuid,facility_id uuid,user_ref uuid,department_id uuid,status text,family_name text);"+
   "CREATE TABLE medicuria_hr.staff_changes(id uuid,cell_id uuid,facility_id uuid,staff_id uuid,kind text,to_department_id uuid,status text,applied_at timestamptz);"+
   "CREATE TABLE medicuria_hr.department_head_changes(id uuid,cell_id uuid,facility_id uuid,department_id uuid,head_staff_id uuid,status text,applied_at timestamptz);"+
   "ALTER TABLE medicuria_hr.departments ENABLE ROW LEVEL SECURITY;ALTER TABLE medicuria_hr.staff ENABLE ROW LEVEL SECURITY;"+
   "ALTER TABLE medicuria_hr.staff_changes ENABLE ROW LEVEL SECURITY;ALTER TABLE medicuria_hr.department_head_changes ENABLE ROW LEVEL SECURITY;"+
   "GRANT USAGE ON SCHEMA medicuria_hr TO medicuria_audit_relay_reader");
  exec(Files.readString(Path.of("config","source-extra","m24.hr.sql")));
  String scoped="'"+CELL+"','"+FAC+"'",department="'35000000-0000-4000-8000-0000000000d1'",person="'35000000-0000-4000-8000-0000000000e1'";
  exec("INSERT INTO medicuria_hr.departments VALUES("+department+","+scoped+",'LAB','Laboratory');"+
   "INSERT INTO medicuria_hr.staff VALUES("+person+","+scoped+",'"+headRef+"',"+department+",'ACTIVE','x');"+
   "INSERT INTO medicuria_hr.department_head_changes VALUES(gen_random_uuid(),"+scoped+","+department+","+person+",'APPLIED',now())");
  try(Connection c=as("medicuria_audit_relay_reader",READER_PW);Statement s=c.createStatement()){
   assertThrows(SQLException.class,()->s.execute("SELECT family_name FROM medicuria_hr.staff"),"no name can be read");
  }
  Relay.Connections reader=()->as("medicuria_audit_relay_reader",READER_PW);
  var r=new Relay(()->as("medicuria_audit_relay_runtime",RUNTIME_PW),Map.of(source.key(),reader,"m24.hr",reader),List.of(source),List.of(scope),
   new Http.AuditClient(base,this::token),new Evidence.Signer("synthetic-relay-key",signing.getPrivate()),
   new Relay.Policy(Duration.ofMinutes(5),200,60,100,Duration.ofMillis(1),Duration.ofMillis(1)),Clock.systemUTC());
  r.reportDepartments();r.reportDepartments();
  assertEquals(1,count("SELECT count(*) FROM medicuria_audit.department_snapshots"),"the same departments are one copy");
  assertEquals(1,count("SELECT count(*) FROM medicuria_audit.department_heads WHERE staff_ref='"+headRef+"' AND department_code='LAB'"));
  sourceEvent(FAC,"DIRECTIVE_CREATE");r.runOnce();r.reportSources();
  assertEquals(1,count("SELECT count(*) FROM medicuria_audit.relay_sources WHERE source_key='m32.privacy' AND waiting=1 AND last_event_at IS NOT NULL AND last_error='AUDIT_ATTESTATION_REQUIRED'"));
  exec("DROP SCHEMA medicuria_hr CASCADE");
 }
 @Test void signInRecordsArriveWithoutTheReasonOrTheStaffId()throws Exception{
  exec("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_signin_owner') THEN CREATE ROLE medicuria_signin_owner NOLOGIN;END IF;END $$;DROP SCHEMA IF EXISTS medicuria_signin CASCADE");
  try(var files=Files.list(Path.of("../staff-signin/db/migration"))){for(Path f:files.sorted().toList())exec(Files.readString(f));}
  exec("GRANT USAGE ON SCHEMA medicuria_signin TO medicuria_signin_owner;GRANT SELECT ON ALL TABLES IN SCHEMA medicuria_signin TO medicuria_signin_owner");
  var signin=Registry.load(Path.of("config","sources.json")).sources().stream().filter(s->s.key().equals("m33.signin")).findFirst().orElseThrow();
  for(int i=0;i<2;i++)exec(RelayMain.authority(Path.of("config"),signin));
  exec("INSERT INTO medicuria_signin.audit(cell_id,staff_id,kind,reason,occurred_at) VALUES('"+CELL+"','LAB-000000-0','SIGNIN_DENIED','not for the log',now()),('"+CELL+"',NULL,'SETTINGS_CHANGED','not for the log',now())");
  try(Connection c=as("medicuria_audit_relay_reader",READER_PW);Statement s=c.createStatement()){
   assertThrows(SQLException.class,()->s.execute("SELECT reason FROM medicuria_signin.audit"));
   assertThrows(SQLException.class,()->s.execute("SELECT password_hash FROM medicuria_signin.credentials"));
  }
  var r=new Relay(()->as("medicuria_audit_relay_runtime",RUNTIME_PW),Map.of("m33.signin",()->as("medicuria_audit_relay_reader",READER_PW)),List.of(signin),List.of(scope),
   new Http.AuditClient(base,this::token),new Evidence.Signer("synthetic-relay-key",signing.getPrivate()),
   new Relay.Policy(Duration.ofMinutes(5),200,60,100,Duration.ofMillis(1),Duration.ofMillis(1)),Clock.systemUTC());
  assertEquals(2,r.runOnce().captured());
  assertEquals(1,count("SELECT count(*) FROM medicuria_audit_relay.deliveries WHERE action='SIGNIN_DENIED' AND outcome='DENIED' AND facility_id='"+FAC+"' AND source_actor='4d333300-0000-4000-8000-000000000001'"));
  assertEquals(1,count("SELECT count(*) FROM medicuria_audit_relay.deliveries WHERE action='SETTINGS_CHANGED' AND outcome='SUCCESS' AND source_actor='4d333300-0000-4000-8000-000000000002'"));
  exec("DROP SCHEMA medicuria_signin CASCADE");
 }
 @Test void aQuietSourceRequiresAnActualSuccessfulPollAndAgesOutAcrossRestart()throws Exception{
  Duration allowed=Duration.ofMinutes(5);
  var unseen=relay().status();
  assertEquals(1,unseen.size());assertNull(unseen.getFirst().lastSuccessfulPollAt());
  assertFalse(Relay.healthy(unseen,Instant.now(),allowed));
  assertFalse(Relay.healthy(List.of(),Instant.now(),allowed));
  assertEquals(0,relay().runOnce().captured());
  var quiet=relay().status().getFirst();
  Instant polled=quiet.lastSuccessfulPollAt();
  assertNotNull(polled);assertNull(quiet.oldestUndelivered());
  assertTrue(Relay.healthy(List.of(quiet),polled,allowed));
  exec("REVOKE SELECT ON medicuria_privacy.audit_events FROM medicuria_audit_relay_reader");
  relay().runOnce();
  var failed=relay().status();
  assertEquals(polled,failed.getFirst().lastSuccessfulPollAt());
  assertNotNull(failed.getFirst().lastFailedPollAt());assertFalse(Relay.healthy(failed,Instant.now(),allowed));
  assertFalse(Relay.healthy(List.of(quiet),polled.plus(allowed).plusSeconds(1),Duration.ofDays(1),allowed));
  assertFalse(Relay.healthy(List.of(quiet),polled.minusSeconds(1),allowed));
  exec(Registry.authoritySql(source,"medicuria_audit_relay_reader"));
  relay().runOnce();assertTrue(Relay.healthy(relay().status(),Instant.now(),allowed));
 }
 @Test void operationsSettingsChangesAreReadForTheirOwnFacilityOnly()throws Exception{
  role("medicuria_operations_runtime",RUNTIME_PW);
  exec("DROP SCHEMA IF EXISTS medicuria_operations CASCADE;CREATE SCHEMA medicuria_operations");
  apply("../operations-core/db/migration/V200__facility_settings.sql");
  String v194=Files.readString(Path.of("../operations-core/db/migration/V194__m37_settings_audit_and_sweep_scopes.sql"));
  exec(v194.substring(v194.indexOf("CREATE TABLE"),v194.indexOf("CREATE INDEX"))+"ALTER TABLE medicuria_operations.notification_settings_audit ENABLE ROW LEVEL SECURITY;ALTER TABLE medicuria_operations.notification_settings_audit FORCE ROW LEVEL SECURITY;");
  String v181=Files.readString(Path.of("../operations-core/db/migration/V181__m31_native_signatures.sql"));int at=v181.indexOf("CREATE TABLE medicuria_operations.m31_signing_audit_events");
  exec(v181.substring(at,v181.indexOf("CREATE TABLE medicuria_operations.m31_signing_outbox"))+"ALTER TABLE medicuria_operations.m31_signing_audit_events ENABLE ROW LEVEL SECURITY;ALTER TABLE medicuria_operations.m31_signing_audit_events FORCE ROW LEVEL SECURITY;");
  var chosen=Registry.load(Path.of("config","sources.json")).sources().stream().filter(s->Set.of("ops.facility-settings","m37.settings","m31.signing").contains(s.key())).toList();
  assertEquals(3,chosen.size());
  for(var s:chosen)exec(Registry.authoritySql(s,"medicuria_audit_relay_reader"));
  for(UUID f:List.of(FAC,OTHER_FAC)){
   exec("INSERT INTO medicuria_operations.facility_setting_history(change_id,cell_id,facility_id,module_id,setting_key,version,value,reason,actor_id,command_id) VALUES(gen_random_uuid(),'"+CELL+"','"+f+"','M22','expiry_warning_days',1,'60','Synthetic reason','"+SOURCE_ACTOR+"',gen_random_uuid())");
   exec("INSERT INTO medicuria_operations.notification_settings_audit(audit_id,cell_id,facility_id,event,revision,settings,content_digest,actor_id) VALUES(gen_random_uuid(),'"+CELL+"','"+f+"','M37_LIMITS_CHANGED',1,'{}','"+"a".repeat(64)+"','"+SOURCE_ACTOR+"')");
   exec("INSERT INTO medicuria_operations.m31_signing_audit_events(event_id,cell_id,facility_id,subject_id,action,actor_id,command_id,detail) VALUES(gen_random_uuid(),'"+CELL+"','"+f+"','"+f+"','SIGNING_SETTINGS_APPROVED','"+SOURCE_ACTOR+"',gen_random_uuid(),'{}')");
  }
  Relay.Connections reader=()->as("medicuria_audit_relay_reader",READER_PW);
  var both=new Relay(()->as("medicuria_audit_relay_runtime",RUNTIME_PW),Map.of("ops.facility-settings",reader,"m37.settings",reader,"m31.signing",reader),chosen,List.of(scope),
   new Http.AuditClient(base,this::token),new Evidence.Signer("synthetic-relay-key",signing.getPrivate()),
   new Relay.Policy(Duration.ofMinutes(5),200,60,100,Duration.ofMillis(1),Duration.ofMillis(1)),Clock.systemUTC());
  assertEquals(3,both.runOnce().captured());attestAll();Thread.sleep(5);
  assertEquals(3,both.runOnce().delivered());assertEquals(3,evidence());
  for(String a:List.of("SETTING_CHANGE__M22_EXPIRY_WARNING_DAYS","M37_LIMITS_CHANGED","SIGNING_SETTINGS_APPROVED"))
   assertEquals(1,count("SELECT count(*) FROM medicuria_audit_relay.deliveries WHERE facility_id='"+FAC+"' AND source_actor='"+SOURCE_ACTOR+"' AND action='"+a+"'"),a);
  exec("DROP SCHEMA medicuria_operations CASCADE");
 }
 @Test void withoutAttestationNothingIsAdmittedAndTheBacklogIsVisible()throws Exception{
  sourceEvent(FAC,"DIRECTIVE_CREATE");
  var r=relay().runOnce();
  assertEquals(1,r.captured());assertEquals(1,r.awaitingAttestation());assertEquals(0,evidence());
  var st=relay().status().getFirst();
  assertEquals(1,st.awaitingAttestation());assertEquals("AUDIT_ATTESTATION_REQUIRED",st.lastError());assertNotNull(st.oldestUndelivered());
  assertFalse(Relay.healthy(List.of(st),Instant.now().plusSeconds(3600),Duration.ofMinutes(15)),"an old backlog must read unhealthy");
 }
 @Test void attestedEventsReachM34InOrderAndTheChainVerifies()throws Exception{
  for(int i=0;i<3;i++)sourceEvent(FAC,"DIRECTIVE_CREATE");
  relay().runOnce();attestAll();Thread.sleep(5);
  var r=relay().runOnce();
  assertEquals(3,r.delivered());assertEquals(3,evidence());assertEquals(3,status("DELIVERED"));
  assertEquals(List.of(1L,2L,3L),sequences());
  assertTrue(count("SELECT count(*) FROM medicuria_audit.evidence_events e JOIN medicuria_audit_relay.deliveries d ON d.proof_id=e.proof_id AND d.envelope_sha256 IS NOT NULL AND e.payload_sha256=d.payload_sha256")==3);
  assertTrue(Relay.healthy(relay().status(),Instant.now(),Duration.ofMinutes(15)));
 }
 List<Long> sequences()throws Exception{
  List<Long> o=new ArrayList<>();
  try(Connection c=admin();Statement s=c.createStatement();ResultSet r=s.executeQuery("SELECT sequence FROM medicuria_audit.evidence_events ORDER BY sequence")){while(r.next())o.add(r.getLong(1));}
  return o;
 }
 @Test void outageLosesNothingAndRetriesDeliver()throws Exception{
  sourceEvent(FAC,"DIRECTIVE_CREATE");
  var down=relay("http://127.0.0.1:1",Duration.ofMillis(1));
  var r=down.runOnce();
  assertEquals(1,r.retrying());assertEquals(0,evidence());assertEquals(1,status("PENDING"));
  assertEquals("M34_UNREACHABLE",down.status().getFirst().lastError());
  attestAll();Thread.sleep(5);
  assertEquals(1,relay().runOnce().delivered());assertEquals(1,evidence());
 }
 @Test void rejectedCredentialIsRetriedAndVisibleNeverDropped()throws Exception{
  sourceEvent(FAC,"DIRECTIVE_CREATE");relay().runOnce();attestAll();Thread.sleep(5);
  tokenRejected.set(true);
  var r=relay().runOnce();
  assertEquals(1,r.retrying());assertEquals(0,evidence());
  assertEquals("M34_CREDENTIAL_REJECTED",relay().status().getFirst().lastError());
  tokenRejected.set(false);Thread.sleep(5);
  assertEquals(1,relay().runOnce().delivered());
 }
 @Test void replayAfterALostAcknowledgementIsIdempotent()throws Exception{
  UUID event=sourceEvent(FAC,"DIRECTIVE_CREATE");relay().runOnce();attestAll();Thread.sleep(5);relay().runOnce();
  assertEquals(1,evidence());
  // Same event, same idempotency key, as a relay would resend after a crash between M34's commit and the local ack.
  var d=new Evidence.Envelope(Evidence.streamId(source,scope),source.sourceId(),event,SOURCE_ACTOR,null,1,"DIRECTIVE_CREATE","SUCCESS",
   stored("payload_sha256"),Evidence.proofId(source,event),Instant.parse(stored("to_char(occurred_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"')")));
  assertEquals(Http.Result.DELIVERED,new Http.AuditClient(base,this::token).send(scope,d,"k","s").result());
  assertEquals(1,evidence(),"a replay must not append a second event");
  assertEquals(0,relay().runOnce().captured(),"re-reading the overlap window must not requeue");
 }
 String stored(String expr)throws Exception{try(Connection c=admin();Statement s=c.createStatement();ResultSet r=s.executeQuery("SELECT "+expr+" FROM medicuria_audit_relay.deliveries LIMIT 1")){r.next();return r.getString(1).strip();}}
 @Test void concurrentWorkersDeliverEachEventOnceInOrder()throws Exception{
  for(int i=0;i<20;i++)sourceEvent(FAC,"DIRECTIVE_CREATE");
  relay().runOnce();attestAll();Thread.sleep(5);
  try(ExecutorService pool=Executors.newFixedThreadPool(4)){
   List<Future<Relay.Summary>> f=new ArrayList<>();for(int i=0;i<4;i++)f.add(pool.submit(()->relay().runOnce()));
   for(var x:f)x.get(60,TimeUnit.SECONDS);
  }
  for(int i=0;i<5&&status("DELIVERED")<20;i++){Thread.sleep(5);relay().runOnce();}
  assertEquals(20,evidence());
  List<Long> expected=new ArrayList<>();for(long i=1;i<=20;i++)expected.add(i);
  assertEquals(expected,sequences());
 }
 @Test void concurrentCaptureAssignsEachEventOneSequence()throws Exception{
  for(int i=0;i<30;i++)sourceEvent(FAC,"DIRECTIVE_CREATE");
  try(ExecutorService pool=Executors.newFixedThreadPool(4)){
   List<Future<Relay.Summary>> f=new ArrayList<>();for(int i=0;i<4;i++)f.add(pool.submit(()->relay().runOnce()));
   for(var x:f)x.get(60,TimeUnit.SECONDS);
  }
  assertEquals(30,count("SELECT count(*) FROM medicuria_audit_relay.deliveries"));
  assertEquals(30,count("SELECT count(DISTINCT sequence) FROM medicuria_audit_relay.deliveries"));
  assertEquals(30,count("SELECT max(sequence) FROM medicuria_audit_relay.deliveries"));
 }
 @Test void otherFacilityRowsAreInvisibleThroughForcedRls()throws Exception{
  sourceEvent(OTHER_FAC,"DIRECTIVE_CREATE");sourceEvent(FAC,"DIRECTIVE_CREATE");
  assertEquals(1,relay().runOnce().captured());
  try(Connection c=as("medicuria_audit_relay_reader",READER_PW);Statement s=c.createStatement()){
   c.setAutoCommit(false);
   s.execute("SELECT set_config('medicuria.cell','"+CELL+"',true),set_config('medicuria.facility','"+FAC+"',true)");
   try(ResultSet r=s.executeQuery("SELECT count(*) FROM medicuria_privacy.audit_events")){r.next();assertEquals(1,r.getLong(1));}
   c.rollback();
   try(ResultSet r=s.executeQuery("SELECT count(*) FROM medicuria_privacy.audit_events")){r.next();assertEquals(0,r.getLong(1),"no scope, no rows");}
  }
  assertEquals(1,count("SELECT count(*) FROM medicuria_audit_relay.deliveries"));
 }
 @Test void wrongRoleCannotReadWriteOrForgeAnything()throws Exception{
  sourceEvent(FAC,"DIRECTIVE_CREATE");relay().runOnce();
  try(Connection c=as("medicuria_audit_relay_reader",READER_PW);Statement s=c.createStatement()){
   assertThrows(SQLException.class,()->s.execute("SELECT 1 FROM medicuria_audit_relay.deliveries"),"reader has no relay state access");
   assertThrows(SQLException.class,()->s.execute("UPDATE medicuria_privacy.audit_events SET action='X'"),"reader is read-only");
  }
  try(Connection c=as("medicuria_audit_relay_runtime",RUNTIME_PW);Statement s=c.createStatement()){
   assertThrows(SQLException.class,()->s.execute("INSERT INTO medicuria_audit.ingest_attestations(proof_id) VALUES(gen_random_uuid())"),"the relay can never mint its own proof");
   c.setAutoCommit(false);
   s.execute("SELECT set_config('medicuria.cell','"+CELL+"',true),set_config('medicuria.facility','"+FAC+"',true)");
   assertThrows(SQLException.class,()->s.execute("UPDATE medicuria_audit_relay.deliveries SET payload_sha256=repeat('c',64)"),"captured evidence is immutable");
   c.rollback();
   s.execute("SELECT set_config('medicuria.cell','"+CELL+"',true),set_config('medicuria.facility','"+FAC+"',true)");
   assertThrows(SQLException.class,()->s.execute("DELETE FROM medicuria_audit_relay.deliveries"),"evidence cannot be deleted");
   c.rollback();
  }
 }
 @Test void aRelayTokenForAnotherFacilityCannotAdmitTheEvent()throws Exception{
  sourceEvent(FAC,"DIRECTIVE_CREATE");relay().runOnce();attestAll();Thread.sleep(5);
  Http.Tokens foreign=s->token(new Evidence.Scope(CELL,OTHER_FAC));
  var r=new Relay(()->as("medicuria_audit_relay_runtime",RUNTIME_PW),Map.of(source.key(),()->as("medicuria_audit_relay_reader",READER_PW)),List.of(source),List.of(scope),
   new Http.AuditClient(base,foreign),new Evidence.Signer("synthetic-relay-key",signing.getPrivate()),new Relay.Policy(Duration.ofMinutes(5),200,60,100,Duration.ofMillis(1),Duration.ofMillis(1)),Clock.systemUTC()).runOnce();
  assertEquals(0,evidence());assertEquals(1,r.awaitingAttestation(),"the attestation is bound to the real facility");
 }
 @Test void aBlockedHeadStopsItsStreamAndNothingOvertakesIt()throws Exception{
  sourceEvent(FAC,"DIRECTIVE_CREATE");sourceEvent(FAC,"DIRECTIVE_CREATE");relay().runOnce();attestAll();Thread.sleep(5);
  // Another attested event takes sequence 1 through the real API, so the relay's queued head is no longer the next one M34 accepts.
  var rival=new Evidence.Envelope(Evidence.streamId(source,scope),source.sourceId(),UUID.randomUUID(),SOURCE_ACTOR,null,1,"DIRECTIVE_CREATE","SUCCESS","d".repeat(64),UUID.randomUUID(),Instant.now());
  try(Connection c=admin();PreparedStatement p=c.prepareStatement("INSERT INTO medicuria_audit.ingest_attestations(proof_id,cell_id,facility_id,source_id,source_event_id,stream_id,sequence,payload_sha256,issuer,approved_by,valid_from,valid_until,source_actor,event_action,event_outcome,occurred_at,envelope_sha256) VALUES(?,?,?,?,?,?,1,?,'synthetic-audit-issuer',?,clock_timestamp()-interval '5 minutes',clock_timestamp()+interval '2 hours',?,'DIRECTIVE_CREATE','SUCCESS',?,?)")){
   int i=1;p.setObject(i++,rival.proofId());p.setObject(i++,CELL);p.setObject(i++,FAC);p.setObject(i++,rival.sourceId());p.setObject(i++,rival.sourceEventId());p.setObject(i++,rival.streamId());p.setString(i++,rival.payloadSha256());p.setObject(i++,ISSUER_ACTOR);p.setObject(i++,SOURCE_ACTOR);p.setTimestamp(i++,java.sql.Timestamp.from(rival.occurredAt()));p.setString(i,rival.sha256());p.executeUpdate();
  }
  assertEquals(Http.Result.DELIVERED,new Http.AuditClient(base,this::token).send(scope,rival,"k","s").result());
  var r=relay().runOnce();
  assertEquals(1,r.blocked());assertEquals(1,evidence(),"only the rival");assertEquals(1,status("BLOCKED"));assertEquals(1,status("PENDING")+status("AWAITING_ATTESTATION"));
  assertFalse(Relay.healthy(relay().status(),Instant.now(),Duration.ofMinutes(15)));
 }
 @Test void anUnusableSourceRowKeepsEarlierRowsAndReadsUnhealthyWithoutPassingOverIt()throws Exception{
  UUID good=sourceEvent(FAC,"DIRECTIVE_CREATE");Thread.sleep(3);
  UUID poison=sourceEvent(FAC,"1BAD");Thread.sleep(3);
  UUID after=sourceEvent(FAC,"DIRECTIVE_CREATE");
  relay().runOnce();
  assertEquals(1,count("SELECT count(*) FROM medicuria_audit_relay.deliveries WHERE source_event_id='"+good+"'"),"rows before the bad one are not rolled back");
  assertEquals(0,count("SELECT count(*) FROM medicuria_audit_relay.deliveries WHERE source_event_id IN ('"+poison+"','"+after+"')"),"nothing passes over the bad row");
  var st=relay().status().getFirst();
  assertEquals("source_action_unmappable",st.lastError());assertEquals(1,st.blocked());
  assertFalse(Relay.healthy(List.of(st),Instant.now(),Duration.ofDays(1)),"a stalled capture must read unhealthy");
  relay().runOnce();
  assertEquals(1,count("SELECT count(*) FROM medicuria_audit_relay.deliveries"),"the next pass neither duplicates nor skips");
 }
 @Test void signatureVerifiesOverTheExactEvidence()throws Exception{
  sourceEvent(FAC,"DIRECTIVE_CREATE");relay().runOnce();
  Signature v=Signature.getInstance("Ed25519");v.initVerify(signing.getPublic());
  v.update(("M34-RELAY|"+stored("proof_id")+"|"+stored("envelope_sha256")).getBytes(java.nio.charset.StandardCharsets.UTF_8));
  assertTrue(v.verify(Base64.getDecoder().decode(stored("signature_b64"))));
 }
}
