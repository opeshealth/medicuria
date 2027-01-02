package org.medicuria.hr;

import static org.medicuria.hr.Db.m;

import java.math.BigDecimal;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain;
import org.medicuria.hr.domain.Domain.*;
import org.medicuria.hr.domain.PayRecovery;

/**
 * M24-S05/S06: versioned country/employer rule sets, period control, exact-decimal calculation, maker-checker approval,
 * locked periods, reversals, payment instructions, independently evidenced confirmation and employee-level reconciliation.
 * Payment status is NEVER set to CONFIRMED without external evidence recorded by a different person.
 */
@Service
public class PayrollService {
 private final Db db;
 private final TimeService time;
 public PayrollService(Db db,TimeService time){this.db=db;this.time=time;}

 public record RuleSetRequest(String countryCode,String employerCode,String currency,LocalDate effectiveFrom,Map<String,Object> rules,String sourceReference){}
 /** notPaidHere: read only at the approval of a run, by an approver whose sign-in has no staff file (ownPayUnknown); see decide. */
 public record Decision(long expectedVersion,boolean approve,String note,Boolean notPaidHere){
  public Decision(long expectedVersion,boolean approve,String note){this(expectedVersion,approve,note,null);}
 }
 public record PeriodRequest(String employerCode,String countryCode,String currency,LocalDate periodStart,LocalDate periodEnd){}
 public record AdjustmentRequest(UUID periodId,UUID staffId,String kind,String amount,String reason,UUID correctsRunId,UUID allowanceTypeId,LocalDate repeatUntil){
  public AdjustmentRequest(UUID periodId,UUID staffId,String kind,String amount,String reason,UUID correctsRunId){this(periodId,staffId,kind,amount,reason,correctsRunId,null,null);}
 }
 /** from: the first day of the first month in which a repeating allowance is no longer paid. */
 public record StopRequest(long expectedVersion,LocalDate from,String reason){}
 public record Transition(long expectedVersion){}
 public record ReverseRequest(long expectedVersion,String reason){}
 public record Confirmation(boolean success,String providerRef,String amount,String currency,Instant confirmedAt,String failureReason){}

 /** Canonical JSON (sorted keys) so equal rule sets always hash equally. */
 String canon(Object o){
  if(o instanceof Map<?,?> mp){
   StringBuilder b=new StringBuilder("{");boolean first=true;
   for(Object k:new TreeSet<>(mp.keySet().stream().map(String::valueOf).toList())){if(!first)b.append(',');first=false;b.append(db.encode(k)).append(':').append(canon(mp.get(k)));}
   return b.append('}').toString();
  }
  if(o instanceof List<?> l){StringBuilder b=new StringBuilder("[");for(int i=0;i<l.size();i++){if(i>0)b.append(',');b.append(canon(l.get(i)));}return b.append(']').toString();}
  return db.encode(o);
 }

 /** Fixed scale so the hash is identical whether the amount comes from the engine (scale 0..4) or from numeric(20,4). */
 static String canonical(BigDecimal v){return v.setScale(4,java.math.RoundingMode.UNNECESSARY).toPlainString();}

 // ---------------------------------------------------------------- rule sets
 /** Rules that do not say how many hours a working month has take the number of the hospital (setting pay_hours_per_month); it is then part of the rules another person approves. */
 public Reply createRuleSet(Actor a,UUID cmd,RuleSetRequest asked){
  a.require(Perm.RULES_MANAGE);
  return db.command(a,cmd,"RULES_CREATE",asked,()->{
   RuleSetRequest r=asked;
   if(r!=null&&r.rules()!=null&&r.rules().get("monthlyHours")==null){
    Map<String,Object> rules=new LinkedHashMap<>(r.rules());
    // Nothing saved: 40 hours a week over twelve months, the number the page wrote into new rules before.
    rules.put("monthlyHours",db.rows("SELECT 1 FROM medicuria_hr.facility_settings WHERE setting_key='pay_hours_per_month'").isEmpty()?"173.33":String.valueOf(FacilitySettings.number(FacilitySettings.current(db),"pay_hours_per_month")));
    r=new RuleSetRequest(r.countryCode(),r.employerCode(),r.currency(),r.effectiveFrom(),rules,r.sourceReference());
   }
   if(r==null||r.countryCode()==null||!r.countryCode().matches("[A-Z]{2}")||!Domain.validCode(r.employerCode())||r.currency()==null||!r.currency().matches("[A-Z]{3}")||
      r.effectiveFrom()==null||r.sourceReference()==null||r.sourceReference().isBlank()||r.sourceReference().length()>300)throw new Violation("invalid_rule_set");
   List<String> problems=Domain.validateRules(r.rules(),r.currency());
   if(!problems.isEmpty())throw new Violation("invalid_rule_set",problems);
   refuseOldMeaning(r.countryCode(),r.rules());
   int next=db.jdbc.queryForObject("SELECT coalesce(max(rule_version),0)+1 FROM medicuria_hr.rule_sets WHERE country_code=? AND employer_code=?",Integer.class,r.countryCode(),r.employerCode());
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.rule_sets(id,cell_id,facility_id,country_code,employer_code,rule_version,currency,effective_from,rules,rules_hash,source_reference,status,created_by,version) VALUES (?,?,?,?,?,?,?,?,?::jsonb,?,?,'DRAFT',?,1)",
    id,a.cell(),a.facility(),r.countryCode(),r.employerCode(),next,r.currency(),Date.valueOf(r.effectiveFrom()),db.encode(r.rules()),Domain.sha256(canon(r.rules())),r.sourceReference().strip(),a.id());
   db.audit(a,cmd,"RULESET",id,"CREATE",null,"DRAFT",1,m("country",r.countryCode(),"employer",r.employerCode(),"ruleVersion",next));
   return new Reply(201,db.one("SELECT * FROM medicuria_hr.rule_sets WHERE id=?",id));
  });
 }
 /** Rates whose figures mean something else than the form says today are never approved or used for a real run: new ones are proposed and approved. Sets approved before stay as they are. */
 private static void refuseOldMeaning(Object country,Object rules){
  @SuppressWarnings("unchecked") List<String> old=Domain.oldMeaning((String)country,(Map<String,Object>)rules);
  if(!old.isEmpty())throw new Violation("pay_rates_old_meaning",old);
 }
 /** Another person approves or refuses a set of payroll rules. Refused when rules that start on the same day or later are already approved. */
 public Reply decideRuleSet(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.RULES_APPROVE);
  return db.command(a,cmd,"RULES_DECIDE|"+id,d,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.rule_sets WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   if(((Number)x.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"DRAFT".equals(x.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(x.get("createdBy")))throw new Violation("approver_must_be_independent");
   if(!d.approve()&&(d.note()==null||d.note().isBlank()))throw new Violation("reason_required");
   if(d.approve())refuseOldMeaning(x.get("countryCode"),x.get("rules"));
   // Approved rates of the old meaning pay nobody any more, so they do not stand in the way of the ones that replace them.
   if(d.approve())
    for(Map<String,Object> old:db.rows("SELECT id,version FROM medicuria_hr.rule_sets WHERE country_code=? AND employer_code=? AND status='APPROVED' AND effective_from>=? AND NOT medicuria_hr.rule_set_old_meaning(country_code,rules) FOR UPDATE",x.get("countryCode"),x.get("employerCode"),Date.valueOf((String)x.get("effectiveFrom"))))
     throw new Violation("effective_date_conflict",List.of("NEWER_RULES_ALREADY_APPROVED"));
   String to=d.approve()?"APPROVED":"REJECTED";
   db.jdbc.update("UPDATE medicuria_hr.rule_sets SET status=?,approved_by=?,approved_at=clock_timestamp(),version=version+1 WHERE id=?",to,a.id(),id);
   db.audit(a,cmd,"RULESET",id,d.approve()?"APPROVE":"REJECT","DRAFT",to,d.expectedVersion()+1,m());
   return new Reply(200,db.one("SELECT * FROM medicuria_hr.rule_sets WHERE id=?",id));
  });
 }
 public List<Map<String,Object>> listRuleSets(Actor a){
  // The pay rules name no person: whoever changes the hospital's settings, proposes or approves these rules reads them without the payroll right, which opens the salaries.
  if(!a.has(Perm.SETTINGS_MANAGE)&&!a.has(Perm.RULES_MANAGE)&&!a.has(Perm.RULES_APPROVE))a.require(Perm.PAYROLL_READ);
  return db.scoped(a,()->db.rows("SELECT id,country_code,employer_code,rule_version,currency,effective_from,rules,rules_hash,source_reference,status,created_by,approved_by,version,medicuria_hr.rule_set_old_meaning(country_code,rules) AS old_meaning FROM medicuria_hr.rule_sets ORDER BY country_code,employer_code,rule_version DESC"));
 }

 // ---------------------------------------------------------------- periods and adjustments
 public Reply createPeriod(Actor a,UUID cmd,PeriodRequest r){
  a.require(Perm.PAYROLL_PREPARE);
  return db.command(a,cmd,"PERIOD",r,()->{
   if(r==null||!Domain.validCode(r.employerCode())||r.countryCode()==null||!r.countryCode().matches("[A-Z]{2}")||r.currency()==null||!r.currency().matches("[A-Z]{3}")||
      r.periodStart()==null||r.periodEnd()==null||r.periodEnd().isBefore(r.periodStart())||r.periodEnd().toEpochDay()-r.periodStart().toEpochDay()>31)throw new Violation("invalid_period");
   if(!db.rows("SELECT 1 FROM medicuria_hr.pay_periods WHERE employer_code=? AND country_code=? AND period_start<=? AND period_end>=?",r.employerCode(),r.countryCode(),Date.valueOf(r.periodEnd()),Date.valueOf(r.periodStart())).isEmpty())throw new Violation("duplicate_record");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.pay_periods(id,cell_id,facility_id,employer_code,country_code,currency,period_start,period_end,status,version,created_by) VALUES (?,?,?,?,?,?,?,?,'OPEN',1,?)",
    id,a.cell(),a.facility(),r.employerCode(),r.countryCode(),r.currency(),Date.valueOf(r.periodStart()),Date.valueOf(r.periodEnd()),a.id());
   db.audit(a,cmd,"PERIOD",id,"OPEN",null,"OPEN",1,m());
   return new Reply(201,db.one("SELECT * FROM medicuria_hr.pay_periods WHERE id=?",id));
  });
 }
 /** Asks for a bonus, allowance, deduction or correction in an open pay period. It counts only after approval. */
 public Reply requestAdjustment(Actor a,UUID cmd,AdjustmentRequest r){
  a.require(Perm.PAYROLL_PREPARE);
  return db.command(a,cmd,"ADJ",r,()->{
   if(r==null||r.periodId()==null||r.staffId()==null||!List.of("ARREARS","BONUS","CORRECTION","ALLOWANCE","BENEFIT","DEDUCTION").contains(r.kind())||
      r.amount()==null||!r.amount().matches("\\d{1,14}(\\.\\d{1,4})?")||new BigDecimal(r.amount()).signum()<=0||r.reason()==null||r.reason().isBlank()||r.reason().length()>300)throw new Violation("invalid_adjustment");
   List<Map<String,Object>> p=db.rows("SELECT status,currency FROM medicuria_hr.pay_periods WHERE id=? FOR SHARE",r.periodId());
   if(p.isEmpty()||db.rows("SELECT 1 FROM medicuria_hr.staff WHERE id=?",r.staffId()).isEmpty())throw new Violation("not_found");
   TypedPay.check((String)p.getFirst().get("currency"),r.amount());
   if(!"OPEN".equals(p.getFirst().get("status")))throw new Violation("period_locked");
   if(r.correctsRunId()!=null)requireCorrectable(r.correctsRunId(),r.periodId(),r.staffId());
   // The tax and CNPS marks are written by the database from the type (V1592); without a type everything counts.
   if(r.allowanceTypeId()!=null&&(!"ALLOWANCE".equals(r.kind())||db.rows("SELECT 1 FROM medicuria_hr.allowance_types WHERE id=? AND status='APPROVED'",r.allowanceTypeId()).isEmpty()))throw new Violation("invalid_field",List.of("allowanceTypeId"));
   if(r.repeatUntil()!=null&&(!"ALLOWANCE".equals(r.kind())||db.rows("SELECT 1 FROM medicuria_hr.pay_periods WHERE id=? AND period_end<?",r.periodId(),Date.valueOf(r.repeatUntil())).isEmpty()))throw new Violation("invalid_field",List.of("repeatUntil"));
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.pay_adjustments(id,cell_id,facility_id,period_id,staff_id,kind,amount,reason,requested_by,status,version,corrects_run_id,allowance_type_id,repeat_until) VALUES (?,?,?,?,?,?,?,?,?,'REQUESTED',1,?,?,?)",
    id,a.cell(),a.facility(),r.periodId(),r.staffId(),r.kind(),new BigDecimal(r.amount()),r.reason().strip(),a.id(),r.correctsRunId(),r.allowanceTypeId(),r.repeatUntil()==null?null:Date.valueOf(r.repeatUntil()));
   db.audit(a,cmd,"ADJUSTMENT",id,"REQUEST",null,"REQUESTED",1,r.correctsRunId()==null?m("kind",r.kind()):m("kind",r.kind(),"correctsRunId",r.correctsRunId().toString()));
   DecisionNotices.askOnceADay(db,a,DecisionNotices.PAY_CHANGES,DecisionNotices.PAYROLL);
   return new Reply(201,db.one("SELECT * FROM medicuria_hr.pay_adjustments WHERE id=?",id));
  });
 }
 /** A finalised run is never edited. The correction names it and is paid in a later open period of the same employer, to an employee that run paid. */
 private void requireCorrectable(UUID run,UUID period,UUID staff){
  if(db.rows("SELECT 1 FROM medicuria_hr.payroll_runs r JOIN medicuria_hr.pay_periods o ON o.id=r.period_id JOIN medicuria_hr.payroll_lines l ON l.run_id=r.id AND l.staff_id=? JOIN medicuria_hr.pay_periods n ON n.id=? "+
   "WHERE r.id=? AND r.status IN ('APPROVED','RECONCILED') AND n.period_start>o.period_end AND (n.employer_code,n.country_code,n.currency)=(o.employer_code,o.country_code,o.currency) FOR SHARE OF r",staff,period,run).isEmpty())
   throw new Violation("invalid_correction");
 }
 /** Every adjustment posted in a period, so it can be decided before the run is calculated. */
 public Map<String,Object> listAdjustments(Actor a,UUID periodId){
  a.require(Perm.PAYROLL_READ);a.requireOthersPay();
  return db.scoped(a,()->{
   if(db.rows("SELECT 1 FROM medicuria_hr.pay_periods WHERE id=?",periodId).isEmpty())throw new Violation("not_found");
   return m("items",db.rows("SELECT x.id,x.staff_id,s.staff_number,s.staff_id AS sign_in_id,s.family_name,x.kind,x.amount,x.reason,x.status,x.requested_by,x.approved_by,x.version,x.corrects_run_id,x.allowance_type_id,x.taxable,x.cnps_counted,x.repeat_until,x.repeat_stopped_from FROM medicuria_hr.pay_adjustments x JOIN medicuria_hr.staff s ON s.id=x.staff_id WHERE x.period_id=? ORDER BY x.created_at,x.id",periodId));
  });
 }
 /** Decided by another person, never by the one it pays. Approval is refused while the period has a live run, which would not contain it. */
 public Reply decideAdjustment(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.PAYROLL_APPROVE);
  return db.command(a,cmd,"ADJ_DECIDE|"+id,d,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.pay_adjustments WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   if(((Number)x.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"REQUESTED".equals(x.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(x.get("requestedBy")))throw new Violation("approver_must_be_independent");
   // Nobody approves an allowance, overtime or change about themselves, even when somebody else raised it (V1536 enforces it in the database too)
   if(!db.rows("SELECT 1 FROM medicuria_hr.staff WHERE id=? AND user_ref=?",x.get("staffId"),a.id()).isEmpty())throw new Violation("decider_is_subject");
   // FOR SHARE serialises with calculate(), which holds the period FOR UPDATE: a run cannot appear between this check and the approval
   if(!"OPEN".equals(db.one("SELECT status FROM medicuria_hr.pay_periods WHERE id=? FOR SHARE",x.get("periodId")).get("status")))throw new Violation("period_locked");
   if(d.approve()&&!db.rows("SELECT 1 FROM medicuria_hr.payroll_runs WHERE period_id=? AND status IN ('CALCULATED','SUBMITTED','APPROVED','RECONCILED')",x.get("periodId")).isEmpty())throw new Violation("run_already_live");
   if(d.approve()&&x.get("repeatUntil")!=null)requireNoLaterRun(x,null);
   if(!d.approve()&&(d.note()==null||d.note().isBlank()))throw new Violation("reason_required");
   if(d.approve()&&x.get("correctsRunId")!=null)requireCorrectable((UUID)x.get("correctsRunId"),(UUID)x.get("periodId"),(UUID)x.get("staffId"));
   String to=d.approve()?"APPROVED":"REJECTED";
   db.jdbc.update("UPDATE medicuria_hr.pay_adjustments SET status=?,approved_by=?,approved_at=clock_timestamp(),version=version+1 WHERE id=?",to,a.id(),id);
   db.audit(a,cmd,"ADJUSTMENT",id,d.approve()?"APPROVE":"REJECT","REQUESTED",to,d.expectedVersion()+1,m());
   return new Reply(200,db.one("SELECT * FROM medicuria_hr.pay_adjustments WHERE id=?",id));
  });
 }

 /** A run of a later month that already counts would not follow the change. from: only months that start then or later; null: every month after the first. */
 private void requireNoLaterRun(Map<String,Object> x,LocalDate from){
  if(!db.rows("SELECT 1 FROM medicuria_hr.pay_periods o JOIN medicuria_hr.pay_periods n ON (n.employer_code,n.country_code,n.currency)=(o.employer_code,o.country_code,o.currency) AND n.period_start>o.period_start "+
    "JOIN medicuria_hr.payroll_runs r ON r.period_id=n.id AND r.status IN ('CALCULATED','SUBMITTED','APPROVED','RECONCILED') WHERE o.id=? AND n.period_start<=? AND n.period_end>=?",
    x.get("periodId"),Date.valueOf((String)x.get("repeatUntil")),Date.valueOf(from==null?LocalDate.of(1900,1,1):from)).isEmpty())throw new Violation("run_already_live");
 }
 /** Ends an approved repeating allowance before its last month. Months already paid stay. Never one's own; the row keeps who stopped it. */
 public Reply stopAllowance(Actor a,UUID cmd,UUID id,StopRequest r){
  a.require(Perm.PAYROLL_APPROVE);
  return db.command(a,cmd,"ADJ_STOP|"+id,r,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.pay_adjustments WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   if(((Number)x.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   if(!"APPROVED".equals(x.get("status"))||x.get("repeatUntil")==null||x.get("repeatStoppedFrom")!=null)throw new Violation("invalid_transition");
   if(!db.rows("SELECT 1 FROM medicuria_hr.staff WHERE id=? AND user_ref=?",x.get("staffId"),a.id()).isEmpty())throw new Violation("decider_is_subject");
   if(r.reason()==null||r.reason().isBlank()||r.reason().length()>300)throw new Violation("reason_required");
   if(r.from()==null||db.rows("SELECT 1 FROM medicuria_hr.pay_periods WHERE id=? AND period_end<?",x.get("periodId"),Date.valueOf(r.from())).isEmpty()||r.from().isAfter(LocalDate.parse((String)x.get("repeatUntil"))))throw new Violation("invalid_field",List.of("from"));
   requireNoLaterRun(x,r.from());
   db.jdbc.update("UPDATE medicuria_hr.pay_adjustments SET repeat_stopped_from=?,stopped_by=?,stopped_at=clock_timestamp(),version=version+1 WHERE id=?",Date.valueOf(r.from()),a.id(),id);
   db.audit(a,cmd,"ADJUSTMENT",id,"STOP","APPROVED","APPROVED",r.expectedVersion()+1,m("from",r.from().toString(),"reason",r.reason().strip()));
   return new Reply(200,db.one("SELECT * FROM medicuria_hr.pay_adjustments WHERE id=?",id));
  });
 }

 // ---------------------------------------------------------------- calculation
 /** Somebody a run pays: the days of each contract, oldest first, and the contracts by id. */
 private record PaidPerson(UUID id,String number,List<PaidDays> days,Map<UUID,Map<String,Object>> contracts){}
 /**
  * Calculates the run of an open period from approved rules, contracts, attendance, leave and adjustments, and writes one line per person. One live
  * run per period; any person whose pay cannot be worked out stops the whole run.
  */
 public Reply calculate(Actor a,UUID cmd,UUID periodId){
  a.require(Perm.PAYROLL_PREPARE);
  return db.command(a,cmd,"CALC|"+periodId,m("periodId",periodId.toString()),()->{
   Figures f=figures(a,periodId,false);
   String hash=Domain.batchHash(periodId,(String)f.rule().get("rulesHash"),f.hashRows());
   db.jdbc.update("INSERT INTO medicuria_hr.payroll_runs(id,cell_id,facility_id,period_id,rule_set_id,run_no,status,currency,staff_count,total_gross,total_net,total_employer_charges,batch_hash,prepared_by,version,attendance_counted_once,planned_pay_date,thirteenth_month_base) VALUES (?,?,?,?,?,?,'CALCULATED',?,?,?,?,?,?,?,1,true,?,?)",
    f.run(),a.cell(),a.facility(),periodId,f.rule().get("id"),f.runNo(),f.period().get("currency"),f.lines().size(),f.gross(),f.net(),f.employer(),hash,a.id(),Date.valueOf(f.payDay()),f.thirteenth());
   db.jdbc.batchUpdate("INSERT INTO medicuria_hr.payroll_lines(id,cell_id,facility_id,run_id,staff_id,contract_id,currency,gross,total_deductions,net,employer_charges,breakdown) VALUES (?,?,?,?,?,?,?,?,?,?,?,?::jsonb)",f.lines());
   db.jdbc.batchUpdate("INSERT INTO medicuria_hr.pay_advance_deductions(id,cell_id,facility_id,run_id,advance_id,repay_month,amount) VALUES (?,?,?,?,?,?,?)",f.taken());
   db.audit(a,cmd,"PAYROLLRUN",f.run(),"CALCULATE",null,"CALCULATED",1,m("periodId",periodId.toString(),"staffCount",f.lines().size(),"batchHash",hash,"ruleSetId",f.rule().get("id").toString(),"paidFromSeveralContracts",f.severalContracts(),"debtsTaken",f.taken().size()));
   return new Reply(201,runView(f.run(),false));
  });
 }
 /**
  * The same figures as a run, without keeping any: nothing is written, sent or paid. It also works with rates of the old meaning, and says so, because
  * a real run with them is refused.
  */
 public Map<String,Object> preview(Actor a,UUID periodId){
  a.require(Perm.PAYROLL_PREPARE);a.require(Perm.PAYROLL_READ);a.requireOthersPay();
  return db.scoped(a,()->{
   Figures f=figures(a,periodId,true);
   Map<Object,Map<String,Object>> people=new HashMap<>();
   String[] ids=f.lines().stream().map(l->l[4].toString()).toArray(String[]::new);
   for(Map<String,Object> s:db.rows("SELECT id,staff_number,family_name,given_name FROM medicuria_hr.staff WHERE id::text=ANY(?)",(Object)ids))people.put(s.get("id"),s);
   List<Map<String,Object>> lines=new ArrayList<>();
   for(Object[] l:f.lines()){
    Map<String,Object> s=people.getOrDefault(l[4],Map.of());
    lines.add(m("staffId",l[4],"staffNumber",s.get("staffNumber"),"familyName",s.get("familyName"),"givenName",s.get("givenName"),"currency",l[6],"gross",((BigDecimal)l[7]).toPlainString(),
     "totalDeductions",((BigDecimal)l[8]).toPlainString(),"net",((BigDecimal)l[9]).toPlainString(),"employerCharges",((BigDecimal)l[10]).toPlainString()));
   }
   Map<String,Object> p=f.period();
   return m("periodId",periodId,"periodStart",p.get("periodStart"),"periodEnd",p.get("periodEnd"),"currency",p.get("currency"),"staffCount",lines.size(),"totalGross",f.gross().toPlainString(),
    "totalNet",f.net().toPlainString(),"totalEmployerCharges",f.employer().toPlainString(),"ruleVersion",f.rule().get("ruleVersion"),"oldMeaning",oldMeaning(f.rule()),"plannedPayDate",f.payDay().toString(),"thirteenthMonthBase",f.thirteenth(),"lines",lines,"leftOut",leftOut(periodId,null,ids));
  });
 }
 @SuppressWarnings("unchecked") private static List<String> oldMeaning(Map<String,Object> rule){return Domain.oldMeaning((String)rule.get("countryCode"),(Map<String,Object>)rule.get("rules"));}
 private record Figures(Map<String,Object> period,Map<String,Object> rule,UUID run,int runNo,List<Object[]> lines,List<Object[]> taken,List<String[]> hashRows,
  BigDecimal gross,BigDecimal net,BigDecimal employer,int severalContracts,LocalDate payDay,String thirteenth){}
 /** Works out the pay of an open period and writes nothing. preview: also beside a live run, and with rates of the old meaning. */
 private Figures figures(Actor a,UUID periodId,boolean preview){
   List<Map<String,Object>> pr=db.rows("SELECT * FROM medicuria_hr.pay_periods WHERE id=? FOR UPDATE",periodId);
   if(pr.isEmpty())throw new Violation("not_found");
   Map<String,Object> p=pr.getFirst();
   if(!"OPEN".equals(p.get("status")))throw new Violation("period_locked");
   if(!preview&&!db.rows("SELECT 1 FROM medicuria_hr.payroll_runs WHERE period_id=? AND status IN ('CALCULATED','SUBMITTED','APPROVED','RECONCILED')",periodId).isEmpty())throw new Violation("run_already_live");
   LocalDate from=LocalDate.parse((String)p.get("periodStart")),to=LocalDate.parse((String)p.get("periodEnd"));
   List<Map<String,Object>> rs=db.rows("SELECT * FROM medicuria_hr.rule_sets WHERE country_code=? AND employer_code=? AND status='APPROVED' AND effective_from<=? ORDER BY effective_from DESC,rule_version DESC",
    p.get("countryCode"),p.get("employerCode"),Date.valueOf(to));
   if(rs.isEmpty())throw new Violation("rules_not_approved");
   // The newest rates that mean what the form says today; where all are of the old meaning a real run stops here.
   Map<String,Object> sound=rs.stream().filter(x->oldMeaning(x).isEmpty()).findFirst().orElse(rs.getFirst());
   // Rates replace older ones, never newer ones: where rates of the old meaning were approved after these, the month waits for their replacement instead of
   // being paid with rates the hospital has given up.
   Map<String,Object> rule=rs.stream().filter(x->((Number)x.get("ruleVersion")).longValue()>((Number)sound.get("ruleVersion")).longValue()&&!oldMeaning(x).isEmpty()).findFirst().orElse(sound);
   if(!preview)refuseOldMeaning(rule.get("countryCode"),rule.get("rules"));
   // One run uses one approved rule set. Applying the last day's rules to
   // earlier days would calculate payroll under a policy not yet effective.
   if(LocalDate.parse((String)rule.get("effectiveFrom")).isAfter(from))
    throw new Violation("rules_not_approved",List.of("POLICY_DOES_NOT_COVER_FULL_PERIOD"));
   @SuppressWarnings("unchecked") RuleSetSpec spec=Domain.spec((Map<String,Object>)rule.get("rules"));
   if(!spec.currency().equals(p.get("currency")))throw new Violation("currency_mismatch");
   Set<LocalDate> hol=time.holidays(from,to);
   BigDecimal workingDays=BigDecimal.valueOf(Domain.workingDays(from,to,hol));
   Map<String,Object> settings=FacilitySettings.current(db);
   Set<String> cnpsCodes=new HashSet<>(PayCatalogService.codes(settings,"cnps_component_codes"));
   String thirteenth=PayCalendar.thirteenthBase(db,settings,p);
   // V830: when the overtime-rates register holds approved band rates, overtime is paid band by band (rule-set OVERTIME components then pay nothing).
   Map<String,BigDecimal> bandRate=new HashMap<>();
   for(Map<String,Object> x:db.rows("SELECT band,extra_percent FROM medicuria_hr.overtime_rates WHERE status='APPROVED' AND band IS NOT NULL"))
    bandRate.put((String)x.get("band"),BigDecimal.ONE.add(((BigDecimal)x.get("extraPercent")).movePointLeft(2)));
   Map<String,Object> otCur=bandRate.isEmpty()?Map.of():FacilitySettings.current(db);
   java.time.ZoneId otZone=bandRate.isEmpty()?null:db.zone();
   Set<LocalDate> otHol=bandRate.isEmpty()?Set.of():time.holidays(from.minusDays(1),to.plusDays(1));
   // Paid from the contract in force on each day, whatever its status is today: approving an early renewal marks the current contract SUPERSEDED at once
   // although it still runs. Contracts of another employer are read too, so a day paid there is not paid here again.
   Map<UUID,List<Map<String,Object>>> terms=new LinkedHashMap<>();
   for(Map<String,Object> x:db.rows("SELECT s.id,s.staff_number,c.id AS contract_id,c.contract_version,c.status,c.employer_code,c.country_code,c.pay_basis,c.base_amount,c.currency,c.effective_from,c.effective_to,"+
     "(c.status<>'ACTIVE' AND EXISTS(SELECT 1 FROM medicuria_hr.staff_changes t WHERE t.staff_id=s.id AND t.kind='TERMINATE' AND t.status='APPLIED' AND t.effective_date>=c.effective_to)) AS settled "+
     "FROM medicuria_hr.staff s JOIN medicuria_hr.contracts c ON c.staff_id=s.id AND c.status IN ('ACTIVE','SUPERSEDED','ENDED') "+
     "WHERE s.status='ACTIVE' AND c.effective_from<=? AND (c.effective_to IS NULL OR c.effective_to>=?) ORDER BY s.staff_number,s.id,c.contract_version FOR SHARE OF s",Date.valueOf(to),Date.valueOf(from)))
    terms.computeIfAbsent((UUID)x.get("id"),k->new ArrayList<>()).add(x);
   List<PaidPerson> staff=new ArrayList<>();
   for(List<Map<String,Object>> of:terms.values()){
    Map<UUID,Map<String,Object>> byId=new HashMap<>();List<ContractTerm> ct=new ArrayList<>();
    for(Map<String,Object> x:of){
     byId.put((UUID)x.get("contractId"),x);
     ct.add(new ContractTerm((UUID)x.get("contractId"),((Number)x.get("contractVersion")).intValue(),(String)x.get("status"),LocalDate.parse((String)x.get("effectiveFrom")),
      x.get("effectiveTo")==null?null:LocalDate.parse((String)x.get("effectiveTo")),Boolean.TRUE.equals(x.get("settled"))));
    }
    List<PaidDays> days=Domain.daysPaid(from,to,ct).stream().filter(d->p.get("employerCode").equals(byId.get(d.contractId()).get("employerCode"))&&p.get("countryCode").equals(byId.get(d.contractId()).get("countryCode"))).toList();
    if(!days.isEmpty())staff.add(new PaidPerson((UUID)of.getFirst().get("id"),(String)of.getFirst().get("staffNumber"),days,byId));
   }
   if(staff.isEmpty())throw new Violation("contract_missing",List.of("NO_PAYABLE_STAFF"));
   UUID runId=UUID.randomUUID();
   int runNo=db.jdbc.queryForObject("SELECT coalesce(max(run_no),0)+1 FROM medicuria_hr.payroll_runs WHERE period_id=?",Integer.class,periodId);
   List<Object[]> lines=new ArrayList<>(),taken=new ArrayList<>();List<String[]> hashRows=new ArrayList<>();
   BigDecimal totalGross=BigDecimal.ZERO,totalNet=BigDecimal.ZERO,totalEmployer=BigDecimal.ZERO;int severalContracts=0;
   for(PaidPerson s:staff){
    UUID sid=s.id();
    List<PayPart> parts=new ArrayList<>();
    // Overtime bands count the hours of a whole week, also when the contract changes inside it: each contract gets what its days add to the total.
    List<org.medicuria.hr.domain.OvertimeBands.Interval> iv=new ArrayList<>();Map<String,BigDecimal> counted=Map.of();
    for(PaidDays d:s.days()){
    Map<String,Object> c=s.contracts().get(d.contractId());
    if(!p.get("currency").equals(c.get("currency")))throw new Violation("currency_mismatch",List.of("STAFF:"+s.number()));
    // the only contract of the period counts the whole period, as a starter's or leaver's month always did
    LocalDate dFrom=d.whole()?from:d.from(),dTo=d.whole()?to:d.to();
    // Each worked minute once: the union of the period's approved intervals, less any time an earlier work date already covers.
    // Overtime is the part of that time inside an authorised, published overtime shift and outside every ordinary published shift: rostered but not worked pays nothing.
    Map<String,Object> hours=db.one("WITH w AS (SELECT "+
     "(SELECT coalesce(range_agg(tstzrange(clock_in,clock_out)),'{}'::tstzmultirange) FROM medicuria_hr.attendance_records WHERE staff_id=? AND status='APPROVED' AND clock_out IS NOT NULL AND work_date BETWEEN ? AND ?)"+
     "-(SELECT coalesce(range_agg(tstzrange(clock_in,clock_out)),'{}'::tstzmultirange) FROM medicuria_hr.attendance_records WHERE staff_id=? AND status='APPROVED' AND clock_out IS NOT NULL AND work_date<?) AS v),"+
     "s AS (SELECT coalesce(range_agg(tstzrange(s.starts_at,s.ends_at)) FILTER (WHERE s.overtime AND s.overtime_authorized_by IS NOT NULL),'{}'::tstzmultirange)"+
     "-coalesce(range_agg(tstzrange(s.starts_at,s.ends_at)) FILTER (WHERE NOT s.overtime),'{}'::tstzmultirange) AS v "+
     "FROM medicuria_hr.roster_shifts s JOIN medicuria_hr.rosters r ON r.id=s.roster_id WHERE s.staff_id=? AND r.status='PUBLISHED')"+
     "SELECT (SELECT coalesce(sum(extract(epoch from upper(x)-lower(x))),0)/3600.0 FROM w,unnest(w.v) x) AS worked,"+
     "(SELECT coalesce(sum(extract(epoch from upper(x)-lower(x))),0)/3600.0 FROM w,s,unnest(w.v*s.v) x) AS overtime",
     sid,Date.valueOf(dFrom),Date.valueOf(dTo),sid,Date.valueOf(dFrom),sid);
    BigDecimal worked=(BigDecimal)hours.get("worked"),ot=(BigDecimal)hours.get("overtime");
    List<Domain.OvertimeBand> bands=List.of();
    if(!bandRate.isEmpty()&&ot.signum()>0){
     // the same overtime time as above (worked time inside authorised overtime shifts), as intervals, split into bands in the hospital's time zone
     for(Map<String,Object> x:db.rows("WITH w AS (SELECT "+
      "(SELECT coalesce(range_agg(tstzrange(clock_in,clock_out)),'{}'::tstzmultirange) FROM medicuria_hr.attendance_records WHERE staff_id=? AND status='APPROVED' AND clock_out IS NOT NULL AND work_date BETWEEN ? AND ?)"+
      "-(SELECT coalesce(range_agg(tstzrange(clock_in,clock_out)),'{}'::tstzmultirange) FROM medicuria_hr.attendance_records WHERE staff_id=? AND status='APPROVED' AND clock_out IS NOT NULL AND work_date<?) AS v),"+
      "s AS (SELECT coalesce(range_agg(tstzrange(s.starts_at,s.ends_at)) FILTER (WHERE s.overtime AND s.overtime_authorized_by IS NOT NULL),'{}'::tstzmultirange)"+
      "-coalesce(range_agg(tstzrange(s.starts_at,s.ends_at)) FILTER (WHERE NOT s.overtime),'{}'::tstzmultirange) AS v "+
      "FROM medicuria_hr.roster_shifts s JOIN medicuria_hr.rosters r ON r.id=s.roster_id WHERE s.staff_id=? AND r.status='PUBLISHED')"+
      "SELECT extract(epoch from lower(x))::bigint AS f,extract(epoch from upper(x))::bigint AS t FROM w,s,unnest(w.v*s.v) x ORDER BY 1",
      sid,Date.valueOf(dFrom),Date.valueOf(dTo),sid,Date.valueOf(dFrom),sid))
      iv.add(new org.medicuria.hr.domain.OvertimeBands.Interval(java.time.Instant.ofEpochSecond(((Number)x.get("f")).longValue()),java.time.Instant.ofEpochSecond(((Number)x.get("t")).longValue())));
     try{
      Map<String,BigDecimal> total=org.medicuria.hr.domain.OvertimeBands.split(iv,otZone,otHol,
       (int)FacilitySettings.number(otCur,"overtime_night_start_hour"),(int)FacilitySettings.number(otCur,"overtime_night_end_hour"),
       (int)FacilitySettings.number(otCur,"overtime_first_band_hours"),(int)FacilitySettings.number(otCur,"overtime_next_band_hours"));
      Map<String,BigDecimal> added=new LinkedHashMap<>();
      for(var e:total.entrySet()){BigDecimal h=e.getValue().subtract(counted.getOrDefault(e.getKey(),BigDecimal.ZERO));if(h.signum()>0)added.put(e.getKey(),h);}
      counted=total;
      bands=org.medicuria.hr.domain.OvertimeBands.priced(added,bandRate);
     }catch(Violation v){throw new Violation(v.code(),List.of("STAFF:"+s.number()));}
    }
    BigDecimal unpaid=BigDecimal.ZERO;
    for(Map<String,Object> l:db.rows("SELECT l.from_date,l.to_date FROM medicuria_hr.leave_requests l JOIN medicuria_hr.leave_types t ON t.id=l.leave_type_id WHERE l.staff_id=? AND l.status='APPROVED' AND NOT t.paid AND l.from_date<=? AND l.to_date>=?",sid,Date.valueOf(dTo),Date.valueOf(dFrom))){
     LocalDate f=LocalDate.parse((String)l.get("fromDate")),t=LocalDate.parse((String)l.get("toDate"));
     unpaid=unpaid.add(BigDecimal.valueOf(Domain.workingDays(f.isBefore(dFrom)?dFrom:f,t.isAfter(dTo)?dTo:t,hol)));
    }
    parts.add(new PayPart((String)c.get("payBasis"),(BigDecimal)c.get("baseAmount"),d.whole()?null:BigDecimal.valueOf(Domain.workingDays(dFrom,dTo,hol)),worked,ot,unpaid,bands));
    }
    // One line per person and run: it names the latest contract that pays in the period.
    Object contractId=s.days().getLast().contractId();
    if(s.days().size()>1)severalContracts++;
    List<Adjustment> adj=new ArrayList<>();
    // The changes of this month, and the allowances approved in an earlier month that still repeat (V1592).
    for(Map<String,Object> x:db.rows("SELECT x.kind,x.amount,x.taxable,x.cnps_counted FROM medicuria_hr.pay_adjustments x JOIN medicuria_hr.pay_periods o ON o.id=x.period_id WHERE x.staff_id=? AND x.status='APPROVED' "+
      "AND (x.period_id=? OR (x.repeat_until>=? AND o.period_start<? AND (x.repeat_stopped_from IS NULL OR x.repeat_stopped_from>?) AND (o.employer_code,o.country_code,o.currency)=(?,?,?))) ORDER BY x.created_at,x.id",
      sid,periodId,Date.valueOf(from),Date.valueOf(from),Date.valueOf(to),p.get("employerCode"),p.get("countryCode"),p.get("currency")))
     adj.add(new Adjustment((String)x.get("kind"),(BigDecimal)x.get("amount"),Boolean.TRUE.equals(x.get("taxable")),Boolean.TRUE.equals(x.get("cnpsCounted"))));
    if(thirteenth!=null){
     // Taxed and with CNPS like other pay: both marks stay on.
     BigDecimal more=PayCalendar.thirteenth(db,settings,p,sid,thirteenth,spec.monthlyHours());
     if(more.signum()>0)adj.add(new Adjustment("THIRTEENTH_MONTH",more));
    }
    PayLine line;
    try{
     line=Domain.calculate(spec,(String)p.get("currency"),parts,workingDays,adj,cnpsCodes);
     PayRecovery.Result back=PayRecovery.take(line,debts(sid,from),spec.scale(),spec.mode());
     line=back.line();
     for(var d:back.taken().entrySet())taken.add(new Object[]{UUID.randomUUID(),a.cell(),a.facility(),runId,d.getKey(),Date.valueOf(from.withDayOfMonth(1)),d.getValue()});
    }catch(Violation v){throw new Violation(v.code(),List.of("STAFF:"+s.number()));}
    List<Map<String,Object>> items=line.items().stream().map(i->{
     Map<String,Object> o=m("code",i.code(),"kind",i.kind(),"amount",i.amount().toPlainString());
     if(!i.taxable())o.put("taxable",false);
     if(!i.cnps())o.put("cnps",false);
     return o;}).toList();
    lines.add(new Object[]{UUID.randomUUID(),a.cell(),a.facility(),runId,sid,contractId,line.currency(),line.gross(),line.totalDeductions(),line.net(),line.employerCharges(),db.encode(items)});
    hashRows.add(hashRow(sid,contractId,line.gross(),line.net(),line.employerCharges()));
    totalGross=totalGross.add(line.gross());totalNet=totalNet.add(line.net());totalEmployer=totalEmployer.add(line.employerCharges());
   }
   return new Figures(p,rule,runId,runNo,lines,taken,hashRows,totalGross,totalNet,totalEmployer,severalContracts,PayCalendar.payDay(settings,to),thirteenth);
 }

 /**
  * What a person still owes that this month's pay may take: approved debts from their first month, once a month. An advance or a loan counts only
  * after the money was handed over. What a final settlement holds is not free. The rows stay locked, so an amount is never taken twice.
  */
 private List<PayRecovery.Debt> debts(UUID staff,LocalDate periodStart){
  Date month=Date.valueOf(periodStart.withDayOfMonth(1));
  OpenDebts.lock(db,staff);
  return db.rows("SELECT v.id,v.kind,v.monthly_amount,"+OpenDebts.LEFT+" AS left_amount "+
    "FROM medicuria_hr.pay_advances v WHERE v.staff_id=? AND v.status='APPROVED' AND v.first_month<=? AND "+OpenDebts.HANDED_OVER+" "+
    "AND NOT EXISTS(SELECT 1 FROM medicuria_hr.pay_advance_repayments p WHERE p.advance_id=v.id AND p.repay_month=?) "+
    "AND NOT EXISTS(SELECT 1 FROM medicuria_hr.pay_advance_deductions d JOIN medicuria_hr.payroll_runs r ON r.id=d.run_id WHERE d.advance_id=v.id AND d.repay_month=? AND r.status IN ('CALCULATED','SUBMITTED','APPROVED')) "+
    "ORDER BY v.created_at,v.id",staff,month,month,month)
   .stream().map(x->new PayRecovery.Debt((UUID)x.get("id"),(String)x.get("kind"),(BigDecimal)x.get("monthlyAmount"),(BigDecimal)x.get("leftAmount"))).toList();
 }
 /** True when a debt this run takes was stopped after the calculation, or when a final settlement takes the same amount. */
 private boolean takesStoppedDebt(UUID run){
  return !db.rows("SELECT 1 FROM medicuria_hr.pay_advance_deductions d JOIN medicuria_hr.pay_advances v ON v.id=d.advance_id WHERE d.run_id=? AND (v.status<>'APPROVED' OR "+OpenDebts.LEFT+"<0) LIMIT 1",run).isEmpty();
 }
 /** Records what a reconciled run took as repayments, and closes a debt with nothing left. Only now, because a run can no longer be reversed. */
 private void recordRepayments(Actor a,UUID cmd,UUID run){
  for(Map<String,Object> d:db.rows("SELECT d.advance_id,d.repay_month,d.amount,v.status,v.version,v.total_amount-coalesce((SELECT sum(p.amount) FROM medicuria_hr.pay_advance_repayments p WHERE p.advance_id=v.id),0)-d.amount AS left_after "+
    "FROM medicuria_hr.pay_advance_deductions d JOIN medicuria_hr.pay_advances v ON v.id=d.advance_id WHERE d.run_id=? ORDER BY v.id FOR UPDATE OF v",run)){
   UUID id=(UUID)d.get("advanceId");BigDecimal left=(BigDecimal)d.get("leftAfter");
   db.jdbc.update("INSERT INTO medicuria_hr.pay_advance_repayments(id,cell_id,facility_id,advance_id,repay_month,amount,left_after,recorded_by,run_id) VALUES (?,?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),id,Date.valueOf((String)d.get("repayMonth")),d.get("amount"),left,a.id(),run);
   String was=(String)d.get("status");boolean closes=left.signum()==0&&"APPROVED".equals(was);long version=((Number)d.get("version")).longValue();
   if(closes)db.jdbc.update("UPDATE medicuria_hr.pay_advances SET status='REPAID',version=version+1 WHERE id=?",id);
   db.audit(a,cmd,"PAYADVANCE",id,"REPAY",was,closes?"REPAID":was,closes?version+1:version,m("month",d.get("repayMonth"),"runId",run.toString()));
  }
 }

 /** Locks the run and refuses a version that has moved on since the screen was opened. */
 private Map<String,Object> lockRun(UUID id,long expected){
  List<Map<String,Object>> r=db.rows("SELECT * FROM medicuria_hr.payroll_runs WHERE id=? FOR UPDATE",id);
  if(r.isEmpty())throw new Violation("not_found");
  if(((Number)r.getFirst().get("version")).longValue()!=expected)throw new Violation("stale_version");
  return r.getFirst();
 }
 Map<String,Object> runView(UUID id,boolean withLines){
  Map<String,Object> r=new LinkedHashMap<>(db.one("SELECT * FROM medicuria_hr.payroll_runs WHERE id=?",id));
  if(withLines)r.put("lines",db.rows("SELECT l.id,l.staff_id,s.staff_number,s.staff_id AS sign_in_id,s.family_name,s.given_name,l.currency,l.gross,l.total_deductions,l.net,l.employer_charges,l.breakdown FROM medicuria_hr.payroll_lines l JOIN medicuria_hr.staff s ON s.id=l.staff_id WHERE l.run_id=? ORDER BY s.staff_number",id));
  return r;
 }
 /** Hands a calculated run to the approvers. The calculated amounts can no longer be changed here. */
 public Reply submit(Actor a,UUID cmd,UUID id,Transition t){
  a.require(Perm.PAYROLL_PREPARE);
  return db.command(a,cmd,"RUN_SUBMIT|"+id,t,()->{
   Map<String,Object> run=lockRun(id,t.expectedVersion());
   if(!"CALCULATED".equals(run.get("status")))throw new Violation("invalid_transition");
   // The hospital's number of approval steps (2: officer and director; 3: officer, accountant and director) is stamped now, so the run keeps it (V1537)
   int steps=(int)FacilitySettings.number(FacilitySettings.current(db),"pay_run_approval_steps");
   db.jdbc.update("UPDATE medicuria_hr.payroll_runs SET status='SUBMITTED',submitted_at=clock_timestamp(),submitted_by=?,approval_steps=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",a.id(),steps,id);
   db.audit(a,cmd,"PAYROLLRUN",id,"SUBMIT","CALCULATED","SUBMITTED",t.expectedVersion()+1,m());
   if(steps==3)DecisionNotices.askCheck(db,a,cmd,id);
   else DecisionNotices.ask(db,a,cmd,DecisionNotices.RUN,id,"/workforce/hr/payroll",List.of(DecisionNotices.Job.DIRECTOR),DecisionNotices.PAYROLL);
   return new Reply(200,runView(id,false));
  });
 }
 /** One batch-hash row. Employer charges join the row only when non-zero, so runs calculated before V505 (all 0) keep their stored hash. */
 static String[] hashRow(Object staffId,Object contractId,BigDecimal gross,BigDecimal net,BigDecimal employer){
  return employer==null||employer.signum()==0
   ?new String[]{staffId.toString(),contractId.toString(),canonical(gross),canonical(net)}
   :new String[]{staffId.toString(),contractId.toString(),canonical(gross),canonical(net),"ER:"+canonical(employer)};
 }
 /** Recomputes the batch hash from the stored lines; a mismatch means the lines were altered after calculation. */
 private String storedHash(Map<String,Object> run){
  Map<String,Object> rs=db.one("SELECT rules_hash FROM medicuria_hr.rule_sets WHERE id=?",run.get("ruleSetId"));
  List<String[]> rows=new ArrayList<>();
  for(Map<String,Object> l:db.rows("SELECT staff_id,contract_id,gross,net,employer_charges FROM medicuria_hr.payroll_lines WHERE run_id=?",run.get("id")))
   rows.add(hashRow(l.get("staffId"),l.get("contractId"),(BigDecimal)l.get("gross"),(BigDecimal)l.get("net"),(BigDecimal)l.get("employerCharges")));
  return Domain.batchHash((UUID)run.get("periodId"),((String)rs.get("rulesHash")).trim(),rows);
 }
 /** A run calculated before V005 that summed overlapping approved attendance; it must be rejected or reversed and recalculated. */
 private boolean doubleCounts(UUID run,UUID staff){
  return Boolean.TRUE.equals(db.jdbc.queryForObject("SELECT medicuria_hr.run_double_counts_attendance(?::uuid,?::uuid)",Boolean.class,run,staff));
 }
 /** The accountant's check of a 3-step run ("Checked: send to director"). Status stays SUBMITTED; checked_by records who checked.
  *  Never the preparer or the sender; the director who approves afterwards must be another person again (V1537 enforces the same). */
 public Reply check(Actor a,UUID cmd,UUID id,Transition t){
  a.require(Perm.PAYROLL_APPROVE);
  return db.command(a,cmd,"RUN_CHECK|"+id,t,()->{
   Map<String,Object> run=lockRun(id,t.expectedVersion());
   if(!"SUBMITTED".equals(run.get("status"))||run.get("checkedBy")!=null)throw new Violation("invalid_transition");
   Object steps=run.get("approvalSteps");
   if(steps==null||((Number)steps).intValue()!=3)throw new Violation("invalid_transition",List.of("NO_CHECK_STEP"));
   if(a.id().equals(run.get("preparedBy"))||a.id().equals(run.get("submittedBy")))throw new Violation("reviewer_must_be_independent");
   db.jdbc.update("UPDATE medicuria_hr.payroll_runs SET checked_by=?,checked_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp() WHERE id=?",a.id(),id);
   db.audit(a,cmd,"PAYROLLRUN",id,"CHECK","SUBMITTED","SUBMITTED",t.expectedVersion()+1,m("step","CHECKED"));
   // Human Resources too: where the director made the check, only the head of Human Resources can still approve or send back.
   DecisionNotices.ask(db,a,cmd,DecisionNotices.RUN,id,"/workforce/hr/payroll/runs/"+id,List.of(DecisionNotices.Job.DIRECTOR,DecisionNotices.Job.HR),DecisionNotices.PAYROLL);
   return new Reply(200,runView(id,false));
  });
 }
 /**
  * Approves or refuses a submitted run. Never by the people who prepared, submitted or checked it. The amounts are compared with their stored
  * fingerprint first, and an approver's own pay is held out for another approver.
  */
 public Reply decide(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.PAYROLL_APPROVE);
  return db.command(a,cmd,"RUN_DECIDE|"+id,d,()->{
   Map<String,Object> run=lockRun(id,d.expectedVersion());
   if(!"SUBMITTED".equals(run.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(run.get("preparedBy"))||a.id().equals(run.get("submittedBy")))throw new Violation("approver_must_be_independent");
   // A 3-step run is approved only after the accountant's check, and by somebody other than the checker (a refusal may come at either step)
   if(a.id().equals(run.get("checkedBy")))throw new Violation("approver_must_be_independent");
   Object steps=run.get("approvalSteps");
   if(d.approve()&&steps!=null&&((Number)steps).intValue()==3&&run.get("checkedBy")==null)throw new Violation("invalid_transition",List.of("CHECK_REQUIRED"));
   if(!d.approve()){
    if(d.note()==null||d.note().isBlank()||d.note().length()>300)throw new Violation("reason_required");
    db.jdbc.update("UPDATE medicuria_hr.payroll_runs SET status='REJECTED',decision_note=?,approved_by=?,approved_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp() WHERE id=?",d.note().strip(),a.id(),id);
    db.audit(a,cmd,"PAYROLLRUN",id,"REJECT","SUBMITTED","REJECTED",d.expectedVersion()+1,m());
    DecisionNotices.tell(db,a,cmd,DecisionNotices.RUN,false,"/workforce/hr/payroll",run.get("preparedBy"),run.get("submittedBy"));
    return new Reply(200,runView(id,false));
   }
   if(!storedHash(run).equals(((String)run.get("batchHash")).trim()))throw new Violation("evidence_mismatch",List.of("BATCH_HASH"));
   if(doubleCounts(id,null))throw new Violation("attendance_overlap",List.of("RECALCULATE_RUN"));
   // A court order lifted, a debt stopped after the calculation, or one that a final settlement takes: refuse this run with a reason, then calculate again.
   if(takesStoppedDebt(id))throw new Violation("run_takes_stopped_debt",List.of("RECALCULATE_RUN"));
   // Nobody approves their own pay (never a setting): the approver's own line is held out and waits for another approver (V1546 enforces it too)
   List<Map<String,Object>> own=db.rows("SELECT staff_id FROM medicuria_hr.payroll_lines WHERE run_id=? AND medicuria_hr.leaving_is_own(staff_id)",id);
   if(own.size()>1)throw new Violation("decider_is_subject",List.of("SEVERAL_OWN_LINES"));
   // Own pay is recognised through the staff file of the sign-in. Without that link the approver says for the record that no line is theirs.
   boolean unknown=ownPayUnknown(db,a,id);
   if(unknown&&!Boolean.TRUE.equals(d.notPaidHere()))throw new Violation("own_pay_unknown");
   UUID held=own.isEmpty()?null:(UUID)own.getFirst().get("staffId");
   db.jdbc.update("UPDATE medicuria_hr.payroll_runs SET status='APPROVED',held_staff_id=?,approved_by=?,approved_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp() WHERE id=?",held,a.id(),id);
   db.jdbc.update("UPDATE medicuria_hr.pay_periods SET status='LOCKED',version=version+1 WHERE id=?",run.get("periodId"));
   db.audit(a,cmd,"PAYROLLRUN",id,"APPROVE","SUBMITTED","APPROVED",d.expectedVersion()+1,m("batchHash",run.get("batchHash"),"ownPayHeldOut",held!=null,"declaredNotPaidHere",unknown));
   DecisionNotices.tell(db,a,cmd,DecisionNotices.RUN,true,"/workforce/hr/payroll",run.get("preparedBy"),run.get("submittedBy"));
   return new Reply(200,runView(id,false));
  });
 }
 /** The one pay line held out of the approval (the approver's own) is approved by another person: never its subject, the preparer or the sender. */
 public Reply approveHeldPay(Actor a,UUID cmd,UUID id,Transition t){
  a.require(Perm.PAYROLL_APPROVE);
  return db.command(a,cmd,"RUN_HELD_PAY|"+id,t,()->{
   Map<String,Object> run=lockRun(id,t.expectedVersion());
   if(!"APPROVED".equals(run.get("status"))||!heldOut(run))throw new Violation("invalid_transition");
   if(a.id().equals(run.get("approvedBy"))||ownPay(run.get("heldStaffId")))throw new Violation("decider_is_subject");
   if(a.id().equals(run.get("preparedBy"))||a.id().equals(run.get("submittedBy")))throw new Violation("approver_must_be_independent");
   if(!storedHash(run).equals(((String)run.get("batchHash")).trim()))throw new Violation("evidence_mismatch",List.of("BATCH_HASH"));
   db.jdbc.update("UPDATE medicuria_hr.payroll_runs SET held_approved_by=?,held_approved_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp() WHERE id=?",a.id(),id);
   db.audit(a,cmd,"PAYROLLRUN",id,"APPROVE_HELD_PAY","APPROVED","APPROVED",t.expectedVersion()+1,m("staffId",run.get("heldStaffId").toString()));
   DecisionNotices.tell(db,a,cmd,DecisionNotices.HELD_PAY,true,"/workforce/hr/payroll",run.get("approvedBy"));
   return new Reply(200,runView(id,false));
  });
 }
 /** True while the line held out of the approval still waits for another approver: it is not exported, paid, reconciled or shown as a payslip. */
 static boolean heldOut(Map<String,Object> run){return run.get("heldStaffId")!=null&&run.get("heldApprovedBy")==null;}
 /** True when nobody can tell whether the run pays this person: their sign-in has no staff file, and the run has lines of staff without a sign-in. */
 static boolean ownPayUnknown(Db db,Actor a,UUID run){
  if(!db.rows("SELECT 1 FROM medicuria_hr.staff WHERE user_ref=? LIMIT 1",a.id()).isEmpty())return false;
  // A confidential file is not visible here (s.id is null). It counts as unknown, unless it is the reader's own, which leaving_is_own recognises.
  return !db.rows("SELECT 1 FROM medicuria_hr.payroll_lines l LEFT JOIN medicuria_hr.staff s ON s.id=l.staff_id WHERE l.run_id=? AND s.user_ref IS NULL LIMIT 1",run).isEmpty()
   &&db.rows("SELECT 1 FROM medicuria_hr.payroll_lines WHERE run_id=? AND medicuria_hr.leaving_is_own(staff_id) LIMIT 1",run).isEmpty();
 }
 private boolean ownPay(Object staffId){
  return Boolean.TRUE.equals(db.jdbc.queryForObject("SELECT medicuria_hr.leaving_is_own(?)",Boolean.class,staffId));
 }
 /** Reversal is only possible while no money has been confirmed; otherwise a correcting run is required. */
 public Reply reverse(Actor a,UUID cmd,UUID id,ReverseRequest r){
  a.require(Perm.PAYROLL_APPROVE);
  return db.command(a,cmd,"RUN_REVERSE|"+id,r,()->{
   if(r.reason()==null||r.reason().isBlank()||r.reason().length()>300)throw new Violation("reason_required");
   Map<String,Object> run=lockRun(id,r.expectedVersion());
   if(!"APPROVED".equals(run.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(run.get("preparedBy")))throw new Violation("approver_must_be_independent");
   if(!db.rows("SELECT 1 FROM medicuria_hr.payment_instructions WHERE run_id=? AND status IN ('CONFIRMED','MISMATCH')",id).isEmpty())throw new Violation("reversal_requires_correction");
   if(!db.rows("SELECT 1 FROM medicuria_hr.pay_adjustments WHERE corrects_run_id=? AND status<>'REJECTED'",id).isEmpty())throw new Violation("reversal_requires_correction");
   db.jdbc.update("UPDATE medicuria_hr.payment_instructions SET status='CANCELLED',version=version+1 WHERE run_id=? AND status='INSTRUCTED'",id);
   db.jdbc.update("UPDATE medicuria_hr.payroll_runs SET status='REVERSED',decision_note=?,reversed_by=?,reversed_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp() WHERE id=?",r.reason().strip(),a.id(),id);
   db.jdbc.update("UPDATE medicuria_hr.pay_periods SET status='OPEN',version=version+1 WHERE id=?",run.get("periodId"));
   db.audit(a,cmd,"PAYROLLRUN",id,"REVERSE","APPROVED","REVERSED",r.expectedVersion()+1,m("reason",r.reason().strip()));
   return new Reply(200,runView(id,false));
  });
 }

 // ---------------------------------------------------------------- reads and export
 public Map<String,Object> listRuns(Actor a,String status,int page,int size){
  a.require(Perm.PAYROLL_READ);a.requireOthersPay();
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  return db.scoped(a,()->{
   String w=status==null?"":" WHERE r.status=?";Object[] base=status==null?new Object[0]:new Object[]{status};
   String f=" FROM medicuria_hr.payroll_runs r JOIN medicuria_hr.pay_periods p ON p.id=r.period_id";
   long total=db.jdbc.queryForObject("SELECT count(*)"+f+w,Long.class,base);
   Object[] args=Arrays.copyOf(base,base.length+2);args[base.length]=size;args[base.length+1]=(long)page*size;
   List<Map<String,Object>> rows=db.rows("SELECT r.id,r.period_id,p.period_start,p.period_end,p.employer_code,p.country_code,r.run_no,r.status,r.currency,r.staff_count,r.total_gross,r.total_net,r.total_employer_charges,r.batch_hash,r.prepared_by,r.submitted_by,r.checked_by,r.approval_steps,r.approved_by,r.planned_pay_date,(r.held_staff_id IS NOT NULL AND r.held_approved_by IS NULL) AS held_pay_waiting,r.version"+f+w+
    " ORDER BY p.period_start DESC,r.run_no DESC LIMIT ? OFFSET ?",args);
   Map<String,Object> settings=FacilitySettings.current(db);
   for(var r:rows)nextSteps(r,settings);
   return db.pageOf(rows,page,size,total);
  });
 }
 public Map<String,Object> listPeriods(Actor a){
  a.require(Perm.PAYROLL_READ);
  return db.scoped(a,()->m("items",db.rows("SELECT * FROM medicuria_hr.pay_periods ORDER BY period_start DESC LIMIT 100")));
 }
 /** Before a run is sent: how many steps the hospital works with today, so that the button names the person who gets it. Afterwards the stamped number counts. */
 private static void nextSteps(Map<String,Object> run,Map<String,Object> settings){
  if("CALCULATED".equals(run.get("status")))run.put("nextApprovalSteps",(int)FacilitySettings.number(settings,"pay_run_approval_steps"));
 }
 /** One payroll run with its adjustments, variance and history, and what the reader may not decide because it is their own work or pay. */
 public Map<String,Object> getRun(Actor a,UUID id){
  a.require(Perm.PAYROLL_READ);a.requireOthersPay();
  return db.scoped(a,()->{
   Map<String,Object> r=runView(id,true);
   // The month and the employer stand on the period, as in the list of runs: without them the page and the payslips said "undefined".
   r.putAll(db.one("SELECT period_start,period_end,employer_code,country_code FROM medicuria_hr.pay_periods WHERE id=?",r.get("periodId")));
   // True when the reader prepared or submitted this run; the approve button then shows "You prepared it." (approval is still refused on the server).
   r.put("preparedByMe",a.id().equals(r.get("preparedBy"))||a.id().equals(r.get("submittedBy")));
   // Approving a run that pays the reader leaves their own line out; a line already held out needs another person than its subject.
   r.put("paysMe",!db.rows("SELECT 1 FROM medicuria_hr.payroll_lines WHERE run_id=? AND medicuria_hr.leaving_is_own(staff_id) LIMIT 1",id).isEmpty());
   r.put("checkedByMe",a.id().equals(r.get("checkedBy"))); // the one who checked cannot approve or send back: the page says so before the press
   r.put("ownPayUnknown",ownPayUnknown(db,a,id));
   r.put("heldPayWaiting",heldOut(r));
   r.put("heldPayIsMine",heldOut(r)&&ownPay(r.get("heldStaffId")));
   r.put("adjustments",db.rows("SELECT id,staff_id,kind,amount,reason,status,requested_by,approved_by,version,corrects_run_id FROM medicuria_hr.pay_adjustments WHERE period_id=? ORDER BY created_at",r.get("periodId")));
   if(Set.of("CALCULATED","SUBMITTED").contains(r.get("status")))r.put("leftOut",leftOut((UUID)r.get("periodId"),id,new String[0]));
   Map<String,Object> settings=FacilitySettings.current(db);
   nextSteps(r,settings);
   r.put("paymentFile",filesOff(settings).size()<2);
   r.put("slipLanguage",settings.get("payslip_language"));
   r.put("variance",variance(r));
   r.put("history",db.rows("SELECT event_id,action,from_status,to_status,aggregate_version,actor_id,occurred_at FROM medicuria_hr.audit_events WHERE aggregate_type='PAYROLLRUN' AND aggregate_id=? ORDER BY occurred_at,event_id",id));
   return r;
  });
 }
 /**
  * Who this run does not pay although they have not left: suspended, not started, or without a contract in this month; and advances approved but
  * not yet handed over, which are not taken back. Said before the approval, because a missing person has no line to look at.
  */
 private Map<String,Object> leftOut(UUID period,UUID run,String[] paid){
  Map<String,Object> p=db.one("SELECT period_start,period_end,employer_code,country_code FROM medicuria_hr.pay_periods WHERE id=?",period);
  Date from=Date.valueOf((String)p.get("periodStart")),to=Date.valueOf((String)p.get("periodEnd"));
  // Somebody under contract with another employer of the group is paid by that employer's run.
  List<Map<String,Object>> people=db.rows("SELECT s.id AS staff_id,s.staff_number,s.given_name,s.family_name,s.status,g.grade_code,g.grade_amount FROM medicuria_hr.staff s "+
   // An approved grade with an amount pays nobody by itself: the contract does. Named, so that the missing contract is seen.
   "LEFT JOIN LATERAL (SELECT g.code AS grade_code,g.base_amount+g.step_amount*x.step AS grade_amount FROM medicuria_hr.staff_grade_assignments x JOIN medicuria_hr.pay_grades g ON g.id=x.grade_id WHERE x.staff_id=s.id AND x.status='APPROVED' ORDER BY x.created_at DESC LIMIT 1) g ON true "+
   "WHERE s.status<>'TERMINATED' AND NOT EXISTS(SELECT 1 FROM medicuria_hr.payroll_lines l WHERE l.run_id=?::uuid AND l.staff_id=s.id) AND NOT (s.id::text=ANY(?)) "+
   "AND NOT EXISTS(SELECT 1 FROM medicuria_hr.contracts c WHERE c.staff_id=s.id AND c.status IN ('ACTIVE','SUPERSEDED','ENDED') AND c.effective_from<=? AND (c.effective_to IS NULL OR c.effective_to>=?) AND (c.employer_code,c.country_code)<>(?,?)) "+
   "ORDER BY s.staff_number LIMIT 200",run==null?null:run.toString(),paid,to,from,p.get("employerCode"),p.get("countryCode"));
  Long waiting=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_hr.pay_advances WHERE status='APPROVED' AND kind IN ('ADVANCE','LOAN') AND paid_out_at IS NULL AND first_month<=?",Long.class,from);
  return m("people",people,"advancesNotPaidOut",waiting==null?0L:waiting);
 }
 /** Hard cap on the per-employee variance list so a very large run cannot produce an unbounded response. */
 static final int VARIANCE_LINE_LIMIT=500;
 /**
  * M24-S06 "variances": factual deltas between this run and the most recent EARLIER approved or reconciled run for the same employer and country.
  * Pure arithmetic on stored lines - no threshold, tolerance or "acceptable variance" is encoded (that would be a policy decision); the approver judges.
  * Employees hidden from the caller by row-level security (confidential staff) appear with no staff number.
  */
 Map<String,Object> variance(Map<String,Object> run){
  Map<String,Object> period=db.one("SELECT employer_code,country_code,period_start FROM medicuria_hr.pay_periods WHERE id=?",run.get("periodId"));
  List<Map<String,Object>> prev=db.rows("SELECT r.id,r.period_id,p.period_start,p.period_end,r.run_no,r.status,r.currency,r.staff_count,r.total_gross,r.total_net,r.total_employer_charges FROM medicuria_hr.payroll_runs r "+
   "JOIN medicuria_hr.pay_periods p ON p.id=r.period_id WHERE p.employer_code=? AND p.country_code=? AND p.period_start<? AND r.status IN ('APPROVED','RECONCILED') "+
   "ORDER BY p.period_start DESC,r.run_no DESC LIMIT 1",period.get("employerCode"),period.get("countryCode"),Date.valueOf((String)period.get("periodStart")));
  if(prev.isEmpty())return m("basis","NO_EARLIER_APPROVED_RUN","previousRunId",null);
  Map<String,Object> p=prev.getFirst();
  boolean sameCurrency=((String)p.get("currency")).trim().equals(((String)run.get("currency")).trim());
  Map<String,Object> out=m("basis","EARLIER_APPROVED_RUN","previousRunId",p.get("id").toString(),"previousPeriodStart",p.get("periodStart"),"previousPeriodEnd",p.get("periodEnd"),
   "previousRunStatus",p.get("status"),"currencyChanged",!sameCurrency,
   "staffCountDelta",((Number)run.get("staffCount")).intValue()-((Number)p.get("staffCount")).intValue());
  if(!sameCurrency){out.put("lines",List.of());out.put("truncated",false);return out;}   // amounts in different currencies are never subtracted
  out.put("totalGrossDelta",((BigDecimal)run.get("totalGross")).subtract((BigDecimal)p.get("totalGross")));
  out.put("totalNetDelta",((BigDecimal)run.get("totalNet")).subtract((BigDecimal)p.get("totalNet")));
  List<Map<String,Object>> lines=db.rows("SELECT coalesce(c.staff_id,q.staff_id) AS staff_id,s.staff_number,"+
   "CASE WHEN q.staff_id IS NULL THEN 'NEW' WHEN c.staff_id IS NULL THEN 'DROPPED' ELSE 'CHANGED' END AS kind,"+
   "c.gross,c.net,q.gross AS previous_gross,q.net AS previous_net,coalesce(c.net,0)-coalesce(q.net,0) AS net_delta "+
   "FROM (SELECT staff_id,gross,net FROM medicuria_hr.payroll_lines WHERE run_id=?) c FULL JOIN (SELECT staff_id,gross,net FROM medicuria_hr.payroll_lines WHERE run_id=?) q ON q.staff_id=c.staff_id "+
   "LEFT JOIN medicuria_hr.staff s ON s.id=coalesce(c.staff_id,q.staff_id) "+
   "WHERE q.staff_id IS NULL OR c.staff_id IS NULL OR c.net<>q.net OR c.gross<>q.gross ORDER BY s.staff_number NULLS LAST,coalesce(c.staff_id,q.staff_id) LIMIT ?",
   run.get("id"),p.get("id"),VARIANCE_LINE_LIMIT+1);
  boolean truncated=lines.size()>VARIANCE_LINE_LIMIT;
  out.put("lines",truncated?lines.subList(0,VARIANCE_LINE_LIMIT):lines);
  out.put("truncated",truncated);
  return out;
 }

 /** CSV export with spreadsheet formula-injection defence: cells starting with = + - @ tab or CR are prefixed with an apostrophe. */
 static String csvCell(String v){
  String s=v==null?"":v;
  if(!s.isEmpty()&&"=+-@\t\r".indexOf(s.charAt(0))>=0)s="'"+s;
  if(s.contains(",")||s.contains("\"")||s.contains("\n")||s.contains("\r"))s="\""+s.replace("\"","\"\"")+"\"";
  return s;
 }
 /** The ways of paying whose file this hospital has switched off (pay_bank_transfer_enabled, pay_mobile_money_enabled). */
 static Set<String> filesOff(Map<String,Object> settings){
  Set<String> off=new TreeSet<>();
  if(FacilitySettings.number(settings,"pay_bank_transfer_enabled")!=1)off.add("BANK");
  if(FacilitySettings.number(settings,"pay_mobile_money_enabled")!=1)off.add("MOBILE_MONEY");
  return off;
 }
 /**
  * The payment file of an approved run. Pay that still waits for another approver is left out, and so is everybody paid in a way whose file the
  * hospital switched off: the answer names them. With both switched off there is no file. Every export is audited.
  */
 public Reply exportRun(Actor a,UUID cmd,UUID id){
  a.require(Perm.EXPORT);a.require(Perm.PAYROLL_READ);
  return db.command(a,cmd,"EXPORT|"+id,m("id",id.toString()),()->{
   Set<String> off=filesOff(FacilitySettings.current(db));
   if(off.size()==2)throw new Violation("payment_file_off");
   Map<String,Object> run=runView(id,true);
   if(!List.of("APPROVED","RECONCILED").contains(run.get("status")))throw new Violation("invalid_transition");
   StringBuilder b=new StringBuilder("staff_number,family_name,given_name,currency,gross,total_deductions,net\r\n");
   @SuppressWarnings("unchecked") List<Map<String,Object>> ls=(List<Map<String,Object>>)run.get("lines");
   if(heldOut(run))ls=ls.stream().filter(l->!run.get("heldStaffId").equals(l.get("staffId"))).toList();   // held-out pay is not in the payment file
   List<String> leftOut=new ArrayList<>();
   if(!off.isEmpty()){
    Set<Object> without=new HashSet<>();
    for(var x:db.rows("SELECT staff_id FROM medicuria_hr.payment_accounts WHERE method = ANY(?)",(Object)off.toArray(new String[0])))without.add(x.get("staffId"));
    for(var l:ls)if(without.contains(l.get("staffId")))leftOut.add((String)l.get("staffNumber"));
    ls=ls.stream().filter(l->!without.contains(l.get("staffId"))).toList();
   }
   for(Map<String,Object> l:ls)b.append(String.join(",",csvCell((String)l.get("staffNumber")),csvCell((String)l.get("familyName")),csvCell((String)l.get("givenName")),
    csvCell(((String)l.get("currency")).trim()),((BigDecimal)l.get("gross")).toPlainString(),((BigDecimal)l.get("totalDeductions")).toPlainString(),((BigDecimal)l.get("net")).toPlainString())).append("\r\n");
   db.audit(a,cmd,"PAYROLLRUN",id,"EXPORT",(String)run.get("status"),(String)run.get("status"),((Number)run.get("version")).longValue(),m("rows",ls.size(),"leftOut",leftOut.size(),"batchHash",run.get("batchHash")));
   return new Reply(200,m("leftOut",leftOut,"filename","payroll-"+id.toString().substring(0,8)+".csv","batchHash",run.get("batchHash"),"content",b.toString()));
  });
 }

 // ---------------------------------------------------------------- payments (B07)
 public Reply instruct(Actor a,UUID cmd,UUID runId,Transition t){
  a.require(Perm.PAYMENT_INSTRUCT);
  return db.command(a,cmd,"PAY_INSTRUCT|"+runId,t,()->{
   Map<String,Object> run=lockRun(runId,t.expectedVersion());
   if(!"APPROVED".equals(run.get("status")))throw new Violation("invalid_transition");
   // while nothing is confirmed the whole run can still be reversed; afterwards only the affected employees are held back
   if(doubleCounts(runId,null)&&db.rows("SELECT 1 FROM medicuria_hr.payment_instructions WHERE run_id=? AND status IN ('CONFIRMED','MISMATCH')",runId).isEmpty())
    throw new Violation("attendance_overlap",List.of("RECALCULATE_RUN"));
   int created=0;List<String> missing=new ArrayList<>();boolean waiting=false;
   for(Map<String,Object> l:db.rows("SELECT l.staff_id,l.net,l.currency,s.staff_number FROM medicuria_hr.payroll_lines l JOIN medicuria_hr.staff s ON s.id=l.staff_id WHERE l.run_id=? AND l.net>0 ORDER BY s.staff_number",runId)){
    UUID sid=(UUID)l.get("staffId");
    if(heldOut(run)&&sid.equals(run.get("heldStaffId"))){waiting=true;continue;}   // the approver's own pay waits for another approver
    if(!db.rows("SELECT 1 FROM medicuria_hr.payment_instructions WHERE period_id=? AND staff_id=? AND status IN ('INSTRUCTED','CONFIRMED','MISMATCH')",run.get("periodId"),sid).isEmpty())continue;
    List<Map<String,Object>> acct=db.rows("SELECT account_mask FROM medicuria_hr.payment_accounts WHERE staff_id=?",sid);
    if(acct.isEmpty()){missing.add("NO_ACCOUNT:"+l.get("staffNumber"));continue;}
    if(doubleCounts(runId,sid)){missing.add("ATTENDANCE_OVERLAP:"+l.get("staffNumber"));continue;}
    int n=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_hr.payment_instructions WHERE run_id=? AND staff_id=?",Integer.class,runId,sid);
    String ref=("PAY-"+runId.toString().substring(0,8)+"-"+l.get("staffNumber")+(n==0?"":"-R"+n)).toUpperCase();
    db.jdbc.update("INSERT INTO medicuria_hr.payment_instructions(id,cell_id,facility_id,run_id,staff_id,period_id,reference,amount,currency,account_mask,status,instructed_by,version) VALUES (?,?,?,?,?,?,?,?,?,?,'INSTRUCTED',?,1)",
     UUID.randomUUID(),a.cell(),a.facility(),runId,sid,run.get("periodId"),ref,l.get("net"),((String)l.get("currency")).trim(),acct.getFirst().get("accountMask"),a.id());
    created++;
   }
   if(created==0&&missing.isEmpty()&&waiting)throw new Violation("own_pay_waiting");
   if(created==0&&missing.isEmpty())throw new Violation("payment_exists");
   if(created==0)throw new Violation("contract_missing",missing);
   db.audit(a,cmd,"PAYROLLRUN",runId,"INSTRUCT_PAYMENTS","APPROVED","APPROVED",t.expectedVersion(),m("instructions",created,"missingAccounts",missing.size()));
   return new Reply(201,m("created",created,"missingAccounts",missing,"heldPayWaiting",waiting,"note","Instructions are NOT payments: funds move only when an external provider confirms and a second person records the evidence."));
  });
 }
 /** Records external evidence. The confirmer differs from the instructor unless pay_second_person_required was off (V1565), and always when the run pays the confirmer; amounts must match exactly; provider references are single-use. */
 public Reply confirm(Actor a,UUID cmd,UUID instructionId,Confirmation c){
  a.require(Perm.PAYMENT_CONFIRM);
  return db.command(a,cmd,"PAY_CONFIRM|"+instructionId,c,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.payment_instructions WHERE id=? FOR UPDATE",instructionId);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   if(!"INSTRUCTED".equals(x.get("status")))throw new Violation("invalid_transition");
   boolean alone=HrLimits.alone(db,a,"payment_instructions",x,x.get("instructedBy"),"confirmer_must_be_independent");
   if(!"APPROVED".equals(db.one("SELECT status FROM medicuria_hr.payroll_runs WHERE id=?",x.get("runId")).get("status")))throw new Violation("invalid_transition");
   if(!c.success()){
    if(c.failureReason()==null||c.failureReason().isBlank()||c.failureReason().length()>300)throw new Violation("reason_required");
    db.jdbc.update("UPDATE medicuria_hr.payment_instructions SET status='FAILED',failure_reason=?,version=version+1 WHERE id=?",c.failureReason().strip(),instructionId);
    db.audit(a,cmd,"PAYMENT",instructionId,"FAIL","INSTRUCTED","FAILED",((Number)x.get("version")).longValue()+1,alone?m("singlePerson",true):m());
    return new Reply(200,db.one("SELECT * FROM medicuria_hr.payment_instructions WHERE id=?",instructionId));
   }
   if(c.providerRef()==null||!c.providerRef().matches("[A-Za-z0-9._:/-]{6,120}")||c.amount()==null||!c.amount().matches("\\d{1,16}(\\.\\d{1,4})?")||c.confirmedAt()==null||c.currency()==null)throw new Violation("invalid_confirmation");
   if(!db.rows("SELECT 1 FROM medicuria_hr.payment_instructions WHERE provider_ref=?",c.providerRef()).isEmpty())throw new Violation("duplicate_record",List.of("PROVIDER_REF_REUSED"));
   BigDecimal amt=new BigDecimal(c.amount());
   boolean match=amt.compareTo((BigDecimal)x.get("amount"))==0&&c.currency().equals(((String)x.get("currency")).trim());
   if(match)
    db.jdbc.update("UPDATE medicuria_hr.payment_instructions SET status='CONFIRMED',provider_ref=?,confirmed_amount=?,confirmed_by=?,confirmed_at=?,version=version+1 WHERE id=?",c.providerRef(),amt,a.id(),Timestamp.from(c.confirmedAt()),instructionId);
   else
    db.jdbc.update("UPDATE medicuria_hr.payment_instructions SET status='MISMATCH',provider_ref=?,confirmed_amount=?,confirmed_by=?,confirmed_at=?,failure_reason=?,version=version+1 WHERE id=?",c.providerRef(),amt,a.id(),Timestamp.from(c.confirmedAt()),"amount or currency differs from instruction",instructionId);
   db.audit(a,cmd,"PAYMENT",instructionId,match?"CONFIRM":"MISMATCH","INSTRUCTED",match?"CONFIRMED":"MISMATCH",((Number)x.get("version")).longValue()+1,alone?m("singlePerson",true):m());
   return new Reply(200,db.one("SELECT * FROM medicuria_hr.payment_instructions WHERE id=?",instructionId));
  });
 }
 /** Employee-level reconciliation between the approved run and external confirmations. Read-only. */
 Map<String,Object> reconciliation(UUID runId){
  Map<String,Object> run=db.one("SELECT * FROM medicuria_hr.payroll_runs WHERE id=?",runId);
  List<Map<String,Object>> rows=new ArrayList<>();List<Map<String,Object>> discrepancies=new ArrayList<>();
  BigDecimal expected=BigDecimal.ZERO,confirmed=BigDecimal.ZERO;
  for(Map<String,Object> l:db.rows("SELECT l.staff_id,l.net,s.staff_number,s.family_name FROM medicuria_hr.payroll_lines l JOIN medicuria_hr.staff s ON s.id=l.staff_id WHERE l.run_id=? ORDER BY s.staff_number",runId)){
    BigDecimal net=(BigDecimal)l.get("net");expected=expected.add(net);
    List<Map<String,Object>> ins=db.rows("SELECT status,amount,confirmed_amount,reference,provider_ref FROM medicuria_hr.payment_instructions WHERE run_id=? AND staff_id=? AND status<>'CANCELLED' ORDER BY created_at DESC",runId,l.get("staffId"));
    String state;String kind=null;
    if(heldOut(run)&&l.get("staffId").equals(run.get("heldStaffId"))){state="HELD";kind="HELD_FOR_APPROVAL";}
    else if(net.signum()==0){state="NOT_DUE";}
    else if(ins.isEmpty()){state="MISSING";kind="NO_INSTRUCTION";}
    else{
     Map<String,Object> live=ins.stream().filter(i->List.of("CONFIRMED","MISMATCH","INSTRUCTED").contains(i.get("status"))).findFirst().orElse(ins.getFirst());
     state=(String)live.get("status");
     if(state.equals("CONFIRMED"))confirmed=confirmed.add((BigDecimal)live.get("confirmedAmount"));
     else kind=switch(state){case "INSTRUCTED"->"AWAITING_CONFIRMATION";case "FAILED"->"PAYMENT_FAILED";case "MISMATCH"->"AMOUNT_MISMATCH";default->state;};
    }
    Map<String,Object> row=m("staffId",l.get("staffId").toString(),"staffNumber",l.get("staffNumber"),"familyName",l.get("familyName"),"expected",net.toPlainString(),"state",state);
    rows.add(row);
    if(kind!=null)discrepancies.add(m("staffId",l.get("staffId").toString(),"staffNumber",l.get("staffNumber"),"kind",kind));
  }
  boolean clean=discrepancies.isEmpty()&&expected.compareTo(confirmed)==0;
  return m("runId",runId.toString(),"runStatus",run.get("status"),"expectedTotal",expected.toPlainString(),"confirmedTotal",confirmed.toPlainString(),
   "reconciled",clean,"discrepancies",discrepancies,"lines",rows);
 }
 public Map<String,Object> getReconciliation(Actor a,UUID runId){
  a.require(Perm.PAYROLL_READ);a.requireOthersPay();
  return db.scoped(a,()->reconciliation(runId));
 }
 /** Marks the run RECONCILED only when every payable employee has independently confirmed, exactly matching funds. */
 public Reply reconcile(Actor a,UUID cmd,UUID runId,Transition t){
  a.require(Perm.RECONCILE);
  return db.command(a,cmd,"RECONCILE|"+runId,t,()->{
   Map<String,Object> run=lockRun(runId,t.expectedVersion());
   if(!"APPROVED".equals(run.get("status")))throw new Violation("invalid_transition");
   Map<String,Object> rec=reconciliation(runId);
   if(!Boolean.TRUE.equals(rec.get("reconciled")))return new Reply(409,m("error","reconciliation_incomplete","details",rec.get("discrepancies"),"report",rec));
   db.jdbc.update("UPDATE medicuria_hr.payroll_runs SET status='RECONCILED',version=version+1,updated_at=clock_timestamp() WHERE id=?",runId);
   recordRepayments(a,cmd,runId);
   db.audit(a,cmd,"PAYROLLRUN",runId,"RECONCILE","APPROVED","RECONCILED",t.expectedVersion()+1,m("confirmedTotal",rec.get("confirmedTotal")));
   return new Reply(200,rec);
  });
 }
 /** Payment instructions of every run in one status (FAILED for the drawn "Failed and cash payments" list), newest first. */
 public Map<String,Object> listPayments(Actor a,String status){
  a.require(Perm.PAYROLL_READ);a.requireOthersPay();
  if(status!=null&&!status.matches("[A-Z_]{1,20}"))throw new Violation("invalid_status");
  return db.scoped(a,()->m("items",db.rows("SELECT i.id,i.run_id,i.staff_id,s.staff_number,s.staff_id AS sign_in_id,s.given_name,s.family_name,i.reference,i.amount,i.currency,i.account_mask,i.status,i.failure_reason,i.version,i.created_at "+
   "FROM medicuria_hr.payment_instructions i JOIN medicuria_hr.staff s ON s.id=i.staff_id WHERE (?::text IS NULL OR i.status=?) ORDER BY i.created_at DESC,i.id LIMIT 200",status,status)));
 }
 /** The payment instructions of a run. Accounts are shown as a mask only. */
 public Map<String,Object> listInstructions(Actor a,UUID runId){
  a.require(Perm.PAYROLL_READ);a.requireOthersPay();
  return db.scoped(a,()->m("items",db.rows("SELECT i.id,i.staff_id,s.staff_number,s.staff_id AS sign_in_id,i.reference,i.amount,i.currency,i.account_mask,i.status,i.instructed_by,i.provider_ref,i.confirmed_amount,i.confirmed_by,i.confirmed_at,i.failure_reason,i.version "+
   "FROM medicuria_hr.payment_instructions i JOIN medicuria_hr.staff s ON s.id=i.staff_id WHERE i.run_id=? ORDER BY s.staff_number,i.created_at",runId)));
 }
 /**
  * The signed-in person's own payslips: lines of APPROVED or RECONCILED runs for the staff record linked to the account (self_staff()).
  * Read-only; facility scoped by row-level security; a draft or unapproved run is never shown to the employee.
  */
 public Map<String,Object> myPayslips(Actor a){
  a.require(Perm.SELF_PROFILE);
  return db.scoped(a,()->{
   List<Map<String,Object>> own=db.rows("SELECT id,staff_number,staff_id AS sign_in_id,given_name,family_name FROM medicuria_hr.self_staff()");
   if(own.size()!=1)return m("linked",false,"items",List.of());
   Map<String,Object> me=own.getFirst();
   UUID staff=UUID.fromString(String.valueOf(me.get("id")));
   return m("slipLanguage",FacilitySettings.current(db).get("payslip_language"),"linked",true,"staff",m("staffNumber",me.get("staffNumber"),"signInId",me.get("signInId"),"givenName",me.get("givenName"),"familyName",me.get("familyName")),"items",db.rows("SELECT l.id,l.run_id,r.status AS run_status,p.period_start,p.period_end,l.currency,l.gross,l.total_deductions,l.net,l.breakdown "+
    "FROM medicuria_hr.payroll_lines l JOIN medicuria_hr.payroll_runs r ON r.id=l.run_id JOIN medicuria_hr.pay_periods p ON p.id=r.period_id "+
    "WHERE l.staff_id=? AND r.status IN ('APPROVED','RECONCILED') AND (r.held_staff_id IS DISTINCT FROM l.staff_id OR r.held_approved_by IS NOT NULL) ORDER BY p.period_start DESC,r.run_no DESC LIMIT 24",staff));
  });
 }

 // ---------------------------------------------------------------- V800 drawn pay-period step (9-hr.html): lock
 public record LockRequest(long expectedVersion){}
 /** Locks an open pay period: no adjustment or run is added after. Refused while a run of the period is still being decided. */
 public Reply lockPeriod(Actor a,UUID cmd,UUID id,LockRequest r){
  a.require(Perm.PAYROLL_PREPARE);
  if(r==null)throw new Violation("malformed_request");
  return db.command(a,cmd,"PERIOD_LOCK|"+id,r,()->{
   List<Map<String,Object>> p=db.rows("SELECT status,version FROM medicuria_hr.pay_periods WHERE id=? FOR UPDATE",id);
   if(p.isEmpty())throw new Violation("not_found");
   if(((Number)p.getFirst().get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   if(!"OPEN".equals(p.getFirst().get("status")))throw new Violation("period_locked");
   if(!db.rows("SELECT 1 FROM medicuria_hr.payroll_runs WHERE period_id=? AND status IN ('CALCULATED','SUBMITTED') LIMIT 1",id).isEmpty())
    throw new Violation("invalid_transition",List.of("RUN_IN_PROGRESS"));
   db.jdbc.update("UPDATE medicuria_hr.pay_periods SET status='LOCKED',version=version+1 WHERE id=?",id);
   db.audit(a,cmd,"PAY_PERIOD",id,"LOCK","OPEN","LOCKED",r.expectedVersion()+1,m());
   return new Reply(200,m("id",id,"status","LOCKED","version",r.expectedVersion()+1));
  });
 }

 // ---------------------------------------------------------------- V801 failed payment sent again (9-hr.html "payment issues")
 /** A FAILED instruction is sent again as a new INSTRUCTED instruction (new reference, same amount and method); the failed one is
  *  cancelled in the same transaction, so there is never more than one live instruction per person and period. Confirmation stays
  *  with POST /payments/{id}/confirmation by someone other than the instructor. */
 public Reply resendPayment(Actor a,UUID cmd,UUID instructionId,Transition t){
  a.require(Perm.PAYMENT_INSTRUCT);
  if(t==null)throw new Violation("malformed_request");
  return db.command(a,cmd,"PAYMENT_RESEND|"+instructionId,t,()->{
   List<Map<String,Object>> rows=db.rows("SELECT status,version,reference FROM medicuria_hr.payment_instructions WHERE id=? FOR UPDATE",instructionId);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   if(((Number)x.get("version")).longValue()!=t.expectedVersion())throw new Violation("stale_version");
   if(!"FAILED".equals(x.get("status")))throw new Violation("invalid_transition");
   // the FAILED instruction stays as evidence (failed instructions are final); it is not live, so the new one is the only live instruction
   UUID id=UUID.randomUUID();
   String ref=("RS-"+id.toString().replace("-","").substring(0,12)).toUpperCase(Locale.ROOT);
   db.jdbc.update("INSERT INTO medicuria_hr.payment_instructions(id,cell_id,facility_id,run_id,staff_id,period_id,reference,amount,currency,account_mask,status,instructed_by,version,method,bank_layout_id) "+
    "SELECT ?,cell_id,facility_id,run_id,staff_id,period_id,?,amount,currency,account_mask,'INSTRUCTED',?,1,method,bank_layout_id FROM medicuria_hr.payment_instructions WHERE id=?",id,ref,a.id(),instructionId);
   db.audit(a,cmd,"PAYMENT",id,"RESEND",null,"INSTRUCTED",1,m("replaces",instructionId.toString()));
   return new Reply(201,m("id",id,"reference",ref,"status","INSTRUCTED","replaces",instructionId));
  });
 }
}
