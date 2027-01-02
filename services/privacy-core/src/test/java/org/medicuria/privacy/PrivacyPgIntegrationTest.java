package org.medicuria.privacy;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.Statement;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.privacy.Rules.*;

/** Real PostgreSQL18.6 integration only; no hospital, patient or institutional proof is used. */
class PrivacyPgIntegrationTest {
 private static final UUID CELL=UUID.fromString("32000000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("32000000-0000-4000-8000-000000000002");
 private static final UUID SUBJECT=UUID.fromString("32000000-0000-4000-8000-000000000003");
 private static final UUID CREATOR=UUID.fromString("32000000-0000-4000-8000-000000000004");
 private static final UUID CHECKER=UUID.fromString("32000000-0000-4000-8000-000000000005");
 private static final UUID APPROVER=UUID.fromString("32000000-0000-4000-8000-000000000006");
 private static final UUID ISSUER=UUID.fromString("32000000-0000-4000-8000-000000000007");
 private JdbcTemplate admin;
 private PrivacyStore store;
 private Actor create,verify,approve,revoke,read,request,review,privacyCase,reviewCase,policy;
 private DriverManagerDataSource ds(String user,String pass){
  return new DriverManagerDataSource(System.getenv("MEDICURIA_PRIVACY_TEST_JDBC_URL"),user,pass);
 }
 private static UUID key(){return UUID.randomUUID();}
 private static Map<String,Object> body(PrivacyStore.Reply r){
  @SuppressWarnings("unchecked")Map<String,Object> value=(Map<String,Object>)r.body();
  return value;
 }
 private static UUID rid(PrivacyStore.Reply r){return UUID.fromString((String)body(r).get("id"));}
 private static long ver(PrivacyStore.Reply r){return ((Number)body(r).get("version")).longValue();}
 private Actor a(UUID actor,String permission){return new Actor(actor,CELL,FAC,Set.of(permission));}
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_PRIVACY_PG_TEST")));
  String user=System.getenv("MEDICURIA_PRIVACY_TEST_ADMIN_USER");
  String pass=System.getenv("MEDICURIA_PRIVACY_TEST_ADMIN_PASSWORD");
  var administrator=ds(user,pass);
  admin=new JdbcTemplate(administrator);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_privacy_runtime') "+
   "THEN CREATE ROLE medicuria_privacy_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS "+
   "NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm32-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_privacy CASCADE");
  try(Connection c=administrator.getConnection();Statement s=c.createStatement()){
   s.execute(Files.readString(Path.of("db","migration","V001__m32_consent_privacy_governance.sql")));
   s.execute(Files.readString(Path.of("db","migration","V002__m32_evidence_revocation_advisory_fence.sql")));
   s.execute(Files.readString(Path.of("db","migration","V003__m32_retention_erasure_legal_hold.sql")));
   s.execute(Files.readString(Path.of("db","migration","V004__m32_directive_lifecycle_capture_fields.sql")));
   // Consent follow-ups: PrivacyStore.create closes an open one in the same transaction, so the table must exist.
   s.execute(Files.readString(Path.of("db","migration","V008__m32_consent_followups.sql")));
   s.execute(Files.readString(Path.of("db","migration","V009__m32_care_consent_at_desk.sql")));
   s.execute(Files.readString(Path.of("db","migration","V010__m32_care_consent_optional.sql")));
   s.execute(Files.readString(Path.of("db","migration","V011__m32_case_types_due_dates_breach_and_consent_giver.sql")));
   s.execute(Files.readString(Path.of("db","migration","V012__m32_restriction_takes_effect_and_guardian_of_a_child.sql")));
   s.execute(Files.readString(Path.of("db","migration","V006__m32_evidence_issuance.sql")));
   s.execute(Files.readString(Path.of("db","migration","V013__m32_second_person_checks_are_settings.sql")));
   s.execute(Files.readString(Path.of("db","migration","V014__m32_sharing_and_keeping_periods_by_one_person_are_settings.sql")));
  }
  var runtime=ds("medicuria_privacy_runtime","m32-ci-only");
  store=new PrivacyStore(new JdbcTemplate(runtime),JsonMapper.builder().build(),
   new DataSourceTransactionManager(runtime),Clock.systemUTC(),"medicuria_privacy_runtime");
  create=a(CREATOR,"m32:directive_create");
  verify=a(CHECKER,"m32:directive_verify");
  approve=a(APPROVER,"m32:directive_activate");
  revoke=a(CHECKER,"m32:directive_revoke");
  read=new Actor(CREATOR,CELL,FAC,Set.of("m32:read","m32:case_create"));
  request=a(CREATOR,"m32:disclosure_request");
  review=a(CHECKER,"m32:disclosure_review");
  privacyCase=a(CREATOR,"m32:case_create");
  reviewCase=a(CHECKER,"m32:case_review");
  policy=a(APPROVER,"m32:policy_evaluate");
 }
 private UUID proof(UUID subject,String purpose,String recipient){
  UUID id=key();
  admin.update("INSERT INTO medicuria_privacy.authority_evidence"+
   "(proof_id,cell_id,facility_id,subject_ref,purpose,recipient,operation,source_ref,issuer,"+
   "approved_by,valid_from,valid_until,digest_sha256) "+
   "VALUES(?,?,?,?,? ,?,'READ','SYNTHETIC-M32-ATTESTATION','fixture-authority',?,"+
   "clock_timestamp()-interval '5 minutes',clock_timestamp()+interval '2 hours',repeat('a',64))",
   id,CELL,FAC,subject,purpose,recipient,ISSUER);
  return id;
 }
 private PrivacyStore.Reply draft(){
  return store.create(create,key(),new Directive(SUBJECT,"CARE","HOSPITAL","READ",
   Instant.now().minusSeconds(30),Instant.now().plusSeconds(3600)));
 }
 private PrivacyStore.Reply authorized(){
  var initial=draft();
  var verified=store.verify(verify,key(),rid(initial),
   new Verification(1,proof(SUBJECT,"CARE","HOSPITAL")));
  return store.activate(approve,key(),rid(verified),new Version(ver(verified)));
 }
 @Test void actualDatabaseEnforcesScopesProofsIndependenceAndRevocation(){
  var draft=draft();UUID id=rid(draft);
  assertEquals("DRAFT",body(draft).get("status"));
  assertFalse((Boolean)store.evaluate(policy,SUBJECT,"CARE","HOSPITAL","READ").get("allowed"));
  assertEquals("authority_evidence_required",
    assertThrows(Problem.class,()->store.verify(verify,key(),id,new Verification(1,key()))).code());
  UUID wrong=proof(SUBJECT,"CARE","OTHER_RECIPIENT");
  assertEquals("authority_evidence_required",
    assertThrows(Problem.class,()->store.verify(verify,key(),id,new Verification(1,wrong))).code());
  UUID correct=proof(SUBJECT,"CARE","HOSPITAL");
  assertEquals("independent_checker_required",
    assertThrows(Problem.class,()->store.verify(a(CREATOR,"m32:directive_verify"),
     key(),id,new Verification(1,correct))).code());
  var v=store.verify(verify,key(),id,new Verification(1,correct));
  assertEquals("VERIFIED",body(v).get("status"));
  assertEquals("independent_checker_required",
   assertThrows(Problem.class,()->store.activate(a(CHECKER,"m32:directive_activate"),
    key(),id,new Version(2))).code());
  var active=store.activate(approve,key(),id,new Version(2));
  assertEquals("ACTIVE",body(active).get("status"));
  assertTrue((Boolean)store.evaluate(policy,SUBJECT,"CARE","HOSPITAL","READ").get("allowed"));
  assertFalse((Boolean)store.evaluate(policy,SUBJECT,"CARE","UNRELATED","READ").get("allowed"));
  assertFalse((Boolean)store.evaluate(
   new Actor(APPROVER,CELL,UUID.randomUUID(),Set.of("m32:policy_evaluate")),
   SUBJECT,"CARE","HOSPITAL","READ").get("allowed"));
  assertEquals("stale_version",
   assertThrows(Problem.class,()->store.revoke(revoke,key(),id,new Version(2))).code());
  var off=store.revoke(revoke,key(),id,new Version(3));
  assertEquals("REVOKED",body(off).get("status"));
  assertFalse((Boolean)store.evaluate(policy,SUBJECT,"CARE","HOSPITAL","READ").get("allowed"));
  assertEquals("invalid_transition",
   assertThrows(Problem.class,()->store.activate(approve,key(),id,new Version(4))).code());
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_privacy.directives SET subject_ref=? WHERE id=?",UUID.randomUUID(),id));
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_privacy.authority_evidence SET subject_ref=? WHERE proof_id=?",UUID.randomUUID(),correct));
  assertThrows(DataAccessException.class,()->admin.update(
   "DELETE FROM medicuria_privacy.authority_evidence WHERE proof_id=?",correct));
  assertEquals(4,admin.queryForObject("SELECT count(*) FROM medicuria_privacy.audit_events",Integer.class));
  assertEquals(4,admin.queryForObject("SELECT count(*) FROM medicuria_privacy.outbox",Integer.class));
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_privacy.audit_events SET action='REWRITE'"));
  // 10 core tables, V008 consent_followup_settings and consent_followups, V009 care_consent_settings and care_consent_refusals, V011 privacy_breaches, V006 evidence_requests and evidence_settings, V013 person_rule_changes, all FORCE RLS.
  assertEquals(18,admin.queryForObject(
   "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace "+
   "WHERE n.nspname='medicuria_privacy' AND c.relkind='r' "+
   "AND c.relrowsecurity AND c.relforcerowsecurity",Integer.class));
 }
 private PrivacyStore.Reply authorizedDisclosure(UUID directive){
  var req=store.requestDisclosure(request,key(),new Disclosure(SUBJECT,directive,"CARE","HOSPITAL","READ","CLINICAL_SUMMARY"));
  return store.reviewDisclosure(review,key(),rid(req),new Decision(ver(req),true,"AUTHORIZED"));
 }
 @Test void captureFieldsArePersistedAndAnInterpreterReferenceIsValidated(){
  var d=store.create(create,key(),new Directive(SUBJECT,"CARE","HOSPITAL","READ",Instant.now().minusSeconds(5),Instant.now().plusSeconds(600),
   "EVID-REF-1","INTERP-REF-1","WITHDRAW-LEAFLET-1"));
  var row=admin.queryForMap("SELECT evidence_ref,interpreter_ref,withdrawal_ref FROM medicuria_privacy.directives WHERE id=?",rid(d));
  assertEquals("EVID-REF-1",row.get("evidence_ref"));assertEquals("INTERP-REF-1",row.get("interpreter_ref"));assertEquals("WITHDRAW-LEAFLET-1",row.get("withdrawal_ref"));
  assertEquals("invalid_reference",assertThrows(Problem.class,()->new Directive(SUBJECT,"CARE","HOSPITAL","READ",Instant.now(),Instant.now().plusSeconds(60),"x",null,null)).code());
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_privacy.directives SET evidence_ref='CHANGED',version=version+1 WHERE id=?",rid(d)));
 }
 @Test void revocationMovesAuthorizedDisclosuresToReview(){
  var active=authorized();UUID id=rid(active);
  var disclosure=authorizedDisclosure(id);
  assertEquals("AUTHORIZED",body(disclosure).get("status"));
  store.revoke(revoke,key(),id,new Version(ver(active)));
  var row=admin.queryForMap("SELECT status,reason,version FROM medicuria_privacy.disclosures WHERE id=?",rid(disclosure));
  assertEquals("REVIEW_REQUIRED",row.get("status"));assertEquals("CONSENT_REVOKED",row.get("reason"));assertEquals(3L,((Number)row.get("version")).longValue());
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_privacy.audit_events WHERE aggregate_id=? AND action='REEVALUATE'",Integer.class,rid(disclosure)));
  assertEquals("consent_not_active",assertThrows(Problem.class,()->store.reviewDisclosure(review,key(),rid(disclosure),new Decision(3,true,"AUTHORIZED"))).code());
  var denied=store.reviewDisclosure(review,key(),rid(disclosure),new Decision(3,false,"CONSENT_REVOKED"));
  assertEquals("DENIED",body(denied).get("status"));
 }
 @Test void expiryMarksTheDirectiveAndReevaluatesItsDisclosures(){
  var active=authorized();UUID id=rid(active);var disclosure=authorizedDisclosure(id);
  admin.execute("ALTER TABLE medicuria_privacy.directives DISABLE TRIGGER m32_directive_guard");
  admin.update("UPDATE medicuria_privacy.directives SET expires_at=clock_timestamp()-interval '1 second' WHERE id=?",id);
  admin.execute("ALTER TABLE medicuria_privacy.directives ENABLE TRIGGER m32_directive_guard");
  assertEquals("permission_denied",assertThrows(Problem.class,()->store.expireDue(a(CREATOR,"m32:read"),key())).code());
  assertEquals(1,body(store.expireDue(revoke,key())).get("expired"));
  assertEquals("EXPIRED",admin.queryForObject("SELECT status FROM medicuria_privacy.directives WHERE id=?",String.class,id));
  assertEquals("REVIEW_REQUIRED",admin.queryForObject("SELECT status FROM medicuria_privacy.disclosures WHERE id=?",String.class,rid(disclosure)));
  assertEquals("CONSENT_EXPIRED",admin.queryForObject("SELECT reason FROM medicuria_privacy.disclosures WHERE id=?",String.class,rid(disclosure)));
  assertEquals(0,body(store.expireDue(revoke,key())).get("expired"));
  assertFalse((Boolean)store.evaluate(policy,SUBJECT,"CARE","HOSPITAL","READ").get("allowed"));
 }
 @Test void aNewActiveDirectiveSupersedesTheEarlierOneForTheSameScope(){
  var first=authorized();UUID firstId=rid(first);var disclosure=authorizedDisclosure(firstId);
  var second=authorized();
  var row=admin.queryForMap("SELECT status,superseded_by FROM medicuria_privacy.directives WHERE id=?",firstId);
  assertEquals("SUPERSEDED",row.get("status"));assertEquals(rid(second),row.get("superseded_by"));
  assertEquals("AUTHORIZED",admin.queryForObject("SELECT status FROM medicuria_privacy.disclosures WHERE id=?",String.class,rid(disclosure)));
  assertTrue((Boolean)store.evaluate(policy,SUBJECT,"CARE","HOSPITAL","READ").get("allowed"));
 }
 @Test void disclosureNeedsCurrentConsentAndSeparateReviewer(){
  var granted=authorized();UUID consent=rid(granted);
  var requestBody=new Disclosure(SUBJECT,consent,"CARE","HOSPITAL","READ","CLINICAL_SUMMARY");
  var requested=store.requestDisclosure(request,key(),requestBody);
  assertEquals("PENDING",body(requested).get("status"));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->
   store.reviewDisclosure(a(CREATOR,"m32:disclosure_review"),key(),rid(requested),
    new Decision(1,true,"AUTHORIZED"))).code());
  var reviewed=store.reviewDisclosure(review,key(),rid(requested),new Decision(1,true,"AUTHORIZED"));
  assertEquals("AUTHORIZED",body(reviewed).get("status"));
  store.revoke(revoke,key(),consent,new Version(3));
  assertEquals("consent_not_active",assertThrows(Problem.class,()->
   store.requestDisclosure(request,key(),requestBody)).code());
  // Revocation re-evaluates the authorization, so a decision against the version seen before it is stale.
  assertEquals("stale_version",assertThrows(Problem.class,()->
   store.reviewDisclosure(review,key(),rid(requested),new Decision(2,true,"AUTHORIZED"))).code());
  // Authorization is M32 policy evidence only; no clinical export is ever performed here.
  assertEquals(1,store.listing(read,"disclosures",10).size());
 }
 @Test void revokingIndependentEvidenceFailsClosedWithoutRewritingConsent(){
  var active=authorized();UUID id=rid(active);
  UUID p=admin.queryForObject("SELECT proof_id FROM medicuria_privacy.directives WHERE id=?",UUID.class,id);
  assertTrue((Boolean)store.evaluate(policy,SUBJECT,"CARE","HOSPITAL","READ").get("allowed"));
  admin.update("UPDATE medicuria_privacy.authority_evidence SET revoked_at=clock_timestamp() WHERE proof_id=?",p);
  assertFalse((Boolean)store.evaluate(policy,SUBJECT,"CARE","HOSPITAL","READ").get("allowed"));
  assertEquals("consent_not_active",assertThrows(Problem.class,()->
   store.requestDisclosure(request,key(),new Disclosure(SUBJECT,id,"CARE","HOSPITAL","READ","SUMMARY"))).code());
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_privacy.authority_evidence SET revoked_at=NULL WHERE proof_id=?",p));
 }
 @Test void aRequestHasADateAndABreachIsRecordedStepByStep(){
  var asked=store.openCase(privacyCase,key(),new PrivacyCase(SUBJECT,"PORTABILITY","PRIVACY_REVIEW"));
  assertEquals(30,admin.queryForObject("SELECT extract(day FROM due_at-created_at)::int FROM medicuria_privacy.privacy_cases WHERE id=?",Integer.class,rid(asked)));
  Instant found=Instant.now().minusSeconds(3600).truncatedTo(java.time.temporal.ChronoUnit.MILLIS);
  var first=new Breach(found,"Names and phone numbers",12,null,null,null);
  assertEquals("invalid_transition",assertThrows(Problem.class,()->store.recordBreach(privacyCase,key(),rid(asked),first)).code());
  UUID id=rid(store.openCase(privacyCase,key(),new PrivacyCase(SUBJECT,"INCIDENT","LOST_PHONE")));
  assertTrue(admin.queryForObject("SELECT due_at=created_at FROM medicuria_privacy.privacy_cases WHERE id=?",Boolean.class,id));
  UUID once=key();store.recordBreach(privacyCase,once,id,first);store.recordBreach(privacyCase,once,id,first);
  store.recordBreach(reviewCase,key(),id,new Breach(found,"Names and phone numbers",12,found.plusSeconds(60),null,"Phone locked"));
  var all=store.breaches(read,id);
  assertEquals(2,all.size());assertEquals("Phone locked",all.getFirst().get("measures"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_privacy.privacy_breaches SET people_count=1 WHERE case_id=?",id));
  assertEquals("invalid_breach",assertThrows(Problem.class,()->new Breach(found,"x",1,found.minusSeconds(1),null,null)).code());
 }
 /** Switches one of the hospital's rules off: one person asks, another agrees. */
 private void switchOff(PersonRules rules,String key){
  var asker=a(CREATOR,"m32:case_review");
  assertEquals(202,rules.change(asker,key(),key,new PersonRules.Change(0,0L,"One officer in this hospital")).status());
  UUID open=admin.queryForObject("SELECT change_id FROM medicuria_privacy.person_rule_changes WHERE setting_key=? AND state='ASKED'",UUID.class,key);
  assertEquals("setting_proposal_open",assertThrows(Problem.class,()->rules.change(asker,key(),key,new PersonRules.Change(0,0L,"Asked a second time"))).code());
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->rules.decide(asker,key(),key,new PersonRules.Answer(open,"APPROVE",null))).code());
  assertEquals(200,rules.decide(a(CHECKER,"m32:case_review"),key(),key,new PersonRules.Answer(open,"APPROVE",null)).status());
 }
 private int alone(UUID id){return admin.queryForObject("SELECT count(*) FROM medicuria_privacy.audit_events WHERE aggregate_id=? AND action LIKE '%WITHOUT_SECOND_PERSON'",Integer.class,id);}
 /** Every rule ships as another person; one person decides only where two people of the hospital chose that, and never a complaint, an incident or their own case. */
 @Test void onePersonDecidesOnlyWhereTheHospitalChoseIt(){
  var rules=new PersonRules(store,Clock.systemUTC());
  var own=a(CREATOR,"m32:case_review");var hold=a(CREATOR,"m32:hold_manage");
  UUID request=rid(store.openCase(privacyCase,key(),new PrivacyCase(SUBJECT,"ACCESS","WANTS_A_COPY")));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->store.closeCase(own,key(),request,new Decision(1,true,"ANSWERED"))).code());
  switchOff(rules,PersonRules.CASES);switchOff(rules,PersonRules.HOLDS);switchOff(rules,PersonRules.CONSENTS);
  store.closeCase(own,key(),request,new Decision(1,true,"ANSWERED"));
  assertEquals(1,alone(request));
  assertTrue(admin.queryForObject("SELECT single_person_allowed FROM medicuria_privacy.privacy_cases WHERE id=?",Boolean.class,request));
  for(String kind:List.of("COMPLAINT","INCIDENT")){
   UUID id=rid(store.openCase(privacyCase,key(),new PrivacyCase(SUBJECT,kind,"PRIVACY_REVIEW")));
   assertEquals("independent_checker_required",assertThrows(Problem.class,()->store.closeCase(own,key(),id,new Decision(1,true,"ANSWERED"))).code());
   assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_privacy.privacy_cases SET status='CLOSED',closed_by=opened_by,version=version+1 WHERE id=?",id));
  }
  UUID mine=rid(store.openCase(a(CHECKER,"m32:case_create"),key(),new PrivacyCase(CREATOR,"ACCESS","WANTS_A_COPY")));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->store.closeCase(own,key(),mine,new Decision(1,true,"ANSWERED"))).code());
  UUID held=rid(store.placeHold(hold,key(),new LegalHold(SUBJECT,null,"LITIGATION","CONFIGURED-HOLD-REF")));
  store.releaseHold(hold,key(),held,new Version(1));assertEquals(1,alone(held));
  var consent=draft();
  var verified=store.verify(a(CREATOR,"m32:directive_verify"),key(),rid(consent),new Verification(1,proof(SUBJECT,"CARE","HOSPITAL")));
  store.activate(a(CREATOR,"m32:directive_activate"),key(),rid(consent),new Version(ver(verified)));
  assertEquals(2,alone(rid(consent)));
  // Switching on takes one person and counts at once; the database refuses an "off" that nobody else agreed to.
  assertEquals(200,rules.change(own,key(),PersonRules.HOLDS,new PersonRules.Change(1,1L,"A second officer has started")).status());
  UUID next=rid(store.placeHold(hold,key(),new LegalHold(SUBJECT,null,"LITIGATION","CONFIGURED-HOLD-REF")));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->store.releaseHold(hold,key(),next,new Version(1))).code());
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_privacy.person_rule_changes(change_id,cell_id,facility_id,setting_key,value,base_version,reason,asked_by,state,version,decided_by,decided_at) "+
   "VALUES(?,?,?,'hold_release_needs_second_person',0,2,'Alone and at once',?,'IN_FORCE',3,?,now())",key(),CELL,FAC,CREATOR,APPROVER));
 }
 /** V014: sharing and keeping periods follow a choice of the hospital; an erasure never does. */
 @Test void sharingAndKeepingPeriodsByOnePersonOnlyWhereTheHospitalChoseIt(){
  var rules=new PersonRules(store,Clock.systemUTC());
  UUID consent=rid(authorized());
  var asked=store.requestDisclosure(request,key(),new Disclosure(SUBJECT,consent,"CARE","HOSPITAL","READ","CLINICAL_SUMMARY"));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->
   store.reviewDisclosure(a(CREATOR,"m32:disclosure_review"),key(),rid(asked),new Decision(1,true,"AUTHORIZED"))).code());
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_privacy.disclosures SET status='APPROVED',reviewer_id=requester_id,version=version+1 WHERE id=?",rid(asked)));
  var made=store.createPolicy(a(CREATOR,"m32:retention_manage"),key(),new RetentionPolicy("BILLING",100,"ERASE","CONFIGURED-POLICY-REF-1"));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->
   store.activatePolicy(a(CREATOR,"m32:retention_review"),key(),rid(made),new Version(1))).code());
  switchOff(rules,PersonRules.SHARING);switchOff(rules,PersonRules.KEEPING);
  store.reviewDisclosure(a(CREATOR,"m32:disclosure_review"),key(),rid(asked),new Decision(1,true,"AUTHORIZED"));
  store.activatePolicy(a(CREATOR,"m32:retention_review"),key(),rid(made),new Version(1));
  assertEquals(1,alone(rid(asked)));assertEquals(1,alone(rid(made)));
 }
 @Test void privacyCaseRequiresIndependentClosureAndIsImmutable(){
  var created=store.openCase(privacyCase,key(),new PrivacyCase(SUBJECT,"COMPLAINT","PRIVACY_REVIEW"));
  UUID id=rid(created);
  assertEquals("OPEN",body(created).get("status"));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->
   store.closeCase(a(CREATOR,"m32:case_review"),key(),id,new Decision(1,true,"RESOLVED"))).code());
  var closed=store.closeCase(reviewCase,key(),id,new Decision(1,true,"RESOLVED"));
  assertEquals("CLOSED",body(closed).get("status"));
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_privacy.privacy_cases SET reason='ALTERED' WHERE id=?",id));
  assertEquals("invalid_transition",assertThrows(Problem.class,()->
   store.closeCase(reviewCase,key(),id,new Decision(2,true,"RESOLVED"))).code());
 }
 /** An accepted request to limit a use ends what earlier consents allowed; care goes on; a consent given afterwards counts again. */
 @Test void anAcceptedLimitEndsEarlierConsentsButNeverCare(){
  var evaluator=a(CREATOR,"m32:policy_evaluate");
  UUID early=researchConsent();
  var disclosure=store.requestDisclosure(request,key(),new Disclosure(SUBJECT,early,"RESEARCH","UNIVERSITY","READ","CLINICAL_SUMMARY"));
  store.reviewDisclosure(review,key(),rid(disclosure),new Decision(1,true,"AUTHORIZED"));
  assertEquals(true,store.evaluate(evaluator,SUBJECT,"RESEARCH","UNIVERSITY","READ").get("allowed"));
  var refusedCase=store.openCase(privacyCase,key(),new PrivacyCase(SUBJECT,"RESTRICTION","PATIENT_REQUEST"));
  assertEquals(false,body(store.closeCase(reviewCase,key(),rid(refusedCase),new Decision(1,false,"NOT_JUSTIFIED"))).get("granted"));
  assertEquals(true,store.evaluate(evaluator,SUBJECT,"RESEARCH","UNIVERSITY","READ").get("allowed"));
  // An installed phone sends approve=true for a refusal and says it in the reason.
  var fromPhone=store.openCase(privacyCase,key(),new PrivacyCase(SUBJECT,"OBJECTION","PATIENT_REQUEST"));UUID phoneKey=key();
  var phoneAnswer=new Decision(1,true,"REFUSED_NEEDED_FOR_CARE");
  assertEquals(false,body(store.closeCase(reviewCase,phoneKey,rid(fromPhone),phoneAnswer)).get("granted"));
  assertEquals(false,body(store.closeCase(reviewCase,phoneKey,rid(fromPhone),phoneAnswer)).get("granted"));
  assertEquals(false,admin.queryForObject("SELECT granted FROM medicuria_privacy.privacy_cases WHERE id=?",Boolean.class,rid(fromPhone)));
  assertEquals(true,store.evaluate(evaluator,SUBJECT,"RESEARCH","UNIVERSITY","READ").get("allowed"),"a refused request stops no use");
  var unclear=store.openCase(privacyCase,key(),new PrivacyCase(SUBJECT,"RESTRICTION","PATIENT_REQUEST"));
  assertEquals("contradictory_decision",assertThrows(Problem.class,()->store.closeCase(reviewCase,key(),rid(unclear),new Decision(1,false,"ACCEPTED_BY_DESK"))).code());
  assertEquals("OPEN",admin.queryForObject("SELECT status FROM medicuria_privacy.privacy_cases WHERE id=?",String.class,rid(unclear)));
  var accepted=store.openCase(privacyCase,key(),new PrivacyCase(SUBJECT,"RESTRICTION","PATIENT_REQUEST"));
  assertEquals(true,body(store.closeCase(reviewCase,key(),rid(accepted),new Decision(1,true,"ACCEPTED"))).get("granted"));
  assertEquals(false,store.evaluate(evaluator,SUBJECT,"RESEARCH","UNIVERSITY","READ").get("allowed"));
  assertEquals(true,store.evaluate(evaluator,SUBJECT,"CARE","CARE_TEAM","READ").get("allowed"));
  assertEquals("USE_LIMITED",admin.queryForObject("SELECT reason FROM medicuria_privacy.disclosures WHERE id=?",String.class,rid(disclosure)));
  assertEquals("use_limited",assertThrows(Problem.class,()->store.requestDisclosure(request,key(),new Disclosure(SUBJECT,early,"RESEARCH","UNIVERSITY","READ","CLINICAL_SUMMARY"))).code());
  // The database refuses it by itself.
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_privacy.disclosures(id,cell_id,facility_id,subject_ref,directive_id,purpose,recipient,operation,record_class,requester_id) VALUES(gen_random_uuid(),?,?,?,?,'RESEARCH','UNIVERSITY','READ','X1',?)",CELL,FAC,SUBJECT,early,CREATOR));
  researchConsent();
  assertEquals(true,store.evaluate(evaluator,SUBJECT,"RESEARCH","UNIVERSITY","READ").get("allowed"));
 }
 private UUID researchConsent(){
  var d=store.create(create,key(),new Directive(SUBJECT,"RESEARCH","UNIVERSITY","READ",Instant.now().minusSeconds(30),Instant.now().plusSeconds(3600)));
  var v=store.verify(verify,key(),rid(d),new Verification(1,proof(SUBJECT,"RESEARCH","UNIVERSITY")));
  return rid(store.activate(approve,key(),rid(v),new Version(ver(v))));
 }
 @Test void theUsualPeriodsAreDraftsForAnotherPersonAndAreAddedOnce(){
  var manager=a(CREATOR,"m32:retention_manage");
  activePolicy("BILLING",100);
  assertEquals(PrivacyStore.USUAL.size()-1,body(store.proposeUsualPolicies(manager,key())).get("added"));
  assertEquals(0,body(store.proposeUsualPolicies(manager,key())).get("added"));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_privacy.retention_policies WHERE status='ACTIVE'",Integer.class));
  assertThrows(Problem.class,()->store.proposeUsualPolicies(privacyCase,key()));
 }
 private UUID activePolicy(String cls,int days){
  var made=store.createPolicy(a(CREATOR,"m32:retention_manage"),key(),
   new RetentionPolicy(cls,days,"ERASE","CONFIGURED-POLICY-REF-1"));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->store.activatePolicy(
   a(CREATOR,"m32:retention_review"),key(),rid(made),new Version(1))).code());
  store.activatePolicy(a(CHECKER,"m32:retention_review"),key(),rid(made),new Version(1));
  return rid(made);
 }
 private static final Instant LONG_AGO=Instant.now().minus(Duration.ofDays(4000));
 @Test void erasureNeedsActivePolicyRetentionElapsedIndependentReviewAndNoHold(){
  Actor req=a(CREATOR,"m32:erasure_request"),rev=a(CHECKER,"m32:erasure_review"),
   ful=a(APPROVER,"m32:erasure_fulfil");
  assertEquals("retention_policy_required",assertThrows(Problem.class,()->
   store.requestErasure(req,key(),new ErasureRequest(SUBJECT,"NOTES",LONG_AGO))).code());
  UUID policy=activePolicy("NOTES",30);
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_privacy.retention_policies SET retention_days=0 WHERE id=?",policy));
  // second active policy for same class is rejected by the database
  var dup=store.createPolicy(a(CREATOR,"m32:retention_manage"),key(),
   new RetentionPolicy("NOTES",1,"ERASE","OTHER-REF"));
  assertThrows(DataAccessException.class,()->store.activatePolicy(
   a(CHECKER,"m32:retention_review"),key(),rid(dup),new Version(1)));
  // retention still running
  var early=store.requestErasure(req,key(),new ErasureRequest(SUBJECT,"NOTES",Instant.now().minus(Duration.ofDays(2))));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->store.reviewErasure(
   a(CREATOR,"m32:erasure_review"),key(),rid(early),new Decision(1,true,"APPROVED"))).code());
  assertEquals("retention_period_running",assertThrows(Problem.class,()->
   store.reviewErasure(rev,key(),rid(early),new Decision(1,true,"APPROVED"))).code());
  assertEquals("DENIED",body(store.reviewErasure(rev,key(),rid(early),new Decision(1,false,"RETENTION_RUNNING"))).get("status"));
  // eligible request blocked by hold, then approved after independent release
  var ok=store.requestErasure(req,key(),new ErasureRequest(SUBJECT,"NOTES",LONG_AGO));
  var hold=store.placeHold(a(CREATOR,"m32:hold_manage"),key(),
   new LegalHold(SUBJECT,null,"LITIGATION","CONFIGURED-HOLD-REF"));
  assertEquals("legal_hold_active",assertThrows(Problem.class,()->
   store.reviewErasure(rev,key(),rid(ok),new Decision(1,true,"APPROVED"))).code());
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->store.releaseHold(
   a(CREATOR,"m32:hold_manage"),key(),rid(hold),new Version(1))).code());
  store.releaseHold(a(CHECKER,"m32:hold_manage"),key(),rid(hold),new Version(1));
  var approved=store.reviewErasure(rev,key(),rid(ok),new Decision(1,true,"APPROVED"));
  assertEquals("APPROVED",body(approved).get("status"));
  // hold placed after approval blocks fulfilment
  var hold2=store.placeHold(a(CREATOR,"m32:hold_manage"),key(),new LegalHold(SUBJECT,"NOTES","DISPUTE","CONFIGURED-HOLD-REF"));
  assertEquals("legal_hold_active",assertThrows(Problem.class,()->
   store.fulfilErasure(ful,key(),rid(ok),new Fulfilment(2,"OWNER-MODULE-RECEIPT-1"))).code());
  store.releaseHold(a(CHECKER,"m32:hold_manage"),key(),rid(hold2),new Version(1));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->store.fulfilErasure(
   a(CREATOR,"m32:erasure_fulfil"),key(),rid(ok),new Fulfilment(2,"OWNER-MODULE-RECEIPT-1"))).code());
  assertEquals("FULFILLED",body(store.fulfilErasure(ful,key(),rid(ok),new Fulfilment(2,"OWNER-MODULE-RECEIPT-1"))).get("status"));
  assertEquals("invalid_transition",assertThrows(Problem.class,()->
   store.fulfilErasure(ful,key(),rid(ok),new Fulfilment(3,"OWNER-MODULE-RECEIPT-1"))).code());
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_privacy.erasure_requests SET status='REQUESTED',version=version+1 WHERE id=?",rid(ok)));
  assertThrows(DataAccessException.class,()->admin.update(
   "DELETE FROM medicuria_privacy.legal_holds WHERE id=?",rid(hold)));
  // retiring the policy then requesting again fails closed; other facility sees nothing
  store.retirePolicy(a(CHECKER,"m32:retention_review"),key(),policy,new Version(2));
  assertEquals("retention_policy_required",assertThrows(Problem.class,()->
   store.requestErasure(req,key(),new ErasureRequest(SUBJECT,"NOTES",LONG_AGO))).code());
  var other=new Actor(CREATOR,CELL,UUID.randomUUID(),read.permissions());
  assertTrue(store.listing(other,"erasure_requests",20).isEmpty());
  assertEquals(2,store.listing(read,"erasure_requests",20).size());
  assertEquals("permission_denied",assertThrows(Problem.class,()->
   store.requestErasure(a(CREATOR,"m32:read"),key(),new ErasureRequest(SUBJECT,"NOTES",LONG_AGO))).code());
 }
 @Test void commandIdempotencyAndCrossFacilityCannotLeak(){
  UUID cmd=key();
  var request=new Directive(SUBJECT,"CARE","HOSPITAL","READ",
   Instant.now().minusSeconds(15),Instant.now().plusSeconds(3600));
  var first=store.create(create,cmd,request);
  var replay=store.create(create,cmd,request);
  assertEquals(rid(first).toString(),String.valueOf(body(replay).get("id")));
  assertEquals(1,store.listing(read,"directives",20).size());
  assertEquals("idempotency_collision",
   assertThrows(Problem.class,()->store.create(create,cmd,new Directive(SUBJECT,
    "RESEARCH","HOSPITAL","READ",request.effectiveAt(),request.expiresAt()))).code());
  var other=new Actor(CREATOR,CELL,UUID.randomUUID(),read.permissions());
  assertTrue(store.listing(other,"directives",20).isEmpty());
  var rds=ds("medicuria_privacy_runtime","m32-ci-only");
  assertEquals(0,new JdbcTemplate(rds).queryForObject(
   "SELECT count(*) FROM medicuria_privacy.directives",Integer.class));
  assertFalse(admin.queryForObject("SELECT has_table_privilege("+
   "'medicuria_privacy_runtime','medicuria_privacy.authority_evidence','INSERT')",Boolean.class));
 }
 /** subjectRef filter: only that patient's directives come back, filtered in SQL, still facility-scoped
  * and still requiring m32:read. */
 @Test void directiveListingFiltersBySubjectInsideScope(){
  UUID otherSubject=UUID.randomUUID();
  var start=Instant.now().minusSeconds(15);var end=Instant.now().plusSeconds(3600);
  store.create(create,key(),new Directive(SUBJECT,"CARE","HOSPITAL","READ",start,end));
  store.create(create,key(),new Directive(otherSubject,"CARE","HOSPITAL","READ",start,end));
  store.create(create,key(),new Directive(otherSubject,"RESEARCH","HOSPITAL","READ",start,end));
  assertEquals(3,store.directivesForSubject(read,null,20,0,null).size());
  var mine=store.directivesForSubject(read,SUBJECT,20,0,null);
  assertEquals(1,mine.size());
  assertEquals(SUBJECT.toString(),String.valueOf(mine.get(0).get("subject_ref")));
  assertEquals(2,store.directivesForSubject(read,otherSubject,20,0,null).size());
  assertEquals(1,store.directivesForSubject(read,otherSubject,20,1,null).size());
  assertTrue(store.directivesForSubject(read,otherSubject,20,0,"REVOKED").isEmpty());
  var elsewhere=new Actor(CREATOR,CELL,UUID.randomUUID(),Set.of("m32:read"));
  assertTrue(store.directivesForSubject(elsewhere,SUBJECT,20,0,null).isEmpty());
  assertEquals("permission_denied",assertThrows(Problem.class,()->
   store.directivesForSubject(create,SUBJECT,20,0,null)).code());
  assertEquals("invalid_limit",assertThrows(Problem.class,()->
   store.directivesForSubject(read,SUBJECT,0,0,null)).code());
 }
 @Test void disclosureAccountingIsSubjectScopedRedactedAuditedAndPaginated(){
  var granted=authorized();UUID consent=rid(granted);
  for(int i=0;i<3;i++){
   var r=store.requestDisclosure(request,key(),new Disclosure(SUBJECT,consent,"CARE","HOSPITAL","READ","SUMMARY"+i));
   if(i==0)store.reviewDisclosure(review,key(),rid(r),new Decision(1,true,"AUTHORIZED"));
  }
  Actor acct=a(CHECKER,"m32:disclosure_account");
  int before=admin.queryForObject("SELECT count(*) FROM medicuria_privacy.audit_events",Integer.class);
  var report=store.disclosureAccounting(acct,SUBJECT,2,0);
  assertEquals(3L,((Number)report.get("total")).longValue());
  @SuppressWarnings("unchecked")var items=(List<Map<String,Object>>)report.get("disclosures");
  assertEquals(2,items.size());
  Set<String> allowed=Set.of("id","purpose","recipient","operation","recordClass","status","requestedAt","decidedAt");
  for(var item:items)assertEquals(allowed,item.keySet());
  assertFalse(report.toString().contains(CREATOR.toString()));
  assertFalse(report.toString().contains(CHECKER.toString()));
  assertEquals(Boolean.FALSE,report.get("clinicalDataIncluded"));
  @SuppressWarnings("unchecked")var page2=(List<Map<String,Object>>)store.disclosureAccounting(acct,SUBJECT,2,2).get("disclosures");
  assertEquals(1,page2.size());
  assertEquals(before+2,admin.queryForObject("SELECT count(*) FROM medicuria_privacy.audit_events",Integer.class));
  assertEquals(2,admin.queryForObject("SELECT count(*) FROM medicuria_privacy.audit_events WHERE action='READ' AND aggregate_type='disclosure_accounting'",Integer.class));
  assertEquals(0L,((Number)store.disclosureAccounting(acct,UUID.randomUUID(),10,0).get("total")).longValue());
  var other=new Actor(CHECKER,CELL,UUID.randomUUID(),Set.of("m32:disclosure_account"));
  assertEquals(0L,((Number)store.disclosureAccounting(other,SUBJECT,10,0).get("total")).longValue());
  assertEquals("permission_denied",assertThrows(Problem.class,()->
   store.disclosureAccounting(a(CHECKER,"m32:read"),SUBJECT,10,0)).code());
  assertEquals("invalid_limit",assertThrows(Problem.class,()->store.disclosureAccounting(acct,SUBJECT,0,0)).code());
  assertEquals("invalid_offset",assertThrows(Problem.class,()->store.disclosureAccounting(acct,SUBJECT,10,-1)).code());
 }
 @Test void listingsSupportStatusFilterAndOffset(){
  for(int i=0;i<3;i++)store.openCase(privacyCase,key(),new PrivacyCase(SUBJECT,"ACCESS","REASON"+i));
  var open=store.openCase(privacyCase,key(),new PrivacyCase(SUBJECT,"COMPLAINT","PRIVACY_REVIEW"));
  store.closeCase(reviewCase,key(),rid(open),new Decision(1,true,"RESOLVED"));
  assertEquals(4,store.listing(read,"privacy_cases",50,0,null).size());
  assertEquals(1,store.listing(read,"privacy_cases",50,0,"CLOSED").size());
  assertEquals(3,store.listing(read,"privacy_cases",50,0,"OPEN").size());
  assertEquals(2,store.listing(read,"privacy_cases",50,2,null).size());
  assertEquals("invalid_code",assertThrows(Problem.class,()->store.listing(read,"privacy_cases",5,0,"open'; --")).code());
  assertEquals("invalid_offset",assertThrows(Problem.class,()->store.listing(read,"privacy_cases",5,-1,null)).code());
 }
}
