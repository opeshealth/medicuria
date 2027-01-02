package org.medicuria.hr;

import static org.medicuria.hr.Db.m;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Date;
import java.time.LocalDate;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain.*;

/**
 * Payroll registers of drawing 11 (V525-V529): advances and court deductions with their repayment schedule, part-month pay, the final
 * settlement calculation and pay questions. Every hospital value is a facility setting stamped on the row; the database repeats each rule
 * (maker-checker bound to the session actor, recomputed figures, immutable content, append-only repayments). Every state change writes its
 * audit and outbox event in the same transaction. Amounts are decimal strings in and out.
 */
@Service
public class PayRegisterService {
 private final Db db;
 public PayRegisterService(Db db){this.db=db;}

 public record AdvanceRequest(UUID staffId,String kind,String totalAmount,String monthlyAmount,LocalDate firstMonth,String reference,String reason){}
 public record MyAdvanceRequest(String totalAmount,String monthlyAmount,LocalDate firstMonth,String reason){}
 public record RegisterDecision(long expectedVersion,boolean approve,String note){}
 public record StopRequest(long expectedVersion,String reason){}
 public record RepaymentRequest(LocalDate month,String amount){}
 public record PartMonthRequest(UUID staffId,LocalDate month,String monthlySalary,Integer workingDays,String daysWorked,String reason,UUID correctsId,String correctionReason){}
 public record SettlementRequest(UUID staffId,String endReason,LocalDate lastDay,String monthlySalary,String daysUnpaid,String leaveDaysOwed,String noticeMonths,String serviceYears,UUID correctsId,String correctionReason){}
 public record QuestionRequest(UUID staffId,LocalDate month,String question){}
 public record AnswerRequest(long expectedVersion,String answer){}

 static final Set<String> ADVANCE_KINDS=Set.of("ADVANCE","COURT_ORDER","UNION_DUES","LOAN");
 static final Set<String> END_REASONS=Set.of("RESIGNATION","END_OF_CONTRACT","DISMISSAL","SERIOUS_MISCONDUCT","RETIREMENT");

 // ---------------------------------------------------------------- helpers
 private static BigDecimal money(String s,String code){
  if(s==null||!s.strip().matches("\\d{1,14}(\\.\\d{1,4})?"))throw new Violation(code);
  return new BigDecimal(s.strip());
 }
 /** Day and year counts: at most two decimals, as the columns store them. */
 private static BigDecimal days(String s,String code){
  if(s==null||!s.strip().matches("\\d{1,4}(\\.\\d{1,2})?"))throw new Violation(code);
  return new BigDecimal(s.strip());
 }
 private static String plain(Object o){return o==null?null:(o instanceof BigDecimal b?b.stripTrailingZeros().toPlainString():o.toString());}
 private static LocalDate monthOf(LocalDate d,String code){if(d==null)throw new Violation(code);return d.withDayOfMonth(1);}
 private static String text(String s,int min,int max,String code){
  if(s==null||s.strip().length()<min||s.strip().length()>max)throw new Violation(code);
  return s.strip();
 }
 private static long setting(Map<String,Object> cur,String key){return FacilitySettings.number(cur,key);}
 private Map<String,Object> money(Map<String,Object> row,String...keys){for(String k:keys)if(row.containsKey(k))row.put(k,plain(row.get(k)));return row;}
 private static void page(int page,int size){if(page<0||size<1||size>100)throw new Violation("invalid_pagination");}
 private static long version(Map<String,Object> x){return ((Number)x.get("version")).longValue();}
 private Map<String,Object> locked(String table,UUID id){
  List<Map<String,Object>> r=db.rows("SELECT * FROM medicuria_hr."+table+" WHERE id=? FOR UPDATE",id);
  if(r.isEmpty())throw new Violation("not_found");
  return r.getFirst();
 }
 private void exists(UUID staff){
  List<Map<String,Object>> s=db.rows("SELECT status FROM medicuria_hr.staff WHERE id=?",staff);
  if(s.isEmpty())throw new Violation("not_found");
 }

 // ---------------------------------------------------------------- advances and court deductions (V525, V526)
 // left_amount: still to be taken from later pay. What an approved run took counts at once; it becomes a repayment when the payment is confirmed, and a
 // reversed run gives it back. For reading only: what a run, a settlement or a repayment may take is counted by OpenDebts and the database.
 private static final String ADV_COLS="v.id,v.staff_id,v.kind,v.total_amount,v.monthly_amount,v.first_month,v.reference,v.reason,v.status,v.requested_by,v.decided_by,v.decided_at,v.decision_note,"+
  "v.stopped_by,v.stopped_at,v.stop_reason,v.paid_out_at,v.max_months,v.max_percent,v.version,v.created_at,s.staff_number,s.given_name,s.family_name,"+
  "v.total_amount-coalesce((SELECT sum(p.amount) FROM medicuria_hr.pay_advance_repayments p WHERE p.advance_id=v.id),0)"+
  "-coalesce((SELECT sum(d.amount) FROM medicuria_hr.pay_advance_deductions d JOIN medicuria_hr.payroll_runs r ON r.id=d.run_id WHERE d.advance_id=v.id AND r.status='APPROVED'),0) AS left_amount";
 private static final String ADV_FROM=" FROM medicuria_hr.pay_advances v JOIN medicuria_hr.staff s ON s.id=v.staff_id";
 private Map<String,Object> advance(UUID id){
  return money(db.one("SELECT "+ADV_COLS+ADV_FROM+" WHERE v.id=?",id),"totalAmount","monthlyAmount","leftAmount");
 }
 /** The contract running on the given day. A renewal approved ahead is ACTIVE before it begins, while the current one is already SUPERSEDED; without one that runs, the ACTIVE one. */
 static final String IN_FORCE=" AND (status='ACTIVE' OR status IN ('SUPERSEDED','ENDED') AND effective_from<=? AND effective_to>=?) ORDER BY (effective_from<=?) DESC,contract_version DESC LIMIT 1";
 private Date today(){return Date.valueOf(LocalDate.ofInstant(db.clock.instant(),db.zone()));}
 /**
  * Asks for an advance or a court deduction, paid back monthly. Refused above the hospital's number of months or share of the base salary; a court
  * order needs its reference.
  */
 public Reply requestAdvance(Actor a,UUID cmd,AdvanceRequest r){
  a.require(Perm.PAYROLL_PREPARE);
  return db.command(a,cmd,"PAY_ADVANCE",r,()->enterAdvance(a,cmd,r));
 }
 /** An employee asks for an advance on their own pay: the same limits, and the same decision by somebody else. The person comes from the sign-in. */
 public Reply requestMyAdvance(Actor a,UUID cmd,MyAdvanceRequest r){
  a.require(Perm.SELF_PROFILE);
  return db.command(a,cmd,"PAY_ADVANCE_SELF",r,()->{
   if(r==null)throw new Violation("invalid_advance");
   UUID own=self().orElseThrow(()->new Violation("staff_record_not_linked"));
   return enterAdvance(a,cmd,new AdvanceRequest(own,"ADVANCE",r.totalAmount(),r.monthlyAmount(),r.firstMonth(),null,r.reason()));
  });
 }
 private Reply enterAdvance(Actor a,UUID cmd,AdvanceRequest r){
   if(r==null||r.staffId()==null||r.kind()==null||!ADVANCE_KINDS.contains(r.kind()))throw new Violation("invalid_advance");
   BigDecimal total=money(r.totalAmount(),"invalid_advance"),monthly=money(r.monthlyAmount(),"invalid_advance");
   TypedPay.check(TypedPay.ofStaff(db,r.staffId()),r.totalAmount(),r.monthlyAmount());
   if(total.signum()<=0||monthly.signum()<=0||monthly.compareTo(total)>0)throw new Violation("invalid_advance");
   String ref=r.reference()==null||r.reference().isBlank()?null:text(r.reference(),1,120,"invalid_advance");
   if("COURT_ORDER".equals(r.kind())&&ref==null)throw new Violation("invalid_advance",List.of("COURT_REFERENCE_REQUIRED"));
   String reason=text(r.reason(),3,300,"reason_required");
   LocalDate first=monthOf(r.firstMonth(),"invalid_advance");
   exists(r.staffId());
   List<Map<String,Object>> c=db.rows("SELECT base_amount FROM medicuria_hr.contracts WHERE staff_id=?"+IN_FORCE,r.staffId(),today(),today(),today());
   if(c.isEmpty())throw new Violation("contract_missing");
   BigDecimal base=(BigDecimal)c.getFirst().get("baseAmount");
   Map<String,Object> cur=FacilitySettings.current(db);
   long maxMonths=setting(cur,"advance_max_months"),maxPct=setting(cur,"advance_max_percent_of_base");
   long months=total.divide(monthly,0,RoundingMode.CEILING).longValue();
   if(months>maxMonths)throw new Violation("invalid_advance",List.of("MORE_THAN_MAX_MONTHS:"+maxMonths));
   if(monthly.multiply(BigDecimal.valueOf(100)).compareTo(base.multiply(BigDecimal.valueOf(maxPct)))>0)throw new Violation("invalid_advance",List.of("ABOVE_MAX_PERCENT_OF_BASE:"+maxPct));
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.pay_advances(id,cell_id,facility_id,staff_id,kind,total_amount,monthly_amount,first_month,reference,reason,base_amount,max_months,max_percent,status,requested_by,version) "+
    "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'REQUESTED',?,1)",id,a.cell(),a.facility(),r.staffId(),r.kind(),total,monthly,Date.valueOf(first),ref,reason,base,(int)maxMonths,(int)maxPct,a.id());
   db.audit(a,cmd,"PAYADVANCE",id,"REQUEST",null,"REQUESTED",1,m("staffId",r.staffId().toString(),"kind",r.kind()));
   DecisionNotices.ask(db,a,cmd,ADVANCE_WAITS,id,"/workforce/hr/payroll",List.of(DecisionNotices.Job.DIRECTOR),DecisionNotices.PAYROLL);
   return new Reply(201,advance(id));
 }
 /** Another person approves or refuses it; never the one who asked and never the person it is about. A refusal needs a reason. */
 public Reply decideAdvance(Actor a,UUID cmd,UUID id,RegisterDecision d){
  a.require(Perm.PAYROLL_APPROVE);
  return db.command(a,cmd,"PAY_ADVANCE_DECIDE|"+id,d,()->{
   Map<String,Object> x=locked("pay_advances",id);
   if(version(x)!=d.expectedVersion())throw new Violation("stale_version");
   if(!"REQUESTED".equals(x.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(x.get("requestedBy")))throw new Violation("approver_must_be_independent");
   notSubject(x);
   if(!d.approve()&&(d.note()==null||d.note().isBlank()))throw new Violation("reason_required");
   String to=d.approve()?"APPROVED":"REJECTED";
   db.jdbc.update("UPDATE medicuria_hr.pay_advances SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE id=?",to,a.id(),d.note(),id);
   db.audit(a,cmd,"PAYADVANCE",id,d.approve()?"APPROVE":"REJECT","REQUESTED",to,d.expectedVersion()+1,m());
   return new Reply(200,advance(id));
  });
 }
 /** Stops an approved advance with a reason. What was already paid back stays recorded. */
 public Reply stopAdvance(Actor a,UUID cmd,UUID id,StopRequest s){
  a.require(Perm.PAYROLL_APPROVE);
  return db.command(a,cmd,"PAY_ADVANCE_STOP|"+id,s,()->{
   Map<String,Object> x=locked("pay_advances",id);
   if(version(x)!=s.expectedVersion())throw new Violation("stale_version");
   if(!"APPROVED".equals(x.get("status")))throw new Violation("invalid_transition");
   String why=text(s.reason(),3,300,"reason_required");
   notSubject(x);
   db.jdbc.update("UPDATE medicuria_hr.pay_advances SET status='STOPPED',stopped_by=?,stopped_at=clock_timestamp(),stop_reason=?,version=version+1 WHERE id=?",a.id(),why,id);
   db.audit(a,cmd,"PAYADVANCE",id,"STOP","APPROVED","STOPPED",s.expectedVersion()+1,m());
   return new Reply(200,advance(id));
  });
 }
 /** Records the month's repayment (added, never edited). Amount defaults to the monthly amount, or what is left when less; nothing left closes it as REPAID. */
 public Reply recordRepayment(Actor a,UUID cmd,UUID id,RepaymentRequest r){
  a.require(Perm.PAYROLL_PREPARE);
  return db.command(a,cmd,"PAY_ADVANCE_REPAY|"+id,r,()->{
   if(r==null)throw new Violation("malformed_request");
   Map<String,Object> x=locked("pay_advances",id);
   if(!"APPROVED".equals(x.get("status")))throw new Violation("invalid_transition");
   LocalDate month=monthOf(r.month(),"invalid_repayment");
   if(month.isBefore(LocalDate.parse((String)x.get("firstMonth"))))throw new Violation("invalid_repayment");
   BigDecimal total=(BigDecimal)x.get("totalAmount"),monthly=(BigDecimal)x.get("monthlyAmount");
   BigDecimal paid=db.jdbc.queryForObject("SELECT coalesce(sum(amount),0) FROM medicuria_hr.pay_advance_repayments WHERE advance_id=?",BigDecimal.class,id);
   // What a run on its way or a final settlement already takes is not free to be paid back a second time.
   BigDecimal left=db.jdbc.queryForObject("SELECT greatest(0,"+OpenDebts.LEFT+") FROM medicuria_hr.pay_advances v WHERE v.id=?",BigDecimal.class,id);
   BigDecimal amount=r.amount()==null||r.amount().isBlank()?monthly.min(left):money(r.amount(),"invalid_repayment");
   if(r.amount()!=null&&!r.amount().isBlank())TypedPay.check(TypedPay.ofStaff(db,(UUID)x.get("staffId")),r.amount());
   if(amount.signum()<=0||amount.compareTo(left)>0)throw new Violation("invalid_repayment",List.of("LEFT:"+plain(left)));
   if(!db.rows("SELECT 1 FROM medicuria_hr.pay_advance_repayments WHERE advance_id=? AND repay_month=?",id,Date.valueOf(month)).isEmpty()
     ||!db.rows("SELECT 1 FROM medicuria_hr.pay_advance_deductions d JOIN medicuria_hr.payroll_runs r ON r.id=d.run_id WHERE d.advance_id=? AND d.repay_month=? AND r.status IN ('CALCULATED','SUBMITTED','APPROVED')",id,Date.valueOf(month)).isEmpty())
    throw new Violation("duplicate_record");
   BigDecimal after=total.subtract(paid).subtract(amount);
   db.jdbc.update("INSERT INTO medicuria_hr.pay_advance_repayments(id,cell_id,facility_id,advance_id,repay_month,amount,left_after,recorded_by) VALUES (?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),id,Date.valueOf(month),amount,after,a.id());
   long v=version(x);
   db.audit(a,cmd,"PAYADVANCE",id,"REPAY","APPROVED",after.signum()==0?"REPAID":"APPROVED",after.signum()==0?v+1:v,m("month",month.toString()));
   if(after.signum()==0)db.jdbc.update("UPDATE medicuria_hr.pay_advances SET status='REPAID',version=version+1 WHERE id=?",id);
   return new Reply(201,getAdvanceBody(id));
  });
 }
 /** The advance, what was paid back, and the schedule month by month. A month already taken shows the real amount, a coming month the planned one. */
 private Map<String,Object> getAdvanceBody(UUID id){
  Map<String,Object> out=advance(id);
  List<Map<String,Object>> paid=db.rows("SELECT repay_month,amount,left_after,recorded_by,created_at FROM medicuria_hr.pay_advance_repayments WHERE advance_id=? ORDER BY repay_month",id);
  paid.forEach(p->money(p,"amount","leftAfter"));
  out.put("repayments",paid);
  // the planned schedule: one line per month from the first month until nothing is left (what was taken is shown where recorded)
  BigDecimal left=new BigDecimal((String)out.get("totalAmount")),monthly=new BigDecimal((String)out.get("monthlyAmount"));
  Map<String,BigDecimal> taken=new HashMap<>();
  for(var p:paid)taken.put((String)p.get("repayMonth"),new BigDecimal((String)p.get("amount")));
  // What is still to be planned: nothing for months that a repayment out of turn (a final settlement) already covered.
  BigDecimal open=left.subtract(taken.values().stream().reduce(BigDecimal.ZERO,BigDecimal::add));
  List<Map<String,Object>> plan=new ArrayList<>();
  LocalDate mo=LocalDate.parse((String)out.get("firstMonth"));
  for(int i=0;i<240&&left.signum()>0;i++,mo=mo.plusMonths(1)){
   BigDecimal t=taken.getOrDefault(mo.toString(),null);
   BigDecimal step=t!=null?t:monthly.min(open);
   if(step.signum()==0)continue;
   if(t==null)open=open.subtract(step);
   left=left.subtract(step);
   plan.add(m("month",mo.toString(),"taken",plain(step),"left",plain(left),"recorded",t!=null));
  }
  out.put("schedule",plan);
  return out;
 }
 public Map<String,Object> getAdvance(Actor a,UUID id){
  a.require(Perm.PAYROLL_READ);
  return db.scoped(a,()->mineOrDesk(a,getAdvanceBody(id)));
 }
 /** The salary advances. A person without the right to read pay sees only their own. */
 public Map<String,Object> listAdvances(Actor a,UUID staffId,String status,int page,int size){
  a.require(Perm.PAYROLL_READ);
  page(page,size);
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();StringBuilder w=new StringBuilder(" WHERE true");
   if(staffId!=null){w.append(" AND v.staff_id=?");args.add(staffId);}
   onlyMine(a,w,args,"v.staff_id");
   if(status!=null){w.append(" AND v.status=?");args.add(status);}
   long total=db.jdbc.queryForObject("SELECT count(*)"+ADV_FROM+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   List<Map<String,Object>> items=db.rows("SELECT "+ADV_COLS+ADV_FROM+w+" ORDER BY v.created_at DESC,v.id LIMIT ? OFFSET ?",args.toArray());
   items.forEach(x->money(x,"totalAmount","monthlyAmount","leftAmount"));
   return db.pageOf(items,page,size,total);
  });
 }

 // ---------------------------------------------------------------- part-month pay (V527)
 private static final String PM_COLS="p.id,p.staff_id,p.pay_month,p.monthly_salary,p.working_days,p.days_worked,p.reason,p.pay_amount,p.corrects_id,p.correction_reason,p.status,"+
  "p.entered_by,p.checked_by,p.checked_at,p.check_note,p.version,p.created_at,s.staff_number,s.given_name,s.family_name";
 private static final String PM_FROM=" FROM medicuria_hr.part_month_pay p JOIN medicuria_hr.staff s ON s.id=p.staff_id";
 private Map<String,Object> partMonth(UUID id){return money(db.one("SELECT "+PM_COLS+PM_FROM+" WHERE p.id=?",id),"monthlySalary","daysWorked","payAmount");}
 /** Enters part-month pay; with correctsId it replaces an ENTERED or SENT_BACK entry (which becomes CORRECTED) and needs a correction reason. */
 public Reply enterPartMonth(Actor a,UUID cmd,PartMonthRequest r){
  a.require(Perm.PAYROLL_PREPARE);
  return db.command(a,cmd,"PART_MONTH",r,()->{
   if(r==null||r.staffId()==null||r.reason()==null||!Set.of("STARTER","LEAVER").contains(r.reason()))throw new Violation("invalid_part_month");
   LocalDate month=monthOf(r.month(),"invalid_part_month");
   BigDecimal salary=money(r.monthlySalary(),"invalid_part_month"),worked=days(r.daysWorked(),"invalid_part_month");
   TypedPay.check(TypedPay.ofStaff(db,r.staffId()),r.monthlySalary());
   if(salary.signum()<=0)throw new Violation("invalid_part_month");
   int days=r.workingDays()!=null?r.workingDays():month.lengthOfMonth();
   if(days<1||days>31||worked.compareTo(BigDecimal.valueOf(days))>0)throw new Violation("invalid_part_month",List.of("DAYS_WORKED_ABOVE_WORKING_DAYS"));
   exists(r.staffId());
   String why=null;
   if(r.correctsId()!=null){
    why=text(r.correctionReason(),3,300,"reason_required");
    Map<String,Object> old=locked("part_month_pay",r.correctsId());
    if(!List.of("ENTERED","SENT_BACK").contains(old.get("status")))throw new Violation("invalid_transition");
    if(!r.staffId().equals(old.get("staffId")))throw new Violation("invalid_part_month",List.of("OTHER_STAFF_MEMBER"));
    db.jdbc.update("UPDATE medicuria_hr.part_month_pay SET status='CORRECTED',version=version+1 WHERE id=?",r.correctsId());
    db.audit(a,cmd,"PARTMONTH",r.correctsId(),"CORRECT",(String)old.get("status"),"CORRECTED",version(old)+1,m());
   }
   int scale=(int)setting(FacilitySettings.current(db),"pay_register_rounding_scale");
   if(!db.rows("SELECT 1 FROM medicuria_hr.part_month_pay WHERE staff_id=? AND pay_month=? AND status IN ('ENTERED','CHECKED')",r.staffId(),Date.valueOf(month)).isEmpty())throw new Violation("duplicate_record");
   UUID id=UUID.randomUUID();
   // the amount is computed by PostgreSQL with the exact expression its CHECK uses
   db.jdbc.update("INSERT INTO medicuria_hr.part_month_pay(id,cell_id,facility_id,staff_id,pay_month,monthly_salary,working_days,days_worked,reason,rounding_scale,pay_amount,corrects_id,correction_reason,status,entered_by,version) "+
    "VALUES (?,?,?,?,?,?,?,?,?,?,round(?::numeric*?::numeric/?::int,?::int),?,?,'ENTERED',?,1)",
    id,a.cell(),a.facility(),r.staffId(),Date.valueOf(month),salary,days,worked,r.reason(),scale,salary,worked,days,scale,r.correctsId(),why,a.id());
   db.audit(a,cmd,"PARTMONTH",id,"ENTER",null,"ENTERED",1,m("staffId",r.staffId().toString(),"month",month.toString()));
   return new Reply(201,partMonth(id));
  });
 }
 /** A second person checks the entry (approve=true) or sends it back with a note (approve=false). */
 public Reply checkPartMonth(Actor a,UUID cmd,UUID id,RegisterDecision d){
  a.require(Perm.PAYROLL_APPROVE);
  return db.command(a,cmd,"PART_MONTH_CHECK|"+id,d,()->{
   Map<String,Object> x=locked("part_month_pay",id);
   if(version(x)!=d.expectedVersion())throw new Violation("stale_version");
   if(!"ENTERED".equals(x.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(x.get("enteredBy")))throw new Violation("reviewer_must_be_independent");
   notSubject(x);
   if(!d.approve()&&(d.note()==null||d.note().isBlank()))throw new Violation("reason_required");
   String to=d.approve()?"CHECKED":"SENT_BACK";
   db.jdbc.update("UPDATE medicuria_hr.part_month_pay SET status=?,checked_by=?,checked_at=clock_timestamp(),check_note=?,version=version+1 WHERE id=?",to,a.id(),d.note(),id);
   db.audit(a,cmd,"PARTMONTH",id,d.approve()?"CHECK":"SEND_BACK","ENTERED",to,d.expectedVersion()+1,m());
   return new Reply(200,partMonth(id));
  });
 }
 public Map<String,Object> getPartMonth(Actor a,UUID id){
  a.require(Perm.PAYROLL_READ);
  return db.scoped(a,()->mineOrDesk(a,partMonth(id)));
 }
 /** The part-month pay records. A person without the right to read pay sees only their own. */
 public Map<String,Object> listPartMonth(Actor a,UUID staffId,String status,int page,int size){
  a.require(Perm.PAYROLL_READ);
  page(page,size);
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();StringBuilder w=new StringBuilder(" WHERE true");
   if(staffId!=null){w.append(" AND p.staff_id=?");args.add(staffId);}
   onlyMine(a,w,args,"p.staff_id");
   if(status!=null){w.append(" AND p.status=?");args.add(status);}
   long total=db.jdbc.queryForObject("SELECT count(*)"+PM_FROM+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   List<Map<String,Object>> items=db.rows("SELECT "+PM_COLS+PM_FROM+w+" ORDER BY p.created_at DESC,p.id LIMIT ? OFFSET ?",args.toArray());
   items.forEach(x->money(x,"monthlySalary","daysWorked","payAmount"));
   return db.pageOf(items,page,size,total);
  });
 }

 // ---------------------------------------------------------------- final settlement (V528)
 private static final String FS_COLS="f.id,f.staff_id,f.end_reason,f.last_day,f.monthly_salary,f.days_unpaid,f.leave_days_owed,f.notice_months,f.service_years,f.rules,"+
  "f.unpaid_pay,f.leave_pay,f.notice_pay,f.end_of_service_pay,f.advances_owed,(f.rules->>'debtsNotPaidOut')::numeric AS advances_not_paid_out,f.total_before_tax,f.corrects_id,f.correction_reason,f.status,f.entered_by,f.checked_by,f.checked_at,"+
  "f.approved_by,f.approved_at,f.sent_back_at,(SELECT b.given_name||' '||b.family_name FROM medicuria_hr.staff b WHERE b.user_ref=f.sent_back_by LIMIT 1) AS sent_back_by_name,f.decision_note,f.version,f.created_at,s.staff_number,s.given_name,s.family_name,fp.amount AS paid_amount,fp.paid_on,fp.reference AS payment_reference";
 private static final String FS_FROM=" FROM medicuria_hr.final_settlements f JOIN medicuria_hr.staff s ON s.id=f.staff_id LEFT JOIN medicuria_hr.final_settlement_payments fp ON fp.settlement_id=f.id";
 private static final String[] FS_MONEY={"monthlySalary","daysUnpaid","leaveDaysOwed","noticeMonths","serviceYears","unpaidPay","leavePay","noticePay","endOfServicePay","advancesOwed","advancesNotPaidOut","totalBeforeTax","paidAmount"};
 private Map<String,Object> settlement(UUID id){return money(db.one("SELECT "+FS_COLS+FS_FROM+" WHERE f.id=?",id),FS_MONEY);}
 /**
  * End-of-service pay (indemnité de licenciement) under the stamped tiers: a percentage of the monthly salary per year of service, by band
  * (years 1-5, 6-10, beyond 10), only for DISMISSAL and only from the minimum years of service. Pure; exposed for tests.
  */
 static BigDecimal severance(String reason,BigDecimal salary,BigDecimal years,long minYears,long p1,long p2,long p3,int scale){
  if(!"DISMISSAL".equals(reason)||years.compareTo(BigDecimal.valueOf(minYears))<0)return BigDecimal.ZERO.setScale(scale);
  BigDecimal five=BigDecimal.valueOf(5),ten=BigDecimal.TEN;
  BigDecimal b1=years.min(five),b2=years.min(ten).subtract(five).max(BigDecimal.ZERO),b3=years.subtract(ten).max(BigDecimal.ZERO);
  BigDecimal pct=b1.multiply(BigDecimal.valueOf(p1)).add(b2.multiply(BigDecimal.valueOf(p2))).add(b3.multiply(BigDecimal.valueOf(p3)));
  return salary.multiply(pct).divide(BigDecimal.valueOf(100),scale,RoundingMode.HALF_UP);
 }
 private static BigDecimal leftOf(List<Map<String,Object>> debts){
  return debts.stream().map(d->((BigDecimal)d.get("leftAmount")).max(BigDecimal.ZERO)).reduce(BigDecimal.ZERO,BigDecimal::add);
 }
 /**
  * Calculates the final settlement of a person who leaves, from the hospital's settings, and stamps those values on the row. Severance is refused
  * while the hospital has not set its percentages.
  */
 public Reply enterSettlement(Actor a,UUID cmd,SettlementRequest r){
  a.require(Perm.PAYROLL_PREPARE);
  return db.command(a,cmd,"FINAL_SETTLEMENT",r,()->{
   if(r==null||r.staffId()==null||r.endReason()==null||!END_REASONS.contains(r.endReason())||r.lastDay()==null)throw new Violation("invalid_settlement");
   BigDecimal salary=money(r.monthlySalary(),"invalid_settlement"),unpaid=days(r.daysUnpaid(),"invalid_settlement"),leave=days(r.leaveDaysOwed(),"invalid_settlement"),
    years=days(r.serviceYears(),"invalid_settlement");
   TypedPay.check(TypedPay.ofStaff(db,r.staffId()),r.monthlySalary());
   if(salary.signum()<=0||unpaid.compareTo(BigDecimal.valueOf(62))>0||leave.compareTo(BigDecimal.valueOf(365))>0||years.compareTo(BigDecimal.valueOf(60))>0)throw new Violation("invalid_settlement");
   exists(r.staffId());
   Map<String,Object> cur=FacilitySettings.current(db);
   long divisor=setting(cur,"settlement_day_divisor"),noticeDefault=setting(cur,"settlement_notice_months"),minYears=setting(cur,"severance_min_years");
   // Severance tiers are governed settings with no shipped value: refused only when this settlement actually owes end-of-service pay.
   Long q1=(Long)cur.get("severance_percent_years_1_5"),q2=(Long)cur.get("severance_percent_years_6_10"),q3=(Long)cur.get("severance_percent_years_over_10");
   if("DISMISSAL".equals(r.endReason())&&years.compareTo(BigDecimal.valueOf(minYears))>=0){
    List<String> missing=new ArrayList<>();
    if(q1==null)missing.add("severance_percent_years_1_5");if(q2==null)missing.add("severance_percent_years_6_10");if(q3==null)missing.add("severance_percent_years_over_10");
    if(!missing.isEmpty())throw new Violation("setting_not_approved",missing);
   }
   long p1=q1==null?0:q1,p2=q2==null?0:q2,p3=q3==null?0:q3;
   int scale=(int)setting(cur,"pay_register_rounding_scale");
   BigDecimal notice=r.noticeMonths()==null||r.noticeMonths().isBlank()
    ?BigDecimal.valueOf("DISMISSAL".equals(r.endReason())?noticeDefault:0):days(r.noticeMonths(),"invalid_settlement");
   if(notice.compareTo(BigDecimal.valueOf(12))>0)throw new Violation("invalid_settlement");
   if("SERIOUS_MISCONDUCT".equals(r.endReason())&&notice.signum()!=0)throw new Violation("invalid_settlement",List.of("NO_NOTICE_FOR_SERIOUS_MISCONDUCT"));
   String why=null;
   if(r.correctsId()!=null){
    why=text(r.correctionReason(),3,300,"reason_required");
    Map<String,Object> old=locked("final_settlements",r.correctsId());
    if(!List.of("ENTERED","SENT_BACK").contains(old.get("status")))throw new Violation("invalid_transition");
    if(!r.staffId().equals(old.get("staffId")))throw new Violation("invalid_settlement",List.of("OTHER_STAFF_MEMBER"));
    db.jdbc.update("UPDATE medicuria_hr.final_settlements SET status='CORRECTED',version=version+1 WHERE id=?",r.correctsId());
    db.audit(a,cmd,"SETTLEMENT",r.correctsId(),"CORRECT",(String)old.get("status"),"CORRECTED",version(old)+1,m());
   }
   if(!db.rows("SELECT 1 FROM medicuria_hr.final_settlements WHERE staff_id=? AND status IN ('ENTERED','CHECKED','APPROVED')",r.staffId()).isEmpty())throw new Violation("duplicate_record");
   OpenDebts.lock(db,r.staffId());
   // Same rule as a pay run: only what was really handed over is taken back. The rest is named on the settlement, not taken.
   List<Map<String,Object>> all=db.rows("SELECT v.id,v.kind,"+OpenDebts.HANDED_OVER+" AS handed_over,"+OpenDebts.LEFT+" AS left_amount FROM medicuria_hr.pay_advances v WHERE v.staff_id=? AND v.status='APPROVED' ORDER BY v.created_at,v.id",r.staffId());
   List<Map<String,Object>> debts=all.stream().filter(d->Boolean.TRUE.equals(d.get("handedOver"))).toList();
   BigDecimal owed=leftOf(debts),notPaidOut=leftOf(all).subtract(owed);
   BigDecimal sev=severance(r.endReason(),salary,years,minYears,p1,p2,p3,scale);
   // the same expressions as the row below: a settlement takes back no more than it pays
   BigDecimal pays=db.jdbc.queryForObject("SELECT round(x.s*x.u/x.dv,x.sc)+round(x.s*x.l/x.dv,x.sc)+round(x.s*x.n,x.sc)+x.sev FROM (SELECT ?::numeric AS s,?::numeric AS u,?::numeric AS l,?::numeric AS n,?::int AS dv,?::int AS sc,?::numeric AS sev) x",
    BigDecimal.class,salary,unpaid,leave,notice,(int)divisor,scale,sev);
   Map<String,Object> rules=m("settlementDayDivisor",divisor,"settlementNoticeMonths",noticeDefault,"severanceMinYears",minYears,"severancePercentYears1To5",q1,
    "severancePercentYears6To10",q2,"severancePercentYearsOver10",q3,"payRegisterRoundingScale",scale,"debtsTaken",OpenDebts.share(debts,pays),"debtsNotPaidOut",notPaidOut.toPlainString());
   UUID id=UUID.randomUUID();
   // day-based lines and the total are computed by PostgreSQL with the exact expressions its CHECKs use
   db.jdbc.update("INSERT INTO medicuria_hr.final_settlements(id,cell_id,facility_id,staff_id,end_reason,last_day,monthly_salary,days_unpaid,leave_days_owed,notice_months,service_years,rules,"+
    "day_divisor,rounding_scale,severance_min_years,unpaid_pay,leave_pay,notice_pay,end_of_service_pay,advances_owed,total_before_tax,corrects_id,correction_reason,status,entered_by,version) "+
    "SELECT ?,?,?,?,?,?,x.s,x.u,x.l,x.n,?,?::jsonb,x.dv,x.sc,?,round(x.s*x.u/x.dv,x.sc),round(x.s*x.l/x.dv,x.sc),round(x.s*x.n,x.sc),x.sev,x.ow,"+
    "round(x.s*x.u/x.dv,x.sc)+round(x.s*x.l/x.dv,x.sc)+round(x.s*x.n,x.sc)+x.sev-x.ow,?,?,'ENTERED',?,1 "+
    "FROM (SELECT ?::numeric AS s,?::numeric AS u,?::numeric AS l,?::numeric AS n,?::int AS dv,?::int AS sc,?::numeric AS sev,?::numeric AS ow) x",
    id,a.cell(),a.facility(),r.staffId(),r.endReason(),Date.valueOf(r.lastDay()),years,db.encode(rules),(int)minYears,r.correctsId(),why,a.id(),
    salary,unpaid,leave,notice,(int)divisor,scale,sev,owed);
   db.audit(a,cmd,"SETTLEMENT",id,"ENTER",null,"ENTERED",1,m("staffId",r.staffId().toString(),"endReason",r.endReason()));
   return new Reply(201,settlement(id));
  });
 }
 /** Second person: check (approve=true) or send back with a note. */
 public Reply checkSettlement(Actor a,UUID cmd,UUID id,RegisterDecision d){
  a.require(Perm.PAYROLL_READ);
  return db.command(a,cmd,"FINAL_SETTLEMENT_CHECK|"+id,d,()->{
   if(!a.has(Perm.PAYROLL_PREPARE)&&!a.has(Perm.PAYROLL_APPROVE))throw new Violation("permission_denied");
   Map<String,Object> x=locked("final_settlements",id);
   if(version(x)!=d.expectedVersion())throw new Violation("stale_version");
   if(!"ENTERED".equals(x.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(x.get("enteredBy")))throw new Violation("reviewer_must_be_independent");
   notSubject(x);
   if(!d.approve()&&(d.note()==null||d.note().isBlank()))throw new Violation("reason_required");
   String to=d.approve()?"CHECKED":"SENT_BACK";
   db.jdbc.update("UPDATE medicuria_hr.final_settlements SET status=?,checked_by=?,checked_at=clock_timestamp(),decision_note=?,version=version+1 WHERE id=?",to,a.id(),d.note(),id);
   db.audit(a,cmd,"SETTLEMENT",id,d.approve()?"CHECK":"SEND_BACK","ENTERED",to,d.expectedVersion()+1,m());
   if(d.approve())DecisionNotices.ask(db,a,cmd,SETTLEMENT_WAITS,id,"/workforce/hr/payroll",List.of(DecisionNotices.Job.DIRECTOR),DecisionNotices.PAYROLL);
   return new Reply(200,settlement(id));
  });
 }
 /** Third person: approve (neither maker nor checker) or send back. */
 public Reply approveSettlement(Actor a,UUID cmd,UUID id,RegisterDecision d){
  a.require(Perm.PAYROLL_APPROVE);
  return db.command(a,cmd,"FINAL_SETTLEMENT_APPROVE|"+id,d,()->{
   Map<String,Object> x=locked("final_settlements",id);
   if(version(x)!=d.expectedVersion())throw new Violation("stale_version");
   if(!"CHECKED".equals(x.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(x.get("enteredBy"))||a.id().equals(x.get("checkedBy")))throw new Violation("approver_must_be_independent");
   notSubject(x);
   if(!d.approve()&&(d.note()==null||d.note().isBlank()))throw new Violation("reason_required");
   if(d.approve())db.jdbc.update("UPDATE medicuria_hr.final_settlements SET status='APPROVED',approved_by=?,approved_at=clock_timestamp(),decision_note=coalesce(?,decision_note),version=version+1 WHERE id=?",a.id(),d.note(),id);
   else db.jdbc.update("UPDATE medicuria_hr.final_settlements SET status='SENT_BACK',decision_note=?,version=version+1 WHERE id=?",d.note(),id);
   // The approval is final, so what the settlement takes back is recorded now, in the same transaction.
   if(d.approve())OpenDebts.repaidBySettlement(db,a,cmd,x);
   String to=d.approve()?"APPROVED":"SENT_BACK";
   db.audit(a,cmd,"SETTLEMENT",id,d.approve()?"APPROVE":"SEND_BACK","CHECKED",to,d.expectedVersion()+1,m());
   return new Reply(200,settlement(id));
  });
 }
 public record SettlementPaidRequest(long expectedVersion,String amount,LocalDate paidOn,String reference){}
 /** Records that an approved settlement was paid, once. The figures stay before tax, so the paid amount may be lower and is never higher. */
 public Reply paySettlement(Actor a,UUID cmd,UUID id,SettlementPaidRequest r){
  a.require(Perm.PAYMENT_INSTRUCT);
  if(r==null||r.reference()==null||r.reference().isBlank()||r.reference().strip().length()>120)throw new Violation("invalid_field",List.of("reference"));
  if(r.amount()==null||!r.amount().matches("\\d{1,14}(\\.\\d{1,4})?")||new BigDecimal(r.amount()).signum()<=0)throw new Violation("invalid_field",List.of("amount"));
  return db.command(a,cmd,"FINAL_SETTLEMENT_PAID|"+id,r,()->{
   if(r.paidOn()==null||r.paidOn().isAfter(LocalDate.ofInstant(db.clock.instant(),db.zone())))throw new Violation("invalid_field",List.of("paidOn"));
   Map<String,Object> x=locked("final_settlements",id);
   if(version(x)!=r.expectedVersion())throw new Violation("stale_version");
   if(!"APPROVED".equals(x.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(x.get("enteredBy")))throw new Violation("approver_must_be_independent");
   notSubject(x);
   if(!db.rows("SELECT 1 FROM medicuria_hr.final_settlement_payments WHERE settlement_id=?",id).isEmpty())throw new Violation("duplicate_record");
   TypedPay.check(TypedPay.ofStaff(db,(UUID)x.get("staffId")),r.amount());
   if(new BigDecimal(r.amount()).compareTo(new BigDecimal(String.valueOf(x.get("totalBeforeTax"))))>0)throw new Violation("invalid_field",List.of("amount"));
   db.jdbc.update("INSERT INTO medicuria_hr.final_settlement_payments(id,cell_id,facility_id,settlement_id,staff_id,amount,paid_on,reference,paid_by) VALUES (?,?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),id,x.get("staffId"),new BigDecimal(r.amount()),Date.valueOf(r.paidOn()),r.reference().strip(),a.id());
   db.audit(a,cmd,"SETTLEMENT",id,"PAY","APPROVED","APPROVED",r.expectedVersion(),m("paidOn",r.paidOn().toString()));
   return new Reply(201,settlement(id));
  });
 }
 public Map<String,Object> getSettlement(Actor a,UUID id){
  a.require(Perm.PAYROLL_READ);
  return db.scoped(a,()->mineOrDesk(a,settlement(id)));
 }
 /** The final settlements. A person without the right to read pay sees only their own. */
 public Map<String,Object> listSettlements(Actor a,UUID staffId,String status,int page,int size){
  a.require(Perm.PAYROLL_READ);
  page(page,size);
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();StringBuilder w=new StringBuilder(" WHERE true");
   if(staffId!=null){w.append(" AND f.staff_id=?");args.add(staffId);}
   onlyMine(a,w,args,"f.staff_id");
   if(status!=null){w.append(" AND f.status=?");args.add(status);}
   long total=db.jdbc.queryForObject("SELECT count(*)"+FS_FROM+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   List<Map<String,Object>> items=db.rows("SELECT "+FS_COLS+FS_FROM+w+" ORDER BY f.created_at DESC,f.id LIMIT ? OFFSET ?",args.toArray());
   items.forEach(x->money(x,FS_MONEY));
   return db.pageOf(items,page,size,total);
  });
 }

 // ---------------------------------------------------------------- pay questions (V529)
 /** The director is told, as for a payroll run: an advance and a checked settlement were only seen by whoever opened the payroll page. */
 private static final DecisionNotices.Matter ADVANCE_WAITS=new DecisionNotices.Matter("Salary advance or deduction","Avance ou retenue sur salaire",true),
  SETTLEMENT_WAITS=new DecisionNotices.Matter("Final settlement","Solde de tout compte",false);
 private static final String Q_COLS="q.id,q.staff_id,q.pay_month,q.question,q.status,q.asked_by,q.answer,q.answered_by,q.answered_at,q.version,q.created_at,s.staff_number,s.given_name,s.family_name";
 private static final String Q_FROM=" FROM medicuria_hr.pay_questions q JOIN medicuria_hr.staff s ON s.id=q.staff_id";
 /** Nobody checks, approves or stops a pay record about themselves (drawing 11: "Nobody approves their own request."), even when
  *  somebody else entered it. Never a setting; V1536 refuses the same write in the database. */
 private void notSubject(Map<String,Object> x){
  self().ifPresent(own->{if(own.equals(x.get("staffId")))throw new Violation("decider_is_subject");});
 }
 /** One person's pay record: for payroll, HR and the director, or the person; to anybody else it does not exist. */
 private Map<String,Object> mineOrDesk(Actor a,Map<String,Object> x){
  if(!a.readsPay()&&!self().map(o->o.toString().equals(String.valueOf(x.get("staffId")))).orElse(false))throw new Violation("not_found");
  return x;
 }
 /** Keeps a list to the caller's own records when payroll_read is all they hold; without a linked staff record nothing matches. */
 private void onlyMine(Actor a,StringBuilder w,List<Object> args,String column){
  if(a.readsPay())return;
  w.append(" AND ").append(column).append("=?");args.add(self().orElse(new UUID(0,0)));
 }
 /** The caller's own staff record, when exactly one is linked. */
 private Optional<UUID> self(){
  List<Map<String,Object>> own=db.rows("SELECT id FROM medicuria_hr.self_staff()");
  return own.size()==1?Optional.of((UUID)own.getFirst().get("id")):Optional.empty();
 }
 /** A staff member asks about their own pay (staffId omitted or their own), or payroll records a question for someone. */
 public Reply askQuestion(Actor a,UUID cmd,QuestionRequest r){
  a.require(Perm.SELF_PROFILE);
  return db.command(a,cmd,"PAY_QUESTION",r,()->{
   if(r==null)throw new Violation("malformed_request");
   LocalDate month=monthOf(r.month(),"invalid_question");
   String q=text(r.question(),3,1000,"invalid_question");
   UUID staffId=r.staffId();
   if(!a.has(Perm.PAYROLL_PREPARE)){
    UUID own=self().orElseThrow(()->new Violation("staff_record_not_linked"));
    if(staffId!=null&&!staffId.equals(own))throw new Violation("permission_denied");
    staffId=own;
   }else if(staffId==null){
    staffId=self().orElseThrow(()->new Violation("invalid_question"));
   }
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.pay_questions(id,cell_id,facility_id,staff_id,pay_month,question,status,asked_by,version) VALUES (?,?,?,?,?,?,'OPEN',?,1)",
    id,a.cell(),a.facility(),staffId,Date.valueOf(month),q,a.id());
   db.audit(a,cmd,"PAYQUESTION",id,"ASK",null,"OPEN",1,m("staffId",staffId.toString(),"month",month.toString()));
   return new Reply(201,db.one("SELECT "+Q_COLS+Q_FROM+" WHERE q.id=?",id));
  });
 }
 /** Payroll answers a pay question once. Nobody answers their own question or one about their own pay. */
 public Reply answerQuestion(Actor a,UUID cmd,UUID id,AnswerRequest r){
  a.require(Perm.PAYROLL_PREPARE);
  return db.command(a,cmd,"PAY_QUESTION_ANSWER|"+id,r,()->{
   Map<String,Object> x=locked("pay_questions",id);
   if(version(x)!=r.expectedVersion())throw new Violation("stale_version");
   if(!"OPEN".equals(x.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(x.get("askedBy")))throw new Violation("decider_must_be_independent");
   self().ifPresent(own->{if(own.equals(x.get("staffId")))throw new Violation("decider_must_be_independent");});
   String ans=text(r.answer(),2,2000,"invalid_answer");
   db.jdbc.update("UPDATE medicuria_hr.pay_questions SET status='ANSWERED',answer=?,answered_by=?,answered_at=clock_timestamp(),version=version+1 WHERE id=?",ans,a.id(),id);
   db.audit(a,cmd,"PAYQUESTION",id,"ANSWER","OPEN","ANSWERED",r.expectedVersion()+1,m());
   return new Reply(200,db.one("SELECT "+Q_COLS+Q_FROM+" WHERE q.id=?",id));
  });
 }
 /** Payroll sees every question; anyone else only the questions about their own linked staff record. */
 public Map<String,Object> listQuestions(Actor a,UUID staff,String status,int page,int size){
  a.require(Perm.SELF_PROFILE);
  page(page,size);
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();StringBuilder w=new StringBuilder(" WHERE true");
   if(!a.has(Perm.PAYROLL_READ)||!a.readsPay()){
    UUID own=self().orElseThrow(()->new Violation("staff_record_not_linked"));
    w.append(" AND q.staff_id=?");args.add(own);
   }
   if(staff!=null){w.append(" AND q.staff_id=?");args.add(staff);}   // narrows only: the own-file condition above stays
   if(status!=null){w.append(" AND q.status=?");args.add(status);}
   long total=db.jdbc.queryForObject("SELECT count(*)"+Q_FROM+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   return db.pageOf(db.rows("SELECT "+Q_COLS+Q_FROM+w+" ORDER BY q.created_at DESC,q.id LIMIT ? OFFSET ?",args.toArray()),page,size,total);
  });
 }
 /** Readable by payroll and by the person it is about. Anybody else gets not_found, so the answer does not show that it exists. */
 public Map<String,Object> getQuestion(Actor a,UUID id){
  a.require(Perm.SELF_PROFILE);
  return db.scoped(a,()->{
   Map<String,Object> q=db.one("SELECT "+Q_COLS+Q_FROM+" WHERE q.id=?",id);
   if(!(a.has(Perm.PAYROLL_READ)&&a.readsPay())&&!self().map(o->o.toString().equals(String.valueOf(q.get("staffId")))).orElse(false))throw new Violation("not_found");
   return q;
  });
 }

 // ---------------------------------------------------------------- V801 advance paid out (9-hr.html: APPROVED -> RECOVERING)
 public record PayOutRequest(long expectedVersion,String reference){}
 /** The approved advance is handed over to the person; recovery then runs from first_month. Never by the person who asked for it. */
 public Reply payOutAdvance(Actor a,UUID cmd,UUID id,PayOutRequest r){
  a.require(Perm.PAYMENT_INSTRUCT);
  if(r==null||r.reference()==null||r.reference().isBlank()||r.reference().strip().length()>120)throw new Violation("invalid_field",List.of("reference"));
  return db.command(a,cmd,"ADVANCE_PAY_OUT|"+id,r,()->{
   List<Map<String,Object>> rows=db.rows("SELECT v.status,v.version,v.requested_by,v.paid_out_at,v.staff_id,s.user_ref FROM medicuria_hr.pay_advances v JOIN medicuria_hr.staff s ON s.id=v.staff_id WHERE v.id=? FOR UPDATE OF v",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   if(((Number)x.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   if(!"APPROVED".equals(x.get("status"))||x.get("paidOutAt")!=null)throw new Violation("invalid_transition");
   if(a.id().equals(x.get("requestedBy"))||a.id().equals(x.get("userRef")))throw new Violation("approver_must_be_independent");
   // Nothing would take this money back any more. Read after the lock above, so a settlement entered at the same moment is seen. An approved settlement
   // of an earlier employment does not count once the person was taken on again.
   if(!db.rows("SELECT 1 FROM medicuria_hr.staff s WHERE s.id=? AND s.status='TERMINATED' UNION ALL SELECT 1 FROM medicuria_hr.final_settlements f WHERE f.staff_id=? AND (f.status IN ('ENTERED','CHECKED') OR f.status='APPROVED' "+
     "AND NOT EXISTS(SELECT 1 FROM medicuria_hr.staff_changes h WHERE h.staff_id=f.staff_id AND h.kind='REHIRE' AND h.status='APPLIED' AND h.effective_date>f.last_day))",x.get("staffId"),x.get("staffId")).isEmpty())
    throw new Violation("advance_person_left");
   db.jdbc.update("UPDATE medicuria_hr.pay_advances SET paid_out_at=clock_timestamp(),paid_out_by=?,paid_out_ref=?,version=version+1 WHERE id=?",a.id(),r.reference().strip(),id);
   db.audit(a,cmd,"ADVANCE",id,"PAY_OUT","APPROVED","APPROVED",r.expectedVersion()+1,m());
   return new Reply(200,m("id",id,"status","RECOVERING","version",r.expectedVersion()+1));
  });
 }
}
