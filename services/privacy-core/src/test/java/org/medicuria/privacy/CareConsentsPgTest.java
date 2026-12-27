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
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.privacy.Rules.*;

/**
 * Real PostgreSQL test of consent for care: recorded at the desk it opens the record at once; a refusal and a withdrawal block at once; another
 * facility sees nothing; SECOND_PERSON keeps the three people; a retry makes no second consent; the emergency period ends; the database refuses
 * the same things by itself. Runs only with MEDICURIA_PRIVACY_PG_TEST=1 (same environment as PrivacyPgIntegrationTest).
 */
class CareConsentsPgTest {
 private static final UUID CELL=UUID.fromString("32000000-0000-4000-8000-0000000000d1");
 private static final UUID FAC=UUID.fromString("32000000-0000-4000-8000-0000000000d2");
 private static final UUID OTHER_FAC=UUID.fromString("32000000-0000-4000-8000-0000000000d3");
 private static final Actor DESK=person("d4",FAC,"m32:directive_create","m32:read");
 private static final Actor NURSE=person("d5",FAC,"m32:care_consent_record");
 private static final Actor OFFICER=person("d6",FAC,"m32:case_review","m32:read");
 private static final Actor CHART=person("d7",FAC,"m32:policy_evaluate");
 private static final Actor INTAKE=person("d8",FAC,"m32:consent_followup_open");
 private JdbcTemplate admin;
 private PrivacyStore store;
 private CareConsents consents;
 private ConsentFollowups followups;
 private static Actor person(String last,UUID facility,String... permissions){
  return new Actor(UUID.fromString("32000000-0000-4000-8000-0000000000"+last),CELL,facility,Set.of(permissions));
 }
 private static UUID key(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked")
 private static Map<String,Object> body(PrivacyStore.Reply r){return (Map<String,Object>)r.body();}
 private static CareConsents.Statement given(UUID subject){return new CareConsents.Statement(subject,"GIVEN","PATIENT",null,null,null,null);}
 private static CareConsents.Statement refused(UUID subject){return new CareConsents.Statement(subject,"REFUSED","PATIENT",null,null,null,null);}
 private static ConsentFollowups.Open emergency(UUID subject){return new ConsentFollowups.Open(subject,"EMERGENCY","EMERGENCY");}
 private Map<String,Object> chart(Actor actor,UUID subject){return store.evaluate(actor,subject,"CARE","CARE_TEAM","READ");}
 private void opens(UUID subject){assertEquals(true,chart(CHART,subject).get("allowed"));assertEquals(false,chart(CHART,subject).get("blocked"));}
 private void closed(UUID subject,String state){
  assertEquals(false,chart(CHART,subject).get("allowed"));
  assertEquals("REFUSED".equals(state),chart(CHART,subject).get("blocked"));
  assertEquals(state,consents.stateOf(DESK,subject).get("state"));
 }
 private int count(String sql,Object... args){return admin.queryForObject(sql,Integer.class,args);}
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_PRIVACY_PG_TEST")));
  String url=System.getenv("MEDICURIA_PRIVACY_TEST_JDBC_URL");
  var administrator=new DriverManagerDataSource(url,System.getenv("MEDICURIA_PRIVACY_TEST_ADMIN_USER"),System.getenv("MEDICURIA_PRIVACY_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(administrator);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_privacy_runtime') "+
   "THEN CREATE ROLE medicuria_privacy_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS "+
   "NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm32-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_privacy CASCADE");
  try(Connection c=administrator.getConnection();Statement s=c.createStatement()){
   for(String f:List.of("V001__m32_consent_privacy_governance.sql","V002__m32_evidence_revocation_advisory_fence.sql","V003__m32_retention_erasure_legal_hold.sql",
     "V004__m32_directive_lifecycle_capture_fields.sql","V008__m32_consent_followups.sql","V009__m32_care_consent_at_desk.sql","V010__m32_care_consent_optional.sql",
     "V011__m32_case_types_due_dates_breach_and_consent_giver.sql","V012__m32_restriction_takes_effect_and_guardian_of_a_child.sql","V006__m32_evidence_issuance.sql","V013__m32_second_person_checks_are_settings.sql"))
    s.execute(Files.readString(Path.of("db","migration",f)));
  }
  var runtime=new DriverManagerDataSource(url,"medicuria_privacy_runtime","m32-ci-only");
  store=new PrivacyStore(new JdbcTemplate(runtime),JsonMapper.builder().build(),new DataSourceTransactionManager(runtime),Clock.systemUTC(),"medicuria_privacy_runtime");
  consents=new CareConsents(store);followups=new ConsentFollowups(store,24);
  // These tests are about a hospital that requires consent; the default (not required) has its own test below.
  consents.saveSetting(OFFICER,key(),new CareConsents.Setting(null,null,null,true,null));
 }

 @Test void whoGaveTheConsentIsKeptWhenKnownAndNeverRequired(){
  UUID child=UUID.randomUUID();
  consents.record(DESK,key(),new CareConsents.Statement(child,"GIVEN","RELATIVE"," Mother Synthetic ","MOTHER","fr",null));opens(child);
  assertEquals("Mother Synthetic|MOTHER|fr",admin.queryForObject("SELECT giver_name||'|'||giver_relationship||'|'||consent_language FROM medicuria_privacy.directives WHERE subject_ref=?",String.class,child));
  var saved=body(consents.saveSetting(OFFICER,key(),new CareConsents.Setting(null,null,null,null,15)));
  assertEquals(15,saved.get("caseDueDays"));assertEquals(true,saved.get("required"),"the other values stay");
 }

 @Test void aChildsConsentNamesTheGuardianAndTheAgeIsASetting(){
  UUID child=UUID.randomUUID();
  assertEquals("guardian_required",assertThrows(Problem.class,()->consents.record(DESK,key(),new CareConsents.Statement(child,"GIVEN","PATIENT",null,null,null,null,17))).code());
  assertEquals("guardian_required",assertThrows(Problem.class,()->consents.record(DESK,key(),new CareConsents.Statement(child,"GIVEN","RELATIVE","Mother Synthetic",null,null,null,17))).code());
  consents.record(DESK,key(),new CareConsents.Statement(child,"GIVEN","RELATIVE","Mother Synthetic","MOTHER",null,null,17));opens(child);
  // The database keeps the rule by itself.
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_privacy.directives(id,cell_id,facility_id,subject_ref,purpose,recipient,operation,effective_at,expires_at,creator_id,status,activated_by,approval_mode,given_by,guardian_needed) "+
   "VALUES(gen_random_uuid(),?,?,?,'CARE','CARE_TEAM','READ',now(),now()+interval '1 day',?,'ACTIVE',?,'AT_DESK','PATIENT',true)",CELL,FAC,UUID.randomUUID(),DESK.id(),DESK.id()));
  // An adult, or a hospital that does not ask, needs nobody else.
  UUID adult=UUID.randomUUID(),other=UUID.randomUUID();
  consents.record(DESK,key(),new CareConsents.Statement(adult,"GIVEN","PATIENT",null,null,null,null,18));opens(adult);
  assertEquals("RECORD_AT_DESK",action(adult));
  // An age nobody sent is not taken for an adult's: the consent is kept and the activity record says that the rule was not checked.
  UUID unknown=UUID.randomUUID();
  consents.record(DESK,key(),given(unknown));opens(unknown);assertEquals("RECORD_AT_DESK_AGE_NOT_KNOWN",action(unknown));
  assertEquals(0,body(consents.saveSetting(OFFICER,key(),new CareConsents.Setting(null,null,null,null,null,0))).get("guardianUnderAge"));
  consents.record(DESK,key(),new CareConsents.Statement(other,"GIVEN","PATIENT",null,null,null,null,3));opens(other);
  UUID notAsked=UUID.randomUUID();consents.record(DESK,key(),given(notAsked));assertEquals("RECORD_AT_DESK",action(notAsked));
 }
 private String action(UUID subject){
  return admin.queryForObject("SELECT a.action FROM medicuria_privacy.audit_events a JOIN medicuria_privacy.directives d ON d.id=a.aggregate_id WHERE a.aggregate_type='directive' AND d.subject_ref=?",String.class,subject);
 }

 @Test void consentAtTheDeskOpensTheRecordAtOnceAndOnlyHere(){
  UUID patient=UUID.randomUUID(),key=key();
  int sent=count("SELECT count(*) FROM medicuria_privacy.outbox");   // the setting saved in setup() sent its own message
  closed(patient,"NOT_RECORDED");
  var first=consents.record(DESK,key,given(patient));
  assertEquals(201,first.status());assertEquals("RECORDED",body(first).get("state"));
  opens(patient);
  // Who, how and when are kept, and the audit and outbox rows are there.
  var seen=consents.stateOf(NURSE,patient);
  assertEquals("PATIENT",seen.get("givenBy"));assertEquals(DESK.id().toString(),seen.get("recordedBy"));assertEquals(true,seen.get("mayRecord"));
  assertEquals(365,Duration.between(Instant.parse((String)seen.get("recordedAt")),Instant.parse((String)seen.get("expiresAt"))).plusMinutes(1).toDays());
  assertEquals(1,count("SELECT count(*) FROM medicuria_privacy.audit_events WHERE aggregate_type='directive' AND aggregate_id=?",UUID.fromString((String)seen.get("directiveId"))));
  assertEquals(sent+1,count("SELECT count(*) FROM medicuria_privacy.outbox"));
  // The same command again, and a second click with a new one: still one consent.
  assertEquals(body(first).get("directiveId"),body(consents.record(DESK,key,given(patient))).get("directiveId"));
  assertEquals(200,consents.record(NURSE,key(),given(patient)).status());
  assertEquals(1,count("SELECT count(*) FROM medicuria_privacy.directives"));
  // Another facility neither sees it nor is opened by it, and another purpose is not covered.
  assertEquals("NOT_RECORDED",consents.stateOf(person("d4",OTHER_FAC,"m32:read"),patient).get("state"));
  assertEquals(false,store.evaluate(CHART,patient,"RESEARCH","CARE_TEAM","READ").get("allowed"));
  // The wrong right is refused.
  assertThrows(Problem.class,()->consents.record(OFFICER,key(),given(UUID.randomUUID())));
  assertThrows(Problem.class,()->consents.stateOf(CHART,patient));
 }

 @Test void refusalAndWithdrawalBlockAtOnce(){
  UUID patient=UUID.randomUUID();
  consents.record(DESK,key(),given(patient));opens(patient);
  assertEquals("REFUSED",body(consents.record(NURSE,key(),refused(patient))).get("state"));
  closed(patient,"REFUSED");
  // "Not possible now" never lifts a refusal; a new consent does.
  followups.open(INTAKE,key(),emergency(patient));closed(patient,"REFUSED");
  consents.record(DESK,key(),new CareConsents.Statement(patient,"GIVEN","RELATIVE",null,null,null,null));opens(patient);
  assertEquals("RELATIVE",consents.stateOf(DESK,patient).get("givenBy"));
  // The privacy officer's withdrawal of the directive counts the same.
  UUID directive=UUID.fromString((String)consents.stateOf(DESK,patient).get("directiveId"));
  store.revoke(person("d9",FAC,"m32:directive_revoke"),key(),directive,new Version(1));
  closed(patient,"REFUSED");
  // Refused before any consent.
  UUID never=UUID.randomUUID();consents.record(DESK,key(),refused(never));closed(never,"REFUSED");
 }

 /** The install default: consent is recorded and shown, and never keeps the care team out of a record. */
 @Test void consentIsOptionalUnlessTheHospitalRequiresIt(){
  var other=person("dc",OTHER_FAC,"m32:policy_evaluate");var desk=person("dd",OTHER_FAC,"m32:care_consent_record");
  assertEquals(false,consents.setting(desk).get("required"));
  UUID patient=UUID.randomUUID();
  assertEquals(true,chart(other,patient).get("allowed"));
  var nothing=consents.stateOf(desk,patient);
  assertEquals("NOT_RECORDED",nothing.get("state"));assertEquals(true,nothing.get("allowed"));assertEquals(false,nothing.get("required"));
  // A refusal is kept and shown; the record stays open to the doctor.
  assertEquals("REFUSED",body(consents.record(desk,key(),refused(patient))).get("state"));
  assertEquals(true,chart(other,patient).get("allowed"));assertEquals(false,chart(other,patient).get("blocked"));
  // Only care by the hospital's own team: any other purpose still needs its consent.
  assertEquals(false,store.evaluate(other,patient,"RESEARCH","CARE_TEAM","READ").get("allowed"));
  // The rule switched off again opens a closed record at once.
  UUID here=UUID.randomUUID();closed(here,"NOT_RECORDED");
  consents.saveSetting(OFFICER,key(),new CareConsents.Setting(null,null,null,false,null));opens(here);
 }

 @Test void secondPersonModeWaitsForTheOthers(){
  assertThrows(Problem.class,()->consents.saveSetting(DESK,key(),new CareConsents.Setting("SECOND_PERSON",null,null,null,null)));
  var saved=body(consents.saveSetting(OFFICER,key(),new CareConsents.Setting("SECOND_PERSON",null,null,null,null)));
  assertEquals("SECOND_PERSON",saved.get("approval"));assertEquals(365,saved.get("validDays"));assertEquals("FACILITY",saved.get("source"));
  UUID patient=UUID.randomUUID();
  var draft=consents.record(DESK,key(),given(patient));
  assertEquals(201,draft.status());closed(patient,"WAITING_APPROVAL");
  assertEquals(200,consents.record(DESK,key(),given(patient)).status());assertEquals(1,count("SELECT count(*) FROM medicuria_privacy.directives"));
  UUID id=UUID.fromString((String)body(draft).get("directiveId")),proof=UUID.randomUUID();
  // The database refuses to skip the steps: activation without a verifier, the mode rewritten, and a desk consent written directly.
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_privacy.directives SET status='ACTIVE',activated_by=creator_id,version=2 WHERE id=?",id));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_privacy.directives SET approval_mode='AT_DESK',status='VERIFIED',version=2 WHERE id=?",id));
  assertThrows(DataAccessException.class,()->deskRow(UUID.randomUUID(),"CARE"));
  admin.update("INSERT INTO medicuria_privacy.authority_evidence(proof_id,cell_id,facility_id,subject_ref,purpose,recipient,operation,source_ref,issuer,approved_by,valid_from,valid_until,digest_sha256) "+
   "VALUES(?,?,?,?,'CARE','CARE_TEAM','READ','SYNTHETIC-M32-ATTESTATION','fixture-authority',?,clock_timestamp()-interval '5 minutes',clock_timestamp()+interval '2 hours',repeat('a',64))",
   proof,CELL,FAC,patient,UUID.randomUUID());
  store.verify(person("da",FAC,"m32:directive_verify"),key(),id,new Verification(1,proof));closed(patient,"WAITING_APPROVAL");
  store.activate(person("db",FAC,"m32:directive_activate"),key(),id,new Version(2));opens(patient);
 }
 private void deskRow(UUID subject,String purpose){
  admin.update("INSERT INTO medicuria_privacy.directives(id,cell_id,facility_id,subject_ref,purpose,recipient,operation,effective_at,expires_at,creator_id,status,activated_by,approval_mode,given_by) "+
   "VALUES(?,?,?,?,?,'CARE_TEAM','READ',clock_timestamp(),clock_timestamp()+interval '1 day',?,'ACTIVE',?,'AT_DESK','PATIENT')",UUID.randomUUID(),CELL,FAC,subject,purpose,DESK.id(),DESK.id());
 }

 @Test void theDatabaseKeepsDeskConsentToCareOnly(){
  assertDoesNotThrow(()->deskRow(UUID.randomUUID(),"CARE"));
  assertThrows(DataAccessException.class,()->deskRow(UUID.randomUUID(),"RESEARCH"));
  consents.record(DESK,key(),refused(UUID.randomUUID()));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_privacy.care_consent_refusals"));
  consents.saveSetting(OFFICER,key(),new CareConsents.Setting(null,30,null,null,null));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_privacy.care_consent_settings SET valid_days=1"));
  UUID patient=UUID.randomUUID();consents.record(DESK,key(),given(patient));
  var s=consents.stateOf(DESK,patient);
  assertEquals(30,Duration.between(Instant.parse((String)s.get("recordedAt")),Instant.parse((String)s.get("expiresAt"))).plusMinutes(1).toDays());
 }

 @Test void anEmergencyAllowsCareForALimitedTime(){
  consents.saveSetting(OFFICER,key(),new CareConsents.Setting(null,null,10,null,null));
  UUID patient=UUID.randomUUID(),event=key();
  var opened=followups.open(INTAKE,event,emergency(patient));
  assertEquals(201,opened.status());opens(patient);
  var state=consents.stateOf(NURSE,patient);
  assertEquals("EMERGENCY",state.get("state"));
  assertEquals(10,Duration.between(Instant.parse((String)state.get("recordedAt")),Instant.parse((String)state.get("careUntil"))).plusMinutes(1).toHours()); // two clock readings, milliseconds apart
  // The relay's retry finds the same follow-up; the intake's account can do nothing else.
  assertEquals(body(opened).get("id"),body(followups.open(INTAKE,event,emergency(patient))).get("id"));
  assertThrows(Problem.class,()->consents.record(INTAKE,key(),given(patient)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_privacy.consent_followups SET care_until=care_until+interval '1 day',status='CLOSED',closed_by=created_by,closed_at=now(),close_reason='X1',version=2"));
  // The period is over: the record closes, and a person may say again that consent is not possible, on a new follow-up.
  UUID late=UUID.randomUUID();
  admin.update("INSERT INTO medicuria_privacy.consent_followups(id,cell_id,facility_id,subject_ref,reason,source,due_hours,due_at,care_until,created_by,created_at) "+
   "VALUES(?,?,?,?,'EMERGENCY','EMERGENCY',1,clock_timestamp()-interval '4 hours',clock_timestamp()-interval '1 minute',?,clock_timestamp()-interval '5 hours')",UUID.randomUUID(),CELL,FAC,late,INTAKE.id());
  closed(late,"EMERGENCY_ENDED");
  assertEquals(201,followups.open(NURSE,key(),emergency(late)).status());opens(late);
  // A follow-up made before this rule has no period and allows nothing.
  UUID old=UUID.randomUUID();
  admin.update("INSERT INTO medicuria_privacy.consent_followups(id,cell_id,facility_id,subject_ref,reason,source,due_hours,due_at,created_by) VALUES(?,?,?,?,'EMERGENCY','RECEPTION',24,clock_timestamp()+interval '1 day',?)",
   UUID.randomUUID(),CELL,FAC,old,DESK.id());
  closed(old,"NOT_RECORDED");
  // Consent collected later closes the follow-up; a known patient with a consent gets none.
  consents.record(DESK,key(),given(patient));
  assertEquals("RECORDED",consents.stateOf(DESK,patient).get("state"));
  assertEquals(0,count("SELECT count(*) FROM medicuria_privacy.consent_followups WHERE subject_ref=? AND status='OPEN'",patient));
  assertEquals("CONSENT_RECORDED",body(followups.open(INTAKE,key(),emergency(patient))).get("status"));
 }
}
