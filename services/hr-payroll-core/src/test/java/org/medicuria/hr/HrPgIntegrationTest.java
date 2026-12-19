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
 final UUID officerId=UUID.randomUUID(),managerId=UUID.randomUUID(),rosterMgrId=UUID.randomUUID(),rosterRevId=UUID.randomUUID(),prepId=UUID.randomUUID(),approverId=UUID.randomUUID(),
  rulesMakerId=UUID.randomUUID(),rulesCheckerId=UUID.randomUUID(),instructorId=UUID.randomUUID(),confirmerId=UUID.randomUUID(),reconcilerId=UUID.randomUUID(),attId=UUID.randomUUID(),attRevId=UUID.randomUUID();
 Actor officer,officerConf,manager,rosterMgr,rosterRev,prep,approver,rulesMaker,rulesChecker,instructor,confirmer,reconciler,attendance,attReviewer,exporter,reader;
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
   for(Path f:files.filter(x->x.toString().endsWith(".sql")).sorted().toList())s.execute(Files.readString(f));   // V001, V002, ... exactly as the migration role applies them
  }
  DriverManagerDataSource rds=new DriverManagerDataSource(url,runtimeUser,runtimePassword);runtimeDs=rds;
  clock=new MutableClock();
  db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),clock,"medicuria_hr_runtime","UTC");
  staff=new StaffService(db);time=new TimeService(db,11);payroll=new PayrollService(db,time);
  officer=a(officerId,Perm.STAFF_MANAGE,Perm.CONTRACT_MANAGE,Perm.STAFF_READ,Perm.COMP_READ);
  officerConf=a(officerId,Perm.STAFF_MANAGE,Perm.CONTRACT_MANAGE,Perm.STAFF_READ,Perm.COMP_READ,Perm.CONFIDENTIAL_READ);
  manager=a(managerId,Perm.STAFF_APPROVE,Perm.CONTRACT_APPROVE,Perm.STAFF_READ,Perm.COMP_READ,Perm.LEAVE_DECIDE,Perm.LEAVE_READ,Perm.CONFIDENTIAL_READ);
  rosterMgr=a(rosterMgrId,Perm.ROSTER_MANAGE,Perm.ROSTER_READ,Perm.LEAVE_REQUEST,Perm.LEAVE_READ);
  rosterRev=a(rosterRevId,Perm.ROSTER_REVIEW,Perm.ROSTER_READ,Perm.OVERTIME_AUTHORIZE);
  prep=a(prepId,Perm.PAYROLL_PREPARE,Perm.PAYROLL_READ);
  approver=a(approverId,Perm.PAYROLL_APPROVE,Perm.PAYROLL_READ);
  rulesMaker=a(rulesMakerId,Perm.RULES_MANAGE,Perm.PAYROLL_READ);rulesChecker=a(rulesCheckerId,Perm.RULES_APPROVE,Perm.PAYROLL_READ);
  instructor=a(instructorId,Perm.PAYMENT_INSTRUCT,Perm.PAYROLL_READ);confirmer=a(confirmerId,Perm.PAYMENT_CONFIRM,Perm.PAYROLL_READ);reconciler=a(reconcilerId,Perm.RECONCILE,Perm.PAYROLL_READ);
  attendance=a(attId,Perm.ATTENDANCE_CAPTURE);attReviewer=a(attRevId,Perm.ATTENDANCE_REVIEW);
  exporter=a(UUID.randomUUID(),Perm.EXPORT,Perm.PAYROLL_READ);
  reader=a(UUID.randomUUID(),Perm.STAFF_READ,Perm.PAYROLL_READ,Perm.ROSTER_READ,Perm.LEAVE_READ);
  dept=id(body(ok(staff.createDepartment(officer,k(),new DeptRequest("WARD1","Ward 1")))));
  pos=id(body(ok(staff.createPosition(officer,k(),new PositionRequest("NURSE","Nurse",dept)))));
 }
 Actor a(UUID id,String...p){return new Actor(id,cell,facility,Set.copyOf(Arrays.stream(p).filter(Objects::nonNull).toList()));}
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
 Map<String,Object> submittedRun(UUID period){
  Map<String,Object> run=body(ok(payroll.calculate(prep,k(),period)));
  return body(ok(payroll.submit(prep,k(),id(run),new PayrollService.Transition(ver(run)))));
 }
 Map<String,Object> approvedRun(String...bases){
  for(int i=0;i<bases.length;i++)activeStaff("S"+(i+1),bases[i]);
  approvedRules();UUID p=openPeriod();Map<String,Object> sub=submittedRun(p);
  return body(ok(payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),true,null))));
 }
 String st(String table,UUID id){return admin.queryForObject("SELECT status FROM medicuria_hr."+table+" WHERE id=?",String.class,id);}
 long count(String sql,Object...args){return admin.queryForObject(sql,Long.class,args);}

 // ---------------------------------------------------------------- workforce, lifecycle, security of records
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
 @Test void compensationAndConfidentialRecordsAreProtectedAtApiAndDatabaseLevel()throws Exception{
  UUID s=activeStaff("S1","400000");
  assertFalse(staff.get(reader,s).containsKey("contracts"),"no compensation without comp_read");
  assertTrue(staff.get(officer,s).containsKey("contracts"));
  var page=staff.list(reader,null,null,null,0,25);
  assertFalse(page.toString().contains("400000"),"directory never shows pay");
  assertFalse(db.encode(admin.queryForList("SELECT details::text FROM medicuria_hr.audit_events")).contains("400000"),"amounts never reach audit/outbox");
  assertFalse(db.encode(admin.queryForList("SELECT payload::text FROM medicuria_hr.outbox")).contains("400000"));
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
  Map<String,Object> run=approvedRun("400000","250000.50");
  assertEquals("APPROVED",run.get("status"));
  var lines=payroll.getRun(prep,id(run));
  @SuppressWarnings("unchecked") List<Map<String,Object>> ls=(List<Map<String,Object>>)lines.get("lines");
  // basic 400000 + housing 50000 = 450000 gross; tax 10% of gross = 45000; social 4% of basic = 16000 (below cap) => net 389000
  Map<String,Object> s1=ls.stream().filter(l->"S1".equals(l.get("staffNumber"))).findFirst().orElseThrow();
  assertEquals(0,new BigDecimal("450000").compareTo((BigDecimal)s1.get("gross")));
  assertEquals(0,new BigDecimal("389000").compareTo((BigDecimal)s1.get("net")));
  // 250000.50: scale 0 half-up per line => basic 250001, +50000 = 300001, tax 30000, social min(10000,20000)=10000 => net 260001
  Map<String,Object> s2=ls.stream().filter(l->"S2".equals(l.get("staffNumber"))).findFirst().orElseThrow();
  assertEquals(0,new BigDecimal("260001").compareTo((BigDecimal)s2.get("net")));
  assertEquals(0,new BigDecimal("649001").compareTo((BigDecimal)run.get("totalNet")));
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
  Map<String,Object> sub=body(ok(payroll.submit(prep,k(),id(run),new PayrollService.Transition(ver(run)))));
  ok(payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),true,null)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.payroll_runs SET total_employer_charges=0 WHERE id=?",id(run)),"employer total is immutable");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.payroll_lines SET employer_charges=0"),"lines are append-only");
  // wrong role is refused; another facility sees no run
  assertEquals("permission_denied",code(()->payroll.getRun(a(UUID.randomUUID(),Perm.STAFF_READ),id(run))));
  assertEquals("permission_denied",code(()->payroll.listRuns(a(UUID.randomUUID(),Perm.STAFF_READ),null,0,10)));
  Actor elsewhere=new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Set.of(Perm.PAYROLL_READ));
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
 @Test void makerCheckerRunApprovalLocksPeriodAndSeparatesDuties(){
  activeStaff("S1","400000");approvedRules();UUID p=openPeriod();
  Map<String,Object> run=body(ok(payroll.calculate(prep,k(),p)));
  assertEquals("run_already_live",code(()->payroll.calculate(prep,k(),p)));
  assertEquals("invalid_transition",code(()->payroll.decide(approver,k(),id(run),new PayrollService.Decision(ver(run),true,null))),"must be submitted first");
  Map<String,Object> sub=body(ok(payroll.submit(prep,k(),id(run),new PayrollService.Transition(ver(run)))));
  Actor prepAsApprover=a(prepId,Perm.PAYROLL_APPROVE);
  assertEquals("approver_must_be_independent",code(()->payroll.decide(prepAsApprover,k(),id(sub),new PayrollService.Decision(ver(sub),true,null))));
  assertEquals("permission_denied",code(()->payroll.decide(prep,k(),id(sub),new PayrollService.Decision(ver(sub),true,null))));
  // tampering with stored lines after calculation is detected at approval (batch hash)
  admin.execute("ALTER TABLE medicuria_hr.payroll_lines DISABLE TRIGGER payroll_lines_immutable");
  admin.update("UPDATE medicuria_hr.payroll_lines SET gross=gross+1,net=net+1 WHERE run_id=?",id(sub));
  assertEquals("evidence_mismatch",code(()->payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),true,null))));
  admin.update("UPDATE medicuria_hr.payroll_lines SET gross=gross-1,net=net-1 WHERE run_id=?",id(sub));
  admin.execute("ALTER TABLE medicuria_hr.payroll_lines ENABLE TRIGGER payroll_lines_immutable");
  Map<String,Object> ap=body(ok(payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),true,null))));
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
  Map<String,Object> fin=body(ok(payroll.decide(approver,k(),id(r),new PayrollService.Decision(ver(r),true,null))));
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
  Map<String,Object> ap=body(ok(payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),true,null))));
  assertEquals("permission_denied",code(()->payroll.exportRun(prep,k(),id(ap))));
  String csv=(String)body(ok(payroll.exportRun(exporter,k(),id(ap)))).get("content");
  assertTrue(csv.contains("'=cmd|x"),csv);assertFalse(csv.contains(",=cmd"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_hr.audit_events WHERE action='EXPORT'"));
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
  Map<String,Object> sub=body(ok(payroll.submit(prep,k(),id(run),new PayrollService.Transition(ver(run)))));
  Actor a2=a(UUID.randomUUID(),Perm.PAYROLL_APPROVE);
  CyclicBarrier gate2=new CyclicBarrier(2);
  Future<String> g1=pool.submit(()->{gate2.await();try{return "OK"+payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),true,null)).status();}catch(Violation v){return v.code();}});
  Future<String> g2=pool.submit(()->{gate2.await();try{return "OK"+payroll.decide(a2,k(),id(sub),new PayrollService.Decision(ver(sub),true,null)).status();}catch(Violation v){return v.code();}});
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
  assertEquals("reviewer_must_be_independent",code(()->time.review(a(rosterMgrId,Perm.ROSTER_REVIEW),k(),id(sub),new TimeService.Decision(ver(sub),true,null))));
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
  assertEquals("attendance_overlap",code(()->payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),true,null))));
  assertTrue(asRuntime(approverId,"UPDATE medicuria_hr.payroll_runs SET status='APPROVED',approved_by='"+approverId+"',approved_at=now(),version=version+1 WHERE id='"+id(sub)+"'").contains("m24_attendance_overlap"));
  ok(payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),false,"recalculate: overlapping attendance")));
  // a run approved before the migration cannot be sent for payment; reversal reopens the period
  Map<String,Object> sub2=submittedRun(p);
  Map<String,Object> ap=body(ok(payroll.decide(approver,k(),id(sub2),new PayrollService.Decision(ver(sub2),true,null))));
  legacyRun(id(ap));
  assertEquals("attendance_overlap",code(()->payroll.instruct(instructor,k(),id(ap),new PayrollService.Transition(ver(ap)))));
  String pay="INSERT INTO medicuria_hr.payment_instructions(id,cell_id,facility_id,run_id,staff_id,period_id,reference,amount,currency,account_mask,status,instructed_by,version) "+
   "SELECT gen_random_uuid(),cell_id,facility_id,run_id,staff_id,'"+p+"','SYNTH-0001',net,currency,'****','INSTRUCTED','"+instructorId+"',1 FROM medicuria_hr.payroll_lines WHERE run_id='"+id(ap)+"' AND staff_id='%s'";
  assertTrue(asRuntime(instructorId,pay.formatted(s)).contains("m24_attendance_overlap"));
  assertEquals("OK",asRuntime(instructorId,pay.formatted(monthly)),"an unaffected employee is not blocked");
  ok(payroll.reverse(approver,k(),id(ap),new ReverseRequest(ver(ap),"recalculate: overlapping attendance")));
  Map<String,Object> sub3=submittedRun(p);
  assertEquals(0,new BigDecimal("50800").compareTo(admin.queryForObject("SELECT gross FROM medicuria_hr.payroll_lines WHERE run_id=? AND staff_id=?",BigDecimal.class,id(sub3),s)));
  Map<String,Object> good=body(ok(payroll.decide(approver,k(),id(sub3),new PayrollService.Decision(ver(sub3),true,null))));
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
  Map<String,Object> sub=submittedRun(p);UUID run=id(sub);
  UUID stranger=UUID.randomUUID();
  String approveAs="UPDATE medicuria_hr.payroll_runs SET status='APPROVED',approved_by='%s',approved_at=now(),version=version+1 WHERE id='"+run+"'";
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
  Map<String,Object> s2=body(ok(payroll.submit(submitterB,k(),id(r2),new PayrollService.Transition(ver(r2)))));
  assertEquals(otherPrep.toString(),String.valueOf(s2.get("submittedBy")));
  assertEquals("approver_must_be_independent",code(()->payroll.decide(submitterB,k(),id(s2),new PayrollService.Decision(ver(s2),true,null))),"service refuses submitter-approver");
  assertTrue(asRuntime(otherPrep,"UPDATE medicuria_hr.payroll_runs SET status='APPROVED',approved_by='"+otherPrep+"',approved_at=now(),version=version+1 WHERE id='"+id(s2)+"'").contains("m24_maker_checker"),"database refuses submitter-approver");
  // a run cannot be inserted in another person's name
  assertTrue(asRuntime(stranger,"INSERT INTO medicuria_hr.payroll_runs(id,cell_id,facility_id,period_id,rule_set_id,run_no,status,currency,staff_count,total_gross,total_net,batch_hash,prepared_by,version) "+
   "SELECT gen_random_uuid(),cell_id,facility_id,period_id,rule_set_id,9,'CALCULATED',currency,staff_count,total_gross,total_net,batch_hash,prepared_by,1 FROM medicuria_hr.payroll_runs WHERE id='"+run+"'").contains("m24_maker_checker"),"maker must be the session actor");
  // approve for real, then the decision identity is frozen and reversal is bound to an independent actor
  Map<String,Object> ap=body(ok(payroll.decide(approver,k(),id(sub),new PayrollService.Decision(ver(sub),true,null))));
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
  Map<String,Object> s1r=body(ok(payroll.submit(prep,k(),id(r1),new PayrollService.Transition(ver(r1)))));
  ok(payroll.decide(approver,k(),id(s1r),new PayrollService.Decision(ver(s1r),true,null)));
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
  Actor other=new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Set.of(Perm.PAYROLL_READ));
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
  Map<String,Object> s2=body(ok(payroll.submit(prep,k(),id(r2),new PayrollService.Transition(ver(r2)))));
  Map<String,Object> a2=body(ok(payroll.decide(approver,k(),id(s2),new PayrollService.Decision(ver(s2),true,null))));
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
  // suspension revokes authority immediately
  Map<String,Object> cur=staff.get(manager,s2);
  Map<String,Object> sus=body(ok(staff.requestChange(officer,k(),s2,new ChangeRequest(ver(cur),"SUSPEND",LocalDate.parse("2026-11-09"),"investigation",null,null))));
  ok(staff.decideChange(manager,k(),id(sus),new StaffService.Decision(ver(sus),true,null)));
  assertEquals(0,((List<?>)time.shiftAuthority(feed,60).get("shifts")).size());
  assertEquals(List.of("ON_APPROVED_LEAVE","STAFF_NOT_ACTIVE"),((List<?>)time.shiftAuthority(feed,60).get("withheld")).stream().map(x->String.valueOf(((Map<?,?>)x).get("reason"))).sorted().toList());
  // gates: permission, horizon bounds, tenant isolation
  assertEquals("permission_denied",code(()->time.shiftAuthority(reader,60)));
  assertEquals("invalid_pagination",code(()->time.shiftAuthority(feed,0)));
  assertEquals("invalid_pagination",code(()->time.shiftAuthority(feed,1441)));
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
  assertEquals(0L,count("SELECT count(*) FROM information_schema.columns WHERE table_schema='medicuria_hr' AND column_name ~* '(iban|account_number|card|pan|password)'"),"no raw financial identifiers in the schema");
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
  FacilitySettings fs=new FacilitySettings(db);Actor manager=a(k(),Perm.ROSTER_MANAGE,Perm.ROSTER_READ),viewer=a(k(),Perm.ROSTER_READ),elsewhere=new Actor(k(),cell,UUID.randomUUID(),Set.of(Perm.ROSTER_READ));
  assertEquals(480L,((Number)setting(fs.view(viewer)).get("value")).longValue());assertEquals(Boolean.FALSE,fs.view(viewer).get("canEdit"));
  var c=new FacilitySettings.Change(720,0L,"Local working rule");
  assertEquals("permission_denied",code(()->fs.change(viewer,k(),"shift_template_minutes",c)));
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
  FacilitySettings fs=new FacilitySettings(db);Actor manager=a(k(),Perm.ROSTER_MANAGE,Perm.ROSTER_READ);
  Map<String,Object> first=body(ok(staff.onboard(officer,k(),new OnboardRequest(null,"Ama","Fon",dept,pos,HIRE,"STANDARD",null))));
  String id1=(String)first.get("staffId");
  assertTrue(id1.matches("STF-000001-\\d"),id1);
  assertEquals(id1,first.get("staffNumber"),"with no old number, the staff number is the staff ID");
  ok(fs.change(manager,k(),"staff_id_prefix",new FacilitySettings.Change("PPH",0L,"Padre Pio prefix")));
  Map<String,Object> second=body(ok(staff.onboard(officer,k(),new OnboardRequest("OLD-77","Bea","Ndi",dept,pos,HIRE,"STANDARD",null))));
  assertTrue(((String)second.get("staffId")).matches("PPH-000002-\\d"),String.valueOf(second.get("staffId")));
  assertEquals("OLD-77",second.get("staffNumber"),"an old number is kept beside the new staff ID");
  // a replayed command returns the same ID instead of using a new number
  UUID cmd=k();var req=new OnboardRequest(null,"Dan","Ewo",dept,pos,HIRE,"STANDARD",null);
  Object replayed=body(ok(staff.onboard(officer,cmd,req))).get("staffId");
  assertTrue(String.valueOf(replayed).matches("PPH-000003-\\d"));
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
 /** min_rest_hours: no shipped value, refused until approved, a seed stands in, and only a second independent person can put a value in force. */
 @Test void minimumRestIsATwoPersonSettingWithNoClinicalDefault(){
  Db unseeded=new Db(new JdbcTemplate(runtimeDs),JsonMapper.builder().build(),new DataSourceTransactionManager(runtimeDs),clock,"medicuria_hr_runtime","UTC");
  TimeService t=new TimeService(unseeded,(Long)null);
  FacilitySettings fs=new FacilitySettings(unseeded);
  Actor proposer=a(UUID.randomUUID(),Perm.ROSTER_MANAGE,Perm.ROSTER_READ),second=a(UUID.randomUUID(),Perm.ROSTER_MANAGE,Perm.ROSTER_READ);
  Map<String,Object> ro=Map.of("departmentId",dept,"periodStart","2026-01-05","periodEnd","2026-01-11");
  var refused=assertThrows(Violation.class,()->unseeded.scoped(proposer,()->t.problems(UUID.randomUUID(),ro)));
  assertEquals("setting_not_approved",refused.code());assertEquals(List.of("min_rest_hours"),refused.details());
  var v=settingNamed(fs.view(proposer),"min_rest_hours");
  assertNull(v.get("value"));assertNull(v.get("default"));assertEquals("not_set",v.get("source"));assertEquals(Boolean.TRUE,v.get("twoPerson"));
  // the seeded service (MEDICURIA_HR_MIN_REST_HOURS=11 in this fixture) keeps working and says where the value comes from
  assertEquals("deployment_seed",settingNamed(new FacilitySettings(db).view(proposer),"min_rest_hours").get("source"));
  assertEquals("invalid_setting_value",code(()->fs.change(proposer,k(),"min_rest_hours",new FacilitySettings.Change(25,0L,"Local labour agreement"))));
  assertEquals(202,fs.change(proposer,k(),"min_rest_hours",new FacilitySettings.Change(12,0L,"Local labour agreement")).status());
  @SuppressWarnings("unchecked") Map<String,Object> proposal=(Map<String,Object>)settingNamed(fs.view(second),"min_rest_hours").get("proposal");
  assertEquals(Boolean.TRUE,proposal.get("canDecide"));
  assertNull(settingNamed(fs.view(second),"min_rest_hours").get("value"),"a proposal is not in force");
  assertEquals("setting_not_approved",code(()->unseeded.scoped(proposer,()->t.problems(UUID.randomUUID(),ro))));
  UUID pid=(UUID)proposal.get("proposalId");
  assertEquals("approver_must_be_independent",code(()->fs.decide(proposer,k(),"min_rest_hours",new FacilitySettings.Decision(pid,"APPROVE",null))));
  assertEquals("permission_denied",code(()->fs.decide(reader,k(),"min_rest_hours",new FacilitySettings.Decision(pid,"APPROVE",null))));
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
  assertEquals("not_set",settingNamed(fs.view(new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Set.of(Perm.ROSTER_READ))),"min_rest_hours").get("source"),"another hospital is not affected");
 }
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
  assertEquals(Set.of("id","userRef","displayName","role","department"),entry.keySet());

  // a confidential record stays visible to its owner and hidden from the directory of anyone without the confidential grant
  admin.update("UPDATE medicuria_hr.staff SET classification='CONFIDENTIAL' WHERE id=?",staffId);
  assertEquals(true,profile.myProfile(doctor).get("linked"));
  assertTrue(((List<?>)profile.directory(other).get("items")).isEmpty());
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

 // ---------------------------------------------------------------- V504: roster shift swaps
 @Test void rosterSwapNeedsAnIndependentReviewerAndNeverMovesAShiftOtherwise(){
  UUID s1=activeStaff("SW1","400000"),s2=activeStaff("SW2","400000");
  UUID tpl=id(body(ok(time.createTemplate(rosterMgr,k(),new TemplateRequest("SWD","07:00",480)))));
  LocalDate d=LocalDate.parse("2026-12-07");
  Map<String,Object> ro=body(ok(time.createRoster(rosterMgr,k(),new RosterRequest(dept,d,d))));
  UUID shift=id(body(ok(time.addShift(rosterMgr,k(),id(ro),new ShiftRequest(tpl,s1,d,false)))));
  assertEquals("permission_denied",code(()->time.requestSwap(rosterRev,k(),new SwapRequest(s1,shift,s2,"synthetic reason"))));
  assertEquals("invalid_swap",code(()->time.requestSwap(rosterMgr,k(),new SwapRequest(s1,shift,s2,"no"))),"a reason is required");
  assertEquals("invalid_swap",code(()->time.requestSwap(rosterMgr,k(),new SwapRequest(s1,shift,s1,"synthetic reason"))),"not with oneself");
  assertEquals("invalid_swap",code(()->time.requestSwap(rosterMgr,k(),new SwapRequest(s2,shift,s1,"synthetic reason"))),"only the rostered person can give a shift away");
  UUID key=k();
  Map<String,Object> req=body(ok(time.requestSwap(rosterMgr,key,new SwapRequest(s1,shift,s2,"synthetic reason"))));
  assertEquals("REQUESTED",req.get("status"));
  assertEquals(id(req),id(body(time.requestSwap(rosterMgr,key,new SwapRequest(s1,shift,s2,"synthetic reason")))),"retry after a lost reply");
  assertEquals("duplicate_record",code(()->time.requestSwap(rosterMgr,k(),new SwapRequest(s1,shift,s2,"synthetic reason"))),"one open request per shift");
  assertEquals(1,((List<?>)time.listSwaps(rosterRev,s2,"REQUESTED",0,25).get("items")).size(),"the colleague sees it too");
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
  Map<String,Object> run=approvedRun("400000","250000.50");
  UUID user=k();
  UUID s1=admin.queryForObject("SELECT id FROM medicuria_hr.staff WHERE staff_number='S1'",UUID.class);
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",user,s1);
  Actor self=a(user,Perm.SELF_PROFILE);
  long audits=admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events",Long.class);
  Map<String,Object> mine=payroll.myPayslips(self);
  assertEquals(true,mine.get("linked"));
  assertEquals("S1",((Map<?,?>)mine.get("staff")).get("staffNumber"));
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

 // ---------------------------------------------------------------- V520-V522 payroll registers
 long audits(){return admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events",Long.class);}
 @Test void bankLayoutsAreProposedThenPutIntoUseByAnotherPersonOnlyWhenTested(){
  PayRegisters reg=new PayRegisters(db);
  long before=audits();
  assertEquals("invalid_field",code(()->reg.proposeLayout(prep,k(),new PayRegisters.LayoutRequest("Afriland",List.of("IBAN"),"SEMICOLON",true))));
  assertEquals("permission_denied",code(()->reg.proposeLayout(reader,k(),new PayRegisters.LayoutRequest("Afriland",List.of("ACCOUNT","AMOUNT"),"SEMICOLON",true))));
  UUID cmd=k();
  Map<String,Object> l=body(ok(reg.proposeLayout(prep,cmd,new PayRegisters.LayoutRequest("Afriland",List.of("STAFF_NUMBER","ACCOUNT","AMOUNT"),"SEMICOLON",true))));
  assertEquals(l.get("id"),body(ok(reg.proposeLayout(prep,cmd,new PayRegisters.LayoutRequest("Afriland",List.of("STAFF_NUMBER","ACCOUNT","AMOUNT"),"SEMICOLON",true)))).get("id"),"a retry after a lost reply makes no duplicate");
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
  Map<String,Object> rm=reg.runMethods(reader,id(run));
  @SuppressWarnings("unchecked") List<Map<String,Object>> ins=(List<Map<String,Object>>)rm.get("instructions");
  assertEquals(Set.of("BANK","CASH"),ins.stream().map(i->(String)i.get("method")).collect(java.util.stream.Collectors.toSet()));
  assertEquals(2,((List<?>)rm.get("totals")).size());
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.payment_instructions SET method='CASH' WHERE method='BANK'"));
  assertEquals("permission_denied",code(()->reg.listMethods(reader)));
  assertEquals("not_found",code(()->reg.runMethods(new Actor(k(),cell,k(),reader.grants()),id(run))));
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
}
