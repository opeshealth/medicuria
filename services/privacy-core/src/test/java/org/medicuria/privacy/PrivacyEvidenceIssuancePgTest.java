package org.medicuria.privacy;

import java.nio.file.*;
import java.security.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.privacy.AuthorityEvidenceIssuer.*;
import static org.medicuria.privacy.Rules.*;
import org.medicuria.privacy.AuthorityEvidenceIssuer.Decision;

/** M32 two-person evidence issuer on real PostgreSQL 18.6 with the restricted runtime and issuer logins. Synthetic data only. */
class PrivacyEvidenceIssuancePgTest {
 private static final UUID CELL=UUID.fromString("32e00000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("32e00000-0000-4000-8000-000000000002");
 private static final UUID OTHER_FAC=UUID.fromString("32e00000-0000-4000-8000-000000000012");
 private static final UUID PATIENT=UUID.fromString("32e00000-0000-4000-8000-000000000004");
 private static final UUID REQUESTER=UUID.fromString("32e00000-0000-4000-8000-000000000005");
 private static final UUID ISSUER=UUID.fromString("32e00000-0000-4000-8000-000000000006");
 private static final UUID CONFIG_A=UUID.fromString("32e00000-0000-4000-8000-000000000007");
 private static final UUID CONFIG_B=UUID.fromString("32e00000-0000-4000-8000-000000000008");
 private static final UUID CREATOR=UUID.fromString("32e00000-0000-4000-8000-000000000009");
 private static final Set<String> ALL=Set.of("m32:evidence_request","m32:evidence_issue","m32:evidence_configure");
 private JdbcTemplate admin;private DriverManagerDataSource issuerDb,runtimeDb;private KeyPair keys;private AuthorityEvidenceIssuer service;

 private DriverManagerDataSource ds(String user,String password){
  return new DriverManagerDataSource(System.getenv("MEDICURIA_PRIVACY_TEST_JDBC_URL"),user,password);
 }
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_PRIVACY_PG_TEST")));
  var adminDb=ds(System.getenv("MEDICURIA_PRIVACY_TEST_ADMIN_USER"),System.getenv("MEDICURIA_PRIVACY_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(adminDb);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_privacy_runtime') "+
   "THEN CREATE ROLE medicuria_privacy_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm32-ci-only';END IF;END $$");
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_privacy_evidence_issuer') "+
   "THEN CREATE ROLE medicuria_privacy_evidence_issuer LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm32-issuer-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_privacy CASCADE");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_privacy_fence CASCADE");
  try(Connection c=adminDb.getConnection();Statement s=c.createStatement()){
   List<Path> files=new ArrayList<>();
   try(var v=Files.list(Path.of("db","migration"))){files.addAll(v.filter(p->p.toString().endsWith(".sql")).sorted().toList());}
   try(var r=Files.list(Path.of("db","runtime-authority"))){files.addAll(r.filter(p->p.toString().endsWith(".sql")).sorted().toList());}
   for(Path file:files)s.execute(Files.readString(file));
  }
  issuerDb=ds("medicuria_privacy_evidence_issuer","m32-issuer-ci-only");
  runtimeDb=ds("medicuria_privacy_runtime","m32-ci-only");
  keys=KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
  service=new AuthorityEvidenceIssuer(PrivacyEvidenceApi.SPEC,database(issuerDb,PrivacyEvidenceApi.ROLE),
   new EvidenceSigner("m32-ci-key",keys.getPrivate()),JsonMapper.builder().build());
 }
 private static Who who(UUID id,UUID facility){return new Who(id,CELL,facility,ALL);}
 private static Who who(UUID id){return who(id,FAC);}
 private static String denied(org.junit.jupiter.api.function.Executable call){return assertThrows(Problem.class,call).code();}
 private static Decision issue(){return new Decision("ISSUE",null,UUID.randomUUID());}
 private void configure(List<String> issuers,long days){
  service.propose(who(CONFIG_A),"issuers",new Proposal(issuers,"Accepted privacy attestation issuers",UUID.randomUUID()));
  service.decideSetting(who(CONFIG_B),"issuers",version("issuers"),new Decision("APPROVE",null,UUID.randomUUID()));
  service.propose(who(CONFIG_A),"max_validity_days",new Proposal(days,"Longest attestation validity",UUID.randomUUID()));
  service.decideSetting(who(CONFIG_B),"max_validity_days",version("max_validity_days"),new Decision("APPROVE",null,UUID.randomUUID()));
 }
 private long version(String key){
  return admin.queryForObject("SELECT max(version) FROM medicuria_privacy.evidence_settings WHERE setting_key=?",Long.class,key);
 }
 private static Map<String,Object> consent(String issuer,Duration validity){
  Map<String,Object> m=new HashMap<>();
  Instant from=Instant.now().minusSeconds(60);
  m.put("subject_ref",PATIENT.toString());m.put("purpose","CARE");m.put("recipient","HOSPITAL");m.put("operation","READ");
  m.put("source_ref","SYNTHETIC-CONSENT-FORM-1");
  m.put("issuer",issuer);m.put("valid_from",from.toString());m.put("valid_until",from.plus(validity).toString());
  m.put("digest_sha256","d".repeat(64));
  return m;
 }
 private long count(String sql,Object...args){return admin.queryForObject(sql,Long.class,args);}

 @Test void nothingIsIssuedUntilBothSettingsHaveTwoPeople(){
  assertEquals("evidence_settings_not_approved",denied(()->service.request(who(REQUESTER),consent("SYNTHETIC_REGISTRY",Duration.ofDays(1)),UUID.randomUUID())));
  service.propose(who(CONFIG_A),"issuers",new Proposal(List.of("SYNTHETIC_REGISTRY"),"Accepted privacy attestation issuers",UUID.randomUUID()));
  assertEquals("independent_checker_required",denied(()->service.decideSetting(who(CONFIG_A),"issuers",1,new Decision("APPROVE",null,UUID.randomUUID()))));
  assertEquals("setting_proposal_open",denied(()->service.propose(who(CONFIG_B),"issuers",new Proposal(List.of("X"),"Another proposal",UUID.randomUUID()))));
  assertEquals("invalid_setting_value",denied(()->service.propose(who(CONFIG_A),"max_validity_days",new Proposal(0,"Too short a value",UUID.randomUUID()))));
  service.decideSetting(who(CONFIG_B),"issuers",1,new Decision("APPROVE",null,UUID.randomUUID()));
  assertEquals("evidence_settings_not_approved",denied(()->service.request(who(REQUESTER),consent("SYNTHETIC_REGISTRY",Duration.ofDays(1)),UUID.randomUUID())));
  service.propose(who(CONFIG_A),"max_validity_days",new Proposal(30,"Longest attestation validity",UUID.randomUUID()));
  service.decideSetting(who(CONFIG_B),"max_validity_days",1,new Decision("APPROVE",null,UUID.randomUUID()));
  assertEquals("PENDING",service.request(who(REQUESTER),consent("SYNTHETIC_REGISTRY",Duration.ofDays(1)),UUID.randomUUID()).get("state"));
  assertEquals("evidence_issuer_not_accepted",denied(()->service.request(who(REQUESTER),consent("UNLISTED",Duration.ofDays(1)),UUID.randomUUID())));
  assertEquals("evidence_validity_too_long",denied(()->service.request(who(REQUESTER),consent("SYNTHETIC_REGISTRY",Duration.ofDays(31)),UUID.randomUUID())));
  assertEquals(4,count("SELECT count(*) FROM medicuria_privacy.audit_events a JOIN medicuria_privacy.outbox o ON o.event_id=a.event_id WHERE a.action LIKE 'EVIDENCE_SETTING_%'"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_privacy.evidence_settings SET value='[\"Y\"]'::jsonb"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_privacy.evidence_settings"));
 }

 @Test void issuedAttestationIsSignedAuditedAndVerifiesADirective()throws Exception{
  configure(List.of("SYNTHETIC_REGISTRY"),30);
  UUID command=UUID.randomUUID();
  var claim=consent("SYNTHETIC_REGISTRY",Duration.ofDays(2));
  var pending=service.request(who(REQUESTER),claim,command);
  UUID id=(UUID)pending.get("request_id");
  assertEquals(id,service.request(who(REQUESTER),claim,command).get("request_id"),"same command replays");
  var changed=new HashMap<>(claim);changed.put("digest_sha256","e".repeat(64));
  assertEquals("idempotency_collision",denied(()->service.request(who(REQUESTER),changed,command)));
  assertEquals("independent_checker_required",denied(()->service.decide(who(REQUESTER),id,issue())));
  var decision=issue();
  var issued=service.decide(who(ISSUER),id,decision);
  assertEquals("ISSUED",issued.get("state"));
  assertEquals("ISSUED",service.decide(who(ISSUER),id,decision).get("state"),"same decision replays");
  assertEquals("evidence_request_already_decided",denied(()->service.decide(who(ISSUER),id,issue())));
  UUID proof=(UUID)issued.get("proof_id");
  assertEquals(ISSUER,admin.queryForObject("SELECT approved_by FROM medicuria_privacy.authority_evidence WHERE proof_id=?",UUID.class,proof));
  assertTrue(EvidenceSigner.verify(keys.getPublic(),EvidenceSigner.text("M32",id,proof,CELL,FAC,ISSUER,(String)issued.get("claim_sha256")),
   (String)issued.get("signature")));
  assertFalse(EvidenceSigner.verify(keys.getPublic(),EvidenceSigner.text("M32",id,proof,CELL,FAC,REQUESTER,(String)issued.get("claim_sha256")),
   (String)issued.get("signature")));
  assertEquals(2,count("SELECT count(*) FROM medicuria_privacy.audit_events a JOIN medicuria_privacy.outbox o ON o.event_id=a.event_id WHERE a.aggregate_id=?",id));
  var store=new PrivacyStore(new JdbcTemplate(runtimeDb),JsonMapper.builder().build(),new DataSourceTransactionManager(runtimeDb),
   Clock.systemUTC(),"medicuria_privacy_runtime");
  var draft=store.create(new Actor(CREATOR,CELL,FAC,Set.of("m32:directive_create")),UUID.randomUUID(),
   new Directive(PATIENT,"CARE","HOSPITAL","READ",Instant.now().minusSeconds(30),Instant.now().plusSeconds(3600)));
  @SuppressWarnings("unchecked")UUID directive=UUID.fromString((String)((Map<String,Object>)draft.body()).get("id"));
  assertEquals("authority_evidence_required",denied(()->store.verify(new Actor(ISSUER,CELL,FAC,Set.of("m32:directive_verify")),UUID.randomUUID(),
   directive,new Verification(1,proof))),"the issuer cannot verify with its own attestation");
  var verified=store.verify(new Actor(REQUESTER,CELL,FAC,Set.of("m32:directive_verify")),UUID.randomUUID(),directive,new Verification(1,proof));
  assertEquals(200,verified.status());
 }

 /** The issuer login reads the hospital's choice (R004): the person who asked may issue only after two people switched the rule off. */
 @Test void thePersonWhoAskedIssuesOnlyWhereTheHospitalChoseIt(){
  configure(List.of("SYNTHETIC_REGISTRY"),30);
  UUID id=(UUID)service.request(who(REQUESTER),consent("SYNTHETIC_REGISTRY",Duration.ofDays(2)),UUID.randomUUID()).get("request_id");
  assertEquals("independent_checker_required",denied(()->service.decide(who(REQUESTER),id,issue())));
  UUID change=UUID.randomUUID();
  admin.update("INSERT INTO medicuria_privacy.person_rule_changes(change_id,cell_id,facility_id,setting_key,value,base_version,reason,asked_by) VALUES(?,?,?,'evidence_issue_needs_second_person',0,0,'One officer here',?)",change,CELL,FAC,CONFIG_A);
  admin.update("UPDATE medicuria_privacy.person_rule_changes SET state='IN_FORCE',version=1,decided_by=?,decided_at=now() WHERE change_id=?",CONFIG_B,change);
  assertEquals("ISSUED",service.decide(who(REQUESTER),id,issue()).get("state"));
  assertEquals(1,count("SELECT count(*) FROM medicuria_privacy.audit_events WHERE aggregate_id=? AND action='EVIDENCE_DECIDED_WITHOUT_SECOND_PERSON'",id));
 }
 @Test void revocationIsRecordedOnceAndClosesTheProof(){
  configure(List.of("SYNTHETIC_REGISTRY"),30);
  UUID id=(UUID)service.request(who(REQUESTER),consent("SYNTHETIC_REGISTRY",Duration.ofDays(2)),UUID.randomUUID()).get("request_id");
  UUID proof=(UUID)service.decide(who(ISSUER),id,issue()).get("proof_id");
  assertEquals("evidence_reason_required",denied(()->service.revoke(who(ISSUER),id,new Decision(null,null,UUID.randomUUID()))));
  var revoke=new Decision(null,"Attestation withdrawn by the registry",UUID.randomUUID());
  assertEquals("REVOKED",service.revoke(who(ISSUER),id,revoke).get("state"));
  assertEquals("REVOKED",service.revoke(who(ISSUER),id,revoke).get("state"),"same revocation replays");
  assertEquals("evidence_not_issued",denied(()->service.revoke(who(ISSUER),id,new Decision(null,"Again",UUID.randomUUID()))));
  assertEquals(1,count("SELECT count(*) FROM medicuria_privacy.authority_evidence WHERE proof_id=? AND revoked_at IS NOT NULL",proof));
  UUID rejected=(UUID)service.request(who(REQUESTER),consent("SYNTHETIC_REGISTRY",Duration.ofDays(2)),UUID.randomUUID()).get("request_id");
  assertEquals("evidence_reason_required",denied(()->service.decide(who(ISSUER),rejected,new Decision("REJECT"," ",UUID.randomUUID()))));
  assertEquals("REJECTED",service.decide(who(ISSUER),rejected,new Decision("REJECT","Signature unreadable",UUID.randomUUID())).get("state"));
  assertEquals("evidence_not_issued",denied(()->service.revoke(who(ISSUER),rejected,new Decision(null,"Not issued",UUID.randomUUID()))));
 }

 @Test void databaseRefusesEverythingOutsideTheService(){
  configure(List.of("SYNTHETIC_REGISTRY"),30);
  UUID id=(UUID)service.request(who(REQUESTER),consent("SYNTHETIC_REGISTRY",Duration.ofDays(2)),UUID.randomUUID()).get("request_id");
  var issuer=new JdbcTemplate(issuerDb);
  String insert="INSERT INTO medicuria_privacy.authority_evidence(proof_id,cell_id,facility_id,subject_ref,purpose,recipient,operation,source_ref,"+
   "issuer,approved_by,valid_from,valid_until,digest_sha256) VALUES(gen_random_uuid(),'"+CELL+"','"+FAC+"','"+PATIENT+"','CARE','HOSPITAL','READ',"+
   "'SYNTHETIC-CONSENT-FORM-1','SYNTHETIC_REGISTRY',?,clock_timestamp(),clock_timestamp()+interval '1 hour','"+"d".repeat(64)+"')";
  String scope="SELECT set_config('medicuria.cell','"+CELL+"',false),set_config('medicuria.facility','"+FAC+"',false)";
  assertThrows(DataAccessException.class,()->issuer.execute((java.sql.Connection c)->{
   try(var s=c.createStatement()){s.execute(scope);}
   try(var p=c.prepareStatement(insert)){p.setObject(1,ISSUER);return p.executeUpdate();}
  }),"no request named");
  assertThrows(DataAccessException.class,()->issuer.execute((java.sql.Connection c)->{
   try(var s=c.createStatement()){s.execute(scope);s.execute("SELECT set_config('medicuria.evidence_request','"+id+"',false)");}
   try(var p=c.prepareStatement(insert)){p.setObject(1,ISSUER);return p.executeUpdate();}
  }),"the row does not match the claim");
  assertThrows(DataAccessException.class,()->issuer.execute((java.sql.Connection c)->{
   try(var s=c.createStatement()){s.execute(scope);s.execute("UPDATE medicuria_privacy.evidence_requests SET claim='{}'::jsonb");}
   return null;
  }),"claim columns are not granted");
  assertThrows(DataAccessException.class,()->issuer.execute((java.sql.Connection c)->{
   try(var s=c.createStatement()){s.execute(scope);s.execute("DELETE FROM medicuria_privacy.evidence_requests");}
   return null;
  }));
  for(String table:List.of("authority_evidence","evidence_requests","evidence_settings"))
   for(String privilege:List.of("INSERT","UPDATE","DELETE"))
    assertFalse(admin.queryForObject("SELECT has_table_privilege('medicuria_privacy_runtime','medicuria_privacy.'||?,?)",Boolean.class,table,privilege),
     table+" "+privilege);
  assertFalse(admin.queryForObject("SELECT has_table_privilege('medicuria_privacy_runtime','medicuria_privacy.evidence_requests','SELECT')",Boolean.class));
  assertEquals(2,count("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_privacy' "+
   "AND c.relname IN('evidence_requests','evidence_settings') AND c.relrowsecurity AND c.relforcerowsecurity"));
  assertEquals(List.of(),service.list(who(REQUESTER,OTHER_FAC),null),"another facility sees nothing");
  assertEquals("not_found",denied(()->service.decide(who(ISSUER,OTHER_FAC),id,issue())));
  assertEquals("evidence_settings_not_approved",denied(()->service.request(who(REQUESTER,OTHER_FAC),consent("SYNTHETIC_REGISTRY",Duration.ofDays(1)),UUID.randomUUID())));
  assertEquals("permission_denied",denied(()->service.request(new Who(REQUESTER,CELL,FAC,Set.of("m32:evidence_issue")),consent("SYNTHETIC_REGISTRY",Duration.ofDays(1)),UUID.randomUUID())));
 }

 @Test void failsClosedWithoutLoginOrKey(){
  var noLogin=new AuthorityEvidenceIssuer(PrivacyEvidenceApi.SPEC,database(null,PrivacyEvidenceApi.ROLE),null,JsonMapper.builder().build());
  assertEquals("evidence_issuer_not_configured",denied(()->noLogin.request(who(REQUESTER),consent("SYNTHETIC_REGISTRY",Duration.ofDays(1)),UUID.randomUUID())));
  configure(List.of("SYNTHETIC_REGISTRY"),30);
  var noKey=new AuthorityEvidenceIssuer(PrivacyEvidenceApi.SPEC,database(issuerDb,PrivacyEvidenceApi.ROLE),null,JsonMapper.builder().build());
  UUID id=(UUID)noKey.request(who(REQUESTER),consent("SYNTHETIC_REGISTRY",Duration.ofDays(1)),UUID.randomUUID()).get("request_id");
  assertEquals("evidence_signing_not_configured",denied(()->noKey.decide(who(ISSUER),id,issue())));
  assertEquals(0,count("SELECT count(*) FROM medicuria_privacy.authority_evidence"));
  var runtimeAsIssuer=new AuthorityEvidenceIssuer(PrivacyEvidenceApi.SPEC,database(runtimeDb,PrivacyEvidenceApi.ROLE),null,JsonMapper.builder().build());
  assertEquals("db_role_denied",denied(()->runtimeAsIssuer.list(who(REQUESTER),null)));
  assertNull(EvidenceSigner.fromEnvironment(k->null,"MEDICURIA_M32_EVIDENCE_SIGNING_"));
  assertThrows(IllegalStateException.class,()->EvidenceSigner.fromEnvironment(k->k.endsWith("KEY_ID")?"x":null,"MEDICURIA_M32_EVIDENCE_SIGNING_"));
 }
}
