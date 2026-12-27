package org.medicuria.portal;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.Statement;
import java.time.Clock;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.portal.Rules.*;

/** Portal settings (two-person change) and installer steps on real PostgreSQL with the restricted runtime role (V319).
 * Synthetic ids only. Runs when MEDICURIA_PORTAL_PG_TEST=1, like PortalPgIntegrationTest. */
class PortalAdminPgTest {
 private static final UUID CELL=UUID.fromString("18000000-0000-4000-8000-000000000101");
 private static final UUID FAC=UUID.fromString("18000000-0000-4000-8000-000000000102");
 private static final UUID OTHER_FAC=UUID.fromString("18000000-0000-4000-8000-000000000103");
 private static final UUID A=UUID.fromString("18000000-0000-4000-8000-0000000001a1");
 private static final UUID B=UUID.fromString("18000000-0000-4000-8000-0000000001a2");
 private JdbcTemplate admin;
 private PortalAdminStore store;
 private DriverManagerDataSource ds(String user,String pass){
  return new DriverManagerDataSource(System.getenv("MEDICURIA_PORTAL_TEST_JDBC_URL"),user,pass);
 }
 private static Actor who(UUID id){return new Actor(id,CELL,FAC,PERMISSIONS);}
 private static Actor elsewhere(UUID id){return new Actor(id,CELL,OTHER_FAC,PERMISSIONS);}
 private static Actor reader(UUID id){return new Actor(id,CELL,FAC,Set.of("m18:read"));}
 @SuppressWarnings("unchecked")
 private static Map<String,Object> body(PortalStore.Reply r){return (Map<String,Object>)r.body();}
 private static UUID rid(PortalStore.Reply r){return UUID.fromString((String)body(r).get("id"));}
 private static String code(Runnable r){return assertThrows(Problem.class,r::run).getMessage();}
 private Map<String,Object> setting(Actor a,String k){
  return store.settings(a).stream().filter(m->k.equals(m.get("key"))).findFirst().orElseThrow();
 }

 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_PORTAL_PG_TEST")));
  var administrator=ds(System.getenv("MEDICURIA_PORTAL_TEST_ADMIN_USER"),System.getenv("MEDICURIA_PORTAL_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(administrator);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_portal_runtime') "+
   "THEN CREATE ROLE medicuria_portal_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS "+
   "NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm18-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_portal CASCADE");
  try(Connection c=administrator.getConnection();Statement s=c.createStatement()){
   for(String f:new String[]{"V110__m18_portal_accounts_proxy_grants.sql","V111__m18_portal_transition_guards.sql",
     "V112__m18_portal_rls_grants.sql","V319__m18_portal_settings_installer_steps.sql",
     "V1572__m18_one_person_opens_an_account.sql","V1573__m18_portal_settings_by_one_person_is_a_setting.sql",
     "V1574__m18_result_and_correction_by_one_person_is_a_setting.sql","V1575__m18_access_by_one_person_is_a_setting.sql"})
    s.execute(Files.readString(Path.of("db","migration",f)));
  }
  var runtime=ds("medicuria_portal_runtime","m18-ci-only");
  var jdbc=new JdbcTemplate(runtime);
  var portal=new PortalStore(jdbc,JsonMapper.builder().build(),new DataSourceTransactionManager(runtime),
   Clock.systemUTC(),"medicuria_portal_runtime");
  store=new PortalAdminStore(portal,jdbc,true,72,true,true);
 }

 @Test void defaultsAreServedUntilAChangeIsApproved(){
  var s=setting(who(A),"m18.resultsReleaseHours");
  assertEquals(72L,((Number)s.get("value")).longValue());
  assertEquals("DEFAULT",s.get("source"));
  assertNull(s.get("pending"));
 }

 @Test void secondPersonAppliesTheChange_andTheReadShowsIt(){
  var req=store.requestChange(who(A),UUID.randomUUID(),new PortalAdminStore.ChangeRequest("m18.resultsReleaseHours",24,"Clinic agreed 24 h"));
  assertEquals(201,req.status());
  assertNotNull(setting(who(B),"m18.resultsReleaseHours").get("pending"));
  assertEquals("independent_checker_required",
   code(()->store.approve(who(A),UUID.randomUUID(),rid(req),new PortalAdminStore.Decision(1,null))));
  var ok=store.approve(who(B),UUID.randomUUID(),rid(req),new PortalAdminStore.Decision(1,null));
  assertEquals("APPLIED",body(ok).get("status"));
  var s=setting(who(A),"m18.resultsReleaseHours");
  assertEquals(24L,((Number)s.get("value")).longValue());
  assertEquals("CHANGED",s.get("source"));
  assertNull(s.get("pending"));
 }

 @Test void databaseRefusesSelfApprovalEvenWithoutJava(){
  var req=store.requestChange(who(A),UUID.randomUUID(),new PortalAdminStore.ChangeRequest("m18.portalOpen",false,"Maintenance week"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_portal.setting_changes SET status='APPLIED',"+
   "decided_by=requested_by,decided_at=now(),version=version+1 WHERE id=?",rid(req)));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_portal.setting_changes WHERE id=?",rid(req)));
 }

 /** Nothing decided by the hospital: the shipped rule holds, and the runtime login cannot forge the stamp on any setting. */
 @Test void aForgedStampOpensNothingWhileTheHospitalHasDecidedNothing(){
  var req=store.requestChange(who(A),UUID.randomUUID(),new PortalAdminStore.ChangeRequest("m18.portalOpen",false,"Maintenance week"));
  var e=assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_portal.setting_changes SET status='APPLIED',single_person_allowed=true,"+
   "decided_by=requested_by,decided_at=now(),version=version+1 WHERE id=?",rid(req)));
  assertTrue(String.valueOf(e.getMostSpecificCause().getMessage()).contains("setting_changes_other_person_decides"));
  // Decided by another person with the same forged value: accepted, and the row says that two people were asked for.
  assertEquals(1,admin.update("UPDATE medicuria_portal.setting_changes SET status='APPLIED',single_person_allowed=true,"+
   "decided_by=?,decided_at=now(),version=version+1 WHERE id=?",B,rid(req)));
  assertEquals(false,admin.queryForObject("SELECT single_person_allowed FROM medicuria_portal.setting_changes WHERE id=?",Boolean.class,rid(req)));
 }

 /** m18.settingsSecondPerson: switched off by two people, then one person decides at once; switching the rule itself always takes two. */
 @Test void onePersonDecidesOnlyWhereTheHospitalSaysSo_andNeverTheRuleItself(){
  assertEquals(Boolean.TRUE,setting(who(A),"m18.portalOpen").get("secondPerson"));
  var off=store.requestChange(who(A),UUID.randomUUID(),new PortalAdminStore.ChangeRequest("m18.settingsSecondPerson",false,"One administrator only"));
  assertEquals("independent_checker_required",code(()->store.approve(who(A),UUID.randomUUID(),rid(off),new PortalAdminStore.Decision(1,null))));
  store.approve(who(B),UUID.randomUUID(),rid(off),new PortalAdminStore.Decision(1,null));
  assertEquals(Boolean.FALSE,setting(who(A),"m18.portalOpen").get("secondPerson"));
  var alone=store.requestChange(who(A),UUID.randomUUID(),new PortalAdminStore.ChangeRequest("m18.portalOpen",false,"Maintenance week"));
  assertEquals("APPLIED",body(alone).get("status"));
  assertEquals(false,setting(who(A),"m18.portalOpen").get("value"));
  assertEquals(2L,admin.queryForObject("SELECT count(*) FROM medicuria_portal.audit_events WHERE aggregate_id=?",Long.class,rid(alone)));
  assertEquals(true,admin.queryForObject("SELECT single_person_allowed FROM medicuria_portal.setting_changes WHERE id=?",Boolean.class,rid(alone)));
  var on=store.requestChange(who(A),UUID.randomUUID(),new PortalAdminStore.ChangeRequest("m18.settingsSecondPerson",true,"Two again"));
  assertEquals("PENDING",body(on).get("status"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_portal.setting_changes SET status='APPLIED',single_person_allowed=true,"+
   "decided_by=requested_by,decided_at=now(),version=version+1 WHERE id=?",rid(on)));
 }

 /** The two rules about a second person for access and for results: never changed by one person, not even where one person may change the other settings. */
 @Test void theRulesOnASecondPersonAlwaysTakeTwoPeople(){
  var off=store.requestChange(who(A),UUID.randomUUID(),new PortalAdminStore.ChangeRequest("m18.settingsSecondPerson",false,"One administrator only"));
  store.approve(who(B),UUID.randomUUID(),rid(off),new PortalAdminStore.Decision(1,null));
  for(String key:List.of("m18.accessSecondPerson","m18.resultsSecondPerson")){
   assertEquals(true,setting(who(A),key).get("value"));assertEquals(true,setting(who(A),key).get("secondPerson"));
   assertEquals("invalid_reason",code(()->new PortalAdminStore.ChangeRequest(key,false,"")));
   var ask=store.requestChange(who(A),UUID.randomUUID(),new PortalAdminStore.ChangeRequest(key,false,"One records officer"));
   assertEquals("PENDING",body(ask).get("status"));
   assertEquals("independent_checker_required",code(()->store.approve(who(A),UUID.randomUUID(),rid(ask),new PortalAdminStore.Decision(1,null))));
   assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_portal.setting_changes SET status='APPLIED',single_person_allowed=true,"+
    "decided_by=requested_by,decided_at=now(),version=version+1 WHERE id=?",rid(ask)));
   store.approve(who(B),UUID.randomUUID(),rid(ask),new PortalAdminStore.Decision(1,null));
   assertEquals(false,setting(who(A),key).get("value"));
  }
 }

 @Test void retryAfterLostReplyMakesNoDuplicate_andOnlyOnePendingPerSetting(){
  UUID key=UUID.randomUUID();
  var c=new PortalAdminStore.ChangeRequest("m18.patientAppointmentRequests",false,"Phone line only");
  var first=store.requestChange(who(A),key,c);
  var again=store.requestChange(who(A),key,c);
  assertEquals(rid(first),rid(again));
  assertEquals("duplicate_pending_change",code(()->store.requestChange(who(B),UUID.randomUUID(),c)));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_portal.audit_events WHERE aggregate_id=?",Long.class,rid(first)));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_portal.outbox WHERE aggregate_id=?",Long.class,rid(first)));
 }

 @Test void rejectNeedsReason_staleVersionAndDecidedChangeRefused(){
  var req=store.requestChange(who(A),UUID.randomUUID(),new PortalAdminStore.ChangeRequest("m18.portalOpen",false,"Close for audit"));
  assertEquals("invalid_reason",code(()->store.reject(who(B),UUID.randomUUID(),rid(req),new PortalAdminStore.Decision(1,null))));
  assertEquals("stale_version",code(()->store.reject(who(B),UUID.randomUUID(),rid(req),new PortalAdminStore.Decision(2,"Not now"))));
  assertEquals("REJECTED",body(store.reject(who(B),UUID.randomUUID(),rid(req),new PortalAdminStore.Decision(1,"Not agreed"))).get("status"));
  assertEquals("change_not_pending",code(()->store.approve(who(B),UUID.randomUUID(),rid(req),new PortalAdminStore.Decision(2,null))));
  assertEquals(true,setting(who(A),"m18.portalOpen").get("value"));
 }

 @Test void wrongRoleAndOtherFacilityRefused(){
  assertEquals("permission_denied",code(()->store.settings(reader(A))));
  assertEquals("permission_denied",code(()->store.recordStep(reader(A),UUID.randomUUID(),
   new PortalAdminStore.StepRecord("SERVER_CHECK","16 GB, 8 cores","DONE"))));
  var req=store.requestChange(who(A),UUID.randomUUID(),new PortalAdminStore.ChangeRequest("m18.portalOpen",false,"Close for audit"));
  assertEquals("not_found",code(()->store.approve(elsewhere(B),UUID.randomUUID(),rid(req),new PortalAdminStore.Decision(1,null))));
  assertNull(store.settings(elsewhere(B)).get(0).get("pending"));
 }

 @Test void invalidValuesRefused(){
  assertEquals("invalid_setting_value",code(()->new PortalAdminStore.ChangeRequest("m18.resultsReleaseHours",-1,"x y z")));
  assertEquals("invalid_setting_value",code(()->new PortalAdminStore.ChangeRequest("m18.resultsReleaseHours",721,"x y z")));
  assertEquals("invalid_setting_value",code(()->new PortalAdminStore.ChangeRequest("m18.portalOpen","yes","x y z")));
  assertEquals("unknown_setting",code(()->new PortalAdminStore.ChangeRequest("m18.other",true,"x y z")));
 }

 @Test void installerStepsAreAppendOnly_andTheLatestRecordWins(){
  var steps=store.steps(who(A));
  assertEquals(PortalAdminStore.STEPS.size(),steps.size());
  assertTrue(steps.stream().allMatch(s->"NOT_RECORDED".equals(s.get("state"))));
  var first=store.recordStep(who(A),UUID.randomUUID(),new PortalAdminStore.StepRecord("RESTORE_TEST","Backup of 18 Dec restored","FAILED"));
  store.recordStep(who(A),UUID.randomUUID(),new PortalAdminStore.StepRecord("RESTORE_TEST","Backup of 19 Dec restored","DONE"));
  var restore=store.steps(who(A)).stream().filter(s->"RESTORE_TEST".equals(s.get("stepCode"))).findFirst().orElseThrow();
  assertEquals("DONE",restore.get("state"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_portal.installer_steps SET state='DONE' WHERE id=?",rid(first)));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_portal.installer_steps WHERE id=?",rid(first)));
  assertEquals("unknown_step",code(()->new PortalAdminStore.StepRecord("PAINT","x","DONE")));
 }
 /** The change history shows the question and the approval with the value before, and never the changes of another hospital. */
 @Test @SuppressWarnings("unchecked") void settingHistoryTellsWhoAskedAndWhoApprovedInThisHospitalOnly(){
  // One data source for both: the store opens the transaction and names the hospital in it, the history reads on the same connection.
  var runtime=ds("medicuria_portal_runtime","m18-ci-only");var jdbc=new JdbcTemplate(runtime);var json=JsonMapper.builder().build();
  var history=new SettingHistory(new PortalStore(jdbc,json,new DataSourceTransactionManager(runtime),Clock.systemUTC(),"medicuria_portal_runtime"),jdbc,json);
  for(int hours:List.of(24,48)){
   var asked=store.requestChange(who(A),UUID.randomUUID(),new PortalAdminStore.ChangeRequest("m18.resultsReleaseHours",hours,"Release after "+hours+" hours"));
   store.approve(who(B),UUID.randomUUID(),rid(asked),new PortalAdminStore.Decision(1,null));
  }
  var items=(List<Map<String,Object>>)history.list(who(A),null,null,null,0,50).get("items");
  assertEquals(List.of("APPROVED","PROPOSED","APPROVED","PROPOSED"),items.stream().map(x->x.get("step")).toList());
  assertEquals(List.of(B.toString(),A.toString(),B.toString(),A.toString()),items.stream().map(x->x.get("actorId")).toList());
  var last=items.getFirst();
  assertEquals("m18.resultsReleaseHours",last.get("key"));assertEquals("Release after 48 hours",last.get("reason"));
  assertEquals(24L,((Number)last.get("previousValue")).longValue());assertEquals(48L,((Number)last.get("value")).longValue());
  assertNull(items.get(3).get("previousValue"),"before the first change the value of the installation was in force");
  assertEquals(2,((List<?>)history.list(who(A),null,null,B,0,50).get("items")).size());
  assertEquals(List.of(),history.list(elsewhere(A),null,null,null,0,50).get("items"),"another hospital sees nothing");
  assertEquals("permission_denied",code(()->history.list(reader(A),null,null,null,0,50)));
 }
}
