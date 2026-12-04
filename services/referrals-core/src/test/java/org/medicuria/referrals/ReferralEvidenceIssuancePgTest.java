package org.medicuria.referrals;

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
import static org.medicuria.referrals.AuthorityEvidenceIssuer.*;
import static org.medicuria.referrals.ReferralApplication.*;
import static org.medicuria.referrals.ReferralStore.*;

/** M16 two-person evidence issuer on real PostgreSQL 18.6 with the restricted runtime and issuer logins. Synthetic data only. */
class ReferralEvidenceIssuancePgTest {
 private static final UUID CELL=UUID.fromString("16e00000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("16e00000-0000-4000-8000-000000000002");
 private static final UUID OTHER_FAC=UUID.fromString("16e00000-0000-4000-8000-000000000012");
 private static final UUID DEST=UUID.fromString("16e00000-0000-4000-8000-000000000003");
 private static final UUID PATIENT=UUID.fromString("16e00000-0000-4000-8000-000000000004");
 private static final UUID REQUESTER=UUID.fromString("16e00000-0000-4000-8000-000000000005");
 private static final UUID ISSUER=UUID.fromString("16e00000-0000-4000-8000-000000000006");
 private static final UUID CONFIG_A=UUID.fromString("16e00000-0000-4000-8000-000000000007");
 private static final UUID CONFIG_B=UUID.fromString("16e00000-0000-4000-8000-000000000008");
 private static final UUID CREATOR=UUID.fromString("16e00000-0000-4000-8000-000000000009");
 private static final Set<String> ALL=Set.of("m16:evidence_request","m16:evidence_issue","m16:evidence_configure");
 private JdbcTemplate admin;private DriverManagerDataSource issuerDb,runtimeDb;private KeyPair keys;private AuthorityEvidenceIssuer service;

 private DriverManagerDataSource ds(String user,String password){
  return new DriverManagerDataSource(System.getenv("MEDICURIA_M16_TEST_JDBC_URL"),user,password);
 }
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M16_PG_TEST")));
  var adminDb=ds(System.getenv("MEDICURIA_M16_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M16_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(adminDb);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_referral_runtime') "+
   "THEN CREATE ROLE medicuria_referral_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm16-ci-only';END IF;END $$");
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_referral_evidence_issuer') "+
   "THEN CREATE ROLE medicuria_referral_evidence_issuer LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm16-issuer-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_referral CASCADE");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_referral_fence CASCADE");
  try(Connection c=adminDb.getConnection();Statement s=c.createStatement()){
   List<Path> files=new ArrayList<>();
   try(var v=Files.list(Path.of("db","migration"))){files.addAll(v.filter(p->p.toString().endsWith(".sql")).sorted().toList());}
   try(var r=Files.list(Path.of("db","runtime-authority"))){files.addAll(r.filter(p->p.toString().endsWith(".sql")).sorted().toList());}
   for(Path file:files)s.execute(Files.readString(file));
  }
  issuerDb=ds("medicuria_referral_evidence_issuer","m16-issuer-ci-only");
  runtimeDb=ds("medicuria_referral_runtime","m16-ci-only");
  keys=KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
  service=new AuthorityEvidenceIssuer(ReferralEvidenceApi.SPEC,database(issuerDb,ReferralEvidenceApi.ROLE),
   new EvidenceSigner("m16-ci-key",keys.getPrivate()),JsonMapper.builder().build());
 }
 private static Who who(UUID id,UUID facility){return new Who(id,CELL,facility,ALL);}
 private static Who who(UUID id){return who(id,FAC);}
 private static String denied(org.junit.jupiter.api.function.Executable call){return assertThrows(Problem.class,call).code;}
 private static Decision issue(){return new Decision("ISSUE",null,UUID.randomUUID());}
 private void configure(List<String> issuers,long days){
  service.propose(who(CONFIG_A),"issuers",new Proposal(issuers,"Accepted consent issuers",UUID.randomUUID()));
  service.decideSetting(who(CONFIG_B),"issuers",version("issuers"),new Decision("APPROVE",null,UUID.randomUUID()));
  service.propose(who(CONFIG_A),"max_validity_days",new Proposal(days,"Longest consent validity",UUID.randomUUID()));
  service.decideSetting(who(CONFIG_B),"max_validity_days",version("max_validity_days"),new Decision("APPROVE",null,UUID.randomUUID()));
 }
 private long version(String key){
  return admin.queryForObject("SELECT max(version) FROM medicuria_referral.evidence_settings WHERE setting_key=?",Long.class,key);
 }
 private static Map<String,Object> consent(String issuer,Duration validity){
  Map<String,Object> m=new HashMap<>();
  Instant from=Instant.now().minusSeconds(60);
  m.put("patient_ref",PATIENT.toString());m.put("recipient_facility",DEST.toString());m.put("kind","PATIENT_CONSENT");
  m.put("issuer",issuer);m.put("valid_from",from.toString());m.put("valid_until",from.plus(validity).toString());
  m.put("digest_sha256","d".repeat(64));
  return m;
 }
 private long count(String sql,Object...args){return admin.queryForObject(sql,Long.class,args);}

 @Test void nothingIsIssuedUntilBothSettingsHaveTwoPeople(){
  assertEquals("evidence_settings_not_approved",denied(()->service.request(who(REQUESTER),consent("SYNTHETIC_REGISTRY",Duration.ofDays(1)),UUID.randomUUID())));
  service.propose(who(CONFIG_A),"issuers",new Proposal(List.of("SYNTHETIC_REGISTRY"),"Accepted consent issuers",UUID.randomUUID()));
  assertEquals("independent_checker_required",denied(()->service.decideSetting(who(CONFIG_A),"issuers",1,new Decision("APPROVE",null,UUID.randomUUID()))));
  assertEquals("setting_proposal_open",denied(()->service.propose(who(CONFIG_B),"issuers",new Proposal(List.of("X"),"Another proposal",UUID.randomUUID()))));
  assertEquals("invalid_setting_value",denied(()->service.propose(who(CONFIG_A),"max_validity_days",new Proposal(0,"Too short a value",UUID.randomUUID()))));
  service.decideSetting(who(CONFIG_B),"issuers",1,new Decision("APPROVE",null,UUID.randomUUID()));
  assertEquals("evidence_settings_not_approved",denied(()->service.request(who(REQUESTER),consent("SYNTHETIC_REGISTRY",Duration.ofDays(1)),UUID.randomUUID())));
  service.propose(who(CONFIG_A),"max_validity_days",new Proposal(30,"Longest consent validity",UUID.randomUUID()));
  service.decideSetting(who(CONFIG_B),"max_validity_days",1,new Decision("APPROVE",null,UUID.randomUUID()));
  assertEquals("PENDING",service.request(who(REQUESTER),consent("SYNTHETIC_REGISTRY",Duration.ofDays(1)),UUID.randomUUID()).get("state"));
  assertEquals("evidence_issuer_not_accepted",denied(()->service.request(who(REQUESTER),consent("UNLISTED",Duration.ofDays(1)),UUID.randomUUID())));
  assertEquals("evidence_validity_too_long",denied(()->service.request(who(REQUESTER),consent("SYNTHETIC_REGISTRY",Duration.ofDays(31)),UUID.randomUUID())));
  assertEquals(4,count("SELECT count(*) FROM medicuria_referral.audit_events a JOIN medicuria_referral.outbox o ON o.id=a.id WHERE a.action LIKE 'EVIDENCE_SETTING_%'"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_referral.evidence_settings SET value='[\"Y\"]'::jsonb"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_referral.evidence_settings"));
 }

 @Test void issuedConsentIsSignedAuditedAndOpensAReferral()throws Exception{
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
  assertEquals(ISSUER,admin.queryForObject("SELECT external_actor FROM medicuria_referral.authority_proofs WHERE proof_id=?",UUID.class,proof));
  assertTrue(EvidenceSigner.verify(keys.getPublic(),EvidenceSigner.text("M16",id,proof,CELL,FAC,ISSUER,(String)issued.get("claim_sha256")),
   (String)issued.get("signature")));
  assertFalse(EvidenceSigner.verify(keys.getPublic(),EvidenceSigner.text("M16",id,proof,CELL,FAC,REQUESTER,(String)issued.get("claim_sha256")),
   (String)issued.get("signature")));
  assertEquals(2,count("SELECT count(*) FROM medicuria_referral.audit_events a JOIN medicuria_referral.outbox o ON o.id=a.id WHERE a.aggregate_id=?",id));
  var store=new ReferralStore(new JdbcTemplate(runtimeDb),JsonMapper.builder().build(),new DataSourceTransactionManager(runtimeDb),
   Clock.systemUTC(),"medicuria_referral_runtime",e->{});
  var created=store.create(new Actor(CREATOR,CELL,FAC,Set.of("m16:create")),UUID.randomUUID(),
   new Request(PATIENT,DEST,"SPECIALIST_REVIEW","b".repeat(64),proof,"ROUTINE",ReferralTestData.deadline(),List.of()));
  assertEquals(201,created.status());
  assertEquals("evidence_unavailable",denied(()->store.create(new Actor(ISSUER,CELL,FAC,Set.of("m16:create")),UUID.randomUUID(),
   new Request(PATIENT,DEST,"SPECIALIST_REVIEW","b".repeat(64),proof,"ROUTINE",ReferralTestData.deadline(),List.of()))),"the issuer cannot use its own proof");
 }

 @Test void revocationIsRecordedOnceAndClosesTheProof(){
  configure(List.of("SYNTHETIC_REGISTRY"),30);
  UUID id=(UUID)service.request(who(REQUESTER),consent("SYNTHETIC_REGISTRY",Duration.ofDays(2)),UUID.randomUUID()).get("request_id");
  UUID proof=(UUID)service.decide(who(ISSUER),id,issue()).get("proof_id");
  assertEquals("evidence_reason_required",denied(()->service.revoke(who(ISSUER),id,new Decision(null,null,UUID.randomUUID()))));
  var revoke=new Decision(null,"Patient withdrew consent",UUID.randomUUID());
  assertEquals("REVOKED",service.revoke(who(ISSUER),id,revoke).get("state"));
  assertEquals("REVOKED",service.revoke(who(ISSUER),id,revoke).get("state"),"same revocation replays");
  assertEquals("evidence_not_issued",denied(()->service.revoke(who(ISSUER),id,new Decision(null,"Again",UUID.randomUUID()))));
  assertEquals(1,count("SELECT count(*) FROM medicuria_referral.authority_proofs WHERE proof_id=? AND revoked_at IS NOT NULL",proof));
  UUID rejected=(UUID)service.request(who(REQUESTER),consent("SYNTHETIC_REGISTRY",Duration.ofDays(2)),UUID.randomUUID()).get("request_id");
  assertEquals("evidence_reason_required",denied(()->service.decide(who(ISSUER),rejected,new Decision("REJECT"," ",UUID.randomUUID()))));
  assertEquals("REJECTED",service.decide(who(ISSUER),rejected,new Decision("REJECT","Signature unreadable",UUID.randomUUID())).get("state"));
  assertEquals("evidence_not_issued",denied(()->service.revoke(who(ISSUER),rejected,new Decision(null,"Not issued",UUID.randomUUID()))));
 }

 @Test void databaseRefusesEverythingOutsideTheService(){
  configure(List.of("SYNTHETIC_REGISTRY"),30);
  UUID id=(UUID)service.request(who(REQUESTER),consent("SYNTHETIC_REGISTRY",Duration.ofDays(2)),UUID.randomUUID()).get("request_id");
  var issuer=new JdbcTemplate(issuerDb);
  String insert="INSERT INTO medicuria_referral.authority_proofs(proof_id,cell_id,facility_id,patient_ref,recipient_facility,kind,external_actor,issuer,"+
   "valid_from,valid_until,digest_sha256) VALUES(gen_random_uuid(),'"+CELL+"','"+FAC+"','"+PATIENT+"','"+DEST+"','PATIENT_CONSENT',?,'SYNTHETIC_REGISTRY',"+
   "clock_timestamp(),clock_timestamp()+interval '1 hour','"+"d".repeat(64)+"')";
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
   try(var s=c.createStatement()){s.execute(scope);s.execute("UPDATE medicuria_referral.evidence_requests SET claim='{}'::jsonb");}
   return null;
  }),"claim columns are not granted");
  assertThrows(DataAccessException.class,()->issuer.execute((java.sql.Connection c)->{
   try(var s=c.createStatement()){s.execute(scope);s.execute("DELETE FROM medicuria_referral.evidence_requests");}
   return null;
  }));
  for(String table:List.of("authority_proofs","evidence_requests","evidence_settings"))
   for(String privilege:List.of("INSERT","UPDATE","DELETE"))
    assertFalse(admin.queryForObject("SELECT has_table_privilege('medicuria_referral_runtime','medicuria_referral.'||?,?)",Boolean.class,table,privilege),
     table+" "+privilege);
  assertFalse(admin.queryForObject("SELECT has_table_privilege('medicuria_referral_runtime','medicuria_referral.evidence_requests','SELECT')",Boolean.class));
  assertEquals(2,count("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_referral' "+
   "AND c.relname IN('evidence_requests','evidence_settings') AND c.relrowsecurity AND c.relforcerowsecurity"));
  assertEquals(List.of(),service.list(who(REQUESTER,OTHER_FAC),null),"another facility sees nothing");
  assertEquals("not_found",denied(()->service.decide(who(ISSUER,OTHER_FAC),id,issue())));
  assertEquals("evidence_settings_not_approved",denied(()->service.request(who(REQUESTER,OTHER_FAC),consent("SYNTHETIC_REGISTRY",Duration.ofDays(1)),UUID.randomUUID())));
  assertEquals("permission_denied",denied(()->service.request(new Who(REQUESTER,CELL,FAC,Set.of("m16:evidence_issue")),consent("SYNTHETIC_REGISTRY",Duration.ofDays(1)),UUID.randomUUID())));
 }

 @Test void failsClosedWithoutLoginOrKey(){
  var noLogin=new AuthorityEvidenceIssuer(ReferralEvidenceApi.SPEC,database(null,ReferralEvidenceApi.ROLE),null,JsonMapper.builder().build());
  assertEquals("evidence_issuer_not_configured",denied(()->noLogin.request(who(REQUESTER),consent("SYNTHETIC_REGISTRY",Duration.ofDays(1)),UUID.randomUUID())));
  configure(List.of("SYNTHETIC_REGISTRY"),30);
  var noKey=new AuthorityEvidenceIssuer(ReferralEvidenceApi.SPEC,database(issuerDb,ReferralEvidenceApi.ROLE),null,JsonMapper.builder().build());
  UUID id=(UUID)noKey.request(who(REQUESTER),consent("SYNTHETIC_REGISTRY",Duration.ofDays(1)),UUID.randomUUID()).get("request_id");
  assertEquals("evidence_signing_not_configured",denied(()->noKey.decide(who(ISSUER),id,issue())));
  assertEquals(0,count("SELECT count(*) FROM medicuria_referral.authority_proofs"));
  var runtimeAsIssuer=new AuthorityEvidenceIssuer(ReferralEvidenceApi.SPEC,database(runtimeDb,ReferralEvidenceApi.ROLE),null,JsonMapper.builder().build());
  assertEquals("db_role_denied",denied(()->runtimeAsIssuer.list(who(REQUESTER),null)));
  assertNull(EvidenceSigner.fromEnvironment(k->null,"MEDICURIA_M16_EVIDENCE_SIGNING_"));
  assertThrows(IllegalStateException.class,()->EvidenceSigner.fromEnvironment(k->k.endsWith("KEY_ID")?"x":null,"MEDICURIA_M16_EVIDENCE_SIGNING_"));
 }
}
