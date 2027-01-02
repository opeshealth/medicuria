package org.medicuria.content;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.content.Db.Reply;
import org.medicuria.content.GovernanceService.*;
import org.medicuria.content.domain.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/** Real PostgreSQL with the restricted runtime role. Every person, qualification and review here is a SYNTHETIC fixture and clears nothing. */
class GovernancePgIntegrationTest {
 static class MutableClock extends Clock {
  volatile Instant now=Instant.now();
  public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId z){return this;}public Instant instant(){return now;}
 }
 final MutableClock clock=new MutableClock();
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),authorId=UUID.randomUUID(),reviewerId=UUID.randomUUID(),registrarId=UUID.randomUUID();
 final String digest="a".repeat(64),changed="b".repeat(64);
 JdbcTemplate admin,runtime;GovernanceService svc;Actor author,reviewer,registrar;

 @BeforeEach void setUp()throws Exception{
  assumeTrue("1".equals(System.getenv("MEDICURIA_CONTENT_PG_TEST")),"set MEDICURIA_CONTENT_PG_TEST=1 with disposable PostgreSQL");
  String url=System.getenv("MEDICURIA_CONTENT_TEST_JDBC_URL");
  var ads=new DriverManagerDataSource(System.getenv().getOrDefault("MEDICURIA_CONTENT_TEST_ADMIN_JDBC_URL",url),System.getenv("MEDICURIA_CONTENT_TEST_ADMIN_USER"),System.getenv("MEDICURIA_CONTENT_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_content_runtime') THEN CREATE ROLE medicuria_content_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD 'm30-ci-only'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_content CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement()){
   for(String f:List.of("V001__m30_clinical_content.sql","V002__m30_retirement.sql","V004__m30_clinical_governance.sql","V562__m30_rule_package_approval_setting.sql","V563__m30_who_decides_clinical_governance_reviews.sql","V564__m30_clinical_content_second_person_is_a_setting.sql"))s.execute(Files.readString(Path.of("db","migration",f)));
  }
  var rds=new DriverManagerDataSource(url,"medicuria_content_runtime","m30-ci-only");runtime=new JdbcTemplate(rds);
  svc=new GovernanceService(new Db(runtime,JsonMapper.builder().build(),new DataSourceTransactionManager(rds),clock,"medicuria_content_runtime"));
  author=a(authorId,Perm.GOV_SUBMIT,Perm.GOV_READ,Perm.GOV_DECIDE,Perm.COMPETENCY_VERIFY);
  reviewer=a(reviewerId,Perm.GOV_DECIDE,Perm.GOV_READ,Perm.COMPETENCY_VERIFY);
  registrar=a(registrarId,Perm.COMPETENCY_VERIFY,Perm.GOV_READ,Perm.GOV_REVOKE);
 }
 Actor a(UUID id,String...p){return new Actor(id,cell,facility,Set.of(p));}
 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") static Map<String,Object> body(Reply r){return (Map<String,Object>)r.body();}
 static UUID id(Reply r){return UUID.fromString(String.valueOf(body(r).get("id")));}
 static String code(Runnable r){try{r.run();return "NO_ERROR";}catch(Violation v){return v.code();}}
 SubmissionRequest sub(String version,String d){return new SubmissionRequest("M12","reporting",version,d,"synthetic change","RISK-SYN-1",List.of("SYN-EVIDENCE-1"));}
 DecisionRequest dec(String d,boolean approve){return new DecisionRequest(d,approve,approve?"Synthetic condition":null,"synthetic rationale",List.of("SYN-EVIDENCE-2"),approve?30:0);}
 CompetencyRequest comp(UUID who,String module){return new CompetencyRequest(who,module,"Synthetic radiologist","SYN-REG-1","SYN-CERT-1",90);}
 @SuppressWarnings("unchecked") Map<String,Object> m12(){return ((List<Map<String,Object>>)svc.modules(registrar).get("items")).stream().filter(x->"M12".equals(x.get("moduleId"))).findFirst().orElseThrow();}

 @Test @SuppressWarnings("unchecked") void nothingIsApprovedByDefaultAndNoModuleIsOpened(){
  var all=svc.modules(registrar);
  assertEquals(14,((List<?>)all.get("items")).size());
  assertTrue(((List<Map<String,Object>>)all.get("items")).stream().allMatch(x->"NOT_SUBMITTED".equals(x.get("review"))));
  assertEquals(false,all.get("opensModuleGates"));
  for(String t:List.of("governance_competencies","governance_submissions","governance_decisions"))assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_content."+t,Integer.class));
  svc.submit(author,k(),sub("1.0",digest));assertEquals("WAITING",m12().get("review"));
 }
 @Test void aReviewNeedsACompetentIndependentPersonAndIsBoundToTheVersion(){
  UUID s=id(svc.submit(author,k(),sub("1.0",digest)));
  assertEquals("competency_required",code(()->svc.decide(reviewer,k(),s,dec(digest,true))));
  assertEquals("approver_must_be_independent",code(()->svc.confirmCompetency(reviewer,k(),comp(reviewerId,"M12"))));
  svc.confirmCompetency(registrar,k(),comp(reviewerId,"M11"));
  assertEquals("competency_required",code(()->svc.decide(reviewer,k(),s,dec(digest,true))),"another module");
  svc.confirmCompetency(author,k(),comp(reviewerId,"M12"));
  assertEquals("competency_required",code(()->svc.decide(reviewer,k(),s,dec(digest,true))),"confirmed by the author of the version");
  svc.confirmCompetency(registrar,k(),comp(reviewerId,"M12"));svc.confirmCompetency(registrar,k(),comp(authorId,"M12"));
  assertEquals("reviewer_must_be_independent",code(()->svc.decide(author,k(),s,dec(digest,true))));
  assertEquals("permission_denied",code(()->svc.decide(registrar,k(),s,dec(digest,true))));
  assertEquals("stale_version",code(()->svc.decide(reviewer,k(),s,dec(changed,true))));
  assertEquals("evidence_required",code(()->svc.decide(reviewer,k(),s,new DecisionRequest(digest,true,null,"x",List.of(),30))));
  assertEquals("invalid_validity",code(()->svc.decide(reviewer,k(),s,new DecisionRequest(digest,true,null,"x",List.of("e"),367))));
  assertEquals("module_not_governed",code(()->svc.submit(author,k(),new SubmissionRequest("M01","x","1",digest,"c","r",List.of("e")))));
  assertEquals("WAITING",m12().get("review"));
  UUID key=k();svc.decide(reviewer,key,s,dec(digest,true));svc.decide(reviewer,key,s,dec(digest,true));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_content.governance_decisions",Integer.class),"a repeated command records one decision");
  assertEquals("CURRENT",m12().get("review"));assertEquals(List.of("Synthetic condition"),m12().get("conditions"));
  // a material change starts without an approval, and the old version can no longer be decided
  UUID next=id(svc.submit(author,k(),sub("1.1",changed)));
  assertEquals("WAITING",m12().get("review"));assertEquals("1.1",m12().get("versionLabel"));
  assertEquals("invalid_transition",code(()->svc.decide(reviewer,k(),s,dec(digest,false))));
  svc.decide(reviewer,k(),next,dec(changed,false));assertEquals("REJECTED",m12().get("review"));
  assertTrue(admin.queryForObject("SELECT count(*) FROM medicuria_content.audit_events WHERE aggregate_type LIKE 'GOVERNANCE%'",Integer.class)>=7);
  assertEquals(admin.queryForObject("SELECT count(*) FROM medicuria_content.audit_events",Integer.class),admin.queryForObject("SELECT count(*) FROM medicuria_content.outbox",Integer.class));
 }
 /** V563: the hospital chooses who decides. The default is the medical director; the hospital director's right counts only when chosen. */
 @Test void theHospitalChoosesWhoDecidesAndNobodyChoosesThemselves(){
  Actor director=a(UUID.randomUUID(),Perm.GOV_READ,Perm.GOV_SETTINGS,Perm.COMPETENCY_VERIFY,Perm.GOV_DECIDE_DIRECTOR);
  Actor administrator=a(UUID.randomUUID(),Perm.GOV_READ,Perm.GOV_SETTINGS),medical=a(reviewerId,Perm.GOV_READ,Perm.GOV_DECIDE,Perm.GOV_REVOKE);
  UUID s=id(svc.submit(author,k(),sub("1.0",digest)));
  assertEquals("MEDICAL_DIRECTOR",svc.settings(administrator).get("governanceDecider"));
  assertEquals(true,svc.settings(medical).get("mayDecide"));assertEquals(false,svc.settings(director).get("mayDecide"));
  // The page offers only the steps the service accepts from this person.
  assertEquals(false,svc.settings(medical).get("mayConfirmCompetency"));assertEquals(true,svc.settings(director).get("mayConfirmCompetency"));
  assertEquals(true,svc.settings(medical).get("mayRevokeDecision"));assertEquals(false,svc.settings(director).get("mayRevokeDecision"));
  assertEquals(false,svc.settings(administrator).get("maySubmit"));assertEquals(true,svc.settings(administrator).get("mayChangeSettings"));
  assertEquals(false,svc.settings(medical).get("mayChangeSettings"));
  assertEquals("decider_other_job",code(()->svc.decide(director,k(),s,dec(digest,true))));
  assertEquals("permission_denied",code(()->svc.confirmCompetency(medical,k(),comp(director.id(),"M12"))),"only where the director decides");
  assertEquals("own_access_forbidden",code(()->svc.putSettings(director,k(),new SettingsRequest(365,100,0,null,"EITHER"))));
  assertEquals("invalid_governance_decider",code(()->svc.putSettings(administrator,k(),new SettingsRequest(365,100,0,null,"NURSE"))));
  svc.putSettings(administrator,k(),new SettingsRequest(365,100,0,null,"HOSPITAL_DIRECTOR"));
  svc.putSettings(administrator,k(),new SettingsRequest(365,90,1,null));
  assertEquals("HOSPITAL_DIRECTOR",svc.settings(administrator).get("governanceDecider"),"a caller that does not send it keeps it");
  assertEquals("decider_other_job",code(()->svc.decide(medical,k(),s,dec(digest,true))));
  assertEquals("approver_must_be_independent",code(()->svc.confirmCompetency(director,k(),comp(director.id(),"M12"))));
  assertEquals(true,svc.settings(medical).get("mayConfirmCompetency"));assertEquals(true,svc.settings(director).get("mayRevokeDecision"));
  svc.confirmCompetency(medical,k(),comp(director.id(),"M12"));
  svc.decide(director,k(),s,dec(digest,true));
  assertEquals("HOSPITAL_DIRECTOR",admin.queryForObject("SELECT decided_as FROM medicuria_content.governance_decisions",String.class));
  // The database refuses a decision made for the job that was not chosen, whatever the service says.
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_content.governance_decisions(id,cell_id,facility_id,submission_id,competency_id,material_digest,reviewer_id,decision,rationale,evidence_refs,decided_at,decided_as)"
   +" SELECT gen_random_uuid(),cell_id,facility_id,submission_id,competency_id,material_digest,reviewer_id,'REJECT',rationale,evidence_refs,decided_at,'MEDICAL_DIRECTOR' FROM medicuria_content.governance_decisions"));
 }
 @Test void expiryRevocationAndALostCompetencyEndAnApproval(){
  UUID c=id(svc.confirmCompetency(registrar,k(),comp(reviewerId,"M12")));
  UUID s=id(svc.submit(author,k(),sub("1.0",digest)));svc.decide(reviewer,k(),s,dec(digest,true));
  Instant start=clock.now;clock.now=start.plus(Duration.ofDays(31));assertEquals("LAPSED",m12().get("review"));assertNull(m12().get("expiresAt"));
  clock.now=start;assertEquals("CURRENT",m12().get("review"));
  assertEquals("permission_denied",code(()->svc.revokeCompetency(reviewer,k(),c,new RevokeRequest("x"))));
  svc.revokeCompetency(registrar,k(),c,new RevokeRequest("synthetic lapse"));assertEquals("LAPSED",m12().get("review"));
  UUID d=admin.queryForObject("SELECT id FROM medicuria_content.governance_decisions",UUID.class);
  svc.revokeDecision(registrar,k(),d,new RevokeRequest("synthetic"));
  assertEquals("invalid_transition",code(()->svc.revokeDecision(registrar,k(),d,new RevokeRequest("again"))));
  assertEquals("WAITING",m12().get("review"));
  assertEquals("competency_required",code(()->svc.decide(reviewer,k(),s,dec(digest,true))));
 }
 @Test void theFacilityShortensTheValidityPeriodsWithinTheCeilings(){
  assertEquals(366,svc.settings(registrar).get("approvalMaxDays"));
  assertEquals("invalid_validity",code(()->svc.putSettings(registrar,k(),new SettingsRequest(1097,366,0,null))));
  assertEquals("permission_denied",code(()->svc.putSettings(new Actor(reviewerId,cell,facility,Set.of(Perm.GOV_READ)),k(),new SettingsRequest(365,10,0,null))));
  svc.putSettings(registrar,k(),new SettingsRequest(365,10,0,null));
  assertEquals("stale_version",code(()->svc.putSettings(registrar,k(),new SettingsRequest(365,20,0,null))));
  svc.confirmCompetency(registrar,k(),new CompetencyRequest(reviewerId,"M12","Synthetic qualification","SYN-1","ev",365));
  assertEquals("invalid_validity",code(()->svc.confirmCompetency(registrar,k(),new CompetencyRequest(reviewerId,"M12","Synthetic qualification","SYN-1","ev",366))));
  UUID s=id(svc.submit(author,k(),sub("1.0",digest)));
  assertEquals("invalid_validity",code(()->svc.decide(reviewer,k(),s,new DecisionRequest(digest,true,null,"x",List.of("e"),11))));
  svc.decide(reviewer,k(),s,new DecisionRequest(digest,true,null,"x",List.of("e"),10));
 }
 @Test void anAdministratorSavesTheSettingsAndNothingElse(){
  Actor admin1=a(UUID.randomUUID(),Perm.GOV_SETTINGS);
  assertEquals("THREE_JOBS",svc.settings(admin1).get("rulePackageApproval"));
  svc.putSettings(admin1,k(),new SettingsRequest(365,30,0,"MEDICAL_DIRECTORS"));
  assertEquals("MEDICAL_DIRECTORS",svc.settings(admin1).get("rulePackageApproval"));
  assertEquals("stale_version",code(()->svc.putSettings(admin1,k(),new SettingsRequest(365,30,0,"THREE_JOBS"))));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_content.audit_events WHERE aggregate_type='GOVERNANCE_SETTINGS' AND actor_id=?",Integer.class,admin1.id()));
  assertEquals("permission_denied",code(()->svc.confirmCompetency(admin1,k(),comp(reviewerId,"M12"))),"no competency");
  assertEquals("permission_denied",code(()->svc.submit(admin1,k(),sub("1.0",digest))));
  assertEquals("permission_denied",code(()->svc.modules(admin1)));
 }
 @Test void whoApprovesTheRulePackageIsSharedByDefaultAndEachChangeIsAudited(){
  assertEquals("THREE_JOBS",svc.settings(registrar).get("rulePackageApproval"));
  assertEquals("invalid_rule_package_approval",code(()->svc.putSettings(registrar,k(),new SettingsRequest(365,10,0,"NOBODY"))));
  assertEquals("permission_denied",code(()->svc.putSettings(new Actor(reviewerId,cell,facility,Set.of(Perm.GOV_READ,Perm.PKG_READ,Perm.PKG_AUTHOR_SHARED,Perm.PKG_VALIDATE_SHARED,Perm.REVIEW_POLICY_SHARED)),
   k(),new SettingsRequest(365,10,0,"MEDICAL_DIRECTORS"))),"a pharmacist never changes it");
  svc.putSettings(registrar,k(),new SettingsRequest(365,10,0,"MEDICAL_DIRECTORS"));
  svc.putSettings(registrar,k(),new SettingsRequest(365,20,1,null));
  assertEquals("MEDICAL_DIRECTORS",svc.settings(registrar).get("rulePackageApproval"),"a caller that does not send it changes nothing");
  svc.putSettings(registrar,k(),new SettingsRequest(365,20,2,"THREE_JOBS"));
  assertEquals(List.of("MEDICAL_DIRECTORS","MEDICAL_DIRECTORS","THREE_JOBS"),admin.queryForList("SELECT rule_package_approval FROM medicuria_content.governance_settings ORDER BY revision",String.class));
  assertEquals(3,admin.queryForObject("SELECT count(*) FROM medicuria_content.audit_events WHERE aggregate_type='GOVERNANCE_SETTINGS' AND action='CHANGE'",Integer.class));
 }
 @Test void theDatabaseItselfKeepsTheEvidenceAndTheScope(){
  UUID c=id(svc.confirmCompetency(registrar,k(),comp(reviewerId,"M12"))),own=id(svc.confirmCompetency(registrar,k(),comp(authorId,"M12")));
  UUID s=id(svc.submit(author,k(),sub("1.0",digest)));svc.decide(reviewer,k(),s,dec(digest,true));
  String ins="INSERT INTO medicuria_content.governance_decisions(id,cell_id,facility_id,submission_id,competency_id,material_digest,reviewer_id,decision,rationale,evidence_refs,decided_at,expires_at) VALUES (gen_random_uuid(),?,?,?,?,?,?,'APPROVE','x',ARRAY['e'],now(),now()+interval '1 day')";
  assertThrows(DataAccessException.class,()->admin.update(ins,cell,facility,s,own,digest,authorId),"author approves own version");
  assertThrows(DataAccessException.class,()->admin.update(ins,cell,facility,s,c,digest,UUID.randomUUID()),"competency of another person");
  assertThrows(DataAccessException.class,()->admin.update(ins,cell,facility,s,c,changed,reviewerId),"other material");
  for(String q:List.of("UPDATE medicuria_content.governance_decisions SET expires_at=expires_at+interval '1 day'","DELETE FROM medicuria_content.governance_decisions","UPDATE medicuria_content.governance_submissions SET author_id=gen_random_uuid()",
    "UPDATE medicuria_content.governance_competencies SET module_id='M11'","TRUNCATE medicuria_content.governance_decisions"))assertThrows(DataAccessException.class,()->admin.execute(q),q);
  assertEquals(0,runtime.queryForObject("SELECT count(*) FROM medicuria_content.governance_decisions",Integer.class),"no scope, no rows");
  var other=new Actor(registrarId,cell,UUID.randomUUID(),Set.of(Perm.GOV_READ));
  assertEquals("not_found",code(()->svc.get(other,s)));assertEquals(0L,((Number)svc.submissions(other,0,25).get("total")).longValue());
  assertEquals(4,admin.queryForObject("SELECT count(*) FROM pg_class WHERE relname LIKE 'governance\\_%' AND relkind='r' AND relrowsecurity AND relforcerowsecurity",Integer.class));
 }
 /** These settings are saved together: the history shows only the values that changed, who saved them, and nothing of another hospital. */
 @Test @SuppressWarnings("unchecked") void settingHistoryTellsWhoChangedWhatInThisHospitalOnly(){
  var history=new SettingHistory(new Db(runtime,JsonMapper.builder().build(),new DataSourceTransactionManager(runtime.getDataSource()),clock,"medicuria_content_runtime"));
  Actor manager=a(UUID.randomUUID(),Perm.GOV_SETTINGS),elsewhere=new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Set.of(Perm.GOV_READ));
  svc.putSettings(manager,k(),new SettingsRequest(1096,30,0,null));clock.now=clock.now.plusSeconds(60);
  svc.putSettings(manager,k(),new SettingsRequest(1096,60,1,"MEDICAL_DIRECTORS"));
  var items=(List<Map<String,Object>>)history.list(manager,null,null,null,0,50).get("items");
  assertEquals(3,items.size(),"one value in the first save, two in the second");
  var days=items.stream().filter(x->"m30.governance.approvalMaxDays".equals(x.get("key"))).toList();
  assertEquals(2,days.size());assertEquals(30L,((Number)days.getFirst().get("previousValue")).longValue());assertEquals(60L,((Number)days.getFirst().get("value")).longValue());
  assertNull(days.get(1).get("previousValue"),"before the first save the standard value was in force");
  var mode=items.stream().filter(x->"m30.rulePackageApproval".equals(x.get("key"))).findFirst().orElseThrow();
  assertEquals("THREE_JOBS",mode.get("previousValue"));assertEquals("MEDICAL_DIRECTORS",mode.get("value"));
  for(var x:items){assertEquals(manager.id().toString(),String.valueOf(x.get("actorId")));assertNull(x.get("reason"),"the table keeps no reason");}
  assertEquals(List.of(),history.list(elsewhere,null,null,null,0,50).get("items"),"another hospital sees nothing");
 }
}
