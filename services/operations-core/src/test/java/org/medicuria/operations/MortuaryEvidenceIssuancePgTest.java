package org.medicuria.operations;

import java.security.*;
import java.time.*;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import org.medicuria.operations.mortuary.MortuaryModels;
import org.medicuria.operations.mortuary.MortuaryStore;
import org.medicuria.operations.mortuary.PatientIdentityGate;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.operations.AuthorityEvidenceIssuer.*;

/** M27 two-person evidence issuer on real PostgreSQL 18.6 with the restricted runtime and the existing issuer login. Synthetic data only. */
final class MortuaryEvidenceIssuancePgTest {
 private static final UUID CELL=UUID.fromString("27e00000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("27e00000-0000-4000-8000-000000000002");
 private static final UUID OTHER_FAC=UUID.fromString("27e00000-0000-4000-8000-000000000012");
 private static final UUID REQUESTER=UUID.fromString("27e00000-0000-4000-8000-000000000003");
 private static final UUID ISSUER=UUID.fromString("27e00000-0000-4000-8000-000000000004");
 private static final UUID CONFIG_A=UUID.fromString("27e00000-0000-4000-8000-000000000005");
 private static final UUID CONFIG_B=UUID.fromString("27e00000-0000-4000-8000-000000000006");
 private static final UUID INTAKE=UUID.fromString("27e00000-0000-4000-8000-000000000007");
 private static final UUID RECEIVER=UUID.fromString("27e00000-0000-4000-8000-000000000008");
 private static final UUID OFFICER=UUID.fromString("27e00000-0000-4000-8000-000000000009");
 private static final Set<String> ALL=Set.of("m27:evidence_request","m27:evidence_issue","m27:evidence_configure");
 private KeyPair keys;private AuthorityEvidenceIssuer service;

 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private DataSource ds(String prefix){return new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_"+prefix+"JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_"+(prefix.isEmpty()?"DB_":prefix)+"USER"),System.getenv("MEDICURIA_OPS_TEST_"+(prefix.isEmpty()?"DB_":prefix)+"PASSWORD"));}
 private JdbcTemplate admin(){return new JdbcTemplate(ds("ADMIN_"));}
 private MortuaryStore store(){
  var r=ds("");
  return new MortuaryStore(new JdbcTemplate(r),new DataSourceTransactionManager(r),JsonMapper.builder().build(),"medicuria_operations_runtime",
   ref->PatientIdentityGate.Verdict.VERIFIED);
 }
 @BeforeEach void setup()throws Exception{
  ready();
  keys=KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
  service=new AuthorityEvidenceIssuer(MortuaryEvidenceApi.SPEC,MortuaryEvidenceApi.gateway(new EvidenceIssuerGateway(ds("ISSUER_"))),
   new EvidenceSigner("m27-ci-key",keys.getPrivate()),JsonMapper.builder().build());
 }
 private static Who who(UUID id,UUID facility){return new Who(id,CELL,facility,ALL);}
 private static Who who(UUID id){return who(id,FAC);}
 private static OperationWorkflow.Actor actor(UUID id,String...permissions){return new OperationWorkflow.Actor(id,CELL,FAC,Set.of(permissions));}
 private static String denied(org.junit.jupiter.api.function.Executable call){return assertThrows(WorkflowViolation.class,call).getMessage();}
 private static Decision issue(){return new Decision("ISSUE",null,UUID.randomUUID());}
 private long count(String sql,Object...args){return admin().queryForObject(sql,Long.class,args);}
 /** Settings are per facility and only ever appended, so each run uses a facility of its own where it needs a fresh one. */
 private void configure(UUID facility){
  for(var e:List.<Map.Entry<String,Object>>of(Map.entry("issuers",List.of("SYNTHETIC_CIVIL_REGISTRY")),Map.entry("max_validity_days",2))){
   service.propose(who(CONFIG_A,facility),e.getKey(),new Proposal(e.getValue(),"Mortuary evidence policy",UUID.randomUUID()));
   long v=admin().queryForObject("SELECT max(version) FROM medicuria_operations.mortuary_evidence_settings WHERE cell_id=? AND facility_id=? AND setting_key=?",
    Long.class,CELL,facility,e.getKey());
   service.decideSetting(who(CONFIG_B,facility),e.getKey(),v,new Decision("APPROVE",null,UUID.randomUUID()));
  }
 }
 private static Map<String,Object> claim(UUID decedent,UUID caseId,String action,long version,String kind,String ref){
  Map<String,Object> m=new HashMap<>();
  Instant from=Instant.now().minusSeconds(60);
  m.put("decedent_ref",decedent.toString());m.put("case_id",caseId==null?null:caseId.toString());m.put("for_action",action);
  m.put("expected_version",version);m.put("proof_kind",kind);m.put("external_ref",ref);m.put("authority_issuer","SYNTHETIC_CIVIL_REGISTRY");
  m.put("valid_from",from.toString());m.put("valid_until",from.plus(Duration.ofHours(6)).toString());m.put("digest_sha256","a".repeat(64));
  return m;
 }
 private Map<String,Object> issued(Map<String,Object> claim){
  UUID id=(UUID)service.request(who(REQUESTER),claim,UUID.randomUUID()).get("request_id");
  return service.decide(who(ISSUER),id,issue());
 }
 private void roster(){
  admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,"+
   "shift_from,shift_until,valid_until,approved_by,source_ref) VALUES(?,?,?,1,ARRAY['m27:custody_receive']::text[],true,"+
   "clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 hour',clock_timestamp()+interval '2 hours',?,'signed-workforce-m27-ev-ci') "+
   "ON CONFLICT(cell_id,facility_id,actor_id) DO UPDATE SET active=true,shift_from=clock_timestamp()-interval '1 hour',"+
   "shift_until=clock_timestamp()+interval '1 hour',valid_until=clock_timestamp()+interval '2 hours'",CELL,FAC,RECEIVER,CONFIG_A);
 }

 @Test void issuedIntakeAndIdentityEvidenceOpenTheRealCustodyWorkflow(){
  if(count("SELECT count(*) FROM medicuria_operations.mortuary_evidence_settings WHERE cell_id=? AND facility_id=?",CELL,FAC)==0)configure(FAC);
  UUID decedent=UUID.randomUUID();
  var s=store();
  String death="DEATH-"+decedent.toString().substring(0,8),intake="INTAKE-"+decedent.toString().substring(0,8);
  var first=issued(claim(decedent,null,"RECEIVE",0,"DEATH_CONFIRMED",death));
  assertEquals("ISSUED",first.get("state"));
  assertTrue(EvidenceSigner.verify(keys.getPublic(),EvidenceSigner.text("M27",(UUID)first.get("request_id"),(UUID)first.get("proof_id"),CELL,FAC,ISSUER,
   (String)first.get("claim_sha256")),(String)first.get("signature")));
  issued(claim(decedent,null,"RECEIVE",0,"IDENTITY_ATTESTED",intake));
  issued(claim(decedent,null,"RECEIVE",0,"INTAKE_AUTHORIZED","AUTH-"+decedent.toString().substring(0,8)));
  issued(claim(decedent,null,"RECEIVE",0,"BELONGINGS_SEALED","SEAL-"+decedent.toString().substring(0,8)));
  assertEquals(8,count("SELECT count(*) FROM medicuria_operations.mortuary_audit_events a JOIN medicuria_operations.mortuary_outbox o ON o.event_id=a.event_id "+
   "WHERE a.case_id IS NULL AND a.action IN('EVIDENCE_REQUESTED','EVIDENCE_ISSUED') AND a.actor_id IN(?,?) AND a.occurred_at>clock_timestamp()-interval '5 minutes' "+
   "AND o.payload->>'aggregateId' IN(SELECT request_id::text FROM medicuria_operations.mortuary_evidence_requests WHERE subject_ref=?)",REQUESTER,ISSUER,decedent));
  roster();
  var received=s.receive(actor(INTAKE,"m27:intake"),new MortuaryModels.Intake(decedent,intake,death,"UNIT-ICU","AUTH-"+decedent.toString().substring(0,8),
   "SEAL-"+decedent.toString().substring(0,8),RECEIVER,UUID.randomUUID()));
  assertEquals("RECEIVED",received.state());
  assertEquals("stale_version",denied(()->service.request(who(REQUESTER),claim(decedent,received.caseId(),"IDENTIFY",received.version()+1,"IDENTITY_VERIFIED","ID-1"),
   UUID.randomUUID())));
  issued(claim(decedent,received.caseId(),"IDENTIFY",received.version(),"IDENTITY_VERIFIED","ID-"+decedent.toString().substring(0,8)));
  var identified=s.change(actor(OFFICER,"m27:identify"),received.caseId(),new MortuaryModels.Change("IDENTIFY",received.version(),UUID.randomUUID(),
   "ID-"+decedent.toString().substring(0,8),null,null,null,null,null,null,null,null));
  assertEquals("IDENTIFIED",identified.state());
  // The identification whose validity ended is issued again for the same case, by two people; any other paper of an earlier version stays refused.
  assertEquals("stale_version",denied(()->service.request(who(REQUESTER),claim(decedent,received.caseId(),"STORE",received.version(),"BELONGINGS_SEALED","S-1"),
   UUID.randomUUID())));
  assertEquals("PENDING",service.request(who(REQUESTER),claim(decedent,received.caseId(),"IDENTIFY",received.version(),"IDENTITY_VERIFIED","ID-AGAIN"),UUID.randomUUID()).get("state"));
  assertEquals(ISSUER,admin().queryForObject("SELECT approved_by FROM medicuria_operations.mortuary_authority_evidence WHERE decedent_ref=? AND for_action='IDENTIFY'",
   UUID.class,decedent));
 }

 @Test void settingsNeedTwoPeopleAndBindIssuerAndValidity(){
  UUID facility=UUID.randomUUID();
  Who requester=who(REQUESTER,facility);
  assertEquals("evidence_settings_not_approved",denied(()->service.request(requester,claim(UUID.randomUUID(),null,"RECEIVE",0,"DEATH_CONFIRMED","D-1"),UUID.randomUUID())));
  service.propose(who(CONFIG_A,facility),"issuers",new Proposal(List.of("SYNTHETIC_CIVIL_REGISTRY"),"Mortuary evidence policy",UUID.randomUUID()));
  assertEquals("independent_checker_required",denied(()->service.decideSetting(who(CONFIG_A,facility),"issuers",1,new Decision("APPROVE",null,UUID.randomUUID()))));
  service.decideSetting(who(CONFIG_B,facility),"issuers",1,new Decision("REJECT",null,UUID.randomUUID()));
  assertEquals("setting_already_decided",denied(()->service.decideSetting(who(CONFIG_B,facility),"issuers",1,new Decision("APPROVE",null,UUID.randomUUID()))));
  configure(facility);
  var tooLong=claim(UUID.randomUUID(),null,"RECEIVE",0,"DEATH_CONFIRMED","D-2");
  tooLong.put("valid_until",Instant.now().plus(Duration.ofDays(3)).toString());
  assertEquals("evidence_validity_too_long",denied(()->service.request(requester,tooLong,UUID.randomUUID())));
  var unknown=claim(UUID.randomUUID(),null,"RECEIVE",0,"DEATH_CONFIRMED","D-3");unknown.put("authority_issuer","OTHER");
  assertEquals("evidence_issuer_not_accepted",denied(()->service.request(requester,unknown,UUID.randomUUID())));
  var shape=claim(UUID.randomUUID(),null,"IDENTIFY",0,"DEATH_CONFIRMED","D-4");
  assertEquals("invalid_evidence_request",denied(()->service.request(requester,shape,UUID.randomUUID())));
  assertEquals(List.of(),service.list(who(REQUESTER,OTHER_FAC),null).stream().filter(r->facility.equals(r.get("facility_id"))).toList());
 }

 @Test void databaseKeepsTheLedgerAppendOnlyAndTheRuntimeOut(){
  UUID facility=UUID.randomUUID();configure(facility);
  var pending=service.request(who(REQUESTER,facility),claim(UUID.randomUUID(),null,"RECEIVE",0,"DEATH_CONFIRMED","D-5"),UUID.randomUUID());
  UUID id=(UUID)pending.get("request_id");
  assertEquals("independent_checker_required",denied(()->service.decide(who(REQUESTER,facility),id,issue())));
  assertEquals("not_found",denied(()->service.decide(who(ISSUER,OTHER_FAC),id,issue())));
  var done=service.decide(who(ISSUER,facility),id,issue());
  assertEquals("REVOKED",service.revoke(who(ISSUER,facility),id,new Decision(null,"Registry withdrew the record",UUID.randomUUID())).get("state"));
  assertEquals(1,count("SELECT count(*) FROM medicuria_operations.mortuary_authority_evidence WHERE proof_id=? AND revoked_at IS NOT NULL",done.get("proof_id")));
  var issuerJdbc=new JdbcTemplate(ds("ISSUER_"));
  assertThrows(DataAccessException.class,()->issuerJdbc.execute((java.sql.Connection c)->{
   try(var st=c.createStatement()){
    st.execute("SELECT set_config('medicuria.cell','"+CELL+"',false),set_config('medicuria.facility','"+facility+"',false)");
    st.execute("INSERT INTO medicuria_operations.mortuary_authority_evidence(proof_id,cell_id,facility_id,decedent_ref,for_action,expected_version,proof_kind,"+
     "external_ref,authority_issuer,approved_by,valid_from,valid_until,digest_sha256) VALUES(gen_random_uuid(),'"+CELL+"','"+facility+"',gen_random_uuid(),"+
     "'RECEIVE',0,'DEATH_CONFIRMED','FORGED','SYNTHETIC_CIVIL_REGISTRY','"+ISSUER+"',clock_timestamp(),clock_timestamp()+interval '1 hour','"+"a".repeat(64)+"')");
   }
   return null;
  }),"the issuer login cannot write evidence without a pending request");
  assertThrows(DataAccessException.class,()->admin().update("UPDATE medicuria_operations.mortuary_evidence_requests SET claim='{}'::jsonb WHERE request_id=?",id));
  assertThrows(DataAccessException.class,()->admin().update("DELETE FROM medicuria_operations.mortuary_evidence_requests WHERE request_id=?",id));
  for(String table:List.of("mortuary_authority_evidence","mortuary_evidence_requests","mortuary_evidence_settings"))
   for(String privilege:List.of("INSERT","UPDATE","DELETE"))
    assertFalse(admin().queryForObject("SELECT has_table_privilege('medicuria_operations_runtime','medicuria_operations.'||?,?)",Boolean.class,table,privilege),
     table+" "+privilege);
  assertEquals(2,count("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_operations' "+
   "AND c.relname IN('mortuary_evidence_requests','mortuary_evidence_settings') AND c.relrowsecurity AND c.relforcerowsecurity"));
 }

 @Test void failsClosedWithoutLoginOrKey(){
  var noLogin=new AuthorityEvidenceIssuer(MortuaryEvidenceApi.SPEC,MortuaryEvidenceApi.gateway(new EvidenceIssuerGateway(null)),null,JsonMapper.builder().build());
  assertEquals("evidence_issuer_not_configured",denied(()->noLogin.list(who(REQUESTER),null)));
  UUID facility=UUID.randomUUID();configure(facility);
  var noKey=new AuthorityEvidenceIssuer(MortuaryEvidenceApi.SPEC,MortuaryEvidenceApi.gateway(new EvidenceIssuerGateway(ds("ISSUER_"))),null,JsonMapper.builder().build());
  UUID id=(UUID)noKey.request(who(REQUESTER,facility),claim(UUID.randomUUID(),null,"RECEIVE",0,"DEATH_CONFIRMED","D-6"),UUID.randomUUID()).get("request_id");
  assertEquals("evidence_signing_not_configured",denied(()->noKey.decide(who(ISSUER,facility),id,issue())));
  var runtimeAsIssuer=new AuthorityEvidenceIssuer(MortuaryEvidenceApi.SPEC,MortuaryEvidenceApi.gateway(new EvidenceIssuerGateway(ds(""))),null,JsonMapper.builder().build());
  assertEquals("database_role_denied",denied(()->runtimeAsIssuer.list(who(REQUESTER),null)));
  assertNull(EvidenceSigner.fromEnvironment(k->null,"MEDICURIA_M27_EVIDENCE_SIGNING_"));
 }
}
