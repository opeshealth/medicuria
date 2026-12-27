package org.medicuria.portal;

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
import static org.medicuria.portal.Rules.*;

/** Real PostgreSQL integration; synthetic ids only. No patient, identity or institutional proof is used. */
class PortalPgIntegrationTest {
 private static final UUID CELL=UUID.fromString("18000000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("18000000-0000-4000-8000-000000000002");
 private static final UUID PATIENT=UUID.fromString("18000000-0000-4000-8000-000000000003");
 private static final UUID CAREGIVER=UUID.fromString("18000000-0000-4000-8000-000000000004");
 private static final UUID A=UUID.fromString("18000000-0000-4000-8000-0000000000a1");
 private static final UUID B=UUID.fromString("18000000-0000-4000-8000-0000000000a2");
 private static final UUID C=UUID.fromString("18000000-0000-4000-8000-0000000000a3");
 private JdbcTemplate admin;
 private PortalStore store;
 private DriverManagerDataSource runtime;
 private static final Set<String> ALL=PERMISSIONS;
 private DriverManagerDataSource ds(String user,String pass){
  return new DriverManagerDataSource(System.getenv("MEDICURIA_PORTAL_TEST_JDBC_URL"),user,pass);
 }
 private static UUID key(){return UUID.randomUUID();}
 private Actor who(UUID id){return new Actor(id,CELL,FAC,ALL);}
 @SuppressWarnings("unchecked")
 private static Map<String,Object> body(PortalStore.Reply r){return (Map<String,Object>)r.body();}
 private static UUID rid(PortalStore.Reply r){return UUID.fromString((String)body(r).get("id"));}
 private static long ver(PortalStore.Reply r){return ((Number)body(r).get("version")).longValue();}
 private static String code(Runnable r){return assertThrows(Problem.class,r::run).getMessage();}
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
     "V112__m18_portal_rls_grants.sql","V319__m18_portal_settings_installer_steps.sql","V562__m18_deceased_patient_closes_access.sql",
     "V1572__m18_one_person_opens_an_account.sql","V1573__m18_portal_settings_by_one_person_is_a_setting.sql",
     "V1574__m18_result_and_correction_by_one_person_is_a_setting.sql","V1575__m18_access_by_one_person_is_a_setting.sql"})s.execute(Files.readString(Path.of("db","migration",f)));
  }
  runtime=ds("medicuria_portal_runtime","m18-ci-only");
  store=storeAt(Clock.systemUTC());
 }
 private PortalStore storeAt(Clock clock){
  var s=new PortalStore(new JdbcTemplate(runtime),JsonMapper.builder().build(),
   new DataSourceTransactionManager(runtime),clock,"medicuria_portal_runtime");
  s.releaseConsentSource((c,f,p)->{}); // M32 consent granted for these synthetic releases
  return s;
 }
 private UUID activeAccount(UUID subject){
  var inv=store.invite(who(A),key(),new Invite(subject));
  var ver=store.verifyAccount(who(B),key(),rid(inv),new Verification(1,"IDENTITY-EVIDENCE-"+subject));
  var act=store.activateAccount(who(C),key(),rid(inv),new Version(ver(ver)));
  assertEquals("ACTIVE",body(act).get("status"));
  return rid(inv);
 }
 private void configureDefaults(){
  store.configure(who(A),key(),new ConfigValue("RELATIONSHIP","TEST_RELATIONSHIP",true));
  store.configure(who(A),key(),new ConfigValue("SCOPE","TEST_SCOPE_ONE",true));
  store.configure(who(A),key(),new ConfigValue("SCOPE","TEST_SCOPE_TWO",true));
 }
 private ProxyDraft draft(UUID proxyAccount,Instant from,Instant until,List<String> scopes){
  return new ProxyDraft(PATIENT,proxyAccount,"TEST_RELATIONSHIP",scopes,"RELATIONSHIP-EVIDENCE-1",from,until);
 }
 private UUID activeGrant(UUID proxyAccount,List<String> scopes){
  var g=store.createGrant(who(A),key(),draft(proxyAccount,Instant.now().minusSeconds(60),
   Instant.now().plusSeconds(3600),scopes));
  var v=store.verifyGrant(who(B),key(),rid(g),new Verification(1,"VERIFICATION-REF-1"));
  var a=store.activateGrant(who(C),key(),rid(g),new Version(ver(v)));
  assertEquals("ACTIVE",body(a).get("status"));
  return rid(g);
 }

 /** The hospital's own choice, as an approved change leaves it. */
 private void onePerson(boolean value){decided("m18.onePersonOpensAccount",value);}
 private void decided(String setting,boolean value){
  admin.update("INSERT INTO medicuria_portal.setting_changes(id,cell_id,facility_id,setting_key,value_json,reason,status,requested_by,decided_by,decided_at) "+
   "VALUES(?,?,?,?,?::jsonb,'Decided by the hospital','APPLIED',?,?,clock_timestamp())",UUID.randomUUID(),CELL,FAC,setting,String.valueOf(value),A,B);
 }
 @Test void oneRecordsOfficerOpensAnAccountButNeverWithoutTheIdentityCheck(){
  UUID id=rid(store.invite(who(A),key(),new Invite(PATIENT)));
  assertEquals("invalid_transition",code(()->store.activateAccount(who(A),key(),id,new Version(1))));
  assertEquals("invalid_reference",code(()->new Verification(1,"")));
  store.verifyAccount(who(A),key(),id,new Verification(1,"IDENTITY-EVIDENCE-X"));
  assertEquals("ACTIVE",body(store.activateAccount(who(A),key(),id,new Version(2))).get("status"));
  assertEquals(3L,admin.queryForObject("SELECT count(*) FROM medicuria_portal.audit_events WHERE aggregate_id=? AND actor_id=?",Long.class,id,A));
 }
 @Test void theDatabaseKeepsTheHospitalsChoiceWhateverTheServiceSends(){
  UUID id=rid(store.invite(who(A),key(),new Invite(PATIENT)));
  onePerson(false);
  assertEquals(Map.of("onePerson",false,"onePersonDecidesAccess",false,"onePersonAnswers",false),store.openingRule(who(A)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_portal.accounts SET status='VERIFIED',verified_by=inviter_id,"+
   "identity_evidence_ref='IDENTITY-X',verify_alone_allowed=true,version=version+1 WHERE id=?",id));
  // Checked by one person while that was allowed, opened by another after it was switched off: the earlier step stays valid.
  onePerson(true);store.verifyAccount(who(A),key(),id,new Verification(1,"IDENTITY-EVIDENCE-X"));onePerson(false);
  assertEquals("independent_checker_required",code(()->store.activateAccount(who(A),key(),id,new Version(2))));
  assertEquals("ACTIVE",body(store.activateAccount(who(B),key(),id,new Version(2))).get("status"));
 }

 /** A hospital that wants three different people. */
 @Test void accountLifecycleEnforcesIndependenceAndOneOpenAccount(){
  onePerson(false);
  var inv=store.invite(who(A),key(),new Invite(PATIENT));UUID id=rid(inv);
  assertEquals("INVITED",body(inv).get("status"));
  assertEquals("duplicate_open_account",code(()->store.invite(who(A),key(),new Invite(PATIENT))));
  assertEquals("independent_checker_required",
   code(()->store.verifyAccount(who(A),key(),id,new Verification(1,"IDENTITY-EVIDENCE-X"))));
  assertEquals("invalid_transition",code(()->store.activateAccount(who(C),key(),id,new Version(1))));
  var ver=store.verifyAccount(who(B),key(),id,new Verification(1,"IDENTITY-EVIDENCE-X"));
  assertEquals("independent_checker_required",code(()->store.activateAccount(who(B),key(),id,new Version(2))));
  assertEquals("stale_version",code(()->store.activateAccount(who(C),key(),id,new Version(1))));
  var act=store.activateAccount(who(C),key(),id,new Version(2));
  var sus=store.suspendAccount(who(A),key(),id,new Reasoned(ver(act),"POLICY_REVIEW"));
  assertEquals("SUSPENDED",body(sus).get("status"));
  assertEquals("independent_checker_required",code(()->store.reinstateAccount(who(A),key(),id,new Version(4))));
  var back=store.reinstateAccount(who(B),key(),id,new Version(4));
  assertEquals("ACTIVE",body(back).get("status"));
  var closed=store.closeAccount(who(A),key(),id,new Reasoned(ver(back),"PATIENT_REQUEST"));
  assertEquals("CLOSED",body(closed).get("status"));
  assertEquals("invalid_transition",code(()->store.reinstateAccount(who(B),key(),id,new Version(6))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_portal.accounts SET status='ACTIVE' WHERE id=?",id));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_portal.accounts SET subject_ref=? WHERE id=?",UUID.randomUUID(),id));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_portal.accounts WHERE id=?",id));
 }

 @Test void relationshipsAndScopesShipEmptyAndFailClosed(){
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_portal.config_values",Integer.class));
  UUID proxy=activeAccount(CAREGIVER);
  assertEquals("relationship_not_configured",code(()->store.createGrant(who(A),key(),
   draft(proxy,Instant.now().minusSeconds(5),Instant.now().plusSeconds(600),List.of("TEST_SCOPE_ONE")))));
  store.configure(who(A),key(),new ConfigValue("RELATIONSHIP","TEST_RELATIONSHIP",true));
  assertEquals("scope_not_configured",code(()->store.createGrant(who(A),key(),
   draft(proxy,Instant.now().minusSeconds(5),Instant.now().plusSeconds(600),List.of("TEST_SCOPE_ONE")))));
  assertEquals("permission_denied",code(()->store.configure(
   new Actor(A,CELL,FAC,Set.of("m18:read")),key(),new ConfigValue("SCOPE","X_SCOPE",true))));
 }

 @Test void proxyGrantNeedsIndependentVerifierAndApproverAndRevokes(){
  configureDefaults();
  UUID proxy=activeAccount(CAREGIVER);
  assertEquals("proxy_self_denied",code(()->store.createGrant(who(A),key(),
   new ProxyDraft(CAREGIVER,proxy,"TEST_RELATIONSHIP",List.of("TEST_SCOPE_ONE"),"EVIDENCE-REF",
    Instant.now().minusSeconds(5),Instant.now().plusSeconds(60)))));
  var g=store.createGrant(who(A),key(),draft(proxy,Instant.now().minusSeconds(5),Instant.now().plusSeconds(600),
   List.of("TEST_SCOPE_ONE")));UUID id=rid(g);
  assertEquals("independent_checker_required",code(()->store.verifyGrant(who(A),key(),id,new Verification(1,"VERIFICATION-REF"))));
  var v=store.verifyGrant(who(B),key(),id,new Verification(1,"VERIFICATION-REF"));
  assertEquals("independent_checker_required",code(()->store.activateGrant(who(B),key(),id,new Version(2))));
  assertEquals("independent_checker_required",code(()->store.activateGrant(who(A),key(),id,new Version(2))));
  var act=store.activateGrant(who(C),key(),id,new Version(ver(v)));
  assertEquals("ACTIVE",body(act).get("status"));
  var rev=store.revokeGrant(who(A),key(),id,new Reasoned(ver(act),"EVIDENCE_WITHDRAWN"));
  assertEquals("REVOKED",body(rev).get("status"));
  assertEquals("invalid_transition",code(()->store.activateGrant(who(C),key(),id,new Version(4))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_portal.proxy_grants SET scopes='{OTHER_SCOPE}' WHERE id=?",id));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_portal.proxy_grants SET status='ACTIVE' WHERE id=?",id));
 }

 private long audited(UUID id,String action){
  return admin.queryForObject("SELECT count(*) FROM medicuria_portal.audit_events WHERE aggregate_id=? AND action=? AND actor_id=?",Long.class,id,action,A);
 }
 /** m18.accessSecondPerson off: one person reopens and gives family access, says it is not their own, and the audit names it. */
 @Test void onePersonDecidesAnAccessOnlyWhereTheHospitalSaysSo_andNeverTheirOwn(){
  configureDefaults();UUID proxy=activeAccount(CAREGIVER);long v=3;
  store.suspendAccount(who(A),key(),proxy,new Reasoned(v,"POLICY_REVIEW"));
  assertEquals("independent_checker_required",code(()->store.reinstateAccount(who(A),key(),proxy,new Version(4,true))));
  // Nothing decided, or a forged stamp: the database keeps two people.
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_portal.accounts SET status='ACTIVE',reinstated_by=suspended_by,reinstated_after=?,"+
   "reinstate_single_person_allowed=true,reinstate_not_own=true,suspended_by=NULL,suspend_reason=NULL,version=version+1 WHERE id=?",B,proxy));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_portal.accounts SET status='ACTIVE',suspended_by=NULL,suspend_reason=NULL,version=version+1 WHERE id=?",proxy));
  decided("m18.accessSecondPerson",false);
  assertEquals("own_access_statement_required",code(()->store.reinstateAccount(who(A),key(),proxy,new Version(4))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_portal.accounts SET status='ACTIVE',reinstated_by=suspended_by,"+
   "suspended_by=NULL,suspend_reason=NULL,version=version+1 WHERE id=?",proxy),"alone without the statement");
  for(UUID own:List.of(proxy,CAREGIVER)){
   assertEquals("own_access_denied",code(()->store.reinstateAccount(who(own),key(),proxy,new Version(4,true))));
   assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_portal.accounts SET status='ACTIVE',reinstated_by=?,reinstate_not_own=true,"+
    "suspended_by=NULL,suspend_reason=NULL,version=version+1 WHERE id=?",own,proxy));
  }
  assertEquals("ACTIVE",body(store.reinstateAccount(who(A),key(),proxy,new Version(4,true))).get("status"));
  assertEquals(1L,audited(proxy,"ACCOUNT_REINSTATE_ONE_PERSON"));

  UUID g=rid(store.createGrant(who(A),key(),draft(proxy,Instant.now().minusSeconds(5),Instant.now().plusSeconds(600),List.of("TEST_SCOPE_ONE"))));
  assertEquals("own_access_statement_required",code(()->store.verifyGrant(who(A),key(),g,new Verification(1,"VERIFICATION-REF"))));
  for(UUID own:List.of(PATIENT,proxy,CAREGIVER))
   assertEquals("own_access_denied",code(()->store.verifyGrant(who(own),key(),g,new Verification(1,"VERIFICATION-REF",true))));
  store.verifyGrant(who(A),key(),g,new Verification(1,"VERIFICATION-REF",true));
  // Two people again: the step already done stays valid, the next one needs somebody else.
  decided("m18.accessSecondPerson",true);
  assertEquals("independent_checker_required",code(()->store.activateGrant(who(A),key(),g,new Version(2,true))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_portal.proxy_grants SET status='ACTIVE',activated_by=creator_id,"+
   "activate_single_person_allowed=true,activate_not_own=true,version=version+1 WHERE id=?",g));
  decided("m18.accessSecondPerson",false);
  assertEquals("ACTIVE",body(store.activateGrant(who(A),key(),g,new Version(2,true))).get("status"));
  assertEquals(1L,audited(g,"PROXY_VERIFY_ONE_PERSON"));assertEquals(1L,audited(g,"PROXY_ACTIVATE_ONE_PERSON"));
 }
 /** m18.resultsSecondPerson: results and corrections (V1574). */
 @Test void onePersonAnswersThePatientOnlyWhereTheHospitalSaysSo(){
  UUID rel=rid(store.requestRelease(who(A),key(),new ReleaseRequest(PATIENT,"RESULT-LAB-9")));
  UUID cor=rid(store.openCorrection(who(A),key(),new CorrectionRequest(PATIENT,"RECORD-ALLERGY-1","STATEMENT-REF-1")));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_portal.result_releases SET status='RELEASED',released_by=requested_by,"+
   "single_person_allowed=true,version=version+1 WHERE id=?",rel));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_portal.correction_requests SET status='ACCEPTED',resolved_by=opened_by,"+
   "resolution_code='REVIEWED',resolved_at=now(),single_person_allowed=true,version=version+1 WHERE id=?",cor));
  decided("m18.resultsSecondPerson",false);
  assertEquals("RELEASED",body(store.approveRelease(who(A),key(),rel,new Version(1))).get("status"));
  assertEquals("ACCEPTED",body(store.resolveCorrection(who(A),key(),cor,new Resolution(1,true,"RESOLVED_BY_REVIEW"))).get("status"));
  assertEquals(1L,audited(rel,"RELEASE_ONE_PERSON"));assertEquals(1L,audited(cor,"ACCEPT_ONE_PERSON"));
 }

 @Test void accessDecisionIsTimeOfUseScopedAndReleaseGated(){
  configureDefaults();
  UUID own=activeAccount(PATIENT);
  UUID proxy=activeAccount(CAREGIVER);
  Actor eval=who(A);
  // self access
  assertEquals(true,store.evaluate(eval,own,PATIENT,"TEST_SCOPE_ONE",null).get("allowed"));
  // proxy without a grant
  assertEquals("NO_LIVE_PROXY_GRANT",store.evaluate(eval,proxy,PATIENT,"TEST_SCOPE_ONE",null).get("reason"));
  UUID grant=activeGrant(proxy,List.of("TEST_SCOPE_ONE"));
  assertEquals(true,store.evaluate(eval,proxy,PATIENT,"TEST_SCOPE_ONE",null).get("allowed"));
  assertEquals("SCOPE_NOT_GRANTED",store.evaluate(eval,proxy,PATIENT,"TEST_SCOPE_TWO",null).get("reason"));
  // other subject is never reachable through this grant
  assertEquals("NO_LIVE_PROXY_GRANT",store.evaluate(eval,proxy,UUID.randomUUID(),"TEST_SCOPE_ONE",null).get("reason"));
  // unreleased results stay inaccessible, released ones become reachable, withdrawn ones close again
  assertEquals("RESULT_NOT_RELEASED",store.evaluate(eval,proxy,PATIENT,"TEST_SCOPE_ONE","RESULT-LAB-1").get("reason"));
  // M32 consent: refused when not given, refused (fail closed) when the check cannot be done; nothing is written either way.
  var gated=storeAt(Clock.systemUTC());
  gated.releaseConsentSource((c,f,p)->{throw new Rules.Problem("consent_not_given");});
  assertEquals("consent_not_given",code(()->gated.requestRelease(who(A),key(),new ReleaseRequest(PATIENT,"RESULT-LAB-1"))));
  gated.releaseConsentSource(PatientPorts.ReleaseConsentSource.UNAVAILABLE);
  assertEquals("consent_check_unavailable",code(()->gated.requestRelease(who(A),key(),new ReleaseRequest(PATIENT,"RESULT-LAB-1"))));
  var rel=store.requestRelease(who(A),key(),new ReleaseRequest(PATIENT,"RESULT-LAB-1"));
  assertEquals("duplicate_release",code(()->store.requestRelease(who(A),key(),new ReleaseRequest(PATIENT,"RESULT-LAB-1"))));
  assertEquals("RESULT_NOT_RELEASED",store.evaluate(eval,proxy,PATIENT,"TEST_SCOPE_ONE","RESULT-LAB-1").get("reason"));
  assertEquals("independent_checker_required",code(()->store.approveRelease(who(A),key(),rid(rel),new Version(1))));
  var released=store.approveRelease(who(B),key(),rid(rel),new Version(1));
  assertEquals(true,store.evaluate(eval,proxy,PATIENT,"TEST_SCOPE_ONE","RESULT-LAB-1").get("allowed"));
  var withdrawn=store.withdrawRelease(who(B),key(),rid(rel),new Reasoned(ver(released),"RELEASED_IN_ERROR"));
  assertEquals("WITHDRAWN",body(withdrawn).get("status"));
  assertEquals("RESULT_NOT_RELEASED",store.evaluate(eval,proxy,PATIENT,"TEST_SCOPE_ONE","RESULT-LAB-1").get("reason"));
  // expired grant: same data, later clock
  var later=storeAt(Clock.fixed(Instant.now().plusSeconds(7200),ZoneOffset.UTC));
  assertEquals("NO_LIVE_PROXY_GRANT",later.evaluate(eval,proxy,PATIENT,"TEST_SCOPE_ONE",null).get("reason"));
  // deactivated scope removes access even for a live grant
  store.configure(who(A),key(),new ConfigValue("SCOPE","TEST_SCOPE_ONE",false));
  assertEquals("SCOPE_NOT_CONFIGURED",store.evaluate(eval,proxy,PATIENT,"TEST_SCOPE_ONE",null).get("reason"));
  store.configure(who(A),key(),new ConfigValue("SCOPE","TEST_SCOPE_ONE",true));
  assertEquals(true,store.evaluate(eval,proxy,PATIENT,"TEST_SCOPE_ONE",null).get("allowed"));
  // suspending the proxy account removes access immediately
  var acc=admin.queryForMap("SELECT version FROM medicuria_portal.accounts WHERE id=?",proxy);
  store.suspendAccount(who(A),key(),proxy,new Reasoned(((Number)acc.get("version")).longValue(),"POLICY_REVIEW"));
  assertEquals("ACCOUNT_NOT_ACTIVE",store.evaluate(eval,proxy,PATIENT,"TEST_SCOPE_ONE",null).get("reason"));
  // revoked grant (after reinstating the account) denies
  var acc2=admin.queryForMap("SELECT version FROM medicuria_portal.accounts WHERE id=?",proxy);
  store.reinstateAccount(who(B),key(),proxy,new Version(((Number)acc2.get("version")).longValue()));
  assertEquals(true,store.evaluate(eval,proxy,PATIENT,"TEST_SCOPE_ONE",null).get("allowed"));
  var gv=((Number)admin.queryForMap("SELECT version FROM medicuria_portal.proxy_grants WHERE id=?",grant).get("version")).longValue();
  store.revokeGrant(who(A),key(),grant,new Reasoned(gv,"EVIDENCE_WITHDRAWN"));
  assertEquals("NO_LIVE_PROXY_GRANT",store.evaluate(eval,proxy,PATIENT,"TEST_SCOPE_ONE",null).get("reason"));
  assertEquals("ACCOUNT_NOT_FOUND",store.evaluate(eval,UUID.randomUUID(),PATIENT,"TEST_SCOPE_ONE",null).get("reason"));
  assertEquals("permission_denied",code(()->store.evaluate(new Actor(A,CELL,FAC,Set.of("m18:read")),
   proxy,PATIENT,"TEST_SCOPE_ONE",null)));
 }

 @Test void correctionRequestsNeedIndependentHumanResolution(){
  var open=store.openCorrection(who(A),key(),new CorrectionRequest(PATIENT,"RECORD-ALLERGY-1","STATEMENT-REF-1"));
  UUID id=rid(open);
  assertEquals("independent_checker_required",code(()->store.resolveCorrection(who(A),key(),id,new Resolution(1,true,"RESOLVED_BY_REVIEW"))));
  var done=store.resolveCorrection(who(B),key(),id,new Resolution(1,false,"INSUFFICIENT_BASIS"));
  assertEquals("DECLINED",body(done).get("status"));
  assertEquals("invalid_transition",code(()->store.resolveCorrection(who(C),key(),id,new Resolution(2,true,"RESOLVED_BY_REVIEW"))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_portal.correction_requests SET status='OPEN' WHERE id=?",id));
 }

 @Test void idempotencyScopeIsolationAuditAndRlsHold(){
  UUID k=key();var inv=new Invite(PATIENT);
  var first=store.invite(who(A),k,inv);var again=store.invite(who(A),k,inv);
  assertEquals(first.status(),again.status());
  assertEquals(rid(first),rid(again));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_portal.accounts",Integer.class));
  assertEquals("idempotency_collision",code(()->store.invite(who(A),k,new Invite(UUID.randomUUID()))));
  assertEquals("idempotency_key_required",code(()->store.invite(who(A),null,inv)));
  // other facility sees nothing and cannot touch the account
  Actor other=new Actor(A,CELL,UUID.randomUUID(),ALL);
  assertEquals(0,store.listing(other,"accounts",25).size());
  assertEquals("not_found",code(()->store.verifyAccount(new Actor(B,CELL,other.facility(),ALL),key(),rid(first),
   new Verification(1,"IDENTITY-EVIDENCE"))));
  assertEquals(1,store.listing(who(A),"accounts",25).size());
  assertEquals("permission_denied",code(()->store.listing(new Actor(A,CELL,FAC,Set.of("m18:account_invite")),"accounts",5)));
  // Whoever changes the portal settings reads that list, and no list that names a patient.
  assertNotNull(store.listing(new Actor(A,CELL,FAC,Set.of("m18:config_manage")),"config_values",50));
  assertEquals("permission_denied",code(()->store.listing(new Actor(A,CELL,FAC,Set.of("m18:config_manage")),"accounts",5)));
  // audit + outbox written in the same transaction as the mutation, and immutable
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_portal.audit_events",Integer.class));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_portal.outbox",Integer.class));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_portal.audit_events SET action='REWRITE'"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_portal.audit_events"));
  // runtime role cannot delete or bypass RLS
  var rt=new JdbcTemplate(runtime);
  assertThrows(DataAccessException.class,()->rt.update("DELETE FROM medicuria_portal.accounts"));
  assertEquals(0,rt.queryForObject("SELECT count(*) FROM medicuria_portal.accounts",Integer.class));
  assertEquals(11,admin.queryForObject("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace "+
   "WHERE n.nspname='medicuria_portal' AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity",Integer.class));
  assertEquals(11,admin.queryForObject("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace "+
   "WHERE n.nspname='medicuria_portal' AND c.relkind='r'",Integer.class));
 }

 @Test void runtimeRoleMustBeRestricted(){
  admin.execute("ALTER ROLE medicuria_portal_runtime BYPASSRLS");
  try{
   assertEquals("db_role_denied",code(()->store.invite(who(A),key(),new Invite(PATIENT))));
  }finally{admin.execute("ALTER ROLE medicuria_portal_runtime NOBYPASSRLS");}
 }
}
