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
 * Real PostgreSQL 18.6 test of consent follow-ups ("Not possible now" at Reception): open, idempotent retry,
 * one open per patient, worklist with due time from the facility setting, auto-close when a directive is
 * created, manual close, permissions, facility isolation (RLS), audit + outbox rows, append-only guards.
 * Runs only with MEDICURIA_PRIVACY_PG_TEST=1 (same environment as PrivacyPgIntegrationTest).
 */
class ConsentFollowupsPgTest {
 private static final UUID CELL=UUID.fromString("32000000-0000-4000-8000-0000000000c1");
 private static final UUID FAC=UUID.fromString("32000000-0000-4000-8000-0000000000c2");
 private static final UUID OTHER_FAC=UUID.fromString("32000000-0000-4000-8000-0000000000c3");
 private static final UUID CLERK=UUID.fromString("32000000-0000-4000-8000-0000000000c4");
 private static final UUID OFFICER=UUID.fromString("32000000-0000-4000-8000-0000000000c5");
 private JdbcTemplate admin;
 private PrivacyStore store;
 private ConsentFollowups followups;
 private DriverManagerDataSource ds(String user,String pass){
  return new DriverManagerDataSource(System.getenv("MEDICURIA_PRIVACY_TEST_JDBC_URL"),user,pass);
 }
 @SuppressWarnings("unchecked")
 private static Map<String,Object> body(PrivacyStore.Reply r){return (Map<String,Object>)r.body();}
 private static Actor clerk(UUID facility){
  return new Actor(CLERK,CELL,facility,Set.of("m32:directive_create","m32:read"));
 }
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_PRIVACY_PG_TEST")));
  var administrator=ds(System.getenv("MEDICURIA_PRIVACY_TEST_ADMIN_USER"),System.getenv("MEDICURIA_PRIVACY_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(administrator);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_privacy_runtime') "+
   "THEN CREATE ROLE medicuria_privacy_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS "+
   "NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm32-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_privacy CASCADE");
  try(Connection c=administrator.getConnection();Statement s=c.createStatement()){
   for(String f:List.of("V001__m32_consent_privacy_governance.sql","V002__m32_evidence_revocation_advisory_fence.sql",
     "V003__m32_retention_erasure_legal_hold.sql","V004__m32_directive_lifecycle_capture_fields.sql","V008__m32_consent_followups.sql",
     "V009__m32_care_consent_at_desk.sql","V010__m32_care_consent_optional.sql",
     "V011__m32_case_types_due_dates_breach_and_consent_giver.sql","V012__m32_restriction_takes_effect_and_guardian_of_a_child.sql","V006__m32_evidence_issuance.sql","V013__m32_second_person_checks_are_settings.sql"))
    s.execute(Files.readString(Path.of("db","migration",f)));
  }
  var runtime=ds("medicuria_privacy_runtime","m32-ci-only");
  store=new PrivacyStore(new JdbcTemplate(runtime),JsonMapper.builder().build(),
   new DataSourceTransactionManager(runtime),Clock.systemUTC(),"medicuria_privacy_runtime");
  followups=new ConsentFollowups(store,24);
 }

 @Test void openRetryWorklistAutoCloseAndIsolation(){
  UUID subject=UUID.randomUUID();UUID key=UUID.randomUUID();
  var open=new ConsentFollowups.Open(subject,"EMERGENCY",null);
  var first=followups.open(clerk(FAC),key,open);
  assertEquals(201,first.status());
  assertEquals("OPEN",body(first).get("status"));
  assertEquals("RECEPTION",body(first).get("source"));
  assertEquals(24,body(first).get("dueHours"));
  Instant created=Instant.parse((String)body(first).get("createdAt"));
  Instant due=Instant.parse((String)body(first).get("dueAt"));
  assertTrue(Math.abs(Duration.between(created,due).minusHours(24).toMillis())<2000);
  // Lost reply retried with the same key: same answer, no duplicate.
  var retry=followups.open(clerk(FAC),key,open);
  assertEquals(201,retry.status());assertEquals(body(first).get("id"),body(retry).get("id"));
  // Second "Not possible now" with a new key: the open one is returned, still one row.
  var again=followups.open(clerk(FAC),UUID.randomUUID(),new ConsentFollowups.Open(subject,"PATIENT_UNABLE","EMERGENCY"));
  assertEquals(200,again.status());assertEquals(body(first).get("id"),body(again).get("id"));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_privacy.consent_followups",Integer.class));
  // Worklist shows it; another facility does not (RLS + scope).
  var list=followups.worklist(clerk(FAC),null,false,null,25,0);
  assertEquals(1L,((Number)list.get("openCount")).longValue());
  assertEquals(0L,((Number)followups.worklist(clerk(OTHER_FAC),null,false,null,25,0).get("openCount")).longValue());
  // Wrong role refused.
  assertThrows(Problem.class,()->followups.open(new Actor(CLERK,CELL,FAC,Set.of("m32:read")),UUID.randomUUID(),open));
  assertThrows(Problem.class,()->followups.worklist(new Actor(CLERK,CELL,FAC,Set.of("m32:directive_create")),null,false,null,25,0));
  // A draft for another purpose leaves the follow-up open: it carries the time in which care is allowed.
  assertEquals(201,store.create(clerk(FAC),UUID.randomUUID(),new Directive(subject,"TREATMENT","CARE_TEAM","READ",
   Instant.now(),Instant.now().plus(Duration.ofDays(365)))).status());
  assertEquals(1L,((Number)followups.worklist(clerk(FAC),null,false,null,25,0).get("openCount")).longValue());
  // Consent for care recorded later closes the follow-up in the same transaction.
  var directive=new CareConsents(store).record(clerk(FAC),UUID.randomUUID(),new CareConsents.Statement(subject,"GIVEN","PATIENT",null,null,null,null));
  assertEquals(201,directive.status());
  var closed=followups.worklist(clerk(FAC),"CLOSED",false,subject,25,0);
  @SuppressWarnings("unchecked")var items=(List<Map<String,Object>>)closed.get("items");
  assertEquals(1,items.size());
  assertEquals("CONSENT_RECORDED",items.get(0).get("closeReason"));
  assertEquals(body(directive).get("directiveId"),items.get(0).get("directiveId"));
  assertEquals(0L,((Number)followups.worklist(clerk(FAC),null,false,null,25,0).get("openCount")).longValue());
  // Audit + outbox written for OPEN and CLOSE.
  assertEquals(2,admin.queryForObject("SELECT count(*) FROM medicuria_privacy.audit_events WHERE aggregate_type='consent_followup'",Integer.class));
  assertEquals(2,admin.queryForObject("SELECT count(*) FROM medicuria_privacy.outbox WHERE event_type LIKE 'm32.consent_followup.%'",Integer.class));
  // Closed rows cannot be reopened or deleted, even by the owner.
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_privacy.consent_followups SET status='OPEN'"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_privacy.consent_followups"));
 }

 @Test void manualCloseAndSettingChangesDueTime(){
  // Officer changes the facility setting; new follow-ups use it and stamp it on the row.
  var officer=new Actor(OFFICER,CELL,FAC,Set.of("m32:case_review","m32:read"));
  assertEquals("INSTALL_DEFAULT",followups.setting(officer).get("source"));
  assertThrows(Problem.class,()->followups.saveSetting(clerk(FAC),UUID.randomUUID(),new ConsentFollowups.Setting(6)));
  var saved=followups.saveSetting(officer,UUID.randomUUID(),new ConsentFollowups.Setting(6));
  assertEquals(6,body(saved).get("dueHours"));assertEquals(1L,((Number)body(saved).get("version")).longValue());
  var open=followups.open(clerk(FAC),UUID.randomUUID(),new ConsentFollowups.Open(UUID.randomUUID(),"GUARDIAN_ABSENT",null));
  assertEquals(6,body(open).get("dueHours"));
  UUID id=UUID.fromString((String)body(open).get("id"));
  // Stale version refused; correct version closes; reserved reason refused.
  assertThrows(Problem.class,()->new ConsentFollowups.Close(1,"CONSENT_RECORDED"));
  assertThrows(Problem.class,()->followups.close(clerk(FAC),UUID.randomUUID(),id,new ConsentFollowups.Close(2,"PATIENT_DECLINED")));
  var closed=followups.close(clerk(FAC),UUID.randomUUID(),id,new ConsentFollowups.Close(1,"PATIENT_DECLINED"));
  assertEquals("CLOSED",body(closed).get("status"));assertEquals(2L,((Number)body(closed).get("version")).longValue());
  // Other facility cannot see or close it.
  assertThrows(Problem.class,()->followups.close(clerk(OTHER_FAC),UUID.randomUUID(),id,new ConsentFollowups.Close(2,"DUPLICATE")));
  // Settings are append-only.
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_privacy.consent_followup_settings SET due_hours=1"));
 }
}
