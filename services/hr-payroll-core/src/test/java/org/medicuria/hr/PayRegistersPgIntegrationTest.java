package org.medicuria.hr;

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
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.PayRegisterService.*;
import org.medicuria.hr.StaffService.*;
import org.medicuria.hr.domain.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * Payroll registers V525-V529 on real PostgreSQL (disposable 18.x, restricted runtime role, forced RLS), same harness as HrPgIntegrationTest.
 * Opt-in: MEDICURIA_HR_PG_TEST=1. Every person and amount here is a SYNTHETIC fixture.
 */
class PayRegistersPgIntegrationTest {
 static String url,adminUrl,adminUser,adminPassword,runtimeUser="medicuria_hr_runtime",runtimePassword="m24-ci-only";
 Db db;StaffService staff;PayRegisterService regs;JdbcTemplate admin;
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID();
 Actor officer,manager,prep,approver,approver2,reader;
 UUID dept,pos;
 static final LocalDate HIRE=LocalDate.parse("2026-01-01");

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
   for(Path f:files.filter(x->x.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingLong((Path q)->Long.parseLong(q.getFileName().toString().replaceAll("^V([0-9]+)__.*$","$1")))).toList())s.execute(Files.readString(f));
  }
  DriverManagerDataSource rds=new DriverManagerDataSource(url,runtimeUser,runtimePassword);
  Clock clock=Clock.fixed(Instant.parse("2026-11-07T06:00:00Z"),ZoneOffset.UTC);
  db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),clock,"medicuria_hr_runtime","UTC");
  staff=new StaffService(db);regs=new PayRegisterService(db);
  officer=a(UUID.randomUUID(),Perm.STAFF_MANAGE,Perm.CONTRACT_MANAGE,Perm.STAFF_READ,Perm.COMP_READ);
  manager=a(UUID.randomUUID(),Perm.STAFF_APPROVE,Perm.CONTRACT_APPROVE,Perm.STAFF_READ,Perm.COMP_READ);
  prep=a(UUID.randomUUID(),Perm.PAYROLL_PREPARE,Perm.PAYROLL_READ,Perm.SELF_PROFILE);
  approver=a(UUID.randomUUID(),Perm.PAYROLL_APPROVE,Perm.PAYROLL_READ,Perm.SELF_PROFILE);
  approver2=a(UUID.randomUUID(),Perm.PAYROLL_APPROVE,Perm.PAYROLL_READ);
  reader=a(UUID.randomUUID(),Perm.STAFF_READ);
  dept=id(body(ok(staff.createDepartment(officer,k(),new DeptRequest("WARD1","Ward 1")))));
  pos=id(body(ok(staff.createPosition(officer,k(),new PositionRequest("NURSE","Nurse",dept)))));
 }
 Actor a(UUID id,String...p){return new Actor(id,cell,facility,Set.of(p));}
 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") Map<String,Object> body(Reply r){return (Map<String,Object>)r.body();}
 Reply ok(Reply r){assertTrue(r.status()<300,r.status()+" "+r.body());return r;}
 static UUID id(Map<String,Object> m){return m.get("id") instanceof UUID u?u:UUID.fromString((String)m.get("id"));}
 static long ver(Map<String,Object> m){return ((Number)m.get("version")).longValue();}
 String code(Runnable r){try{r.run();return "NO_ERROR";}catch(Violation v){return v.code();}}
 UUID activeStaff(String number,String base){
  Map<String,Object> s=body(ok(staff.onboard(officer,k(),new OnboardRequest(number,"Given"+number,"Family"+number,dept,pos,HIRE,"STANDARD",null))));
  Map<String,Object> ch=body(ok(staff.requestChange(officer,k(),id(s),new ChangeRequest(ver(s),"ACTIVATE",HIRE,"start of employment",null,null))));
  ok(staff.decideChange(manager,k(),id(ch),new StaffService.Decision(ver(ch),true,null)));
  Map<String,Object> c=body(ok(staff.draftContract(officer,k(),id(s),new ContractRequest("SYNTH-EMP","CM","XAF","MONTHLY",base,pos,HIRE,null))));
  ok(staff.decideContract(manager,k(),id(c),new StaffService.Decision(ver(c),true,null)));
  return id(s);
 }
 long audits(UUID aggregate){return admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE aggregate_id=?",Long.class,aggregate);}

 /** The Approve button of the payroll approvals page: an advance asked for by a colleague is still not approved by the person who receives it. */
 @Test void nobodyApprovesTheirOwnAdvanceWhenAColleagueEnteredIt(){
  UUID s=activeStaff("ADV0","300000"),account=k();
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",account,s);
  Actor self=a(account,Perm.PAYROLL_APPROVE,Perm.PAYROLL_READ,Perm.SELF_PROFILE);
  UUID adv=id(body(ok(regs.requestAdvance(prep,k(),new AdvanceRequest(s,"ADVANCE","100000","40000",LocalDate.parse("2026-05-01"),null,"school fees")))));
  assertEquals("decider_is_subject",code(()->regs.decideAdvance(self,k(),adv,new RegisterDecision(1,true,null))));
  // a colleague still can
  ok(regs.decideAdvance(approver,k(),adv,new RegisterDecision(1,true,null)));
 }
 @Test void advanceIsApprovedByAnotherPersonAndRepaidMonthByMonthUntilNothingIsLeft(){
  UUID s=activeStaff("ADV1","300000");
  LocalDate may=LocalDate.parse("2026-05-01");
  // settings stamped: a monthly take above 33% of the base, or more than 12 months, is refused
  assertEquals("invalid_advance",code(()->regs.requestAdvance(prep,k(),new AdvanceRequest(s,"ADVANCE","200000","100001",may,null,"school fees"))));
  assertEquals("invalid_advance",code(()->regs.requestAdvance(prep,k(),new AdvanceRequest(s,"ADVANCE","130000","10000",may,null,"school fees"))));
  assertEquals("invalid_advance",code(()->regs.requestAdvance(prep,k(),new AdvanceRequest(s,"COURT_ORDER","50000","25000",may," ","court"))));
  assertEquals("permission_denied",code(()->regs.requestAdvance(reader,k(),new AdvanceRequest(s,"ADVANCE","100000","40000",may,null,"school fees"))));
  UUID cmd=k();
  AdvanceRequest req=new AdvanceRequest(s,"ADVANCE","100000","40000",may,null,"school fees");
  Map<String,Object> adv=body(ok(regs.requestAdvance(prep,cmd,req)));
  Map<String,Object> replay=body(ok(regs.requestAdvance(prep,cmd,req)));
  // the replay is the stored JSON reply (ids and dates as text), so compare values, not Java types
  assertEquals(String.valueOf(adv.get("id")),String.valueOf(replay.get("id")),"a retry after a lost reply makes no duplicate");
  assertEquals(String.valueOf(adv.get("status")),String.valueOf(replay.get("status")));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.pay_advances",Long.class));
  UUID id=id(adv);
  assertEquals("REQUESTED",adv.get("status"));assertEquals("100000",adv.get("leftAmount"));
  assertEquals("invalid_transition",code(()->regs.recordRepayment(prep,k(),id,new RepaymentRequest(may,null))));
  // nobody approves their own: the service refuses, and the database refuses even if the service were bypassed
  Actor both=a(prep.id(),Perm.PAYROLL_APPROVE,Perm.PAYROLL_READ);
  assertEquals("approver_must_be_independent",code(()->regs.decideAdvance(both,k(),id,new RegisterDecision(1,true,null))));
  assertEquals("stale_version",code(()->regs.decideAdvance(approver,k(),id,new RegisterDecision(7,true,null))));
  Map<String,Object> ok=body(ok(regs.decideAdvance(approver,k(),id,new RegisterDecision(1,true,null))));
  assertEquals("APPROVED",ok.get("status"));
  Map<String,Object> g=regs.getAdvance(prep,id);
  assertEquals(3,((List<?>)g.get("schedule")).size(),"40000 + 40000 + 20000");
  ok(regs.recordRepayment(prep,k(),id,new RepaymentRequest(may,null)));
  assertEquals("duplicate_record",code(()->regs.recordRepayment(prep,k(),id,new RepaymentRequest(may,null))));
  assertEquals("invalid_repayment",code(()->regs.recordRepayment(prep,k(),id,new RepaymentRequest(may.plusMonths(1),"60001"))));
  ok(regs.recordRepayment(prep,k(),id,new RepaymentRequest(may.plusMonths(1),null)));
  Map<String,Object> last=body(ok(regs.recordRepayment(prep,k(),id,new RepaymentRequest(may.plusMonths(2),null))));
  assertEquals("REPAID",last.get("status"));assertEquals("0",last.get("leftAmount"));
  assertEquals(3,((List<?>)last.get("repayments")).size());
  // repayments are only ever added; the advance is final; nothing is deleted
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.pay_advance_repayments SET amount=1"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.pay_advance_repayments"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.pay_advances"));
  assertTrue(audits(id)>=5);
  // facility isolation: another facility sees nothing
  Actor elsewhere=new Actor(approver.id(),cell,UUID.randomUUID(),approver.grants());
  assertEquals(0L,((Number)regs.listAdvances(elsewhere,null,null,0,25).get("total")).longValue());
  assertEquals("not_found",code(()->regs.getAdvance(elsewhere,id)));
 }

 /** The list of the director ("Waiting for you"): an advance, a pay change, a checked settlement and a salary grade waited on the payroll page only. */
 @Test void whatPayrollPreparesWaitsInTheListOfWhoeverDecidesItAndThenInTheRegister(){
  Clock clock=Clock.fixed(Instant.parse("2026-11-07T06:00:00Z"),ZoneOffset.UTC);
  PendingDecisionsApi inbox=new PendingDecisionsApi(db,clock);PayrollService payroll=new PayrollService(db,new TimeService(db,(Long)null));PayRegisters grades=new PayRegisters(db);
  UUID s=activeStaff("INB1","300000"),account=k();
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",account,s);
  Actor self=a(account,Perm.PAYROLL_APPROVE,Perm.PAYROLL_READ,Perm.SELF_PROFILE),both=a(prep.id(),Perm.PAYROLL_APPROVE,Perm.PAYROLL_READ);
  Map<String,Object> adv=body(ok(regs.requestAdvance(prep,k(),new AdvanceRequest(s,"ADVANCE","100000","40000",LocalDate.parse("2026-12-01"),null,"school fees"))));
  UUID period=id(body(ok(payroll.createPeriod(prep,k(),new PayrollService.PeriodRequest("SYNTH-EMP","CM","XAF",LocalDate.parse("2026-11-01"),LocalDate.parse("2026-11-30"))))));
  Map<String,Object> change=body(ok(payroll.requestAdjustment(prep,k(),new PayrollService.AdjustmentRequest(period,s,"BONUS","15000","night cover",null))));
  Map<String,Object> end=body(ok(regs.enterSettlement(prep,k(),new SettlementRequest(s,"RESIGNATION",LocalDate.parse("2026-11-10"),"300000","10","0",null,"2",null,null))));
  Map<String,Object> grade=body(ok(grades.proposeGrade(a(k(),Perm.PAYROLL_PREPARE,Perm.PAYROLL_READ),k(),new PayRegisters.GradeRequest("A1","Grade A1","Échelon A1","150000","5000","new scale"))));
  assertEquals(Set.of("PAY_ADVANCE","PAY_CHANGE","PAY_GRADE"),kinds(inbox.items(approver)),"a settlement nobody checked is not offered");
  ok(regs.checkSettlement(approver,k(),id(end),new RegisterDecision(ver(end),true,null)));
  assertFalse(kinds(inbox.items(approver)).contains("FINAL_SETTLEMENT"),"the checker does not approve");
  var waiting=inbox.items(approver2);
  assertEquals(Set.of("PAY_ADVANCE","PAY_CHANGE","FINAL_SETTLEMENT","PAY_GRADE"),kinds(waiting));
  assertEquals(2L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.decision_notices WHERE link LIKE '/workforce/hr/approval/%' AND title ~ 'Salary advance|Final settlement'",Long.class),"the director is told of the advance and of the checked settlement");
  // what payroll prepares in numbers is one message a day for each kind: a second pay change tells nobody again
  ok(payroll.requestAdjustment(prep,k(),new PayrollService.AdjustmentRequest(period,s,"BONUS","5000","second bonus",null)));
  assertEquals(2L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.decision_notices WHERE link='/workforce/hr/approval'",Long.class),"one for the pay changes, one for the grades");
  ok(payroll.decideAdjustment(approver2,k(),UUID.fromString(inbox.items(approver2).stream().filter(x->"PAY_CHANGE".equals(x.get("kind"))&&"second bonus".equals(x.get("reason"))).findFirst().orElseThrow().get("id").toString()),new PayrollService.Decision(1L,false,"one is enough")));
  // whoever stands in for the director for the payroll is told with them, and nobody who stands in for something else
  assertEquals(List.of("PAYROLL"),admin.queryForList("SELECT DISTINCT decision FROM medicuria_hr.decision_notices WHERE recipient_job='JOB_HOSPITAL_DIRECTOR' AND title !~ 'Start of work'",String.class));
  assertEquals("JOB_STAND_IN_PAYROLL",DecisionNoticeWorker.address("JOB_HOSPITAL_DIRECTOR","PAYROLL"));
  assertEquals("JOB_HOSPITAL_DIRECTOR",DecisionNoticeWorker.address("JOB_HOSPITAL_DIRECTOR",null));assertEquals("JOB_HR_OFFICER",DecisionNoticeWorker.address("JOB_HR_OFFICER",null));
  var first=waiting.stream().filter(x->"PAY_ADVANCE".equals(x.get("kind"))).findFirst().orElseThrow();
  assertEquals(id(adv).toString(),first.get("id"));assertEquals("Advance or deduction: ADVANCE · GivenINB1 FamilyINB1",first.get("title"));
  assertEquals(0,new java.math.BigDecimal("100000").compareTo(new java.math.BigDecimal(String.valueOf(first.get("amount")))));assertEquals("XAF",String.valueOf(first.get("currency")).strip());assertEquals("school fees",first.get("reason"));
  // never what the caller asked for, never what concerns the caller, and nothing without the right
  assertEquals(Set.of("PAY_GRADE"),kinds(inbox.items(both)));assertEquals(Set.of("PAY_GRADE"),kinds(inbox.items(self)));assertTrue(inbox.items(reader).isEmpty());
  assertTrue(inbox.items(new Actor(approver2.id(),cell,UUID.randomUUID(),approver2.grants())).isEmpty(),"another facility sees nothing");
  ok(regs.decideAdvance(approver2,k(),id(adv),new RegisterDecision(ver(adv),false,"not this month")));
  ok(payroll.decideAdjustment(approver2,k(),id(change),new PayrollService.Decision(ver(change),true,null)));
  ok(regs.approveSettlement(approver2,k(),id(end),new RegisterDecision(ver(end)+1,true,null)));
  ok(grades.decideGrade(approver2,k(),id(grade),new PayRegisters.Decision(ver(grade),true,null)));
  assertTrue(inbox.items(approver2).isEmpty(),"a decided request leaves the list");
  Map<String,Object> said=new HashMap<>();for(var x:inbox.decided(approver2,Instant.now().minusSeconds(600),Instant.now().plusSeconds(600)))if(!"second bonus".equals(x.get("reason")))said.put((String)x.get("kind"),x.get("decision"));
  assertEquals(Map.of("PAY_ADVANCE","REJECTED","PAY_CHANGE","APPROVED","FINAL_SETTLEMENT","APPROVED","PAY_GRADE","APPROVED"),said);
 }
 /** V1591: until then only the note stayed on the row, and the register of decisions showed approvals only. */
 @Test void aSettlementSentBackKeepsWhoSentItBack(){
  PendingDecisionsApi inbox=new PendingDecisionsApi(db,Clock.systemUTC());
  UUID s=activeStaff("BACK1","300000");
  Map<String,Object> end=body(ok(regs.enterSettlement(prep,k(),new SettlementRequest(s,"RESIGNATION",LocalDate.parse("2026-11-10"),"300000","10","0",null,"2",null,null))));
  ok(regs.checkSettlement(approver,k(),id(end),new RegisterDecision(ver(end),true,null)));
  Map<String,Object> back=body(ok(regs.approveSettlement(approver2,k(),id(end),new RegisterDecision(ver(end)+1,false,"the leave days are wrong"))));
  assertEquals("SENT_BACK",back.get("status"));assertNotNull(back.get("sentBackAt"));
  assertEquals(approver2.id(),admin.queryForObject("SELECT sent_back_by FROM medicuria_hr.final_settlements WHERE id=?",UUID.class,id(end)));
  var line=inbox.decided(approver2,Instant.now().minusSeconds(600),Instant.now().plusSeconds(600)).stream().filter(x->"FINAL_SETTLEMENT".equals(x.get("kind"))).findFirst().orElseThrow();
  assertEquals("REJECTED",line.get("decision"));assertEquals("the leave days are wrong",line.get("note"));
  // nobody writes another name afterwards
  db.scoped(prep,()->db.jdbc.update("UPDATE medicuria_hr.final_settlements SET sent_back_by=?,version=version+1 WHERE id=?",prep.id(),id(end)));
  assertEquals(approver2.id(),admin.queryForObject("SELECT sent_back_by FROM medicuria_hr.final_settlements WHERE id=?",UUID.class,id(end)));
 }
 private static Set<String> kinds(List<Map<String,Object>> items){Set<String> out=new HashSet<>();for(var x:items)out.add((String)x.get("kind"));return out;}
 @Test void advanceCanBeRefusedWithAReasonOrStopped(){
  UUID s=activeStaff("ADV2","300000");
  LocalDate jun=LocalDate.parse("2026-06-01");
  Map<String,Object> r=body(ok(regs.requestAdvance(prep,k(),new AdvanceRequest(s,"COURT_ORDER","90000","30000",jun,"TGI-Douala 2026/123","court attachment"))));
  assertEquals("reason_required",code(()->regs.decideAdvance(approver,k(),id(r),new RegisterDecision(1,false,null))));
  ok(regs.decideAdvance(approver,k(),id(r),new RegisterDecision(1,true,null)));
  assertEquals("reason_required",code(()->regs.stopAdvance(approver,k(),id(r),new StopRequest(2," "))));
  Map<String,Object> st=body(ok(regs.stopAdvance(approver,k(),id(r),new StopRequest(2,"order lifted by the court"))));
  assertEquals("STOPPED",st.get("status"));
  assertEquals("invalid_transition",code(()->regs.recordRepayment(prep,k(),id(r),new RepaymentRequest(jun,null))));
 }

 @Test void partMonthPayIsComputedByTheDatabaseCheckedByAnotherPersonAndCorrectedByAddition(){
  UUID s=activeStaff("PM1","310000");
  LocalDate nov=LocalDate.parse("2026-11-01");
  assertEquals("invalid_part_month",code(()->regs.enterPartMonth(prep,k(),new PartMonthRequest(s,nov,"310000",22,"23","STARTER",null,null))));
  Map<String,Object> p=body(ok(regs.enterPartMonth(prep,k(),new PartMonthRequest(s,nov,"310000",22,"11","STARTER",null,null))));
  assertEquals("155000",p.get("payAmount"));
  assertEquals("duplicate_record",code(()->regs.enterPartMonth(prep,k(),new PartMonthRequest(s,nov,"310000",22,"10","STARTER",null,null))));
  Actor self=a(prep.id(),Perm.PAYROLL_APPROVE,Perm.PAYROLL_READ);
  assertEquals("reviewer_must_be_independent",code(()->regs.checkPartMonth(self,k(),id(p),new RegisterDecision(1,true,null))));
  Map<String,Object> back=body(ok(regs.checkPartMonth(approver,k(),id(p),new RegisterDecision(1,false,"days worked are 12"))));
  assertEquals("SENT_BACK",back.get("status"));
  assertEquals("reason_required",code(()->regs.enterPartMonth(prep,k(),new PartMonthRequest(s,nov,"310000",22,"12","STARTER",id(p),null))));
  Map<String,Object> fix=body(ok(regs.enterPartMonth(prep,k(),new PartMonthRequest(s,nov,"310000",22,"12","STARTER",id(p),"days corrected from the register"))));
  assertEquals("169091",fix.get("payAmount"));
  assertEquals("CORRECTED",regs.getPartMonth(prep,id(p)).get("status"));
  ok(regs.checkPartMonth(approver,k(),id(fix),new RegisterDecision(1,true,null)));
  // the stored figure cannot disagree with the rule, and content is immutable
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.part_month_pay SET pay_amount=1 WHERE id=?",id(fix)));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_hr.part_month_pay"));
  assertEquals(2L,((Number)regs.listPartMonth(approver,s,null,0,25).get("total")).longValue());
 }

 @Test void finalSettlementFollowsTheSettingsAndNeedsThreeDifferentPeople(){
  UUID s=activeStaff("FS1","300000");
  Map<String,Object> adv=body(ok(regs.requestAdvance(prep,k(),new AdvanceRequest(s,"ADVANCE","50000","25000",LocalDate.parse("2026-10-01"),null,"advance"))));
  ok(regs.decideAdvance(approver,k(),id(adv),new RegisterDecision(1,true,null)));
  // severance tiers have no shipped value: a settlement that owes end-of-service pay is refused until the hospital sets them
  SettlementRequest dismissal=new SettlementRequest(s,"DISMISSAL",LocalDate.parse("2026-11-10"),"300000","10","15",null,"7",null,null);
  assertEquals("setting_not_approved",code(()->regs.enterSettlement(prep,k(),dismissal)));
  db.seed("severance_percent_years_1_5",20L);db.seed("severance_percent_years_6_10",25L);db.seed("severance_percent_years_over_10",30L);
  // dismissal after 7 years: 10 unpaid days, 15 leave days, 1 month notice (default), severance 5x20% + 2x25% = 150% of salary
  Map<String,Object> f=body(ok(regs.enterSettlement(prep,k(),new SettlementRequest(s,"DISMISSAL",LocalDate.parse("2026-11-10"),"300000","10","15",null,"7",null,null))));
  assertEquals("100000",f.get("unpaidPay"));assertEquals("150000",f.get("leavePay"));assertEquals("300000",f.get("noticePay"));
  assertEquals("450000",f.get("endOfServicePay"));
  // The advance of 50000 was approved but never handed over. This test once expected the settlement to take it back (950000 left): the person would
  // have lost money they never received. As in a pay run, only a debt that was really handed over is taken; the other one is named, not taken.
  assertEquals("0",f.get("advancesOwed"));assertEquals("50000",f.get("advancesNotPaidOut"));assertEquals("1000000",f.get("totalBeforeTax"));
  assertEquals("invalid_transition",code(()->regs.approveSettlement(approver,k(),id(f),new RegisterDecision(1,true,null))));
  Actor self=a(prep.id(),Perm.PAYROLL_APPROVE,Perm.PAYROLL_READ);
  assertEquals("reviewer_must_be_independent",code(()->regs.checkSettlement(self,k(),id(f),new RegisterDecision(1,true,null))));
  ok(regs.checkSettlement(approver,k(),id(f),new RegisterDecision(1,true,null)));
  assertEquals("approver_must_be_independent",code(()->regs.approveSettlement(approver,k(),id(f),new RegisterDecision(2,true,null))));
  Map<String,Object> done=body(ok(regs.approveSettlement(approver2,k(),id(f),new RegisterDecision(2,true,null))));
  assertEquals("APPROVED",done.get("status"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.final_settlements SET end_of_service_pay=1 WHERE id=?",id(f)));
  // the payment: once, never above the figure, never by who entered it, and the settlement itself does not change
  Actor cashier=a(UUID.randomUUID(),Perm.PAYMENT_INSTRUCT,Perm.PAYROLL_READ),enteredIt=a(prep.id(),Perm.PAYMENT_INSTRUCT);
  LocalDate paidOn=LocalDate.parse("2026-11-07");
  assertEquals("permission_denied",code(()->regs.paySettlement(prep,k(),id(f),new SettlementPaidRequest(3,"900000",paidOn,"TR-1"))));
  assertEquals("approver_must_be_independent",code(()->regs.paySettlement(enteredIt,k(),id(f),new SettlementPaidRequest(3,"900000",paidOn,"TR-1"))));
  assertEquals("invalid_field",code(()->regs.paySettlement(cashier,k(),id(f),new SettlementPaidRequest(3,"1000001",paidOn,"TR-1"))));
  assertEquals("invalid_field",code(()->regs.paySettlement(cashier,k(),id(f),new SettlementPaidRequest(3,"900000",paidOn.plusDays(1),"TR-1"))));
  UUID key=k();SettlementPaidRequest pay=new SettlementPaidRequest(3,"900000",paidOn,"TR-1");
  Map<String,Object> paid=body(ok(regs.paySettlement(cashier,key,id(f),pay)));
  assertEquals("900000",paid.get("paidAmount"));assertEquals("2026-11-07",paid.get("paidOn"));assertEquals("APPROVED",paid.get("status"));
  ok(regs.paySettlement(cashier,key,id(f),pay));
  assertEquals("duplicate_record",code(()->regs.paySettlement(cashier,k(),id(f),pay)));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.final_settlement_payments",Long.class));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.final_settlement_payments SET amount=1"));
  // resignation: no severance and no notice by default; serious misconduct refuses notice pay
  UUID s2=activeStaff("FS2","200000");
  Map<String,Object> r=body(ok(regs.enterSettlement(prep,k(),new SettlementRequest(s2,"RESIGNATION",LocalDate.parse("2026-11-10"),"200000","0","0",null,"9",null,null))));
  assertEquals("0",r.get("endOfServicePay"));assertEquals("0",r.get("noticePay"));
  UUID s3=activeStaff("FS3","200000");
  assertEquals("invalid_settlement",code(()->regs.enterSettlement(prep,k(),new SettlementRequest(s3,"SERIOUS_MISCONDUCT",LocalDate.parse("2026-11-10"),"200000","0","0","1","9",null,null))));
 }

 @Test void staffAskAboutTheirOwnPayAndPayrollAnswersOnce(){
  UUID s=activeStaff("Q1","200000");
  UUID nurseId=UUID.randomUUID();
  admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",nurseId,s);
  Actor nurse=a(nurseId,Perm.SELF_PROFILE);
  LocalDate oct=LocalDate.parse("2026-10-01");
  UUID other=activeStaff("Q2","200000");
  assertEquals("permission_denied",code(()->regs.askQuestion(nurse,k(),new QuestionRequest(other,oct,"Why is my pay lower?"))));
  Map<String,Object> q=body(ok(regs.askQuestion(nurse,k(),new QuestionRequest(null,oct,"Why is my pay lower this month?"))));
  assertEquals(s.toString(),String.valueOf(q.get("staffId")));
  assertEquals(1L,((Number)regs.listQuestions(nurse,null,null,0,25).get("total")).longValue());
  assertEquals("permission_denied",code(()->regs.answerQuestion(nurse,k(),id(q),new AnswerRequest(1,"self answer"))));
  Map<String,Object> ans=body(ok(regs.answerQuestion(prep,k(),id(q),new AnswerRequest(1,"Two days of unpaid leave were deducted."))));
  assertEquals("ANSWERED",ans.get("status"));
  assertEquals("invalid_transition",code(()->regs.answerQuestion(prep,k(),id(q),new AnswerRequest(2,"again"))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_hr.pay_questions SET answer='changed'"));
  // a staff member never sees someone else's question
  Map<String,Object> q2=body(ok(regs.askQuestion(prep,k(),new QuestionRequest(other,oct,"Recorded for a colleague at the desk"))));
  assertEquals("not_found",code(()->regs.getQuestion(nurse,id(q2))));
  assertEquals(0L,((Number)regs.listQuestions(nurse,other,null,0,25).get("total")).longValue(),"naming somebody else shows nothing");
  assertEquals(1L,((Number)regs.listQuestions(prep,s,null,0,25).get("total")).longValue(),"payroll may ask for one person");
 }
 /** "300.000" is never kept as 300; days keep their decimals, and a contract is renewed with the amount it already has. */
 @Test void anAmountTypedWithAPointIsRefusedAndNothingIsKept(){
  UUID s=activeStaff("DEC1","300000");LocalDate nov=LocalDate.parse("2026-11-01");
  assertEquals("amount_has_decimals",code(()->regs.requestAdvance(prep,k(),new AdvanceRequest(s,"ADVANCE","100.000","40.000",nov,null,"school fees"))));
  assertEquals("amount_has_decimals",code(()->regs.enterPartMonth(prep,k(),new PartMonthRequest(s,nov,"310.000",22,"11","STARTER",null,null))));
  assertEquals("amount_has_decimals",code(()->regs.enterSettlement(prep,k(),new SettlementRequest(s,"RESIGNATION",LocalDate.parse("2026-11-10"),"300.000","0","0",null,"1",null,null))));
  assertEquals("amount_has_decimals",code(()->staff.draftContract(officer,k(),s,new ContractRequest("SYNTH-EMP","CM","XAF","MONTHLY","300.000",pos,nov,null))));
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.pay_advances WHERE staff_id=?",Long.class,s));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.contracts WHERE staff_id=?",Long.class,s));
  ok(regs.enterPartMonth(prep,k(),new PartMonthRequest(s,nov,"310000",22,"10.5","STARTER",null,null)));
  UUID contract=admin.queryForObject("SELECT id FROM medicuria_hr.contracts WHERE staff_id=?",UUID.class,s);
  ok(staff.renewContract(officer,k(),contract,new StaffService.RenewRequest(LocalDate.parse("2027-12-31"),null)));
 }
}
