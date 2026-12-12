package org.medicuria.hr;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.medicuria.hr.PayrollService.PeriodRequest;
import org.medicuria.hr.StaffService.PositionRequest;
import org.medicuria.hr.TimeService.*;
import org.medicuria.hr.domain.Domain.*;

/**
 * Staff self-service on real PostgreSQL (restricted runtime role, forced RLS): own leave withdrawal, own published shifts, own payslips,
 * the directory work phone and the driver list. Reuses the fixtures of HrPgIntegrationTest. Opt-in: MEDICURIA_HR_PG_TEST=1. All data SYNTHETIC.
 */
class HrSelfServicePgIntegrationTest {
 HrPgIntegrationTest f;ProfileService profile;
 @BeforeAll static void env(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_HR_PG_TEST")),"set MEDICURIA_HR_PG_TEST=1 with disposable PostgreSQL");
  HrPgIntegrationTest.env();
 }
 @BeforeEach void setUp()throws Exception{f=new HrPgIntegrationTest();f.setUp();profile=new ProfileService(f.db);}
 static UUID k(){return UUID.randomUUID();}
 Actor self(UUID user,String...p){return f.a(user,p);}
 void link(UUID user,UUID staffId){f.admin.update("UPDATE medicuria_hr.staff SET user_ref=? WHERE id=?",user,staffId);}
 String balance(UUID staffId){return f.time.balances(f.manager,staffId).getFirst().get("balance").toString();}
 Map<String,Object> leave(Actor who,UUID type,String from,String to){
  return f.body(f.ok(f.time.requestMyLeave(who,k(),new SelfLeaveIn(type,LocalDate.parse(from),LocalDate.parse(to)))));
 }

 @Test void staffCancelOnlyTheirOwnPendingOrNotYetStartedLeaveAndTheDaysReturn(){
  f.clock.now=Instant.parse("2099-01-05T08:00:00Z");   // far ahead of the database date, so the database guard never interferes
  UUID u1=k(),u2=k();
  UUID s1=f.activeStaff("L1","1000"),s2=f.activeStaff("L2","1000");
  link(u1,s1);link(u2,s2);
  Actor me=self(u1,Perm.SELF_PROFILE),other=self(u2,Perm.SELF_PROFILE);
  UUID annual=HrPgIntegrationTest.id(f.body(f.ok(f.time.createLeaveType(f.manager,k(),new LeaveTypeRequest("ANNUAL",true,"1.25","60")))));
  String start=balance(s1);

  Map<String,Object> pending=leave(me,annual,"2099-03-02","2099-03-06");
  assertNotEquals(start,balance(s1),"a pending request holds its days");
  assertEquals("not_found",f.code(()->f.time.cancelMyLeave(other,k(),HrPgIntegrationTest.id(pending),new SelfCancelIn(null))),"someone else's request is not found");
  assertEquals("permission_denied",f.code(()->f.time.cancelMyLeave(self(u1,Perm.SELF_WORKDAY_READ),k(),HrPgIntegrationTest.id(pending),new SelfCancelIn(null))));
  UUID key=k();
  var cancelled=f.body(f.ok(f.time.cancelMyLeave(me,key,HrPgIntegrationTest.id(pending),new SelfCancelIn("plans changed"))));
  assertEquals("CANCELLED",cancelled.get("status"));
  assertEquals("plans changed",cancelled.get("cancelReason"));
  assertEquals(start,balance(s1),"the days return to the balance");
  assertEquals("CANCELLED",f.body(f.ok(f.time.cancelMyLeave(me,key,HrPgIntegrationTest.id(pending),new SelfCancelIn("plans changed")))).get("status"),"replay returns the same answer");
  assertEquals("invalid_transition",f.code(()->f.time.cancelMyLeave(me,k(),HrPgIntegrationTest.id(pending),new SelfCancelIn(null))));
  assertEquals(1L,f.count("SELECT count(*) FROM medicuria_hr.audit_events WHERE aggregate_type='LEAVE' AND aggregate_id=? AND action='CANCEL'",HrPgIntegrationTest.id(pending)));

  Map<String,Object> future=leave(me,annual,"2099-04-06","2099-04-10");
  var approved=f.body(f.ok(f.time.decideLeave(f.manager,k(),HrPgIntegrationTest.id(future),new TimeService.Decision(HrPgIntegrationTest.ver(future),true,"enjoy"))));
  f.ok(f.time.cancelMyLeave(me,k(),HrPgIntegrationTest.id(approved),new SelfCancelIn(null)));
  assertEquals(start,balance(s1),"an approved, not yet started leave returns its days");
  assertEquals("enjoy",f.admin.queryForObject("SELECT decision_note FROM medicuria_hr.leave_requests WHERE id=?",String.class,HrPgIntegrationTest.id(approved)),"the approver's decision is kept");

  Map<String,Object> started=leave(me,annual,"2099-02-02","2099-02-06");
  f.ok(f.time.decideLeave(f.manager,k(),HrPgIntegrationTest.id(started),new TimeService.Decision(HrPgIntegrationTest.ver(started),true,null)));
  Map<String,Object> refused=leave(me,annual,"2099-05-04","2099-05-08");
  f.ok(f.time.decideLeave(f.manager,k(),HrPgIntegrationTest.id(refused),new TimeService.Decision(HrPgIntegrationTest.ver(refused),false,"short-staffed")));
  f.clock.now=Instant.parse("2099-02-02T07:00:00Z");
  assertEquals("leave_already_started",f.code(()->f.time.cancelMyLeave(me,k(),HrPgIntegrationTest.id(started),new SelfCancelIn(null))));
  assertEquals("invalid_transition",f.code(()->f.time.cancelMyLeave(me,k(),HrPgIntegrationTest.id(refused),new SelfCancelIn(null))));
  assertEquals("invalid_leave",f.code(()->f.time.cancelMyLeave(me,k(),HrPgIntegrationTest.id(refused),new SelfCancelIn("x".repeat(301)))));
  assertThrows(DataAccessException.class,()->f.admin.update("UPDATE medicuria_hr.leave_requests SET status='SUBMITTED' WHERE id=?",HrPgIntegrationTest.id(pending)),"a cancellation is final");
  assertThrows(DataAccessException.class,()->f.admin.update("UPDATE medicuria_hr.leave_requests SET status='CANCELLED' WHERE id=?",HrPgIntegrationTest.id(refused)),"a refusal is final");
 }

 @Test void myShiftsShowOnlyOwnPublishedShiftsWithinABoundedWindow(){
  UUID u1=k(),u2=k();
  UUID s1=f.activeStaff("R1","1000"),s2=f.activeStaff("R2","1000");
  link(u1,s1);link(u2,s2);
  Actor me=self(u1,Perm.SELF_WORKDAY_READ),other=self(u2,Perm.SELF_WORKDAY_READ);
  LocalDate d1=LocalDate.parse("2026-11-09");
  UUID template=HrPgIntegrationTest.id(f.body(f.ok(f.time.createTemplate(f.rosterMgr,k(),new TemplateRequest("DAY","07:00",480)))));
  UUID roster=HrPgIntegrationTest.id(f.body(f.ok(f.time.createRoster(f.rosterMgr,k(),new RosterRequest(f.dept,d1,d1.plusDays(3))))));
  f.ok(f.time.addShift(f.rosterMgr,k(),roster,new ShiftRequest(template,s1,d1.plusDays(1),false)));
  f.ok(f.time.addShift(f.rosterMgr,k(),roster,new ShiftRequest(template,s1,d1,false)));
  f.ok(f.time.addShift(f.rosterMgr,k(),roster,new ShiftRequest(template,s2,d1,false)));
  assertEquals(List.of(),f.time.myShifts(me,null,null).get("shifts"),"a draft roster is never shown");
  var submitted=f.body(f.ok(f.time.submit(f.rosterMgr,k(),roster,new TimeService.Transition(1))));
  f.ok(f.time.review(f.rosterRev,k(),roster,new TimeService.Decision(HrPgIntegrationTest.ver(submitted),true,null)));
  @SuppressWarnings("unchecked") List<Map<String,Object>> mine=(List<Map<String,Object>>)f.time.myShifts(me,null,null).get("shifts");
  assertEquals(2,mine.size());
  assertEquals("2026-11-09",mine.get(0).get("date"));assertEquals("2026-11-10",mine.get(1).get("date"));
  assertEquals("2026-11-09T07:00:00Z",mine.get(0).get("startsAt"));
  assertEquals("PUBLISHED",mine.get(0).get("status"));assertEquals("Nurse",mine.get(0).get("role"));assertEquals("Ward 1",mine.get(0).get("department"));
  assertEquals(Set.of("shiftId","date","startsAt","endsAt","shiftCode","departmentId","department","role","overtime","status"),mine.get(0).keySet());
  assertEquals(1,((List<?>)f.time.myShifts(other,null,null).get("shifts")).size(),"each person sees only their own");
  assertEquals(1,((List<?>)f.time.myShifts(me,d1.plusDays(1),d1.plusDays(1)).get("shifts")).size());
  assertEquals("invalid_window",f.code(()->f.time.myShifts(me,d1,d1.plusDays(63))));
  assertEquals("invalid_window",f.code(()->f.time.myShifts(me,d1,d1.minusDays(1))));
  assertEquals(2,((List<?>)f.time.myShifts(me,d1,d1.plusDays(62)).get("shifts")).size());
  assertEquals(false,f.time.myShifts(self(k(),Perm.SELF_WORKDAY_READ),null,null).get("linked"));
  assertEquals("permission_denied",f.code(()->f.time.myShifts(self(u1,Perm.SELF_PROFILE),null,null)));
  assertEquals(List.of(),f.time.myShifts(new Actor(u1,f.cell,UUID.randomUUID(),me.grants()),null,null).get("shifts"),"another facility finds no linked record");
 }

 @Test void payslipsShowOnlyOwnLinesOfApprovedRuns(){
  Map<String,Object> run=f.approvedRun("400000","250000.50");
  UUID runId=HrPgIntegrationTest.id(run);
  UUID s1=f.admin.queryForObject("SELECT id FROM medicuria_hr.staff WHERE staff_number='S1'",UUID.class);
  UUID s2=f.admin.queryForObject("SELECT id FROM medicuria_hr.staff WHERE staff_number='S2'",UUID.class);
  UUID u1=k(),u2=k();link(u1,s1);link(u2,s2);
  Actor me=self(u1,Perm.SELF_PROFILE),other=self(u2,Perm.SELF_PROFILE);
  @SuppressWarnings("unchecked") List<Map<String,Object>> list=(List<Map<String,Object>>)f.payroll.myPayslips(me).get("items");
  assertEquals(1,list.size());
  assertEquals("389000",new java.math.BigDecimal((String)list.getFirst().get("net")).stripTrailingZeros().toPlainString());
  assertEquals("APPROVED",list.getFirst().get("runStatus"));
  assertEquals("2026-10-01",list.getFirst().get("periodStart"));
  assertNull(list.getFirst().get("paidAt"),"not paid until a confirmed payment exists");
  var slip=f.payroll.myPayslip(me,runId);
  @SuppressWarnings("unchecked") List<Map<String,Object>> earnings=(List<Map<String,Object>>)slip.get("earnings"),deductions=(List<Map<String,Object>>)slip.get("deductions");
  assertTrue(earnings.stream().anyMatch(e->"HOUSING".equals(e.get("code"))));
  assertTrue(deductions.stream().anyMatch(e->"SYNTH_TAX".equals(e.get("code"))));
  assertFalse(slip.containsKey("staffNumber"));
  assertEquals("260001",new java.math.BigDecimal((String)f.payroll.myPayslip(other,runId).get("net")).stripTrailingZeros().toPlainString(),"each person reads only their own line");
  // a calculated (not yet approved) run is never shown
  UUID nov=HrPgIntegrationTest.id(f.body(f.ok(f.payroll.createPeriod(f.prep,k(),new PeriodRequest(HrPgIntegrationTest.EMP,HrPgIntegrationTest.CTRY,HrPgIntegrationTest.CUR,LocalDate.parse("2026-11-01"),LocalDate.parse("2026-11-30"))))));
  UUID draft=HrPgIntegrationTest.id(f.body(f.ok(f.payroll.calculate(f.prep,k(),nov))));
  assertEquals(1,((List<?>)f.payroll.myPayslips(me).get("items")).size());
  assertEquals("not_found",f.code(()->f.payroll.myPayslip(me,draft)));
  assertEquals(false,f.payroll.myPayslips(self(k(),Perm.SELF_PROFILE)).get("linked"));
  assertEquals("staff_record_not_linked",f.code(()->f.payroll.myPayslip(self(k(),Perm.SELF_PROFILE),runId)));
  assertEquals("permission_denied",f.code(()->f.payroll.myPayslips(self(u1,Perm.SELF_WORKDAY_READ))));
 }

 @Test void directoryShowsTheWorkPhoneOnlyAndDriversComeFromThePositionCode(){
  UUID nurse=f.activeStaff("D0","1000");
  UUID driverPos=HrPgIntegrationTest.id(f.body(f.ok(f.staff.createPosition(f.officer,k(),new PositionRequest("DRIVER","Driver",f.dept)))));
  UUID ambPos=HrPgIntegrationTest.id(f.body(f.ok(f.staff.createPosition(f.officer,k(),new PositionRequest("DRIVER_AMB","Ambulance driver",f.dept)))));
  UUID lookalike=HrPgIntegrationTest.id(f.body(f.ok(f.staff.createPosition(f.officer,k(),new PositionRequest("CHAUFFEURX","Driver",f.dept)))));
  UUID nursePos=f.pos;
  f.pos=driverPos;UUID d1=f.activeStaff("D1","1000");
  f.pos=ambPos;UUID d2=f.activeStaff("D2","1000");
  f.pos=lookalike;f.activeStaff("D3","1000");
  f.pos=nursePos;
  for(UUID s:List.of(nurse,d1))
   f.admin.update("INSERT INTO medicuria_hr.staff_profiles(cell_id,facility_id,staff_id,work_phone,personal_phone,personal_email,address_line,updated_by,version) VALUES (?,?,?,?,?,?,?,?,1)",
    f.cell,f.facility,s,"+237600000"+(s.equals(d1)?"111":"000"),"+237699999999","private@synthetic.test","1 Private Street",k());
  // d1 is on a published shift covering the test clock (2026-11-07T06:00Z)
  UUID early=HrPgIntegrationTest.id(f.body(f.ok(f.time.createTemplate(f.rosterMgr,k(),new TemplateRequest("EARLY","05:00",480)))));
  LocalDate today=LocalDate.parse("2026-11-07");
  UUID roster=HrPgIntegrationTest.id(f.body(f.ok(f.time.createRoster(f.rosterMgr,k(),new RosterRequest(f.dept,today,today)))));
  f.ok(f.time.addShift(f.rosterMgr,k(),roster,new ShiftRequest(early,d1,today,false)));
  var submitted=f.body(f.ok(f.time.submit(f.rosterMgr,k(),roster,new TimeService.Transition(1))));
  f.ok(f.time.review(f.rosterRev,k(),roster,new TimeService.Decision(HrPgIntegrationTest.ver(submitted),true,null)));

  @SuppressWarnings("unchecked") List<Map<String,Object>> dir=(List<Map<String,Object>>)profile.directory(f.reader).get("items");
  Map<String,Object> n=dir.stream().filter(x->nurse.equals(x.get("id"))||nurse.toString().equals(String.valueOf(x.get("id")))).findFirst().orElseThrow();
  assertEquals("+237600000000",n.get("workPhone"));
  String all=dir.toString();
  assertFalse(all.contains("699999999")||all.contains("private@")||all.contains("Private Street"),"no personal contact data in the directory");
  assertFalse(n.containsKey("personalPhone"));

  @SuppressWarnings("unchecked") List<Map<String,Object>> drivers=(List<Map<String,Object>>)profile.drivers(f.reader).get("items");
  assertEquals(List.of(d1.toString(),d2.toString()),drivers.stream().map(x->String.valueOf(x.get("staffId"))).toList(),"on-shift first; free-text title is not matched");
  assertEquals(true,drivers.get(0).get("onShiftNow"));assertEquals(false,drivers.get(1).get("onShiftNow"));
  assertEquals("+237600000111",drivers.get(0).get("workPhone"));
  assertFalse(drivers.toString().contains("699999999"));
  assertEquals("permission_denied",f.code(()->profile.drivers(self(k(),Perm.SELF_PROFILE))));
  f.clock.now=Instant.parse("2026-11-07T13:30:00Z");
  assertEquals(false,((Map<?,?>)((List<?>)profile.drivers(f.reader).get("items")).get(0)).get("onShiftNow"),"after the shift ends nobody is on shift");
 }
}
