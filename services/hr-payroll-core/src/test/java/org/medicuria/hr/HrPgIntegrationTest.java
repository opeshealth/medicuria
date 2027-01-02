package org.medicuria.hr;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.PayrollService.*;
import org.medicuria.hr.StaffService.*;
import org.medicuria.hr.TimeService.*;
import org.medicuria.hr.domain.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * Real PostgreSQL integration (disposable 18.x, restricted non-owner runtime role, forced RLS).
 * Opt-in: MEDICURIA_HR_PG_TEST=1. Every person, amount, rate and account here is a SYNTHETIC fixture.
 */
class HrPgIntegrationTest {
 static String url,adminUrl,adminUser,adminPassword,runtimeUser="medicuria_hr_runtime",runtimePassword="m24-ci-only";
 static class MutableClock extends Clock {
  volatile Instant now=Instant.parse("2026-11-07T06:00:00Z");
  public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId z){return this;}public Instant instant(){return now;}
 }
 MutableClock clock;Db db;StaffService staff;TimeService time;PayrollService payroll;JdbcTemplate admin;DataSource runtimeDs;
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID();
 // one distinct identity per role so every maker-checker rule is exercised
 final UUID officerId=UUID.randomUUID(),managerId=UUID.randomUUID(),rosterMgrId=UUID.randomUUID(),rosterRevId=UUID.randomUUID(),prepId=UUID.randomUUID(),approverId=UUID.randomUUID(),accountantId=UUID.randomUUID(),
  rulesMakerId=UUID.randomUUID(),rulesCheckerId=UUID.randomUUID(),instructorId=UUID.randomUUID(),confirmerId=UUID.randomUUID(),reconcilerId=UUID.randomUUID(),attId=UUID.randomUUID(),attRevId=UUID.randomUUID();
 Actor officer,officerConf,manager,rosterMgr,rosterRev,prep,accountant,approver,rulesMaker,rulesChecker,instructor,confirmer,reconciler,attendance,attReviewer,exporter,reader;
 UUID dept,pos;
 static final String EMP="SYNTH-EMP",CTRY="CM",CUR="XAF";

 @BeforeAll static void env(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_HR_PG_TEST")),"set MEDICURIA_HR_PG_TEST=1 with disposable PostgreSQL");
  url=System.getenv("MEDICURIA_HR_TEST_JDBC_URL");adminUrl=System.getenv().getOrDefault("MEDICURIA_HR_TEST_ADMIN_JDBC_URL",url);
  adminUser=System.getenv("MEDICURIA_HR_TEST_ADMIN_USER");adminPassword=System.getenv("MEDICURIA_HR_TEST_ADMIN_PASSWORD");
 }
 @BeforeEach void setUp()throws Exception{
  DriverManagerDataSource ads=new DriverManagerDataSource(adminUrl,adminUser,adminPassword);admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_hr_runtime') THEN CREATE ROLE medicuria_hr_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+runtimePassword+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_hr CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.filter(x->x.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingLong((Path q)->Long.parseLong(q.getFileName().toString().replaceAll("^V([0-9]+)__.*$","$1")))).toList())s.execute(Files.readString(f));   // V001, V002, ... exactly as the migration role applies them
  }
  DriverManagerDataSource rds=new DriverManagerDataSource(url,runtimeUser,runtimePassword);runtimeDs=rds;
  clock=new MutableClock();
  db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),clock,"medicuria_hr_runtime","UTC");
  staff=new StaffService(db);time=new TimeService(db,11);payroll=new PayrollService(db,time);
  officer=a(officerId,Perm.STAFF_MANAGE,Perm.CONTRACT_MANAGE,Perm.STAFF_READ,Perm.COMP_READ);
  officerConf=a(officerId,Perm.STAFF_MANAGE,Perm.CONTRACT_MANAGE,Perm.STAFF_READ,Perm.COMP_READ,Perm.CONFIDENTIAL_READ);
  manager=a(managerId,Perm.STAFF_APPROVE,Perm.CONTRACT_APPROVE,Perm.STAFF_READ,Perm.COMP_READ,Perm.LEAVE_DECIDE,Perm.LEAVE_READ,Perm.CONFIDENTIAL_READ);
  rosterMgr=a(rosterMgrId,Perm.ROSTER_MANAGE,Perm.ROSTER_READ,Perm.LEAVE_REQUEST,Perm.LEAVE_READ);
  // the hospital director approves rosters by default (department_roster_approver); m24:department_head_manage is the director's permission
  rosterRev=a(rosterRevId,Perm.ROSTER_REVIEW,Perm.ROSTER_READ,Perm.OVERTIME_AUTHORIZE,Perm.DEPARTMENT_HEAD_MANAGE);
  prep=a(prepId,Perm.PAYROLL_PREPARE,Perm.PAYROLL_READ);
  accountant=a(accountantId,Perm.PAYROLL_APPROVE,Perm.PAYROLL_READ);
  approver=a(approverId,Perm.PAYROLL_APPROVE,Perm.PAYROLL_READ);
  rulesMaker=a(rulesMakerId,Perm.RULES_MANAGE,Perm.PAYROLL_READ);rulesChecker=a(rulesCheckerId,Perm.RULES_APPROVE,Perm.PAYROLL_READ);
  instructor=a(instructorId,Perm.PAYMENT_INSTRUCT,Perm.PAYROLL_READ);confirmer=a(confirmerId,Perm.PAYMENT_CONFIRM,Perm.PAYROLL_READ);reconciler=a(reconcilerId,Perm.RECONCILE,Perm.PAYROLL_READ);
  attendance=a(attId,Perm.ATTENDANCE_CAPTURE);attReviewer=a(attRevId,Perm.ATTENDANCE_REVIEW);
  exporter=a(UUID.randomUUID(),Perm.EXPORT,Perm.PAYROLL_READ);
  reader=a(UUID.randomUUID(),Perm.STAFF_READ,Perm.PAYROLL_READ,Perm.ROSTER_READ,Perm.LEAVE_READ);
  dept=id(body(ok(staff.createDepartment(officer,k(),new DeptRequest("WARD1","Ward 1")))));
  pos=id(body(ok(staff.createPosition(officer,k(),new PositionRequest("NURSE","Nurse",dept)))));
  // This synthetic hospital chose three approval steps for a pay run, so the accountant's check is tested; the shipped two steps have their own test.
  admin.update("INSERT INTO medicuria_hr.facility_settings(cell_id,facility_id,setting_key,value,version,updated_by) VALUES (?,?,'pay_run_approval_steps','3'::jsonb,1,?)",cell,facility,rosterMgrId);
 }
 Actor a(UUID id,String...p){return new Actor(id,cell,facility,Set.copyOf(Arrays.stream(p).filter(Objects::nonNull).toList()));}
 /** requestSwap needs m24:self_profile (contract, 8e21bc3a7): the same person also holding self-service. */
 Actor swapper(Actor x){Set<String> g=new HashSet<>(x.grants());g.add(Perm.SELF_PROFILE);return new Actor(x.id(),x.cell(),x.facility(),Set.copyOf(g));}
 /** The same person also deciding recruitment: the hospital director by default (recruitment_approver). */
 Actor deciding(Actor x){Set<String> g=new HashSet<>(x.grants());g.add(Perm.RECRUITMENT_DECIDE);return new Actor(x.id(),x.cell(),x.facility(),Set.copyOf(g));}
 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") Map<String,Object> body(Reply r){return (Map<String,Object>)r.body();}
 Reply ok(Reply r){assertTrue(r.status()<300,r.status()+" "+r.body());return r;}
 static UUID id(Map<String,Object> m){return m.get("id") instanceof UUID u?u:UUID.fromString((String)m.get("id"));}
 static long ver(Map<String,Object> m){return ((Number)m.get("version")).longValue();}
 String code(Runnable r){try{r.run();return "NO_ERROR";}catch(Violation v){return v.code();}}
 static final LocalDate HIRE=LocalDate.parse("2026-01-01");

 @Test void witnessedGateCrossingsPersistOnceAndNetworkLossDoesNotCloseAVisit()throws Exception{
  var pair=java.security.KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
  String publicKey=Base64.getEncoder().encodeToString(pair.getPublic().getEncoded());
  Actor guard=a(k(),Perm.GATE_RECORD),replacement=a(k(),Perm.GATE_RECORD);
  Actor employee=a(k(),Perm.SELF_WORKDAY_READ,Perm.SELF_GATE_SCAN);
  UUID staffId=activeStaff("GATE01","1000");
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",employee.id(),staffId);
  String poster="Medicuria:GATE:1:"+k();
  String station=poster.substring(poster.lastIndexOf(':')+1);
  UUID issue=k();
  String badge=(String)body(ok(staff.issueBadge(officer,issue,staffId))).get("scan");
  assertNull(body(ok(staff.issueBadge(officer,issue,staffId))).get("scan"),"a replay must not return the badge code again");
  var in=new GateRequest(poster,"IN");
  var out=new GateRequest(badge,"OUT");
  UUID command=k();
  assertEquals("gate_not_configured",code(()->time.gateIntent(employee,command,in)));
  admin.update("INSERT INTO medicuria_hr.gate_authorities VALUES (?,?,?,?)",cell,facility,"https://gate.synthetic.test",publicKey);
  clock.now=Instant.parse("2026-11-09T22:00:00Z");
  String binding=(String)time.gateIntent(employee,command,in).get("challenge");
  String proof=org.medicuria.hr.gate.GateProof.sign(pair.getPrivate(),binding,station,clock.now);
  var punch=new GatePunch(poster,"IN",proof);
  assertEquals("gate_proof_denied",code(()->time.gatePunch(a(k(),Perm.SELF_GATE_SCAN),command,punch)));
  assertEquals("gate_proof_denied",code(()->time.gatePunch(employee,command,new GatePunch(poster,"OUT",proof))));
  assertEquals("permission_denied",code(()->time.gateIntent(employee,k(),out)));
  assertEquals("permission_denied",code(()->time.gateIntent(guard,k(),in)));
  clock.now=clock.now.plusSeconds(100);
  assertEquals("gate_proof_denied",code(()->time.gatePunch(employee,command,punch)));
  clock.now=clock.now.minusSeconds(100);
  var entry=body(ok(time.gatePunch(employee,command,punch)));
  assertEquals(station,entry.get("gate"));
  assertEquals("GATE01",entry.get("staffNumber"));
  assertEquals("GATE01",time.myWorkday(employee,null).get("staffNumber"));
  assertEquals(admin.queryForObject("SELECT staff_id FROM medicuria_hr.staff WHERE id=?",String.class,staffId),entry.get("signInId"),"the person reads the staff ID they sign in with");
  assertTrue(time.myWorkday(employee,null).containsKey("signInId"));
  UUID repeat=k();
  String duplicate=org.medicuria.hr.gate.GateProof.sign(pair.getPrivate(),(String)time.gateIntent(employee,repeat,in).get("challenge"),station,clock.now);
  assertEquals("invalid_transition",code(()->time.gatePunch(employee,repeat,new GatePunch(poster,"IN",duplicate))));
  clock.now=clock.now.plusSeconds(8*3600);
  assertEquals(200,time.gatePunch(employee,command,punch).status(),"retry after lost reply");
  assertNull(((Map<?,?>)time.myWorkday(employee,null).get("lastGate")).get("exitedAt"));
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_hr.attendance_records WHERE staff_id=?",Integer.class,staffId));
  UUID checkout=k();
  String exitBinding=(String)time.gateIntent(replacement,checkout,out).get("challenge");
  String viaPoster=org.medicuria.hr.gate.GateProof.sign(pair.getPrivate(),exitBinding,station,clock.now);
  assertEquals("gate_proof_denied",code(()->time.gatePunch(replacement,checkout,new GatePunch(badge,"OUT",viaPoster))));
  String departure=org.medicuria.hr.gate.GateProof.sign(pair.getPrivate(),exitBinding,"T_SOUTH",clock.now);
  var exit=new GatePunch(badge,"OUT",departure);
  assertEquals(200,time.gatePunch(replacement,checkout,exit).status());
  assertEquals(200,time.gatePunch(replacement,checkout,exit).status());
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_hr.attendance_records WHERE staff_id=? AND status='CAPTURED' AND work_date='2026-11-09'",Integer.class,staffId));
  assertEquals(2,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE aggregate_type='GATE_VISIT'",Integer.class));
  assertEquals(2,admin.queryForObject("SELECT count(*) FROM medicuria_hr.outbox WHERE event_type LIKE 'm24.gate_visit.%'",Integer.class));
  assertEquals(clock.now.toString(),((Map<?,?>)time.myWorkday(employee,null).get("lastGate")).get("exitedAt"));
  assertEquals("gate_not_configured",code(()->time.gateIntent(new Actor(guard.id(),cell,k(),guard.grants()),k(),out)));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_hr.gate_visits WHERE entry_method='SELF' AND exit_method='BADGE' AND entry_witness=? AND exit_witness=?",Integer.class,employee.id(),replacement.id()));
 }
 @Test void badgesWorkWithoutUserAccountAndOnlyWhileCurrent()throws Exception{
  var keys=java.security.KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
  admin.update("INSERT INTO medicuria_hr.gate_authorities VALUES (?,?,?,?)",cell,facility,"https://gate.synthetic.test",
   Base64.getEncoder().encodeToString(keys.getPublic().getEncoded()));
  UUID staffId=activeStaff("NOAPP","1000");
  // owner decision 2026-12-19: HR staff readers see confidential files by default; this test covers the hospital that switches it off
  hideConfidentialFromHr();
  admin.update("UPDATE medicuria_hr.staff SET classification='CONFIDENTIAL',user_ref=NULL WHERE id=?",staffId);
  assertEquals("not_found",code(()->staff.issueBadge(officer,k(),staffId)));
  Actor guard=a(k(),Perm.GATE_RECORD);
  assertEquals("permission_denied",code(()->staff.issueBadge(guard,k(),staffId)));
  String first=(String)body(ok(staff.issueBadge(officerConf,k(),staffId))).get("scan");
  String current=(String)body(ok(staff.issueBadge(officerConf,k(),staffId))).get("scan");
  assertNotEquals(first,current);
  for(String scan:List.of(first,current)){
   UUID key=k();
   String binding=(String)time.gateIntent(guard,key,new GateRequest(scan,"IN")).get("challenge");
   String proof=org.medicuria.hr.gate.GateProof.sign(keys.getPrivate(),binding,"T_MAIN",clock.now);
   var punch=new GatePunch(scan,"IN",proof);
   if(scan.equals(first))assertEquals("permission_denied",code(()->time.gatePunch(guard,key,punch)));
   else assertEquals("NOAPP",body(ok(time.gatePunch(guard,key,punch))).get("staffNumber"));
  }
  assertEquals("permission_denied",code(()->time.gateIntent(guard,k(),new GateRequest("Medicuria:GATE:1:"+k(),"IN"))));
  assertEquals("invalid_attendance",code(()->time.gateIntent(guard,k(),new GateRequest("NOAPP","IN"))));
  ok(staff.revokeBadge(officerConf,k(),staffId));
  UUID key=k();
  String binding=(String)time.gateIntent(guard,key,new GateRequest(current,"OUT")).get("challenge");
  String proof=org.medicuria.hr.gate.GateProof.sign(keys.getPrivate(),binding,"T_MAIN",clock.now);
  assertEquals("permission_denied",code(()->time.gatePunch(guard,key,new GatePunch(current,"OUT",proof))));
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_hr.staff_badges WHERE badge_hash IS NOT NULL",Integer.class));
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE details::text LIKE '%Medicuria:BADGE:%'",Integer.class));

 }

 /** OWASP ASVS 5.0: a badge code is shown once, is stored only as a hash, and ends with the employment it was issued for. */
 @Test void badgeCodeIsShownOnceNeverStoredAndEndsAtTermination()throws Exception{
  UUID id=activeStaff("ONCE1","1000");
  UUID issue=k();
  var first=body(ok(staff.issueBadge(officer,issue,id)));
  String badge=(String)first.get("scan");
  for(String table:List.of("command_idempotency","audit_events","outbox","staff_badges"))
   assertFalse(admin.queryForList("SELECT t::text AS r FROM medicuria_hr."+table+" t").toString().contains(badge.substring(badge.lastIndexOf(':')+1)),table+" retains the badge code");
  var replay=body(ok(staff.issueBadge(officer,issue,id)));
  assertNull(replay.get("scan"),"a replay confirms the issue without disclosing the code again");
  assertEquals("ONCE1",replay.get("staffNumber"));assertEquals(((Number)first.get("revision")).longValue(),((Number)replay.get("revision")).longValue());
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_hr.staff_badges WHERE staff_id=? AND badge_hash=? AND revision=1",Integer.class,id,Db.sha(badge)),"a replay does not replace the issued badge");
  var keys=java.security.KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
  admin.update("INSERT INTO medicuria_hr.gate_authorities VALUES (?,?,?,?)",cell,facility,"https://gate.synthetic.test",Base64.getEncoder().encodeToString(keys.getPublic().getEncoded()));
  Actor guard=a(k(),Perm.GATE_RECORD);
  change(id,"SUSPEND",LocalDate.parse("2026-11-07"));
  assertEquals("permission_denied",code(()->assisted(guard,badge,"IN",keys.getPrivate())));
  change(id,"REINSTATE",LocalDate.parse("2026-11-07"));
  ok(assisted(guard,badge,"IN",keys.getPrivate()));
  clock.now=clock.now.plusSeconds(3600);
  ok(assisted(guard,badge,"OUT",keys.getPrivate()));
  change(id,"TERMINATE",LocalDate.parse("2026-11-07"));
  assertEquals("permission_denied",code(()->assisted(guard,badge,"IN",keys.getPrivate())));
  clock.now=clock.now.plusSeconds(86400);
  change(id,"REHIRE",LocalDate.parse("2026-11-08"));
  assertEquals("permission_denied",code(()->assisted(guard,badge,"IN",keys.getPrivate())),"a badge from the ended employment stays dead after a rehire");
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE aggregate_type='STAFF_BADGE' AND aggregate_id=? AND action='REVOKE'",Integer.class,id));
  String next=(String)body(ok(staff.issueBadge(officer,k(),id))).get("scan");
  ok(assisted(guard,next,"IN",keys.getPrivate()));
 }
 private void change(UUID id,String kind,LocalDate effective){
  long version=admin.queryForObject("SELECT version FROM medicuria_hr.staff WHERE id=?",Long.class,id);
  Map<String,Object> c=body(ok(staff.requestChange(officer,k(),id,new ChangeRequest(version,kind,effective,"synthetic "+kind,null,null))));
  ok(staff.decideChange(manager,k(),id(c),new StaffService.Decision(ver(c),true,null)));
 }
 private Reply assisted(Actor guard,String badge,String direction,java.security.PrivateKey key){
  UUID cmd=k();
  String challenge=(String)time.gateIntent(guard,cmd,new GateRequest(badge,direction)).get("challenge");
  try{return time.gatePunch(guard,cmd,new GatePunch(badge,direction,org.medicuria.hr.gate.GateProof.sign(key,challenge,"T_MAIN",clock.now)));}
  catch(java.security.GeneralSecurityException e){throw new IllegalStateException(e);}
 }

 @Test void simultaneousSelfAndAssistedEntryCommitOneVisit()throws Exception{
  UUID employee=k(),id=activeStaff("RACE","1000");
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",employee,id);
  var keys=java.security.KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
  admin.update("INSERT INTO medicuria_hr.gate_authorities VALUES (?,?,?,?)",cell,facility,"https://gate.synthetic.test",Base64.getEncoder().encodeToString(keys.getPublic().getEncoded()));
  String badge=(String)body(ok(staff.issueBadge(officer,k(),id))).get("scan");
  String poster="Medicuria:GATE:1:"+k();
  Actor own=a(employee,Perm.SELF_GATE_SCAN),desk=a(k(),Perm.GATE_RECORD);
  var barrier=new CyclicBarrier(2);
  try(var pool=Executors.newFixedThreadPool(2)){
   var results=new ArrayList<Future<String>>();
   for(boolean self:List.of(true,false)){
    String scan=self?poster:badge;Actor actor=self?own:desk;UUID cmd=k();
    String challenge=(String)time.gateIntent(actor,cmd,new GateRequest(scan,"IN")).get("challenge");
    var proof=org.medicuria.hr.gate.GateProof.sign(keys.getPrivate(),challenge,self?poster.substring(poster.lastIndexOf(':')+1):"T_MAIN",clock.now);
    results.add(pool.submit(()->{barrier.await();return code(()->time.gatePunch(actor,cmd,new GatePunch(scan,"IN",proof)));}));
   }
   assertEquals(Set.of("NO_ERROR","invalid_transition"),Set.of(results.get(0).get(20,TimeUnit.SECONDS),results.get(1).get(20,TimeUnit.SECONDS)));
  }
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_hr.gate_visits WHERE staff_id=?",Integer.class,id));
  for(var outsider:List.of(new Actor(desk.id(),k(),facility,desk.grants()),new Actor(desk.id(),cell,k(),desk.grants()))){
   assertTrue(db.scoped(outsider,()->db.rows("SELECT * FROM medicuria_hr.gate_employee(?)",Db.sha(badge))).isEmpty());
   assertTrue(db.scoped(outsider,()->db.rows("SELECT id FROM medicuria_hr.gate_visits")).isEmpty());
  }
 }

 @Test void staffWorkdayUsesOnlyTheVerifiedIdentityAndPublishedShifts(){
  UUID nurse=k(),other=k();
  UUID staffId=activeStaff("N301","1000"),otherStaff=activeStaff("N302","1000");
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",nurse,staffId);
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",other,otherStaff);
  Actor self=a(nurse,Perm.SELF_WORKDAY_READ);
  LocalDate day=LocalDate.parse("2026-11-09");
  UUID template=id(body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("NIGHT","22:00",480)))));
  UUID roster=id(body(ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,day,day)))));
  for(UUID id:List.of(staffId,otherStaff))ok(time.addShift(rosterMgr,k(),roster,new ShiftRequest(template,id,day,false)));
  Instant in=Instant.parse("2026-11-09T21:59:00Z");
  ok(time.capture(attendance,k(),new AttendanceRequest(staffId,day,in,null,"MANUAL",null)));
  ok(time.capture(attendance,k(),new AttendanceRequest(otherStaff,day,in.plusSeconds(121),null,"MANUAL",null)));
  assertEquals(List.of(),time.myWorkday(self,day).get("shifts"));
  var submitted=body(ok(time.submit(rosterMgr,k(),roster,new TimeService.Transition(1))));
  ok(time.review(rosterRev,k(),roster,new TimeService.Decision(ver(submitted),true,null)));
  var result=time.myWorkday(self,day);
  assertEquals(1,((List<?>)result.get("shifts")).size());
  assertEquals(1,((List<?>)time.myWorkday(self,day.plusDays(1)).get("shifts")).size());
  assertEquals(List.of(),time.myWorkday(self,day.plusDays(2)).get("shifts"));
  var records=(List<?>)result.get("attendance");
  assertEquals(1,records.size());
  var entry=(Map<?,?>)records.getFirst();
  assertEquals(Set.of("startsAt","endsAt","status"),entry.keySet());
  assertEquals(in.toString(),entry.get("startsAt"));assertNull(entry.get("endsAt"));
  assertEquals("permission_denied",code(()->time.myWorkday(reader,day)));
  assertEquals("permission_denied",code(()->time.myWorkday(a(k(),Perm.SELF_WORKDAY_READ),day)));
  assertEquals("permission_denied",code(()->time.myWorkday(new Actor(nurse,k(),facility,self.grants()),day)));
  assertEquals("permission_denied",code(()->time.myWorkday(new Actor(nurse,cell,k(),self.grants()),day)));
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",nurse,otherStaff);
  assertEquals("permission_denied",code(()->time.myWorkday(self,day)));
 }

 // ---------------------------------------------------------------- fixtures
 void set(String key,Object value){ok(new FacilitySettings(db).change(a(k(),Perm.RULES_MANAGE,Perm.ROSTER_READ),k(),key,new FacilitySettings.Change(value,settingVersion(key),"Test: the hospital's choice")));}
 /** The second-person rules: one person proposes, another approves, and only then the value counts. */
 void setBySecond(String key,Object value){
  FacilitySettings fs=new FacilitySettings(db);Actor first=a(k(),Perm.RULES_MANAGE,Perm.ROSTER_READ),second=a(k(),Perm.RULES_MANAGE,Perm.ROSTER_READ);
  assertEquals(202,fs.change(first,k(),key,new FacilitySettings.Change(value,settingVersion(key),"Test: the hospital's choice")).status());
  UUID proposal=admin.queryForObject("SELECT proposal_id FROM medicuria_hr.facility_setting_proposals WHERE setting_key=? AND status='PROPOSED'",UUID.class,key);
  assertEquals("approver_must_be_independent",code(()->fs.decide(first,k(),key,new FacilitySettings.Decision(proposal,"APPROVE",null))));
  ok(fs.decide(second,k(),key,new FacilitySettings.Decision(proposal,"APPROVE",null)));
 }
 void link(UUID staffId,UUID account){admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",account,staffId);}
 /** V1563: one person is enough only where the hospital chose so, for rows made after the choice, and never for one's own file. */
 @Test void theSecondPersonIsTheHospitalsChoiceAndNeverOpensOnesOwnFile(){
  UUID both=k(),s=activeStaff("SP1","1000"),mine=activeStaff("SP0","1000");
  link(s,k());link(mine,both);
  Actor one=a(both,Perm.STAFF_MANAGE,Perm.STAFF_APPROVE,Perm.CONTRACT_MANAGE,Perm.CONTRACT_APPROVE,Perm.STAFF_READ,Perm.COMP_READ);
  LocalDate day=LocalDate.ofInstant(clock.instant(),ZoneOffset.UTC);
  Map<String,Object> file=staff.get(one,s);
  Map<String,Object> waits=body(ok(staff.requestChange(one,k(),s,new ChangeRequest(ver(file),"SUSPEND",day,"investigation",null,null))));
  assertEquals("approver_must_be_independent",code(()->staff.decideChange(one,k(),id(waits),new StaffService.Decision(ver(waits),true,null))),"yes is the default");
  for(String key:List.of("start_work","transfer","suspension","contract","qualification"))setBySecond(key+"_second_person_required",0);
  assertEquals("approver_must_be_independent",code(()->staff.decideChange(one,k(),id(waits),new StaffService.Decision(ver(waits),true,null))),"what already waits keeps its rule");
  ok(staff.decideChange(manager,k(),id(waits),new StaffService.Decision(ver(waits),false,"asked again")));
  Map<String,Object> again=body(ok(staff.requestChange(one,k(),s,new ChangeRequest(ver(file),"SUSPEND",day,"investigation",null,null))));
  ok(staff.decideChange(one,k(),id(again),new StaffService.Decision(ver(again),true,null)));
  Map<String,Object> contract=body(ok(staff.draftContract(one,k(),s,new ContractRequest(EMP,CTRY,CUR,"MONTHLY","1200",pos,day.plusDays(1),null))));
  ok(staff.decideContract(one,k(),id(contract),new StaffService.Decision(ver(contract),true,null)));
  // one's own file: refused by the service, and by the database for a writer that skips the service
  link(mine,k());link(s,both);
  Map<String,Object> own=body(ok(staff.requestChange(one,k(),s,new ChangeRequest(ver(staff.get(one,s)),"REINSTATE",day,"back to work",null,null))));
  assertEquals("decider_is_subject",code(()->staff.decideChange(one,k(),id(own),new StaffService.Decision(ver(own),true,null))));
  assertThrows(RuntimeException.class,()->db.scoped(one,()->db.jdbc.update("UPDATE medicuria_hr.staff_changes SET status='SCHEDULED',decided_by=?,decided_at=clock_timestamp(),version=version+1 WHERE id=?",both,id(own))));
  Map<String,Object> pay=body(ok(staff.draftContract(one,k(),s,new ContractRequest(EMP,CTRY,CUR,"MONTHLY","9000",pos,day.plusDays(2),null))));
  assertEquals("approver_must_be_independent",code(()->staff.decideContract(one,k(),id(pay),new StaffService.Decision(ver(pay),true,null))));
  // the leaving keeps its own setting
  UUID other=activeStaff("SP2","1000");
  assertEquals(false,body(ok(staff.requestChange(one,k(),other,new ChangeRequest(ver(staff.get(one,other)),"TERMINATE",day,"leaves",null,null)))).get("singlePersonAllowed"));
 }
 /** One's own pay through an unlinked file: with the setting off, one person alone needs a linked account on both files, in the service and in the database. */
 @Test void withoutALinkedAccountASecondPersonStillDecides(){
  UUID both=k(),s=activeStaff("UL1","1000"),mine=activeStaff("UL2","1000");
  Actor one=a(both,Perm.STAFF_MANAGE,Perm.STAFF_APPROVE,Perm.CONTRACT_MANAGE,Perm.CONTRACT_APPROVE,Perm.STAFF_READ,Perm.COMP_READ);
  LocalDate day=LocalDate.ofInstant(clock.instant(),ZoneOffset.UTC);
  for(String key:List.of("transfer","suspension","contract"))setBySecond(key+"_second_person_required",0);
  Map<String,Object> pay=body(ok(staff.draftContract(one,k(),s,new ContractRequest(EMP,CTRY,CUR,"MONTHLY","9000",pos,day.plusDays(1),null))));
  Map<String,Object> stop=body(ok(staff.requestChange(one,k(),s,new ChangeRequest(ver(staff.get(one,s)),"SUSPEND",day,"investigation",null,null))));
  Runnable refused=()->{
   assertEquals("second_person_no_account",code(()->staff.decideContract(one,k(),id(pay),new StaffService.Decision(ver(pay),true,null))));
   assertEquals("second_person_no_account",code(()->staff.decideChange(one,k(),id(stop),new StaffService.Decision(ver(stop),true,null))));
   assertThrows(RuntimeException.class,()->db.scoped(one,()->db.jdbc.update("UPDATE medicuria_hr.contracts SET status='ACTIVE',approved_by=?,approved_at=clock_timestamp(),version=version+1 WHERE id=?",both,id(pay))));
   assertThrows(RuntimeException.class,()->db.scoped(one,()->db.jdbc.update("UPDATE medicuria_hr.staff_changes SET status='SCHEDULED',decided_by=?,decided_at=clock_timestamp(),version=version+1 WHERE id=?",both,id(stop))));
  };
  refused.run();                       // neither file is linked
  link(mine,both);refused.run();       // the decider is known, whose file it is not
  link(mine,null);link(s,k());refused.run();   // the file is known, the decider is not
  link(mine,both);
  ok(staff.decideContract(one,k(),id(pay),new StaffService.Decision(ver(pay),true,null)));
  ok(staff.decideChange(one,k(),id(stop),new StaffService.Decision(ver(stop),true,null)));
  for(UUID row:List.of(id(pay),id(stop)))
   assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.audit_events e WHERE to_jsonb(e)::text LIKE '%"+row+"%' AND to_jsonb(e)::text LIKE '%singlePerson%true%'"),"the audit line says that one person did both steps");
 }
 /** V1567: one person switches the check of declarations on; off waits for a second person, in the service and in PostgreSQL. */
 @Test @SuppressWarnings("unchecked") void switchingTheDeclarationCheckOffNeedsASecondPerson(){
  String key="declaration_filing_two_person";FacilitySettings fs=new FacilitySettings(db);
  Actor first=a(k(),Perm.RULES_MANAGE,Perm.ROSTER_READ),second=a(k(),Perm.RULES_MANAGE,Perm.ROSTER_READ);
  java.util.function.Supplier<Map<String,Object>> shown=()->((List<Map<String,Object>>)fs.view(first).get("settings")).stream().filter(x->key.equals(x.get("key"))).findFirst().orElseThrow();
  assertFalse(shown.get().containsKey("proposal"));
  assertEquals(200,fs.change(first,k(),key,new FacilitySettings.Change(1,0L,"Two people from now on")).status());
  assertTrue(shown.get().containsKey("proposal"));
  assertEquals(202,fs.change(first,k(),key,new FacilitySettings.Change(0,1L,"One person is enough")).status());
  assertEquals(1L,((Number)shown.get().get("value")).longValue(),"still in force");
  UUID wish=admin.queryForObject("SELECT proposal_id FROM medicuria_hr.facility_setting_proposals WHERE setting_key=? AND status='PROPOSED'",UUID.class,key);
  assertEquals("approver_must_be_independent",code(()->fs.decide(first,k(),key,new FacilitySettings.Decision(wish,"APPROVE",null))));
  for(String raw:List.of(key,"pay_second_person_required"))
   assertThrows(DataAccessException.class,()->db.scoped(first,()->db.jdbc.update("INSERT INTO medicuria_hr.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES(?,?,?,'0'::jsonb,?) "+
    "ON CONFLICT(cell_id,facility_id,setting_key) DO UPDATE SET value='0'::jsonb,version=facility_settings.version+1,updated_by=EXCLUDED.updated_by",cell,facility,raw,first.id())),raw);
  ok(fs.decide(second,k(),key,new FacilitySettings.Decision(wish,"APPROVE",null)));
  assertEquals(0L,((Number)shown.get().get("value")).longValue());assertFalse(shown.get().containsKey("proposal"));
 }
 /** V1565, a writer that skips the service: the row is refused by PostgreSQL itself. */
 void refusedByTheDatabase(Actor who,String table,UUID row,String set){
  assertThrows(DataAccessException.class,()->db.scoped(who,()->db.jdbc.update("UPDATE medicuria_hr."+table+" SET "+set+",version=version+1 WHERE id=?",who.id(),row)),table);
 }
 void oneLineSaysOnePerson(UUID row){
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.audit_events e WHERE to_jsonb(e)::text LIKE '%"+row+"%' AND to_jsonb(e)::text LIKE '%singlePerson%true%'"),"the audit line says that one person did both steps");
 }
 /** V1565 people: planned headcount, end of a contract, onboarding checklist. */
 @Test void theSecondPersonForPeopleDecisionsIsTheHospitalsChoice(){
  UUID both=k(),s=activeStaff("GP1","1000"),mine=activeStaff("GP2","1000");
  Actor one=a(both,Perm.STAFF_MANAGE,Perm.STAFF_APPROVE,Perm.CONTRACT_MANAGE,Perm.CONTRACT_APPROVE,Perm.STAFF_READ,Perm.COMP_READ,Perm.RECRUITMENT_DECIDE);
  Map<String,Object> waits=body(ok(staff.proposeHeadcount(one,k(),new StaffService.HeadcountProposal(pos,5,"plan"))));
  setBySecond("people_second_person_required",0);
  assertEquals("decider_must_be_independent",code(()->staff.decideHeadcount(one,k(),id(waits),new StaffService.Decision(1,true,null))),"what already waits keeps its rule");
  refusedByTheDatabase(one,"position_headcount_plans",id(waits),"status='APPROVED',decided_at=clock_timestamp(),decided_by=?");
  ok(staff.decideHeadcount(deciding(manager),k(),id(waits),new StaffService.Decision(1,false,"asked again")));
  Map<String,Object> plan=body(ok(staff.proposeHeadcount(one,k(),new StaffService.HeadcountProposal(pos,6,"plan"))));
  ok(staff.decideHeadcount(one,k(),id(plan),new StaffService.Decision(1,true,null)));oneLineSaysOnePerson(id(plan));
  // the end of a contract: only with both files linked, and never one's own
  UUID contract=admin.queryForObject("SELECT id FROM medicuria_hr.contracts WHERE staff_id=? AND status='ACTIVE'",UUID.class,s);
  Map<String,Object> end=body(ok(staff.proposeContractEnd(one,k(),contract,new StaffService.EndRequest(LocalDate.parse("2027-03-31"),"End of project"))));
  StaffService.StepDecision yes=new StaffService.StepDecision(1,true,null);
  assertEquals("second_person_no_account",code(()->staff.decideStep(one,k(),id(end),yes)));
  link(mine,both);assertEquals("second_person_no_account",code(()->staff.decideStep(one,k(),id(end),yes)),"nobody can tell whose contract it is");
  refusedByTheDatabase(one,"domain_step_requests",id(end),"status='APPROVED',decided_at=clock_timestamp(),decided_by=?");
  link(mine,null);link(s,both);assertEquals("decider_is_subject",code(()->staff.decideStep(one,k(),id(end),yes)));
  refusedByTheDatabase(one,"domain_step_requests",id(end),"status='APPROVED',decided_at=clock_timestamp(),decided_by=?");
  link(s,k());link(mine,both);ok(staff.decideStep(one,k(),id(end),yes));
  assertEquals("ENDED",st("contracts",contract));
  // the checklist of a starter without an account yet: one person is enough once it is known who decides
  link(s,null);
  Map<String,Object> list=body(ok(staff.saveChecklist(one,k(),s,new StaffService.ChecklistRequest(LocalDate.parse("2026-11-10"),null,true,true,true,true,true))));
  Map<String,Object> ready=body(ok(staff.checklistStep(one,k(),s,new StaffService.ChecklistStep(ver(list),"ready"))));
  link(mine,null);assertEquals("second_person_no_account",code(()->staff.checklistStep(one,k(),s,new StaffService.ChecklistStep(ver(ready),"activate"))));
  link(s,both);assertEquals("decider_is_subject",code(()->staff.checklistStep(one,k(),s,new StaffService.ChecklistStep(ver(ready),"activate"))));
  link(s,null);link(mine,both);
  assertEquals("DONE",body(ok(staff.checklistStep(one,k(),s,new StaffService.ChecklistStep(ver(ready),"activate")))).get("status"));
  // the stamp comes from the setting, never from the writer
  setBySecond("people_second_person_required",1);
  UUID forged=k();
  db.scoped(one,()->db.jdbc.update("INSERT INTO medicuria_hr.position_headcount_plans(id,cell_id,facility_id,position_id,planned_headcount,proposed_by,single_person_allowed) VALUES (?,?,?,?,7,?,true)",forged,cell,facility,pos,both));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_hr.position_headcount_plans WHERE id=? AND single_person_allowed",forged));
  assertThrows(DataAccessException.class,()->db.scoped(one,()->db.jdbc.update("UPDATE medicuria_hr.position_headcount_plans SET single_person_allowed=true WHERE id=?",forged)));
 }
 /** V1565 roster: a roster and the hours worked. */
 @Test void theSecondPersonForRostersAndHoursIsTheHospitalsChoice(){
  UUID both=k(),s=activeStaff("GR1","1000"),mine=activeStaff("GR2","1000");
  Actor one=a(both,Perm.ROSTER_MANAGE,Perm.ROSTER_REVIEW,Perm.ROSTER_READ,Perm.DEPARTMENT_HEAD_MANAGE,Perm.ATTENDANCE_CAPTURE,Perm.ATTENDANCE_REVIEW);
  LocalDate day=LocalDate.parse("2026-11-12");Instant in=Instant.parse("2026-10-05T07:00:00Z");
  Map<String,Object> early=body(ok(time.createRoster(one,k(),new RosterRequest(dept,day,day))));
  Map<String,Object> hours=body(ok(time.capture(one,k(),new AttendanceRequest(s,LocalDate.parse("2026-10-05"),in,in.plus(Duration.ofHours(8)),"MANUAL",null))));
  setBySecond("roster_second_person_required",0);
  Map<String,Object> sent=body(ok(time.submit(one,k(),id(early),new TimeService.Transition(ver(early)))));
  assertEquals("reviewer_must_be_independent",code(()->time.review(one,k(),id(early),new TimeService.Decision(ver(sent),true,null))),"what already waits keeps its rule");
  assertEquals(false,time.getRoster(one,id(early)).get("canApprove"));
  refusedByTheDatabase(one,"rosters",id(early),"status='PUBLISHED',reviewed_at=clock_timestamp(),reviewed_by=?");
  assertEquals("reviewer_must_be_independent",code(()->time.decideAttendance(one,k(),id(hours),new TimeService.Decision(ver(hours),true,null))));
  LocalDate next=day.plusDays(1);
  Map<String,Object> made=body(ok(time.createRoster(one,k(),new RosterRequest(dept,next,next))));
  Map<String,Object> asked=body(ok(time.submit(one,k(),id(made),new TimeService.Transition(ver(made)))));
  assertEquals(true,time.getRoster(one,id(made)).get("canApprove"));
  assertEquals("PUBLISHED",body(ok(time.review(one,k(),id(made),new TimeService.Decision(ver(asked),true,null)))).get("status"));oneLineSaysOnePerson(id(made));
  // hours are paid: both files need an account, and nobody approves their own
  Map<String,Object> later=body(ok(time.capture(one,k(),new AttendanceRequest(s,LocalDate.parse("2026-10-06"),in.plus(Duration.ofDays(1)),in.plus(Duration.ofHours(32)),"MANUAL",null))));
  TimeService.Decision yes=new TimeService.Decision(ver(later),true,null);
  link(mine,both);assertEquals("second_person_no_account",code(()->time.decideAttendance(one,k(),id(later),yes)));
  refusedByTheDatabase(one,"attendance_records",id(later),"status='APPROVED',decided_at=clock_timestamp(),decided_by=?");
  link(mine,null);link(s,both);assertEquals("decider_is_subject",code(()->time.decideAttendance(one,k(),id(later),yes)));
  link(s,k());link(mine,both);assertEquals("APPROVED",body(ok(time.decideAttendance(one,k(),id(later),yes))).get("status"));oneLineSaysOnePerson(id(later));
 }
 /** V1565 pay lists: bank layout, grade, grade of a person, allowance type, overtime rate. */
 @Test void theSecondPersonForPayListsIsTheHospitalsChoiceAndNeverOpensOnesOwnPay(){
  UUID both=k(),s=activeStaff("GL1","1000"),mine=activeStaff("GL2","1000");
  Actor one=a(both,Perm.PAYROLL_PREPARE,Perm.PAYROLL_APPROVE,Perm.PAYROLL_READ,Perm.RULES_MANAGE,Perm.RULES_APPROVE,Perm.STAFF_READ);
  PayRegisters reg=new PayRegisters(db);PayCatalogService cat=new PayCatalogService(db);
  Map<String,Object> waits=body(ok(reg.proposeGrade(one,k(),new PayRegisters.GradeRequest("G0","Grade 0","Grade 0","100000","2000",null))));
  setBySecond("pay_second_person_required",0);
  link(mine,both);
  assertEquals("approver_must_be_independent",code(()->reg.decideGrade(one,k(),id(waits),new PayRegisters.Decision(1,true,null))),"what already waits keeps its rule");
  Map<String,Object> layout=body(ok(reg.proposeLayout(one,k(),new PayRegisters.LayoutRequest("Afriland",List.of("STAFF_NUMBER","ACCOUNT","AMOUNT"),"SEMICOLON",true))));
  ok(reg.decideLayout(one,k(),id(layout),new PayRegisters.Decision(1,true,null)));oneLineSaysOnePerson(id(layout));
  Map<String,Object> grade=body(ok(reg.proposeGrade(one,k(),new PayRegisters.GradeRequest("G1","Grade 1","Grade 1","100000","2000",null))));
  link(mine,null);assertEquals("second_person_no_account",code(()->reg.decideGrade(one,k(),id(grade),new PayRegisters.Decision(1,true,null))));link(mine,both);
  ok(reg.decideGrade(one,k(),id(grade),new PayRegisters.Decision(1,true,null)));oneLineSaysOnePerson(id(grade));
  LocalDate from=LocalDate.parse("2026-12-01");
  Map<String,Object> step=body(ok(reg.proposeGradeAssignment(one,k(),s,new PayRegisters.GradeAssignmentRequest(id(grade),2,from,"Appointment"))));
  assertEquals("second_person_no_account",code(()->reg.decideGradeAssignment(one,k(),id(step),new PayRegisters.Decision(1,true,null))));
  link(s,k());ok(reg.decideGradeAssignment(one,k(),id(step),new PayRegisters.Decision(1,true,null)));oneLineSaysOnePerson(id(step));
  // the grade the decider is paid by
  Map<String,Object> own=body(ok(reg.proposeGradeAssignment(prep,k(),mine,new PayRegisters.GradeAssignmentRequest(id(grade),1,from,"Appointment"))));
  ok(reg.decideGradeAssignment(approver,k(),id(own),new PayRegisters.Decision(1,true,null)));
  Map<String,Object> raise=body(ok(reg.proposeGradeChange(one,k(),id(grade),new PayRegisters.GradeChange(2,"900000","2000","more"))));
  assertEquals("decider_is_subject",code(()->reg.decideGrade(one,k(),id(raise),new PayRegisters.Decision(1,true,null))));
  refusedByTheDatabase(one,"pay_grades",id(raise),"status='REJECTED',decision_note='x',decided_at=clock_timestamp(),decided_by=?");
  // an allowance type is a list entry; an overtime rate pays everybody who has a contract
  Map<String,Object> type=body(ok(cat.proposeAllowanceType(one,k(),new PayCatalogService.AllowanceTypeRequest("night","Night cover","Garde de nuit","15000",true,"list"))));
  PayCatalogService.CatalogueDecision yes=new PayCatalogService.CatalogueDecision(1,"APPROVE",null);
  ok(cat.decideAllowanceType(one,k(),id(type),yes));oneLineSaysOnePerson(id(type));
  Map<String,Object> rate=body(ok(cat.proposeOvertimeRate(one,k(),new PayCatalogService.OvertimeRateRequest("SUNDAY","Sunday","Dimanche","50","list",null))));
  assertEquals("decider_is_subject",code(()->cat.decideOvertimeRate(one,k(),id(rate),yes)));
  refusedByTheDatabase(one,"overtime_rates",id(rate),"status='APPROVED',decided_at=clock_timestamp(),decided_by=?");
  link(mine,null);assertEquals("second_person_no_account",code(()->cat.decideOvertimeRate(one,k(),id(rate),yes)));
  ok(cat.decideOvertimeRate(rulesChecker,k(),id(rate),yes));
 }
 /** V1565 pay: that the salaries were paid. A run that pays the confirmer needs somebody else. */
 @Test @SuppressWarnings("unchecked") void theSecondPersonWhoConfirmsAPaymentIsTheHospitalsChoice(){
  Map<String,Object> run=approvedRun("400000","250000");
  UUID both=k(),mine=id(body(ok(staff.onboard(officer,k(),new OnboardRequest("PC9","Given","Family",dept,pos,HIRE,"STANDARD",null))))),paid=admin.queryForObject("SELECT id FROM medicuria_hr.staff WHERE staff_number='S1'",UUID.class);
  setBySecond("pay_second_person_required",0);
  Actor one=a(both,Perm.PAYMENT_INSTRUCT,Perm.PAYMENT_CONFIRM,Perm.PAYROLL_READ);
  ok(payroll.instruct(one,k(),id(run),new PayrollService.Transition(ver(run))));
  List<Map<String,Object>> items=(List<Map<String,Object>>)payroll.listInstructions(prep,id(run)).get("items");
  Map<String,Object> i1=items.get(0);
  Confirmation yes=new Confirmation(true,"PROV-ONE-1",i1.get("amount").toString(),"XAF",clock.instant(),null);
  assertEquals("second_person_no_account",code(()->payroll.confirm(one,k(),id(i1),yes)));
  link(paid,both);assertEquals("decider_is_subject",code(()->payroll.confirm(one,k(),id(i1),yes)),"the run pays the one who confirms");
  refusedByTheDatabase(one,"payment_instructions",id(i1),"status='CONFIRMED',provider_ref='PROV-RAW-1',confirmed_amount=amount,confirmed_at=clock_timestamp(),confirmed_by=?");
  link(paid,null);link(mine,both);ok(payroll.confirm(one,k(),id(i1),yes));oneLineSaysOnePerson(id(i1));
 }
 /** Qualifications that Human Resources entered: both choices, the row that already waits, and one's own file. */
 @Test void aQualificationIsCheckedByASecondPersonUnlessTheHospitalChoseOtherwise(){
  ProfileService profile=new ProfileService(db);UUID holder=k(),hr=k(),s=activeStaff("QL1","1000"),mine=activeStaff("QL2","1000");
  link(s,holder);link(mine,hr);
  Actor person=a(holder,Perm.SELF_PROFILE),one=a(hr,Perm.STAFF_MANAGE,Perm.STAFF_APPROVE),self=a(holder,Perm.SELF_PROFILE,Perm.STAFF_APPROVE);
  ProfileService.CredentialDecision yes=new ProfileService.CredentialDecision(1,true,null);
  UUID first=id(body(ok(profile.addMyCredential(person,k(),new ProfileService.CredentialRequest("LICENCE","Medical licence","L-1","Council",LocalDate.parse("2025-01-01"),LocalDate.parse("2027-01-01"),"File 12")))));
  assertEquals("approver_must_be_independent",code(()->profile.decideCredential(self,k(),first,yes)),"never one's own qualification");
  ok(profile.decideCredential(manager,k(),first,yes));
  UUID waits=id(body(ok(profile.renewCredential(one,k(),first,new ProfileService.RenewCredential("L-2",LocalDate.parse("2026-01-01"),LocalDate.parse("2028-01-01"),"File 13")))));
  assertEquals("approver_must_be_independent",code(()->profile.decideCredential(one,k(),waits,yes)),"yes is the default");
  setBySecond("qualification_second_person_required",0);
  assertEquals("approver_must_be_independent",code(()->profile.decideCredential(one,k(),waits,yes)),"what already waits keeps its rule");
  ok(profile.decideCredential(manager,k(),waits,yes));
  UUID next=id(body(ok(profile.renewCredential(one,k(),waits,new ProfileService.RenewCredential("L-3",LocalDate.parse("2026-02-01"),LocalDate.parse("2029-01-01"),"File 14")))));
  assertEquals("approver_must_be_independent",code(()->profile.decideCredential(self,k(),next,yes)),"the holder never decides");
  assertThrows(RuntimeException.class,()->db.scoped(self,()->db.jdbc.update("UPDATE medicuria_hr.staff_credentials SET status='VERIFIED',decided_by=?,decided_at=clock_timestamp(),version=version+1 WHERE id=?",holder,next)));
  link(mine,null);
  assertEquals("second_person_no_account",code(()->profile.decideCredential(one,k(),next,yes)));
  link(mine,hr);
  ok(profile.decideCredential(one,k(),next,yes));
 }
 /** The person who asks for leave reads the hospital's notice. */
 @Test void myLeaveNamesTheNoticeTheHospitalAsksFor(){
  UUID account=k();Actor person=a(account,Perm.SELF_PROFILE);
  assertNull(time.myLeave(person).get("noticeDays"),"no staff file, no notice");
  link(activeStaff("NO1","1000"),account);
  assertEquals(15L,((Number)time.myLeave(person).get("noticeDays")).longValue());
  set("leave_notice_days",3);
  assertEquals(3L,((Number)time.myLeave(person).get("noticeDays")).longValue());
 }
 /** V1564 and the limits that were fixed numbers. */
 @Test void theLengthOfShiftsAndRostersIsTheHospitalsChoice(){
  assertEquals("invalid_template",code(()->time.createTemplate(rosterMgr,k(),new TemplateRequest("LONG","08:00",1200))));
  LocalDate from=LocalDate.parse("2027-02-01");
  assertEquals("invalid_roster",code(()->time.createRoster(rosterMgr,k(),new RosterRequest(dept,from,from.plusDays(63)))));
  set("shift_max_minutes",1440);set("roster_max_days",90);
  ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("LONG","08:00",1200)));
  ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,from,from.plusDays(89))));
  assertEquals("invalid_roster",code(()->time.createRoster(rosterMgr,k(),new RosterRequest(dept,from.plusDays(200),from.plusDays(290)))));
 }
 UUID activeStaff(String number,String base){return activeStaff(number,base,"MONTHLY");}
 UUID activeStaff(String number,String base,String basis){
  Map<String,Object> s=body(ok(staff.onboard(officer,k(),new OnboardRequest(number,"Given"+number,"Family"+number,dept,pos,HIRE,"STANDARD",null))));
  Map<String,Object> ch=body(ok(staff.requestChange(officer,k(),id(s),new ChangeRequest(ver(s),"ACTIVATE",HIRE,"start of employment",null,null))));
  ok(staff.decideChange(manager,k(),id(ch),new StaffService.Decision(ver(ch),true,null)));
  Map<String,Object> c=body(ok(staff.draftContract(officer,k(),id(s),new ContractRequest(EMP,CTRY,CUR,basis,base,pos,HIRE,null))));
  ok(staff.decideContract(manager,k(),id(c),new StaffService.Decision(ver(c),true,null)));
  Map<String,Object> acc=body(ok(staff.setPaymentAccount(officer,k(),id(s),new AccountRequest("vault:tok:"+number+"00000","****"+number))));
  ok(staff.decideAccountChange(manager,k(),id(acc),new StaffService.Decision(ver(acc),true,null)));   // an account takes effect only when a different person approves
  return id(s);
 }
 Map<String,Object> synthRules(){
  return Map.of("schemaVersion",1,"currency",CUR,"rounding",Map.of("mode","HALF_UP","scale",0),"monthlyHours","160","components",List.of(
   Map.of("code","HOUSING","kind","EARNING","type","FIXED","amount","50000"),
   Map.of("code","OT","kind","EARNING","type","OVERTIME","multiplier","1.5"),
   Map.of("code","SYNTH_TAX","kind","DEDUCTION","type","PERCENT_OF_GROSS","rate","0.10"),
   Map.of("code","SYNTH_SOCIAL","kind","DEDUCTION","type","PERCENT_OF_BASIC","rate","0.04","cap","20000")));
 }
 UUID approvedRules(){
  Map<String,Object> r=body(ok(payroll.createRuleSet(rulesMaker,k(),new RuleSetRequest(CTRY,EMP,CUR,LocalDate.parse("2026-01-01"),synthRules(),"SYNTHETIC test fixture, not a statutory instrument"))));
  ok(payroll.decideRuleSet(rulesChecker,k(),id(r),new PayrollService.Decision(ver(r),true,null)));
  return id(r);
 }
 UUID openPeriod(){
  return id(body(ok(payroll.createPeriod(prep,k(),new PeriodRequest(EMP,CTRY,CUR,LocalDate.parse("2026-10-01"),LocalDate.parse("2026-10-31"))))));
 }
 /** The accountant's check of a sent run (V1537): when the hospital chose three steps the director can approve only afterwards. */
 Map<String,Object> checked(Map<String,Object> sent){
  return body(ok(payroll.check(accountant,k(),id(sent),new PayrollService.Transition(ver(sent)))));
 }
 /** A run that is calculated, sent and checked by the accountant: SUBMITTED, waiting for the director. */
 Map<String,Object> submittedRun(UUID period){
  Map<String,Object> run=body(ok(payroll.calculate(prep,k(),period)));
  return checked(body(ok(payroll.submit(prep,k(),id(run),new PayrollService.Transition(ver(run))))));
 }
 Map<String,Object> approvedRun(String...bases){
  for(int i=0;i<bases.length;i++)activeStaff("S"+(i+1),bases[i]);
  approvedRules();UUID p=openPeriod();Map<String,Object> sub=submittedRun(p);
  return body(ok(payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),true,null,true))));
 }
 String st(String table,UUID id){return admin.queryForObject("SELECT status FROM medicuria_hr."+table+" WHERE id=?",String.class,id);}
 long count(String sql,Object...args){return admin.queryForObject(sql,Long.class,args);}
 /** The hospital switches hr_occupational_health_visible_to_hr off (owner default is on, 2026-12-19). */
 void hideConfidentialFromHr(){
  new FacilitySettings(db).change(a(k(),Perm.RULES_MANAGE,Perm.ROSTER_READ),k(),"hr_occupational_health_visible_to_hr",new FacilitySettings.Change(0,settingVersion("hr_occupational_health_visible_to_hr"),"Test: confidential rule"));
 }
 /** Current version of a facility setting (0 when never set): a change must name the version it replaces. */
 long settingVersion(String key){return count("SELECT COALESCE(max(version),0) FROM medicuria_hr.facility_settings WHERE cell_id=? AND facility_id=? AND setting_key=?",cell,facility,key);}

 // ---------------------------------------------------------------- workforce, lifecycle, security of records
 /** Reception "Team & roster": the published unit roster for a day; own unit for any linked staff, other units only with roster_read, facility-scoped. */
 @Test void unitShiftsShowThePublishedRosterOfOwnUnitOnly(){
  UUID nurse=k();
  UUID staffId=activeStaff("R401","1000"),colleague=activeStaff("R402","1000");
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",nurse,staffId);
  Actor self=a(nurse,Perm.SELF_PROFILE);
  LocalDate day=LocalDate.parse("2026-11-12");
  UUID template=id(body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("RDAY","08:00",480)))));
  UUID roster=id(body(ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,day,day)))));
  for(UUID id:List.of(staffId,colleague))ok(time.addShift(rosterMgr,k(),roster,new ShiftRequest(template,id,day,false)));
  // not yet published: nothing shows
  assertEquals(List.of(),time.unitShifts(self,day.toString(),null).get("items"));
  var submitted=body(ok(time.submit(rosterMgr,k(),roster,new TimeService.Transition(1))));
  ok(time.review(rosterRev,k(),roster,new TimeService.Decision(ver(submitted),true,null)));
  // empty unit = my own unit; the explicit code gives the same answer
  var mine=time.unitShifts(self,day.toString(),null);
  assertEquals("WARD1",((Map<?,?>)mine.get("unit")).get("code"));
  var items=(List<?>)mine.get("items");
  assertEquals(2,items.size());
  var first=(Map<?,?>)items.getFirst();
  assertTrue(first.keySet().containsAll(Set.of("staffId","staffNumber","displayName","role","shiftId","shiftCode","startsAt","endsAt","state")));
  assertTrue(Set.of("ON_LEAVE","CLOCKED_IN","FINISHED","UPCOMING","DUE").contains(first.get("state")));
  assertEquals(2,((List<?>)time.unitShifts(self,day.toString(),"WARD1").get("items")).size());
  assertEquals(List.of(),time.unitShifts(self,day.plusDays(2).toString(),null).get("items"));
  // Leave approved after the roster was published: the roster and the day list say the same, and neither tells the kind of leave.
  UUID lt=id(body(ok(time.createLeaveType(manager,k(),new LeaveTypeRequest("UNPAID",false,"0","0")))));
  Map<String,Object> leave=body(ok(time.requestLeave(rosterMgr,k(),new LeaveRequestIn(colleague,lt,day,day))));
  leave=body(ok(time.decideLeave(manager,k(),id(leave),new TimeService.Decision(ver(leave),true,null))));
  for(var x:(List<?>)time.getRoster(rosterMgr,roster).get("shifts")){
   var shift=(Map<?,?>)x;
   assertEquals(colleague.toString().equals(String.valueOf(shift.get("staffId"))),shift.get("onLeave"));
   assertTrue(shift.containsKey("givenName")&&shift.containsKey("signInId")&&!shift.containsKey("leaveType"));
  }
  assertEquals(1L,((List<?>)time.unitShifts(self,day.toString(),null).get("items")).stream().filter(x->"ON_LEAVE".equals(((Map<?,?>)x).get("state"))).count());
  // Leave of the next day does not touch a shift that started before it; a suspended person is not on the list.
  admin.update("UPDATE medicuria_hr.staff SET status='SUSPENDED' WHERE id=?",colleague);
  assertEquals(1,((List<?>)time.unitShifts(self,day.toString(),null).get("items")).size());
  admin.update("UPDATE medicuria_hr.staff SET status='ACTIVE' WHERE id=?",colleague);
  // another unit: refused to plain staff, allowed with roster_read
  ok(staff.createDepartment(officer,k(),new DeptRequest("RECEPT","Reception")));
  assertEquals("permission_denied",code(()->time.unitShifts(self,day.toString(),"RECEPT")));
  assertEquals(List.of(),time.unitShifts(a(k(),Perm.ROSTER_READ),day.toString(),"RECEPT").get("items"));
  assertEquals(2,((List<?>)time.unitShifts(a(k(),Perm.ROSTER_READ),day.toString(),"WARD1").get("items")).size());
  // bad input, no permission, unlinked person, other facility
  assertEquals("invalid_field",code(()->time.unitShifts(self,"12/11/2026",null)));
  assertEquals("invalid_field",code(()->time.unitShifts(self,day.toString(),"ward 1")));
  assertEquals("permission_denied",code(()->time.unitShifts(a(nurse),day.toString(),null)));
  assertEquals("staff_record_not_linked",code(()->time.unitShifts(a(k(),Perm.SELF_PROFILE),day.toString(),null)));
  assertNotEquals("NO_ERROR",code(()->time.unitShifts(new Actor(k(),cell,k(),Set.of(Perm.ROSTER_READ)),day.toString(),"WARD1")),"another facility never sees this unit");
 }

 @Test void lifecycleIsDatedMakerCheckerAndEndsContractsOnTermination(){
  UUID s=activeStaff("S1","400000");
  Map<String,Object> cur=staff.get(manager,s);
  assertEquals("ACTIVE",cur.get("status"));
  Map<String,Object> sus=body(ok(staff.requestChange(officer,k(),s,new ChangeRequest(ver(cur),"SUSPEND",LocalDate.parse("2026-11-07"),"investigation",null,null))));
  assertEquals("approver_must_be_independent",code(()->staff.decideChange(a(officerId,Perm.STAFF_APPROVE),k(),id(sus),new StaffService.Decision(ver(sus),true,null))));
  assertEquals("permission_denied",code(()->staff.decideChange(officer,k(),id(sus),new StaffService.Decision(ver(sus),true,null))));
  assertEquals("duplicate_record",code(()->staff.requestChange(officer,k(),s,new ChangeRequest(ver(cur),"SUSPEND",LocalDate.parse("2026-11-07"),"again",null,null))));
  ok(staff.decideChange(manager,k(),id(sus),new StaffService.Decision(ver(sus),true,null)));
  assertEquals("SUSPENDED",staff.get(manager,s).get("status"));
  // invalid transitions and dates
  Map<String,Object> now=staff.get(manager,s);
  assertEquals("invalid_transition",code(()->staff.requestChange(officer,k(),s,new ChangeRequest(ver(now),"SUSPEND",LocalDate.parse("2026-11-07"),"x",null,null))));
  assertEquals("effective_date_conflict",code(()->staff.requestChange(officer,k(),s,new ChangeRequest(ver(now),"REINSTATE",LocalDate.parse("2026-06-01"),"x",null,null))),"before the last change");
  assertEquals("stale_version",code(()->staff.requestChange(officer,k(),s,new ChangeRequest(1,"REINSTATE",LocalDate.parse("2026-11-07"),"x",null,null))));
  // reinstate then terminate in the future: scheduled until apply-due
  Map<String,Object> re=body(ok(staff.requestChange(officer,k(),s,new ChangeRequest(ver(now),"REINSTATE",LocalDate.parse("2026-11-07"),"cleared",null,null))));
  ok(staff.decideChange(manager,k(),id(re),new StaffService.Decision(ver(re),true,null)));
  Map<String,Object> now2=staff.get(manager,s);
  Map<String,Object> term=body(ok(staff.requestChange(officer,k(),s,new ChangeRequest(ver(now2),"TERMINATE",LocalDate.parse("2026-12-31"),"resignation",null,null))));
  assertEquals("SCHEDULED",body(ok(staff.decideChange(manager,k(),id(term),new StaffService.Decision(ver(term),true,null)))).get("status"));
  assertEquals("ACTIVE",staff.get(manager,s).get("status"),"future-dated change is not applied yet");
  assertEquals(0,((Number)body(ok(staff.applyDue(manager,k()))).get("applied")).intValue());
  clock.now=Instant.parse("2027-01-02T06:00:00Z");
  assertEquals(1,((Number)body(ok(staff.applyDue(manager,k()))).get("applied")).intValue());
  assertEquals("TERMINATED",staff.get(manager,s).get("status"));
  assertEquals("ENDED",admin.queryForObject("SELECT status FROM medicuria_hr.contracts WHERE staff_id=?",String.class,s));
  assertEquals("2026-12-31",admin.queryForObject("SELECT termination_date::text FROM medicuria_hr.staff WHERE id=?",String.class,s));
  // rehire must be after termination
  Map<String,Object> t=staff.get(manager,s);
  assertEquals("effective_date_conflict",code(()->staff.requestChange(officer,k(),s,new ChangeRequest(ver(t),"REHIRE",LocalDate.parse("2026-12-31"),"x",null,null))));
  Map<String,Object> rh=body(ok(staff.requestChange(officer,k(),s,new ChangeRequest(ver(t),"REHIRE",LocalDate.parse("2027-02-01"),"returned",null,null))));
  clock.now=Instant.parse("2027-02-02T06:00:00Z");
  ok(staff.decideChange(manager,k(),id(rh),new StaffService.Decision(ver(rh),true,null)));
  assertEquals("ACTIVE",staff.get(manager,s).get("status"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.staff SET status='TERMINATED' WHERE id=?",s),"terminated needs a termination date (CHECK)");
  assertEquals(0L,count("SELECT count(*) FROM medicuria_hr.audit_events e LEFT JOIN medicuria_hr.outbox o USING(event_id) WHERE o.event_id IS NULL"));
 }
 @Test void contractsAreVersionedImmutableAndIndependentlyApproved(){
  UUID s=activeStaff("S1","400000");
  Map<String,Object> c2=body(ok(staff.draftContract(officer,k(),s,new ContractRequest(EMP,CTRY,CUR,"MONTHLY","450000",pos,LocalDate.parse("2026-07-01"),null))));
  assertEquals(2,((Number)c2.get("contractVersion")).intValue());
  assertEquals("approver_must_be_independent",code(()->staff.decideContract(a(officerId,Perm.CONTRACT_APPROVE),k(),id(c2),new StaffService.Decision(ver(c2),true,null))));
  ok(staff.decideContract(manager,k(),id(c2),new StaffService.Decision(ver(c2),true,null)));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.contracts WHERE status='ACTIVE'"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.contracts WHERE status='SUPERSEDED'"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.contracts SET base_amount=1 WHERE id=?",id(c2)));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.contracts"));
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_hr.contracts(id,cell_id,facility_id,staff_id,contract_version,employer_code,country_code,currency,pay_basis,base_amount,position_id,effective_from,status,created_by,approved_by,version) "+
   "SELECT gen_random_uuid(),cell_id,facility_id,staff_id,99,employer_code,country_code,currency,pay_basis,base_amount,position_id,effective_from,'ACTIVE',created_by,approved_by,1 FROM medicuria_hr.contracts WHERE status='ACTIVE'"),"two ACTIVE contracts");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.contracts SET approved_by=created_by WHERE id=?",id(c2)));
 }
 /** An approved renewal: a contract of the same employer from the given day. */
 void renew(UUID s,String base,String from){
  Map<String,Object> c=body(ok(staff.draftContract(officer,k(),s,new ContractRequest(EMP,CTRY,CUR,"MONTHLY",base,pos,LocalDate.parse(from),null))));
  ok(staff.decideContract(manager,k(),id(c),new StaffService.Decision(ver(c),true,null)));
 }
 @Test void anEarlyRenewalKeepsThePersonInThePayRun(){
  UUID later=activeStaff("S1","400000"),inside=activeStaff("S2","220000");
  renew(later,"900000","2027-01-01");renew(inside,"440000","2026-10-15");
  approvedRules();
  Map<String,Object> run=body(ok(payroll.calculate(prep,k(),openPeriod())));
  assertEquals(2,((Number)run.get("staffCount")).intValue(),"nobody drops out of the run");
  assertEquals(0,new BigDecimal("450000").compareTo(admin.queryForObject("SELECT gross FROM medicuria_hr.payroll_lines WHERE staff_id=?",BigDecimal.class,later)),"the current contract until the renewal starts");
  // October 2026 has 22 working days, 10 of them before the 15th: 220000 x 10/22 + 440000 x 12/22 + 50000 housing once
  assertEquals(0,new BigDecimal("390000").compareTo(admin.queryForObject("SELECT gross FROM medicuria_hr.payroll_lines WHERE staff_id=?",BigDecimal.class,inside)));
 }
 @Test void leavingBeforeAnApprovedRenewalStartsEndsTheRunningContract(){
  UUID s=activeStaff("S1","400000");renew(s,"900000","2027-02-01");
  Map<String,Object> cur=staff.get(manager,s);
  Map<String,Object> t=body(ok(staff.requestChange(officer,k(),s,new ChangeRequest(ver(cur),"TERMINATE",LocalDate.parse("2026-12-31"),"resignation",null,null))));
  ok(staff.decideChange(manager,k(),id(t),new StaffService.Decision(ver(t),true,null)));
  clock.now=Instant.parse("2027-01-02T06:00:00Z");
  ok(staff.applyDue(manager,k()));
  assertEquals("2026-12-31",admin.queryForObject("SELECT effective_to::text FROM medicuria_hr.contracts WHERE staff_id=? AND status='ENDED'",String.class,s));
  assertEquals("REJECTED",admin.queryForObject("SELECT status FROM medicuria_hr.contracts WHERE staff_id=? AND contract_version=2",String.class,s));
 }
 @Test void compensationAndConfidentialRecordsAreProtectedAtApiAndDatabaseLevel()throws Exception{
  UUID s=activeStaff("S1","400000");
  assertFalse(staff.get(reader,s).containsKey("contracts"),"no compensation without comp_read");
  assertTrue(staff.get(officer,s).containsKey("contracts"));
  var page=staff.list(reader,null,null,null,0,25);
  assertFalse(page.toString().contains("400000"),"directory never shows pay");
  assertFalse(db.encode(admin.queryForList("SELECT details::text FROM medicuria_hr.audit_events")).contains("400000"),"amounts never reach audit/outbox");
  assertFalse(db.encode(admin.queryForList("SELECT payload::text FROM medicuria_hr.outbox")).contains("400000"));
  // owner decision 2026-12-19: HR staff readers see confidential files by default; this test covers the hospital that switches it off
  hideConfidentialFromHr();
  // confidential classification
  assertEquals("permission_denied",code(()->staff.onboard(officer,k(),new OnboardRequest("EXEC1","A","B",dept,pos,HIRE,"CONFIDENTIAL",null))));
  Map<String,Object> ex=body(ok(staff.onboard(officerConf,k(),new OnboardRequest("EXEC1","Exec","Utive",dept,pos,HIRE,"CONFIDENTIAL",null))));
  assertEquals(2L,((Number)staff.list(officerConf,null,null,null,0,50).get("total")).longValue());
  assertEquals(1L,((Number)staff.list(officer,null,null,null,0,50).get("total")).longValue(),"hidden by row-level security");
  assertEquals("not_found",code(()->staff.get(officer,id(ex))));
  try(Connection c=runtimeDs.getConnection()){
   c.setAutoCommit(false);
   try(PreparedStatement ps=c.prepareStatement("SELECT set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true),set_config('medicuria.hr_conf','off',true)")){ps.setString(1,cell.toString());ps.setString(2,facility.toString());ps.execute();}
   try(Statement q=c.createStatement();ResultSet rs=q.executeQuery("SELECT count(*) FROM medicuria_hr.staff WHERE classification='CONFIDENTIAL'")){rs.next();assertEquals(0,rs.getInt(1));}
   c.rollback();
  }
  // KNOWN GAP pinned honestly (see M24 gap document, PII at rest): the idempotency store keeps full reply bodies, which include names and contract amounts.
  // Audit and outbox are minimal (asserted above) but command_idempotency is not; there is no retention job and no column encryption. If this assertion starts failing,
  // someone fixed the gap: update the document and flip the assertion.
  assertTrue(db.encode(admin.queryForList("SELECT response::text FROM medicuria_hr.command_idempotency")).contains("400000"),"idempotency replies currently retain contract amounts");
  assertEquals("invalid_account",code(()->staff.setPaymentAccount(officer,k(),s,new AccountRequest("1234 5678 9012","****"))),"raw account numbers are refused; only vault tokens");
  assertEquals(0L,count("SELECT count(*) FROM medicuria_hr.payment_accounts WHERE account_token ~ '^[0-9 ]+$'"));
 }

 // ---------------------------------------------------------------- payroll engine and controls
 @Test void payrollCalculatesExactlyAndRunResultsAreImmutable(){
  Map<String,Object> run=approvedRun("400000","250005");
  assertEquals("APPROVED",run.get("status"));
  var lines=payroll.getRun(prep,id(run));
  for(String k:List.of("periodStart","periodEnd","employerCode","countryCode"))assertNotNull(lines.get(k),k);  // the page names its month and employer
  @SuppressWarnings("unchecked") List<Map<String,Object>> ls=(List<Map<String,Object>>)lines.get("lines");
  // basic 400000 + housing 50000 = 450000 gross; tax 10% of gross = 45000; social 4% of basic = 16000 (below cap) => net 389000
  Map<String,Object> s1=ls.stream().filter(l->"S1".equals(l.get("staffNumber"))).findFirst().orElseThrow();
  assertEquals(0,new BigDecimal("450000").compareTo((BigDecimal)s1.get("gross")));
  assertEquals(0,new BigDecimal("389000").compareTo((BigDecimal)s1.get("net")));
  // 250005: +50000 = 300005 gross; half-up per line: tax 30000.5 => 30001, social 10000.2 => 10000 (below cap) => net 260004
  Map<String,Object> s2=ls.stream().filter(l->"S2".equals(l.get("staffNumber"))).findFirst().orElseThrow();
  assertEquals(0,new BigDecimal("260004").compareTo((BigDecimal)s2.get("net")));
  assertEquals(0,new BigDecimal("649004").compareTo((BigDecimal)run.get("totalNet")));
  assertEquals(2,((Number)run.get("staffCount")).intValue());
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.payroll_lines SET net=1"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.payroll_lines"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.payroll_runs SET total_net=1 WHERE id=?",id(run)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.payroll_runs SET status='CALCULATED' WHERE id=?",id(run)),"no backwards state change");
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.payroll_runs"));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_hr.payroll_lines WHERE net<>gross-total_deductions"));
 }
 @Test void employerChargesComeFromTheRuleSetLeaveNetUnchangedAndAreRefusedToOtherRolesAndFacilities(){
  activeStaff("S1","400000");
  Map<String,Object> rules=new LinkedHashMap<>(synthRules());
  List<Map<String,Object>> comps=new ArrayList<>(synthRulesComponents());
  comps.add(Map.of("code","SYNTH_ER_SOCIAL","kind","EMPLOYER_CONTRIBUTION","type","PERCENT_OF_GROSS","rate","0.10","cap","30000"));
  comps.add(Map.of("code","SYNTH_ER_FIXED","kind","EMPLOYER_CONTRIBUTION","type","FIXED","amount","1000"));
  rules.put("components",comps);
  Map<String,Object> r=body(ok(payroll.createRuleSet(rulesMaker,k(),new RuleSetRequest(CTRY,EMP,CUR,LocalDate.parse("2026-01-01"),rules,"SYNTHETIC test fixture, not a statutory instrument"))));
  ok(payroll.decideRuleSet(rulesChecker,k(),id(r),new PayrollService.Decision(ver(r),true,null)));
  Map<String,Object> run=body(ok(payroll.calculate(prep,k(),openPeriod())));
  // gross 450000, net 389000 exactly as without employer components; employer = min(45000,30000) + 1000 = 31000
  assertEquals(0,new BigDecimal("389000").compareTo((BigDecimal)run.get("totalNet")));
  assertEquals(0,new BigDecimal("31000").compareTo((BigDecimal)run.get("totalEmployerCharges")));
  @SuppressWarnings("unchecked") Map<String,Object> line=((List<Map<String,Object>>)payroll.getRun(prep,id(run)).get("lines")).get(0);
  assertEquals(0,new BigDecimal("31000").compareTo((BigDecimal)line.get("employerCharges")));
  // the stored hash covers the employer figure and still verifies at approval
  Map<String,Object> sub=checked(body(ok(payroll.submit(prep,k(),id(run),new PayrollService.Transition(ver(run))))));
  ok(payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),true,null,true)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.payroll_runs SET total_employer_charges=0 WHERE id=?",id(run)),"employer total is immutable");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.payroll_lines SET employer_charges=0"),"lines are append-only");
  // wrong role is refused; another facility sees no run
  assertEquals("permission_denied",code(()->payroll.getRun(a(UUID.randomUUID(),Perm.STAFF_READ),id(run))));
  assertEquals("permission_denied",code(()->payroll.listRuns(a(UUID.randomUUID(),Perm.STAFF_READ),null,0,10)));
  Actor elsewhere=new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Set.of(Perm.PAYROLL_READ,Perm.RECONCILE));
  assertEquals("not_found",code(()->payroll.getRun(elsewhere,id(run))));
  assertEquals(0,((Number)payroll.listRuns(elsewhere,null,0,10).get("total")).intValue());
 }
 @SuppressWarnings("unchecked") List<Map<String,Object>> synthRulesComponents(){return (List<Map<String,Object>>)synthRules().get("components");}
 @Test void rulesAreVersionedApprovedInDataNeverHardCoded(){
  activeStaff("S1","400000");UUID p=openPeriod();
  assertEquals("rules_not_approved",code(()->payroll.calculate(prep,k(),p)),"no approved rules => no payroll, no assumed rates");
  Map<String,Object> r=body(ok(payroll.createRuleSet(rulesMaker,k(),new RuleSetRequest(CTRY,EMP,CUR,LocalDate.parse("2026-01-01"),synthRules(),"synthetic"))));
  assertEquals("rules_not_approved",code(()->payroll.calculate(prep,k(),p)),"a DRAFT rule set is not usable");
  assertEquals("approver_must_be_independent",code(()->payroll.decideRuleSet(a(rulesMakerId,Perm.RULES_APPROVE),k(),id(r),new PayrollService.Decision(ver(r),true,null))));
  assertEquals("invalid_rule_set",code(()->payroll.createRuleSet(rulesMaker,k(),new RuleSetRequest(CTRY,EMP,"EUR",LocalDate.parse("2026-01-01"),synthRules(),"x"))),"currency mismatch inside rules");
  ok(payroll.decideRuleSet(rulesChecker,k(),id(r),new PayrollService.Decision(ver(r),true,null)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.rule_sets SET rules='{}'::jsonb WHERE id=?",id(r)));
  Map<String,Object> r2=body(ok(payroll.createRuleSet(rulesMaker,k(),new RuleSetRequest(CTRY,EMP,CUR,LocalDate.parse("2026-12-01"),synthRules(),"synthetic v2"))));
  assertEquals(2,((Number)r2.get("ruleVersion")).intValue());
  assertEquals("invalid_rule_set",code(()->payroll.createRuleSet(rulesMaker,k(),new RuleSetRequest(CTRY,EMP,CUR,LocalDate.parse("2026-12-01"),Map.of("schemaVersion",1,"currency",CUR,"rounding",Map.of("mode","HALF_UP","scale",0),"monthlyHours","160",
   "components",List.of(Map.of("code","X","kind","EARNING","type","FIXED","amount",12.5))),"float money"))));
  // a second country/employer/currency coexists with its own rules
  Map<String,Object> ke=body(ok(payroll.createRuleSet(rulesMaker,k(),new RuleSetRequest("KE","OTHER-EMP","KES",LocalDate.parse("2026-01-01"),
   Map.of("schemaVersion",1,"currency","KES","rounding",Map.of("mode","HALF_EVEN","scale",2),"monthlyHours","173.33","components",List.of(Map.of("code","T","kind","DEDUCTION","type","PERCENT_OF_GROSS","rate","0.05"))),"synthetic KE"))));
  assertEquals(1,((Number)ke.get("ruleVersion")).intValue(),"versions are per country and employer");
 }
 @Test void calculationRefusesPeriodsThatCrossAnApprovedPolicyChange(){
  activeStaff("S1","400000");
  UUID initial=approvedRules();
  UUID period=openPeriod();
  LocalDate change=LocalDate.parse("2026-10-15");
  Map<String,Object> draft=body(ok(payroll.createRuleSet(rulesMaker,k(),
   new RuleSetRequest(CTRY,EMP,CUR,change,synthRules(),"Synthetic mid-period revision"))));
  ok(payroll.decideRuleSet(rulesChecker,k(),id(draft),new PayrollService.Decision(ver(draft),true,null)));

  Violation denied=assertThrows(Violation.class,()->payroll.calculate(prep,k(),period));
  assertEquals("rules_not_approved",denied.code());
  assertEquals(List.of("POLICY_DOES_NOT_COVER_FULL_PERIOD"),denied.details());
  assertEquals(0L,count("SELECT count(*) FROM medicuria_hr.payroll_runs"));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_hr.payroll_lines"));

  UUID before=id(body(ok(payroll.createPeriod(prep,k(),
   new PeriodRequest(EMP,CTRY,CUR,LocalDate.parse("2026-09-01"),LocalDate.parse("2026-09-30"))))));
  UUID after=id(body(ok(payroll.createPeriod(prep,k(),
   new PeriodRequest(EMP,CTRY,CUR,LocalDate.parse("2026-11-01"),LocalDate.parse("2026-11-30"))))));
  ok(payroll.calculate(prep,k(),before));
  ok(payroll.calculate(prep,k(),after));
  assertEquals(initial,admin.queryForObject("SELECT rule_set_id FROM medicuria_hr.payroll_runs WHERE period_id=?",UUID.class,before));
  assertEquals(id(draft),admin.queryForObject("SELECT rule_set_id FROM medicuria_hr.payroll_runs WHERE period_id=?",UUID.class,after));
 }
 /** Shipped default: the officer prepares and the director approves, with no accountant between them; nobody approves the run they prepared. */
 @Test void aPayRunNeedsTwoStepsUnlessTheHospitalChoosesThree(){
  // setUp chose three steps, and the history of a setting is permanent: only the test's administrator can take the choice away, to see the shipped value.
  admin.execute("SET session_replication_role=replica; DELETE FROM medicuria_hr.facility_settings WHERE setting_key='pay_run_approval_steps'");
  activeStaff("S1","400000");approvedRules();UUID p=openPeriod();
  Map<String,Object> run=body(ok(payroll.calculate(prep,k(),p)));
  Map<String,Object> sent=body(ok(payroll.submit(prep,k(),id(run),new PayrollService.Transition(ver(run)))));
  assertEquals(2,((Number)sent.get("approvalSteps")).intValue());
  assertEquals("invalid_transition",code(()->payroll.check(accountant,k(),id(sent),new PayrollService.Transition(ver(sent)))),"no separate check in two steps");
  Actor prepAsApprover=a(prepId,Perm.PAYROLL_APPROVE);
  assertEquals("approver_must_be_independent",code(()->payroll.decide(prepAsApprover,k(),id(sent),new PayrollService.Decision(ver(sent),true,null,true))),"never one's own run");
  assertEquals("APPROVED",body(ok(payroll.decide(approver,k(),id(sent),new PayrollService.Decision(ver(sent),true,null,true)))).get("status"));
 }
 @Test void makerCheckerRunApprovalLocksPeriodAndSeparatesDuties(){
  activeStaff("S1","400000");approvedRules();UUID p=openPeriod();
  Map<String,Object> run=body(ok(payroll.calculate(prep,k(),p)));
  assertEquals("run_already_live",code(()->payroll.calculate(prep,k(),p)));
  assertEquals("invalid_transition",code(()->payroll.decide(approver,k(),id(run),new PayrollService.Decision(ver(run),true,null,true))),"must be submitted first");
  Map<String,Object> sent=body(ok(payroll.submit(prep,k(),id(run),new PayrollService.Transition(ver(run)))));
  Actor prepAsApprover=a(prepId,Perm.PAYROLL_APPROVE);
  // three steps chosen: the officer sends, the accountant checks, the director approves, and they are three different people
  assertEquals("invalid_transition",code(()->payroll.decide(approver,k(),id(sent),new PayrollService.Decision(ver(sent),true,null,true))),"no approval before the accountant's check");
  assertEquals("reviewer_must_be_independent",code(()->payroll.check(prepAsApprover,k(),id(sent),new PayrollService.Transition(ver(sent)))),"the preparer cannot check");
  assertEquals("permission_denied",code(()->payroll.check(prep,k(),id(sent),new PayrollService.Transition(ver(sent)))));
  Map<String,Object> sub=checked(sent);
  assertEquals("SUBMITTED",sub.get("status"));assertEquals(accountantId.toString(),String.valueOf(sub.get("checkedBy")));
  assertEquals(List.of("JOB_HOSPITAL_DIRECTOR","JOB_HR_OFFICER"),admin.queryForList("SELECT recipient_job FROM medicuria_hr.decision_notices WHERE title LIKE '%Payroll run to check%' AND link=? ORDER BY recipient_job",String.class,"/workforce/hr/payroll/runs/"+id(sent)),"three steps: the check is asked first, on the run itself");
  assertEquals(true,payroll.getRun(accountant,id(sub)).get("checkedByMe"));assertEquals(false,payroll.getRun(approver,id(sub)).get("checkedByMe"));
  assertEquals("invalid_transition",code(()->payroll.check(approver,k(),id(sub),new PayrollService.Transition(ver(sub)))),"checked once");
  assertEquals("approver_must_be_independent",code(()->payroll.decide(accountant,k(),id(sub),new PayrollService.Decision(ver(sub),true,null,true))),"the checker cannot approve");
  assertEquals("approver_must_be_independent",code(()->payroll.decide(prepAsApprover,k(),id(sub),new PayrollService.Decision(ver(sub),true,null,true))));
  assertEquals("permission_denied",code(()->payroll.decide(prep,k(),id(sub),new PayrollService.Decision(ver(sub),true,null,true))));
  // tampering with stored lines after calculation is detected at approval (batch hash)
  admin.execute("ALTER TABLE medicuria_hr.payroll_lines DISABLE TRIGGER payroll_lines_immutable");
  admin.update("UPDATE medicuria_hr.payroll_lines SET gross=gross+1,net=net+1 WHERE run_id=?",id(sub));
  assertEquals("evidence_mismatch",code(()->payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),true,null,true))));
  admin.update("UPDATE medicuria_hr.payroll_lines SET gross=gross-1,net=net-1 WHERE run_id=?",id(sub));
  admin.execute("ALTER TABLE medicuria_hr.payroll_lines ENABLE TRIGGER payroll_lines_immutable");
  Map<String,Object> ap=body(ok(payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),true,null,true))));
  assertEquals("APPROVED",ap.get("status"));
  assertEquals("LOCKED",st("pay_periods",p));
  assertEquals("period_locked",code(()->payroll.calculate(prep,k(),p)));
  assertEquals("period_locked",code(()->payroll.requestAdjustment(prep,k(),new AdjustmentRequest(p,admin.queryForObject("SELECT id FROM medicuria_hr.staff",UUID.class),"BONUS","1000","late",null))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.payroll_runs SET status='SUBMITTED' WHERE id=?",id(ap)));
  // reversal reopens the period (no money confirmed yet) and allows a fresh run
  Map<String,Object> rev=body(ok(payroll.reverse(approver,k(),id(ap),new ReverseRequest(ver(ap),"input error"))));
  assertEquals("REVERSED",rev.get("status"));assertEquals("OPEN",st("pay_periods",p));
  Map<String,Object> second=body(ok(payroll.calculate(prep,k(),p)));
  assertEquals(2,((Number)second.get("runNo")).intValue());
  Map<String,Object> r3=body(ok(payroll.submit(prep,k(),id(second),new PayrollService.Transition(ver(second)))));
  assertEquals("reason_required",code(()->payroll.decide(approver,k(),id(r3),new PayrollService.Decision(ver(r3),false,""))));
  assertEquals("REJECTED",body(ok(payroll.decide(approver,k(),id(r3),new PayrollService.Decision(ver(r3),false,"wrong overtime")))).get("status"));
  assertEquals("OPEN",st("pay_periods",p));
 }
 /** V1592: one approval pays an allowance every month to its last day; another person stops it earlier; its marks come from the type. */
 @Test void aRepeatingAllowanceIsPaidUntilItsLastDayOrUntilItIsStopped(){
  UUID s=activeStaff("S1","400000");approvedRules();UUID oct=openPeriod();
  UUID nov=id(body(ok(payroll.createPeriod(prep,k(),new PeriodRequest(EMP,CTRY,CUR,LocalDate.parse("2026-11-01"),LocalDate.parse("2026-11-30"))))));
  UUID dec=id(body(ok(payroll.createPeriod(prep,k(),new PeriodRequest(EMP,CTRY,CUR,LocalDate.parse("2026-12-01"),LocalDate.parse("2026-12-31"))))));
  UUID type=k();
  admin.update("INSERT INTO medicuria_hr.allowance_types(id,cell_id,facility_id,code,name_en,name_fr,usual_amount,taxable,cnps_counted,status,proposed_by,reason,version) VALUES (?,?,?,'SYNTH_TR','Transport','Transport',30000,false,false,'PROPOSED',?,'test',1)",type,prep.cell(),prep.facility(),prep.id());
  admin.update("UPDATE medicuria_hr.allowance_types SET status='APPROVED',decided_by=?,decided_at=clock_timestamp(),version=2 WHERE id=?",approver.id(),type);
  Map<String,Object> x=body(ok(payroll.requestAdjustment(prep,k(),new AdjustmentRequest(oct,s,"ALLOWANCE","30000","Transport",null,type,LocalDate.parse("2026-12-31")))));
  assertEquals(false,x.get("taxable"));assertEquals(false,x.get("cnpsCounted"));
  Map<String,Object> yes=body(ok(payroll.decideAdjustment(approver,k(),id(x),new PayrollService.Decision(ver(x),true,null))));
  assertEquals("480000.0000",String.valueOf(admin.queryForObject("SELECT total_gross FROM medicuria_hr.payroll_runs WHERE id=?",String.class,id(body(ok(payroll.calculate(prep,k(),nov)))))),"400,000 + 50,000 housing + 30,000");
  assertEquals("run_already_live",code(()->payroll.stopAllowance(approver,k(),id(x),new PayrollService.StopRequest(ver(yes),LocalDate.parse("2026-11-01"),"ends"))));
  ok(payroll.stopAllowance(approver,k(),id(x),new PayrollService.StopRequest(ver(yes),LocalDate.parse("2026-12-01"),"ends")));
  assertEquals(0,new BigDecimal("450000").compareTo(new BigDecimal((String)payroll.preview(prep,dec).get("totalGross"))),"stopped from December");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.pay_adjustments SET repeat_until='2027-12-31' WHERE id=?",id(x)));
 }
 @Test void adjustmentsUnpaidLeaveAndOvertimeFlowIntoThePayslipWithIndependentApproval(){
  UUID s=activeStaff("S1","400000");approvedRules();UUID p=openPeriod();
  Map<String,Object> adj=body(ok(payroll.requestAdjustment(prep,k(),new AdjustmentRequest(p,s,"ARREARS","20000","Q3 correction",null))));
  assertEquals("approver_must_be_independent",code(()->payroll.decideAdjustment(a(prepId,Perm.PAYROLL_APPROVE),k(),id(adj),new PayrollService.Decision(ver(adj),true,null))));
  ok(payroll.decideAdjustment(approver,k(),id(adj),new PayrollService.Decision(ver(adj),true,null)));
  Map<String,Object> pend=body(ok(payroll.requestAdjustment(prep,k(),new AdjustmentRequest(p,s,"BONUS","99999","not yet approved",null))));
  // unpaid leave: Mon 12 and Tue 13 Oct 2026
  Map<String,Object> lt=body(ok(time.createLeaveType(manager,k(),new LeaveTypeRequest("UNPAID",false,"0","0"))));
  Map<String,Object> lr=body(ok(time.requestLeave(rosterMgr,k(),new LeaveRequestIn(s,id(lt),LocalDate.parse("2026-10-12"),LocalDate.parse("2026-10-13")))));
  ok(time.decideLeave(manager,k(),id(lr),new TimeService.Decision(ver(lr),true,null)));
  Map<String,Object> run=body(ok(payroll.calculate(prep,k(),p)));
  @SuppressWarnings("unchecked") var line=((List<Map<String,Object>>)payroll.getRun(prep,id(run)).get("lines")).getFirst();
  String bd=line.get("breakdown").toString();
  assertTrue(bd.contains("ADJ_ARREARS")&&bd.contains("20000"),bd);
  assertFalse(bd.contains("99999"),"unapproved adjustments never enter pay");
  assertTrue(bd.contains("UNPAID_LEAVE")&&bd.contains("36364"),"400000 x 2/22 = 36363.64 -> 36364: "+bd);
  assertNotNull(pend);
 }
 void attended(UUID s,String from,String to){
  Instant in=Instant.parse(from);
  Map<String,Object> r=body(ok(time.capture(attendance,k(),new AttendanceRequest(s,in.atZone(java.time.ZoneOffset.UTC).toLocalDate(),in,Instant.parse(to),"MANUAL",null))));
  ok(time.decideAttendance(attReviewer,k(),id(r),new TimeService.Decision(ver(r),true,null)));
 }
 @SuppressWarnings("unchecked") String breakdown(UUID run,UUID s){
  return ((List<Map<String,Object>>)payroll.getRun(prep,run).get("lines")).stream().filter(l->s.equals(l.get("staffId"))).findFirst().orElseThrow().get("breakdown").toString();
 }
 /** Decision 10: authorised overtime is paid only when worked, and its hours are not paid a second time as basic. */
 @Test void authorisedOvertimeIsPaidOnlyWhenWorkedAndNeverTwice(){
  UUID hourly=activeStaff("H1","1000","HOURLY"),monthly=activeStaff("M1","160000"),absent=activeStaff("M2","160000");
  Map<String,Object> rules=Map.of("schemaVersion",1,"currency",CUR,"rounding",Map.of("mode","HALF_UP","scale",0),"monthlyHours","160",
   "components",List.of(Map.of("code","OT","kind","EARNING","type","OVERTIME","multiplier","1.5")));
  Map<String,Object> rs=body(ok(payroll.createRuleSet(rulesMaker,k(),new RuleSetRequest(CTRY,EMP,CUR,LocalDate.parse("2026-01-01"),rules,"SYNTHETIC overtime fixture"))));
  ok(payroll.decideRuleSet(rulesChecker,k(),id(rs),new PayrollService.Decision(ver(rs),true,null)));
  UUID p=openPeriod();
  UUID day=id(body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("OTD","07:00",480)))));
  LocalDate d=LocalDate.parse("2026-10-05");
  Map<String,Object> ro=body(ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,d,d))));
  for(UUID s:List.of(hourly,monthly,absent))ok(time.authorizeOvertime(rosterRev,k(),id(body(ok(time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(day,s,d,true)))))));
  Map<String,Object> sub=body(ok(time.submit(rosterMgr,k(),id(ro),new TimeService.Transition(ver(ro)))));
  ok(time.review(rosterRev,k(),id(sub),new TimeService.Decision(ver(sub),true,null)));
  Instant start=admin.queryForObject("SELECT min(starts_at) FROM medicuria_hr.roster_shifts WHERE roster_id=?",Timestamp.class,id(ro)).toInstant();
  // both worked 4 hours: 1 before the overtime shift and 3 inside it
  for(UUID s:List.of(hourly,monthly))attended(s,start.minus(Duration.ofHours(1)).toString(),start.plus(Duration.ofHours(3)).toString());
  UUID run=id(body(ok(payroll.calculate(prep,k(),p))));
  String h=breakdown(run,hourly),m=breakdown(run,monthly),x=breakdown(run,absent);
  assertTrue(h.contains("=1000")&&h.contains("=4500"),"1h basic + 3h x 1.5, not 4h basic: "+h);
  assertTrue(m.contains("=160000")&&m.contains("=4500"),"3 attended hours, not the 8 rostered: "+m);
  assertFalse(x.contains("OT"),"rostered and authorised but not worked: "+x);
 }
 /** Decision 10: an approved payroll is corrected by a linked, independently approved adjustment in a later period. */
 @Test void aFinalisedPayrollChangesOnlyThroughALinkedAdjustment(){
  UUID s1=activeStaff("S1","400000");approvedRules();
  UUID sept=id(body(ok(payroll.createPeriod(prep,k(),new PeriodRequest(EMP,CTRY,CUR,LocalDate.parse("2026-09-01"),LocalDate.parse("2026-09-30"))))));
  UUID oct=openPeriod();
  Map<String,Object> r=submittedRun(sept);
  assertEquals("invalid_correction",code(()->payroll.requestAdjustment(prep,k(),new AdjustmentRequest(oct,s1,"CORRECTION","5000","not final yet",id(r)))));
  Map<String,Object> fin=body(ok(payroll.decide(approver,k(),id(r),new PayrollService.Decision(ver(r),true,null,true))));
  String before=payroll.getRun(prep,id(r)).get("lines").toString();
  UUID late=activeStaff("S2","400000");
  assertEquals("invalid_correction",code(()->payroll.requestAdjustment(prep,k(),new AdjustmentRequest(oct,late,"CORRECTION","5000","was not in that run",id(r)))));
  Map<String,Object> adj=body(ok(payroll.requestAdjustment(prep,k(),new AdjustmentRequest(oct,s1,"CORRECTION","5000","unpaid attended time",id(r)))));
  assertEquals(id(r),adj.get("correctsRunId"));
  assertTrue(payroll.listAdjustments(prep,oct).toString().contains(id(adj).toString()));
  assertEquals("reversal_requires_correction",code(()->payroll.reverse(approver,k(),id(r),new PayrollService.ReverseRequest(ver(fin),"too late"))));
  assertEquals("approver_must_be_independent",code(()->payroll.decideAdjustment(a(prepId,Perm.PAYROLL_APPROVE),k(),id(adj),new PayrollService.Decision(ver(adj),true,null))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.pay_adjustments SET amount=1 WHERE id=?",id(adj)),"content is immutable");
  ok(payroll.decideAdjustment(approver,k(),id(adj),new PayrollService.Decision(ver(adj),true,null)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.pay_adjustments SET status='REJECTED' WHERE id=?",id(adj)),"a decision is final");
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.pay_adjustments WHERE id=?",id(adj)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.payroll_runs SET status='REVERSED',reversed_by=gen_random_uuid(),reversed_at=now() WHERE id=?",id(r)),"database guard");
  assertTrue(breakdown(id(body(ok(payroll.calculate(prep,k(),oct)))),s1).contains("ADJ_CORRECTION"));
  assertEquals(before,payroll.getRun(prep,id(r)).get("lines").toString(),"the finalised run is unchanged");
 }
 Map<String,Object> rejectRun(Map<String,Object> run){
  Map<String,Object> sub="SUBMITTED".equals(run.get("status"))?run:body(ok(payroll.submit(prep,k(),id(run),new PayrollService.Transition(ver(run)))));
  return body(ok(payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),false,"recalculate with late items"))));
 }
 @Test void adjustmentCannotBeApprovedWhileARunIsLiveBecauseItWouldNeverBePaid(){
  UUID s=activeStaff("S1","400000");approvedRules();UUID p=openPeriod();
  Map<String,Object> adj=body(ok(payroll.requestAdjustment(prep,k(),new AdjustmentRequest(p,s,"ARREARS","20000","late arrears",null))));
  Map<String,Object> other=body(ok(payroll.requestAdjustment(prep,k(),new AdjustmentRequest(p,s,"BONUS","1000","entered in error",null))));
  Map<String,Object> run=body(ok(payroll.calculate(prep,k(),p)));
  assertEquals("run_already_live",code(()->payroll.decideAdjustment(approver,k(),id(adj),new PayrollService.Decision(ver(adj),true,null))),"CALCULATED run");
  ok(payroll.decideAdjustment(approver,k(),id(other),new PayrollService.Decision(ver(other),false,"entered in error")));     // refusing has no pay effect
  Map<String,Object> sub=body(ok(payroll.submit(prep,k(),id(run),new PayrollService.Transition(ver(run)))));
  assertEquals("run_already_live",code(()->payroll.decideAdjustment(approver,k(),id(adj),new PayrollService.Decision(ver(adj),true,null))),"SUBMITTED run");
  assertEquals("REQUESTED",st("pay_adjustments",id(adj)));
  rejectRun(sub);
  ok(payroll.decideAdjustment(approver,k(),id(adj),new PayrollService.Decision(ver(adj),true,null)));
  Map<String,Object> again=body(ok(payroll.calculate(prep,k(),p)));
  @SuppressWarnings("unchecked") var line=((List<Map<String,Object>>)payroll.getRun(prep,id(again)).get("lines")).getFirst();
  assertTrue(line.get("breakdown").toString().contains("ADJ_ARREARS"),"after recalculation the adjustment is paid");
 }
 @Test void attendanceCannotBeApprovedWhileARunCoversTheDay(){
  UUID s=activeStaff("S1","400000");approvedRules();UUID p=openPeriod();
  Instant in=Instant.parse("2026-10-05T07:00:00Z");
  Map<String,Object> att=body(ok(time.capture(attendance,k(),new AttendanceRequest(s,LocalDate.parse("2026-10-05"),in,in.plus(Duration.ofHours(8)),"MANUAL",null))));
  Map<String,Object> outside=body(ok(time.capture(attendance,k(),new AttendanceRequest(s,LocalDate.parse("2026-09-05"),in.minus(Duration.ofDays(30)),in.minus(Duration.ofDays(30)).plus(Duration.ofHours(8)),"MANUAL",null))));
  Map<String,Object> run=body(ok(payroll.calculate(prep,k(),p)));
  assertEquals("run_already_live",code(()->time.decideAttendance(attReviewer,k(),id(att),new TimeService.Decision(ver(att),true,null))));
  assertEquals("CAPTURED",st("attendance_records",id(att)));
  ok(time.decideAttendance(attReviewer,k(),id(outside),new TimeService.Decision(ver(outside),true,null)));                   // no period covers this day
  rejectRun(run);
  ok(time.decideAttendance(attReviewer,k(),id(att),new TimeService.Decision(ver(att),true,null)));
  assertEquals("APPROVED",st("attendance_records",id(att)));
 }
 @Test void providerReferenceUniquenessIsEnforcedByTheDatabase(){
  assertEquals(1L,count("SELECT count(*) FROM pg_indexes WHERE schemaname='medicuria_hr' AND tablename='payment_instructions' AND indexname='provider_ref_once' AND indexdef ILIKE '%UNIQUE%provider_ref%'"));
  Map<String,Object> run=approvedRun("400000","250000");
  ok(payroll.instruct(instructor,k(),id(run),new PayrollService.Transition(ver(run))));
  @SuppressWarnings("unchecked") List<Map<String,Object>> items=(List<Map<String,Object>>)payroll.listInstructions(prep,id(run)).get("items");
  String set="UPDATE medicuria_hr.payment_instructions SET status='CONFIRMED',provider_ref='PROV-UNIQ-1',confirmed_amount=amount,confirmed_by='"+confirmerId+"',confirmed_at=now(),version=version+1 WHERE id=?";
  assertEquals(1,admin.update(set,id(items.get(0))));
  assertThrows(org.springframework.dao.DuplicateKeyException.class,()->admin.update(set,id(items.get(1))),"the service pre-check alone would lose a race");
 }
 @Test void exportNeutralisesFormulaInjectionAndIsGatedAndAudited(){
  activeStaff("S1","400000");
  admin.update("UPDATE medicuria_hr.staff SET family_name='=cmd|x' WHERE staff_number='S1'");
  approvedRules();UUID p=openPeriod();Map<String,Object> sub=submittedRun(p);
  assertEquals("invalid_transition",code(()->payroll.exportRun(exporter,k(),id(sub))),"only approved runs export");
  Map<String,Object> ap=body(ok(payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),true,null,true))));
  assertEquals("permission_denied",code(()->payroll.exportRun(prep,k(),id(ap))));
  String csv=(String)body(ok(payroll.exportRun(exporter,k(),id(ap)))).get("content");
  assertTrue(csv.contains("'=cmd|x"),csv);assertFalse(csv.contains(",=cmd"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.audit_events WHERE action='EXPORT'"));
 }

 /** 33-7: a kind of payment file the hospital switched off holds nobody of that kind, and says who was left out. */
 @Test void aPaymentKindSwitchedOffIsLeftOutOfTheFile(){
  Map<String,Object> run=approvedRun("400000","250000");
  admin.update("UPDATE medicuria_hr.payment_accounts SET method='MOBILE_MONEY' WHERE staff_id=(SELECT id FROM medicuria_hr.staff WHERE staff_number='S2')");
  UUID s1=admin.queryForObject("SELECT id FROM medicuria_hr.staff WHERE staff_number='S1'",UUID.class);
  Map<String,Object> all=body(ok(payroll.exportRun(exporter,k(),id(run))));
  assertEquals(List.of(),all.get("leftOut"));assertTrue(all.get("content").toString().contains("S1,"));assertTrue(all.get("content").toString().contains("S2,"));
  Actor settings=a(k(),Perm.RULES_MANAGE,Perm.ROSTER_READ);
  new FacilitySettings(db).change(settings,k(),"pay_bank_transfer_enabled",new FacilitySettings.Change(0,settingVersion("pay_bank_transfer_enabled"),"Test: no bank file"));
  Map<String,Object> some=body(ok(payroll.exportRun(exporter,k(),id(run))));
  assertEquals(List.of("S1"),some.get("leftOut"));assertFalse(some.get("content").toString().contains("S1,"));assertTrue(some.get("content").toString().contains("S2,"));
  assertEquals("payment_file_off",code(()->new PayRegisters(db).requestMethod(officer,k(),s1,new PayRegisters.MethodRequest("BANK","vault:tok:S1NEW0000","****S1NW",null))));
  new FacilitySettings(db).change(settings,k(),"pay_mobile_money_enabled",new FacilitySettings.Change(0,settingVersion("pay_mobile_money_enabled"),"Test: no mobile money"));
  assertEquals("payment_file_off",code(()->payroll.exportRun(exporter,k(),id(run))));
 }

 // ---------------------------------------------------------------- payments and reconciliation
 @Test void paymentsNeedIndependentExternalEvidenceAndReconcileEmployeeByEmployee(){
  Map<String,Object> run=approvedRun("400000","250000");
  assertEquals("permission_denied",code(()->payroll.instruct(prep,k(),id(run),new PayrollService.Transition(ver(run)))));
  Map<String,Object> ins=body(ok(payroll.instruct(instructor,k(),id(run),new PayrollService.Transition(ver(run)))));
  assertEquals(2,((Number)ins.get("created")).intValue());
  assertEquals("payment_exists",code(()->payroll.instruct(instructor,k(),id(run),new PayrollService.Transition(ver(run)))),"no second payment batch for the same period");
  @SuppressWarnings("unchecked") List<Map<String,Object>> items=(List<Map<String,Object>>)payroll.listInstructions(prep,id(run)).get("items");
  assertEquals(List.of("INSTRUCTED","INSTRUCTED"),items.stream().map(i->(String)i.get("status")).toList());
  // an internal change can never claim funds moved
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.payment_instructions SET status='CONFIRMED'"),"CONFIRMED needs evidence");
  Map<String,Object> i1=items.get(0),i2=items.get(1);
  Actor instructorAsConfirmer=a(instructorId,Perm.PAYMENT_CONFIRM);
  assertEquals("confirmer_must_be_independent",code(()->payroll.confirm(instructorAsConfirmer,k(),id(i1),new Confirmation(true,"PROV-0001-A",i1.get("amount").toString(),"XAF",clock.instant(),null))));
  // reconciliation is incomplete until every employee is independently confirmed
  Map<String,Object> early=body(payroll.reconcile(reconciler,k(),id(run),new PayrollService.Transition(ver(run))));
  assertEquals("reconciliation_incomplete",early.get("error"));assertEquals("APPROVED",st("payroll_runs",id(run)));
  ok(payroll.confirm(confirmer,k(),id(i1),new Confirmation(true,"PROV-0001-A",i1.get("amount").toString(),"XAF",clock.instant(),null)));
  assertEquals("duplicate_record",code(()->payroll.confirm(confirmer,k(),id(i2),new Confirmation(true,"PROV-0001-A",i2.get("amount").toString(),"XAF",clock.instant(),null))),"provider reference is single-use");
  // wrong amount is a recorded MISMATCH, not a success
  Map<String,Object> mm=body(ok(payroll.confirm(confirmer,k(),id(i2),new Confirmation(true,"PROV-0002-B","1.00","XAF",clock.instant(),null))));
  assertEquals("MISMATCH",mm.get("status"));
  var rec=payroll.getReconciliation(reconciler,id(run));
  assertEquals(false,rec.get("reconciled"));assertTrue(rec.get("discrepancies").toString().contains("AMOUNT_MISMATCH"));
  assertEquals("reversal_requires_correction",code(()->payroll.reverse(approver,k(),id(run),new ReverseRequest(ver(run),"too late"))),"money already confirmed");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.payment_instructions SET amount=1"),"instruction amount is immutable");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.payment_instructions SET provider_ref='X' WHERE id=?",id(i1)),"evidence is write-once");
 }
 /** The approver's sign-in has no staff file, so nobody can tell whether a line is theirs: they say it is not, and the audit keeps that. */
 @Test void anApproverWithoutAStaffFileSaysThatTheRunDoesNotPayThem(){
  UUID colleague=activeStaff("S1","900000");
  approvedRules();UUID p=openPeriod();Map<String,Object> sub=submittedRun(p);
  assertEquals(true,payroll.getRun(approver,id(sub)).get("ownPayUnknown"));
  assertEquals("own_pay_unknown",code(()->payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),true,null))));
  assertEquals("own_pay_unknown",code(()->payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),true,null,false))));
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",k(),colleague);
  assertEquals(false,payroll.getRun(approver,id(sub)).get("ownPayUnknown"),"every line belongs to a known sign-in of somebody else");
  admin.update("UPDATE medicuria_hr.staff SET user_ref=NULL WHERE id=?",colleague);
  assertEquals("APPROVED",body(ok(payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),true,null,true)))).get("status"));
 }
 /** V1546: the director is paid in the run they approve. Their own line waits for another approver; everybody else is paid. */
 @Test void theApproversOwnPayIsHeldOutAndApprovedByAnotherPerson(){
  UUID director=activeStaff("S1","900000");activeStaff("S2","400000");
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",approverId,director);
  approvedRules();UUID p=openPeriod();Map<String,Object> sub=submittedRun(p);
  // a confidential file is recognised too, although the approver may not read it
  admin.update("UPDATE medicuria_hr.staff SET classification='CONFIDENTIAL' WHERE id=?",director);
  assertEquals(true,payroll.getRun(approver,id(sub)).get("paysMe"));
  Map<String,Object> run=body(ok(payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),true,null))));
  assertEquals("APPROVED",run.get("status"));assertEquals(director.toString(),String.valueOf(run.get("heldStaffId")));
  assertEquals(true,payroll.getRun(approver,id(run)).get("heldPayIsMine"));
  Actor confidentialExporter=a(k(),Perm.EXPORT,Perm.PAYROLL_READ,Perm.CONFIDENTIAL_READ),payer=a(instructorId,Perm.PAYMENT_INSTRUCT,Perm.PAYROLL_READ,Perm.CONFIDENTIAL_READ);
  String csv=(String)body(ok(payroll.exportRun(confidentialExporter,k(),id(run)))).get("content");
  assertTrue(csv.contains("FamilyS2"));assertFalse(csv.contains("FamilyS1"),"held-out pay is not in the payment file");
  assertEquals(1,((Number)body(ok(payroll.instruct(payer,k(),id(run),new PayrollService.Transition(ver(run))))).get("created")).intValue());
  assertEquals("own_pay_waiting",code(()->payroll.instruct(payer,k(),id(run),new PayrollService.Transition(ver(run)))));
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_hr.payment_instructions(id,cell_id,facility_id,run_id,staff_id,period_id,reference,amount,currency,account_mask,status,instructed_by,version) "+
   "SELECT gen_random_uuid(),cell_id,facility_id,run_id,?,period_id,'PAY-HELD-0001',amount,currency,account_mask,'INSTRUCTED',instructed_by,1 FROM medicuria_hr.payment_instructions",director),"the database refuses it too");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.payroll_runs SET status='RECONCILED' WHERE id=?",id(run)));
  PayrollService.Transition now=new PayrollService.Transition(ver(run));
  assertEquals("decider_is_subject",code(()->payroll.approveHeldPay(approver,k(),id(run),now)));
  assertEquals("approver_must_be_independent",code(()->payroll.approveHeldPay(a(prepId,Perm.PAYROLL_APPROVE),k(),id(run),now)));
  assertEquals("permission_denied",code(()->payroll.approveHeldPay(prep,k(),id(run),now)));
  var inbox=new PendingDecisionsApi(db,clock);
  java.util.function.Predicate<Actor> waits=x->inbox.items(x).stream().anyMatch(i->"PAYROLL_HELD_PAY".equals(i.get("kind"))&&String.valueOf(id(run)).equals(i.get("id")));
  assertTrue(waits.test(accountant),"another approver finds the held pay in the inbox");
  assertFalse(waits.test(approver),"never the person it pays");
  assertFalse(waits.test(a(prepId,Perm.PAYROLL_APPROVE)),"never the person who prepared the run");
  assertFalse(waits.test(prep),"not without the right to approve");
  UUID once=k();
  Map<String,Object> done=body(ok(payroll.approveHeldPay(accountant,once,id(run),now)));
  assertFalse(waits.test(accountant),"once approved it leaves the inbox");
  ok(payroll.approveHeldPay(accountant,once,id(run),now));   // the retry after a lost reply records nothing twice
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.audit_events WHERE action='APPROVE_HELD_PAY'"));
  assertEquals("invalid_transition",code(()->payroll.approveHeldPay(accountant,k(),id(run),new PayrollService.Transition(ver(done)))));
  assertEquals(1,((Number)body(ok(payroll.instruct(payer,k(),id(run),new PayrollService.Transition(ver(done))))).get("created")).intValue(),"now the director is paid");
 }
 @Test void failedPaymentsCanBeRetriedWithoutEverDoublePaying(){
  Map<String,Object> run=approvedRun("400000");
  ok(payroll.instruct(instructor,k(),id(run),new PayrollService.Transition(ver(run))));
  @SuppressWarnings("unchecked") Map<String,Object> i1=((List<Map<String,Object>>)payroll.listInstructions(prep,id(run)).get("items")).getFirst();
  assertEquals("reason_required",code(()->payroll.confirm(confirmer,k(),id(i1),new Confirmation(false,null,null,null,null,""))));
  assertEquals("FAILED",body(ok(payroll.confirm(confirmer,k(),id(i1),new Confirmation(false,null,null,null,null,"bank rejected account")))).get("status"));
  assertEquals("invalid_transition",code(()->payroll.confirm(confirmer,k(),id(i1),new Confirmation(true,"PROV-LATE-1",i1.get("amount").toString(),"XAF",clock.instant(),null))),"a failed instruction cannot be revived");
  Map<String,Object> retry=body(ok(payroll.instruct(instructor,k(),id(run),new PayrollService.Transition(ver(run)))));
  assertEquals(1,((Number)retry.get("created")).intValue());
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.payment_instructions WHERE status='INSTRUCTED'"));
  assertTrue(admin.queryForObject("SELECT reference FROM medicuria_hr.payment_instructions WHERE status='INSTRUCTED'",String.class).endsWith("-R1"));
  // the database independently forbids two live instructions for one employee and period
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_hr.payment_instructions(id,cell_id,facility_id,run_id,staff_id,period_id,reference,amount,currency,account_mask,status,instructed_by,version) "+
   "SELECT gen_random_uuid(),cell_id,facility_id,run_id,staff_id,period_id,'PAY-DUPLICATE-1',amount,currency,account_mask,'INSTRUCTED',instructed_by,1 FROM medicuria_hr.payment_instructions WHERE status='INSTRUCTED'"));
  // full success path ends in RECONCILED
  @SuppressWarnings("unchecked") Map<String,Object> live=((List<Map<String,Object>>)payroll.listInstructions(prep,id(run)).get("items")).stream().filter(x->"INSTRUCTED".equals(x.get("status"))).findFirst().orElseThrow();
  ok(payroll.confirm(confirmer,k(),id(live),new Confirmation(true,"PROV-OK-0001",live.get("amount").toString(),"XAF",clock.instant(),null)));
  Reply done=payroll.reconcile(reconciler,k(),id(run),new PayrollService.Transition(ver(run)));
  assertEquals(200,done.status());assertEquals("RECONCILED",st("payroll_runs",id(run)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.payroll_runs SET status='APPROVED' WHERE id=?",id(run)));
 }
 @Test void reversalBeforeAnyConfirmationCancelsInstructionsAndReopensThePeriod(){
  Map<String,Object> run=approvedRun("400000");
  ok(payroll.instruct(instructor,k(),id(run),new PayrollService.Transition(ver(run))));
  ok(payroll.reverse(approver,k(),id(run),new ReverseRequest(ver(run),"wrong rule set")));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_hr.payment_instructions WHERE status<>'CANCELLED'"));
  assertEquals("OPEN",admin.queryForObject("SELECT status FROM medicuria_hr.pay_periods",String.class));
 }
 /** Finding 05: an appraisal opened by HR is answered by the person it is about, in their own words, and decided by others. */
 @Test void aPersonAnswersTheirOwnAppraisalAndNobodyElseCanAnswerIt(){
  StaffRecordService records=new StaffRecordService(db);UUID me=UUID.randomUUID(),mine=activeStaff("AP1","400000");
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",me,mine);
  Actor self=a(me,Perm.SELF_PROFILE,Perm.STAFF_READ),stranger=a(k(),Perm.SELF_PROFILE);
  UUID ap=id(body(ok(records.create(a(officerId,Perm.STAFF_MANAGE,Perm.STAFF_READ),k(),new StaffRecordService.RecordRequest("appraisals",mine,Map.of("period","2026","due","2026-12-31"))))));
  Map<?,?> row=(Map<?,?>)((List<?>)records.list(self,"appraisals",mine,null,0,25).get("items")).getFirst();
  assertEquals(true,row.get("own"));assertEquals(List.of("selfSend"),row.get("may"));
  assertEquals("invalid_field",code(()->records.stepMine(self,k(),ap,new StaffRecordService.StepRequest(1,"selfSend",null,null))));
  assertEquals("not_found",code(()->records.stepMine(stranger,k(),ap,new StaffRecordService.StepRequest(1,"selfSend","Not mine",null))));
  assertEquals("invalid_transition",code(()->records.stepMine(self,k(),ap,new StaffRecordService.StepRequest(1,"review",null,null))),"the review is the head's");
  Map<String,Object> sent=body(ok(records.stepMine(self,k(),ap,new StaffRecordService.StepRequest(1,"selfSend","I trained two colleagues",null))));
  assertEquals("HEAD",sent.get("status"));assertEquals("I trained two colleagues",sent.get("lastNote"));
 }
 List<String> toldJobs(String title){return admin.queryForList("SELECT recipient_job FROM medicuria_hr.decision_notices WHERE recipient_job IS NOT NULL AND title LIKE ? ORDER BY recipient_job",String.class,"%"+title+"%");}
 /** 33-6 and 33-1: whoever may decide is told that something waits, and the administrators are asked to check the job after a transfer. */
 @Test void theDecidersAreToldAboutARequestAndTheAdministratorsAboutATransfer(){
  UUID s=activeStaff("NT1","400000"),lt=id(body(ok(time.createLeaveType(manager,k(),new LeaveTypeRequest("UNPAID",false,"0","0")))));
  admin.update("DELETE FROM medicuria_hr.decision_notices");
  UUID key=k();LeaveRequestIn in=new LeaveRequestIn(s,lt,LocalDate.parse("2026-11-02"),LocalDate.parse("2026-11-06"));
  ok(time.requestLeave(a(officerId,Perm.LEAVE_REQUEST),key,in));ok(time.requestLeave(a(officerId,Perm.LEAVE_REQUEST),key,in));
  assertEquals(List.of("JOB_HOSPITAL_DIRECTOR","JOB_HR_OFFICER"),toldJobs("Leave from 02/11/2026"),"no head of department: the director and human resources, one notice each, also after a repeated request");
  UUID vacancy=id(body(ok(new StaffRecordService(db).create(a(officerId,Perm.STAFF_MANAGE,Perm.STAFF_READ),k(),new StaffRecordService.RecordRequest("vacancies",null,Map.of("job","Nurse","dept","Ward","count","1","closes","2026-12-31","contract","CDI","reason","Growth"))))));
  assertEquals(List.of("JOB_HOSPITAL_DIRECTOR"),toldJobs("Vacancy"));
  assertEquals("/workforce/hr/approval/"+vacancy,admin.queryForObject("SELECT link FROM medicuria_hr.decision_notices WHERE recipient_job='JOB_HOSPITAL_DIRECTOR' AND title LIKE '%Vacancy%'",String.class),"the notice opens this request");
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",k(),s);
  Map<String,Object> cur=staff.get(manager,s);LocalDate day=LocalDate.ofInstant(clock.instant(),ZoneOffset.UTC);
  Map<String,Object> move=body(ok(staff.requestChange(officer,k(),s,new ChangeRequest(ver(cur),"TRANSFER",day,"Other ward",(UUID)cur.get("departmentId"),(UUID)cur.get("positionId")))));
  assertEquals(List.of(),toldJobs("Check this person"),"a request changes nothing yet");
  ok(staff.decideChange(manager,k(),id(move),new StaffService.Decision(ver(move),true,null)));
  assertEquals(List.of("JOB_IT_ADMINISTRATOR"),toldJobs("Check this person’s job: NT1"));
 }
 /** 33-12: approved leave ends early or is cancelled by whoever may decide it, never by the person; the days come back and the history stays. */
 @Test void approvedLeaveEndsEarlyWithAReasonAndTheUnusedDaysComeBack(){
  UUID me=k(),s=activeStaff("LE1","400000"),lt=id(body(ok(time.createLeaveType(manager,k(),new LeaveTypeRequest("UNPAID",false,"0","0")))));
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",me,s);
  clock.now=Instant.parse("2026-11-03T08:00:00Z");
  Map<String,Object> leave=body(ok(time.requestLeave(a(officerId,Perm.LEAVE_REQUEST),k(),new LeaveRequestIn(s,lt,LocalDate.parse("2026-11-02"),LocalDate.parse("2026-11-13")))));
  leave=body(ok(time.decideLeave(manager,k(),id(leave),new TimeService.Decision(ver(leave),true,null))));
  UUID id=id(leave);long v=ver(leave);LocalDate last=LocalDate.parse("2026-11-04");
  assertEquals("permission_denied",code(()->time.endLeave(officer,k(),id,new TimeService.LeaveEndIn(v,last,"Called back"))));
  assertEquals("decider_is_subject",code(()->time.endLeave(a(me,Perm.LEAVE_DECIDE),k(),id,new TimeService.LeaveEndIn(v,last,"Called back"))));
  assertEquals("reason_required",code(()->time.endLeave(manager,k(),id,new TimeService.LeaveEndIn(v,last," "))));
  assertEquals("invalid_leave",code(()->time.endLeave(manager,k(),id,new TimeService.LeaveEndIn(v,LocalDate.parse("2026-11-13"),"Not earlier"))));
  assertThrows(DataAccessException.class,()->db.scoped(manager,()->db.jdbc.update("UPDATE medicuria_hr.leave_requests SET to_date='2026-11-04',days=3,version=version+1 WHERE id=?",id)),"never without a recorded ending");
  UUID key=k();Map<String,Object> ended=body(ok(time.endLeave(manager,key,id,new TimeService.LeaveEndIn(v,last,"Called back"))));
  ok(time.endLeave(manager,key,id,new TimeService.LeaveEndIn(v,last,"Called back")));
  assertEquals("APPROVED",ended.get("status"));assertEquals("2026-11-04",ended.get("toDate"));assertEquals(3,((Number)ended.get("days")).intValue());
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.leave_endings WHERE to_date_before='2026-11-13' AND days_before=10 AND reason='Called back'"),"a repeat adds nothing");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.decision_notices WHERE recipient=? AND title LIKE '%ends on 04/11/2026%'",me));
  Map<String,Object> whole=body(ok(time.endLeave(manager,k(),id,new TimeService.LeaveEndIn(ver(ended),null,"Never left"))));
  assertEquals("CANCELLED",whole.get("status"));
  Map<?,?> row=(Map<?,?>)((List<?>)time.listLeave(manager,s,null,0,25).get("items")).getFirst();
  assertEquals("Never left",row.get("endReason"));assertEquals(false,row.get("canEnd"));
  UUID cover=activeStaff("COVER1","1000");
  ok(time.requestLeave(a(officerId,Perm.LEAVE_REQUEST),k(),new LeaveRequestIn(s,lt,LocalDate.parse("2026-12-07"),LocalDate.parse("2026-12-08"),null,cover)));
  assertTrue(((List<?>)time.listLeave(manager,s,null,0,25).get("items")).stream().anyMatch(x->"GivenCOVER1 FamilyCOVER1".equals(((Map<?,?>)x).get("coverName"))));
  assertThrows(DataAccessException.class,()->db.scoped(manager,()->db.jdbc.update("DELETE FROM medicuria_hr.leave_endings")));
 }
 /** V1550: an advance that was paid out is taken back by the run as its own line, never more than is owed, and counted once. */
 @Test void theRunTakesBackAPaidAdvanceOnItsOwnLine(){
  UUID s=activeStaff("S1","400000");approvedRules();UUID p=openPeriod();
  PayRegisterService reg=new PayRegisterService(db);LocalDate month=LocalDate.parse("2026-10-01");
  Map<String,Object> asked=body(ok(reg.requestAdvance(prep,k(),new PayRegisterService.AdvanceRequest(s,"ADVANCE","120000","60000",month,null,"School fees"))));
  Map<String,Object> agreed=body(ok(reg.decideAdvance(approver,k(),id(asked),new PayRegisterService.RegisterDecision(ver(asked),true,null))));
  String taken="SELECT count(*) FROM medicuria_hr.pay_advance_deductions";
  Map<String,Object> before=body(ok(payroll.calculate(prep,k(),p)));
  assertEquals(0L,count(taken),"money not handed over is not taken back");
  assertEquals(1L,((Number)((Map<?,?>)payroll.getRun(prep,id(before)).get("leftOut")).get("advancesNotPaidOut")).longValue());
  ok(reg.payOutAdvance(instructor,k(),id(agreed),new PayRegisterService.PayOutRequest(ver(agreed),"CASH-001")));
  // A period has one run at a time, so the first one is refused before the next is calculated.
  rejectRun(body(ok(payroll.submit(prep,k(),id(before),new PayrollService.Transition(ver(before))))));
  UUID run=id(body(ok(payroll.calculate(prep,k(),p))));
  assertEquals(1L,count(taken+" WHERE amount=60000"));
  assertTrue(payroll.getRun(prep,run).toString().contains("PAYBACK_ADVANCE"));
  // Half of the advance is still owed, so the refusal is about the month and not about the amount.
  assertEquals("duplicate_record",code(()->reg.recordRepayment(prep,k(),id(agreed),new PayRegisterService.RepaymentRequest(month,"60000"))),"the open run already takes this month");
 }
 /** V1550: a reversed run gives its part back, the repeated run takes it once, and the confirmed run books one repayment, also on a retry. The next month takes the next part. */
 @Test void anAdvanceIsTakenOnceAfterAReversedAndARepeatedRun(){
  UUID s=activeStaff("S1","400000");approvedRules();UUID p=openPeriod();PayRegisterService reg=new PayRegisterService(db);UUID adv=paidAdvance(reg,s);
  UUID key=k();ok(payroll.calculate(prep,key,p));Map<String,Object> first=body(ok(payroll.calculate(prep,key,p)));
  assertEquals("30000",taken(adv),"a retry of the same command takes nothing more");
  Map<String,Object> sent=checked(body(ok(payroll.submit(prep,k(),id(first),new PayrollService.Transition(ver(first))))));
  Map<String,Object> yes=body(ok(payroll.decide(approver,k(),id(sent),new PayrollService.Decision(ver(sent),true,null,true))));
  ok(payroll.reverse(approver,k(),id(yes),new ReverseRequest(ver(yes),"wrong hours")));
  assertEquals("0",taken(adv),"a reversed run took nothing");
  assertEquals("90000",reg.getAdvance(prep,adv).get("leftAmount"),"and nothing is missing from what is left");
  Map<String,Object> again=submittedRun(p);
  assertEquals("30000",taken(adv));
  Map<String,Object> run=body(ok(payroll.decide(approver,k(),id(again),new PayrollService.Decision(ver(again),true,null,true))));
  ok(payroll.instruct(instructor,k(),id(run),new PayrollService.Transition(ver(run))));
  @SuppressWarnings("unchecked") List<Map<String,Object>> pay=(List<Map<String,Object>>)payroll.listInstructions(prep,id(run)).get("items");
  ok(payroll.confirm(confirmer,k(),id(pay.getFirst()),new Confirmation(true,"PROV-ADV-1",pay.getFirst().get("amount").toString(),"XAF",clock.instant(),null)));
  long v=admin.queryForObject("SELECT version FROM medicuria_hr.payroll_runs WHERE id=?",Long.class,id(run));
  UUID close=k();ok(payroll.reconcile(reconciler,close,id(run),new PayrollService.Transition(v)));ok(payroll.reconcile(reconciler,close,id(run),new PayrollService.Transition(v)));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.pay_advance_repayments WHERE advance_id=? AND run_id=? AND amount=30000",adv,id(run)),"one repayment, booked by the run");
  assertEquals("30000",taken(adv));
  assertEquals("60000",reg.getAdvance(prep,adv).get("leftAmount"),"the confirmed part is counted once");
  UUID nov=id(body(ok(payroll.createPeriod(prep,k(),new PeriodRequest(EMP,CTRY,CUR,LocalDate.parse("2026-11-01"),LocalDate.parse("2026-11-30"))))));
  ok(payroll.calculate(prep,k(),nov));
  assertEquals("60000",taken(adv),"November takes the second part only");
 }
 /** From the approval to the last instalment: nothing is taken before the money is handed over, afterwards each part exactly once, and the asker never records it. */
 @Test void anAdvanceIsTakenBackOnlyAfterTheHandOverAndEachPartOnce(){
  UUID s=activeStaff("S1","400000");approvedRules();UUID october=openPeriod();PayRegisterService reg=new PayRegisterService(db);
  Map<String,Object> agreed=agreedAdvance(reg,s);UUID adv=id(agreed);var hand=new PayRegisterService.PayOutRequest(ver(agreed),"CASH-004");
  // the page shows "Approved, to pay" from these two answers
  assertNull(reg.getAdvance(prep,adv).get("paidOutAt"));
  assertNull(((Map<?,?>)((List<?>)reg.listAdvances(prep,s,"APPROVED",0,25).get("items")).getFirst()).get("paidOutAt"));
  Map<String,Object> early=body(ok(payroll.calculate(prep,k(),october)));
  assertEquals("0",taken(adv),"approved, not handed over: not deducted");
  rejectRun(early);
  assertEquals("approver_must_be_independent",code(()->reg.payOutAdvance(a(prepId,Perm.PAYMENT_INSTRUCT),k(),adv,hand)),"never by the person who asked");
  assertEquals("permission_denied",code(()->reg.payOutAdvance(prep,k(),adv,hand)));
  assertNull(reg.getAdvance(prep,adv).get("paidOutAt"));
  UUID key=k();ok(reg.payOutAdvance(instructor,key,adv,hand));ok(reg.payOutAdvance(instructor,key,adv,hand));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.audit_events WHERE action='PAY_OUT'"),"a repeat records nothing more");
  assertNotNull(reg.getAdvance(prep,adv).get("paidOutAt"));
  assertNotNull(((Map<?,?>)((List<?>)reg.listAdvances(prep,s,"APPROVED",0,25).get("items")).getFirst()).get("paidOutAt"));
  // the next run takes one instalment, and keeps it at one through the approval
  Map<String,Object> sent=submittedRun(october);
  assertEquals("30000",taken(adv));
  ok(payroll.decide(approver,k(),id(sent),new PayrollService.Decision(ver(sent),true,null,true)));
  assertEquals("30000",taken(adv));
  // the page says what is left after the approved run, before the payment is confirmed
  assertEquals("60000",reg.getAdvance(prep,adv).get("leftAmount"));
  assertEquals("60000",((Map<?,?>)((List<?>)reg.listAdvances(prep,s,"APPROVED",0,25).get("items")).getFirst()).get("leftAmount"));
  // the settlement takes the rest once
  Map<String,Object> f=body(ok(reg.enterSettlement(prep,k(),leaves(s,"10",null))));
  assertEquals("60000",f.get("advancesOwed"));
  assertFalse(f.get("advancesNotPaidOut")!=null&&new BigDecimal(f.get("advancesNotPaidOut").toString()).signum()>0);
  approveSettlement(reg,f);
  assertEquals("90000",taken(adv));
  // a later month finds nothing left to take
  UUID november=id(body(ok(payroll.createPeriod(prep,k(),new PeriodRequest(EMP,CTRY,CUR,LocalDate.parse("2026-11-01"),LocalDate.parse("2026-11-30"))))));
  ok(payroll.calculate(prep,k(),november));
  assertEquals("90000",taken(adv),"never twice");
 }
 /** 90,000 approved, 30,000 a month from October. The money is not handed over yet. */
 Map<String,Object> agreedAdvance(PayRegisterService reg,UUID staffId){
  Map<String,Object> asked=body(ok(reg.requestAdvance(prep,k(),new PayRegisterService.AdvanceRequest(staffId,"ADVANCE","90000","30000",LocalDate.parse("2026-10-01"),null,"School fees"))));
  return body(ok(reg.decideAdvance(approver,k(),id(asked),new PayRegisterService.RegisterDecision(ver(asked),true,null))));
 }
 /** The same advance, handed over. */
 UUID paidAdvance(PayRegisterService reg,UUID staffId){
  Map<String,Object> agreed=agreedAdvance(reg,staffId);
  ok(reg.payOutAdvance(instructor,k(),id(agreed),new PayRegisterService.PayOutRequest(ver(agreed),"CASH-002")));
  return id(agreed);
 }
 PayRegisterService.SettlementRequest leaves(UUID staffId,String unpaidDays,UUID corrects){
  return new PayRegisterService.SettlementRequest(staffId,"RESIGNATION",LocalDate.parse("2026-10-31"),"400000",unpaidDays,"0",null,"2",corrects,corrects==null?null:"Entered again");
 }
 Map<String,Object> approveSettlement(PayRegisterService reg,Map<String,Object> f){
  Map<String,Object> c=body(ok(reg.checkSettlement(accountant,k(),id(f),new PayRegisterService.RegisterDecision(ver(f),true,null))));
  return body(ok(reg.approveSettlement(approver,k(),id(f),new PayRegisterService.RegisterDecision(ver(c),true,null))));
 }
 String taken(UUID adv){return admin.queryForObject("SELECT trim_scale(coalesce((SELECT sum(amount) FROM medicuria_hr.pay_advance_repayments WHERE advance_id=?),0)+medicuria_hr.advance_in_open_runs(?))::text",String.class,adv,adv);}
 /** The settlement takes the whole debt first: the run of the same month takes nothing, before and after the approval, also on a retry. */
 @Test void aSettlementEnteredFirstTakesTheDebtAndTheRunDoesNot(){
  UUID s=activeStaff("S1","400000");approvedRules();UUID p=openPeriod();PayRegisterService reg=new PayRegisterService(db);UUID adv=paidAdvance(reg,s);
  UUID key=k();var in=leaves(s,"10",null);
  Map<String,Object> f=body(ok(reg.enterSettlement(prep,key,in)));ok(reg.enterSettlement(prep,key,in));
  assertEquals("90000",f.get("advancesOwed"));
  Map<String,Object> run=body(ok(payroll.calculate(prep,k(),p)));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_hr.pay_advance_deductions"),"the settlement holds the debt");
  assertEquals("invalid_repayment",code(()->reg.recordRepayment(prep,k(),adv,new PayRegisterService.RepaymentRequest(LocalDate.parse("2026-10-01"),"30000"))),"nor by hand");
  rejectRun(run);
  Map<String,Object> c=body(ok(reg.checkSettlement(accountant,k(),id(f),new PayRegisterService.RegisterDecision(ver(f),true,null))));
  UUID yes=k();var decision=new PayRegisterService.RegisterDecision(ver(c),true,null);
  ok(reg.approveSettlement(approver,yes,id(f),decision));ok(reg.approveSettlement(approver,yes,id(f),decision));
  assertEquals("REPAID",st("pay_advances",adv));assertEquals("90000",taken(adv));
  ok(payroll.calculate(prep,k(),p));
  assertEquals("90000",taken(adv),"taken once");
 }
 /** The run takes its instalment first: the settlement takes the rest. A run refused afterwards gives its part back, and only that part is taken again. */
 @Test void aRunCalculatedFirstKeepsItsPartAndTheSettlementTakesTheRest(){
  UUID s=activeStaff("S1","400000");approvedRules();UUID p=openPeriod();PayRegisterService reg=new PayRegisterService(db);UUID adv=paidAdvance(reg,s);
  Map<String,Object> run=body(ok(payroll.calculate(prep,k(),p)));
  Map<String,Object> f=body(ok(reg.enterSettlement(prep,k(),leaves(s,"10",null))));
  assertEquals("60000",f.get("advancesOwed"));
  rejectRun(run);
  Map<String,Object> again=body(ok(payroll.calculate(prep,k(),p)));
  assertEquals("30000",taken(adv),"the part the settlement left");
  approveSettlement(reg,f);
  assertEquals("90000",taken(adv));assertEquals("APPROVED",st("pay_advances",adv),"closed when the run is reconciled");
  Map<String,Object> sent=checked(body(ok(payroll.submit(prep,k(),id(again),new PayrollService.Transition(ver(again))))));
  ok(payroll.decide(approver,k(),id(sent),new PayrollService.Decision(ver(sent),true,null,true)));
 }
 /** Sent back, a settlement holds nothing; entered again it takes only what is then owed. It never takes back more than it pays. */
 @Test void aSettlementSentBackGivesTheDebtBackAndOneThatPaysLittleTakesLittle(){
  UUID s=activeStaff("S1","400000");approvedRules();UUID p=openPeriod();PayRegisterService reg=new PayRegisterService(db);UUID adv=paidAdvance(reg,s);
  Map<String,Object> f=body(ok(reg.enterSettlement(prep,k(),leaves(s,"10",null))));
  ok(reg.checkSettlement(accountant,k(),id(f),new PayRegisterService.RegisterDecision(ver(f),false,"Days are wrong")));
  ok(payroll.calculate(prep,k(),p));assertEquals("30000",taken(adv));
  Map<String,Object> g=body(ok(reg.enterSettlement(prep,k(),leaves(s,"3",id(f)))));   // pays 40000
  assertEquals("60000",g.get("advancesOwed"));
  approveSettlement(reg,g);
  assertEquals("70000",taken(adv),"30000 by the run, 40000 by the settlement; 20000 stays owed");
  assertEquals("APPROVED",st("pay_advances",adv));
 }
 /** A debt stopped after the settlement was entered is no longer owed: the settlement is not approved with it. */
 @Test void aSettlementIsNotApprovedWithADebtThatWasStopped(){
  UUID s=activeStaff("S1","400000");PayRegisterService reg=new PayRegisterService(db);UUID adv=paidAdvance(reg,s);
  Map<String,Object> f=body(ok(reg.enterSettlement(prep,k(),leaves(s,"10",null))));
  ok(reg.stopAdvance(approver,k(),adv,new PayRegisterService.StopRequest(admin.queryForObject("SELECT version FROM medicuria_hr.pay_advances WHERE id=?",Long.class,adv),"Written off")));
  Map<String,Object> c=body(ok(reg.checkSettlement(accountant,k(),id(f),new PayRegisterService.RegisterDecision(ver(f),true,null))));
  assertEquals("settlement_debts_changed",code(()->reg.approveSettlement(approver,k(),id(f),new PayRegisterService.RegisterDecision(ver(c),true,null))));
  assertEquals("CHECKED",st("final_settlements",id(f)));
 }
 /** Approved but never handed over: the settlement names it and does not take it, and the money can no longer be handed over by mistake. */
 @Test void aSettlementDoesNotTakeAnAdvanceThatWasNeverHandedOver(){
  UUID s=activeStaff("S1","400000");PayRegisterService reg=new PayRegisterService(db);
  Map<String,Object> agreed=agreedAdvance(reg,s);UUID adv=id(agreed);var hand=new PayRegisterService.PayOutRequest(ver(agreed),"CASH-003");
  Map<String,Object> f=body(ok(reg.enterSettlement(prep,k(),leaves(s,"10",null))));
  assertEquals("0",f.get("advancesOwed"));assertEquals("90000",f.get("advancesNotPaidOut"));assertEquals(f.get("unpaidPay"),f.get("totalBeforeTax"));
  assertEquals("advance_person_left",code(()->reg.payOutAdvance(instructor,k(),adv,hand)),"the settlement is on its way");
  // sent back, it holds nobody: the money may be handed over, or the settlement entered again
  ok(reg.checkSettlement(accountant,k(),id(f),new PayRegisterService.RegisterDecision(ver(f),false,"Days are wrong")));
  Map<String,Object> g=body(ok(reg.enterSettlement(prep,k(),leaves(s,"10",id(f)))));
  approveSettlement(reg,g);
  assertEquals("0",taken(adv));assertEquals("APPROVED",st("pay_advances",adv));
  assertEquals("advance_person_left",code(()->reg.payOutAdvance(instructor,k(),adv,hand)));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_hr.pay_advances WHERE paid_out_at IS NOT NULL"));
 }
 /** Without any settlement: a person whose employment ended is refused, and after a rehire the money can be handed over again. */
 @Test void anAdvanceIsNotHandedToAPersonWhoLeft(){
  UUID s=activeStaff("S1","400000");PayRegisterService reg=new PayRegisterService(db);
  Map<String,Object> agreed=agreedAdvance(reg,s);var hand=new PayRegisterService.PayOutRequest(ver(agreed),"CASH-003");
  change(s,"TERMINATE",LocalDate.parse("2026-11-07"));
  assertEquals("TERMINATED",st("staff",s));
  assertEquals("advance_person_left",code(()->reg.payOutAdvance(instructor,k(),id(agreed),hand)));
  clock.now=clock.now.plusSeconds(86400);
  change(s,"REHIRE",LocalDate.parse("2026-11-08"));
  ok(reg.payOutAdvance(instructor,k(),id(agreed),hand));
 }
 /** Entered before this rule with an advance that was never handed over: refused at the approval, entered again without it. */
 @Test void anOlderSettlementHoldingAnAdvanceNeverHandedOverIsNotApproved(){
  UUID s=activeStaff("S1","400000");PayRegisterService reg=new PayRegisterService(db);UUID adv=id(agreedAdvance(reg,s));
  Map<String,Object> f=body(ok(reg.enterSettlement(prep,k(),leaves(s,"10",null))));
  ok(reg.checkSettlement(accountant,k(),id(f),new PayRegisterService.RegisterDecision(ver(f),false,"Copy for the test")));
  // the row as the earlier service wrote it: the same figures, less the advance
  UUID old=k();
  admin.update("INSERT INTO medicuria_hr.final_settlements SELECT (jsonb_populate_record(f,jsonb_build_object('id',?::text,'status','ENTERED','version',1,'checked_by',NULL,'checked_at',NULL,'decision_note',NULL,"+
   "'advances_owed',90000,'total_before_tax',f.total_before_tax-90000,'rules',f.rules||jsonb_build_object('debtsTaken',jsonb_build_object(?::text,'90000'))))).* FROM medicuria_hr.final_settlements f WHERE f.id=?",
   old.toString(),adv.toString(),id(f));
  Map<String,Object> c=body(ok(reg.checkSettlement(accountant,k(),old,new PayRegisterService.RegisterDecision(1,true,null))));
  assertEquals("settlement_debts_changed",code(()->reg.approveSettlement(approver,k(),old,new PayRegisterService.RegisterDecision(ver(c),true,null))));
  assertEquals("CHECKED",st("final_settlements",old));assertEquals("0",taken(adv));
  ok(reg.approveSettlement(approver,k(),old,new PayRegisterService.RegisterDecision(ver(c),false,"Enter it again")));
  assertEquals("0",body(ok(reg.enterSettlement(prep,k(),leaves(s,"10",old)))).get("advancesOwed"));
 }
 /** One HR officer: the start of work they asked for reaches the director, by notice and in the list; never the officer's own request, never one's own file. */
 @Test void theDirectorIsToldAboutAStartOfWorkAndFindsItInTheList(){
  var inbox=new PendingDecisionsApi(db,clock);UUID directorId=k();Actor director=a(directorId,Perm.STAFF_APPROVE,Perm.STAFF_READ);
  Map<String,Object> s=body(ok(staff.onboard(officer,k(),new OnboardRequest("SW1","GivenSW1","FamilySW1",dept,pos,HIRE,"STANDARD",null))));
  UUID key=k();ChangeRequest in=new ChangeRequest(ver(s),"ACTIVATE",HIRE,"start of employment",null,null);
  UUID change=id(body(ok(staff.requestChange(officer,key,id(s),in))));ok(staff.requestChange(officer,key,id(s),in));
  assertEquals(List.of("JOB_HOSPITAL_DIRECTOR","JOB_HR_OFFICER"),toldJobs("Start of work"),"one notice each, also after a repeated request");
  assertEquals("/workforce/hr/approval/"+change,admin.queryForObject("SELECT link FROM medicuria_hr.decision_notices WHERE recipient_job='JOB_HOSPITAL_DIRECTOR' AND title LIKE '%Start of work%'",String.class));
  java.util.function.Predicate<Actor> waits=x->inbox.items(x).stream().anyMatch(i->"STAFF_START".equals(i.get("kind"))&&change.toString().equals(i.get("id")));
  assertTrue(waits.test(director));
  assertFalse(waits.test(a(officerId,Perm.STAFF_APPROVE,Perm.STAFF_READ)),"not the person who asked");
  assertFalse(waits.test(a(k(),Perm.STAFF_READ)),"not without the right");
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",directorId,id(s));
  assertFalse(waits.test(director),"not one's own start");
  assertEquals("decider_is_subject",code(()->staff.decideChange(director,k(),change,new StaffService.Decision(1,true,null))));
  admin.update("UPDATE medicuria_hr.staff SET user_ref=NULL WHERE id=?",id(s));
  ok(staff.decideChange(director,k(),change,new StaffService.Decision(1,true,null)));
  assertEquals("ACTIVE",st("staff",id(s)));assertFalse(waits.test(director));
 }
 @Test void concurrentApprovalsCalculationsAndPaymentInstructionsHaveExactlyOneWinner()throws Exception{
  activeStaff("S1","400000");approvedRules();UUID p=openPeriod();
  ExecutorService pool=Executors.newFixedThreadPool(2);
  CyclicBarrier gate=new CyclicBarrier(2);
  Callable<String> calc1=()->{gate.await();try{return "OK"+payroll.calculate(prep,k(),p).status();}catch(Violation v){return v.code();}};
  Callable<String> calc2=()->{gate.await();try{return "OK"+payroll.calculate(a(UUID.randomUUID(),Perm.PAYROLL_PREPARE),k(),p).status();}catch(Violation v){return v.code();}};
  Future<String> f1=pool.submit(calc1),f2=pool.submit(calc2);
  List<String> r1=List.of(f1.get(30,TimeUnit.SECONDS),f2.get(30,TimeUnit.SECONDS));
  assertEquals(1,r1.stream().filter(x->x.equals("OK201")).count(),r1.toString());
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.payroll_runs WHERE status='CALCULATED'"));
  Map<String,Object> run=payroll.getRun(prep,admin.queryForObject("SELECT id FROM medicuria_hr.payroll_runs",UUID.class));
  Map<String,Object> sub=checked(body(ok(payroll.submit(prep,k(),id(run),new PayrollService.Transition(ver(run))))));
  Actor a2=a(UUID.randomUUID(),Perm.PAYROLL_APPROVE);
  CyclicBarrier gate2=new CyclicBarrier(2);
  Future<String> g1=pool.submit(()->{gate2.await();try{return "OK"+payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),true,null,true)).status();}catch(Violation v){return v.code();}});
  Future<String> g2=pool.submit(()->{gate2.await();try{return "OK"+payroll.decide(a2,k(),id(sub),new PayrollService.Decision(ver(sub),true,null,true)).status();}catch(Violation v){return v.code();}});
  List<String> r2=List.of(g1.get(30,TimeUnit.SECONDS),g2.get(30,TimeUnit.SECONDS));
  assertEquals(1,r2.stream().filter(x->x.equals("OK200")).count(),r2.toString());
  Map<String,Object> ap=payroll.getRun(prep,id(run));
  Actor i2=a(UUID.randomUUID(),Perm.PAYMENT_INSTRUCT);CyclicBarrier gate3=new CyclicBarrier(2);
  Future<String> h1=pool.submit(()->{gate3.await();try{return "OK"+payroll.instruct(instructor,k(),id(ap),new PayrollService.Transition(ver(ap))).status();}catch(Violation v){return v.code();}});
  Future<String> h2=pool.submit(()->{gate3.await();try{return "OK"+payroll.instruct(i2,k(),id(ap),new PayrollService.Transition(ver(ap))).status();}catch(Violation v){return v.code();}});
  List<String> r3=List.of(h1.get(30,TimeUnit.SECONDS),h2.get(30,TimeUnit.SECONDS));pool.shutdown();
  assertEquals(1,r3.stream().filter(x->x.equals("OK201")).count(),r3.toString());
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.payment_instructions"),"never two payments for one employee and period");
 }

 // ---------------------------------------------------------------- rosters, attendance, leave
 @Test void rosterEnforcesConflictsRestCoverageOvertimeAndIndependentPublication(){
  UUID s1=activeStaff("S1","400000"),s2=activeStaff("S2","400000");
  UUID day=UUID.fromString((String)body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("DAY","07:00",480)))).get("id"));
  UUID night=UUID.fromString((String)body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("NIGHT","19:00",600)))).get("id"));
  ok(time.setCoverage(rosterMgr,k(),new CoverageRequest(dept,day,2)));
  LocalDate mon=LocalDate.parse("2026-11-09");
  Map<String,Object> ro=body(ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,mon,mon.plusDays(1)))));
  assertEquals("duplicate_record",code(()->time.createRoster(rosterMgr,k(),new RosterRequest(dept,mon,mon.plusDays(2)))));
  ok(time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(day,s1,mon,false)));
  ok(time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(night,s1,mon,false)));     // 4h after the day shift ends: rest violation
  ok(time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(day,null,mon,false)));      // vacancy
  var chk=time.check(rosterMgr,id(ro));
  assertEquals(false,chk.get("ok"));assertTrue(chk.get("problems").toString().contains("REST:"+s1));assertTrue(chk.get("problems").toString().contains("GAP:"+day));
  assertEquals(1L,((Number)chk.get("vacancies")).longValue());
  assertEquals("rest_violation",code(()->time.submit(rosterMgr,k(),id(ro),new TimeService.Transition(1))));
  assertEquals("roster_conflict",code(()->time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(day,s1,mon.plusDays(5),false))),"outside the period");
  // fix: remove the night shift, staff the day shift twice, add authorised overtime
  UUID nightShift=admin.queryForObject("SELECT id FROM medicuria_hr.roster_shifts WHERE template_id=? AND staff_id=?",UUID.class,night,s1);
  ok(time.removeShift(rosterMgr,k(),nightShift));
  admin.update("DELETE FROM medicuria_hr.roster_shifts WHERE staff_id IS NULL");
  ok(time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(day,s2,mon,false)));
  Map<String,Object> ot=body(ok(time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(day,s1,mon.plusDays(1),true))));
  assertEquals("roster_conflict",code(()->time.submit(rosterMgr,k(),id(ro),new TimeService.Transition(1))),"overtime not authorised");
  Actor creatorAsAuthoriser=a(rosterMgrId,Perm.OVERTIME_AUTHORIZE);
  assertEquals("approver_must_be_independent",code(()->time.authorizeOvertime(creatorAsAuthoriser,k(),id(ot))));
  ok(time.authorizeOvertime(rosterRev,k(),id(ot)));
  // coverage on day 2 still 1 < 2 requirement
  assertEquals("coverage_gap",code(()->time.submit(rosterMgr,k(),id(ro),new TimeService.Transition(1))));
  ok(time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(day,s2,mon.plusDays(1),false)));
  Map<String,Object> sub=body(ok(time.submit(rosterMgr,k(),id(ro),new TimeService.Transition(1))));
  // The hospital director approves rosters by default (V1538); a director who prepared the roster still cannot.
  assertEquals("permission_denied",code(()->time.review(a(k(),Perm.ROSTER_REVIEW),k(),id(sub),new TimeService.Decision(ver(sub),true,null))));
  assertEquals("reviewer_must_be_independent",code(()->time.review(a(rosterMgrId,Perm.ROSTER_REVIEW,Perm.DEPARTMENT_HEAD_MANAGE),k(),id(sub),new TimeService.Decision(ver(sub),true,null))));
  assertEquals("invalid_transition",code(()->time.addShift(rosterMgr,k(),id(sub),new ShiftRequest(day,s2,mon,false))),"submitted rosters are frozen");
  Map<String,Object> pub=body(ok(time.review(rosterRev,k(),id(sub),new TimeService.Decision(ver(sub),true,null))));
  assertEquals("PUBLISHED",pub.get("status"));
  // revision supersedes the published roster only when independently published
  Map<String,Object> rev=body(ok(time.revise(rosterMgr,k(),id(pub),new TimeService.Transition(ver(pub)))));
  assertEquals(2,((Number)rev.get("revision")).intValue());assertEquals("PUBLISHED",st("rosters",id(pub)));
  assertEquals("roster_conflict",code(()->time.submit(rosterMgr,k(),id(rev),new TimeService.Transition(1))),"overtime authorisation does not carry over to a revision");
  ok(time.authorizeOvertime(rosterRev,k(),admin.queryForObject("SELECT id FROM medicuria_hr.roster_shifts WHERE roster_id=? AND overtime",UUID.class,id(rev))));
  Map<String,Object> rsub=body(ok(time.submit(rosterMgr,k(),id(rev),new TimeService.Transition(1))));
  ok(time.review(rosterRev,k(),id(rsub),new TimeService.Decision(ver(rsub),true,null)));
  assertEquals("SUPERSEDED",st("rosters",id(pub)));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.rosters WHERE status='PUBLISHED'"));
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_hr.rosters(id,cell_id,facility_id,department_id,period_start,period_end,revision,status,created_by,reviewed_by,version) "+
   "SELECT gen_random_uuid(),cell_id,facility_id,department_id,period_start,period_end,9,'PUBLISHED',created_by,reviewed_by,1 FROM medicuria_hr.rosters WHERE status='PUBLISHED'"),"two published rosters for one period");
 }
 @Test void attendanceImportIsIdempotentCorrectionsKeepHistoryAndApprovalIsFinal(){
  UUID s=activeStaff("S1","400000");
  Instant in=Instant.parse("2026-10-05T07:00:00Z"),out=in.plus(Duration.ofHours(8));
  var rec=new AttendanceRequest(s,LocalDate.parse("2026-10-05"),in,out,"IMPORT","DEV-0001");
  assertEquals(1,((Number)body(ok(time.importBatch(attendance,k(),new ImportRequest(List.of(rec))))).get("inserted")).intValue());
  Map<String,Object> again=body(ok(time.importBatch(attendance,k(),new ImportRequest(List.of(rec)))));
  assertEquals(0,((Number)again.get("inserted")).intValue());assertEquals(1,((Number)again.get("skipped")).intValue());
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.attendance_records"));
  UUID a1=admin.queryForObject("SELECT id FROM medicuria_hr.attendance_records",UUID.class);
  Map<String,Object> x=db.scoped(attReviewer,()->db.one("SELECT * FROM medicuria_hr.attendance_records WHERE id=?",a1));
  assertEquals("reviewer_must_be_independent",code(()->time.decideAttendance(a(attId,Perm.ATTENDANCE_REVIEW),k(),a1,new TimeService.Decision(ver(x),true,null))));
  Map<String,Object> disp=body(ok(time.dispute(attendance,k(),a1,new DisputeRequest(ver(x),"clock drift"))));
  Map<String,Object> fixed=body(ok(time.correct(attendance,k(),a1,new CorrectionRequest(ver(disp),in,out.plus(Duration.ofMinutes(30)),"badge reader slow"))));
  assertEquals(a1.toString(),String.valueOf(fixed.get("correctsId")));
  assertEquals("CORRECTED",st("attendance_records",a1),"the original is kept");
  assertEquals("APPROVED",body(ok(time.decideAttendance(attReviewer,k(),id(fixed),new TimeService.Decision(ver(fixed),true,null)))).get("status"));
  @SuppressWarnings("unchecked") var approvedRows=(List<Map<String,Object>>)time.listAttendance(attReviewer,s,"APPROVED",null,null,0,10).get("items");
  assertEquals(attRevId,approvedRows.getFirst().get("decidedBy"),"S04 shows the approver");assertEquals(attId,approvedRows.getFirst().get("capturedBy"));assertNotNull(approvedRows.getFirst().get("decidedAt"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.attendance_records SET clock_out=clock_out+interval '1 hour' WHERE id=?",id(fixed)));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.attendance_records"));
  assertEquals("invalid_attendance",code(()->time.capture(attendance,k(),new AttendanceRequest(s,LocalDate.parse("2026-10-06"),out,in,"MANUAL",null))));
 }
 @Test void leaveAccrualHolidaysBalancesAndIndependentDecisions(){
  UUID s=activeStaff("S1","400000");
  Map<String,Object> annual=body(ok(time.createLeaveType(manager,k(),new LeaveTypeRequest("ANNUAL",true,"1.25","30"))));
  ok(time.addHoliday(manager,k(),new HolidayRequest(LocalDate.parse("2026-11-18"),"Synthetic holiday")));
  // hired 1 Jan: by 16 Nov that is 10 whole months x 1.25 = 12.5 days
  assertEquals("12.5000",time.balances(manager,s).getFirst().get("balance").toString());
  Map<String,Object> lr=body(ok(time.requestLeave(rosterMgr,k(),new LeaveRequestIn(s,id(annual),LocalDate.parse("2026-11-16"),LocalDate.parse("2026-11-20")))));
  assertEquals(0,new BigDecimal("4").compareTo((BigDecimal)lr.get("days")),"Mon-Fri minus the Wednesday holiday");
  assertEquals("insufficient_leave",code(()->time.requestLeave(rosterMgr,k(),new LeaveRequestIn(s,id(annual),LocalDate.parse("2026-12-01"),LocalDate.parse("2026-12-31")))));
  assertEquals("duplicate_record",code(()->time.requestLeave(rosterMgr,k(),new LeaveRequestIn(s,id(annual),LocalDate.parse("2026-11-19"),LocalDate.parse("2026-11-20")))),"overlapping request");
  assertEquals("decider_must_be_independent",code(()->time.decideLeave(a(rosterMgrId,Perm.LEAVE_DECIDE),k(),id(lr),new TimeService.Decision(ver(lr),true,null))));
  ok(time.decideLeave(manager,k(),id(lr),new TimeService.Decision(ver(lr),true,null)));
  assertEquals("8.5000",time.balances(manager,s).getFirst().get("balance").toString());
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.leave_requests SET status='REJECTED' WHERE id=?",id(lr)),"decided leave is immutable");
  // approved leave blocks rostering on those days
  UUID day=UUID.fromString((String)body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("DAY","07:00",480)))).get("id"));
  Map<String,Object> ro=body(ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,LocalDate.parse("2026-11-16"),LocalDate.parse("2026-11-22")))));
  assertEquals("roster_conflict",code(()->time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(day,s,LocalDate.parse("2026-11-17"),false))));
 }

 /** The three leave settings of the hospital are read where they apply; none of them refuses anything. */
 @Test void theLeaveSettingsAreReadWhereTheyApply(){
  java.util.function.BiConsumer<String,String> set=(key,value)->admin.update("INSERT INTO medicuria_hr.facility_settings(cell_id,facility_id,setting_key,value,version,updated_by) VALUES (?,?,?,?::jsonb,1,?)",cell,facility,key,value,rosterMgrId);
  UUID s=activeStaff("S1","400000");
  Map<String,Object> annual=body(ok(time.createLeaveType(manager,k(),new LeaveTypeRequest("ANNUAL",true,null,"30"))));
  assertEquals(0,new BigDecimal("1.5").compareTo((BigDecimal)annual.get("accrualPerMonth")),"18 days a year");
  set.accept("leave_days_earned_per_year","24");
  assertEquals(0,new BigDecimal("2").compareTo((BigDecimal)body(ok(time.createLeaveType(manager,k(),new LeaveTypeRequest("ANNUAL24",true,"","30")))).get("accrualPerMonth")));
  assertEquals(0,new BigDecimal("1.25").compareTo((BigDecimal)body(ok(time.createLeaveType(manager,k(),new LeaveTypeRequest("OWN",true,"1.25","30")))).get("accrualPerMonth")),"a rate given is kept");
  assertEquals("invalid_leave_type",code(()->time.createLeaveType(manager,k(),new LeaveTypeRequest("UNPAID",false,null,"0"))));
  LocalDate asked=admin.queryForObject("SELECT current_date",java.sql.Date.class).toLocalDate();
  Map<String,Object> unpaid=body(ok(time.createLeaveType(manager,k(),new LeaveTypeRequest("FREE",false,"0","0"))));
  ok(time.requestLeave(rosterMgr,k(),new LeaveRequestIn(s,id(unpaid),asked.plusDays(8),asked.plusDays(11))));
  ok(time.requestLeave(rosterMgr,k(),new LeaveRequestIn(s,id(unpaid),asked.plusDays(40),asked.plusDays(43))));
  java.util.function.Supplier<List<Object>> late=()->((List<?>)time.listLeave(manager,s,null,0,25).get("items")).stream().map(x->((Map<?,?>)x).get("shortNotice")).map(x->(Object)x).toList();
  assertEquals(List.of(false,true),late.get(),"fifteen days' notice, latest leave first");
  set.accept("leave_notice_days","3");
  assertEquals(List.of(false,false),late.get());
  UUID day=UUID.fromString((String)body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("DAY","07:00",480)))).get("id"));
  Map<String,Object> ro=body(ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,LocalDate.parse("2026-11-16"),LocalDate.parse("2026-11-22")))));
  ok(time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(day,s,LocalDate.parse("2026-11-17"),false)));
  assertEquals(List.of(),time.check(rosterMgr,id(ro)).get("cover"),"one person is enough by default, and a day nobody planned is no gap");
  set.accept("leave_min_on_duty_per_shift","2");
  Map<String,Object> check=time.check(rosterMgr,id(ro));
  assertEquals("[{day=2026-11-17, templateCode=DAY, onDuty=1, minimum=2}]",check.get("cover").toString());
  assertEquals(true,check.get("ok"),"a warning refuses no roster: "+check);
 }

 // ---------------------------------------------------------------- overlapping attendance: one worked minute is approved and paid once
 static Instant at(String t){return Instant.parse("2026-10-"+t+":00Z");}
 Map<String,Object> record(UUID s,String from,String to){
  return body(ok(time.capture(attendance,k(),new AttendanceRequest(s,LocalDate.parse("2026-10-"+from.substring(0,2)),at(from),at(to),"MANUAL",null))));
 }
 Reply approve(Map<String,Object> x){return time.decideAttendance(attReviewer,k(),id(x),new TimeService.Decision(ver(x),true,null));}
 BigDecimal gross(UUID run){return admin.queryForObject("SELECT gross FROM medicuria_hr.payroll_lines WHERE run_id=?",BigDecimal.class,run);}
 @Test void overlappingImportAndManualCaptureCannotBothBeApprovedAndPayEightHours(){
  UUID s=activeStaff("H1","100","HOURLY");approvedRules();UUID p=openPeriod();
  ok(time.importBatch(attendance,k(),new ImportRequest(List.of(new AttendanceRequest(s,LocalDate.parse("2026-10-05"),at("05T08:00"),at("05T16:00"),"IMPORT","DEV-1")))));
  ok(approve(db.scoped(attReviewer,()->db.one("SELECT * FROM medicuria_hr.attendance_records"))));
  Map<String,Object> manual=record(s,"05T12:00","05T16:00");
  assertEquals("attendance_overlap",code(()->approve(manual)));
  assertEquals("CAPTURED",st("attendance_records",id(manual)));
  // a write that bypasses the service is refused by PostgreSQL
  assertTrue(asRuntime(attRevId,"UPDATE medicuria_hr.attendance_records SET status='APPROVED',decided_by='"+attRevId+"',decided_at=now(),version=version+1 WHERE id='"+id(manual)+"'").contains("m24_attendance_overlap"));
  assertTrue(asRuntime(attRevId,"INSERT INTO medicuria_hr.attendance_records(id,cell_id,facility_id,staff_id,work_date,clock_in,clock_out,source,status,captured_by,version) "+
   "SELECT gen_random_uuid(),cell_id,facility_id,staff_id,work_date,clock_in,clock_out,'MANUAL','APPROVED','"+attRevId+"',1 FROM medicuria_hr.attendance_records WHERE id='"+id(manual)+"'").contains("m24_attendance_overlap"));
  // explicit, audited resolution: returned with a reason, so the period pays the eight hours worked
  ok(time.decideAttendance(attReviewer,k(),id(manual),new TimeService.Decision(ver(manual),false,"already covered by the device import")));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.audit_events WHERE aggregate_id=? AND action='RETURN' AND actor_id=?",id(manual),attRevId));
  Map<String,Object> run=body(ok(payroll.calculate(prep,k(),p)));
  assertEquals(0,new BigDecimal("50800").compareTo(gross(id(run))));
 }
 @Test void splitAdjacentOvernightAndCorrectedAttendanceIsApprovedAndPaidInFull(){
  UUID s=activeStaff("H1","100","HOURLY"),other=activeStaff("H2","100","MONTHLY");approvedRules();UUID p=openPeriod();
  ok(approve(record(s,"05T08:00","05T12:00")));
  ok(approve(record(s,"05T14:00","05T18:00")));                               // split shift
  ok(approve(record(s,"05T18:00","05T20:00")));                               // adjacent: ends and starts at the same instant
  ok(approve(record(s,"05T22:00","06T06:00")));                               // overnight
  ok(approve(record(s,"06T06:00","06T07:00")));
  ok(approve(record(other,"05T08:00","05T12:00")));                           // another employee's identical hours
  Map<String,Object> early=record(s,"06T05:00","06T09:00");                   // overlaps the overnight record filed under the previous work date
  assertEquals("attendance_overlap",code(()->approve(early)));
  Map<String,Object> fixed=body(ok(time.correct(attendance,k(),id(early),new CorrectionRequest(ver(early),at("06T07:00"),at("06T09:00"),"night shift already recorded until 07:00"))));
  assertEquals(id(early),fixed.get("correctsId"));
  ok(approve(fixed));
  assertEquals("CORRECTED",st("attendance_records",id(early)));
  UUID run=id(body(ok(payroll.calculate(prep,k(),p))));
  assertEquals(0,new BigDecimal("52100").compareTo(admin.queryForObject("SELECT gross FROM medicuria_hr.payroll_lines WHERE run_id=? AND staff_id=?",BigDecimal.class,run,s)),"4+4+2+8+1+2 = 21 hours");
 }
 @Test void concurrentApprovalsOfOverlappingAttendanceHaveOneWinner()throws Exception{
  UUID s=activeStaff("H1","100","HOURLY");
  try(var pool=Executors.newFixedThreadPool(2)){
   for(int d=10;d<20;d++){
    Map<String,Object> a=record(s,d+"T08:00",d+"T16:00"),b=record(s,d+"T12:00",d+"T16:00");
    var gate=new CyclicBarrier(2);
    List<String> got=new ArrayList<>();
    for(var f:pool.invokeAll(List.<Callable<String>>of(()->{gate.await();return code(()->approve(a));},()->{gate.await();return code(()->approve(b));})))got.add(f.get());
    Collections.sort(got);
    assertEquals(List.of("NO_ERROR","attendance_overlap"),got);
   }
  }
  assertEquals(10L,count("SELECT count(*) FROM medicuria_hr.attendance_records WHERE status='APPROVED'"));
 }
 @Test void postgresSerialisesOverlappingApprovalsWithoutTheServiceLock()throws Exception{
  UUID s=activeStaff("H1","100","HOURLY");
  UUID a=id(record(s,"05T08:00","05T16:00")),b=id(record(s,"05T12:00","05T16:00"));
  String sql="UPDATE medicuria_hr.attendance_records SET status='APPROVED',decided_by='"+attRevId+"',decided_at=now(),version=version+1 WHERE id='%s'";
  String scope="SELECT set_config('medicuria.cell','"+cell+"',true),set_config('medicuria.facility','"+facility+"',true),set_config('medicuria.actor','"+attRevId+"',true)";
  try(Connection c1=runtimeDs.getConnection();Connection c2=runtimeDs.getConnection();var pool=Executors.newSingleThreadExecutor()){
   for(Connection c:List.of(c1,c2)){c.setAutoCommit(false);try(Statement q=c.createStatement()){q.execute(scope);}}
   try(Statement q=c1.createStatement()){assertEquals(1,q.executeUpdate(sql.formatted(a)));}
   Future<String> second=pool.submit(()->{try(Statement q=c2.createStatement()){q.executeUpdate(sql.formatted(b));c2.commit();return "OK";}catch(SQLException e){c2.rollback();return e.getSQLState();}});
   assertThrows(TimeoutException.class,()->second.get(500,TimeUnit.MILLISECONDS),"the second approval waits for the first");
   c1.commit();
   assertEquals("23P01",second.get(10,TimeUnit.SECONDS));
   // a snapshot taken before the lock could hide the first approval, so that isolation level is refused
   c2.setTransactionIsolation(Connection.TRANSACTION_REPEATABLE_READ);
   try(Statement q=c2.createStatement()){q.execute(scope);assertTrue(assertThrows(SQLException.class,()->q.executeUpdate(sql.formatted(b))).getMessage().contains("isolation"));}
   c2.rollback();
  }
  assertEquals("CAPTURED",st("attendance_records",b));
 }
 /** Marks a run as calculated before V005, which leaves the column NULL. */
 void legacyRun(UUID run){
  admin.execute("ALTER TABLE medicuria_hr.payroll_runs DISABLE TRIGGER payroll_runs_03_attendance_counting");
  admin.update("UPDATE medicuria_hr.payroll_runs SET attendance_counted_once=NULL WHERE id=?",run);
  admin.execute("ALTER TABLE medicuria_hr.payroll_runs ENABLE TRIGGER payroll_runs_03_attendance_counting");
 }
 @Test void overlapsApprovedBeforeTheMigrationAreReportedAndNeverOverpaidInUnpaidPeriods(){
  UUID s=activeStaff("H1","100","HOURLY"),monthly=activeStaff("M1","1000");approvedRules();UUID p=openPeriod();
  ok(approve(record(s,"05T08:00","05T16:00")));
  // rows an installation could already hold: the same four hours again, once in October and once filed under November
  admin.execute("ALTER TABLE medicuria_hr.attendance_records DISABLE TRIGGER attendance_records_02_no_overlap");
  for(String w:List.of("2026-10-05","2026-11-01"))admin.update("INSERT INTO medicuria_hr.attendance_records(id,cell_id,facility_id,staff_id,work_date,clock_in,clock_out,source,status,captured_by,decided_by,decided_at,version) "+
   "SELECT gen_random_uuid(),cell_id,facility_id,staff_id,?::date,clock_in+interval '4 hours',clock_out,'MANUAL','APPROVED',captured_by,decided_by,decided_at,2 FROM medicuria_hr.attendance_records WHERE clock_in='2026-10-05T08:00:00Z'",w);
  admin.execute("ALTER TABLE medicuria_hr.attendance_records ENABLE TRIGGER attendance_records_02_no_overlap");
  String before=admin.queryForObject("SELECT string_agg(r::text,'|' ORDER BY id) FROM medicuria_hr.attendance_records r",String.class);
  Map<String,Object> report=time.attendanceOverlaps(attReviewer);
  assertEquals(3L,report.get("total"));
  assertEquals(240,((Map<?,?>)((List<?>)report.get("items")).getFirst()).get("sharedMinutes"));
  assertEquals("permission_denied",code(()->time.attendanceOverlaps(attendance)));
  assertEquals(0L,time.attendanceOverlaps(new Actor(attRevId,cell,UUID.randomUUID(),Set.of(Perm.ATTENDANCE_REVIEW))).get("total"),"another facility sees nothing");

  // a run submitted before the migration cannot be approved, by the service or by direct SQL; it can be rejected
  Map<String,Object> sub=submittedRun(p);
  legacyRun(id(sub));
  assertEquals("attendance_overlap",code(()->payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),true,null,true))));
  assertTrue(asRuntime(approverId,"UPDATE medicuria_hr.payroll_runs SET status='APPROVED',approved_by='"+approverId+"',approved_at=now(),version=version+1 WHERE id='"+id(sub)+"'").contains("m24_attendance_overlap"));
  ok(payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),false,"recalculate: overlapping attendance")));
  // a run approved before the migration cannot be sent for payment; reversal reopens the period
  Map<String,Object> sub2=submittedRun(p);
  Map<String,Object> ap=body(ok(payroll.decide(approver,k(),id(sub2),new PayrollService.Decision(ver(sub2),true,null,true))));
  legacyRun(id(ap));
  assertEquals("attendance_overlap",code(()->payroll.instruct(instructor,k(),id(ap),new PayrollService.Transition(ver(ap)))));
  String pay="INSERT INTO medicuria_hr.payment_instructions(id,cell_id,facility_id,run_id,staff_id,period_id,reference,amount,currency,account_mask,status,instructed_by,version) "+
   "SELECT gen_random_uuid(),cell_id,facility_id,run_id,staff_id,'"+p+"','SYNTH-0001',net,currency,'****','INSTRUCTED','"+instructorId+"',1 FROM medicuria_hr.payroll_lines WHERE run_id='"+id(ap)+"' AND staff_id='%s'";
  assertTrue(asRuntime(instructorId,pay.formatted(s)).contains("m24_attendance_overlap"));
  assertEquals("OK",asRuntime(instructorId,pay.formatted(monthly)),"an unaffected employee is not blocked");
  ok(payroll.reverse(approver,k(),id(ap),new ReverseRequest(ver(ap),"recalculate: overlapping attendance")));
  Map<String,Object> sub3=submittedRun(p);
  assertEquals(0,new BigDecimal("50800").compareTo(admin.queryForObject("SELECT gross FROM medicuria_hr.payroll_lines WHERE run_id=? AND staff_id=?",BigDecimal.class,id(sub3),s)));
  Map<String,Object> good=body(ok(payroll.decide(approver,k(),id(sub3),new PayrollService.Decision(ver(sub3),true,null,true))));
  ok(payroll.instruct(instructor,k(),id(good),new PayrollService.Transition(ver(good))));
  // the same minutes filed under a November work date are not paid again
  UUID nov=id(body(ok(payroll.createPeriod(prep,k(),new PeriodRequest(EMP,CTRY,CUR,LocalDate.parse("2026-11-01"),LocalDate.parse("2026-11-30"))))));
  UUID novRun=id(body(ok(payroll.calculate(prep,k(),nov))));
  assertEquals(0,new BigDecimal("50000").compareTo(admin.queryForObject("SELECT gross FROM medicuria_hr.payroll_lines WHERE run_id=? AND staff_id=?",BigDecimal.class,novRun,s)));
  assertEquals(before,admin.queryForObject("SELECT string_agg(r::text,'|' ORDER BY id) FROM medicuria_hr.attendance_records r",String.class),"approved rows are never rewritten");
  assertTrue(asRuntime(prepId,"UPDATE medicuria_hr.payroll_runs SET attendance_counted_once=NULL WHERE id='"+novRun+"'").contains("m24_immutable_record"));
 }

 // ---------------------------------------------------------------- V002: maker-checker bound to the authenticated actor IN THE DATABASE
 /** Runs one statement as the restricted runtime role with the given transaction-local scope and actor; always rolled back. Returns "OK" or the PostgreSQL message. */
 String asRuntime(UUID actor,String sql){
  try(Connection c=runtimeDs.getConnection()){
   c.setAutoCommit(false);
   try(PreparedStatement ps=c.prepareStatement("SELECT set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true),set_config('medicuria.hr_conf','on',true),set_config('medicuria.actor',?,true)")){
    ps.setString(1,cell.toString());ps.setString(2,facility.toString());ps.setString(3,actor==null?"":actor.toString());ps.execute();
   }
   try(Statement q=c.createStatement()){q.execute(sql);return "OK";}
   catch(SQLException e){return String.valueOf(e.getMessage());}
   finally{c.rollback();}
  }catch(SQLException e){return "CONNECT:"+e.getMessage();}
 }
 @Test void payrollRunMakerCheckerIsBoundToTheAuthenticatedActorInTheDatabase(){
  activeStaff("S1","400000");approvedRules();UUID p=openPeriod();
  Map<String,Object> calc=body(ok(payroll.calculate(prep,k(),p)));UUID run=id(calc);
  Map<String,Object> sent=body(ok(payroll.submit(prep,k(),run,new PayrollService.Transition(ver(calc)))));
  UUID stranger=UUID.randomUUID();
  String approveAs="UPDATE medicuria_hr.payroll_runs SET status='APPROVED',approved_by='%s',approved_at=now(),version=version+1 WHERE id='"+run+"'";
  // V1537: the database itself refuses an approval without the accountant's check, a check by the preparer, and a check in another person's name
  assertTrue(asRuntime(approverId,approveAs.formatted(approverId)).contains("the accountant checks this run"),"no approval before the check");
  String checkAs="UPDATE medicuria_hr.payroll_runs SET checked_by='%s',checked_at=now(),version=version+1 WHERE id='"+run+"'";
  assertTrue(asRuntime(prepId,checkAs.formatted(prepId)).contains("m24_maker_checker"),"the preparer cannot check");
  assertTrue(asRuntime(stranger,checkAs.formatted(accountantId)).contains("m24_maker_checker"),"checked_by must be the session actor");
  Map<String,Object> sub=checked(sent);
  assertTrue(asRuntime(stranger,checkAs.formatted(stranger)).contains("m24_maker_checker"),"a recorded check is immutable");
  assertTrue(asRuntime(accountantId,approveAs.formatted(accountantId)).contains("run_approver_not_checker"),"the checker cannot approve");
  // the runtime role cannot name somebody else as approver (a forged checker id would satisfy the V001 CHECKs; V002 refuses it)
  assertTrue(asRuntime(stranger,approveAs.formatted(approverId)).contains("m24_maker_checker"),"approved_by must be the session actor");
  assertTrue(asRuntime(null,approveAs.formatted(approverId)).contains("no authenticated actor"),"no actor in the session => fail closed");
  assertTrue(asRuntime(prepId,approveAs.formatted(prepId)).contains("m24_maker_checker"),"the preparer cannot approve, even as themselves");
  assertEquals("OK",asRuntime(approverId,approveAs.formatted(approverId)),"an independent authenticated approver can");
  assertEquals("SUBMITTED",st("payroll_runs",run),"every attempt above was rolled back");
  // the submitter cannot approve either: prepared by A, submitted by B, approve by B is refused by the service and by the database
  UUID otherPrep=UUID.randomUUID();
  Actor submitterB=a(otherPrep,Perm.PAYROLL_PREPARE,Perm.PAYROLL_APPROVE);
  UUID p2=id(body(ok(payroll.createPeriod(prep,k(),new PeriodRequest(EMP,CTRY,CUR,LocalDate.parse("2026-11-01"),LocalDate.parse("2026-11-30"))))));
  Map<String,Object> r2=body(ok(payroll.calculate(prep,k(),p2)));
  // checked first, so the refusals below come from the submitter rule and not from the missing check
  Map<String,Object> s2=checked(body(ok(payroll.submit(submitterB,k(),id(r2),new PayrollService.Transition(ver(r2))))));
  assertEquals(otherPrep.toString(),String.valueOf(s2.get("submittedBy")));
  assertEquals("approver_must_be_independent",code(()->payroll.decide(submitterB,k(),id(s2),new PayrollService.Decision(ver(s2),true,null,true))),"service refuses submitter-approver");
  assertTrue(asRuntime(otherPrep,"UPDATE medicuria_hr.payroll_runs SET status='APPROVED',approved_by='"+otherPrep+"',approved_at=now(),version=version+1 WHERE id='"+id(s2)+"'").contains("m24_maker_checker"),"database refuses submitter-approver");
  // a run cannot be inserted in another person's name
  assertTrue(asRuntime(stranger,"INSERT INTO medicuria_hr.payroll_runs(id,cell_id,facility_id,period_id,rule_set_id,run_no,status,currency,staff_count,total_gross,total_net,batch_hash,prepared_by,version) "+
   "SELECT gen_random_uuid(),cell_id,facility_id,period_id,rule_set_id,9,'CALCULATED',currency,staff_count,total_gross,total_net,batch_hash,prepared_by,1 FROM medicuria_hr.payroll_runs WHERE id='"+run+"'").contains("m24_maker_checker"),"maker must be the session actor");
  // approve for real, then the decision identity is frozen and reversal is bound to an independent actor
  Map<String,Object> ap=body(ok(payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),true,null,true))));
  assertEquals(approverId.toString(),String.valueOf(ap.get("approvedBy")));
  assertTrue(asRuntime(approverId,"UPDATE medicuria_hr.payroll_runs SET approved_by='"+stranger+"' WHERE id='"+run+"'").contains("m24_maker_checker"),"recorded decider is immutable");
  String reverseAs="UPDATE medicuria_hr.payroll_runs SET status='REVERSED',reversed_by='%s',reversed_at=now(),decision_note='x',version=version+1 WHERE id='"+run+"'";
  assertTrue(asRuntime(stranger,reverseAs.formatted(approverId)).contains("m24_maker_checker"),"reversed_by must be the session actor");
  assertTrue(asRuntime(prepId,reverseAs.formatted(prepId)).contains("m24_maker_checker"),"the preparer cannot reverse their own run");
  assertTrue(asRuntime(approverId,"UPDATE medicuria_hr.payroll_runs SET status='REVERSED',decision_note='x',version=version+1 WHERE id='"+run+"'").contains("m24_maker_checker"),"reversal without an actor record is refused");
  Map<String,Object> rev=body(ok(payroll.reverse(approver,k(),id(ap),new ReverseRequest(ver(ap),"input error"))));
  assertEquals(approverId.toString(),String.valueOf(rev.get("reversedBy")));assertNotNull(rev.get("reversedAt"));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_hr.payroll_runs WHERE approved_by=prepared_by OR approved_by=submitted_by OR reversed_by=prepared_by"));
 }
 @Test void everyOtherDecisionRecordAndOvertimeAuthorityIsBoundToTheAuthenticatedActor(){
  UUID stranger=UUID.randomUUID();
  // payment confirmation: the evidence recorder is the session actor, never the instructor
  Map<String,Object> run=approvedRun("400000");
  UUID s1=admin.queryForObject("SELECT id FROM medicuria_hr.staff WHERE staff_number='S1'",UUID.class),s2=activeStaff("S2","400000");
  ok(payroll.instruct(instructor,k(),id(run),new PayrollService.Transition(ver(run))));
  UUID ins=admin.queryForObject("SELECT id FROM medicuria_hr.payment_instructions WHERE status='INSTRUCTED' LIMIT 1",UUID.class);
  String conf="UPDATE medicuria_hr.payment_instructions SET status='CONFIRMED',provider_ref='PROV-DB-0001',confirmed_amount=amount,confirmed_by='%s',confirmed_at=now(),version=version+1 WHERE id='"+ins+"'";
  assertTrue(asRuntime(stranger,conf.formatted(confirmerId)).contains("m24_maker_checker"));
  assertTrue(asRuntime(instructorId,conf.formatted(instructorId)).contains("m24_maker_checker"),"the instructor cannot confirm");
  assertEquals("OK",asRuntime(confirmerId,conf.formatted(confirmerId)));
  // rosters: the independent reviewer recorded in reviewed_by is what the shift-authority feed publishes as approved_by
  UUID day=UUID.fromString((String)body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("DAY","07:00",480)))).get("id"));
  LocalDate mon=LocalDate.parse("2026-11-09");
  Map<String,Object> ro=body(ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,mon,mon))));
  Map<String,Object> shift=body(ok(time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(day,s1,mon,true))));
  String publish="UPDATE medicuria_hr.rosters SET status='PUBLISHED',reviewed_by='%s',reviewed_at=now(),version=version+1 WHERE id='"+id(ro)+"'";
  assertTrue(asRuntime(stranger,publish.formatted(rosterRevId)).contains("m24_maker_checker"),"reviewed_by must be the session actor");
  assertTrue(asRuntime(rosterMgrId,publish.formatted(rosterMgrId)).contains("m24_maker_checker"),"the roster author cannot publish");
  // overtime authorisation: session actor, not the roster author, and not at insert
  String authorise="UPDATE medicuria_hr.roster_shifts SET overtime_authorized_by='%s',overtime_authorized_at=now() WHERE id='"+id(shift)+"'";
  assertTrue(asRuntime(stranger,authorise.formatted(rosterRevId)).contains("m24_maker_checker"));
  assertTrue(asRuntime(rosterMgrId,authorise.formatted(rosterMgrId)).contains("m24_maker_checker"),"the roster author cannot authorise overtime");
  assertEquals("OK",asRuntime(rosterRevId,authorise.formatted(rosterRevId)));
  assertTrue(asRuntime(rosterMgrId,"INSERT INTO medicuria_hr.roster_shifts(id,cell_id,facility_id,roster_id,template_id,staff_id,starts_at,ends_at,overtime,overtime_authorized_by,overtime_authorized_at) "+
   "SELECT gen_random_uuid(),cell_id,facility_id,roster_id,template_id,NULL,starts_at,ends_at,true,'"+rosterRevId+"',now() FROM medicuria_hr.roster_shifts WHERE id='"+id(shift)+"'").contains("m24_maker_checker"),"a shift cannot be created pre-authorised");
  // the V001 CHECK ended in OR true; the replacement is a real constraint (admin session: triggers do not apply, the CHECK does)
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.roster_shifts SET overtime_authorized_by=? WHERE id=?",rosterRevId,id(shift)),"authoriser without timestamp");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.roster_shifts SET overtime=false,overtime_authorized_by=?,overtime_authorized_at=now() WHERE id=?",rosterRevId,id(shift)),"authorisation on a non-overtime shift");
  // leave, rules, contracts, attendance: forged checker ids are refused
  Map<String,Object> lt=body(ok(time.createLeaveType(manager,k(),new LeaveTypeRequest("UNPAID",false,"0","0"))));
  Map<String,Object> lr=body(ok(time.requestLeave(rosterMgr,k(),new LeaveRequestIn(s2,id(lt),LocalDate.parse("2026-12-14"),LocalDate.parse("2026-12-14")))));
  assertTrue(asRuntime(stranger,"UPDATE medicuria_hr.leave_requests SET status='APPROVED',decided_by='"+managerId+"',decided_at=now(),version=version+1 WHERE id='"+id(lr)+"'").contains("m24_maker_checker"));
  assertTrue(asRuntime(rosterMgrId,"UPDATE medicuria_hr.leave_requests SET status='APPROVED',decided_by='"+rosterMgrId+"',decided_at=now(),version=version+1 WHERE id='"+id(lr)+"'").contains("m24_maker_checker"),"requester cannot decide");
  Map<String,Object> rs=body(ok(payroll.createRuleSet(rulesMaker,k(),new RuleSetRequest(CTRY,EMP,CUR,LocalDate.parse("2027-01-01"),synthRules(),"synthetic"))));
  assertTrue(asRuntime(stranger,"UPDATE medicuria_hr.rule_sets SET status='APPROVED',approved_by='"+rulesCheckerId+"',approved_at=now(),version=version+1 WHERE id='"+id(rs)+"'").contains("m24_maker_checker"));
  assertEquals("OK",asRuntime(rulesCheckerId,"UPDATE medicuria_hr.rule_sets SET status='APPROVED',approved_by='"+rulesCheckerId+"',approved_at=now(),version=version+1 WHERE id='"+id(rs)+"'"));
  Map<String,Object> c2=body(ok(staff.draftContract(officer,k(),s1,new ContractRequest(EMP,CTRY,CUR,"MONTHLY","450000",pos,LocalDate.parse("2026-07-01"),null))));
  assertTrue(asRuntime(stranger,"UPDATE medicuria_hr.contracts SET status='ACTIVE',approved_by='"+managerId+"',approved_at=now(),version=version+1 WHERE id='"+id(c2)+"'").contains("m24_maker_checker"));
  UUID a1=id(body(ok(time.capture(attendance,k(),new AttendanceRequest(s1,LocalDate.parse("2026-10-05"),Instant.parse("2026-10-05T07:00:00Z"),Instant.parse("2026-10-05T15:00:00Z"),"MANUAL",null)))));
  assertTrue(asRuntime(stranger,"UPDATE medicuria_hr.attendance_records SET status='APPROVED',decided_by='"+attRevId+"',decided_at=now(),version=version+1 WHERE id='"+a1+"'").contains("m24_maker_checker"));
  assertTrue(asRuntime(attId,"UPDATE medicuria_hr.attendance_records SET status='APPROVED',decided_by='"+attId+"',decided_at=now(),version=version+1 WHERE id='"+a1+"'").contains("m24_maker_checker"));
  // no actor at all => every maker-checker table refuses the runtime role
  assertTrue(asRuntime(null,"UPDATE medicuria_hr.attendance_records SET note='x' WHERE id='"+a1+"'").contains("no authenticated actor"));
  assertTrue(asRuntime(null,"UPDATE medicuria_hr.rosters SET review_note='x' WHERE id='"+id(ro)+"'").contains("no authenticated actor"));
 }

 // ---------------------------------------------------------------- M24-S06 variance
 @SuppressWarnings("unchecked")
 @Test void runVarianceIsFactualDeltasAgainstTheEarlierApprovedRunWithNoInventedThreshold(){
  UUID s1=activeStaff("S1","400000");activeStaff("S2","300000");approvedRules();
  UUID sept=id(body(ok(payroll.createPeriod(prep,k(),new PeriodRequest(EMP,CTRY,CUR,LocalDate.parse("2026-09-01"),LocalDate.parse("2026-09-30"))))));
  UUID oct=openPeriod();
  Map<String,Object> r1=body(ok(payroll.calculate(prep,k(),sept)));
  assertEquals("NO_EARLIER_APPROVED_RUN",((Map<String,Object>)payroll.getRun(prep,id(r1)).get("variance")).get("basis"),"nothing to compare with yet");
  Map<String,Object> s1r=checked(body(ok(payroll.submit(prep,k(),id(r1),new PayrollService.Transition(ver(r1))))));
  ok(payroll.decide(approver,k(),id(s1r),new PayrollService.Decision(ver(s1r),true,null,true)));
  // October: a new employee, an approved arrears adjustment for S1, and S2 unchanged
  activeStaff("S3","500000");
  Map<String,Object> adj=body(ok(payroll.requestAdjustment(prep,k(),new AdjustmentRequest(oct,s1,"ARREARS","20000","Q3 correction",null))));
  ok(payroll.decideAdjustment(approver,k(),id(adj),new PayrollService.Decision(ver(adj),true,null)));
  Map<String,Object> r2=body(ok(payroll.calculate(prep,k(),oct)));
  Map<String,Object> v=(Map<String,Object>)payroll.getRun(prep,id(r2)).get("variance");
  assertEquals("EARLIER_APPROVED_RUN",v.get("basis"));assertEquals(id(r1).toString(),v.get("previousRunId"));assertEquals(false,v.get("currencyChanged"));
  assertEquals(1,((Number)v.get("staffCountDelta")).intValue());
  List<Map<String,Object>> lines=(List<Map<String,Object>>)v.get("lines");
  assertEquals(List.of("S1","S3"),lines.stream().map(l->(String)l.get("staffNumber")).toList(),"S2 is unchanged and absent");
  Map<String,Object> l1=lines.get(0),l3=lines.get(1);
  assertEquals("CHANGED",l1.get("kind"));
  // arrears 20000 raises gross; the synthetic 10% of gross takes 2000 back => net +18000 (exact decimals)
  assertEquals(0,new BigDecimal("18000").compareTo((BigDecimal)l1.get("netDelta")));
  assertEquals("NEW",l3.get("kind"));assertNull(l3.get("previousNet"));
  assertEquals(0,((BigDecimal)v.get("totalNetDelta")).compareTo(((BigDecimal)l1.get("netDelta")).add((BigDecimal)l3.get("net"))),"total delta = changed + new employees");
  // no tolerance, threshold or flag is encoded: the approver judges
  String text=v.toString().toLowerCase();
  assertFalse(text.contains("threshold")||text.contains("percent")||text.contains("flag"));
  // another facility sees nothing of it
  Actor other=new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Set.of(Perm.PAYROLL_READ,Perm.RECONCILE));
  assertEquals("not_found",code(()->payroll.getRun(other,id(r2))));
 }

 // ---------------------------------------------------------------- V003: payment-account change is maker-checker, append-only, DB-bound
 @Test void paymentAccountChangeNeedsAnIndependentApprovalKeepsHistoryAndNeverRedirectsARunMidChange(){
  Map<String,Object> run=approvedRun("400000");
  UUID s=admin.queryForObject("SELECT id FROM medicuria_hr.staff WHERE staff_number='S1'",UUID.class);
  assertEquals("****S1",admin.queryForObject("SELECT account_mask FROM medicuria_hr.payment_accounts WHERE staff_id=?",String.class,s));
  // request a different account: nothing changes until approved
  Map<String,Object> req=body(ok(staff.setPaymentAccount(officer,k(),s,new AccountRequest("vault:tok:NEWACCT0001","****9999"))));
  assertEquals("REQUESTED",req.get("status"));assertFalse(req.containsKey("accountToken"),"the vault token is never returned");
  assertEquals("duplicate_record",code(()->staff.setPaymentAccount(officer,k(),s,new AccountRequest("vault:tok:OTHER000002","****8888"))),"one open change per employee");
  assertEquals("****S1",admin.queryForObject("SELECT account_mask FROM medicuria_hr.payment_accounts WHERE staff_id=?",String.class,s));
  // a payroll run instructed mid-change pays the CURRENT approved account
  ok(payroll.instruct(instructor,k(),id(run),new PayrollService.Transition(ver(run))));
  assertEquals("****S1",admin.queryForObject("SELECT account_mask FROM medicuria_hr.payment_instructions WHERE staff_id=?",String.class,s));
  // maker-checker: requester cannot approve; wrong role cannot; the service enforces and PostgreSQL repeats it
  assertEquals("approver_must_be_independent",code(()->staff.decideAccountChange(a(officerId,Perm.CONTRACT_APPROVE),k(),id(req),new StaffService.Decision(ver(req),true,null))));
  assertEquals("permission_denied",code(()->staff.decideAccountChange(officer,k(),id(req),new StaffService.Decision(ver(req),true,null))));
  assertEquals("reason_required",code(()->staff.decideAccountChange(manager,k(),id(req),new StaffService.Decision(ver(req),false,""))));
  // direct SQL attempts to bypass, as the restricted runtime role
  UUID stranger=UUID.randomUUID();
  String set="INSERT INTO medicuria_hr.payment_accounts(cell_id,facility_id,staff_id,account_token,account_mask,set_by) VALUES ('"+cell+"','"+facility+"','"+s+"','vault:tok:NEWACCT0001','****9999','"+officerId+"') ON CONFLICT (cell_id,facility_id,staff_id) DO UPDATE SET account_token=EXCLUDED.account_token,account_mask=EXCLUDED.account_mask,set_by=EXCLUDED.set_by";
  assertTrue(asRuntime(officerId,set).contains("m24_maker_checker"),"no approved change => the current account cannot be overwritten");
  assertTrue(asRuntime(null,set).contains("no authenticated actor"));
  assertTrue(asRuntime(officerId,"UPDATE medicuria_hr.payment_accounts SET account_token='vault:tok:EVIL0000001',account_mask='****6666' WHERE staff_id='"+s+"'").contains("m24_maker_checker"));
  assertTrue(asRuntime(officerId,"UPDATE medicuria_hr.payment_account_changes SET status='APPROVED',decided_by='"+officerId+"',decided_at=now(),version=version+1 WHERE id='"+id(req)+"'").contains("m24_maker_checker"),"self-approval");
  assertTrue(asRuntime(stranger,"UPDATE medicuria_hr.payment_account_changes SET status='APPROVED',decided_by='"+managerId+"',decided_at=now(),version=version+1 WHERE id='"+id(req)+"'").contains("m24_maker_checker"),"forged approver id");
  // approved by the manager, but a DIFFERENT token/mask than requested cannot be applied
  assertTrue(asRuntime(managerId,"UPDATE medicuria_hr.payment_account_changes SET status='APPROVED',decided_by='"+managerId+"',decided_at=now(),version=version+1 WHERE id='"+id(req)+"';"+
   "INSERT INTO medicuria_hr.payment_accounts(cell_id,facility_id,staff_id,account_token,account_mask,set_by) VALUES ('"+cell+"','"+facility+"','"+s+"','vault:tok:DIFFERENT01','****0000','"+officerId+"') ON CONFLICT (cell_id,facility_id,staff_id) DO UPDATE SET account_token=EXCLUDED.account_token,account_mask=EXCLUDED.account_mask,set_by=EXCLUDED.set_by").contains("m24_maker_checker"),"applied content must equal the approved request");
  assertEquals("****S1",admin.queryForObject("SELECT account_mask FROM medicuria_hr.payment_accounts WHERE staff_id=?",String.class,s));
  // legitimate approval applies the account and marks the change applied
  Map<String,Object> ap=body(ok(staff.decideAccountChange(manager,k(),id(req),new StaffService.Decision(ver(req),true,null))));
  assertEquals("APPROVED",ap.get("status"));assertNotNull(ap.get("appliedAt"));
  assertEquals("****9999",admin.queryForObject("SELECT account_mask FROM medicuria_hr.payment_accounts WHERE staff_id=?",String.class,s));
  // an approved change cannot be re-applied (replaying it later would revert a newer account)
  assertTrue(asRuntime(managerId,set.replace("****9999","****9999")).contains("m24_maker_checker"),"already applied");
  // append-only history: the first (fixture) request and this one are both kept; nothing deletable or editable
  assertEquals(2L,count("SELECT count(*) FROM medicuria_hr.payment_account_changes WHERE staff_id=?",s));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.payment_account_changes"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.payment_account_changes SET account_mask='****0' WHERE id=?",id(req)));
  assertTrue(asRuntime(managerId,"DELETE FROM medicuria_hr.payment_account_changes").contains("permission denied"));
  // audit + outbox exist, without the token
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.audit_events e JOIN medicuria_hr.outbox o USING(event_id) WHERE e.aggregate_type='ACCOUNTCHANGE' AND e.action='APPROVE' AND e.aggregate_id=?",id(req)));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_hr.audit_events WHERE details::text LIKE '%NEWACCT%'"));
  // the list returns masks, never tokens; a payroll reader without comp_read cannot list; another facility sees nothing
  var page=staff.listAccountChanges(officer,s,null,0,10);
  assertFalse(page.toString().contains("NEWACCT"));assertEquals(2L,((Number)page.get("total")).longValue());
  assertEquals("permission_denied",code(()->staff.listAccountChanges(approver,s,null,0,10)));
  Actor other=new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Set.of(Perm.COMP_READ,Perm.CONTRACT_APPROVE));
  assertEquals(0L,((Number)staff.listAccountChanges(other,null,null,0,10).get("total")).longValue());
  assertEquals("not_found",code(()->staff.decideAccountChange(other,k(),id(req),new StaffService.Decision(1,true,null))));
  // after approval the NEXT run's instructions use the new account
  Map<String,Object> cur=payroll.getRun(prep,id(run));
  ok(payroll.reverse(approver,k(),id(run),new ReverseRequest(ver(cur),"redo")));
  UUID period=(UUID)cur.get("periodId");
  Map<String,Object> r2=body(ok(payroll.calculate(prep,k(),period)));
  Map<String,Object> s2=checked(body(ok(payroll.submit(prep,k(),id(r2),new PayrollService.Transition(ver(r2))))));
  Map<String,Object> a2=body(ok(payroll.decide(approver,k(),id(s2),new PayrollService.Decision(ver(s2),true,null,true))));
  ok(payroll.instruct(instructor,k(),id(a2),new PayrollService.Transition(ver(a2))));
  assertEquals("****9999",admin.queryForObject("SELECT account_mask FROM medicuria_hr.payment_instructions WHERE staff_id=? AND status='INSTRUCTED'",String.class,s));
 }

 // ---------------------------------------------------------------- tenancy, privileges, idempotency
 @Test void crossHospitalAndCrossFacilityAccessIsImpossible()throws Exception{
  Map<String,Object> run=approvedRun("400000");
  UUID s=admin.queryForObject("SELECT id FROM medicuria_hr.staff",UUID.class);
  Actor otherCell=new Actor(UUID.randomUUID(),UUID.randomUUID(),facility,Set.copyOf(Perm.ALL));
  Actor otherFac=new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Set.copyOf(Perm.ALL));
  for(Actor f:List.of(otherCell,otherFac)){
   assertEquals("not_found",code(()->staff.get(f,s)));
   assertEquals("not_found",code(()->payroll.getRun(f,id(run))));
   assertEquals("not_found",code(()->payroll.getReconciliation(f,id(run))));
   assertEquals("not_found",code(()->time.getRoster(f,UUID.randomUUID())));
   assertEquals(0L,((Number)staff.list(f,null,null,null,0,10).get("total")).longValue());
   assertEquals(0L,((Number)payroll.listRuns(f,null,0,10).get("total")).longValue());
   assertEquals("not_found",code(()->payroll.reverse(f,k(),id(run),new ReverseRequest(3,"x"))));
   assertEquals("not_found",code(()->payroll.confirm(f,k(),UUID.randomUUID(),new Confirmation(false,null,null,null,null,"x"))));
  }
  try(Connection c=runtimeDs.getConnection()){
   c.setAutoCommit(false);
   try(Statement q=c.createStatement();ResultSet rs=q.executeQuery("SELECT count(*) FROM medicuria_hr.payroll_runs")){rs.next();assertEquals(0,rs.getInt(1),"no scope => no rows");}
   try(PreparedStatement ps=c.prepareStatement("SELECT set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true)")){ps.setString(1,UUID.randomUUID().toString());ps.setString(2,facility.toString());ps.execute();}
   try(Statement q=c.createStatement();ResultSet rs=q.executeQuery("SELECT count(*) FROM medicuria_hr.payroll_lines")){rs.next();assertEquals(0,rs.getInt(1));}
   assertThrows(SQLException.class,()->{try(Statement q=c.createStatement()){q.execute("INSERT INTO medicuria_hr.departments(id,cell_id,facility_id,code,name) VALUES (gen_random_uuid(),'"+cell+"','"+facility+"','FORGED','x')");}});
   c.rollback();
  }
 }
 @Test void shiftAuthorityFeedIsPublishedOnlyActiveOnlyLeaveAwareScopedAndCarriesNoPermissions(){
  UUID s1=activeStaff("S1","400000"),s2=activeStaff("S2","400000"),s3=activeStaff("S3","400000");
  UUID u1=UUID.randomUUID(),u2=UUID.randomUUID();
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",u1,s1);admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",u2,s2);   // s3 has no P03 identity reference
  UUID day=UUID.fromString((String)body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("DAY","07:00",480)))).get("id"));
  LocalDate mon=LocalDate.parse("2026-11-09");
  Map<String,Object> ro=body(ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,mon,mon))));
  for(UUID s:List.of(s1,s2,s3))ok(time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(day,s,mon,false)));
  Actor feed=a(UUID.randomUUID(),Perm.SHIFT_AUTHORITY_READ);
  clock.now=Instant.parse("2026-11-09T07:30:00Z");
  assertEquals(0,((List<?>)time.shiftAuthority(feed,60).get("shifts")).size(),"a DRAFT roster grants nothing");
  Map<String,Object> sub=body(ok(time.submit(rosterMgr,k(),id(ro),new TimeService.Transition(1))));
  assertEquals(0,((List<?>)time.shiftAuthority(feed,60).get("shifts")).size(),"a SUBMITTED roster grants nothing");
  ok(time.review(rosterRev,k(),id(sub),new TimeService.Decision(ver(sub),true,null)));
  Map<String,Object> f=time.shiftAuthority(feed,60);
  assertEquals(false,f.get("carriesPermissions"));
  assertEquals(300,((Number)f.get("validForSeconds")).intValue());
  Map<?,?> first=(Map<?,?>)((List<?>)f.get("shifts")).getFirst();
  assertEquals(rosterRevId.toString(),String.valueOf(first.get("approved_by")),"approver is the independent roster reviewer");
  assertTrue(!String.valueOf(first.get("approved_by")).equals(String.valueOf(first.get("actor_id"))));
  assertEquals(64,String.valueOf(f.get("snapshotDigest")).length());assertTrue(first.containsKey("shift_id")&&first.containsKey("starts_at")&&first.containsKey("ends_at")&&!first.containsKey("startsAt"),"snake_case keys as the M25 parser requires");
  assertEquals(f.get("snapshotDigest"),time.shiftAuthority(feed,60).get("snapshotDigest"),"unchanged snapshot, same digest");
  assertEquals(0,((List<?>)f.get("withheld")).size());
  assertEquals(2,((List<?>)f.get("shifts")).size(),"only staff with a P03 user_ref appear");
  assertTrue(f.toString().contains(u1.toString())&&f.toString().contains(u2.toString()));
  clock.now=Instant.parse("2026-11-09T05:00:00Z");
  assertEquals(0,((List<?>)time.shiftAuthority(feed,60).get("shifts")).size(),"outside the horizon");
  assertEquals(2,((List<?>)time.shiftAuthority(feed,180).get("shifts")).size());
  clock.now=Instant.parse("2026-11-09T15:00:00Z");
  assertEquals(0,((List<?>)time.shiftAuthority(feed,60).get("shifts")).size(),"a finished shift grants nothing");
  clock.now=Instant.parse("2026-11-09T07:30:00Z");
  // approved leave on the shift day removes authority
  UUID lt=UUID.randomUUID();
  admin.update("INSERT INTO medicuria_hr.leave_types(id,cell_id,facility_id,code,paid,accrual_per_month,max_balance) VALUES (?,?,?,'ANNUAL',true,2,30)",lt,cell,facility);
  admin.update("INSERT INTO medicuria_hr.leave_requests(id,cell_id,facility_id,staff_id,leave_type_id,from_date,to_date,days,status,requested_by,decided_by,decided_at,version) VALUES (?,?,?,?,?,?,?,1,'APPROVED',?,?,now(),2)",
   UUID.randomUUID(),cell,facility,s1,lt,java.sql.Date.valueOf(mon),java.sql.Date.valueOf(mon),UUID.randomUUID(),UUID.randomUUID());
  assertEquals(1,((List<?>)time.shiftAuthority(feed,60).get("shifts")).size());
  Map<String,Object> lv=time.shiftAuthority(feed,60);
  assertEquals("ON_APPROVED_LEAVE",((Map<?,?>)((List<?>)lv.get("withheld")).getFirst()).get("reason"));
  assertEquals(u1.toString(),String.valueOf(((Map<?,?>)((List<?>)lv.get("withheld")).getFirst()).get("actor_id")));
  assertTrue(!lv.get("snapshotDigest").equals(f.get("snapshotDigest")),"digest changes when authority changes");
  // 33-2: approved leave is listed however far away it is, with the dates and the account only
  assertEquals(List.of(),f.get("absences"));
  Map<?,?> gone=(Map<?,?>)((List<?>)time.shiftAuthority(feed,44640).get("absences")).getFirst();
  assertEquals(Set.of("leave_id","actor_id","from_date","to_date"),gone.keySet());assertEquals(u1.toString(),String.valueOf(gone.get("actor_id")));assertEquals("2026-11-09",gone.get("to_date"));
  assertEquals("invalid_pagination",code(()->time.shiftAuthority(feed,44641)));
  // suspension revokes authority immediately
  Map<String,Object> cur=staff.get(manager,s2);
  Map<String,Object> sus=body(ok(staff.requestChange(officer,k(),s2,new ChangeRequest(ver(cur),"SUSPEND",LocalDate.parse("2026-11-09"),"investigation",null,null))));
  ok(staff.decideChange(manager,k(),id(sus),new StaffService.Decision(ver(sus),true,null)));
  assertEquals(0,((List<?>)time.shiftAuthority(feed,60).get("shifts")).size());
  assertEquals(List.of("ON_APPROVED_LEAVE","STAFF_NOT_ACTIVE"),((List<?>)time.shiftAuthority(feed,60).get("withheld")).stream().map(x->String.valueOf(((Map<?,?>)x).get("reason"))).sorted().toList());
  // the people HR has stopped are named whether or not a shift falls in the asked time
  java.util.function.Supplier<Map<String,String>> stopped=()->{var m=new TreeMap<String,String>();for(Object o:(List<?>)time.shiftAuthority(feed,1).get("notAllowedToWork")){Map<?,?> r=(Map<?,?>)o;m.put(String.valueOf(r.get("actor_id")),String.valueOf(r.get("reason")));}return m;};
  assertEquals(Map.of(u2.toString(),"SUSPENDED"),stopped.get(),"leave is not a stop");
  UUID lic=k();
  admin.update("INSERT INTO medicuria_hr.staff_credentials(id,cell_id,facility_id,staff_id,kind,title,number,issuer,expires_on,status,entered_by,version) VALUES (?,?,?,?,'LICENCE','Nursing licence','N-1','Council','2026-11-08','PENDING',?,1)",lic,cell,facility,s1,k());
  assertEquals(1,stopped.get().size(),"a licence nobody has checked stops nobody");
  admin.update("UPDATE medicuria_hr.staff_credentials SET status='VERIFIED',decided_by=?,decided_at=clock_timestamp(),version=2 WHERE id=?",k(),lic);
  assertEquals("LICENCE_EXPIRED",stopped.get().get(u1.toString()));
  admin.update("INSERT INTO medicuria_hr.staff_credentials(id,cell_id,facility_id,staff_id,kind,title,number,issuer,expires_on,status,entered_by,version) VALUES (?,?,?,?,'LICENCE','Nursing licence','N-2','Council','2029-12-31','PENDING',?,1)",k(),cell,facility,s1,k());
  assertEquals(1,stopped.get().size(),"a renewal waiting for its check does not stop the person");
  // gates: permission, horizon bounds, tenant isolation
  assertEquals("permission_denied",code(()->time.shiftAuthority(reader,60)));
  assertEquals("invalid_pagination",code(()->time.shiftAuthority(feed,0)));
  assertEquals("invalid_pagination",code(()->time.shiftAuthority(feed,44641)));
  Actor otherCell=new Actor(UUID.randomUUID(),UUID.randomUUID(),facility,Set.of(Perm.SHIFT_AUTHORITY_READ));
  assertEquals(0,((List<?>)time.shiftAuthority(otherCell,1440).get("shifts")).size());
 }
 @Test void shiftAuthorityWithholdsAShiftWhoseRosterWasReviewedByTheStaffMemberThemself(){
  UUID s1=activeStaff("S1","400000"),s2=activeStaff("S2","400000");
  UUID u2=UUID.randomUUID();
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",rosterRevId,s1);admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",u2,s2);
  UUID day=UUID.fromString((String)body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("DAY","07:00",480)))).get("id"));
  LocalDate mon=LocalDate.parse("2026-11-09");
  Map<String,Object> ro=body(ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,mon,mon))));
  for(UUID s:List.of(s1,s2))ok(time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(day,s,mon,false)));
  Map<String,Object> sub=body(ok(time.submit(rosterMgr,k(),id(ro),new TimeService.Transition(1))));
  ok(time.review(rosterRev,k(),id(sub),new TimeService.Decision(ver(sub),true,null)));       // the reviewer is also the person on shift S1
  clock.now=Instant.parse("2026-11-09T07:30:00Z");
  Actor feed=a(UUID.randomUUID(),Perm.SHIFT_AUTHORITY_READ);
  Map<String,Object> f=time.shiftAuthority(feed,60);
  List<?> shifts=(List<?>)f.get("shifts"),withheld=(List<?>)f.get("withheld");
  assertEquals(1,shifts.size(),"only the shift reviewed by somebody else is offered");
  assertEquals(u2.toString(),String.valueOf(((Map<?,?>)shifts.getFirst()).get("actor_id")));
  assertEquals(1,withheld.size());
  assertEquals("SELF_REVIEWED",((Map<?,?>)withheld.getFirst()).get("reason"));
  assertEquals(rosterRevId.toString(),String.valueOf(((Map<?,?>)withheld.getFirst()).get("actor_id")));
 }
 @Test void runtimeRoleIsLeastPrivilegedRlsForcedAndOwnerLoginIsRefused(){
  assertEquals(List.of(),admin.queryForList("SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_hr' AND c.relkind='r' AND NOT (c.relrowsecurity AND c.relforcerowsecurity)",String.class));
  assertEquals(List.of("roster_shifts"),admin.queryForList("SELECT DISTINCT table_name FROM information_schema.role_table_grants WHERE grantee='medicuria_hr_runtime' AND table_schema='medicuria_hr' AND privilege_type='DELETE'",String.class),"only draft roster edits may delete");
  assertEquals(0L,count("SELECT count(*) FROM information_schema.role_table_grants WHERE grantee='medicuria_hr_runtime' AND table_schema='medicuria_hr' AND privilege_type='TRUNCATE'"));
  assertEquals(0L,count("SELECT count(*) FROM information_schema.role_table_grants WHERE grantee='medicuria_hr_runtime' AND table_name IN ('audit_events','outbox','payroll_lines') AND privilege_type='UPDATE'"));
  assertEquals(0L,count("SELECT count(*) FROM information_schema.role_table_grants WHERE grantee='PUBLIC' AND table_schema='medicuria_hr'"));
  DriverManagerDataSource ads=new DriverManagerDataSource(adminUrl,adminUser,adminPassword);
  Db bad=new Db(new JdbcTemplate(ads),JsonMapper.builder().build(),new DataSourceTransactionManager(ads),clock,"medicuria_hr_runtime","UTC");
  assertEquals("database_role_denied",code(()->new StaffService(bad).organisation(officer)));
  assertThrows(IllegalStateException.class,()->new Db(admin,JsonMapper.builder().build(),new DataSourceTransactionManager(ads),clock,"postgres","UTC"));
  assertEquals(0L,count("SELECT count(*) FROM information_schema.columns WHERE table_schema='medicuria_hr' AND column_name ~* '(iban|account_number|card_number|^pan$|password)'"),"no raw financial identifiers in the schema"); // identity_card / id_card (V536, V801) are identity papers, not payment cards
 }
 /** V1568: the French name belongs to the department; the name and the code do not change, and a repeat adds nothing. */
 @Test void aDepartmentHasItsOwnFrenchName(){
  UUID d=id(body(ok(staff.createDepartment(officer,k(),new DeptRequest("XRAY","X-ray room")))));
  UUID key=k();var french=new StaffService.FrenchName(" Salle de radio ");
  assertEquals("Salle de radio",body(ok(staff.nameInFrench(officer,key,d,french))).get("nameFr"));
  ok(staff.nameInFrench(officer,key,d,french));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.audit_events WHERE aggregate_id=? AND action='NAME_FR'",d));
  assertTrue(((List<?>)staff.organisation(officer).get("departments")).stream().anyMatch(x->"X-ray room".equals(((Map<?,?>)x).get("name"))&&"Salle de radio".equals(((Map<?,?>)x).get("nameFr"))));
  assertEquals("permission_denied",code(()->staff.nameInFrench(a(k(),Perm.SELF_PROFILE),k(),d,french)));
  assertEquals("not_found",code(()->staff.nameInFrench(officer,k(),k(),french)));
  assertEquals("invalid_department",code(()->staff.nameInFrench(officer,k(),d,new StaffService.FrenchName("x".repeat(121)))));
  assertNull(body(ok(staff.nameInFrench(officer,k(),d,new StaffService.FrenchName("  ")))).get("nameFr"),"blank takes the name away");
 }
 @Test void idempotentReplayAndKeyReuseWithDifferentPayload(){
  UUID key=k();DeptRequest r=new DeptRequest("LAB","Laboratory");
  Reply first=staff.createDepartment(officer,key,r),replay=staff.createDepartment(officer,key,r);
  assertEquals(201,first.status());assertEquals(201,replay.status());assertEquals(id(body(first)).toString(),String.valueOf(body(replay).get("id")));
  assertEquals(2L,count("SELECT count(*) FROM medicuria_hr.departments"));
  assertEquals("idempotency_collision",code(()->staff.createDepartment(officer,key,new DeptRequest("LAB2","Other"))));
  assertEquals("idempotency_key_required",code(()->staff.createDepartment(officer,null,r)));
  assertEquals("permission_denied",code(()->staff.createDepartment(reader,k(),new DeptRequest("X","X"))));
 }

 @SuppressWarnings("unchecked") static Map<String,Object> setting(Map<String,Object> view){return ((List<Map<String,Object>>)view.get("settings")).getFirst();}
 @Test void hospitalSettingIsVersionedPermissionedAndScoped(){
  FacilitySettings fs=new FacilitySettings(db);Actor manager=a(k(),Perm.RULES_MANAGE,Perm.ROSTER_READ),viewer=a(k(),Perm.ROSTER_READ),elsewhere=new Actor(k(),cell,UUID.randomUUID(),Set.of(Perm.ROSTER_READ));
  assertEquals(480L,((Number)setting(fs.view(viewer)).get("value")).longValue());assertEquals(Boolean.FALSE,fs.view(viewer).get("canEdit"));
  var c=new FacilitySettings.Change(720,0L,"Local working rule");
  assertEquals("permission_denied",code(()->fs.change(viewer,k(),"shift_template_minutes",c)));
  assertEquals("permission_denied",code(()->fs.change(rosterMgr,k(),"shift_template_minutes",c)));
  assertEquals(Boolean.FALSE,fs.view(rosterMgr).get("canEdit"));assertEquals(Boolean.TRUE,fs.view(manager).get("canEdit"));
  assertEquals(Boolean.TRUE,fs.view(a(k(),Perm.ROSTER_READ,Perm.DEPARTMENT_HEAD_MANAGE)).get("canEdit"),"the hospital director");
  assertEquals("invalid_setting_value",code(()->fs.change(manager,k(),"shift_template_minutes",new FacilitySettings.Change(961,0L,"Local working rule"))));
  assertEquals("not_found",code(()->fs.change(manager,k(),"nothing",c)));
  UUID cmd=k();ok(fs.change(manager,cmd,"shift_template_minutes",c));ok(fs.change(manager,cmd,"shift_template_minutes",c));
  assertEquals(720L,((Number)setting(fs.view(viewer)).get("value")).longValue());
  assertEquals("stale_version",code(()->fs.change(manager,k(),"shift_template_minutes",c)));
  assertEquals(480L,((Number)setting(fs.view(elsewhere)).get("value")).longValue(),"another hospital keeps its own value");
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.facility_setting_history",Long.class));
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.facility_setting_history"));
 }

 /** Every new person gets a generated staff ID from the hospital's prefix setting; the old staff number stays as it was (spec D2, D8). */
 @Test void onboardingGivesEveryPersonAGeneratedStaffId(){
  FacilitySettings fs=new FacilitySettings(db);Actor manager=a(k(),Perm.RULES_MANAGE,Perm.ROSTER_READ);
  Map<String,Object> first=body(ok(staff.onboard(officer,k(),new OnboardRequest(null,"Ama","Fon",dept,pos,HIRE,"STANDARD",null))));
  String id1=(String)first.get("staffId");
  assertTrue(id1.matches("WAR-001001-\\d"),id1);
  assertEquals(id1,first.get("staffNumber"),"with no old number, the staff number is the staff ID");
  ok(fs.change(manager,k(),"staff_id_department_letters",new FacilitySettings.Change("WARD1=PPH",0L,"Letters of the ward")));
  Map<String,Object> second=body(ok(staff.onboard(officer,k(),new OnboardRequest("OLD-77","Bea","Ndi",dept,pos,HIRE,"STANDARD",null))));
  assertTrue(((String)second.get("staffId")).matches("PPH-001002-\\d"),String.valueOf(second.get("staffId")));
  assertEquals("OLD-77",second.get("staffNumber"),"an old number is kept beside the new staff ID");
  // a replayed command returns the same ID instead of using a new number
  UUID cmd=k();var req=new OnboardRequest(null,"Dan","Ewo",dept,pos,HIRE,"STANDARD",null);
  Object replayed=body(ok(staff.onboard(officer,cmd,req))).get("staffId");
  assertTrue(String.valueOf(replayed).matches("PPH-001003-\\d"));
  assertEquals(replayed,body(ok(staff.onboard(officer,cmd,req))).get("staffId"));
  // a typed number may not look like a generated ID
  assertEquals("invalid_staff",code(()->staff.onboard(officer,k(),new OnboardRequest("PPH-000999-1","Eve","Fo",dept,pos,HIRE,"STANDARD",null))));
  // the database refuses a second person with the same staff ID in this hospital
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("UPDATE medicuria_hr.staff SET staff_id=? WHERE staff_id<>?",id1,id1));
  @SuppressWarnings("unchecked") var rows=(List<Map<String,Object>>)staff.list(officer,null,null,null,0,50).get("items");
  assertTrue(rows.stream().anyMatch(r->id1.equals(r.get("staffId"))),"the directory shows the staff ID");
 }

 @SuppressWarnings("unchecked") static Map<String,Object> settingNamed(Map<String,Object> view,String key){
  return ((List<Map<String,Object>>)view.get("settings")).stream().filter(x->key.equals(x.get("key"))).findFirst().orElseThrow();
 }
 /** min_rest_hours: 11 hours as shipped so that a new hospital can plan, a seed stands in, and only a second independent person can put a value in force. */
 @Test void minimumRestStartsAtElevenHoursAndIsChangedByTwoPeople(){
  Db unseeded=new Db(new JdbcTemplate(runtimeDs),JsonMapper.builder().build(),new DataSourceTransactionManager(runtimeDs),clock,"medicuria_hr_runtime","UTC");
  TimeService t=new TimeService(unseeded,(Long)null);
  FacilitySettings fs=new FacilitySettings(unseeded);
  Actor proposer=a(UUID.randomUUID(),Perm.RULES_MANAGE,Perm.ROSTER_READ),second=a(UUID.randomUUID(),Perm.RULES_MANAGE,Perm.ROSTER_READ);
  Map<String,Object> ro=Map.of("departmentId",dept,"periodStart","2026-01-05","periodEnd","2026-01-11");
  assertEquals(List.of(),unseeded.scoped(proposer,()->t.problems(UUID.randomUUID(),ro)),"a new hospital checks a roster without an approval first");
  assertEquals(11L,(long)unseeded.scoped(proposer,()->FacilitySettings.governed(unseeded,"min_rest_hours")));
  var v=settingNamed(fs.view(proposer),"min_rest_hours");
  assertEquals(11L,((Number)v.get("value")).longValue());assertEquals(11L,((Number)v.get("default")).longValue());assertEquals("default",v.get("source"));assertEquals(Boolean.TRUE,v.get("twoPerson"));
  // the seeded service (MEDICURIA_HR_MIN_REST_HOURS=11 in this fixture) keeps working and says where the value comes from
  assertEquals("deployment_seed",settingNamed(new FacilitySettings(db).view(proposer),"min_rest_hours").get("source"));
  assertEquals("invalid_setting_value",code(()->fs.change(proposer,k(),"min_rest_hours",new FacilitySettings.Change(25,0L,"Local labour agreement"))));
  assertEquals(202,fs.change(proposer,k(),"min_rest_hours",new FacilitySettings.Change(12,0L,"Local labour agreement")).status());
  @SuppressWarnings("unchecked") Map<String,Object> proposal=(Map<String,Object>)settingNamed(fs.view(second),"min_rest_hours").get("proposal");
  assertEquals(Boolean.TRUE,proposal.get("canDecide"));
  assertEquals(11L,((Number)settingNamed(fs.view(second),"min_rest_hours").get("value")).longValue(),"a proposal is not in force");
  UUID pid=(UUID)proposal.get("proposalId");
  assertEquals("approver_must_be_independent",code(()->fs.decide(proposer,k(),"min_rest_hours",new FacilitySettings.Decision(pid,"APPROVE",null))));
  assertEquals("permission_denied",code(()->fs.decide(reader,k(),"min_rest_hours",new FacilitySettings.Decision(pid,"APPROVE",null))));
  assertEquals("permission_denied",code(()->fs.decide(rosterMgr,k(),"min_rest_hours",new FacilitySettings.Decision(pid,"APPROVE",null))));
  assertEquals("invalid_setting_value",code(()->fs.decide(second,k(),"shift_template_minutes",new FacilitySettings.Decision(pid,"APPROVE",null))),"ordinary settings have no proposals");
  ok(fs.decide(second,k(),"min_rest_hours",new FacilitySettings.Decision(pid,"APPROVE",null)));
  var after=settingNamed(fs.view(proposer),"min_rest_hours");
  assertEquals(12L,((Number)after.get("value")).longValue());assertEquals("approved",after.get("source"));assertNull(after.get("proposal"));
  assertEquals(List.of(),unseeded.scoped(proposer,()->t.problems(UUID.randomUUID(),ro)));
  assertEquals(12L,(long)db.scoped(proposer,()->FacilitySettings.governed(db,"min_rest_hours")),"the approved value outranks the deployment seed");
  assertEquals("not_found",code(()->fs.decide(second,k(),"min_rest_hours",new FacilitySettings.Decision(pid,"APPROVE",null))),"decided once");
  // a rejection needs a reason and leaves the value in force
  ok(fs.change(proposer,k(),"min_rest_hours",new FacilitySettings.Change(8,1L,"Shorter rest proposal")));
  @SuppressWarnings("unchecked") UUID p2=(UUID)((Map<String,Object>)settingNamed(fs.view(second),"min_rest_hours").get("proposal")).get("proposalId");
  assertEquals("invalid_setting_value",code(()->fs.decide(second,k(),"min_rest_hours",new FacilitySettings.Decision(p2,"REJECT",null))));
  ok(fs.decide(second,k(),"min_rest_hours",new FacilitySettings.Decision(p2,"REJECT","Below the labour agreement")));
  assertEquals(12L,((Number)settingNamed(fs.view(proposer),"min_rest_hours").get("value")).longValue());
  // the database refuses a self-approval and any rewrite of a decided proposal, even for the owner role
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("UPDATE medicuria_hr.facility_setting_proposals SET decided_by=proposed_by WHERE proposal_id=?",p2));
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.facility_setting_proposals"));
  assertEquals(2L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE aggregate_type='SETTING' AND action IN('APPROVE','REJECT')",Long.class));
  assertEquals("default",settingNamed(fs.view(new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Set.of(Perm.ROSTER_READ))),"min_rest_hours").get("source"),"another hospital is not affected");
 }
 /** V1540: the administrator who prepared the sign-in account asks for the link; somebody else of HR gives it, and nobody for themselves. */
 @Test void anAdministratorAsksForTheAccountLinkAndHumanResourcesDecideIt()throws Exception{
  ProfileService profile=new ProfileService(db);
  UUID staffId=activeStaff("LNK01","900000"),person=UUID.randomUUID(),command=k();
  Actor administrator=a(k(),Perm.STAFF_READ,Perm.STAFF_MANAGE,Perm.STAFF_APPROVE);
  var wanted=new ProfileService.LinkForRequest(person);
  assertEquals("permission_denied",code(()->profile.requestLinkFor(manager,k(),staffId,wanted)));
  assertEquals("approver_must_be_independent",code(()->profile.requestLinkFor(administrator,k(),staffId,new ProfileService.LinkForRequest(administrator.id()))));
  var asked=body(profile.requestLinkFor(administrator,command,staffId,wanted));
  assertEquals(id(asked),id(body(profile.requestLinkFor(administrator,command,staffId,wanted))),"a retry");
  assertEquals(id(asked),id(body(profile.requestLinkFor(administrator,k(),staffId,wanted))),"asked again");
  // the account was refused and prepared again: the same request now names the new account, and an earlier look at it is out of date
  UUID later=UUID.randomUUID();
  var moved=body(profile.requestLinkFor(administrator,k(),staffId,new ProfileService.LinkForRequest(later)));
  assertEquals(id(asked),id(moved));assertEquals(2L,ver(moved));
  assertEquals("stale_version",code(()->profile.decideLink(manager,k(),id(asked),new ProfileService.LinkDecision(1,true,null))));
  assertEquals(3L,ver(body(profile.requestLinkFor(administrator,k(),staffId,wanted))));
  assertEquals("approver_must_be_independent",code(()->profile.decideLink(administrator,k(),id(asked),new ProfileService.LinkDecision(3,true,null))));
  assertEquals("approver_must_be_independent",code(()->profile.decideLink(a(person,Perm.STAFF_APPROVE),k(),id(asked),new ProfileService.LinkDecision(3,true,null))));
  assertEquals(false,profile.myProfile(a(person,Perm.SELF_PROFILE)).get("linked"),"nothing before the second person");
  ok(profile.decideLink(manager,k(),id(asked),new ProfileService.LinkDecision(3,true,null)));
  assertEquals(true,profile.myProfile(a(person,Perm.SELF_PROFILE)).get("linked"));
  // V1568: the own record names the department in French too, when the hospital gave it a French name
  ok(staff.nameInFrench(officer,k(),admin.queryForObject("SELECT department_id FROM medicuria_hr.staff WHERE id=?",UUID.class,staffId),new StaffService.FrenchName("Service d’essai")));
  assertEquals("Service d’essai",((Map<?,?>)profile.myProfile(a(person,Perm.SELF_PROFILE)).get("employment")).get("departmentNameFr"));
  assertEquals("invalid_transition",code(()->profile.requestLinkFor(administrator,k(),staffId,new ProfileService.LinkForRequest(UUID.randomUUID()))));
 }
 /** The account was approved in Administration: the file with exactly its staff ID is linked by itself, once, with the ordinary audit record. */
 @Test void anApprovedAccountIsLinkedToTheStaffFileWithItsStaffIdAndNothingElseIs()throws Exception{
  ProfileService profile=new ProfileService(db);
  UUID file=activeStaff("APP01","900000"),person=UUID.randomUUID(),approver=UUID.randomUUID();
  String staffId=signInId(file);
  var account=new ProfileService.ApprovedAccount(cell,facility,person,staffId,approver);
  assertEquals(0,profile.linkApproved(List.of()));
  assertEquals(0,profile.linkApproved(List.of(new ProfileService.ApprovedAccount(cell,facility,person,staffId,person))),"nobody approves their own account");
  assertEquals(0,profile.linkApproved(List.of(new ProfileService.ApprovedAccount(cell,facility,person,"ZZZ-000001-3",approver))),"no file carries this ID");
  assertEquals(0,profile.linkApproved(List.of(account,new ProfileService.ApprovedAccount(cell,facility,UUID.randomUUID(),staffId,approver))),"two accounts claim one ID");
  Actor administrator=a(k(),Perm.STAFF_READ,Perm.STAFF_MANAGE);
  UUID asked=id(body(ok(profile.requestLinkFor(administrator,k(),file,new ProfileService.LinkForRequest(person)))));
  long version=admin.queryForObject("SELECT version FROM medicuria_hr.staff WHERE id=?",Long.class,file);
  assertEquals(1,profile.linkApproved(List.of(account)));
  assertEquals(true,profile.myProfile(a(person,Perm.SELF_PROFILE)).get("linked"));
  assertEquals(version+1,(long)admin.queryForObject("SELECT version FROM medicuria_hr.staff WHERE id=?",Long.class,file));
  assertEquals("APPROVED",admin.queryForObject("SELECT status FROM medicuria_hr.account_link_requests WHERE id=?",String.class,asked),"the waiting request is answered with it");
  assertEquals(0,profile.linkApproved(List.of(account)),"a second pass changes nothing");
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE aggregate_type='STAFF' AND action='LINK_ACCOUNT' AND aggregate_id=? AND actor_id=? AND details->>'source'='ACCOUNT_APPROVED'",Long.class,file,approver));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.outbox WHERE event_type='m24.staff.link_account' AND aggregate_id=?",Long.class,file));
  // the account is on a file: it is never put on another one, and a file never changes its account
  UUID second=activeStaff("APP02","900000");
  assertEquals(0,profile.linkApproved(List.of(new ProfileService.ApprovedAccount(cell,facility,person,signInId(second),approver))));
  assertEquals(0,profile.linkApproved(List.of(new ProfileService.ApprovedAccount(cell,facility,UUID.randomUUID(),staffId,approver))));
  // what HR refused stays refused
  UUID other=UUID.randomUUID();
  UUID refused=id(body(ok(profile.requestLinkFor(administrator,k(),second,new ProfileService.LinkForRequest(other)))));
  ok(profile.decideLink(manager,k(),refused,new ProfileService.LinkDecision(1,false,"Not this person")));
  assertEquals(0,profile.linkApproved(List.of(new ProfileService.ApprovedAccount(cell,facility,other,signInId(second),approver))));
  assertEquals(0,profile.linkApproved(List.of(new ProfileService.ApprovedAccount(cell,UUID.randomUUID(),UUID.randomUUID(),signInId(second),approver))),"another hospital's account");
  // somebody who left is not linked
  admin.update("UPDATE medicuria_hr.staff SET status='TERMINATED',termination_date=current_date WHERE id=?",second);
  assertEquals(0,profile.linkApproved(List.of(new ProfileService.ApprovedAccount(cell,facility,UUID.randomUUID(),signInId(second),approver))));
 }
 String signInId(UUID file){return admin.queryForObject("SELECT staff_id FROM medicuria_hr.staff WHERE id=?",String.class,file);}
 @Test void selfProfileReachesOnlyTheSignedInPersonAndCredentialsNeedASecondPerson()throws Exception{
  ProfileService profile=new ProfileService(db);
  Actor doctor=a(k(),Perm.SELF_PROFILE),other=a(k(),Perm.SELF_PROFILE);
  UUID staffId=activeStaff("DOC01","900000");
  assertEquals(false,profile.myProfile(doctor).get("linked"));
  assertEquals("permission_denied",code(()->profile.myProfile(reader)));
  var request=body(ok(profile.requestLink(doctor,k(),new ProfileService.LinkRequest("doc01"))));
  assertEquals("permission_denied",code(()->profile.decideLink(doctor,k(),id(request),new ProfileService.LinkDecision(1,true,null))));
  Actor selfApprover=a(doctor.id(),Perm.STAFF_APPROVE);
  assertEquals("approver_must_be_independent",code(()->profile.decideLink(selfApprover,k(),id(request),new ProfileService.LinkDecision(1,true,null))));
  ok(profile.decideLink(manager,k(),id(request),new ProfileService.LinkDecision(1,true,null)));
  var mine=profile.myProfile(doctor);
  assertEquals("DOC01",((Map<?,?>)mine.get("employment")).get("staffNumber"));
  assertTrue(org.medicuria.hr.domain.StaffIds.GENERATED.matcher((String)((Map<?,?>)mine.get("employment")).get("staffId")).matches(),"the person sees their own sign-in staff ID");
  assertNotNull(((Map<?,?>)mine.get("pay")).get("contract"));
  assertEquals(false,profile.myProfile(other).get("linked"),"nobody else sees the record");

  var save=new ProfileService.ProfileRequest(0,null,"+237 600 000 001",null,"doc@synthetic.test",null,"Street 1","Bamenda",null,"CM","Kin","Sibling","600000002",List.of("English","French"),List.of("Room 4"));
  assertEquals("staff_record_not_linked",code(()->profile.saveMyProfile(other,k(),save)));
  assertEquals(1L,ver(body(ok(profile.saveMyProfile(doctor,k(),save)))));
  assertEquals("stale_version",code(()->profile.saveMyProfile(doctor,k(),save)));
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE details::text LIKE '%600000002%'",Integer.class));

  var licence=body(ok(profile.addMyCredential(doctor,k(),new ProfileService.CredentialRequest("LICENCE","Medical licence","L-1","Council",LocalDate.parse("2025-01-01"),LocalDate.parse("2027-01-01"),"File 12"))));
  assertEquals("PENDING",licence.get("status"));
  assertEquals("invalid_credential",code(()->profile.addMyCredential(doctor,k(),new ProfileService.CredentialRequest("LICENCE","x",null,null,null,null,null))));
  assertEquals("approver_must_be_independent",code(()->profile.decideCredential(selfApprover,k(),id(licence),new ProfileService.CredentialDecision(1,true,null))));
  assertEquals("staff_record_not_linked",code(()->profile.withdrawMyCredential(other,k(),id(licence),new ProfileService.WithdrawRequest(1))));
  assertEquals(1,((List<?>)profile.pendingReviews(manager).get("credentials")).size());
  assertEquals("VERIFIED",body(ok(profile.decideCredential(manager,k(),id(licence),new ProfileService.CredentialDecision(1,true,null)))).get("status"));
  assertEquals("WITHDRAWN",body(ok(profile.withdrawMyCredential(doctor,k(),id(licence),new ProfileService.WithdrawRequest(2)))).get("status"));
  assertEquals("permission_denied",code(()->profile.staffProfile(doctor,staffId)));
  assertNull(profile.staffProfile(manager,staffId).get("pay"));
  var entry=(Map<?,?>)((List<?>)profile.directory(other).get("items")).getFirst();
  assertEquals(Set.of("id","userRef","displayName","role","department","left","workPhone"),entry.keySet());
  assertEquals(false,entry.get("left"),"somebody at work is offered for new work");
  // the names read: account reference, name and job title, for a person who holds nothing but their own profile
  var named=(Map<?,?>)((List<?>)profile.names(other).get("items")).getFirst();
  assertEquals(Set.of("userRef","displayName","role"),named.keySet());
  assertEquals("permission_denied",code(()->profile.names(new Actor(other.id(),cell,facility,Set.of()))));
  // staff_work_phone_in_directory (default 1): the work phone only; the personal phone is never in the directory.
  assertEquals(true,profile.directory(other).get("workPhoneShown"));
  assertFalse(profile.directory(other).toString().contains("600000002"));

  // a confidential record stays visible to its owner and hidden from the directory of anyone without the confidential grant
  admin.update("UPDATE medicuria_hr.staff SET classification='CONFIDENTIAL' WHERE id=?",staffId);
  assertEquals(true,profile.myProfile(doctor).get("linked"));
  assertTrue(((List<?>)profile.directory(other).get("items")).isEmpty());
  assertTrue(((List<?>)profile.names(other).get("items")).isEmpty());
  // another facility sees nothing
  Actor elsewhere=new Actor(doctor.id(),cell,UUID.randomUUID(),Set.of(Perm.SELF_PROFILE));
  assertEquals(false,profile.myProfile(elsewhere).get("linked"));
 }

 // ---------------------------------------------------------------- V502: visitor gate passes
 @Test void visitorPassIsScopedBlockableAndChecksInOnce(){
  VisitorService visitors=new VisitorService(db);
  Actor desk=a(k(),Perm.VISITOR_ISSUE,Perm.VISITOR_READ),gate=a(k(),Perm.GATE_RECORD),guardHead=a(k(),Perm.VISITOR_BLOCK,Perm.VISITOR_READ);
  Instant until=clock.now.plusSeconds(8*3600);
  assertEquals("permission_denied",code(()->visitors.issuePass(gate,k(),new VisitorService.IssueRequest("Synthetic Visitor",null,null,"Ward 1",null,until))));
  assertEquals("invalid_visitor",code(()->visitors.issuePass(desk,k(),new VisitorService.IssueRequest("Synthetic Visitor",null,null,null,null,clock.now.plusSeconds(25*3600)))));
  UUID issueKey=k();
  var req=new VisitorService.IssueRequest("Synthetic Visitor","+237 600 000 010",null,"Ward 1",null,until);
  var pass=body(ok(visitors.issuePass(desk,issueKey,req)));
  assertEquals(pass.get("code"),body(visitors.issuePass(desk,issueKey,req)).get("code"),"replay returns the same pass");
  String code=(String)pass.get("code");
  assertEquals("VALID",visitors.findPass(gate,code.toLowerCase()).get("gateStatus"));
  // another cell or facility sees nothing and cannot check in
  for(var outsider:List.of(new Actor(gate.id(),k(),facility,gate.grants()),new Actor(gate.id(),cell,k(),gate.grants()))){
   assertEquals("not_found",code(()->visitors.findPass(outsider,code)));
   assertThrows(RuntimeException.class,()->visitors.checkIn(outsider,k(),code),"refused: not found, or by the cell write fence");
   assertEquals(List.of(),visitors.onSite(outsider).get("items"));
  }
  // a blocklisted phone stops check-in
  var block=body(ok(visitors.block(guardHead,k(),new VisitorService.BlockRequest(null,"600000010","synthetic incident"))));
  assertEquals("BLOCKED",visitors.findPass(gate,code).get("gateStatus"));
  assertEquals("invalid_transition",code(()->visitors.checkIn(gate,k(),code)));
  assertEquals("visitor_blocked",code(()->visitors.issuePass(desk,k(),new VisitorService.IssueRequest("Other Name","+237600000010",null,null,null,until))));
  assertEquals("permission_denied",code(()->visitors.unblock(gate,k(),id(block))));
  ok(visitors.unblock(guardHead,k(),id(block)));
  assertEquals(List.of(),visitors.listBlocked(gate).get("items"));
  // check in once, out once
  UUID in=k();
  assertEquals("CHECKED_IN",body(ok(visitors.checkIn(gate,in,code))).get("gateStatus"));
  assertEquals(200,visitors.checkIn(gate,in,code).status(),"retry after a lost reply");
  assertEquals("invalid_transition",code(()->visitors.checkIn(gate,k(),code)));
  assertEquals(1,((List<?>)visitors.onSite(desk).get("items")).size());
  assertEquals("invalid_transition",code(()->visitors.revokePass(desk,k(),id(pass),new VisitorService.RevokeRequest("left"))));
  assertEquals("CHECKED_OUT",body(ok(visitors.checkOut(gate,k(),code))).get("gateStatus"));
  assertEquals("invalid_transition",code(()->visitors.checkOut(gate,k(),code)));
  assertEquals(gate.id(),admin.queryForObject("SELECT checked_in_by FROM medicuria_hr.visitor_passes WHERE code=?",UUID.class,code));
  // expiry and revocation
  var later=body(ok(visitors.issuePass(desk,k(),new VisitorService.IssueRequest("Second Visitor",null,"SYN-PAT-1",null,null,clock.now.plusSeconds(3600)))));
  clock.now=clock.now.plusSeconds(3601);
  assertEquals("EXPIRED",visitors.findPass(gate,(String)later.get("code")).get("gateStatus"));
  assertEquals("invalid_transition",code(()->visitors.checkIn(gate,k(),(String)later.get("code"))));
  var third=body(ok(visitors.issuePass(desk,k(),new VisitorService.IssueRequest("Third Visitor",null,null,null,null,clock.now.plusSeconds(3600)))));
  ok(visitors.revokePass(desk,k(),id(third),new VisitorService.RevokeRequest("synthetic")));
  assertEquals("REVOKED",visitors.findPass(gate,(String)third.get("code")).get("gateStatus"));
  // audit carries no name or phone; rows are never deleted
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE aggregate_type IN ('VISITORPASS','VISITORBLOCK') AND (details::text LIKE '%Visitor%' OR details::text LIKE '%600%')",Integer.class));
  assertThrows(Exception.class,()->new JdbcTemplate(runtimeDs).update("DELETE FROM medicuria_hr.visitor_passes"));
 }

 /** Setting visitor_pass_max_hours (V1562): 24 until the hospital chooses; the hours in force stay on the pass, whatever the writer sends or the hospital chooses later. */
 @Test void aVisitorPassLastsAsLongAsTheHospitalAllows(){
  VisitorService visitors=new VisitorService(db);
  Actor desk=a(k(),Perm.VISITOR_ISSUE,Perm.VISITOR_READ);
  java.util.function.IntFunction<VisitorService.IssueRequest> hours=h->new VisitorService.IssueRequest("Synthetic Visitor",null,null,"Ward 1",null,clock.now.plusSeconds(h*3600L));
  UUID first=id(body(ok(visitors.issuePass(desk,k(),hours.apply(8)))));
  assertEquals("invalid_visitor",code(()->visitors.issuePass(desk,k(),hours.apply(25))));
  // The database refuses it too, even when the writer claims more hours.
  Throwable refused=assertThrows(Exception.class,()->db.scoped(desk,()->db.jdbc.update("INSERT INTO medicuria_hr.visitor_passes SELECT (jsonb_populate_record(p,jsonb_build_object('max_hours',999,'valid_until',p.valid_from+interval '30 hours'))).* FROM medicuria_hr.visitor_passes p WHERE p.id=?",first)));
  while(refused.getCause()!=null)refused=refused.getCause();
  assertTrue(refused.getMessage().contains("visitor_pass_window"),refused.getMessage());
  set("visitor_pass_max_hours",48);
  UUID longer=id(body(ok(visitors.issuePass(desk,k(),hours.apply(25)))));
  assertEquals("invalid_visitor",code(()->visitors.issuePass(desk,k(),hours.apply(49))));
  assertEquals(48,((Number)visitors.openPasses(desk).get("maxHours")).intValue());
  assertEquals(24,((Number)visitors.openPasses(desk).get("maxHoursBack")).intValue());
  set("visitor_pass_max_hours_back",2);assertEquals(2,((Number)visitors.openPasses(desk).get("maxHoursBack")).intValue());
  assertEquals(24,((Number)visitors.openPasses(new Actor(k(),cell,k(),desk.grants())).get("maxHours")).intValue(),"another facility keeps its own hours");
  set("visitor_pass_max_hours",12);
  assertEquals("invalid_visitor",code(()->visitors.issuePass(desk,k(),hours.apply(13))));
  String stamp="SELECT max_hours FROM medicuria_hr.visitor_passes WHERE id=?";
  assertEquals(24,admin.queryForObject(stamp,Integer.class,first));assertEquals(48,admin.queryForObject(stamp,Integer.class,longer));
  ok(visitors.revokePass(desk,k(),longer,new VisitorService.RevokeRequest("synthetic")));
  assertEquals(48,admin.queryForObject(stamp,Integer.class,longer),"a pass already given keeps its hours");
 }

 // ---------------------------------------------------------------- V504: roster shift swaps
 @Test void rosterSwapNeedsAnIndependentReviewerAndNeverMovesAShiftOtherwise(){
  UUID s1=activeStaff("SW1","400000"),s2=activeStaff("SW2","400000");
  UUID tpl=id(body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("SWD","07:00",480)))));
  LocalDate d=LocalDate.parse("2026-12-07");
  Map<String,Object> ro=body(ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,d,d))));
  UUID shift=id(body(ok(time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(tpl,s1,d,false)))));
  assertEquals("permission_denied",code(()->time.requestSwap(rosterRev,k(),new SwapRequest(s1,shift,s2,"synthetic reason"))));
  assertEquals("invalid_swap",code(()->time.requestSwap(swapper(rosterMgr),k(),new SwapRequest(s1,shift,s2,"no"))),"a reason is required");
  assertEquals("invalid_swap",code(()->time.requestSwap(swapper(rosterMgr),k(),new SwapRequest(s1,shift,s1,"synthetic reason"))),"not with oneself");
  assertEquals("invalid_swap",code(()->time.requestSwap(swapper(rosterMgr),k(),new SwapRequest(s2,shift,s1,"synthetic reason"))),"only the rostered person can give a shift away");
  UUID key=k();
  Map<String,Object> req=body(ok(time.requestSwap(swapper(rosterMgr),key,new SwapRequest(s1,shift,s2,"synthetic reason"))));
  assertEquals("REQUESTED",req.get("status"));
  assertEquals(id(req),id(body(time.requestSwap(swapper(rosterMgr),key,new SwapRequest(s1,shift,s2,"synthetic reason")))),"retry after a lost reply");
  assertEquals("duplicate_record",code(()->time.requestSwap(swapper(rosterMgr),k(),new SwapRequest(s1,shift,s2,"synthetic reason"))),"one open request per shift");
  assertEquals(1,((List<?>)time.listSwaps(rosterRev,s2,"REQUESTED",0,25).get("items")).size(),"the colleague sees it too");
  UUID colleagueId=UUID.randomUUID();admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",colleagueId,s2);
  Actor colleague=a(colleagueId,Perm.SELF_PROFILE);
  assertEquals(1,((List<?>)time.listSwaps(colleague,s2,null,0,25).get("items")).size(),"without the roster right, the own ones");
  assertEquals("permission_denied",code(()->time.listSwaps(colleague,s1,null,0,25)),"never those of somebody else");
  assertEquals("permission_denied",code(()->time.listSwaps(colleague,null,null,0,25)));
  Actor both=a(rosterMgrId,Perm.ROSTER_REVIEW,Perm.ROSTER_READ);
  assertEquals("decider_must_be_independent",code(()->time.decideSwap(both,k(),id(req),new TimeService.Decision(ver(req),true,null))));
  assertEquals("stale_version",code(()->time.decideSwap(rosterRev,k(),id(req),new TimeService.Decision(ver(req)+5,true,null))));
  assertEquals("reason_required",code(()->time.decideSwap(rosterRev,k(),id(req),new TimeService.Decision(ver(req),false,null))));
  assertEquals(s1,admin.queryForObject("SELECT staff_id FROM medicuria_hr.roster_shifts WHERE id=?",UUID.class,shift),"nothing moved yet");
  Map<String,Object> done=body(ok(time.decideSwap(rosterRev,k(),id(req),new TimeService.Decision(ver(req),true,null))));
  assertEquals("APPROVED",done.get("status"));
  assertEquals(s2,admin.queryForObject("SELECT staff_id FROM medicuria_hr.roster_shifts WHERE id=?",UUID.class,shift));
  assertEquals("invalid_transition",code(()->time.decideSwap(rosterRev,k(),id(req),new TimeService.Decision(ver(done),true,null))),"a decision is final");
  assertThrows(Exception.class,()->new JdbcTemplate(runtimeDs).update("DELETE FROM medicuria_hr.roster_swap_requests"));
 }
 /** A roster is not sent with somebody on leave, and a swap is not approved for a colleague on leave or on a roster that was replaced. */
 @Test void leaveAfterTheShiftWasPlannedStopsTheRosterAndTheSwap(){
  UUID s1=activeStaff("LV1","400000"),s2=activeStaff("LV2","400000");
  UUID tpl=id(body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("LVD","07:00",480)))));LocalDate d=LocalDate.parse("2026-12-07");
  Map<String,Object> ro=body(ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,d,d.plusDays(1)))));
  UUID first=id(body(ok(time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(tpl,s1,d,false))))),second=id(body(ok(time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(tpl,s1,d.plusDays(1),false)))));
  Map<String,Object> swap=body(ok(time.requestSwap(swapper(rosterMgr),k(),new SwapRequest(s1,first,s2,"synthetic reason"))));
  assertEquals("roster_conflict",code(()->time.removeShift(rosterMgr,k(),first)),"a request keeps its shift");
  admin.update("UPDATE medicuria_hr.staff SET status='SUSPENDED' WHERE id=?",s2);
  assertEquals("roster_conflict",code(()->time.decideSwap(rosterRev,k(),id(swap),new TimeService.Decision(ver(swap),true,null))),"the colleague no longer works");
  admin.update("UPDATE medicuria_hr.staff SET status='ACTIVE' WHERE id=?",s2);
  admin.update("UPDATE medicuria_hr.staff SET status='SUSPENDED' WHERE id=?",s1);
  assertEquals("roster_conflict",code(()->time.submit(rosterMgr,k(),id(ro),new TimeService.Transition(ver(ro)))));
  assertEquals(List.of("STAFF_NOT_ACTIVE:"+s1),time.check(rosterMgr,id(ro)).get("problems"));
  admin.update("UPDATE medicuria_hr.staff SET status='ACTIVE' WHERE id=?",s1);
  Map<String,Object> sent=body(ok(time.submit(rosterMgr,k(),id(ro),new TimeService.Transition(ver(ro)))));
  ok(time.review(rosterRev,k(),id(ro),new TimeService.Decision(ver(sent),false,"synthetic")));
  assertEquals("roster_conflict",code(()->time.decideSwap(rosterRev,k(),id(swap),new TimeService.Decision(ver(swap),true,null))),"the roster is no longer in force");
  ok(time.decideSwap(rosterRev,k(),id(swap),new TimeService.Decision(ver(swap),false,"synthetic")));
 }
 /** V1580: a swap follows roster_second_person_required; never a swap of one's own, and a request that waits keeps its rule. */
 @Test void aSwapFollowsTheRosterRuleForASecondPerson(){
  UUID s1=activeStaff("SP1","400000"),s2=activeStaff("SP2","400000"),s3=activeStaff("SP3","400000");
  UUID tpl=id(body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("SPD","07:00",480)))));LocalDate d=LocalDate.parse("2026-12-07");
  Map<String,Object> ro=body(ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,d,d.plusDays(2)))));
  UUID[] shift=new UUID[3];for(int i=0;i<3;i++)shift[i]=id(body(ok(time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(tpl,i==2?s3:s1,d.plusDays(i),false)))));
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",rosterMgrId,s3);
  Actor both=a(rosterMgrId,Perm.ROSTER_REVIEW,Perm.ROSTER_READ);
  Map<String,Object> old=body(ok(time.requestSwap(swapper(rosterMgr),k(),new SwapRequest(s1,shift[0],s2,"synthetic reason"))));
  setting("roster_second_person_required",0);
  // switching a second person off takes two people: the change waits for another one
  UUID waiting=admin.queryForObject("SELECT proposal_id FROM medicuria_hr.facility_setting_proposals WHERE setting_key='roster_second_person_required' AND status='PROPOSED'",UUID.class);
  ok(new FacilitySettings(db).decide(a(k(),Perm.RULES_MANAGE),k(),"roster_second_person_required",new FacilitySettings.Decision(waiting,"APPROVE",null)));
  assertEquals("decider_must_be_independent",code(()->time.decideSwap(both,k(),id(old),new TimeService.Decision(ver(old),true,null))),"a request that waits keeps its rule");
  Map<String,Object> next=body(ok(time.requestSwap(swapper(rosterMgr),k(),new SwapRequest(s1,shift[1],s2,"synthetic reason"))));
  assertEquals("APPROVED",body(ok(time.decideSwap(both,k(),id(next),new TimeService.Decision(ver(next),true,null)))).get("status"));
  Map<String,Object> own=body(ok(time.requestSwap(swapper(rosterMgr),k(),new SwapRequest(s3,shift[2],s2,"synthetic reason"))));
  assertNotEquals("NO_ERROR",code(()->time.decideSwap(both,k(),id(own),new TimeService.Decision(ver(own),true,null))),"never one's own swap");
 }
 /** New pay rules that do not say how many hours a working month has take the number of the hospital, and only then. */
 @Test void newPayRulesTakeTheHoursOfAWorkingMonthFromTheSetting(){
  Map<String,Object> rules=new HashMap<>(synthRules());rules.remove("monthlyHours");
  assertEquals("173.33",hours(rules));setting("pay_hours_per_month",160);assertEquals("160",hours(rules));
  rules.put("monthlyHours","150");assertEquals("150",hours(rules),"rules that say it keep their own number");
 }
 private String hours(Map<String,Object> rules){
  Map<String,Object> r=body(ok(payroll.createRuleSet(rulesMaker,k(),new RuleSetRequest(CTRY,EMP,CUR,LocalDate.parse("2026-01-01"),rules,"synthetic"))));
  return admin.queryForObject("SELECT rules->>'monthlyHours' FROM medicuria_hr.rule_sets WHERE id=?",String.class,id(r));
 }
 @Test void readOnlyHrListsAreScopedRefuseTheWrongRoleAndWriteNothing()throws Exception{
  UUID s1=activeStaff("RL01","500000");
  // a fixed-term contract ending in 30 days
  Map<String,Object> p=body(ok(staff.onboard(officer,k(),new OnboardRequest("RL02","GivenRL02","FamilyRL02",dept,pos,HIRE,"STANDARD",null))));
  Map<String,Object> ch=body(ok(staff.requestChange(officer,k(),id(p),new ChangeRequest(ver(p),"ACTIVATE",HIRE,"start",null,null))));
  ok(staff.decideChange(manager,k(),id(ch),new StaffService.Decision(ver(ch),true,null)));
  LocalDate today=LocalDate.ofInstant(clock.now,ZoneOffset.UTC);
  Map<String,Object> c=body(ok(staff.draftContract(officer,k(),id(p),new ContractRequest(EMP,CTRY,CUR,"MONTHLY","300000",pos,HIRE,today.plusDays(30)))));
  ok(staff.decideContract(manager,k(),id(c),new StaffService.Decision(ver(c),true,null)));
  // badge, credential, roster with overtime and a revision, one attendance import
  ok(staff.issueBadge(officer,k(),s1));
  ProfileService profile=new ProfileService(db);
  Actor doctor=a(k(),Perm.SELF_PROFILE);
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",doctor.id(),s1);
  var lic=body(ok(profile.addMyCredential(doctor,k(),new ProfileService.CredentialRequest("LICENCE","Nursing licence","L-9","Council",LocalDate.parse("2025-01-01"),today.plusDays(20),"File 9"))));
  ok(profile.decideCredential(manager,k(),id(lic),new ProfileService.CredentialDecision(ver(lic),true,null)));
  UUID tpl=id(body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("RLD","07:00",480)))));
  LocalDate d=today.plusDays(3);
  Map<String,Object> ro=body(ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,d,d))));
  ok(time.authorizeOvertime(rosterRev,k(),id(body(ok(time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(tpl,s1,d,true)))))));
  Map<String,Object> sub=body(ok(time.submit(rosterMgr,k(),id(ro),new TimeService.Transition(ver(ro)))));
  Map<String,Object> pub=body(ok(time.review(rosterRev,k(),id(ro),new TimeService.Decision(ver(sub),true,null))));
  ok(time.revise(rosterMgr,k(),id(ro),new TimeService.Transition(ver(pub))));
  Instant in=Instant.parse("2026-10-05T07:00:00Z");
  ok(time.importBatch(attendance,k(),new ImportRequest(List.of(new AttendanceRequest(s1,LocalDate.parse("2026-10-05"),in,in.plus(Duration.ofHours(8)),"IMPORT","RL-0001")))));

  long audits=admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events",Long.class);
  Actor hr=a(k(),Perm.STAFF_READ,Perm.ROSTER_READ,Perm.ATTENDANCE_REVIEW);
  assertEquals(2L,((Number)staff.listContracts(hr,null,null,null,0,25).get("total")).longValue());
  var ending=staff.listContracts(hr,null,null,90,0,25);
  assertEquals(1L,((Number)ending.get("total")).longValue());
  @SuppressWarnings("unchecked") Map<String,Object> e0=((List<Map<String,Object>>)ending.get("items")).getFirst();
  assertEquals(id(p),id(Map.of("id",e0.get("staffId"))));
  assertFalse(e0.containsKey("baseAmount"),"pay is shown only to COMP_READ");
  @SuppressWarnings("unchecked") Map<String,Object> paid=((List<Map<String,Object>>)staff.listContracts(officer,null,null,90,0,25).get("items")).getFirst();
  assertTrue(paid.containsKey("baseAmount"));
  assertEquals(0L,((Number)staff.listContracts(hr,null,null,10,0,25).get("total")).longValue(),"30 days out is outside a 10-day window");
  assertEquals(1L,((Number)staff.listCredentials(hr,null,"LICENCE,REGISTRATION","VERIFIED",30,0,25).get("total")).longValue());
  assertEquals(0L,((Number)staff.listCredentials(hr,null,"QUALIFICATION",null,null,0,25).get("total")).longValue());
  var badges=staff.listBadges(hr,"ISSUED",0,25);
  assertEquals(1L,((Number)badges.get("total")).longValue());
  @SuppressWarnings("unchecked") Map<String,Object> b0=((List<Map<String,Object>>)badges.get("items")).getFirst();
  assertNotNull(b0.get("issuedAt"));assertFalse(b0.containsKey("badgeHash"),"the badge hash is never served");
  var link=staff.accountLink(hr,s1);
  assertEquals(true,link.get("linked"));assertFalse(link.containsKey("userRef"));
  assertEquals(false,staff.accountLink(hr,id(p)).get("linked"));
  assertEquals(1L,((Number)time.listRosterRevisions(hr,null,null,0,25).get("total")).longValue());
  var imports=time.listAttendanceImports(hr,0,25);
  assertEquals(1L,((Number)imports.get("total")).longValue());
  @SuppressWarnings("unchecked") Map<String,Object> i0=((List<Map<String,Object>>)imports.get("items")).getFirst();
  assertEquals(1L,((Number)i0.get("records")).longValue());assertEquals(0L,((Number)i0.get("skipped")).longValue());
  assertEquals(1L,((Number)time.listOvertime(hr,s1,"AUTHORIZED",0,25).get("total")).longValue(),"the published shift was authorised");
  assertEquals(1L,((Number)time.listOvertime(hr,s1,"REQUESTED",0,25).get("total")).longValue(),"the revision copies the flag but not the authorisation");
  assertEquals(audits,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events",Long.class),"reads write nothing");

  // the wrong role is refused
  Actor payrollOnly=a(k(),Perm.PAYROLL_READ);
  assertEquals("permission_denied",code(()->staff.listContracts(payrollOnly,null,null,null,0,25)));
  assertEquals("permission_denied",code(()->staff.listCredentials(payrollOnly,null,null,null,null,0,25)));
  assertEquals("permission_denied",code(()->staff.listBadges(payrollOnly,null,0,25)));
  assertEquals("permission_denied",code(()->staff.accountLink(payrollOnly,s1)));
  assertEquals("permission_denied",code(()->time.listRosterRevisions(payrollOnly,null,null,0,25)));
  assertEquals("permission_denied",code(()->time.listAttendanceImports(payrollOnly,0,25)));
  assertEquals("permission_denied",code(()->time.listOvertime(payrollOnly,null,null,0,25)));

  // another facility sees nothing
  Actor elsewhere=new Actor(k(),cell,k(),hr.grants());
  assertEquals(0L,((Number)staff.listContracts(elsewhere,null,null,null,0,25).get("total")).longValue());
  assertEquals(0L,((Number)staff.listCredentials(elsewhere,null,null,null,null,0,25).get("total")).longValue());
  assertEquals(0L,((Number)staff.listBadges(elsewhere,null,0,25).get("total")).longValue());
  assertEquals("not_found",code(()->staff.accountLink(elsewhere,s1)));
  assertEquals(0L,((Number)time.listRosterRevisions(elsewhere,null,null,0,25).get("total")).longValue());
  assertEquals(0L,((Number)time.listAttendanceImports(elsewhere,0,25).get("total")).longValue());
  assertEquals(0L,((Number)time.listOvertime(elsewhere,null,null,0,25).get("total")).longValue());
 }
 @Test void employeeSeesOnlyTheirOwnApprovedPayslipsWithTheirName(){
  Map<String,Object> run=approvedRun("400000","250005");
  UUID user=k();
  UUID s1=admin.queryForObject("SELECT id FROM medicuria_hr.staff WHERE staff_number='S1'",UUID.class);
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",user,s1);
  Actor self=a(user,Perm.SELF_PROFILE);
  long audits=admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events",Long.class);
  Map<String,Object> mine=payroll.myPayslips(self);
  assertEquals(true,mine.get("linked"));
  assertEquals("S1",((Map<?,?>)mine.get("staff")).get("staffNumber"));
  String own=admin.queryForObject("SELECT staff_id FROM medicuria_hr.staff WHERE id=?",String.class,s1);
  assertTrue(((Map<?,?>)mine.get("staff")).containsKey("signInId"));assertEquals(own,((Map<?,?>)mine.get("staff")).get("signInId"));
  for(var x:(List<?>)payroll.listInstructions(prep,id(run)).get("items"))assertTrue(((Map<?,?>)x).containsKey("signInId"));
  @SuppressWarnings("unchecked") List<Map<String,Object>> items=(List<Map<String,Object>>)mine.get("items");
  assertEquals(1,items.size(),"only the caller's own line");
  assertEquals(id(run).toString(),String.valueOf(items.getFirst().get("runId")));
  assertEquals(0,new BigDecimal("389000").compareTo((BigDecimal)items.getFirst().get("net")));
  assertEquals(audits,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events",Long.class),"reads write nothing");
  // a submitted but unapproved run is never shown to the employee
  UUID p2=id(body(ok(payroll.createPeriod(prep,k(),new PeriodRequest(EMP,CTRY,CUR,LocalDate.parse("2026-11-01"),LocalDate.parse("2026-11-30"))))));
  submittedRun(p2);
  assertEquals(1,((List<?>)payroll.myPayslips(self).get("items")).size());
  // an account with no staff record, the wrong permission and another facility
  assertEquals(false,payroll.myPayslips(a(k(),Perm.SELF_PROFILE)).get("linked"));
  assertEquals("permission_denied",code(()->payroll.myPayslips(a(user,Perm.PAYROLL_READ))));
  assertEquals(false,payroll.myPayslips(new Actor(user,cell,k(),self.grants())).get("linked"));
 }
 @Test void staffRecordsFollowTheDrawnStepsAndNobodyDecidesTheirOwn(){
  StaffRecordService records=new StaffRecordService(db);
  UUID s=activeStaff("SR1","400000");
  Actor maker=a(officerId,Perm.STAFF_MANAGE,Perm.STAFF_APPROVE,Perm.STAFF_READ);
  Map<String,Object> plan=body(ok(records.create(maker,k(),new StaffRecordService.RecordRequest("leave-plan",s,Map.of("from","2026-08-01","to","2026-08-21")))));
  assertEquals("PLANNED",plan.get("status"));
  assertEquals("invalid_field",code(()->records.create(maker,k(),new StaffRecordService.RecordRequest("leave-plan",s,Map.of("from","2026-08-01")))));
  assertEquals("invalid_field",code(()->records.create(maker,k(),new StaffRecordService.RecordRequest("leave-plan",s,Map.of("from","a","to","b","salary","1")))));
  assertEquals("invalid_kind",code(()->records.create(maker,k(),new StaffRecordService.RecordRequest("nonsense",s,Map.of()))));
  assertEquals("decider_must_be_independent",code(()->records.step(maker,k(),id(plan),new StaffRecordService.StepRequest(1,"approve",null,null))));
  assertEquals("permission_denied",code(()->records.step(reader,k(),id(plan),new StaffRecordService.StepRequest(1,"approve",null,null))));
  assertEquals("invalid_transition",code(()->records.step(manager,k(),id(plan),new StaffRecordService.StepRequest(1,"taken",null,null))));
  UUID key=k();
  Map<String,Object> done=body(ok(records.step(manager,key,id(plan),new StaffRecordService.StepRequest(1,"approve",null,null))));
  assertEquals("CONFIRMED",done.get("status"));
  assertEquals(2L,ver(body(ok(records.step(manager,key,id(plan),new StaffRecordService.StepRequest(1,"approve",null,null))))),"a retried step replays, it does not repeat");
  assertEquals("stale_version",code(()->records.step(manager,k(),id(plan),new StaffRecordService.StepRequest(1,"reject",null,null))));
  // a step that needs an input refuses without it, and keeps what was recorded before
  Map<String,Object> abs=body(ok(records.create(maker,k(),new StaffRecordService.RecordRequest("absences",s,Map.of("date","2026-06-02","kind","LATE")))));
  assertEquals("invalid_field",code(()->records.step(manager,k(),id(abs),new StaffRecordService.StepRequest(1,"explain",null,null))));
  Map<String,Object> ex=body(ok(records.step(manager,k(),id(abs),new StaffRecordService.StepRequest(1,"explain",null,Map.of("explanation","bus broke down")))));
  assertEquals("EXPLAINED",ex.get("status"));
  // staff-file entries are recorded once and final
  Map<String,Object> note=body(ok(records.create(maker,k(),new StaffRecordService.RecordRequest("note",null,Map.of("note","Called about missing diploma","on","REF1")))));
  assertEquals("RECORDED",note.get("status"));
  assertEquals("invalid_transition",code(()->records.step(manager,k(),id(note),new StaffRecordService.StepRequest(1,"approve",null,null))));
  assertEquals(1L,((Number)records.list(reader,"leave-plan",s,null,0,25).get("total")).longValue());
  assertEquals(2L,((Number)records.list(reader,"leave-plan,absences",null,null,0,25).get("total")).longValue());
  // the database refuses a step by the maker and a delete, whatever the Java code does
  assertThrows(Exception.class,()->db.scoped(maker,()->db.jdbc.update("UPDATE medicuria_hr.staff_records SET status='REJECTED',last_actor=?,version=version+1 WHERE id=?",officerId,id(abs))));
  assertThrows(Exception.class,()->db.scoped(maker,()->db.jdbc.update("DELETE FROM medicuria_hr.staff_records WHERE id=?",id(abs))));
  assertEquals(4L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE aggregate_type='STAFFRECORD' AND aggregate_id IN (?,?)",Long.class,id(plan),id(abs)),"every write is audited");
 }

 // ---------------------------------------------------------------- V530 health, safety and welfare lists
 @Test void healthSafetyAndWelfareRecordsKeepOccupationalHealthConfidential(){
  StaffRecordService records=new StaffRecordService(db);
  // this test covers the confidential rule, so the HR-visibility setting is put at 0 (tests share one database)
  new FacilitySettings(db).change(a(k(),Perm.RULES_MANAGE,Perm.ROSTER_READ),k(),"hr_occupational_health_visible_to_hr",new FacilitySettings.Change(0,settingVersion("hr_occupational_health_visible_to_hr"),"Test: confidential rule"));
  UUID s=activeStaff("SR530","400000");
  Actor clerk=a(officerId,Perm.STAFF_MANAGE,Perm.STAFF_READ);
  Actor health=a(officerId,Perm.STAFF_MANAGE,Perm.STAFF_READ,Perm.CONFIDENTIAL_READ);
  // a mission follows the drawn path; the requester never orders or pays their own
  Map<String,Object> mis=body(ok(records.create(clerk,k(),new StaffRecordService.RecordRequest("missions",s,Map.of("place","Yaoundé","from","2026-07-01","to","2026-07-03","perdiem","60000")))));
  assertEquals("SUBMITTED",mis.get("status"));
  assertEquals("decider_must_be_independent",code(()->records.step(a(officerId,Perm.STAFF_APPROVE),k(),id(mis),new StaffRecordService.StepRequest(1,"approve",null,null))));
  assertEquals("ORDERED",body(ok(records.step(manager,k(),id(mis),new StaffRecordService.StepRequest(1,"approve",null,null)))).get("status"));
  assertEquals("invalid_field",code(()->records.step(manager,k(),id(mis),new StaffRecordService.StepRequest(2,"claim",null,null))));
  assertEquals("CLAIMED",body(ok(records.step(manager,k(),id(mis),new StaffRecordService.StepRequest(2,"claim",null,Map.of("spent","15000"))))).get("status"));
  // accidents, safety and welfare are ordinary HR lists
  Map<String,Object> acc=body(ok(records.create(clerk,k(),new StaffRecordService.RecordRequest("accidents",s,Map.of("date","2026-06-02","place","Ward 3","what","Slipped on wet floor")))));
  assertEquals("DECLARED",body(ok(records.step(manager,k(),id(acc),new StaffRecordService.StepRequest(1,"declare",null,null)))).get("status"));
  assertEquals("REPORTED",body(ok(records.create(clerk,k(),new StaffRecordService.RecordRequest("safety",s,Map.of("kind","HAZ","detail","Loose cable"))))).get("status"));
  assertEquals("PROPOSED",body(ok(records.create(clerk,k(),new StaffRecordService.RecordRequest("welfare",s,Map.of("kind","AWARD","detail","Long service"))))).get("status"));
  // occupational-health kinds need the confidential permission to record, step and read
  assertEquals("permission_denied",code(()->records.create(clerk,k(),new StaffRecordService.RecordRequest("medical",s,Map.of("kind","PERIOD","due","2026-09-01")))));
  assertEquals("permission_denied",code(()->records.list(reader,"exposures",null,null,0,25)));
  Map<String,Object> med=body(ok(records.create(health,k(),new StaffRecordService.RecordRequest("medical",s,Map.of("kind","PERIOD","due","2026-09-01")))));
  assertEquals("invalid_field",code(()->records.step(manager,k(),id(med),new StaffRecordService.StepRequest(1,"record",null,Map.of("clinical","note only")))));
  Map<String,Object> done=body(ok(records.step(manager,k(),id(med),new StaffRecordService.StepRequest(1,"record",null,Map.of("fitness","FIT","clinical","BP normal")))));
  assertEquals("DONE",done.get("status"));
  Map<String,Object> exp=body(ok(records.create(health,k(),new StaffRecordService.RecordRequest("exposures",s,Map.of("date","2026-06-03","what","Needlestick")))));
  assertEquals("PEP",body(ok(records.step(manager,k(),id(exp),new StaffRecordService.StepRequest(1,"pep",null,Map.of("plan","PEP 28 days; tests at 6 weeks"))))).get("status"));
  assertEquals("invalid_field",code(()->records.create(health,k(),new StaffRecordService.RecordRequest("dosimetry",s,Map.of("period","2026-05","dose","high")))));
  Map<String,Object> dose=body(ok(records.create(health,k(),new StaffRecordService.RecordRequest("dosimetry",s,Map.of("period","2026-05","dose","0.42")))));
  assertEquals("decider_must_be_independent",code(()->records.step(a(officerId,Perm.STAFF_APPROVE,Perm.CONFIDENTIAL_READ),k(),id(dose),new StaffRecordService.StepRequest(1,"check",null,null))));
  assertEquals("CHECKED",body(ok(records.step(manager,k(),id(dose),new StaffRecordService.StepRequest(1,"check",null,null)))).get("status"));
  assertEquals("not_found",code(()->records.step(a(k(),Perm.STAFF_APPROVE),k(),id(exp),new StaffRecordService.StepRequest(2,"follow",null,null))));
  // never on a general list, even for the health service; the filtered list is the health service's
  long general=((Number)records.list(manager,null,s,null,0,100).get("total")).longValue();
  assertEquals(4L,general,"mission, accident, safety and welfare only");
  assertEquals(1L,((Number)records.list(manager,"dosimetry",s,null,0,25).get("total")).longValue());
  // PostgreSQL hides and refuses them without the confidential session flag, whatever the Java code does
  assertEquals(0L,db.scoped(reader,()->db.jdbc.queryForObject("SELECT count(*) FROM medicuria_hr.staff_records WHERE kind IN ('medical','exposures','dosimetry')",Long.class)));
  assertEquals(3L,db.scoped(manager,()->db.jdbc.queryForObject("SELECT count(*) FROM medicuria_hr.staff_records WHERE staff_id=? AND kind IN ('medical','exposures','dosimetry')",Long.class,s)));
  assertThrows(Exception.class,()->db.scoped(clerk,()->db.jdbc.update("INSERT INTO medicuria_hr.staff_records(id,cell_id,facility_id,kind,staff_id,status,fields,requested_by,version) VALUES (?,?,?,'medical',?,'DUE','{}'::jsonb,?,1)",UUID.randomUUID(),cell,facility,s,officerId)));
  // the audit trail names the kind, never the clinical content
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE aggregate_type='STAFFRECORD' AND details::text LIKE '%BP normal%'",Long.class));
  // HR reads fitness only, with staff_read, and never the clinical note
  Map<String,Object> fit=records.fitness(reader,s);
  assertEquals(1L,((Number)fit.get("total")).longValue());
  assertTrue(String.valueOf(fit.get("items")).contains("FIT"));
  assertFalse(String.valueOf(fit.get("items")).contains("BP normal"));
  // staff raise missions, accidents, exposures and safety reports for themselves; the claim is theirs, every decision another's
  UUID me=UUID.randomUUID();UUID mine=activeStaff("SR531","400000");
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",me,mine);
  Actor self=a(me,Perm.SELF_PROFILE);
  Map<String,Object> trip=body(ok(records.createMine(self,k(),new StaffRecordService.RecordRequest("missions",null,Map.of("place","Bafoussam","from","2026-08-01","to","2026-08-02","perdiem","40000")))));
  assertEquals(mine.toString(),String.valueOf(trip.get("staffId")));
  Map<String,Object> own=body(ok(records.createMine(self,k(),new StaffRecordService.RecordRequest("exposures",null,Map.of("date","2026-08-03","what","Splash to eye")))));
  assertEquals("REPORTED",own.get("status"));
  assertEquals("invalid_kind",code(()->records.createMine(self,k(),new StaffRecordService.RecordRequest("dosimetry",null,Map.of("period","2026-08","dose","0.1")))));
  assertEquals("invalid_transition",code(()->records.stepMine(self,k(),id(trip),new StaffRecordService.StepRequest(1,"approve",null,null))));
  assertEquals("ORDERED",body(ok(records.step(manager,k(),id(trip),new StaffRecordService.StepRequest(1,"approve",null,null)))).get("status"));
  assertEquals("CLAIMED",body(ok(records.stepMine(self,k(),id(trip),new StaffRecordService.StepRequest(2,"claim",null,Map.of("spent","12000"))))).get("status"));
  assertEquals("decider_must_be_independent",code(()->records.step(a(me,Perm.STAFF_APPROVE),k(),id(trip),new StaffRecordService.StepRequest(3,"pay",null,null))));
  assertThrows(Exception.class,()->db.scoped(self,()->db.jdbc.update("UPDATE medicuria_hr.staff_records SET status='PAID',last_actor=?,last_action='pay',version=version+1 WHERE id=?",me,id(trip))));
  assertEquals(2L,((Number)records.listMine(self).get("total")).longValue(),"the person sees their own mission and exposure");
 }

 // ---------------------------------------------------------------- V520-V522 payroll registers
 long audits(){return admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events",Long.class);}
 @Test void bankLayoutsAreProposedThenPutIntoUseByAnotherPersonOnlyWhenTested(){
  PayRegisters reg=new PayRegisters(db);
  long before=audits();
  assertEquals("invalid_field",code(()->reg.proposeLayout(prep,k(),new PayRegisters.LayoutRequest("Afriland",List.of("IBAN"),"SEMICOLON",true))));
  assertEquals("permission_denied",code(()->reg.proposeLayout(reader,k(),new PayRegisters.LayoutRequest("Afriland",List.of("ACCOUNT","AMOUNT"),"SEMICOLON",true))));
  UUID cmd=k();
  Map<String,Object> l=body(ok(reg.proposeLayout(prep,cmd,new PayRegisters.LayoutRequest("Afriland",List.of("STAFF_NUMBER","ACCOUNT","AMOUNT"),"SEMICOLON",true))));
  assertEquals(id(l),id(body(ok(reg.proposeLayout(prep,cmd,new PayRegisters.LayoutRequest("Afriland",List.of("STAFF_NUMBER","ACCOUNT","AMOUNT"),"SEMICOLON",true))))),"a retry after a lost reply makes no duplicate");
  assertEquals("duplicate_record",code(()->reg.proposeLayout(prep,k(),new PayRegisters.LayoutRequest("afriland ",List.of("ACCOUNT"),"COMMA",true))));
  assertEquals("PROPOSED",l.get("status"));assertEquals(true,l.get("requiresBankTest"),"the facility setting is stamped on the row");
  Actor prepApprover=a(prepId,Perm.PAYROLL_APPROVE,Perm.PAYROLL_READ);
  assertEquals("approver_must_be_independent",code(()->reg.decideLayout(prepApprover,k(),id(l),new PayRegisters.Decision(ver(l),true,null))));
  Map<String,Object> act=body(ok(reg.decideLayout(approver,k(),id(l),new PayRegisters.Decision(ver(l),true,null))));
  assertEquals("ACTIVE",act.get("status"));
  // an untested layout cannot go into use while the setting requires a test, in the service and in PostgreSQL
  Map<String,Object> u=body(ok(reg.proposeLayout(prep,k(),new PayRegisters.LayoutRequest("SCB",List.of("ACCOUNT","AMOUNT"),"COMMA",false))));
  assertEquals("invalid_transition",code(()->reg.decideLayout(approver,k(),id(u),new PayRegisters.Decision(ver(u),true,null))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.bank_file_layouts SET status='ACTIVE',decided_by=?,decided_at=now() WHERE id=?",approverId,id(u)));
  assertEquals("reason_required",code(()->reg.decideLayout(approver,k(),id(u),new PayRegisters.Decision(ver(u),false,""))));
  assertEquals("REJECTED",body(ok(reg.decideLayout(approver,k(),id(u),new PayRegisters.Decision(ver(u),false,"not tested")))).get("status"));
  // retire with a reason; content is immutable and rows are never deleted
  assertEquals("reason_required",code(()->reg.retireLayout(approver,k(),id(l),new PayRegisters.RetireRequest(ver(act),""))));
  assertEquals("RETIRED",body(ok(reg.retireLayout(approver,k(),id(l),new PayRegisters.RetireRequest(ver(act),"bank changed format")))).get("status"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.bank_file_layouts SET bank_name='X' WHERE id=?",id(l)));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.bank_file_layouts"));
  assertEquals(2L,((Number)reg.listLayouts(reader,null,0,25).get("total")).longValue());
  assertEquals(1L,((Number)reg.listLayouts(reader,"RETIRED",0,25).get("total")).longValue());
  assertEquals(3,((List<?>)reg.getLayout(reader,id(l)).get("history")).size(),"propose, put in use, retire");
  assertEquals(before+5,audits(),"every write audited once, in the same transaction (propose, put in use, propose, refuse, retire)");
  Actor elsewhere=new Actor(k(),cell,k(),reader.grants());
  assertEquals(0L,((Number)reg.listLayouts(elsewhere,null,0,25).get("total")).longValue());
  assertEquals("not_found",code(()->reg.getLayout(elsewhere,id(l))));
 }
 @Test void paymentMethodIsApprovedByAnotherPersonAndFixedOnEachInstruction(){
  PayRegisters reg=new PayRegisters(db);
  Map<String,Object> run=approvedRun("400000","250000");
  UUID s1=admin.queryForObject("SELECT id FROM medicuria_hr.staff WHERE staff_number='S1'",UUID.class);
  UUID s2=admin.queryForObject("SELECT id FROM medicuria_hr.staff WHERE staff_number='S2'",UUID.class);
  Map<String,Object> lay=body(ok(reg.proposeLayout(prep,k(),new PayRegisters.LayoutRequest("Afriland",List.of("STAFF_NUMBER","ACCOUNT","AMOUNT"),"SEMICOLON",true))));
  ok(reg.decideLayout(approver,k(),id(lay),new PayRegisters.Decision(ver(lay),true,null)));
  assertEquals("permission_denied",code(()->reg.requestMethod(prep,k(),s2,new PayRegisters.MethodRequest("CASH",null,null,null))));
  assertEquals("invalid_field",code(()->reg.requestMethod(officer,k(),s2,new PayRegisters.MethodRequest("CHEQUE",null,null,null))));
  assertEquals("invalid_field",code(()->reg.requestMethod(officer,k(),s2,new PayRegisters.MethodRequest("CASH",null,null,id(lay)))));
  Map<String,Object> cash=body(ok(reg.requestMethod(officer,k(),s2,new PayRegisters.MethodRequest("CASH",null,null,null))));
  assertEquals("CASH",cash.get("method"));assertEquals("REQUESTED",cash.get("status"));
  assertEquals("duplicate_record",code(()->reg.requestMethod(officer,k(),s2,new PayRegisters.MethodRequest("MOBILE_MONEY","vault:momo:000000","****0000",null))));
  assertEquals("BANK",admin.queryForObject("SELECT method FROM medicuria_hr.payment_accounts WHERE staff_id=?",String.class,s2),"the current method stays until approved");
  assertEquals("approver_must_be_independent",code(()->staff.decideAccountChange(a(officerId,Perm.CONTRACT_APPROVE),k(),id(cash),new StaffService.Decision(ver(cash),true,null))));
  ok(staff.decideAccountChange(manager,k(),id(cash),new StaffService.Decision(ver(cash),true,null)));
  assertEquals("CASH",admin.queryForObject("SELECT method FROM medicuria_hr.payment_accounts WHERE staff_id=?",String.class,s2));
  Map<String,Object> bank=body(ok(reg.requestMethod(officer,k(),s1,new PayRegisters.MethodRequest("BANK","vault:tok:S1NEW0000","****S1NW",id(lay)))));
  ok(staff.decideAccountChange(manager,k(),id(bank),new StaffService.Decision(ver(bank),true,null)));
  assertEquals(id(lay),admin.queryForObject("SELECT bank_layout_id FROM medicuria_hr.payment_accounts WHERE staff_id=?",UUID.class,s1));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.payment_account_changes SET method='BANK' WHERE id=?",id(cash)),"the requested method is immutable");
  // counts per method; masks only, never the token
  Map<String,Object> methods=reg.listMethods(officer);
  assertFalse(methods.toString().contains("vault:"),"tokens are never returned");
  assertEquals(2,((List<?>)methods.get("items")).size());
  // each instruction takes the method of the account it pays, and keeps it
  ok(payroll.instruct(instructor,k(),id(run),new PayrollService.Transition(ver(run))));
  Map<String,Object> rm=reg.runMethods(exporter,id(run));
  @SuppressWarnings("unchecked") List<Map<String,Object>> ins=(List<Map<String,Object>>)rm.get("instructions");
  assertEquals(Set.of("BANK","CASH"),ins.stream().map(i->(String)i.get("method")).collect(java.util.stream.Collectors.toSet()));
  assertEquals(2,((List<?>)rm.get("totals")).size());
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.payment_instructions SET method='CASH' WHERE method='BANK'"));
  assertEquals("permission_denied",code(()->reg.listMethods(reader)));
  assertEquals("not_found",code(()->reg.runMethods(new Actor(k(),cell,k(),exporter.grants()),id(run))));
 }
 @Test void gradesAreApprovedByAnotherPersonAndAChangeSupersedesTheOldGrade(){
  PayRegisters reg=new PayRegisters(db);
  assertEquals("invalid_amount",code(()->reg.proposeGrade(prep,k(),new PayRegisters.GradeRequest("A1","Nurse","Infirmier","-5","1000",null))));
  Map<String,Object> g=body(ok(reg.proposeGrade(prep,k(),new PayRegisters.GradeRequest("A1","Nurse grade A1","Infirmier A1","150000","5000",null))));
  assertEquals(12,((Number)g.get("maxStep")).intValue(),"the facility setting is stamped on the grade");
  assertEquals("duplicate_record",code(()->reg.proposeGrade(prep,k(),new PayRegisters.GradeRequest("A1","x","x","1","0",null))));
  assertEquals("approver_must_be_independent",code(()->reg.decideGrade(a(prepId,Perm.PAYROLL_APPROVE),k(),id(g),new PayRegisters.Decision(ver(g),true,null))));
  Map<String,Object> ap=body(ok(reg.decideGrade(approver,k(),id(g),new PayRegisters.Decision(ver(g),true,null))));
  @SuppressWarnings("unchecked") List<Map<String,Object>> steps=(List<Map<String,Object>>)reg.getGrade(reader,id(g)).get("steps");
  assertEquals(13,steps.size());
  assertEquals(0,new BigDecimal("210000").compareTo((BigDecimal)steps.get(12).get("monthlyBase")));
  Map<String,Object> ch=body(ok(reg.proposeGradeChange(prep,k(),id(g),new PayRegisters.GradeChange(ver(ap),"160000","5000","2027 grid"))));
  assertEquals("APPROVED",st("pay_grades",id(g)),"the old grade stays in force until the change is approved");
  ok(reg.decideGrade(approver,k(),id(ch),new PayRegisters.Decision(ver(ch),true,null)));
  assertEquals("SUPERSEDED",st("pay_grades",id(g)));
  assertEquals(1,((List<?>)reg.getGrade(reader,id(ch)).get("earlier")).size());
  assertEquals(1L,((Number)reg.listGrades(reader,null,0,25).get("total")).longValue(),"only the grade in force is listed by default");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.pay_grades SET base_amount=1 WHERE id=?",id(ch)));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.pay_grades"));
  assertEquals("permission_denied",code(()->reg.proposeGrade(reader,k(),new PayRegisters.GradeRequest("B1","x","x","1","0",null))));
  assertEquals(0L,((Number)reg.listGrades(new Actor(k(),cell,k(),reader.grants()),null,0,25).get("total")).longValue());
 }

 /** V535: exit and HR-office lists, a person's own letter and data requests, and "Change my account" decided by someone else. */
 @Test void exitListsAndSelfRequestsAreKeptAndDecidedByAnotherPerson(){
  StaffRecordService records=new StaffRecordService(db);
  ProfileService profile=new ProfileService(db);
  UUID s=activeStaff("EX01","500000");
  Actor maker=a(officerId,Perm.STAFF_MANAGE,Perm.STAFF_READ);
  // every new kind is accepted by the service and by the database's kind list
  for(var e:List.of(Map.entry("retirement",Map.of("date","2027-06-30","kind","AGE")),Map.entry("redundancy",Map.of("kind","REDUND","why","Ward closed")),
    Map.entry("clearances",Map.of("desk","STORE")),Map.entry("exit-interviews",Map.of("date","2026-12-30")),Map.entry("letters",Map.of("kind","WORK","for","Bank")),
    Map.entry("data-requests",Map.of("kind","ACCESS","detail","Copy of my file"))))
   assertEquals(1L,ver(body(ok(records.create(maker,k(),new StaffRecordService.RecordRequest(e.getKey(),s,e.getValue()))))),e.getKey());
  Map<String,Object> log=body(ok(records.create(maker,k(),new StaffRecordService.RecordRequest("sync-log",null,Map.of("what","Gate punch","source","GATE")))));
  assertEquals("invalid_field",code(()->records.create(maker,k(),new StaffRecordService.RecordRequest("retirement",null,Map.of("date","2027-06-30","kind","AGE")))));
  // the form of an exit interview sends the main reason and the notes when it is recorded: they are kept, and may be left out
  Map<String,Object> talk=body(ok(records.create(maker,k(),new StaffRecordService.RecordRequest("exit-interviews",s,Map.of("date","2026-12-31")))));
  Map<String,Object> told=body(ok(records.step(manager,k(),id(talk),new StaffRecordService.StepRequest(1,"done",null,Map.of("reason","PAY","notes","Better offer")))));
  assertEquals("DONE",told.get("status"));assertEquals("PAY",((Map<?,?>)told.get("fields")).get("reason"));
  Map<String,Object> red=body(ok(records.create(maker,k(),new StaffRecordService.RecordRequest("redundancy",s,Map.of("kind","REDUND","why","x")))));
  assertEquals("decider_must_be_independent",code(()->records.step(a(officerId,Perm.STAFF_APPROVE),k(),id(red),new StaffRecordService.StepRequest(1,"consult",null,null))));
  ok(records.step(manager,k(),id(red),new StaffRecordService.StepRequest(1,"consult",null,null)));
  assertEquals("invalid_field",code(()->records.step(manager,k(),id(red),new StaffRecordService.StepRequest(2,"authorise",null,null))),"the inspector's authorisation is required");
  ok(records.step(manager,k(),id(log),new StaffRecordService.StepRequest(1,"clash",null,null)));
  assertEquals(1L,((Number)records.list(reader,"sync-log",null,"CONFLICT",0,25).get("total")).longValue());

  // a person's own letter request: the staff member comes from the sign-in link, never from the body
  Actor me=a(k(),Perm.SELF_PROFILE),stranger=a(k(),Perm.SELF_PROFILE);
  var link=body(ok(profile.requestLink(me,k(),new ProfileService.LinkRequest("ex01"))));
  ok(profile.decideLink(manager,k(),id(link),new ProfileService.LinkDecision(1,true,null)));
  assertEquals("staff_record_not_linked",code(()->records.createMine(stranger,k(),new StaffRecordService.RecordRequest("letters",null,Map.of("kind","WORK","for","Embassy")))));
  assertEquals("invalid_kind",code(()->records.createMine(me,k(),new StaffRecordService.RecordRequest("promotions",null,Map.of()))),"only letters and data requests are self-service");
  assertEquals("permission_denied",code(()->records.createMine(reader,k(),new StaffRecordService.RecordRequest("letters",null,Map.of("kind","WORK","for","B")))));
  UUID key=k();
  // a retry sends the same body again (a different body under the same key is an idempotency_collision)
  var myLetter=new StaffRecordService.RecordRequest("letters",UUID.randomUUID(),Map.of("kind","WORK","for","Embassy"));
  Map<String,Object> mine=body(ok(records.createMine(me,key,myLetter)));
  assertEquals(s.toString(),String.valueOf(mine.get("staffId")),"a staff id in the body is ignored");
  assertEquals(id(mine),id(body(ok(records.createMine(me,key,myLetter)))),"a retry replays");
  assertEquals(3,((List<?>)records.listMine(me).get("items")).size(),"own letter plus the letter and data request HR raised about this person");
  assertEquals(0,((List<?>)records.listMine(stranger).get("items")).size());
  assertEquals("decider_must_be_independent",code(()->records.step(a(me.id(),Perm.STAFF_APPROVE),k(),id(mine),new StaffRecordService.StepRequest(1,"approve",null,null))));
  ok(records.step(manager,k(),id(mine),new StaffRecordService.StepRequest(1,"approve",null,null)));
  // a protected report: the person sends it and reads it again; one that Human Resources enters about them stays hidden from them
  Map<String,Object> report=body(ok(records.createMine(me,k(),new StaffRecordService.RecordRequest("protected-reports",null,Map.of("kind","HAR","facts","Said on the ward")))));
  assertEquals("invalid_field",code(()->records.createMine(me,k(),new StaffRecordService.RecordRequest("protected-reports",null,Map.of("kind","HAR","facts","x","outcome","Closed")))),"the answer is not the sender's to write");
  Map<String,Object> about=body(ok(records.create(maker,k(),new StaffRecordService.RecordRequest("protected-reports",s,Map.of("kind","HAR","facts","y")))));
  assertEquals(4,((List<?>)records.listMine(me).get("items")).size());
  assertEquals(id(report),id(records.get(me,id(report))));
  assertEquals("permission_denied",code(()->records.get(me,id(about))));
  assertEquals("permission_denied",code(()->records.get(stranger,id(report))));

  // "Change my account": own request, token never audited, decided by another person only
  assertEquals("staff_record_not_linked",code(()->staff.requestMyPaymentAccount(stranger,k(),new AccountRequest("vault:tok:SELF00001","****0001"))));
  assertEquals("invalid_account",code(()->staff.requestMyPaymentAccount(me,k(),new AccountRequest("1234 5678 9012","****"))));
  Map<String,Object> acc=body(ok(staff.requestMyPaymentAccount(me,k(),new AccountRequest("vault:tok:SELF00001","****0001"))));
  assertEquals(s.toString(),String.valueOf(acc.get("staffId")));
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE details::text LIKE '%SELF00001%'",Long.class),"the token is never audited");
  assertEquals("approver_must_be_independent",code(()->staff.decideAccountChange(a(me.id(),Perm.CONTRACT_APPROVE),k(),id(acc),new StaffService.Decision(1,true,null))));
  ok(staff.decideAccountChange(manager,k(),id(acc),new StaffService.Decision(1,true,null)));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.staff_records WHERE kind='letters'"));
 }

 /** V536: HR edits another person's names and identity card; versioned, history kept, never one's own record; staff_read to see it. */
 @Test void hrEditsIdentityDetailsOfOthersOnlyAndTheyAreVersioned(){
  UUID s=activeStaff("ID01","300000");
  Actor hr=a(officerId,Perm.STAFF_MANAGE,Perm.STAFF_READ);
  long v=ver(staff.get(hr,s));
  assertEquals("invalid_field",code(()->staff.editDetails(hr,k(),s,new StaffService.DetailsRequest(v,null,null,"OTHER",null,null,null,null,null))),"sex is male or female only");
  assertEquals("invalid_field",code(()->staff.editDetails(hr,k(),s,new StaffService.DetailsRequest(v,null,null,null,null,null,null,null,null))),"nothing changed");
  assertEquals("permission_denied",code(()->staff.editDetails(reader,k(),s,new StaffService.DetailsRequest(v,null,null,"FEMALE",null,null,null,null,null))));
  UUID key=k();
  var req=new StaffService.DetailsRequest(v,"Amina",null,"FEMALE",LocalDate.parse("1990-04-02"),"Cameroonian","CNI-123456","MARRIED",null);
  Map<String,Object> out=body(ok(staff.editDetails(hr,key,s,req)));
  assertEquals(v+1,ver(out));
  assertEquals("Amina",out.get("givenName"));
  assertEquals("FEMALE",((Map<?,?>)staff.get(hr,s).get("identity")).get("sex"));
  assertEquals(v+1,ver(body(ok(staff.editDetails(hr,key,s,req)))),"a retry replays");
  assertEquals("stale_version",code(()->staff.editDetails(hr,k(),s,req)));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.staff_detail_edits WHERE staff_id=?",Long.class,s));
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE details::text LIKE '%CNI-123456%'",Long.class),"identity numbers stay out of the audit");
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.staff_detail_edits"));
  // nobody edits their own record through the HR edit
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",officerId,s);
  assertEquals("editor_must_be_independent",code(()->staff.editDetails(hr,k(),s,new StaffService.DetailsRequest(ver(staff.get(hr,s)),null,null,null,null,"Chadian",null,null,null))));
 }

 /** V1542: a hire date that is not known yet is never counted from; HR enters the true one, never on their own file. */
 @Test void aHireDateNotKnownYetGivesNoLeaveFigureUntilHumanResourcesEnterIt(){
  UUID s=activeStaff("HIRE01","1000");
  Actor hr=a(officerId,Perm.STAFF_MANAGE,Perm.STAFF_READ),leave=a(k(),Perm.LEAVE_DECIDE,Perm.LEAVE_READ,Perm.LEAVE_REQUEST);
  UUID annual=id(body(ok(time.createLeaveType(leave,k(),new LeaveTypeRequest("HIREDATE",true,"2.0","30")))));
  assertEquals(true,staff.get(hr,s).get("hireDateKnown"));
  long v=ver(staff.get(hr,s));String first=(String)staff.get(hr,s).get("hireDate");
  assertEquals("permission_denied",code(()->staff.setHireDate(reader,k(),s,new StaffService.HireDateRequest(v,null,false))));
  assertEquals("invalid_field",code(()->staff.setHireDate(hr,k(),s,new StaffService.HireDateRequest(v,null,true))),"a known date is a date");
  UUID key=k();var unknown=new StaffService.HireDateRequest(v,null,false);
  assertEquals(false,body(ok(staff.setHireDate(hr,key,s,unknown))).get("hireDateKnown"));
  assertEquals(v+1,ver(body(ok(staff.setHireDate(hr,key,s,unknown)))),"a retry replays");
  assertEquals("stale_version",code(()->staff.setHireDate(hr,k(),s,unknown)));
  var row=time.balances(leave,s).stream().filter(x->"HIREDATE".equals(x.get("leaveType"))).findFirst().orElseThrow();
  assertEquals(false,row.get("hireDateKnown"));assertNull(row.get("balance"));assertNull(row.get("earned"));
  LocalDate day=LocalDate.parse("2026-12-01");
  assertEquals("hire_date_to_confirm",code(()->time.requestLeave(leave,k(),new LeaveRequestIn(s,annual,day,day))));
  assertEquals("effective_date_conflict",code(()->staff.setHireDate(hr,k(),s,new StaffService.HireDateRequest(v+1,LocalDate.parse("2099-01-01"),true))));
  Map<String,Object> done=body(ok(staff.setHireDate(hr,k(),s,new StaffService.HireDateRequest(v+1,LocalDate.parse("2015-03-02"),true))));
  assertEquals("2015-03-02",done.get("hireDate"));assertEquals(true,done.get("hireDateKnown"));assertNotEquals(first,done.get("hireDate"));
  assertEquals("30",new java.math.BigDecimal((String)time.balances(leave,s).stream().filter(x->"HIREDATE".equals(x.get("leaveType"))).findFirst().orElseThrow().get("earned")).stripTrailingZeros().toPlainString());
  assertEquals(2L,count("SELECT count(*) FROM medicuria_hr.audit_events WHERE action='HIRE_DATE' AND aggregate_id=?",s));
  assertEquals(2L,count("SELECT count(*) FROM medicuria_hr.staff_detail_edits WHERE staff_id=?",s));
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",officerId,s);
  assertEquals("editor_must_be_independent",code(()->staff.setHireDate(hr,k(),s,new StaffService.HireDateRequest(v+2,null,false))));
  // the person's own profile, and the profile human resources read, say whether the date is known
  ProfileService prof=new ProfileService(db);Actor self=a(officerId,Perm.SELF_PROFILE);
  assertEquals(true,((Map<?,?>)prof.myProfile(self).get("employment")).get("hireDateKnown"));
  ok(staff.setHireDate(a(k(),Perm.STAFF_MANAGE,Perm.STAFF_READ),k(),s,new StaffService.HireDateRequest(v+2,null,false)));
  assertEquals(false,((Map<?,?>)prof.myProfile(self).get("employment")).get("hireDateKnown"));
  assertEquals(false,((Map<?,?>)prof.staffProfile(a(k(),Perm.STAFF_READ,Perm.STAFF_PRIVATE_READ),s).get("employment")).get("hireDateKnown"));
 }

 /** 22 December 2026: a colleague's staff_read gives name, number, department and job. Birth date, address, telephone, next of kin and notes are for
  *  Human Resources, for m24:staff_private_read (hospital director) and for the person; each reading of someone else is audited. */
 @Test void privateStaffFieldsAreForHumanResourcesTheDirectorAndThePerson(){
  ProfileService prof=new ProfileService(db);StaffRecordService records=new StaffRecordService(db);
  UUID s=activeStaff("PRV01","1000");
  Actor hr=a(officerId,Perm.STAFF_MANAGE,Perm.STAFF_READ,Perm.STAFF_PRIVATE_READ),itAdmin=a(k(),Perm.STAFF_MANAGE,Perm.STAFF_READ,Perm.CONTRACT_MANAGE),director=a(k(),Perm.STAFF_READ,Perm.STAFF_PRIVATE_READ),nurse=a(k(),Perm.STAFF_READ,Perm.PAYROLL_READ),self=a(k(),Perm.STAFF_READ,Perm.SELF_PROFILE);
  ok(staff.editDetails(hr,k(),s,new StaffService.DetailsRequest(ver(staff.get(hr,s)),null,null,"FEMALE",LocalDate.parse("1990-04-02"),"Cameroonian","CNI-7654321",null,null)));
  ok(prof.saveStaffProfile(hr,k(),s,new ProfileService.ProfileRequest(0,null,null,"+237 699 000 333",null,null,"Rue 9",null,null,null,"Next of kin",null,null,List.of(),List.of())));
  ok(records.create(hr,k(),new StaffRecordService.RecordRequest("note",s,Map.of("note","Confirm the licence"))));
  ok(records.create(hr,k(),new StaffRecordService.RecordRequest("leave-plan",s,Map.of("from","2026-07-01","to","2026-07-10"))));
  java.util.function.LongSupplier reads=()->admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE action='READ_PRIVATE' AND aggregate_id=?",Long.class,s);

  long before=reads.getAsLong();
  Map<String,Object> seen=staff.get(nurse,s);
  assertEquals("PRV01",seen.get("staffNumber"));assertNotNull(seen.get("positionTitle"));
  assertNull(seen.get("identity"));assertEquals(false,seen.get("privateShown"));
  assertTrue(((List<?>)seen.get("changes")).stream().allMatch(c->((Map<?,?>)c).get("reason")==null),"the reason of a change is not for a colleague");
  assertTrue(((List<?>)staff.listChanges(nurse,null,0,100).get("items")).stream().allMatch(c->((Map<?,?>)c).get("reason")==null));
  assertTrue(((List<?>)staff.listChanges(nurse,null,0,100).get("items")).stream().allMatch(c->Boolean.FALSE.equals(((Map<?,?>)c).get("canDecide"))),"no buttons for who may not decide");
  assertEquals("permission_denied",code(()->prof.staffProfile(nurse,s)));
  assertEquals("permission_denied",code(()->records.list(nurse,"note",s,null,0,25)));
  assertEquals("permission_denied",code(()->records.list(nurse,"leave-plan,note",s,null,0,25)));
  assertEquals(1L,((Number)records.list(nurse,null,s,null,0,25).get("total")).longValue(),"the general list leaves the note out");
  assertEquals(before,reads.getAsLong(),"nothing private was read");

  Map<?,?> idn=(Map<?,?>)staff.get(director,s).get("identity");
  assertEquals("1990-04-02",idn.get("birthDate"));
  assertEquals("CNI-7654321",idn.get("idCard"),"the director reads the whole file (owner, 24 December 2026)");
  assertEquals("+237 699 000 333",((Map<?,?>)prof.staffProfile(director,s).get("profile")).get("personalPhone"));
  assertEquals(1L,((Number)records.list(director,"note",s,null,0,25).get("total")).longValue());
  assertEquals(before+3,reads.getAsLong(),"each reading of another person is audited");
  assertEquals("permission_denied",code(()->staff.editDetails(director,k(),s,new StaffService.DetailsRequest(ver(staff.get(hr,s)),"Other",null,null,null,null,null,null,null))),"reading is not changing");
  assertEquals("CNI-7654321",((Map<?,?>)staff.get(hr,s).get("identity")).get("idCard"));
  Map<?,?> forAdmin=(Map<?,?>)staff.get(itAdmin,s).get("identity");
  assertEquals("1990-04-02",forAdmin.get("birthDate"));assertEquals("••••••••321",forAdmin.get("idCard"),"the administrator sees the file, not the whole number");
  assertEquals("invalid_field",code(()->staff.editDetails(itAdmin,k(),s,new StaffService.DetailsRequest(ver(staff.get(hr,s)),null,null,null,null,null,"••••••••321",null,null))),"a masked number never replaces the real one");
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE details::text LIKE '%7654321%' OR details::text LIKE '%000 333%'",Long.class),"no value in the audit");

  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",self.id(),s);
  long own=reads.getAsLong();
  assertEquals("CNI-7654321",((Map<?,?>)staff.get(self,s).get("identity")).get("idCard"),"the person sees their own");
  assertEquals("1990-04-02",((Map<?,?>)prof.myProfile(self).get("identity")).get("birthDate"));
  assertEquals(0L,((Number)records.list(self,"dependants",s,null,0,25).get("total")).longValue(),"their own records stay open to them");
  assertEquals("permission_denied",code(()->records.list(self,"note",s,null,0,25)),"the notes of Human Resources do not");
  assertEquals(own,reads.getAsLong());
 }

 /** 23 December 2026: sex in the staff list, only when asked for, only for readers of the private part of a file, and audited. */
 @Test void theStaffListCarriesTheSexOnlyForThoseWhoReadThePrivatePart(){
  UUID s=activeStaff("SEX01","1000");activeStaff("SEX02","1000");
  Actor hr=a(officerId,Perm.STAFF_MANAGE,Perm.STAFF_READ,Perm.STAFF_PRIVATE_READ),nurse=a(k(),Perm.STAFF_READ,Perm.PAYROLL_READ);
  ok(staff.editDetails(hr,k(),s,new StaffService.DetailsRequest(ver(staff.get(hr,s)),null,null,"FEMALE",null,null,"P-7654321",null,"PASSPORT")));
  assertEquals("invalid_field",code(()->staff.editDetails(hr,k(),s,new StaffService.DetailsRequest(ver(staff.get(hr,s)),null,null,null,null,null,null,null,"OTHER"))));
  long before=count("SELECT count(*) FROM medicuria_hr.audit_events WHERE action='READ_PRIVATE'");
  assertEquals(false,staff.list(hr,null,null,null,0,25).get("sexShown"),"not asked for");
  assertEquals(false,staff.list(nurse,null,null,null,0,25,true).get("sexShown"));
  assertTrue(((List<?>)staff.list(nurse,null,null,null,0,25,true).get("items")).stream().allMatch(x->((Map<?,?>)x).get("sex")==null));
  assertEquals(before,count("SELECT count(*) FROM medicuria_hr.audit_events WHERE action='READ_PRIVATE'"));
  Map<String,Object> page=staff.list(hr,null,null,null,0,25,true);
  assertEquals(true,page.get("sexShown"));
  Map<Object,Object> sex=new HashMap<>();for(Object x:(List<?>)page.get("items"))sex.put(((Map<?,?>)x).get("staffNumber"),((Map<?,?>)x).get("sex"));
  assertEquals("FEMALE",sex.get("SEX01"));assertTrue(sex.containsKey("SEX02"));assertNull(sex.get("SEX02"),"not recorded stays empty");
  assertEquals(before+1,count("SELECT count(*) FROM medicuria_hr.audit_events WHERE action='READ_PRIVATE'"));

  // the identity shown when an account is prepared
  StaffFileReads reads=new StaffFileReads(db);
  Map<String,Object> full=reads.onboardingIdentity(hr,s),end=reads.onboardingIdentity(a(k(),Perm.STAFF_MANAGE,Perm.STAFF_READ),s);
  assertEquals("PASSPORT",full.get("documentType"));assertEquals("P-7654321",full.get("documentNumber"));assertEquals("SEX01",full.get("employmentReference"));
  assertEquals(true,end.get("masked"));assertEquals("••••••321",end.get("documentNumber"));
  assertEquals("permission_denied",code(()->reads.onboardingIdentity(nurse,s)));
  assertEquals(before+3,count("SELECT count(*) FROM medicuria_hr.audit_events WHERE action='READ_PRIVATE'"));
 }

 /** 23 December 2026: the pay part of a staff file, and the latest activity without any value in it. */
 @Test void thePayFileAndTheLatestActivityFollowTheExistingRights(){
  Map<String,Object> run=approvedRun("400000","250005");
  UUID s=admin.queryForObject("SELECT id FROM medicuria_hr.staff WHERE staff_number='S1'",UUID.class);
  StaffFileReads reads=new StaffFileReads(db);StaffRecordService records=new StaffRecordService(db);
  Actor hr=a(k(),Perm.STAFF_MANAGE,Perm.STAFF_APPROVE,Perm.STAFF_READ),itAdmin=a(k(),Perm.STAFF_MANAGE,Perm.STAFF_READ),nurse=a(k(),Perm.STAFF_READ,Perm.PAYROLL_READ),
   desk=a(k(),Perm.STAFF_READ,Perm.PAYROLL_READ,Perm.PAYROLL_PREPARE);
  assertNull(reads.payFile(hr,s).get("registration"),"nothing recorded is empty");
  ok(records.create(hr,k(),new StaffRecordService.RecordRequest("cnps-registration",s,Map.of("cnps","CNPS-998877","niu","NIU-554433"))));
  long before=count("SELECT count(*) FROM medicuria_hr.audit_events WHERE action='READ_PRIVATE' AND aggregate_id=?",s);
  Map<String,Object> mine=reads.payFile(desk,s);
  assertEquals("CNPS-998877",((Map<?,?>)mine.get("registration")).get("cnpsNumber"));assertEquals(false,mine.get("masked"));
  assertEquals(1,((List<?>)mine.get("payslips")).size());
  assertEquals(String.valueOf(run.get("id")),String.valueOf(((Map<?,?>)((List<?>)mine.get("payslips")).getFirst()).get("runId")));
  Map<String,Object> end=reads.payFile(itAdmin,s);
  assertEquals(true,end.get("masked"));assertEquals("•••••••433",((Map<?,?>)end.get("registration")).get("taxNumber"),"only the end of the number");
  assertEquals(false,end.get("payslipsShown"));assertEquals(List.of(),end.get("payslips"));
  assertEquals(before+2,count("SELECT count(*) FROM medicuria_hr.audit_events WHERE action='READ_PRIVATE' AND aggregate_id=?",s));
  assertEquals("permission_denied",code(()->reads.payFile(nurse,s)));
  assertEquals("permission_denied",code(()->reads.payFile(nurse,k())),"a colleague cannot tell a file that does not exist");
  assertEquals("not_found",code(()->reads.payFile(hr,k())));
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",nurse.id(),s);
  assertEquals("NIU-554433",((Map<?,?>)reads.payFile(nurse,s).get("registration")).get("taxNumber"),"the person sees their own");

  ok(records.create(hr,k(),new StaffRecordService.RecordRequest("missions",s,missionFields())));
  List<?> items=(List<?>)reads.activity(hr,50).get("items");
  assertEquals("missions",((Map<?,?>)items.getFirst()).get("kind"));assertEquals("ADDED",((Map<?,?>)items.getFirst()).get("change"));
  assertTrue(items.stream().noneMatch(x->"cnps-registration".equals(((Map<?,?>)x).get("kind"))),"pay records are left out");
  assertEquals(Set.of("id","type","kind","reference","change","at","byName"),new HashSet<>(((Map<?,?>)items.getFirst()).keySet()));
  assertFalse(((List<?>)reads.activity(a(k(),Perm.STAFF_READ,Perm.STAFF_PRIVATE_READ),5).get("items")).isEmpty(),"the director sees what HR sees");
  for(Actor other:List.of(nurse,desk))assertEquals("permission_denied",code(()->reads.activity(other,5)));
  assertEquals("invalid_pagination",code(()->reads.activity(hr,51)));
  assertEquals(List.of(),reads.activity(new Actor(hr.id(),cell,k(),hr.grants()),5).get("items"),"another hospital's activity is not seen");
 }
 private static Map<String,String> missionFields(){
  Map<String,String> f=new HashMap<>();
  for(String r:StaffRecordService.SPECS.get("missions").required()){var o=StaffRecordService.OPTIONS.get("missions|"+r);f.put(r,o!=null?o.iterator().next():"date".equals(StaffRecordService.TYPES.get("missions|"+r))?"2027-01-01":"1");}
  return f;
 }

 /** 22 December 2026, staff file: one person's shifts, clock records, absences and leave with totals of exactly those rows; without a sign-in account too. */
 @Test void staffWorkIsForHumanResourcesTheDirectorTheAdministratorAndThePerson(){
  UUID s=activeStaff("WRK01","1000"),colleague=activeStaff("WRK02","1000");
  Actor itAdmin=a(k(),Perm.STAFF_MANAGE,Perm.STAFF_READ),director=a(k(),Perm.STAFF_READ,Perm.STAFF_PRIVATE_READ),nurse=a(k(),Perm.STAFF_READ,Perm.ROSTER_READ,Perm.LEAVE_READ,Perm.SELF_PROFILE);
  LocalDate mon=LocalDate.parse("2026-11-09"),sun=mon.plusDays(6);
  UUID template=id(body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("WDAY","08:00",480)))));
  UUID roster=id(body(ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,mon,mon.plusDays(1))))));
  for(int i=0;i<2;i++)ok(time.addShift(rosterMgr,k(),roster,new ShiftRequest(template,s,mon.plusDays(i),false)));
  assertEquals(List.of(),time.staffWork(director,s,mon,sun).get("shifts"),"a roster that is not published shows nothing");
  var submitted=body(ok(time.submit(rosterMgr,k(),roster,new TimeService.Transition(1))));
  ok(time.review(rosterRev,k(),roster,new TimeService.Decision(ver(submitted),true,null)));
  clock.now=Instant.parse("2026-11-12T09:00:00Z");
  ok(time.capture(attendance,k(),new AttendanceRequest(s,mon,Instant.parse("2026-11-09T08:12:00Z"),Instant.parse("2026-11-09T16:00:00Z"),"MANUAL",null)));
  ok(new StaffRecordService(db).create(officer,k(),new StaffRecordService.RecordRequest("absences",s,Map.of("date","2026-11-10","kind","ABS"))));

  // DIR-D-20: the same person counted in the figures of the month, by the same rules
  Map<?,?> month=(Map<?,?>)time.staffFigures(a(k(),Perm.ON_DUTY_READ),90).get("attendanceThisMonth");
  assertEquals(true,month.get("recorded"));assertEquals(1L,month.get("lateArrivals"));assertEquals(1L,month.get("lateStaff"));
  assertEquals(0L,month.get("shiftsWithoutClockRecord"),"the absence on file explains the second shift");
  assertEquals(0L,month.get("unjustifiedAbsences"),"nobody decided so yet");assertEquals(1L,month.get("absencesToDecide"));

  set("attendance_late_tolerance_minutes",12);
  assertEquals(0L,((Map<?,?>)time.staffFigures(a(k(),Perm.ON_DUTY_READ),90).get("attendanceThisMonth")).get("lateArrivals"),"12 minutes are within the tolerance");
  set("attendance_late_tolerance_minutes",11);
  assertEquals(1L,((Map<?,?>)time.staffFigures(a(k(),Perm.ON_DUTY_READ),90).get("attendanceThisMonth")).get("lateArrivals"));

  long before=count("SELECT count(*) FROM medicuria_hr.audit_events WHERE action='READ_PRIVATE' AND aggregate_id=?",s);
  for(Actor viewer:List.of(director,itAdmin,officer)){
   Map<String,Object> w=time.staffWork(viewer,s,mon,sun);Map<?,?> totals=(Map<?,?>)w.get("totals");
   assertEquals(false,w.get("accountLinked"));assertNull(w.get("accountRef"));
   assertEquals(2,((List<?>)w.get("shifts")).size());
   assertEquals(12L,((Map<?,?>)((List<?>)w.get("shifts")).getFirst()).get("minutesLate"));
   assertEquals(960L,totals.get("minutesPlanned"));assertEquals(468L,totals.get("minutesWorked"));
   assertEquals(1L,totals.get("lateArrivals"));assertEquals(1L,totals.get("shiftsWithoutClockRecord"));assertEquals(1,totals.get("absencesRecorded"));
  }
  assertEquals(before+3,count("SELECT count(*) FROM medicuria_hr.audit_events WHERE action='READ_PRIVATE' AND aggregate_id=?",s),"each reading is audited");
  assertEquals("permission_denied",code(()->time.staffWork(nurse,s,mon,sun)),"a colleague reads nothing");
  assertEquals("permission_denied",code(()->time.staffWork(nurse,k(),mon,sun)),"and cannot tell a file that does not exist");
  assertEquals("not_found",code(()->time.staffWork(director,k(),mon,sun)));
  assertEquals("invalid_range",code(()->time.staffWork(director,s,mon,mon.plusDays(45))));
  assertEquals("invalid_range",code(()->time.staffWork(director,s,null,mon)));
  assertEquals("NO_ERROR",code(()->time.balances(itAdmin,s)));
  assertEquals("NO_ERROR",code(()->time.listLeave(itAdmin,s,null,0,25)));
  assertEquals("permission_denied",code(()->time.listLeave(itAdmin,null,null,0,25)),"one person, not the whole list");
  // the person reads their own, not a colleague's, and that is not audited as reading somebody else
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",nurse.id(),s);
  assertEquals(true,time.staffWork(nurse,s,mon,sun).get("accountLinked"));
  assertEquals("permission_denied",code(()->time.staffWork(nurse,colleague,mon,sun)));
  assertEquals(before+3,count("SELECT count(*) FROM medicuria_hr.audit_events WHERE action='READ_PRIVATE' AND aggregate_id=?",s));
 }

 /** 22 December 2026: m24:payroll_read alone (the nurse job) reads the own pay; colleagues' pay needs a payroll, HR or director right. */
 @Test void payrollReadAloneShowsOnlyTheOwnPay(){
  StaffRecordService records=new StaffRecordService(db);PayRegisterService regs=new PayRegisterService(db);PayCatalogService cat=new PayCatalogService(db);PayRegisters reg=new PayRegisters(db);
  UUID colleague=activeStaff("PAY01","300000"),mine=activeStaff("PAY02","300000");
  Actor nurse=a(k(),Perm.STAFF_READ,Perm.PAYROLL_READ,Perm.LEAVE_READ,Perm.LEAVE_REQUEST),billing=a(k(),Perm.PAYROLL_READ,Perm.RECONCILE),
   officerPay=a(k(),Perm.PAYROLL_READ,Perm.COMP_READ,Perm.PAYROLL_PREPARE,Perm.STAFF_READ),director=a(k(),Perm.PAYROLL_READ,Perm.COMP_READ,Perm.PAYROLL_APPROVE,Perm.STAFF_READ,Perm.STAFF_PRIVATE_READ);
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",nurse.id(),mine);
  LocalDate month=LocalDate.parse("2026-08-01");
  var other=body(ok(regs.requestAdvance(prep,k(),new PayRegisterService.AdvanceRequest(colleague,"ADVANCE","100000","40000",month,null,"school fees"))));
  var own=body(ok(regs.requestAdvance(prep,k(),new PayRegisterService.AdvanceRequest(mine,"ADVANCE","50000","25000",month,null,"school fees"))));
  for(UUID s:List.of(colleague,mine))ok(records.create(officer,k(),new StaffRecordService.RecordRequest("premiums",s,Map.of("kind","NIGHT","amount","15000","from","2026-08-01"))));

  // the nurse: nothing of a colleague, everything of their own
  UUID none=k();
  for(org.junit.jupiter.api.function.Executable read:List.<org.junit.jupiter.api.function.Executable>of(()->payroll.listRuns(nurse,null,0,25),()->payroll.getRun(nurse,none),()->payroll.listPayments(nurse,null),
    ()->payroll.listInstructions(nurse,none),()->payroll.listAdjustments(nurse,none),()->payroll.getReconciliation(nurse,none),()->reg.runMethods(nurse,none),()->cat.reportSummary(nurse,12),()->cat.journal(nurse,none),
    ()->cat.declarationReturn(nurse,none,"CNPS"),()->cat.listDeclarations(nurse,null,0,25),()->reg.gradeAssignments(nurse,colleague),
    ()->records.list(nurse,"premiums",colleague,null,0,25),()->records.list(nurse,"promotions,bonuses",null,null,0,25)))
   assertEquals("permission_denied",assertThrows(Violation.class,read).code());
  assertEquals("not_found",code(()->regs.getAdvance(nurse,id(other))));
  assertEquals(id(own),regs.getAdvance(nurse,id(own)).get("id"));
  assertEquals(List.of(id(own)),((List<?>)regs.listAdvances(nurse,null,null,0,25).get("items")).stream().map(x->((Map<?,?>)x).get("id")).toList());
  assertEquals(0L,((Number)regs.listAdvances(nurse,colleague,null,0,25).get("total")).longValue());
  assertEquals(0L,((Number)regs.listPartMonth(nurse,colleague,null,0,25).get("total")).longValue());
  assertEquals(0L,((Number)regs.listSettlements(nurse,colleague,null,0,25).get("total")).longValue());
  assertEquals(1L,((Number)records.list(nurse,"premiums",mine,null,0,25).get("total")).longValue());
  assertEquals(0L,((Number)records.list(nurse,null,colleague,null,0,25).get("total")).longValue(),"a general list leaves pay out");
  assertNotNull(reg.gradeAssignments(nurse,mine).get("items"));

  // every payroll job, billing and the director keep reading
  for(Actor desk:List.of(billing,officerPay,director)){
   assertNotNull(payroll.listRuns(desk,null,0,25).get("items"));assertNotNull(payroll.listPayments(desk,null).get("items"));assertNotNull(cat.reportSummary(desk,12));
   assertEquals(1L,((Number)regs.listAdvances(desk,colleague,null,0,25).get("total")).longValue());
  }
  for(Actor desk:List.of(officerPay,director))assertEquals(1L,((Number)records.list(desk,"premiums,medical-cover",colleague,null,0,25).get("total")).longValue());
 }

 /** Owner decision 2026-12-19: with hr_occupational_health_visible_to_hr at its default (1), staff_read sees occupational-health
  *  entries and each read is audited; writing them still needs confidential_read; at 0 the old rule applies. */
 @Test void hrSeesOccupationalHealthByDefaultAndEveryReadIsAudited(){
  StaffRecordService records=new StaffRecordService(db);
  FacilitySettings fs=new FacilitySettings(db);
  fs.change(a(k(),Perm.RULES_MANAGE,Perm.ROSTER_READ),k(),"hr_occupational_health_visible_to_hr",new FacilitySettings.Change(1,settingVersion("hr_occupational_health_visible_to_hr"),"Test: owner default"));
  UUID s=activeStaff("OH01","300000");
  Actor health=a(k(),Perm.STAFF_MANAGE,Perm.CONFIDENTIAL_READ,Perm.STAFF_READ);
  ok(records.create(health,k(),new StaffRecordService.RecordRequest("exposures",s,Map.of("date","2026-06-03","what","Needlestick"))));
  long before=admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE action='READ_CONFIDENTIAL'",Long.class);
  Actor hrReader=a(k(),Perm.STAFF_APPROVE,Perm.STAFF_READ);
  assertEquals("permission_denied",code(()->records.list(reader,"exposures",s,null,0,25)),"a colleague's staff_read is not Human Resources");
  assertEquals(1L,((Number)records.list(hrReader,"exposures",s,null,0,25).get("total")).longValue(),"Human Resources sees it");
  assertEquals(before+1,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE action='READ_CONFIDENTIAL'",Long.class),"the read is audited");
  Actor hrClerk=a(k(),Perm.STAFF_MANAGE,Perm.STAFF_READ);
  assertEquals("permission_denied",code(()->records.create(hrClerk,k(),new StaffRecordService.RecordRequest("exposures",s,Map.of("date","2026-06-04","what","Splash")))),"seeing is not recording");
  Actor admin2=a(k(),Perm.RULES_MANAGE,Perm.ROSTER_READ);
  ok(fs.change(admin2,k(),"hr_occupational_health_visible_to_hr",new FacilitySettings.Change(0,settingVersion("hr_occupational_health_visible_to_hr"),"Health service keeps its notes")));
  assertEquals("permission_denied",code(()->records.list(hrReader,"exposures",s,null,0,25)));
  // Whoever would read the files after the change does not open them; somebody who gains nothing does. Closing them is open to all who change settings.
  for(String right:List.of(Perm.STAFF_MANAGE,Perm.STAFF_APPROVE)){
   Actor gains=a(k(),Perm.SETTINGS_MANAGE,right);
   assertEquals("own_access_forbidden",code(()->fs.change(gains,k(),"hr_occupational_health_visible_to_hr",new FacilitySettings.Change(1,settingVersion("hr_occupational_health_visible_to_hr"),"Test: opens it for oneself"))),right);
  }
  ok(fs.change(a(k(),Perm.SETTINGS_MANAGE),k(),"hr_occupational_health_visible_to_hr",new FacilitySettings.Change(1,settingVersion("hr_occupational_health_visible_to_hr"),"Test: opened by somebody who gains nothing")));
  ok(fs.change(a(k(),Perm.SETTINGS_MANAGE,Perm.STAFF_MANAGE),k(),"hr_occupational_health_visible_to_hr",new FacilitySettings.Change(0,settingVersion("hr_occupational_health_visible_to_hr"),"Test: closed again")));
 }

 /** V1555: the hospital chooses who treats blood exposure reports. Shipped: the medical director. Never one's own, never another occupational-health record. */
 @Test void theChosenJobTreatsBloodExposuresAndNobodyChoosesThemselves(){
  StaffRecordService records=new StaffRecordService(db);FacilitySettings fs=new FacilitySettings(db);
  Actor medical=a(k(),Perm.EXPOSURE_TREAT,Perm.ROSTER_READ),hr=a(k(),Perm.STAFF_APPROVE,Perm.STAFF_READ),director=a(k(),Perm.STAFF_READ,Perm.STAFF_PRIVATE_READ,Perm.RECRUITMENT_DECIDE);
  UUID me=k();UUID mine=activeStaff("EXP01","400000");admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",me,mine);
  Map<String,Object> report=body(ok(records.createMine(a(me,Perm.SELF_PROFILE),k(),new StaffRecordService.RecordRequest("exposures",null,Map.of("date","2026-08-03","what","Splash to eye")))));
  UUID id=UUID.fromString(String.valueOf(report.get("id")));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.decision_notices WHERE recipient_job='JOB_MEDICAL_DIRECTOR' AND link LIKE ?",Long.class,"%"+id));
  long read=admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE action='READ_CONFIDENTIAL'",Long.class);
  assertEquals(1L,((Number)records.list(medical,"exposures",mine,null,0,25).get("total")).longValue());
  assertEquals(read+1,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE action='READ_CONFIDENTIAL'",Long.class),"every reading is recorded");
  for(String other:List.of("medical","dosimetry","accidents","note"))assertEquals("permission_denied",code(()->records.list(medical,other,mine,null,0,25)),other);
  assertEquals("permission_denied",code(()->records.list(director,"exposures",mine,null,0,25)));
  assertEquals("permission_denied",code(()->records.step(hr,k(),id,new StaffRecordService.StepRequest(1,"pep",null,Map.of("plan","Synthetic plan")))),"Human Resources was not chosen");
  ok(records.step(medical,k(),id,new StaffRecordService.StepRequest(1,"pep",null,Map.of("plan","Synthetic plan"))));
  // the person exposed never treats their own report, whatever they hold
  assertEquals("decider_must_be_independent",code(()->records.step(a(me,Perm.EXPOSURE_TREAT),k(),id,new StaffRecordService.StepRequest(2,"follow",null,null))));
  // the change: two people, neither of whom gains from it
  Actor one=a(k(),Perm.RULES_MANAGE,Perm.ROSTER_READ),two=a(k(),Perm.RULES_MANAGE,Perm.ROSTER_READ),gains=a(k(),Perm.ROSTER_READ,Perm.STAFF_APPROVE);
  var change=new FacilitySettings.Change("HR",0L,"Test: the hospital has no medical director");
  assertEquals("own_access_forbidden",code(()->fs.change(gains,k(),"exposure_report_reader",change)));
  assertEquals(202,fs.change(one,k(),"exposure_report_reader",change).status());
  UUID proposal=admin.queryForObject("SELECT proposal_id FROM medicuria_hr.facility_setting_proposals WHERE setting_key='exposure_report_reader' AND status='PROPOSED'",UUID.class);
  var yes=new FacilitySettings.Decision(proposal,"APPROVE",null);
  assertEquals("approver_must_be_independent",code(()->fs.decide(one,k(),"exposure_report_reader",yes)));
  assertEquals("own_access_forbidden",code(()->fs.decide(gains,k(),"exposure_report_reader",yes)));
  ok(fs.decide(two,k(),"exposure_report_reader",yes));
  assertEquals("permission_denied",code(()->records.list(medical,"exposures",mine,null,0,25)));
  // the database itself no longer shows the report to the job that is not chosen
  assertEquals(0L,db.scoped(medical,()->db.jdbc.queryForObject("SELECT count(*) FROM medicuria_hr.staff_records WHERE kind='exposures'",Long.class)));
  ok(records.step(hr,k(),id,new StaffRecordService.StepRequest(2,"follow",null,null)));
 }

 /** V736: a printed card's signed token verifies while the card is current; reissue and revoke stop old cards; nothing leaks. */
 @Test void staffCardVerifiesOnlyWhileCurrent(){
  CardService cards=new CardService(db,"synthetic-card-signing-key-only-for-tests-0123456789");
  CardService other=new CardService(db,"another-installation-key-for-tests-9876543210abcdef");
  UUID staffId=activeStaff("CARD01","1000");
  Actor self=a(k(),Perm.SELF_PROFILE);
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",self.id(),staffId);
  assertEquals("NOT_ISSUED",cards.mine(self).get("status"));
  assertEquals("NOT_ISSUED",cards.of(officer,staffId).get("status"));
  assertEquals("permission_denied",code(()->cards.of(reader,staffId)));
  // nobody issues a card to themselves, also with the right to issue
  Actor ownOfficer=new Actor(self.id(),officer.cell(),officer.facility(),officer.grants());
  assertEquals("decider_must_be_independent",code(()->cards.issue(ownOfficer,k(),staffId)));
  assertEquals("NOT_ISSUED",cards.of(officer,staffId).get("status"));
  assertEquals("permission_denied",code(()->cards.issue(reader,k(),staffId)));
  UUID cmd=k();
  String first=(String)body(ok(cards.issue(officer,cmd,staffId))).get("token");
  assertEquals(first,body(ok(cards.issue(officer,cmd,staffId))).get("token"),"a retry returns the same card, not a new revision");
  assertEquals(first,cards.mine(self).get("token"));
  assertEquals(first,cards.of(officer,staffId).get("token"));
  Actor lister=new Actor(officer.id(),officer.cell(),officer.facility(),Set.of(Perm.STAFF_READ));
  @SuppressWarnings("unchecked") List<Map<String,Object>> lines=(List<Map<String,Object>>)staff.listBadges(lister,"ISSUED",0,100).get("items");
  Map<String,Object> line=lines.stream().filter(x->staffId.toString().equals(String.valueOf(x.get("staffId")))).findFirst().orElseThrow();
  assertEquals("ACTIVE",line.get("cardStatus"));
  assertEquals(false,line.get("active"),"a card is not a gate badge");
  var v=cards.verify(first);
  assertEquals(true,v.get("valid"));
  assertEquals("CARD01",v.get("staffNumber"));
  assertEquals("Nurse",v.get("jobTitle"));
  assertFalse(v.containsKey("salary"));
  assertEquals(false,other.verify(first).get("valid"),"another installation's key does not verify this card");
  assertEquals(false,cards.verify(first.substring(0,first.length()-2)+"AA").get("valid"));
  assertEquals(false,cards.verify("not-a-card").get("valid"));
  String second=(String)body(ok(cards.issue(officer,k(),staffId))).get("token");
  assertEquals(false,cards.verify(first).get("valid"),"a reissued card stops the earlier one");
  assertEquals(true,cards.verify(second).get("valid"));
  ok(cards.revoke(officer,k(),staffId));
  assertEquals(false,cards.verify(second).get("valid"));
  assertEquals("REVOKED",cards.mine(self).get("status"));
  assertEquals("REVOKED",cards.of(officer,staffId).get("status"));
  assertNull(cards.of(officer,staffId).get("token"),"a stopped card is not printed");
  assertEquals("not_found",code(()->cards.revoke(officer,k(),staffId)));
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.staff_cards WHERE staff_id=?",staffId));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE aggregate_type='STAFF_CARD' AND action='REVOKE' AND aggregate_id=?",Long.class,staffId));
  assertEquals("card_signing_not_configured",code(()->new CardService(db,"").verify(second)));
 }

 /** V737: a person's grade and step is proposed by one person and approved by another; nobody does either for themselves;
  *  approval supersedes the earlier grade in the same transaction; nothing is edited or deleted. */
 @Test void gradeAssignmentIsMakerCheckerAndNeverSelf(){
  PayRegisters reg=new PayRegisters(db);
  Map<String,Object> g=body(ok(reg.proposeGrade(prep,k(),new PayRegisters.GradeRequest("GA1","Grade GA1","Grade GA1","100000","2000",null))));
  ok(reg.decideGrade(approver,k(),id(g),new PayRegisters.Decision(ver(g),true,null)));
  UUID s=activeStaff("GA01","100000");
  LocalDate from=LocalDate.parse("2027-01-01");
  assertEquals("invalid_field",code(()->reg.proposeGradeAssignment(prep,k(),s,new PayRegisters.GradeAssignmentRequest(null,1,from,null)))); // a grade is required; reason and date are optional (the drawn form has neither)
  assertEquals("invalid_field",code(()->reg.proposeGradeAssignment(prep,k(),s,new PayRegisters.GradeAssignmentRequest(id(g),99,from,"Promotion"))));
  assertEquals("permission_denied",code(()->reg.proposeGradeAssignment(reader,k(),s,new PayRegisters.GradeAssignmentRequest(id(g),1,from,"Promotion"))));
  UUID cmd=k();
  Map<String,Object> p1=body(ok(reg.proposeGradeAssignment(prep,cmd,s,new PayRegisters.GradeAssignmentRequest(id(g),2,from,"Appointment"))));
  assertEquals(id(p1),id(body(ok(reg.proposeGradeAssignment(prep,cmd,s,new PayRegisters.GradeAssignmentRequest(id(g),2,from,"Appointment"))))),"a retry makes no duplicate");
  assertEquals(0,new BigDecimal("104000").compareTo((BigDecimal)p1.get("monthlyBase")));
  assertEquals("duplicate_record",code(()->reg.proposeGradeAssignment(prep,k(),s,new PayRegisters.GradeAssignmentRequest(id(g),3,from,"Again"))));
  assertEquals("approver_must_be_independent",code(()->reg.decideGradeAssignment(a(prepId,Perm.PAYROLL_APPROVE),k(),id(p1),new PayRegisters.Decision(ver(p1),true,null))));
  // the person themselves may not approve their own grade
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",approverId,s);
  assertEquals("approver_must_be_independent",code(()->reg.decideGradeAssignment(approver,k(),id(p1),new PayRegisters.Decision(ver(p1),true,null))));
  admin.update("UPDATE medicuria_hr.staff SET user_ref=NULL WHERE id=?",s);
  Actor approver2=a(k(),Perm.PAYROLL_APPROVE,Perm.PAYROLL_READ);
  ok(reg.decideGradeAssignment(approver2,k(),id(p1),new PayRegisters.Decision(ver(p1),true,null)));
  Map<String,Object> p2=body(ok(reg.proposeGradeAssignment(prep,k(),s,new PayRegisters.GradeAssignmentRequest(id(g),3,from.plusYears(1),"Step increase"))));
  assertEquals("APPROVED",st("staff_grade_assignments",id(p1)),"the old grade stays until the change is approved");
  ok(reg.decideGradeAssignment(approver2,k(),id(p2),new PayRegisters.Decision(ver(p2),true,null)));
  assertEquals("SUPERSEDED",st("staff_grade_assignments",id(p1)));
  assertEquals("permission_denied",code(()->reg.gradeAssignments(reader,s)),"the monthly base of a colleague");
  Map<String,Object> list=reg.gradeAssignments(prep,s);
  assertEquals(id(p2),((Map<?,?>)list.get("current")).get("id"));
  assertEquals(2,((List<?>)list.get("items")).size());
  // the proposer may not propose for themselves
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",prepId,s);
  assertEquals("editor_must_be_independent",code(()->reg.proposeGradeAssignment(prep,k(),s,new PayRegisters.GradeAssignmentRequest(id(g),4,from,"Self"))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.staff_grade_assignments SET step=9 WHERE id=?",id(p2)));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.staff_grade_assignments"));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE aggregate_type='GRADE_ASSIGNMENT' AND action='SUPERSEDE'",Long.class));
  assertEquals("not_found",code(()->reg.gradeAssignments(new Actor(k(),cell,k(),prep.grants()),s)));
 }

 /** Owner decision 2026-12-19: HR edits another person's contact details; versioned, retry-safe, never one's own record, no values in the audit. */
 @Test void hrEditsAnotherPersonsContactDetails(){
  ProfileService prof=new ProfileService(db);
  UUID s=activeStaff("CT01","1000");
  Actor hr=a(officerId,Perm.STAFF_MANAGE,Perm.STAFF_READ);
  var r=new ProfileService.ProfileRequest(0,null,null,"+237 699 000 111",null,"amina@example.org","Rue 1",null,null,null,"Next of kin",null,null,List.of(),List.of());
  assertEquals("permission_denied",code(()->prof.saveStaffProfile(reader,k(),s,r)));
  assertEquals("invalid_profile",code(()->prof.saveStaffProfile(hr,k(),s,new ProfileService.ProfileRequest(0,null,null,"not a phone",null,null,null,null,null,null,null,null,null,List.of(),List.of()))));
  UUID cmd=k();
  Map<String,Object> out=body(ok(prof.saveStaffProfile(hr,cmd,s,r)));
  assertEquals(1L,((Number)out.get("version")).longValue());
  assertEquals(1L,((Number)body(ok(prof.saveStaffProfile(hr,cmd,s,r))).get("version")).longValue(),"a retry replays");
  assertEquals("stale_version",code(()->prof.saveStaffProfile(hr,k(),s,r)));
  assertEquals("+237 699 000 111",((Map<?,?>)prof.staffProfile(hr,s).get("profile")).get("personalPhone"));
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE details::text LIKE '%699 000%'",Long.class),"no personal values in the audit");
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE aggregate_type='PROFILE_BY_HR' AND aggregate_id=?",Long.class,s));
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",officerId,s);
  assertEquals("editor_must_be_independent",code(()->prof.saveStaffProfile(hr,k(),s,new ProfileService.ProfileRequest(1,null,null,"+237 699 000 222",null,null,null,null,null,null,null,null,null,List.of(),List.of()))));
 }

 /** V738 (drawing 22): a person chooses only their own facility, own job and a shift of this facility; each choice is a new, audited row. */
 @Test void workspaceChoiceOnlyOffersWhatThePersonMayChoose(){
  ProfileService prof=new ProfileService(db);
  UUID s=activeStaff("WS01","1000");
  Actor self=a(k(),Perm.SELF_PROFILE);
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",self.id(),s);
  UUID tpl=k();
  admin.update("INSERT INTO medicuria_hr.shift_templates(id,cell_id,facility_id,code,start_time,duration_minutes) VALUES (?,?,?,'MORNING','07:30',480)",tpl,cell,facility);
  Map<String,Object> o=prof.myWorkspace(self);
  assertEquals(1,((List<?>)o.get("jobs")).size());
  assertNull(o.get("current"));
  UUID pos=(UUID)((Map<?,?>)((List<?>)o.get("jobs")).getFirst()).get("id");
  assertEquals("invalid_field",code(()->prof.chooseWorkspace(self,k(),new ProfileService.WorkspaceChoice(k(),pos,tpl))),"another facility is refused");
  assertEquals("invalid_field",code(()->prof.chooseWorkspace(self,k(),new ProfileService.WorkspaceChoice(facility,k(),tpl))),"another job is refused");
  UUID cmd=k();
  UUID first=id(body(ok(prof.chooseWorkspace(self,cmd,new ProfileService.WorkspaceChoice(facility,pos,tpl)))));
  assertEquals(first,id(body(ok(prof.chooseWorkspace(self,cmd,new ProfileService.WorkspaceChoice(facility,pos,tpl))))),"a retry makes no duplicate");
  assertEquals(tpl,((Map<?,?>)prof.myWorkspace(self).get("current")).get("shiftTemplateId"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.staff_workspace_choices"));
  assertEquals("staff_record_not_linked",code(()->prof.myWorkspace(a(k(),Perm.SELF_PROFILE))));
 }
 /** V761 (drawing 11): allowance types, overtime rates and declarations are decided by a second person, retried without duplicates, never deleted. */
 @Test void payCatalogueAndDeclarationsNeedASecondPerson(){
  PayCatalogService cat=new PayCatalogService(db);
  Actor maker=a(k(),Perm.RULES_MANAGE,Perm.RULES_APPROVE,Perm.PAYROLL_READ,Perm.PAYROLL_PREPARE,Perm.PAYROLL_APPROVE);
  Actor checker=a(k(),Perm.RULES_APPROVE,Perm.PAYROLL_READ,Perm.PAYROLL_APPROVE);
  UUID cmd=k();
  PayCatalogService.AllowanceTypeRequest req=new PayCatalogService.AllowanceTypeRequest("night","Night cover","Garde de nuit","15000",true,"Hospital list");
  Map<String,Object> at=body(ok(cat.proposeAllowanceType(maker,cmd,req)));
  assertEquals(id(at),id(body(ok(cat.proposeAllowanceType(maker,cmd,req)))),"a retry makes no duplicate");
  assertEquals("NIGHT",at.get("code"));
  assertEquals("decider_must_be_independent",code(()->cat.decideAllowanceType(maker,k(),id(at),new PayCatalogService.CatalogueDecision(1,"APPROVE",null))));
  Map<String,Object> ap=body(ok(cat.decideAllowanceType(checker,k(),id(at),new PayCatalogService.CatalogueDecision(1,"APPROVE",null))));
  assertEquals("APPROVED",ap.get("status"));
  assertEquals("15000",ap.get("usualAmount"));
  assertEquals("invalid_transition",code(()->cat.decideAllowanceType(checker,k(),id(at),new PayCatalogService.CatalogueDecision(2,"APPROVE",null))));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.allowance_types"));

  Map<String,Object> ot=body(ok(cat.proposeOvertimeRate(maker,k(),new PayCatalogService.OvertimeRateRequest("SUNDAY","Sunday","Dimanche","50","Labour code sample",null))));
  assertEquals("invalid_field",code(()->cat.proposeOvertimeRate(maker,k(),new PayCatalogService.OvertimeRateRequest("X","Bad","Mauvais","900","r",null))));
  assertEquals("REJECTED",body(ok(cat.decideOvertimeRate(checker,k(),id(ot),new PayCatalogService.CatalogueDecision(1,"REJECT","Not ours")))).get("status"));
  assertEquals(1L,((Number)cat.listOvertimeRates(checker,"REJECTED",0,10).get("total")).longValue());

  // default (declaration_filing_two_person = 0, as drawn): one person, one step
  Map<String,Object> d=body(ok(cat.prepareDeclaration(maker,k(),new PayCatalogService.DeclarationRequest("cnps",LocalDate.parse("2026-11-15"),"125000","XAF",null,null,"RCPT-1"))));
  assertEquals("2026-11-01",String.valueOf(d.get("payMonth")));
  assertEquals(Boolean.TRUE,d.get("singlePersonAllowed"));
  assertEquals("FILED",d.get("status"));
  assertEquals("duplicate_record",code(()->cat.prepareDeclaration(maker,k(),new PayCatalogService.DeclarationRequest("CNPS",LocalDate.parse("2026-11-01"),"1","XAF",null,null,null))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.statutory_declarations SET amount=1"));
  assertEquals(2L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE aggregate_type='DECLARATION' AND aggregate_id=?",Long.class,id(d)));
  // switched on: a second person records the receipt; the preparer is refused
  admin.update("INSERT INTO medicuria_hr.facility_settings(cell_id,facility_id,setting_key,value,version,updated_by) VALUES (?,?,'declaration_filing_two_person','1'::jsonb,1,?)",cell,facility,maker.id());
  assertEquals("decider_must_be_independent",code(()->cat.prepareDeclaration(maker,k(),new PayCatalogService.DeclarationRequest("TAX",LocalDate.parse("2026-11-01"),"9000","XAF",null,null,"RCPT-2"))));
  Map<String,Object> tx=body(ok(cat.prepareDeclaration(maker,k(),new PayCatalogService.DeclarationRequest("TAX",LocalDate.parse("2026-11-01"),"9000","XAF",null,null,null))));
  assertEquals(Boolean.FALSE,tx.get("singlePersonAllowed"));
  assertEquals("decider_must_be_independent",code(()->cat.fileDeclaration(maker,k(),id(tx),new PayCatalogService.FilingRequest(1,true,"RCPT-2",null))));
  assertEquals("invalid_field",code(()->cat.fileDeclaration(checker,k(),id(tx),new PayCatalogService.FilingRequest(1,true,null,null))));
  assertEquals("FILED",body(ok(cat.fileDeclaration(checker,k(),id(tx),new PayCatalogService.FilingRequest(1,true,"RCPT-2",null)))).get("status"));
  Map<String,Object> rep=cat.reportSummary(checker,6);
  assertTrue(rep.containsKey("byDepartment")&&rep.containsKey("byMonth")&&rep.containsKey("paymentMethods")&&rep.containsKey("costSplit"));
  assertEquals("permission_denied",code(()->cat.reportSummary(a(k(),Perm.SELF_PROFILE),6)));
 }

 /** V739: every remaining drawn HR list of 9-hr.html is a staff-records kind: it saves with its drawn required fields, its first drawn
  *  step is taken by another person only, and the row stays append-only. */
 @Test void remainingDrawnHrListsSaveAndStepWithASecondPerson(){
  StaffRecordService records=new StaffRecordService(db);
  Actor maker=a(officerId,Perm.STAFF_MANAGE,Perm.STAFF_APPROVE,Perm.STAFF_READ);
  UUID s=activeStaff("RL01","1000");
  List<String> kinds=List.of("vacancies","applications","training","appraisals","discipline","grievances","establishment","workforce-plan","job-descriptions","adverts","interviews","preemployment","offers","externals","cnps-registration","payment-issues","journals","cnps-declarations","tax-declarations","annual-returns","claims","medical-cover","attachments","bonuses","housing","transport","meals","training-plan","mandatory","bonds","improvement-plans","protected-reports","delegate-meetings","revocations","keys","assets","deaths","reminders","hr-rules","audit-reviews","imports");
  for(String kind:kinds){
   var spec=StaffRecordService.SPECS.get(kind);
   assertNotNull(spec,kind);
   Map<String,String> f=new HashMap<>();for(String r:spec.required())f.put(r,StaffRecordService.OPTIONS.containsKey(kind+"|"+r)?StaffRecordService.OPTIONS.get(kind+"|"+r).iterator().next():"date".equals(StaffRecordService.TYPES.get(kind+"|"+r))?"2027-01-01":"1");
   UUID staffId=spec.fields().isEmpty()||!List.of("vacancies","applications","establishment","workforce-plan","job-descriptions","adverts","interviews","preemployment","offers","externals","journals","cnps-declarations","tax-declarations","annual-returns","bonuses","training-plan","delegate-meetings","hr-rules","audit-reviews","imports").contains(kind)?s:null;
   Map<String,Object> r=body(ok(records.create(maker,k(),new StaffRecordService.RecordRequest(kind,staffId,f))));
   assertEquals(spec.start(),r.get("status"),kind);
   var step=spec.steps().stream().filter(x->x.from().contains(spec.start())).findFirst().orElse(null);
   if(step==null)continue;
   Map<String,String> in=new HashMap<>();for(String i:step.inputs())in.put(i,StaffRecordService.OPTIONS.containsKey(kind+"|"+i)?StaffRecordService.OPTIONS.get(kind+"|"+i).iterator().next():"date".equals(StaffRecordService.TYPES.get(kind+"|"+i))?"2027-01-01":"1");
   assertEquals("decider_must_be_independent",code(()->records.step(maker,k(),id(r),new StaffRecordService.StepRequest(1,step.action(),"n",in))),kind);
   assertEquals(step.to(),body(ok(records.step(deciding(manager),k(),id(r),new StaffRecordService.StepRequest(1,step.action(),"n",in)))).get("status"),kind);
  }
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.staff_records WHERE kind='vacancies'"));
  // drawn types are checked: a date must be a date, an amount a number, a drawn list only its codes
  assertEquals("invalid_field",code(()->records.create(maker,k(),new StaffRecordService.RecordRequest("bonuses",null,Map.of("kind","x","dept","x","amount","a lot","date","tomorrow")))));
  assertTrue(StaffRecordService.valid("vacancies|closes","2027-02-01"));
  assertFalse(StaffRecordService.valid("vacancies|closes","next week"));
  assertFalse(StaffRecordService.valid("vacancies|count","two"));
 }
 // ---------------------------------------------------------------- drawing 20 staff phone: withdraw my leave, card lost and clock correction (V1161)
 @Test void staffWithdrawOnlyTheirOwnOpenLeaveOnceAndHrDecidesSelfRequestsIndependently(){
  Map<String,Object> lt=body(ok(time.createLeaveType(manager,k(),new LeaveTypeRequest("UNPAID",false,"0","0"))));
  UUID me=UUID.randomUUID(),other=UUID.randomUUID();
  UUID mine=activeStaff("SW201","300000"),theirs=activeStaff("SW202","300000");
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",me,mine);
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",other,theirs);
  Actor self=a(me,Perm.SELF_PROFILE),stranger=a(other,Perm.SELF_PROFILE);
  Map<String,Object> req=body(ok(time.requestMyLeave(self,k(),new TimeService.SelfLeaveIn(id(lt),LocalDate.parse("2026-12-01"),LocalDate.parse("2026-12-03"),"Family event",null))));
  assertEquals("Family event",req.get("reason"));
  UUID leave=id(req);long v=ver(req);
  assertEquals("reason_required",code(()->time.withdrawMyLeave(self,k(),leave,new TimeService.SelfLeaveWithdrawIn(v,"  "))));
  assertEquals("not_found",code(()->time.withdrawMyLeave(stranger,k(),leave,new TimeService.SelfLeaveWithdrawIn(v,"not mine"))),"nobody withdraws another person's leave");
  assertEquals("stale_version",code(()->time.withdrawMyLeave(self,k(),leave,new TimeService.SelfLeaveWithdrawIn(v+5,"plans changed"))));
  long before=audits();
  UUID cmd=k();
  Map<String,Object> w=body(ok(time.withdrawMyLeave(self,cmd,leave,new TimeService.SelfLeaveWithdrawIn(v,"plans changed"))));
  assertEquals("CANCELLED",w.get("status"));
  // a retry after a lost reply returns the same result and writes nothing twice
  assertEquals("CANCELLED",body(ok(time.withdrawMyLeave(self,cmd,leave,new TimeService.SelfLeaveWithdrawIn(v,"plans changed")))).get("status"));
  assertEquals(before+1,audits(),"one audit event for one withdrawal");
  assertEquals("invalid_transition",code(()->time.withdrawMyLeave(self,k(),leave,new TimeService.SelfLeaveWithdrawIn(v+1,"again"))));
  assertEquals("invalid_transition",code(()->time.decideLeave(manager,k(),leave,new TimeService.Decision(v+1,true,null))),"a withdrawn request cannot be approved");
  assertTrue(admin.queryForObject("SELECT count(*) FROM medicuria_hr.outbox",Long.class)>0);
  // self-service requests HR acts on
  SelfRequestService sr=new SelfRequestService(db,time,staff,new LeavingService(db,staff));
  assertEquals("work_date_required",code(()->sr.file(self,k(),new SelfRequestService.SelfRequestIn("ATTENDANCE_CORRECTION","forgot to badge",null,null,null,null,null,null))));
  Map<String,Object> lost=body(ok(sr.file(self,k(),new SelfRequestService.SelfRequestIn("CARD_LOST","lost on the bus",null,null,null,null,null,null))));
  Map<String,Object> fix=body(ok(sr.file(self,k(),new SelfRequestService.SelfRequestIn("ATTENDANCE_CORRECTION","reader was down",LocalDate.parse("2026-11-06"),java.time.LocalTime.parse("07:30"),null,null,null,null))));
  // V1461 "Ask HR about my pay": own query, optional period, answered by payroll staff, never by the person asking.
  assertEquals("invalid_field",code(()->sr.file(self,k(),new SelfRequestService.SelfRequestIn("PAY_QUERY","overtime missing",null,null,null,"2026-13",null,null))));
  assertEquals("invalid_field",code(()->sr.file(self,k(),new SelfRequestService.SelfRequestIn("CARD_LOST","lost again",null,null,null,"2026-11",null,null))));
  Map<String,Object> pay=body(ok(sr.file(self,k(),new SelfRequestService.SelfRequestIn("PAY_QUERY","November overtime is missing",null,null,null,"2026-11",null,null))));
  assertEquals("2026-11",pay.get("payPeriod"));
  assertEquals("permission_denied",code(()->sr.decide(attReviewer,k(),id(pay),new SelfRequestService.SelfRequestDecision(1,true,"x"))),"pay queries are payroll's");
  assertEquals("decider_must_be_independent",code(()->sr.decide(a(me,Perm.PAYROLL_PREPARE),k(),id(pay),new SelfRequestService.SelfRequestDecision(1,true,"checked"))));
  assertEquals(3,((List<?>)sr.mine(self).get("items")).size());
  assertEquals(0,((List<?>)sr.mine(stranger).get("items")).size(),"the requests are the person's own");
  assertEquals("permission_denied",code(()->sr.decide(self,k(),id(lost),new SelfRequestService.SelfRequestDecision(1,true,null))));
  assertEquals("decider_must_be_independent",code(()->sr.decide(a(me,Perm.STAFF_MANAGE),k(),id(lost),new SelfRequestService.SelfRequestDecision(1,true,null))));
  assertEquals("permission_denied",code(()->sr.decide(attReviewer,k(),id(lost),new SelfRequestService.SelfRequestDecision(1,true,null))),"card requests are HR's, not the attendance office's");
  assertEquals("APPROVED",body(ok(sr.decide(officer,k(),id(lost),new SelfRequestService.SelfRequestDecision(1,true,"card revoked")))).get("status"));
  assertEquals("reason_required",code(()->sr.decide(attReviewer,k(),id(fix),new SelfRequestService.SelfRequestDecision(1,false,null))));
  assertEquals("REJECTED",body(ok(sr.decide(attReviewer,k(),id(fix),new SelfRequestService.SelfRequestDecision(1,false,"gate log shows 08:10")))).get("status"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.staff_self_requests SET status='SUBMITTED',decided_by=NULL,decided_at=NULL WHERE id=?",id(lost)));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.staff_self_requests WHERE id=?",id(fix)));
 }

 /** The hospital director sees and decides everything staff ask HR, also for a confidential file, and never an own request (24 December 2026). */
 @Test void theDirectorSeesAndDecidesEverythingStaffAskHr(){
  hideConfidentialFromHr();
  UUID me=UUID.randomUUID(),boss=UUID.randomUUID();
  UUID mine=activeStaff("DR301","300000"),his=activeStaff("DR302","300000");
  admin.update("UPDATE medicuria_hr.staff SET user_ref=?,classification='CONFIDENTIAL' WHERE id=?",me,mine);
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",boss,his);
  Actor self=a(me,Perm.SELF_PROFILE);
  Actor director=a(boss,Perm.SELF_PROFILE,Perm.SELF_REQUEST_DECIDE,Perm.STAFF_READ,Perm.STAFF_PRIVATE_READ,Perm.ATTENDANCE_READ,Perm.ROSTER_READ,Perm.LEAVE_READ);
  SelfRequestService sr=new SelfRequestService(db,time,staff,new LeavingService(db,staff));
  admin.update("INSERT INTO medicuria_hr.staff_badges(cell_id,facility_id,staff_id,badge_hash,revision) VALUES (?,?,?,repeat('a',64),1)",cell,facility,mine);
  UUID lost=id(body(ok(sr.file(self,k(),new SelfRequestService.SelfRequestIn("CARD_LOST","lost on the bus",null,null,null,null,null,null)))));
  UUID fix=id(body(ok(sr.file(self,k(),new SelfRequestService.SelfRequestIn("ATTENDANCE_CORRECTION","reader was down",LocalDate.parse("2026-11-06"),java.time.LocalTime.parse("07:30"),null,null,null,null)))));
  UUID pay=id(body(ok(sr.file(self,k(),new SelfRequestService.SelfRequestIn("PAY_QUERY","overtime is missing",null,null,null,"2026-11",null,null)))));
  UUID own=id(body(ok(sr.file(director,k(),new SelfRequestService.SelfRequestIn("CARD_LOST","my own card",null,null,null,null,null,null)))));
  assertEquals("permission_denied",code(()->sr.open(reader)));
  assertEquals("permission_denied",code(()->sr.decide(reader,k(),lost,new SelfRequestService.SelfRequestDecision(1,true,null))));
  assertEquals(4,((List<?>)sr.open(director).get("items")).size(),"all three kinds, also of a confidential file");
  assertEquals("decider_must_be_independent",code(()->sr.decide(director,k(),own,new SelfRequestService.SelfRequestDecision(1,true,null))));
  assertEquals("permission_denied",code(()->staff.revokeBadge(director,k(),mine)),"the director gets no right to manage staff files");
  UUID key=k();
  for(int i=0;i<2;i++)assertEquals("APPROVED",body(ok(sr.decide(director,key,lost,new SelfRequestService.SelfRequestDecision(1,true,null)))).get("status"),"a retry replays");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.staff_badges WHERE staff_id=? AND badge_hash IS NULL AND revision=2",mine),"the lost card stopped once");
  ok(sr.decide(director,k(),fix,new SelfRequestService.SelfRequestDecision(1,true,null)));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.attendance_records WHERE staff_id=? AND status='CAPTURED'",mine),"a second person still approves the hours");
  ok(sr.decide(director,k(),pay,new SelfRequestService.SelfRequestDecision(1,true,"Paid with November")));
  // reading: nothing HR sees is refused to the director, except occupational health
  assertEquals("DR301",staff.get(director,mine).get("staffNumber"));
  assertEquals("not_found",code(()->staff.get(reader,mine)));
  ProfileService prof=new ProfileService(db);
  assertEquals(false,prof.pendingReviews(director).get("canDecide"));
  time.attendanceOverlaps(director);time.listAttendanceImports(director,0,25);
  StaffRecordService records=new StaffRecordService(db);
  assertEquals("permission_denied",code(()->records.list(director,"medical",null,null,0,25)));
 }

 /** V800: the drawn steps on records the service owns. Freeze/unfreeze, retire/activate and lock are direct and audited; contract end and
  *  unit close are proposed by one person and applied only when another approves; retries replay; nothing is deleted. */
 @Test void drawnDomainStepsAreAuditedAndDecisionsTakeASecondPerson(){
  // positions
  UUID cmd=k();
  assertEquals(true,((Map<?,?>)body(ok(staff.setPositionFrozen(officer,cmd,pos,true,new StaffService.StepNote("Budget"))))).get("frozen"));
  ok(staff.setPositionFrozen(officer,cmd,pos,true,new StaffService.StepNote("Budget")));   // a retry replays
  assertEquals("invalid_transition",code(()->staff.setPositionFrozen(officer,k(),pos,true,null)));
  assertEquals("permission_denied",code(()->staff.setPositionFrozen(reader,k(),pos,false,null)));
  ok(staff.setPositionFrozen(officer,k(),pos,false,null));
  // contract end: proposed, then decided by someone else
  UUID s=activeStaff("DS01","1000");
  UUID contract=admin.queryForObject("SELECT id FROM medicuria_hr.contracts WHERE staff_id=? AND status='ACTIVE'",UUID.class,s);
  assertEquals("reason_required",code(()->staff.proposeContractEnd(officer,k(),contract,new StaffService.EndRequest(LocalDate.parse("2027-03-31"),null))));
  Map<String,Object> p=body(ok(staff.proposeContractEnd(officer,k(),contract,new StaffService.EndRequest(LocalDate.parse("2027-03-31"),"End of project"))));
  assertEquals("ACTIVE",st("contracts",contract),"nothing changes before the decision");
  assertEquals("duplicate_record",code(()->staff.proposeContractEnd(officer,k(),contract,new StaffService.EndRequest(LocalDate.parse("2027-03-31"),"Again"))));
  assertEquals("approver_must_be_independent",code(()->staff.decideStep(a(officerId,Perm.CONTRACT_APPROVE),k(),id(p),new StaffService.StepDecision(1,true,null))));
  ok(staff.decideStep(manager,k(),id(p),new StaffService.StepDecision(1,true,null)));
  assertEquals("ENDED",st("contracts",contract));
  assertEquals("invalid_transition",code(()->staff.decideStep(manager,k(),id(p),new StaffService.StepDecision(2,true,null))));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.domain_step_requests"));
  // unit close is refused while staff work there
  assertEquals("invalid_transition",code(()->staff.proposeUnitClose(officer,k(),dept,new StaffService.StepNote("Merged"))));
  // shift template retire / activate
  UUID tpl=k();
  admin.update("INSERT INTO medicuria_hr.shift_templates(id,cell_id,facility_id,code,start_time,duration_minutes) VALUES (?,?,?,'DSRET','07:30',480)",tpl,cell,facility);
  assertEquals("RETIRED",body(ok(time.setTemplateRetired(rosterMgr,k(),tpl,true,null))).get("status"));
  assertTrue(time.templates(a(rosterMgr.id(),Perm.ROSTER_READ)).stream().anyMatch(t->"DSRET".equals(t.get("code"))&&Boolean.TRUE.equals(t.get("retired"))));
  assertEquals("invalid_transition",code(()->time.setTemplateRetired(rosterMgr,k(),tpl,true,null)));
  // a retired shift is refused for a new roster line, and accepted again once it is back
  UUID retiredRoster=k();
  admin.update("INSERT INTO medicuria_hr.rosters(id,cell_id,facility_id,department_id,period_start,period_end,revision,status,created_by,version) VALUES (?,?,?,?,'2031-03-03','2031-03-09',1,'DRAFT',?,1)",retiredRoster,cell,facility,dept,rosterMgr.id());
  Violation refused=assertThrows(Violation.class,()->time.addShift(rosterMgr,k(),retiredRoster,new ShiftRequest(tpl,null,LocalDate.of(2031,3,4),false)));
  assertEquals("roster_conflict",refused.code());assertEquals(List.of("SHIFT_RETIRED"),refused.details());
  assertEquals("ACTIVE",body(ok(time.setTemplateRetired(rosterMgr,k(),tpl,false,null))).get("status"));
  ok(time.addShift(rosterMgr,k(),retiredRoster,new ShiftRequest(tpl,null,LocalDate.of(2031,3,4),false)));
  // pay period lock
  UUID period=openPeriod();
  assertEquals("stale_version",code(()->payroll.lockPeriod(prep,k(),period,new PayrollService.LockRequest(9))));
  ok(payroll.lockPeriod(prep,k(),period,new PayrollService.LockRequest(1)));
  assertEquals("LOCKED",st("pay_periods",period));
  assertEquals("period_locked",code(()->payroll.lockPeriod(prep,k(),period,new PayrollService.LockRequest(2))));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE aggregate_type='PAY_PERIOD' AND action='LOCK'",Long.class));
 }
 @Test void onDutyNowCountsOpenClockInsOnlyForItsReadPermissionAndFacility(){
  Actor dir=a(UUID.randomUUID(),Perm.ON_DUTY_READ);
  long before=((Number)time.onDutyNow(dir).get("onDuty")).longValue();
  UUID on=activeStaff("DUTY1","1000"),off=activeStaff("DUTY2","1000");
  Instant in=Instant.now().minusSeconds(3600);
  LocalDate day=in.atZone(java.time.ZoneOffset.UTC).toLocalDate();
  ok(time.capture(attendance,k(),new AttendanceRequest(on,day,in,null,"MANUAL",null)));
  ok(time.capture(attendance,k(),new AttendanceRequest(off,day,in,in.plusSeconds(600),"MANUAL",null)));
  Map<String,Object> r=time.onDutyNow(dir);
  assertEquals(before+1,((Number)r.get("onDuty")).longValue());
  assertEquals(Set.of("onDuty","asOf"),r.keySet());
  assertEquals("permission_denied",code(()->time.onDutyNow(a(UUID.randomUUID(),Perm.STAFF_READ))));
  assertEquals(0L,((Number)time.onDutyNow(new Actor(dir.id(),cell,k(),dir.grants())).get("onDuty")).longValue());
 }
 @Test void headcountIsMakerCheckerAndGivesVacantPosts(){
  Map<String,Object> p0=body(ok(staff.proposeHeadcount(officerConf,k(),new StaffService.HeadcountProposal(pos,999,"plan"))));
  UUID plan=id(p0);
  assertEquals("decider_must_be_independent",code(()->staff.decideHeadcount(a(officerId,Perm.STAFF_APPROVE),k(),plan,new StaffService.Decision(1,true,null))));
  assertEquals("reason_required",code(()->staff.decideHeadcount(deciding(manager),k(),plan,new StaffService.Decision(1,false,""))));
  UUID cmd=k();
  ok(staff.decideHeadcount(deciding(manager),cmd,plan,new StaffService.Decision(1,true,null)));
  ok(staff.decideHeadcount(deciding(manager),cmd,plan,new StaffService.Decision(1,true,null)));
  assertEquals("invalid_transition",code(()->staff.decideHeadcount(deciding(manager),k(),plan,new StaffService.Decision(2,true,null))));
  Map<String,Object> e=staff.establishment(reader);
  long active=admin.queryForObject("SELECT count(*) FROM medicuria_hr.staff WHERE position_id=? AND status='ACTIVE'",Long.class,pos);
  assertTrue(((Number)e.get("vacantTotal")).longValue()>=999-active);
  assertEquals("invalid_headcount",code(()->staff.proposeHeadcount(officerConf,k(),new StaffService.HeadcountProposal(pos,-1,null))));
  assertThrows(Exception.class,()->admin.update("DELETE FROM medicuria_hr.position_headcount_plans WHERE id=?",plan));
 }
 /** V830: approved band rates from the overtime-rates register pay the worked overtime band by band, instead of the rule-set component. */
 /** Found by the review: with newer rates of the old meaning in force, the month was paid with the rates before them and nobody was told. */
 @Test void aMonthIsNeverPaidWithRatesTheHospitalHasReplaced(){
  activeStaff("OLDRATE","160000");UUID first=approvedRules();
  Map<String,Object> r=body(ok(payroll.createRuleSet(rulesMaker,k(),new RuleSetRequest(CTRY,EMP,CUR,LocalDate.parse("2026-02-01"),synthRules(),"SYNTHETIC second set"))));
  ok(payroll.decideRuleSet(rulesChecker,k(),id(r),new PayrollService.Decision(ver(r),true,null)));
  // As approved before this release: the council surtax as a percentage of the whole pay.
  admin.execute("SET session_replication_role=replica;UPDATE medicuria_hr.rule_sets SET rules=jsonb_set(rules,'{components}',(rules->'components')||'[{\"code\":\"CAC\",\"kind\":\"DEDUCTION\",\"type\":\"PERCENT_OF_GROSS\",\"rate\":\"0.01\"}]'::jsonb) WHERE id='"+id(r)+"';RESET session_replication_role");
  UUID p=openPeriod();
  assertEquals("pay_rates_old_meaning",code(()->payroll.calculate(prep,k(),p)));
  assertEquals(List.of("CAC"),payroll.preview(prep,p).get("oldMeaning"),"the preview says so");
  Map<String,Object> now=body(ok(payroll.createRuleSet(rulesMaker,k(),new RuleSetRequest(CTRY,EMP,CUR,LocalDate.parse("2026-02-01"),synthRules(),"SYNTHETIC replacement"))));
  ok(payroll.decideRuleSet(rulesChecker,k(),id(now),new PayrollService.Decision(ver(now),true,null)));
  Map<String,Object> run=body(ok(payroll.calculate(prep,k(),p)));
  assertEquals(id(now),admin.queryForObject("SELECT rule_set_id FROM medicuria_hr.payroll_runs WHERE id=?",UUID.class,id(run)));assertNotEquals(first,id(now));
 }
 @Test void overtimeIsPaidBandByBandFromTheOvertimeRatesRegister(){
  UUID monthly=activeStaff("B1","160000");
  Map<String,Object> rules=Map.of("schemaVersion",1,"currency",CUR,"rounding",Map.of("mode","HALF_UP","scale",0),"monthlyHours","160",
   "components",List.of(Map.of("code","OT","kind","EARNING","type","OVERTIME","multiplier","1.5")));
  Map<String,Object> rs=body(ok(payroll.createRuleSet(rulesMaker,k(),new RuleSetRequest(CTRY,EMP,CUR,LocalDate.parse("2026-01-01"),rules,"SYNTHETIC band fixture"))));
  ok(payroll.decideRuleSet(rulesChecker,k(),id(rs),new PayrollService.Decision(ver(rs),true,null)));
  PayCatalogService cat=new PayCatalogService(db);
  Actor maker=a(k(),Perm.RULES_MANAGE,Perm.PAYROLL_READ),checker=a(k(),Perm.RULES_APPROVE,Perm.PAYROLL_READ);
  assertEquals("invalid_field",code(()->cat.proposeOvertimeRate(maker,k(),new PayCatalogService.OvertimeRateRequest("BAD","Bad","Mauvais","20",null,"WEEKEND"))));
  Map<String,Object> first=body(ok(cat.proposeOvertimeRate(maker,k(),new PayCatalogService.OvertimeRateRequest("OT_FIRST","First 8 hours","8 premières heures","20",null,"FIRST_8"))));
  ok(cat.decideOvertimeRate(checker,k(),id(first),new PayCatalogService.CatalogueDecision(1,"APPROVE",null)));
  Map<String,Object> dup=body(ok(cat.proposeOvertimeRate(maker,k(),new PayCatalogService.OvertimeRateRequest("OT_FIRST2","First again","Encore","25",null,"FIRST_8"))));
  assertEquals("duplicate_record",code(()->cat.decideOvertimeRate(checker,k(),id(dup),new PayCatalogService.CatalogueDecision(1,"APPROVE",null))),"one rate in use per band");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.overtime_rates SET band='NIGHT' WHERE id=?",id(first)),"the band is immutable");
  UUID p=openPeriod();
  UUID day=id(body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("OTB","07:00",480)))));
  LocalDate d=LocalDate.parse("2026-10-05");
  Map<String,Object> ro=body(ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,d,d))));
  ok(time.authorizeOvertime(rosterRev,k(),id(body(ok(time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(day,monthly,d,true)))))));
  Map<String,Object> sub=body(ok(time.submit(rosterMgr,k(),id(ro),new TimeService.Transition(ver(ro)))));
  ok(time.review(rosterRev,k(),id(sub),new TimeService.Decision(ver(sub),true,null)));
  Instant start=admin.queryForObject("SELECT min(starts_at) FROM medicuria_hr.roster_shifts WHERE roster_id=?",Timestamp.class,id(ro)).toInstant();
  attended(monthly,start.toString(),start.plus(Duration.ofHours(3)).toString());
  UUID run=id(body(ok(payroll.calculate(prep,k(),p))));
  String b=breakdown(run,monthly);
  assertTrue(b.contains("OTB_FIRST_8")&&b.contains("=3600"),"3 h x 1000 x 1.2 in the first band: "+b);
  assertFalse(b.contains("code=OT,")||b.contains("=4500"),"the rule-set component pays nothing: "+b);
 }

 /** V801: the remaining drawn steps. Each is audited, replays on retry, and the drawn decisions are taken by a second person. */
 @Test void remainingDrawnStepsTakeTheirOwnEndpoints(){
  UUID s=activeStaff("RS01","400000");
  // onboarding checklist: ready needs every item; activate by another person
  UUID cmd=k();
  Map<String,Object> cl=body(ok(staff.saveChecklist(officer,cmd,s,new StaffService.ChecklistRequest(LocalDate.parse("2026-11-10"),null,true,true,true,true,false))));
  ok(staff.saveChecklist(officer,cmd,s,new StaffService.ChecklistRequest(LocalDate.parse("2026-11-10"),null,true,true,true,true,false)));
  long cl0=ver(cl);assertEquals("invalid_transition",code(()->staff.checklistStep(officer,k(),s,new StaffService.ChecklistStep(cl0,"ready"))),"induction missing");
  cl=body(ok(staff.saveChecklist(officer,k(),s,new StaffService.ChecklistRequest(LocalDate.parse("2026-11-10"),null,true,true,true,true,true))));
  cl=body(ok(staff.checklistStep(officer,k(),s,new StaffService.ChecklistStep(ver(cl),"ready"))));
  long clv=ver(cl);
  assertEquals("approver_must_be_independent",code(()->staff.checklistStep(a(officerId,Perm.STAFF_APPROVE),k(),s,new StaffService.ChecklistStep(clv,"activate"))));
  assertEquals("DONE",body(ok(staff.checklistStep(manager,k(),s,new StaffService.ChecklistStep(clv,"activate")))).get("status"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.onboarding_checklists SET badge=false WHERE staff_id=?",s));
  // contract renew: a new draft with the same terms from the day after the current end
  UUID contract=admin.queryForObject("SELECT id FROM medicuria_hr.contracts WHERE staff_id=? AND status='ACTIVE'",UUID.class,s);
  Map<String,Object> draft=body(ok(staff.renewContract(officer,k(),contract,new StaffService.RenewRequest(LocalDate.parse("2027-12-31"),null))));
  assertEquals("DRAFT",draft.get("status"));
  assertEquals(0,new BigDecimal("400000").compareTo((BigDecimal)draft.get("baseAmount")));
  // single transfer applied once due
  UUID pos2=k();
  admin.update("INSERT INTO medicuria_hr.positions(id,cell_id,facility_id,department_id,code,title) VALUES (?,?,?,?,'RS-POS','Ward nurse')",pos2,cell,facility,dept);
  Map<String,Object> st=staff.get(officer,s);
  Map<String,Object> ch=body(ok(staff.requestChange(officer,k(),s,new ChangeRequest(ver(st),"TRANSFER",LocalDate.parse("2026-11-20"),"Ward move",dept,pos2))));
  ok(staff.decideChange(manager,k(),id(ch),new StaffService.Decision(ver(ch),true,null)));
  assertEquals("invalid_transition",code(()->staff.applyChange(manager,k(),id(ch))),"not yet due");
  clock.now=Instant.parse("2026-11-21T08:00:00Z");
  assertEquals("APPLIED",body(ok(staff.applyChange(manager,k(),id(ch)))).get("status"));
  // advance paid out by someone other than the requester
  PayRegisterService reg=new PayRegisterService(db);
  Map<String,Object> adv0=body(ok(reg.requestAdvance(prep,k(),new PayRegisterService.AdvanceRequest(s,"ADVANCE","100000","50000",LocalDate.parse("2026-12-01"),null,"School fees"))));
  Map<String,Object> adv=body(ok(reg.decideAdvance(approver,k(),id(adv0),new PayRegisterService.RegisterDecision(ver(adv0),true,null))));
  long av=ver(adv);
  assertEquals("approver_must_be_independent",code(()->reg.payOutAdvance(a(prepId,Perm.PAYMENT_INSTRUCT),k(),id(adv),new PayRegisterService.PayOutRequest(av,"CASH-001"))));
  assertEquals("RECOVERING",body(ok(reg.payOutAdvance(instructor,k(),id(adv),new PayRegisterService.PayOutRequest(av,"CASH-001")))).get("status"));
  // licence renewed as a new PENDING credential, verified by someone else
  ProfileService profile=new ProfileService(db);
  UUID lic=k();
  // V365: a credential starts PENDING and a second person verifies it
  admin.update("INSERT INTO medicuria_hr.staff_credentials(id,cell_id,facility_id,staff_id,kind,title,number,issuer,expires_on,status,entered_by,version) "+
   "VALUES (?,?,?,?,'LICENCE','Nursing licence','N-1','Council','2026-12-31','PENDING',?,1)",lic,cell,facility,s,k());
  admin.update("UPDATE medicuria_hr.staff_credentials SET status='VERIFIED',decided_by=?,decided_at=clock_timestamp(),version=2 WHERE id=?",k(),lic);
  assertEquals("invalid_credential",code(()->profile.renewCredential(officer,k(),lic,new ProfileService.RenewCredential(null,null,LocalDate.parse("2026-06-30"),null))),"must run later than the old one");
  Map<String,Object> renewed=body(ok(profile.renewCredential(officer,k(),lic,new ProfileService.RenewCredential("N-2",LocalDate.parse("2027-01-01"),LocalDate.parse("2029-12-31"),"File 3"))));
  assertEquals("PENDING",renewed.get("status"));
  assertEquals("VERIFIED",st("staff_credentials",lic),"the old licence stays as history");
 }

 /** V801: authorised overtime is marked worked after the shift and paid by someone other than the authoriser; a colleague accepts a swap themselves. */
 @Test void overtimeWorkedThenPaidAndSwapAcceptedByTheColleague(){
  UUID s1=activeStaff("OW1","400000"),s2=activeStaff("OW2","400000");
  UUID tpl=id(body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("OWD","07:00",480)))));
  LocalDate d=LocalDate.parse("2026-12-07");
  Map<String,Object> ro=body(ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,d,d))));
  UUID shift=id(body(ok(time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(tpl,s1,d,true)))));
  assertEquals("invalid_transition",code(()->time.overtimeWorked(attendance,k(),shift)),"not authorised yet");
  ok(time.authorizeOvertime(rosterRev,k(),shift));
  Map<String,Object> sent=body(ok(time.submit(rosterMgr,k(),id(ro),new TimeService.Transition(ver(ro)))));
  Map<String,Object> pub=body(ok(time.review(rosterRev,k(),id(ro),new TimeService.Decision(ver(sent),true,null))));
  assertEquals("invalid_transition",code(()->time.overtimeWorked(attendance,k(),shift)),"the shift has not ended");
  // What the list says each person may do is what the steps then accept.
  java.util.function.BiFunction<Actor,String,Object> says=(who,field)->((Map<?,?>)((List<?>)time.listOvertime(who,s1,null,0,25).get("items")).getFirst()).get(field);
  Actor clerk=a(attendance.id(),Perm.ROSTER_READ,Perm.ATTENDANCE_CAPTURE),payer=a(prep.id(),Perm.ROSTER_READ,Perm.PAYROLL_PREPARE);
  assertEquals(false,says.apply(clerk,"mayMarkWorked"),"the shift has not ended");
  clock.now=Instant.parse("2026-12-08T08:00:00Z");
  UUID w=k(),own=k();Actor worker=a(own,Perm.ATTENDANCE_CAPTURE,Perm.PAYROLL_PREPARE);link(s1,own);
  assertEquals("decider_is_subject",code(()->time.overtimeWorked(worker,k(),shift)),"nobody marks their own overtime as worked");
  Actor reading=a(own,Perm.ROSTER_READ,Perm.ATTENDANCE_CAPTURE,Perm.PAYROLL_PREPARE);
  assertEquals(true,says.apply(clerk,"mayMarkWorked"));assertEquals(false,says.apply(reading,"mayMarkWorked"));assertEquals(false,says.apply(payer,"mayMarkPaid"),"not worked yet");
  ok(time.overtimeWorked(attendance,w,shift));ok(time.overtimeWorked(attendance,w,shift));
  assertEquals("decider_is_subject",code(()->time.overtimePaid(worker,k(),shift)),"nobody marks their own overtime as paid");
  assertEquals("approver_must_be_independent",code(()->time.overtimePaid(a(rosterRevId,Perm.PAYROLL_PREPARE),k(),shift)));
  assertEquals(true,says.apply(payer,"mayMarkPaid"));assertEquals(false,says.apply(reading,"mayMarkPaid"));
  assertEquals(false,says.apply(a(rosterRevId,Perm.ROSTER_READ,Perm.PAYROLL_PREPARE),"mayMarkPaid"),"the person who authorised it");
  // Who is left to do it: the identity service is asked about everybody but the worker and the authoriser, and its silence is not taken for an answer.
  Set<UUID> asked=new HashSet<>();
  Map<String,Object> left=new OvertimePayers(db,(c,f,jobs,except)->{assertEquals(cell,c);assertEquals(facility,f);assertEquals(OvertimePayers.JOBS,jobs);asked.addAll(except);return false;}).of(payer,shift);
  assertEquals(false,left.get("somebodyCan"));assertEquals(Set.of(own,rosterRevId),asked);
  OvertimePayers silent=new OvertimePayers(db,(c,f,jobs,except)->{throw new java.io.IOException("away");});
  assertNull(silent.of(payer,shift).get("somebodyCan"));
  assertEquals("permission_denied",code(()->silent.of(prep,shift)));assertEquals("not_found",code(()->silent.of(payer,k())));
  assertEquals("not_found",code(()->silent.of(new Actor(payer.id(),cell,UUID.randomUUID(),payer.grants()),shift)),"another hospital's overtime");
  assertEquals("PAID",body(ok(time.overtimePaid(prep,k(),shift))).get("status"));
  assertNotNull(says.apply(payer,"overtimePaidAt"));assertEquals(false,says.apply(payer,"mayMarkPaid"),"once");
  // a corrected roster copies the shift: the same hours are not paid a second time, by the service or in the database
  Map<String,Object> next=body(ok(time.revise(rosterMgr,k(),id(ro),new TimeService.Transition(ver(pub)))));
  UUID copy=admin.queryForObject("SELECT id FROM medicuria_hr.roster_shifts WHERE roster_id=?",UUID.class,id(next));
  ok(time.authorizeOvertime(rosterRev,k(),copy));
  assertEquals("invalid_transition",code(()->time.overtimeWorked(attendance,k(),copy)),"only on the roster in force");
  Map<String,Object> sentAgain=body(ok(time.submit(rosterMgr,k(),id(next),new TimeService.Transition(ver(next)))));
  ok(time.review(rosterRev,k(),id(next),new TimeService.Decision(ver(sentAgain),true,null)));
  ok(time.overtimeWorked(attendance,k(),copy));
  assertEquals("invalid_transition",code(()->time.overtimePaid(prep,k(),copy)),"already paid on the earlier version");
  assertThrows(Exception.class,()->admin.update("UPDATE medicuria_hr.roster_shifts SET overtime_paid_at=clock_timestamp(),overtime_paid_by=? WHERE id=?",prep.id(),copy));
  // swap accepted by the colleague, not by anyone else
  clock.now=Instant.parse("2026-12-01T08:00:00Z");
  LocalDate d2=LocalDate.parse("2026-12-14");
  Map<String,Object> ro2=body(ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,d2,d2))));
  UUID sh2=id(body(ok(time.addShift(rosterMgr,k(),id(ro2),new ShiftRequest(tpl,s1,d2,false)))));
  Map<String,Object> req=body(ok(time.requestSwap(swapper(rosterMgr),k(),new SwapRequest(s1,sh2,s2,"synthetic reason"))));
  Actor colleague=a(k(),Perm.SELF_PROFILE),stranger=a(k(),Perm.SELF_PROFILE);
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",colleague.id(),s2);
  assertEquals("permission_denied",code(()->time.acceptSwap(stranger,k(),id(req),new TimeService.SwapAccept(ver(req)))));
  assertNotNull(body(ok(time.acceptSwap(colleague,k(),id(req),new TimeService.SwapAccept(ver(req))))).get("colleagueAcceptedAt"));
 }

 /** V801: a failed payment is sent again as a new instruction; the failed one stays as evidence. Visitor list carries the pass code. */
 @Test void failedPaymentIsResentAndVisitorListCarriesThePassCode(){
  Map<String,Object> run=approvedRun("400000");
  ok(payroll.instruct(instructor,k(),id(run),new PayrollService.Transition(ver(run))));
  @SuppressWarnings("unchecked") Map<String,Object> i1=((List<Map<String,Object>>)payroll.listInstructions(prep,id(run)).get("items")).getFirst();
  Map<String,Object> failed=body(ok(payroll.confirm(confirmer,k(),id(i1),new Confirmation(false,null,null,null,null,"bank rejected account"))));
  @SuppressWarnings("unchecked") List<Map<String,Object>> failedList=(List<Map<String,Object>>)payroll.listPayments(prep,"FAILED").get("items");
  assertTrue(failedList.stream().anyMatch(x->id(i1).equals(id(x))),"the failed list carries the instruction id");
  assertEquals("invalid_status",code(()->payroll.listPayments(prep,"failed;")));
  UUID cmd=k();
  Map<String,Object> again=body(ok(payroll.resendPayment(instructor,cmd,id(i1),new PayrollService.Transition(ver(failed)))));
  assertEquals(id(again),id(body(ok(payroll.resendPayment(instructor,cmd,id(i1),new PayrollService.Transition(ver(failed)))))),"a retry makes no second instruction");
  assertEquals("FAILED",st("payment_instructions",id(i1)));
  assertEquals("INSTRUCTED",st("payment_instructions",id(again)));
  assertEquals("invalid_transition",code(()->payroll.resendPayment(instructor,k(),id(again),new PayrollService.Transition(1))));
  VisitorService visitors=new VisitorService(db);
  Actor desk=a(k(),Perm.VISITOR_ISSUE,Perm.VISITOR_READ);
  var pass=body(ok(visitors.issuePass(desk,k(),new VisitorService.IssueRequest("Synthetic Visitor",null,null,"Ward 1",null,clock.now.plusSeconds(8*3600)))));
  @SuppressWarnings("unchecked") List<Map<String,Object>> open=(List<Map<String,Object>>)visitors.openPasses(desk).get("items");
  assertTrue(open.stream().anyMatch(p->pass.get("code").equals(p.get("code"))),"the pass code is on the list row");
  assertEquals("permission_denied",code(()->visitors.openPasses(a(k(),Perm.STAFF_READ))));
 }
 @Test void pendingDecisionsShowOnlyWhatTheCallerMayDecide(){
  UUID s=activeStaff("SPD","400000");
  Map<String,Object> annual=body(ok(time.createLeaveType(manager,k(),new LeaveTypeRequest("ANNUAL",true,"1.25","30"))));
  Map<String,Object> lr=body(ok(time.requestLeave(rosterMgr,k(),new LeaveRequestIn(s,id(annual),LocalDate.parse("2026-11-16"),LocalDate.parse("2026-11-17")))));
  var api=new PendingDecisionsApi(db,clock);
  var forManager=api.items(manager);
  assertTrue(forManager.stream().anyMatch(m->"LEAVE".equals(m.get("kind"))&&String.valueOf(id(lr)).equals(m.get("id"))),"the decider sees the request");
  assertEquals("m24:leave_decide",forManager.getFirst().get("decidePermission"));
  assertTrue(api.items(a(rosterMgrId,Perm.LEAVE_DECIDE)).isEmpty(),"never the caller's own request");
  assertTrue(api.items(reader).isEmpty(),"no deciding permission, nothing listed");
  assertTrue(api.items(new Actor(managerId,cell,UUID.randomUUID(),Set.of(Perm.LEAVE_DECIDE))).isEmpty(),"another facility sees nothing");
  ok(time.decideLeave(manager,k(),id(lr),new TimeService.Decision(ver(lr),true,null)));
  assertTrue(api.items(manager).stream().noneMatch(m->String.valueOf(id(lr)).equals(m.get("id"))),"a decided request leaves the list");
 }

 /** Reception certification: rosters, unit shifts and the own workday of another facility are refused or empty, even for the same person. */
 @Test void rostersUnitShiftsAndWorkdayOfAnotherFacilityAreRefused(){
  UUID person=k();
  UUID staffId=activeStaff("R401","1000");
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",person,staffId);
  LocalDate day=LocalDate.parse("2026-11-10");
  UUID template=id(body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("REC4","07:00",480)))));
  UUID roster=id(body(ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,day,day)))));
  ok(time.addShift(rosterMgr,k(),roster,new ShiftRequest(template,staffId,day,false)));
  assertEquals("NO_ERROR",code(()->time.getRoster(rosterMgr,roster)),"the home facility reads its roster");
  Actor elsewhere=new Actor(person,cell,UUID.randomUUID(),Set.of(Perm.ROSTER_READ,Perm.SELF_WORKDAY_READ,Perm.SELF_PROFILE));
  assertEquals("not_found",code(()->time.getRoster(elsewhere,roster)),"another facility cannot open the roster");
  assertEquals(0L,((Number)time.listRosters(elsewhere,null,null,0,10).get("total")).longValue(),"another facility lists no rosters");
  assertEquals("not_found",code(()->time.unitShifts(elsewhere,day.toString(),"WARD1")),"another facility cannot read the unit's shifts");
  assertEquals("permission_denied",code(()->time.myWorkday(elsewhere,day)),"the same person signed in at another facility has no workday here");
 }
 // ---------------------------------------------------------------- V1538 department heads, assistants and their rosters
 /** An active person of WARD1 with a sign-in, holding only the self-service permission every staff member has. */
 Actor member(String number,UUID staffId){
  UUID ref=k();admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",ref,staffId);
  return a(ref,Perm.SELF_PROFILE);
 }
 void setting(String key,Object value){
  var fs=new FacilitySettings(db);
  @SuppressWarnings("unchecked") List<Map<String,Object>> all=(List<Map<String,Object>>)fs.view(rosterMgr).get("settings");
  long v=((Number)all.stream().filter(x->key.equals(x.get("key"))).findFirst().orElseThrow().get("version")).longValue();
  ok(fs.change(a(k(),Perm.RULES_MANAGE),k(),key,new FacilitySettings.Change(value,v,"synthetic change")));
 }
 @Test void aHeadPreparesOnlyTheOwnDepartmentAndTheDirectorPublishes(){
  UUID h=activeStaff("H1","1000"),n=activeStaff("N1","1000");
  Actor head=member("H1",h),nurse=member("N1",n),director=rosterRev;
  UUID other=id(body(ok(staff.createDepartment(officer,k(),new DeptRequest("WARD2","Ward 2")))));
  LocalDate mon=LocalDate.parse("2026-11-09");
  UUID tpl=UUID.fromString((String)body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("DAY","07:00",480)))).get("id"));
  assertEquals("permission_denied",code(()->time.createRoster(head,k(),new RosterRequest(dept,mon,mon))),"no post yet");
  ok(staff.proposeDepartmentHead(director,k(),dept,new StaffService.HeadChange(h,"synthetic")));
  assertEquals("permission_denied",code(()->time.createRoster(head,k(),new RosterRequest(other,mon,mon))),"another department stays closed");
  assertEquals("permission_denied",code(()->time.createRoster(nurse,k(),new RosterRequest(dept,mon,mon))));
  Map<String,Object> ro=body(ok(time.createRoster(head,k(),new RosterRequest(dept,mon,mon))));
  assertEquals("HEAD",ro.get("createdAs"));
  ok(time.addShift(head,k(),id(ro),new ShiftRequest(tpl,n,mon,false)));
  assertEquals("NO_ERROR",code(()->time.getRoster(head,id(ro))));
  assertEquals("permission_denied",code(()->time.getRoster(nurse,id(ro))),"a draft is not shown to members");
  // the leave of the own department is readable to plan the week; a member and another department stay closed
  assertEquals("NO_ERROR",code(()->time.listLeave(head,null,null,0,25)));
  assertEquals("permission_denied",code(()->time.listLeave(nurse,null,null,0,25)));
  Map<String,Object> sub=body(ok(time.submit(head,k(),id(ro),new TimeService.Transition(1))));
  assertEquals(head.id().toString(),String.valueOf(sub.get("submittedBy")));
  var decision=new TimeService.Decision(ver(sub),true,null);
  assertEquals("permission_denied",code(()->time.review(a(k(),Perm.ROSTER_REVIEW),k(),id(sub),decision)),"the hospital has chosen the director");
  Actor headAsDirector=a(head.id(),Perm.DEPARTMENT_HEAD_MANAGE);
  assertEquals("reviewer_must_be_independent",code(()->time.review(headAsDirector,k(),id(sub),decision)));
  assertTrue(asRuntime(head.id(),"UPDATE medicuria_hr.rosters SET status='PUBLISHED',reviewed_by='"+head.id()+"',reviewed_at=now(),version=version+1 WHERE id='"+id(sub)+"'").contains("m24_maker_checker"),"the database refuses it too");
  var departments=new DepartmentService(db);
  assertEquals(1,((List<?>)departments.awaitingApproval(director).get("items")).size());
  assertTrue(((List<?>)departments.awaitingApproval(headAsDirector).get("items")).isEmpty(),"never one's own");
  // returned with a reason, corrected from the returned copy, then published
  assertEquals("reason_required",code(()->time.review(director,k(),id(sub),new TimeService.Decision(ver(sub),false,null))));
  Map<String,Object> back=body(ok(time.review(director,k(),id(sub),new TimeService.Decision(ver(sub),false,"add a second nurse"))));
  Map<String,Object> again=body(ok(time.revise(head,k(),id(back),new TimeService.Transition(ver(back)))));
  assertEquals(2,((Number)again.get("revision")).intValue());
  Map<String,Object> sub2=body(ok(time.submit(head,k(),id(again),new TimeService.Transition(1))));
  assertEquals("PUBLISHED",body(ok(time.review(director,k(),id(sub2),new TimeService.Decision(ver(sub2),true,null)))).get("status"));
 }
 @Test void aPersonWhoFilledTheRosterCannotPublishItEvenIfSomebodyElseSubmittedIt(){
  UUID n=activeStaff("N1","1000");LocalDate mon=LocalDate.parse("2026-11-09");
  UUID tpl=UUID.fromString((String)body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("DAY","07:00",480)))).get("id"));
  Map<String,Object> ro=body(ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,mon,mon))));
  Actor helper=a(k(),Perm.ROSTER_MANAGE,Perm.DEPARTMENT_HEAD_MANAGE);
  ok(time.addShift(helper,k(),id(ro),new ShiftRequest(tpl,n,mon,false)));
  Map<String,Object> sub=body(ok(time.submit(rosterMgr,k(),id(ro),new TimeService.Transition(1))));
  assertEquals("reviewer_must_be_independent",code(()->time.review(helper,k(),id(sub),new TimeService.Decision(ver(sub),true,null))));
  assertTrue(asRuntime(helper.id(),"UPDATE medicuria_hr.rosters SET status='PUBLISHED',reviewed_by='"+helper.id()+"',reviewed_at=now(),version=version+1 WHERE id='"+id(sub)+"'").contains("prepared or submitted"));
 }
 @Test void theAssistantIsNamedReplacedAndEndedAndStandsInWhileTheHeadIsAway(){
  var departments=new DepartmentService(db);Actor director=rosterRev;
  UUID h=activeStaff("H1","1000"),x=activeStaff("A1","1000"),y=activeStaff("A2","1000");
  Actor assistant=member("A1",x);
  ok(staff.proposeDepartmentHead(director,k(),dept,new StaffService.HeadChange(h,null)));
  assertEquals("invalid_department_assistant",code(()->departments.nameAssistant(director,k(),dept,new DepartmentService.AssistantChange(h,null))),"not both");
  assertEquals("decider_is_subject",code(()->departments.nameAssistant(a(assistant.id(),Perm.DEPARTMENT_HEAD_MANAGE),k(),dept,new DepartmentService.AssistantChange(x,null))));
  assertEquals("permission_denied",code(()->departments.nameAssistant(assistant,k(),dept,new DepartmentService.AssistantChange(x,null))));
  UUID cmd=k();var first=departments.nameAssistant(director,cmd,dept,new DepartmentService.AssistantChange(x,null));
  assertEquals(String.valueOf(body(first).get("id")),String.valueOf(body(departments.nameAssistant(director,cmd,dept,new DepartmentService.AssistantChange(x,null))).get("id")),"a retry adds nothing");
  assertEquals("invalid_department_head",code(()->staff.proposeDepartmentHead(director,k(),dept,new StaffService.HeadChange(x,null))));
  @SuppressWarnings("unchecked") java.util.function.Supplier<Map<String,Object>> mine=()->((List<Map<String,Object>>)departments.mine(assistant).get("items")).getFirst();
  assertEquals("ASSISTANT",mine.get().get("role"));assertEquals(true,mine.get().get("canPrepareRoster"));assertEquals(false,mine.get().get("actingHead"));
  setting("department_assistant_prepares_roster",0);
  LocalDate mon=LocalDate.parse("2026-11-09");
  assertEquals("permission_denied",code(()->time.createRoster(assistant,k(),new RosterRequest(dept,mon,mon))));
  // the head is marked absent today: the assistant acts as head
  LocalDate today=LocalDate.ofInstant(clock.instant(),ZoneOffset.UTC);
  ok(new StaffRecordService(db).create(officer,k(),new StaffRecordService.RecordRequest("absences",h,Map.of("date",today.toString(),"kind","ABS"))));
  assertEquals(true,mine.get().get("actingHead"));
  assertEquals("ACTING_HEAD",body(ok(time.createRoster(assistant,k(),new RosterRequest(dept,mon,mon)))).get("createdAs"));
  Actor service=a(k(),Perm.SHIFT_AUTHORITY_READ);
  assertEquals(true,((Map<?,?>)((List<?>)departments.leadsOf(service,assistant.id(),"WARD1").get("items")).getFirst()).get("actsAsHead"));
  assertTrue(((List<?>)departments.leadsOf(service,assistant.id(),"WARD9").get("items")).isEmpty());
  // asked by HR staff id: the account reference comes back; exactly one id is accepted, and an unknown person has none
  var byStaff=departments.leadsOf(service,null,x,null);
  assertEquals(String.valueOf(assistant.id()),String.valueOf(byStaff.get("actorId")));assertEquals(1,((List<?>)byStaff.get("items")).size());
  var nobody=departments.leadsOf(service,null,k(),null);
  assertNull(nobody.get("actorId"));assertTrue(((List<?>)nobody.get("items")).isEmpty());
  assertEquals("invalid_field",code(()->departments.leadsOf(service,assistant.id(),x,null)));
  // replaced, then ended
  ok(departments.nameAssistant(director,k(),dept,new DepartmentService.AssistantChange(y,"rotation")));
  assertEquals("MEMBER",mine.get().get("role"));
  assertEquals("reason_required",code(()->departments.endAssistant(director,k(),dept,new DepartmentService.AssistantEnd(" "))));
  ok(departments.endAssistant(director,k(),dept,new DepartmentService.AssistantEnd("left the ward")));
  assertEquals(1,departments.gaps(director).get("noAssistant"));
  assertEquals(4,((List<?>)departments.history(director,dept).get("items")).size());
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.department_assistant_changes"),"history is never deleted");
 }
 @Test void onboardingChoosesDepartmentAndPostWithoutBypassingApproval(){
  Actor director=rosterRev;
  UUID ward2=id(body(ok(staff.createDepartment(officer,k(),new DeptRequest("WARD2","Ward 2")))));
  UUID pos2=id(body(ok(staff.createPosition(officer,k(),new PositionRequest("NURSE2","Nurse",ward2)))));
  UUID fresh=id(body(ok(staff.onboard(officer,k(),new OnboardRequest("F1","Given","Family",dept,pos,HIRE,"STANDARD",null)))));
  assertEquals("invalid_transfer",code(()->staff.setDepartmentRole(officer,k(),fresh,new StaffService.DepartmentRole(ward2,null,null,null,null,null))));
  // the HR officer may not name a head: the choice waits for the director
  UUID cmd=k();var choice=new StaffService.DepartmentRole(ward2,pos2,"HEAD",null,null,null);
  Reply r=staff.setDepartmentRole(officer,cmd,fresh,choice);
  assertEquals(202,r.status());
  Map<?,?> role=(Map<?,?>)body(r).get("role");
  assertEquals("CHANGED",((Map<?,?>)body(r).get("department")).get("status"));assertEquals("WAITING_APPROVAL",role.get("status"));
  assertEquals(202,staff.setDepartmentRole(officer,cmd,fresh,choice).status(),"retry");
  assertEquals("WAITING_APPROVAL",((Map<?,?>)body(staff.setDepartmentRole(officer,k(),fresh,choice)).get("role")).get("status"),"asking again adds nothing");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.department_head_changes"));
  UUID change=UUID.fromString(String.valueOf(role.get("changeId")));
  var yes=new StaffService.StepDecision(1,true,null);
  assertEquals("permission_denied",code(()->staff.decideDepartmentHead(manager,k(),change,yes)),"m24:staff_approve alone cannot make a head");
  ok(staff.decideDepartmentHead(director,k(),change,yes));
  // the post is taken: refused unless replacing is asked for
  UUID second=activeStaff("S2","1000");
  Reply transfer=staff.setDepartmentRole(officer,k(),second,new StaffService.DepartmentRole(ward2,pos2,null,null,null,null));
  assertEquals(202,transfer.status());
  UUID moved=UUID.fromString(String.valueOf(((Map<?,?>)body(transfer).get("department")).get("changeId")));
  assertEquals("invalid_transition",code(()->staff.setDepartmentRole(officer,k(),second,new StaffService.DepartmentRole(ward2,pos2,"HEAD",null,null,null))),"transfer first");
  ok(staff.decideChange(manager,k(),moved,new StaffService.Decision(1,true,null)));
  assertEquals("department_head_exists",code(()->staff.setDepartmentRole(director,k(),second,new StaffService.DepartmentRole(ward2,null,"HEAD",null,null,null))));
  Reply replaced=staff.setDepartmentRole(director,k(),second,new StaffService.DepartmentRole(ward2,null,"HEAD",true,null,"new head"));
  assertEquals(200,replaced.status());assertEquals("APPLIED",((Map<?,?>)body(replaced).get("role")).get("status"));
 }
 @Test void nobodyDecidesTheirOwnLeaveHoursOrOvertimeWhenAColleagueEnteredThem(){
  UUID s=activeStaff("S1","400000");
  Actor self=a(member("S1",s).id(),Perm.LEAVE_DECIDE,Perm.ATTENDANCE_REVIEW,Perm.OVERTIME_AUTHORIZE);
  Map<String,Object> annual=body(ok(time.createLeaveType(manager,k(),new LeaveTypeRequest("ANNUAL",true,"1.25","30"))));
  Map<String,Object> lr=body(ok(time.requestLeave(rosterMgr,k(),new LeaveRequestIn(s,id(annual),LocalDate.parse("2026-11-16"),LocalDate.parse("2026-11-17")))));
  assertEquals("decider_is_subject",code(()->time.decideLeave(self,k(),id(lr),new TimeService.Decision(ver(lr),true,null))));
  assertTrue(asRuntime(self.id(),"UPDATE medicuria_hr.leave_requests SET status='APPROVED',decided_by='"+self.id()+"',decided_at=now(),version=version+1 WHERE id='"+id(lr)+"'").contains("m24_decider_is_subject"));
  Map<String,Object> rec=record(s,"05T07:00","05T15:00");
  assertEquals("decider_is_subject",code(()->time.decideAttendance(self,k(),id(rec),new TimeService.Decision(ver(rec),true,null))));
  assertTrue(asRuntime(self.id(),"UPDATE medicuria_hr.attendance_records SET status='APPROVED',decided_by='"+self.id()+"',decided_at=now(),version=version+1 WHERE id='"+id(rec)+"'").contains("m24_decider_is_subject"));
  LocalDate mon=LocalDate.parse("2026-11-09");
  UUID tpl=UUID.fromString((String)body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("DAY","07:00",480)))).get("id"));
  Map<String,Object> ro=body(ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,mon,mon))));
  UUID shift=id(body(ok(time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(tpl,s,mon,true)))));
  assertEquals("decider_is_subject",code(()->time.authorizeOvertime(self,k(),shift)));
  assertTrue(asRuntime(self.id(),"UPDATE medicuria_hr.roster_shifts SET overtime_authorized_by='"+self.id()+"',overtime_authorized_at=now() WHERE id='"+shift+"'").contains("m24_decider_is_subject"));
  // a colleague still can
  ok(time.decideLeave(manager,k(),id(lr),new TimeService.Decision(ver(lr),true,null)));
  ok(time.decideAttendance(attReviewer,k(),id(rec),new TimeService.Decision(ver(rec),true,null)));
  ok(time.authorizeOvertime(rosterRev,k(),shift));
 }
 /** The Approve button of the payroll approvals page: an allowance entered by a colleague is still not approved by the person it pays. */
 @Test void nobodyApprovesTheirOwnAllowanceWhenAColleagueEnteredIt(){
  UUID s=activeStaff("S1","400000");approvedRules();UUID p=openPeriod();
  Actor self=a(member("S1",s).id(),Perm.PAYROLL_APPROVE,Perm.PAYROLL_READ);
  Map<String,Object> adj=body(ok(payroll.requestAdjustment(prep,k(),new AdjustmentRequest(p,s,"ARREARS","20000","Q3 correction",null))));
  assertEquals("decider_is_subject",code(()->payroll.decideAdjustment(self,k(),id(adj),new PayrollService.Decision(ver(adj),true,null))));
  // a colleague still can
  ok(payroll.decideAdjustment(approver,k(),id(adj),new PayrollService.Decision(ver(adj),true,null)));
 }
 @Test void theHeadDecidesSwapsAfterPublicationButNeverTheirOwn(){
  Actor director=rosterRev;
  UUID h=activeStaff("H1","1000"),n=activeStaff("N1","1000"),c=activeStaff("C1","1000");
  Actor head=member("H1",h),nurse=member("N1",n);
  ok(staff.proposeDepartmentHead(director,k(),dept,new StaffService.HeadChange(h,null)));
  LocalDate mon=LocalDate.parse("2026-11-09");
  UUID tpl=UUID.fromString((String)body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("DAY","07:00",480)))).get("id"));
  Map<String,Object> ro=body(ok(time.createRoster(head,k(),new RosterRequest(dept,mon,mon))));
  UUID nurseShift=id(body(ok(time.addShift(head,k(),id(ro),new ShiftRequest(tpl,n,mon,false))))),headShift=id(body(ok(time.addShift(head,k(),id(ro),new ShiftRequest(tpl,h,mon,false)))));
  Map<String,Object> swap=body(ok(time.requestSwap(nurse,k(),new SwapRequest(n,nurseShift,c,"family event"))));
  var yes=new TimeService.Decision(1,true,null);
  assertEquals("permission_denied",code(()->time.decideSwap(head,k(),id(swap),yes)),"not before publication");
  Map<String,Object> sub=body(ok(time.submit(head,k(),id(ro),new TimeService.Transition(1))));
  ok(time.review(director,k(),id(sub),new TimeService.Decision(ver(sub),true,null)));
  Map<String,Object> own=body(ok(time.requestSwap(swapper(rosterMgr),k(),new SwapRequest(h,headShift,c,"asked by the office"))));
  assertEquals("decider_is_subject",code(()->time.decideSwap(head,k(),id(own),yes)));
  assertTrue(asRuntime(head.id(),"UPDATE medicuria_hr.roster_swap_requests SET status='REJECTED',decided_by='"+head.id()+"',decided_at=now(),decision_note='x',version=version+1 WHERE id='"+id(own)+"'").contains("m24_decider_is_subject"));
  setting("department_head_decides_swaps",0);
  assertEquals("permission_denied",code(()->time.decideSwap(head,k(),id(swap),yes)));
  setting("department_head_decides_swaps",1);
  ok(time.decideSwap(head,k(),id(swap),yes));
 }

 // ---------------------------------------------------------------- who decides (settings recruitment_approver and head_leave_approver)
 static final Map<String,Map<String,String>> ASKED=Map.of("vacancies",Map.of("job","Nurse","dept","Ward 1","count","2","closes","2027-01-01","contract","CDI","reason","two posts empty"),
  "establishment",Map.of("job","Nurse","dept","Ward 1","count","4","grade","5"),"workforce-plan",Map.of("dept","Ward 1","year","2027","job","Nurse","count","3","cost","4000000","why","growth"),
  "offers",Map.of("name","Candidate One","job","Nurse","base","150000","start","2027-02-01","expires","2027-01-15"));
 Map<String,Object> asked(StaffRecordService records,String kind){return body(ok(records.create(officer,k(),new StaffRecordService.RecordRequest(kind,null,ASKED.get(kind)))));}
 static StaffRecordService.StepRequest step(long version,String action){return new StaffRecordService.StepRequest(version,action,"n",Map.of());}
 @SuppressWarnings("unchecked") static List<Map<String,Object>> items(Map<String,Object> page){return (List<Map<String,Object>>)page.get("items");}
 long notices(Actor to){return admin.queryForObject("SELECT count(*) FROM medicuria_hr.decision_notices WHERE recipient=?",Long.class,to.id());}

 @Test void theDirectorDecidesRecruitmentUnlessTheHospitalChoseHumanResources(){
  StaffRecordService records=new StaffRecordService(db);
  Actor director=a(k(),Perm.RECRUITMENT_DECIDE,Perm.STAFF_READ,Perm.STAFF_PRIVATE_READ);
  for(String kind:ASKED.keySet()){
   Map<String,Object> r=asked(records,kind);long v=1;
   if(kind.equals("workforce-plan")){   // the finance check comes first and is payroll's, as drawn
    assertEquals("permission_denied",code(()->records.step(director,k(),id(r),step(1,"fin"))));
    ok(records.step(prep,k(),id(r),step(1,"fin")));v=2;
   }
   long version=v;
   assertEquals("permission_denied",code(()->records.step(manager,k(),id(r),step(version,"approve"))),kind);
   assertEquals("decider_must_be_independent",code(()->records.step(deciding(officer),k(),id(r),step(version,"approve"))),kind);
   assertEquals(List.of(),items(records.list(manager,kind,null,null,0,10)).getFirst().get("may"),kind);
   assertTrue(((List<?>)items(records.list(director,kind,null,null,0,10)).getFirst().get("may")).contains("approve"),kind);
   UUID cmd=k();
   ok(records.step(director,cmd,id(r),step(version,"approve")));ok(records.step(director,cmd,id(r),step(version,"approve")));
  }
  assertEquals(4,notices(officer),"the asker is told once for each decision, a repeat tells nobody again");
  Map<String,Object> open=asked(records,"vacancies");
  setting("recruitment_approver","HR");
  assertEquals("permission_denied",code(()->records.step(director,k(),id(open),step(1,"reject"))));
  ok(records.step(manager,k(),id(open),step(1,"reject")));
  Map<String,Object> other=asked(records,"vacancies");
  setting("recruitment_approver","EITHER");
  ok(records.step(director,k(),id(other),step(1,"approve")));
  assertEquals("permission_denied",code(()->records.step(director,k(),id(other),step(2,"close"))),"closing stays with Human Resources");
  ok(records.step(manager,k(),id(other),step(2,"close")));
  // payroll takes the finance check of the plan and no other step
  Map<String,Object> last=asked(records,"vacancies");
  assertEquals("permission_denied",code(()->records.step(prep,k(),id(last),step(1,"approve"))));
 }
 @Test void recruitmentWaitsInTheInboxOfWhoeverDecidesIt(){
  StaffRecordService records=new StaffRecordService(db);var api=new PendingDecisionsApi(db,clock);
  Actor director=a(k(),Perm.RECRUITMENT_DECIDE,Perm.STAFF_PRIVATE_READ),narrow=a(k(),Perm.RECRUITMENT_DECIDE);
  UUID officerFile=activeStaff("ASK1","1000");admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",officerId,officerFile);
  Map<String,Object> plan=null;
  for(String kind:ASKED.keySet()){Map<String,Object> r=asked(records,kind);if(kind.equals("workforce-plan"))plan=r;}
  Map<String,Object> post=body(ok(staff.proposeHeadcount(officer,k(),new StaffService.HeadcountProposal(pos,7,"two shifts"))));
  assertEquals(List.of("HEADCOUNT","OFFER","POSTS","VACANCY"),api.items(director).stream().map(m->(String)m.get("kind")).sorted().toList(),"a plan waits for the finance check first");
  ok(records.step(prep,k(),id(plan),step(1,"fin")));
  var all=api.items(director);
  assertEquals(5,all.size());
  for(var m:all){
   assertEquals("GivenASK1 FamilyASK1",m.get("requestedByName"));
   assertEquals("m24:recruitment_decide",m.get("decidePermission"));
   assertFalse(m.toString().contains("Candidate"),"an offer names no candidate");
  }
  assertEquals("150000",all.stream().filter(m->m.get("kind").equals("OFFER")).findFirst().orElseThrow().get("amount"));
  assertTrue(api.items(narrow).stream().noneMatch(m->m.get("kind").equals("OFFER")),"an offer is private");
  assertTrue(api.items(deciding(officer)).isEmpty(),"never the asker's own");
  assertTrue(api.items(a(managerId,Perm.STAFF_APPROVE)).isEmpty(),"not Human Resources while the director decides");
  setting("recruitment_approver","HR");
  assertTrue(api.items(director).isEmpty());assertEquals(5,api.items(a(managerId,Perm.STAFF_APPROVE)).size());
  setting("recruitment_approver","DIRECTOR");
  assertEquals(List.of(true),flags(staff.establishment(a(director.id(),Perm.RECRUITMENT_DECIDE,Perm.STAFF_READ)),"proposals"));
  assertEquals(List.of(false),flags(staff.establishment(manager),"proposals"));
  ok(staff.decideHeadcount(director,k(),id(post),new StaffService.Decision(1,true,null)));
  assertEquals(4,api.items(director).size());
 }
 @SuppressWarnings("unchecked") static List<Object> flags(Map<String,Object> page,String list){return ((List<Map<String,Object>>)page.get(list)).stream().map(x->x.get("canDecide")).toList();}

 @Test void theLeaveOfAHeadIsDecidedByWhomTheHospitalChoseAndNeverByThePersonThemselves(){
  Actor director=a(rosterRevId,Perm.DEPARTMENT_HEAD_MANAGE,Perm.LEAVE_READ);
  UUID h=activeStaff("LH1","1000"),n=activeStaff("LN1","1000");Actor head=member("LH1",h);
  ok(staff.proposeDepartmentHead(rosterRev,k(),dept,new StaffService.HeadChange(h,null)));
  UUID unpaid=id(body(ok(time.createLeaveType(manager,k(),new LeaveTypeRequest("UNPAID",false,"0","0")))));
  LocalDate from=LocalDate.parse("2026-11-16");
  Map<String,Object> ofHead=body(ok(time.requestLeave(rosterMgr,k(),new LeaveRequestIn(h,unpaid,from,from)))),ofNurse=body(ok(time.requestLeave(rosterMgr,k(),new LeaveRequestIn(n,unpaid,from,from))));
  var yes=new TimeService.Decision(1,true,null);var api=new PendingDecisionsApi(db,clock);
  Actor headDeciding=a(head.id(),Perm.LEAVE_DECIDE,Perm.DEPARTMENT_HEAD_MANAGE);
  assertEquals("decider_is_subject",code(()->time.decideLeave(headDeciding,k(),id(ofHead),yes)));
  assertEquals(List.of(String.valueOf(id(ofNurse))),api.items(headDeciding).stream().map(m->m.get("id")).toList(),"one's own leave is not offered");
  assertEquals("permission_denied",code(()->time.decideLeave(director,k(),id(ofNurse),yes)),"other leave stays with Human Resources");
  assertEquals(List.of(String.valueOf(id(ofHead))),api.items(director).stream().map(m->m.get("id")).toList());
  assertEquals("HEAD",api.items(director).getFirst().get("post"));
  assertEquals(2,api.items(manager).size(),"either may decide by default");
  setting("head_leave_approver","DIRECTOR");
  assertEquals("permission_denied",code(()->time.decideLeave(manager,k(),id(ofHead),yes)));
  assertEquals(List.of(String.valueOf(id(ofNurse))),api.items(manager).stream().map(m->m.get("id")).toList());
  for(var x:items(time.listLeave(director,null,null,0,10)))assertEquals(x.get("staffId").equals(h),x.get("canDecide"));
  ok(time.decideLeave(director,k(),id(ofHead),yes));
  assertEquals(2,notices(head),"asked about the nurse, and told the answer to the own request");assertEquals(1,notices(rosterMgr));
  setting("head_leave_approver","HR");
  assertTrue(api.items(director).isEmpty());
  ok(time.decideLeave(manager,k(),id(ofNurse),yes));
 }
 /** Staff leave: the head by default, the director where nobody leads, Human Resources always; never the person or the asker (25 December 2026). */
 @Test void theLeaveOfStaffIsDecidedByTheHeadOfTheDepartmentOrTheDirectorWhereThereIsNone(){
  Actor director=a(rosterRevId,Perm.DEPARTMENT_HEAD_MANAGE,Perm.LEAVE_READ);var api=new PendingDecisionsApi(db,clock);
  UUID h=activeStaff("SL1","1000"),n=activeStaff("SL2","1000"),m=activeStaff("SL3","1000");Actor head=member("SL1",h),nurse=member("SL2",n),mate=member("SL3",m);
  UUID unpaid=id(body(ok(time.createLeaveType(manager,k(),new LeaveTypeRequest("UNPAID",false,"0","0")))));
  java.util.function.Function<String,Map<String,Object>> asked=d->body(ok(time.requestLeave(rosterMgr,k(),new LeaveRequestIn(n,unpaid,LocalDate.parse(d),LocalDate.parse(d)))));
  var yes=new TimeService.Decision(1,true,null);
  // nobody leads the department: the director and Human Resources are told and can answer, a colleague cannot
  Map<String,Object> first=asked.apply("2026-11-16");
  assertEquals(2,admin.queryForObject("SELECT count(*) FROM medicuria_hr.decision_notices WHERE title LIKE '%Leave from%' AND recipient_job IN ('JOB_HOSPITAL_DIRECTOR','JOB_HR_OFFICER')",Long.class));
  assertEquals(List.of(String.valueOf(id(first))),api.items(director).stream().map(x->x.get("id")).toList());
  assertEquals(true,items(time.listLeave(director,null,null,0,10)).getFirst().get("canDecide"));
  assertTrue(api.items(mate).isEmpty());assertEquals("permission_denied",code(()->time.decideLeave(mate,k(),id(first),yes)));
  assertEquals("decider_is_subject",code(()->time.decideLeave(a(nurse.id(),Perm.DEPARTMENT_HEAD_MANAGE),k(),id(first),yes)));
  ok(time.decideLeave(director,k(),id(first),yes));
  // with a head: that person, without any permission, and no longer the director
  ok(staff.proposeDepartmentHead(rosterRev,k(),dept,new StaffService.HeadChange(h,null)));
  Map<String,Object> second=asked.apply("2026-11-17");
  assertEquals(1,notices(head));
  assertTrue(api.items(director).isEmpty());assertEquals("permission_denied",code(()->time.decideLeave(director,k(),id(second),yes)));
  assertEquals(List.of(String.valueOf(id(second))),api.items(head).stream().map(x->x.get("id")).toList());
  assertEquals(List.of(true),items(time.listLeave(head,null,"SUBMITTED",0,10)).stream().map(x->x.get("canDecide")).toList());
  ok(time.decideLeave(head,k(),id(second),yes));
  assertTrue(items(time.listLeave(head,null,"APPROVED",0,10)).stream().allMatch(x->Boolean.TRUE.equals(x.get("canEnd"))));
  // the hospital keeps it with Human Resources
  setting("staff_leave_approver","HR");
  Map<String,Object> third=asked.apply("2026-11-18");
  assertTrue(api.items(head).isEmpty());assertEquals("permission_denied",code(()->time.decideLeave(head,k(),id(third),yes)));
  ok(time.decideLeave(manager,k(),id(third),yes));
 }
 // ---------------------------------------------------------------- what a person asks about themselves (V1560)
 @Test void ownResignationTransferOvertimeAndBadgeAreCarriedOutByOneOtherPerson(){
  var leaving=new LeavingService(db,staff);var sr=new SelfRequestService(db,time,staff,leaving);
  UUID r=activeStaff("OR1","1000"),t=activeStaff("OR2","1000"),w=activeStaff("OR3","1000");
  Actor resigns=member("OR1",r),moves=member("OR2",t),works=member("OR3",w);
  UUID ward2=id(body(ok(staff.createDepartment(officer,k(),new DeptRequest("WARD2","Ward 2"))))),pos2=id(body(ok(staff.createPosition(officer,k(),new PositionRequest("MIDWIFE","Midwife",ward2)))));
  LocalDate today=LocalDate.ofInstant(clock.instant(),java.time.ZoneId.of("UTC"));
  var yes=new SelfRequestService.SelfRequestDecision(1,true,null);
  // resignation: the approved leaving case opens with the approval, nobody else is needed
  assertEquals("work_date_required",code(()->sr.file(resigns,k(),new SelfRequestService.SelfRequestIn("RESIGNATION","new job",null,null,null,null,null,null))));
  var leave=new SelfRequestService.SelfRequestIn("RESIGNATION","new job",today.plusDays(30),null,null,null,null,null);
  UUID resignation=id(body(ok(sr.file(resigns,k(),leave))));
  assertEquals("duplicate_record",code(()->sr.file(resigns,k(),leave)));
  assertEquals("permission_denied",code(()->sr.decide(attReviewer,k(),resignation,yes)));
  assertEquals("decider_must_be_independent",code(()->sr.decide(a(resigns.id(),Perm.STAFF_APPROVE),k(),resignation,yes)));
  UUID cmd=k();for(int i=0;i<2;i++)ok(sr.decide(manager,cmd,resignation,yes));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.leaving_cases WHERE staff_id=? AND status='APPROVED' AND reason_kind='RESIGNATION' AND access_ends_at IS NOT NULL",r),"once, also after a retry");
  // transfer: today, so it is carried out at once
  assertEquals("invalid_transfer",code(()->sr.file(moves,k(),new SelfRequestService.SelfRequestIn("TRANSFER","closer to home",today,null,null,null,ward2,pos))));
  UUID transfer=id(body(ok(sr.file(moves,k(),new SelfRequestService.SelfRequestIn("TRANSFER","closer to home",today,null,null,null,ward2,pos2)))));
  ok(sr.decide(manager,k(),transfer,yes));
  assertEquals(ward2,staff.get(manager,t).get("departmentId"));
  // the database itself refuses a change that names a request it does not fit
  assertTrue(asRuntime(managerId,"INSERT INTO medicuria_hr.staff_changes(id,cell_id,facility_id,staff_id,kind,effective_date,reason,status,requested_by,version,self_request_id) VALUES (gen_random_uuid(),'"+cell+"','"+facility+"','"+w+"','TERMINATE','"+today+"','x','REQUESTED','"+managerId+"',1,'"+transfer+"')").contains("m24_own_request"));
  // overtime: entered by payroll, never approved by the person who worked, then an attendance record that is still reviewed
  UUID extra=id(body(ok(sr.enterOvertime(prep,k(),new SelfRequestService.OvertimeIn(w,today.minusDays(1),java.time.LocalTime.parse("20:00"),java.time.LocalTime.parse("01:00"),"two emergencies")))));
  assertEquals("decider_must_be_independent",code(()->sr.decide(a(prepId,Perm.ATTENDANCE_REVIEW),k(),extra,yes)));
  assertEquals("decider_is_subject",code(()->sr.decide(a(works.id(),Perm.ATTENDANCE_REVIEW),k(),extra,yes)));
  assertEquals("permission_denied",code(()->sr.enterOvertime(reader,k(),new SelfRequestService.OvertimeIn(w,today,java.time.LocalTime.NOON,java.time.LocalTime.MIDNIGHT,"xxx"))));
  ok(sr.decide(attReviewer,k(),extra,yes));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.attendance_records WHERE staff_id=? AND status='CAPTURED' AND clock_out-clock_in=interval '5 hours'",w));
  assertEquals("APPROVED",items(sr.overtime(reader)).getFirst().get("status"));
  // a new badge, and the lists the person picks from
  UUID badge=id(body(ok(sr.file(works,k(),new SelfRequestService.SelfRequestIn("BADGE_NEW","the photo changed",null,null,null,null,null,null)))));
  ok(sr.decide(officer,k(),badge,yes));
  assertEquals(1,((List<?>)sr.choices(works).get("colleagues")).size(),"the colleague of the same department; the one who moved is gone");
  assertTrue(notices(works)>=1);
 }
 @Test void aWaitingChangeOfHeadTellsTheScreenWhoCanConfirmIt(){
  UUID h=activeStaff("CH1","1000");
  setBySecond("department_head_two_person",1);
  Actor director=a(rosterRevId,Perm.DEPARTMENT_HEAD_MANAGE,Perm.STAFF_READ,Perm.STAFF_APPROVE);
  Map<String,Object> change=body(ok(staff.proposeDepartmentHead(director,k(),dept,new StaffService.HeadChange(h,null))));
  assertEquals(false,items(staff.departmentHeads(director)).getFirst().get("pendingCanDecide"),"never the person who asked");
  assertEquals(true,items(staff.departmentHeads(manager)).getFirst().get("pendingCanDecide"));
  assertEquals(false,items(staff.departmentHeads(reader)).getFirst().get("pendingCanDecide"));
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",managerId,h);
  assertEquals(false,items(staff.departmentHeads(manager)).getFirst().get("pendingCanDecide"),"nobody confirms their own post");
  admin.update("UPDATE medicuria_hr.staff SET user_ref=NULL WHERE id=?",h);
  ok(staff.decideDepartmentHead(manager,k(),id(change),new StaffService.StepDecision(1,true,null)));
  assertEquals(1,notices(director));
 }
 @Test void whoeverEnteredThroughTheGateIsOnDutyAndLeaveTodayIsCountedOnTheServer(){
  Actor dir=a(k(),Perm.ON_DUTY_READ);
  UUID gate=activeStaff("GD1","1000"),both=activeStaff("GD2","1000"),left=activeStaff("GD3","1000");
  Instant in=Instant.now().minusSeconds(1800);
  Actor guard=a(k(),Perm.GATE_RECORD);
  for(UUID s:List.of(gate,both,left))db.scoped(guard,()->db.jdbc.update("INSERT INTO medicuria_hr.gate_visits(id,cell_id,facility_id,staff_id,entered_at,entry_gate,entry_witness,entry_method) VALUES (?,?,?,?,?,'MAIN',?,'BADGE')",k(),cell,facility,s,Timestamp.from(in),guard.id()));
  LocalDate day=in.atZone(ZoneOffset.UTC).toLocalDate();
  UUID closed=id(body(ok(time.capture(attendance,k(),new AttendanceRequest(left,day,in,in.plusSeconds(60),"MANUAL",null)))));
  db.scoped(guard,()->db.jdbc.update("UPDATE medicuria_hr.gate_visits SET exited_at=?,exit_gate='MAIN',exit_witness=?,exit_method='BADGE',attendance_id=? WHERE staff_id=?",Timestamp.from(in.plusSeconds(60)),guard.id(),closed,left));
  ok(time.capture(attendance,k(),new AttendanceRequest(both,day,in,null,"MANUAL",null)));
  assertEquals(2L,((Number)time.onDutyNow(dir).get("onDuty")).longValue(),"one person counts once");
  assertEquals(0L,time.staffFigures(dir,90).get("onLeaveToday"));
  // Without a number of days the hospital's own warning time counts (setting hr_expiry_warning_days), beyond a year too.
  assertEquals(90,time.staffFigures(dir,null).get("withinDays"));
  ok(new FacilitySettings(db).change(a(k(),Perm.SETTINGS_MANAGE),k(),"hr_expiry_warning_days",new FacilitySettings.Change(400,settingVersion("hr_expiry_warning_days"),"Renewals take a year")));
  assertEquals(400,time.staffFigures(dir,null).get("withinDays"));assertEquals(30,time.staffFigures(dir,30).get("withinDays"));
  UUID unpaid=id(body(ok(time.createLeaveType(manager,k(),new LeaveTypeRequest("UNPAID",false,"0","0")))));
  LocalDate today=LocalDate.now(ZoneOffset.UTC);
  Map<String,Object> l=body(ok(time.requestLeave(rosterMgr,k(),new LeaveRequestIn(gate,unpaid,today.minusDays(3),today.plusDays(3)))));
  assertEquals(0L,time.staffFigures(dir,90).get("onLeaveToday"),"not before it is approved");
  ok(time.decideLeave(manager,k(),id(l),new TimeService.Decision(1,true,null)));
  assertEquals(1L,time.staffFigures(dir,90).get("onLeaveToday"));
 }
 @Test void theStatisticianReadsHowManyStaffAreInPostAndNoName(){
  Actor stat=a(k(),Perm.STATISTICS_READ);var figures=new StaffStatistics(db,clock);
  activeStaff("SS1","1000");UUID two=activeStaff("SS2","1000"),off=activeStaff("SS3","1000");
  ok(staff.onboard(officer,k(),new OnboardRequest("SS4","Given","Family",dept,pos,HIRE,"STANDARD",null)));
  LocalDate day=LocalDate.ofInstant(clock.instant(),ZoneOffset.UTC);
  assertEquals("3",inPost(figures.report(stat,"staff",day.toString(),day.toString(),"UTC")),"a person still being taken on is not in post");
  assertEquals("0",inPost(figures.report(stat,"staff",HIRE.minusDays(1).toString(),HIRE.minusDays(1).toString(),"UTC")),"nobody before the first hire: a real zero");
  admin.update("UPDATE medicuria_hr.staff SET classification='CONFIDENTIAL' WHERE id=?",off);
  Map<String,Object> r=figures.report(stat,"staff",day.toString(),day.plusDays(20).toString(),"UTC");
  assertEquals("2",inPost(r),"a confidential file stays hidden, and the label says so");
  assertEquals(List.of(Map.of(),Map.of("service","WARD1")),((List<?>)r.get("rows")).stream().map(x->((Map<?,?>)x).get("breakdown")).toList());
  assertFalse(r.toString().contains("SS1")||r.toString().contains(two.toString()),"numbers only");
  assertEquals("permission_denied",code(()->figures.report(a(k(),Perm.ON_DUTY_READ),"staff",day.toString(),day.toString(),"UTC")));
  assertEquals("permission_denied",code(()->staff.get(stat,two)),"the right opens no file");
  assertEquals(404,assertThrows(StaffStatistics.Refused.class,()->figures.report(stat,"pay",day.toString(),day.toString(),"UTC")).status);
  assertEquals(400,assertThrows(StaffStatistics.Refused.class,()->figures.report(stat,"staff",day.toString(),day.minusDays(1).toString(),"UTC")).status);
 }
 private static Object inPost(Map<String,Object> r){return ((Map<?,?>)((List<?>)r.get("rows")).getFirst()).get("value");}
 @Test void anUncheckedPayrollRunIsNotOfferedAndTheOwnPayQuestionIsAnnounced(){
  activeStaff("PR1","400000");approvedRules();UUID p=openPeriod();
  Map<String,Object> run=body(ok(payroll.calculate(prep,k(),p)));
  Map<String,Object> sent=body(ok(payroll.submit(prep,k(),id(run),new PayrollService.Transition(ver(run)))));
  var api=new PendingDecisionsApi(db,clock);
  assertTrue(api.items(approver).isEmpty(),"the accountant has not checked it yet");
  Map<String,Object> done=body(ok(payroll.check(accountant,k(),id(sent),new PayrollService.Transition(ver(sent)))));
  assertTrue(api.items(accountant).isEmpty(),"the checker does not approve");
  var item=api.items(approver).getFirst();
  assertEquals(true,item.get("ownPayUnknown"));assertEquals(CUR,item.get("currency"));assertNotNull(item.get("amount"));
  assertEquals("own_pay_unknown",code(()->payroll.decide(approver,k(),id(done),new PayrollService.Decision(ver(done),true,null))));
  ok(payroll.decide(approver,k(),id(done),new PayrollService.Decision(ver(done),true,null,true)));
  assertEquals(1,notices(prep));
 }
 @Test void theRegisterOfDecisionsKeepsAskerReasonAndAmount(){
  StaffRecordService records=new StaffRecordService(db);
  Actor director=a(k(),Perm.RECRUITMENT_DECIDE,Perm.STAFF_PRIVATE_READ);
  Map<String,Object> v=asked(records,"vacancies"),o=asked(records,"offers"),h=body(ok(staff.proposeHeadcount(officer,k(),new StaffService.HeadcountProposal(pos,7,"two shifts"))));
  ok(records.step(director,k(),id(v),step(1,"reject")));ok(records.step(director,k(),id(o),step(1,"approve")));
  ok(records.step(manager,k(),id(o),step(2,"send")));   // a later step by somebody else keeps the decision in the register
  ok(staff.decideHeadcount(director,k(),id(h),new StaffService.Decision(1,false,"next year")));
  var mine=new PendingDecisionsApi(db,clock).decided(director,Instant.now().minusSeconds(600),Instant.now().plusSeconds(600));
  Map<String,Map<String,Object>> by=new HashMap<>();for(var m:mine)by.put((String)m.get("kind"),m);
  assertEquals(Set.of("VACANCY","OFFER","HEADCOUNT"),by.keySet());
  assertEquals(List.of("REJECTED","n","two posts empty"),List.of(by.get("VACANCY").get("decision"),by.get("VACANCY").get("note"),by.get("VACANCY").get("reason")));
  assertEquals("APPROVED",by.get("OFFER").get("decision"));assertEquals("150000",by.get("OFFER").get("amount"));
  assertEquals("next year",by.get("HEADCOUNT").get("note"));
  for(var m:mine)assertEquals(officerId.toString(),m.get("requestedBy"));
 }
 /** The notification service is a stand-in: away first, then it takes the message. */
 @Test void aDecisionNoticeIsSentOnceAndTriedAgainWhenTheServiceIsAway()throws Exception{
  StaffRecordService records=new StaffRecordService(db);
  ok(records.step(deciding(manager),k(),id(asked(records,"vacancies")),step(1,"approve")));
  admin.update("DELETE FROM medicuria_hr.decision_notices WHERE recipient IS NULL"); // the question to the deciders is tested on its own
  List<DecisionNoticeWorker.Notice> got=new ArrayList<>();var answer=new DecisionNoticeWorker.Answer[]{DecisionNoticeWorker.Answer.UNREACHABLE};
  var worker=new DecisionNoticeWorker(db,n->{got.add(n);return answer[0];},60000);
  assertEquals(0,new DecisionNoticeWorker(db,null,60000).runOnce(),"not configured: the notice waits");
  assertEquals(0,worker.runOnce());assertEquals(0,worker.runOnce());
  assertEquals(1,got.size(),"the next try waits its turn");
  admin.update("UPDATE medicuria_hr.decision_notices SET next_attempt_at=clock_timestamp()");answer[0]=DecisionNoticeWorker.Answer.DELIVERED;
  assertEquals(1,worker.runOnce());
  admin.update("UPDATE medicuria_hr.decision_notices SET next_attempt_at=clock_timestamp()");
  assertEquals(0,worker.runOnce());
  assertEquals(got.get(0).id(),got.get(1).id(),"the same id, so no second message");
  assertEquals(officerId,got.get(0).recipient());assertEquals("Vacancy: approved / Offre d’emploi : approuvée",got.get(0).title());
  assertThrows(DataAccessException.class,()->db.scoped(manager,()->db.jdbc.update("UPDATE medicuria_hr.decision_notices SET body='x'")),"the words never change");
  assertEquals(0,(int)db.scoped(new Actor(managerId,cell,k(),Set.of()),()->db.rows("SELECT id FROM medicuria_hr.decision_notices").size()),"another facility sees nothing");
 }
 /** The change history says who changed a setting, from which value to which and why, and never shows the changes of another hospital. */
 @Test @SuppressWarnings("unchecked") void settingHistoryTellsWhoChangedWhatInThisHospitalOnly(){
  SettingHistory history=new SettingHistory(db);
  Actor manager=a(k(),Perm.RULES_MANAGE,Perm.ROSTER_READ),elsewhere=new Actor(k(),cell,k(),Set.of(Perm.ROSTER_READ));
  ok(new FacilitySettings(db).change(manager,k(),"shift_template_minutes",new FacilitySettings.Change(720L,0L,"First value of the test")));
  ok(new FacilitySettings(db).change(manager,k(),"shift_template_minutes",new FacilitySettings.Change(600L,1L,"Second value of the test")));
  var items=(List<Map<String,Object>>)history.list(manager,null,null,null,0,50).get("items");
  assertEquals(2,items.size());
  var last=items.getFirst();
  assertEquals("shift_template_minutes",last.get("key"));assertEquals("CHANGED",last.get("step"));assertEquals(2L,((Number)last.get("version")).longValue());
  assertEquals(720L,((Number)last.get("previousValue")).longValue());assertEquals(600L,((Number)last.get("value")).longValue());
  assertEquals(manager.id().toString(),String.valueOf(last.get("actorId")));assertEquals("Second value of the test",last.get("reason"));assertNotNull(last.get("occurredAt"));
  assertNull(items.get(1).get("previousValue"),"before the first change the standard value was in force");
  var page=history.list(manager,Instant.parse("2000-01-01T00:00:00Z"),null,manager.id(),0,1);
  assertEquals(1,((List<?>)page.get("items")).size());assertEquals(1,page.get("nextOffset"));
  assertEquals(List.of(),history.list(manager,null,null,UUID.randomUUID(),0,50).get("items"),"another person changed nothing");
  assertEquals(List.of(),history.list(elsewhere,null,null,null,0,50).get("items"),"another hospital sees nothing");
 }

 /** A value that a second person approves appears twice in the history: asked for by one person, approved by the other. */
 @Test @SuppressWarnings("unchecked") void settingHistoryShowsTheQuestionAndTheApproval(){
  FacilitySettings fs=new FacilitySettings(db);Actor asks=a(k(),Perm.RULES_MANAGE,Perm.ROSTER_READ),decides=a(k(),Perm.RULES_MANAGE,Perm.ROSTER_READ);
  assertEquals(202,fs.change(asks,k(),"min_rest_hours",new FacilitySettings.Change(12L,0L,"Asked for in the test")).status());
  UUID proposal=(UUID)((Map<String,Object>)settingNamed(fs.view(decides),"min_rest_hours").get("proposal")).get("proposalId");
  ok(fs.decide(decides,k(),"min_rest_hours",new FacilitySettings.Decision(proposal,"APPROVE",null)));
  var items=(List<Map<String,Object>>)new SettingHistory(db).list(asks,null,null,null,0,50).get("items");
  assertEquals(List.of("APPROVED","PROPOSED"),items.stream().map(x->x.get("step")).toList());
  assertEquals(List.of(decides.id().toString(),asks.id().toString()),items.stream().map(x->String.valueOf(x.get("actorId"))).toList());
  for(var x:items){assertEquals("min_rest_hours",x.get("key"));assertEquals(12L,((Number)x.get("value")).longValue());assertNull(x.get("previousValue"));}
 }
}
