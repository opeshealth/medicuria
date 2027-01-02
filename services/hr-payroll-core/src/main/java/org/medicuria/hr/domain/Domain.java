package org.medicuria.hr.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.regex.Pattern;

/** Pure M24 domain: permissions, state machines, exact-decimal payroll engine, roster and leave rules. No I/O. */
public final class Domain {
 private Domain(){}

 public static class Violation extends RuntimeException {
  private final List<String> details;
  public Violation(String code){this(code,List.of());}
  public Violation(String code,List<String> details){super(code,null,false,false);this.details=List.copyOf(details);}
  public String code(){return getMessage();}
  public List<String> details(){return details;}
 }

 public static final class Perm {
  private Perm(){}
  public static final String SELF_WORKDAY_READ="m24:self_workday_read";
  public static final String SELF_GATE_SCAN="m24:self_gate_scan";
  public static final String GATE_RECORD="m24:gate_record";
  /** Visitor gate passes (V502): issue/revoke, read, blocklist. */
  public static final String VISITOR_ISSUE="m24:visitor_issue", VISITOR_READ="m24:visitor_read", VISITOR_BLOCK="m24:visitor_block";
  /** Own profile only. Deliberately outside the "m24:" family: holding it does not make the HR module appear in anyone's menu. */
  public static final String SELF_PROFILE="staff:self_profile";
  public static final String STAFF_READ="m24:staff_read", STAFF_MANAGE="m24:staff_manage", STAFF_APPROVE="m24:staff_approve", CONFIDENTIAL_READ="m24:confidential_read",
   COMP_READ="m24:comp_read", CONTRACT_MANAGE="m24:contract_manage", CONTRACT_APPROVE="m24:contract_approve",
   ROSTER_READ="m24:roster_read", ROSTER_MANAGE="m24:roster_manage", ROSTER_REVIEW="m24:roster_review", OVERTIME_AUTHORIZE="m24:overtime_authorize",
   ATTENDANCE_CAPTURE="m24:attendance_capture", ATTENDANCE_REVIEW="m24:attendance_review", LEAVE_REQUEST="m24:leave_request", LEAVE_DECIDE="m24:leave_decide", LEAVE_READ="m24:leave_read",
   RULES_MANAGE="m24:rules_manage", RULES_APPROVE="m24:rules_approve", PAYROLL_READ="m24:payroll_read", PAYROLL_PREPARE="m24:payroll_prepare", PAYROLL_APPROVE="m24:payroll_approve",
   SHIFT_AUTHORITY_READ="m24:shift_authority_read", PAYMENT_INSTRUCT="m24:payment_instruct", PAYMENT_CONFIRM="m24:payment_confirm", RECONCILE="m24:reconcile", EXPORT="m24:export",
   /** Count of staff on duty now, read only (director overview). */ ON_DUTY_READ="m24:on_duty_read",
   /** Numbers of staff for the hospital's statistics, never a name or a file (statistician). */ STATISTICS_READ="m24:statistics_read",
   /** Read, never change, the private part of a colleague's staff file: birth date, address, telephone, next of kin, notes (hospital director). */
   STAFF_PRIVATE_READ="m24:staff_private_read",
   /** Read the attendance records, never capture, correct or decide them (hospital director). */ ATTENDANCE_READ="m24:attendance_read",
   /** Name a new head of department (V1520, drawing 12-director). */ DEPARTMENT_HEAD_MANAGE="m24:department_head_manage",
   /** Decide vacancies, posts, the staffing plan and job offers (hospital director), without the rest of m24:staff_approve. */
   RECRUITMENT_DECIDE="m24:recruitment_decide",
   /** See and decide everything staff ask Human Resources: lost card, clock correction, question about pay (hospital director). */
   SELF_REQUEST_DECIDE="m24:self_request_decide",
   /** Read and treat the blood exposure reports of colleagues, and no other occupational-health record (medical director). Counts only while the setting exposure_report_reader names that job. */
   EXPOSURE_TREAT="m24:exposure_treat",
   /** Read, change and approve the hospital's pay and staff settings, and nothing else: no pay, no staff file, no roster (hospital administrator). */
   SETTINGS_MANAGE="m24:settings_manage",
   /** Stands in for the hospital director today, for staff changes or for leave. Given by the sign-in for exactly the days somebody was named for
    *  (services/identity/db/director_stand_in_v1.sql). A mark and not a job right: it opens no list and no file by itself. */
   STAND_IN_STAFF_CHANGES="m24:stand_in_staff_changes",STAND_IN_LEAVE="m24:stand_in_leave";
  public static final Set<String> ALL=Set.of(STAFF_READ,STAFF_MANAGE,STAFF_APPROVE,CONFIDENTIAL_READ,COMP_READ,CONTRACT_MANAGE,CONTRACT_APPROVE,ROSTER_READ,ROSTER_MANAGE,
   ROSTER_REVIEW,OVERTIME_AUTHORIZE,ATTENDANCE_CAPTURE,ATTENDANCE_REVIEW,LEAVE_REQUEST,LEAVE_DECIDE,LEAVE_READ,RULES_MANAGE,RULES_APPROVE,PAYROLL_READ,PAYROLL_PREPARE,
   PAYROLL_APPROVE,PAYMENT_INSTRUCT,PAYMENT_CONFIRM,RECONCILE,EXPORT,SHIFT_AUTHORITY_READ,SELF_WORKDAY_READ,SELF_GATE_SCAN,GATE_RECORD,SELF_PROFILE,
   VISITOR_ISSUE,VISITOR_READ,VISITOR_BLOCK,ON_DUTY_READ,STATISTICS_READ,DEPARTMENT_HEAD_MANAGE,STAFF_PRIVATE_READ,ATTENDANCE_READ,RECRUITMENT_DECIDE,SELF_REQUEST_DECIDE,EXPOSURE_TREAT,SETTINGS_MANAGE,
   STAND_IN_STAFF_CHANGES,STAND_IN_LEAVE);
  /** Checker-side permissions: never combined with the matching maker permission in one role by policy (also enforced per record). */
  public static final Set<String> CHECKER=Set.of(STAFF_APPROVE,CONTRACT_APPROVE,ROSTER_REVIEW,LEAVE_DECIDE,RULES_APPROVE,PAYROLL_APPROVE,PAYMENT_CONFIRM,ATTENDANCE_REVIEW,RECRUITMENT_DECIDE,SELF_REQUEST_DECIDE);
 }
 public record Actor(UUID id,UUID cell,UUID facility,Set<String> grants){
  public Actor{grants=Set.copyOf(grants);}
  public void require(String p){if(!grants.contains(p))throw new Violation("permission_denied");}
  public boolean has(String p){return grants.contains(p);}
  /** Human Resources: whoever writes or approves staff files. The hospital director (m24:department_head_manage) approves them too and does not become
   *  Human Resources by it: what the hospital opens to HR alone (occupational health, blood exposure reports) stays closed to the director (V1554, V1555). */
  public boolean humanResources(){return has(Perm.STAFF_MANAGE)||approvesAsHr();}
  /** m24:staff_approve held as Human Resources, not as the hospital director. */
  public boolean approvesAsHr(){return has(Perm.STAFF_APPROVE)&&(has(Perm.STAFF_MANAGE)||!has(Perm.DEPARTMENT_HEAD_MANAGE));}
  /**
   * The leader jobs this person holds, told by the rights only that job has (registers: staff_change_approvers). The token names no job. The
   * administrator has the settings right without the director's (the acting director has both and is neither: they decide as stand-in); the HR officer
   * who only prepares files holds none.
   */
  public Set<String> leaderJobs(){
   Set<String> out=new java.util.LinkedHashSet<>();
   if(has(Perm.STAFF_APPROVE)&&has(Perm.DEPARTMENT_HEAD_MANAGE))out.add("DIRECTOR");
   if(approvesAsHr())out.add("HR");
   if(has(Perm.SETTINGS_MANAGE)&&!has(Perm.DEPARTMENT_HEAD_MANAGE)&&!has(Perm.STAFF_APPROVE))out.add("ADMINISTRATOR");
   if(has(Perm.EXPOSURE_TREAT))out.add("MEDICAL_DIRECTOR");
   return out;
  }
  /** What this person decides for the director today, by the marks of the sign-in (V1572). */
  public Set<String> standsInFor(){
   Set<String> out=new java.util.LinkedHashSet<>();
   if(has(Perm.STAND_IN_STAFF_CHANGES))out.add("STAFF_CHANGES");
   if(has(Perm.STAND_IN_LEAVE))out.add("LEAVE");
   return out;
  }
  /** Changes and approves the hospital's pay and staff settings: Human Resources (the pay and work rules, the approval of staff files, or the first HR
   *  officer's rights), the hospital director, and the hospital administrator by a right of its own (m24:settings_manage). The others are known by rights
   *  their jobs already hold, so nothing has to be given to them on an installed hospital. Who proposed a change never approves it: FacilitySettings and the database. */
  public boolean managesHrSettings(){
   return has(Perm.SETTINGS_MANAGE)||has(Perm.RULES_MANAGE)||has(Perm.RULES_APPROVE)||has(Perm.STAFF_APPROVE)||has(Perm.DEPARTMENT_HEAD_MANAGE)||(has(Perm.STAFF_MANAGE)&&has(Perm.LEAVE_REQUEST)&&has(Perm.ROSTER_MANAGE));
  }
  public void requireHrSettings(){if(!managesHrSettings())throw new Violation("permission_denied");}
  /** Payroll work: any right beyond m24:payroll_read itself. A nurse holds payroll_read alone, for the own pay. */
  public boolean payrollDesk(){
   return has(Perm.COMP_READ)||has(Perm.PAYROLL_PREPARE)||has(Perm.PAYROLL_APPROVE)||has(Perm.PAYMENT_INSTRUCT)||has(Perm.PAYMENT_CONFIRM)||has(Perm.RECONCILE)||has(Perm.EXPORT)
    ||has(Perm.RULES_MANAGE)||has(Perm.RULES_APPROVE);
  }
  /** May see what other people earn: payroll, Human Resources and the hospital director. */
  public boolean readsPay(){return payrollDesk()||readsPrivate();}
  public void requireOthersPay(){if(!readsPay())throw new Violation("permission_denied");}
  /** The identity card number in full: Human Resources and the hospital director. An administrator who only prepares staff records sees the last three characters. */
  public boolean readsIdentityCard(){return has(Perm.STAFF_APPROVE)||has(Perm.STAFF_PRIVATE_READ);}
  /** The CNPS and tax numbers in full: payroll, Human Resources and the director; an administrator who only prepares staff records sees the end of them. */
  public boolean readsRegistrationNumbers(){return payrollDesk()||readsIdentityCard();}
  /** May read the private part of another person's staff file. m24:staff_read alone (doctors, nurses, planners) may not. */
  public boolean readsPrivate(){return humanResources()||has(Perm.STAFF_PRIVATE_READ);}
 }

 public enum StaffStatus{
  ONBOARDING,ACTIVE,SUSPENDED,TERMINATED;
  /** Which change is allowed from which state. Only a terminated person can be rehired. */
  public boolean canApply(ChangeKind k){
   return switch(k){
    case ACTIVATE->this==ONBOARDING;
    case SUSPEND->this==ACTIVE;
    case REINSTATE->this==SUSPENDED;
    case TRANSFER->this==ACTIVE||this==SUSPENDED;
    case TERMINATE->this==ACTIVE||this==SUSPENDED||this==ONBOARDING;
    case REHIRE->this==TERMINATED;
   };
  }
  public StaffStatus after(ChangeKind k){
   return switch(k){case ACTIVATE,REINSTATE,REHIRE->ACTIVE;case SUSPEND->SUSPENDED;case TERMINATE->TERMINATED;case TRANSFER->this;};
  }
 }
 public enum ChangeKind{ACTIVATE,SUSPEND,REINSTATE,TRANSFER,TERMINATE,REHIRE}

 private static final Pattern CODE=Pattern.compile("[A-Z0-9_-]{1,32}");
 public static boolean validCode(String c){return c!=null&&CODE.matcher(c).matches();}
 public static <E extends Enum<E>> E parse(Class<E> t,String v,String field){
  try{return Enum.valueOf(t,v);}catch(RuntimeException e){throw new Violation("invalid_"+field);}
 }
 public static String sha256(String s){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }

 /** Effective-date rule for a lifecycle change. */
 public static void checkEffectiveDate(ChangeKind kind,LocalDate effective,LocalDate hireDate,LocalDate lastEffective,LocalDate terminationDate,LocalDate today){
  checkEffectiveDate(kind,effective,hireDate,lastEffective,terminationDate,today,366);
 }
 /** maxDaysAhead: the hospital's setting staff_date_max_days_ahead. */
 public static void checkEffectiveDate(ChangeKind kind,LocalDate effective,LocalDate hireDate,LocalDate lastEffective,LocalDate terminationDate,LocalDate today,int maxDaysAhead){
  if(effective==null)throw new Violation("invalid_effective_date");
  if(effective.isBefore(lastEffective))throw new Violation("effective_date_conflict",List.of("BEFORE_LAST_CHANGE"));
  if(kind==ChangeKind.REHIRE){
   if(terminationDate==null||!effective.isAfter(terminationDate))throw new Violation("effective_date_conflict",List.of("REHIRE_NOT_AFTER_TERMINATION"));
  }else if(effective.isBefore(hireDate))throw new Violation("effective_date_conflict",List.of("BEFORE_HIRE"));
  if(effective.isAfter(today.plusDays(maxDaysAhead)))throw new Violation("effective_date_conflict",List.of("TOO_FAR_AHEAD"));
 }

 // ================================================================== exact-decimal payroll engine
 public record RuleSetSpec(String currency,RoundingMode mode,int scale,BigDecimal monthlyHours,List<Map<String,Object>> components){}

 private static final Set<String> EARNING_TYPES=Set.of("FIXED","PERCENT_OF_BASIC","OVERTIME");
 /** PERCENT_OF_COMPONENT: a share of a deduction worked out before it ("of"), such as a council surtax on the income tax.
  * AMOUNT_BY_BAND: the fixed amount of the one band the gross falls in, such as a broadcasting fee. BRACKETS may name what is taken off the
  * gross first ("less": share, components, amount). Any of them may start at a gross pay ("fromGross"); below it nothing is taken. */
 private static final Set<String> DEDUCTION_TYPES=Set.of("FIXED","PERCENT_OF_BASIC","PERCENT_OF_GROSS","BRACKETS","PERCENT_OF_COMPONENT","AMOUNT_BY_BAND");
 /** EMPLOYER_CONTRIBUTION: paid by the hospital on top of gross (e.g. employer social security). Same calculation types as deductions; never reduces net. */
 private static final Set<String> EMPLOYER_TYPES=DEDUCTION_TYPES;

 /** Money and rates in rule JSON MUST be decimal strings. A JSON number could carry binary floating-point error. */
 static BigDecimal dec(Object o){
  if(!(o instanceof String s)||!s.matches("-?\\d{1,15}(\\.\\d{1,10})?"))throw new Violation("invalid_decimal");
  return new BigDecimal(s);
 }
 @SuppressWarnings("unchecked")
 private static Map<String,Object> mapOf(Object o){return o instanceof Map<?,?> m?(Map<String,Object>)m:null;}

 /** Structural validation of a country/employer rule set. Nothing here knows any statutory rate. */
 public static List<String> validateRules(Map<String,Object> rules,String currency){
  List<String> e=new ArrayList<>();
  if(rules==null)return List.of("MISSING_RULES");
  if(!(rules.get("schemaVersion") instanceof Number n)||n.intValue()!=1)e.add("UNSUPPORTED_SCHEMA_VERSION");
  if(!currency.equals(rules.get("currency")))e.add("CURRENCY_MISMATCH");
  Map<String,Object> r=mapOf(rules.get("rounding"));
  if(r==null||!List.of("HALF_UP","HALF_EVEN","DOWN","UP").contains(r.get("mode"))||!(r.get("scale") instanceof Number sc)||sc.intValue()<0||sc.intValue()>4)e.add("INVALID_ROUNDING");
  try{if(dec(rules.get("monthlyHours")).signum()<=0)e.add("INVALID_MONTHLY_HOURS");}catch(Violation v){e.add("INVALID_MONTHLY_HOURS");}
  if(!(rules.get("components") instanceof List<?> comps)||comps.isEmpty()||comps.size()>100){e.add("INVALID_COMPONENTS");return e;}
  Set<String> codes=new HashSet<>(),deducted=new HashSet<>();
  for(Object o:comps){
   Map<String,Object> c=mapOf(o);
   if(c==null||!(c.get("code") instanceof String code)||!validCode(code)){e.add("INVALID_COMPONENT_CODE");continue;}
   if(!codes.add(code))e.add("DUPLICATE_COMPONENT:"+code);
   String kind=String.valueOf(c.get("kind")),type=String.valueOf(c.get("type"));
   boolean earning=kind.equals("EARNING"),deduction=kind.equals("DEDUCTION"),employer=kind.equals("EMPLOYER_CONTRIBUTION");
   if(!earning&&!deduction&&!employer){e.add("INVALID_KIND:"+code);continue;}
   if(!(earning?EARNING_TYPES:deduction?DEDUCTION_TYPES:EMPLOYER_TYPES).contains(type)){e.add("INVALID_TYPE:"+code);continue;}
   try{
    if(!earning&&c.containsKey("fromGross")&&dec(c.get("fromGross")).signum()<0)e.add("NEGATIVE_AMOUNT:"+code);
    switch(type){
     case "PERCENT_OF_COMPONENT"->{BigDecimal rate=dec(c.get("rate"));if(rate.signum()<0||rate.compareTo(BigDecimal.ONE)>0)e.add("RATE_OUT_OF_RANGE:"+code);
      // Only a deduction that stands before it in the list has an amount yet.
      if(!(c.get("of") instanceof String of)||!deducted.contains(of))e.add("UNKNOWN_COMPONENT:"+code);}
     case "AMOUNT_BY_BAND"->{
      if(!(c.get("bands") instanceof List<?> bl)||bl.isEmpty()||bl.size()>30)e.add("INVALID_BRACKETS:"+code);
      else{BigDecimal prev=BigDecimal.ZERO;for(int i=0;i<bl.size();i++){Map<String,Object> b=mapOf(bl.get(i));
       if(b==null){e.add("INVALID_BRACKETS:"+code);break;}
       if(dec(b.get("amount")).signum()<0)e.add("NEGATIVE_AMOUNT:"+code);
       if(b.get("upTo")==null){if(i!=bl.size()-1)e.add("OPEN_BRACKET_NOT_LAST:"+code);}
       else{BigDecimal up=dec(b.get("upTo"));if(up.compareTo(prev)<=0)e.add("BRACKETS_NOT_ASCENDING:"+code);prev=up;if(i==bl.size()-1)e.add("LAST_BAND_NOT_OPEN:"+code);}}}
     }
     case "FIXED"->{if(dec(c.get("amount")).signum()<0)e.add("NEGATIVE_AMOUNT:"+code);}
     case "PERCENT_OF_BASIC","PERCENT_OF_GROSS"->{BigDecimal rate=dec(c.get("rate"));if(rate.signum()<0||rate.compareTo(BigDecimal.ONE)>0)e.add("RATE_OUT_OF_RANGE:"+code);
      if(c.containsKey("cap")&&dec(c.get("cap")).signum()<0)e.add("NEGATIVE_CAP:"+code);}
     case "OVERTIME"->{if(dec(c.get("multiplier")).compareTo(BigDecimal.ONE)<0)e.add("MULTIPLIER_BELOW_ONE:"+code);}
     case "BRACKETS"->{
      if(c.containsKey("less")){Map<String,Object> less=mapOf(c.get("less"));
       if(less==null)e.add("INVALID_LESS:"+code);
       else{
        if(less.containsKey("share")){BigDecimal share=dec(less.get("share"));if(share.signum()<0||share.compareTo(BigDecimal.ONE)>0)e.add("RATE_OUT_OF_RANGE:"+code);}
        if(less.containsKey("amount")&&dec(less.get("amount")).signum()<0)e.add("NEGATIVE_AMOUNT:"+code);
        if(less.containsKey("components")&&(!(less.get("components") instanceof List<?> names)||!deducted.containsAll(names)))e.add("UNKNOWN_COMPONENT:"+code);}}
      if(!(c.get("brackets") instanceof List<?> bl)||bl.isEmpty()||bl.size()>20){e.add("INVALID_BRACKETS:"+code);}
      else{BigDecimal prev=BigDecimal.ZERO;for(int i=0;i<bl.size();i++){Map<String,Object> b=mapOf(bl.get(i));
       if(b==null){e.add("INVALID_BRACKETS:"+code);break;}
       BigDecimal rate=dec(b.get("rate"));if(rate.signum()<0||rate.compareTo(BigDecimal.ONE)>0)e.add("RATE_OUT_OF_RANGE:"+code);
       if(b.get("upTo")==null){if(i!=bl.size()-1)e.add("OPEN_BRACKET_NOT_LAST:"+code);}
       else{BigDecimal up=dec(b.get("upTo"));if(up.compareTo(prev)<=0)e.add("BRACKETS_NOT_ASCENDING:"+code);prev=up;}}}
     }
     default->{}
    }
   }catch(Violation v){e.add("INVALID_DECIMAL:"+code);}
   if(deduction)deducted.add(code);
  }
  Collections.sort(e);
  return e;
 }
 /**
  * The Cameroon components written before 2 January 2027, whose figures meant something else: the council surtax as a share of the pay, the income tax on
  * the whole pay, the broadcasting fee and the local development tax as percentages. The same rule stands in the database (rule_set_old_meaning, V1592).
  */
 public static List<String> oldMeaning(String country,Map<String,Object> rules){
  List<String> out=new ArrayList<>();
  if(!"CM".equals(country)||rules==null||!(rules.get("components") instanceof List<?> all))return out;
  for(Object o:all){
   Map<String,Object> c=mapOf(o);if(c==null)continue;
   String code=String.valueOf(c.get("code")),type=String.valueOf(c.get("type"));
   if("CAC".equals(code)&&Set.of("PERCENT_OF_GROSS","PERCENT_OF_BASIC").contains(type)||"IRPP".equals(code)&&"BRACKETS".equals(type)&&!c.containsKey("less")
     ||Set.of("RAV","TDL").contains(code)&&"BRACKETS".equals(type))out.add(code);
  }
  return out;
 }
 /** What a contract pays in a full month, and the days of that month it ran. */
 public record MonthBase(BigDecimal base,long days,int daysOfMonth){}
 /**
  * The 13th month before rounding: the latest base pay, or the average of the base pay over the time worked; prorata: times the months worked out of twelve.
  * months: the twelve months that end with the month of payment, oldest first; a month without a contract is absent.
  */
 public static BigDecimal thirteenthMonth(boolean average,boolean prorata,List<MonthBase> months){
  if(months.isEmpty())return BigDecimal.ZERO;
  BigDecimal worked=BigDecimal.ZERO,earned=BigDecimal.ZERO;
  for(MonthBase x:months){
   BigDecimal share=BigDecimal.valueOf(x.days()).divide(BigDecimal.valueOf(x.daysOfMonth()),12,RoundingMode.HALF_UP);
   worked=worked.add(share);earned=earned.add(x.base().multiply(share));
  }
  BigDecimal base=average?earned.divide(worked,12,RoundingMode.HALF_UP):months.getLast().base();
  return prorata?base.multiply(worked).divide(BigDecimal.valueOf(12),12,RoundingMode.HALF_UP).setScale(4,RoundingMode.HALF_UP):base;
 }
 public static RuleSetSpec spec(Map<String,Object> rules){
  Map<String,Object> r=mapOf(rules.get("rounding"));
  @SuppressWarnings("unchecked") List<Map<String,Object>> comps=(List<Map<String,Object>>)rules.get("components");
  return new RuleSetSpec((String)rules.get("currency"),RoundingMode.valueOf((String)r.get("mode")),((Number)r.get("scale")).intValue(),dec(rules.get("monthlyHours")),comps);
 }

 /** taxable, cnps: the marks of an allowance type. What is not taxable counts for no tax, what has no CNPS mark for no CNPS contribution; both are paid. */
 public record Adjustment(String kind,BigDecimal amount,boolean taxable,boolean cnps){
  public Adjustment(String kind,BigDecimal amount){this(kind,amount,true,true);}
 }
 /** Overtime hours of one labour-code band (V830) with the multiplier of the approved overtime rate for that band (1 + extra %). */
 public record OvertimeBand(String band,BigDecimal hours,BigDecimal multiplier){}
 /** bands: when non-empty the overtime hours are paid band by band from the overtime-rates register, and rule-set OVERTIME components pay nothing. */
 public record PeriodInputs(BigDecimal hoursWorked,BigDecimal overtimeHours,BigDecimal unpaidDays,BigDecimal workingDays,List<Adjustment> adjustments,List<OvertimeBand> bands){
  public PeriodInputs(BigDecimal hoursWorked,BigDecimal overtimeHours,BigDecimal unpaidDays,BigDecimal workingDays,List<Adjustment> adjustments){this(hoursWorked,overtimeHours,unpaidDays,workingDays,adjustments,List.of());}
 }
 public record LineItem(String code,String kind,BigDecimal amount,boolean taxable,boolean cnps){
  public LineItem(String code,String kind,BigDecimal amount){this(code,kind,amount,true,true);}
 }
 /** employerCharges: total of EMPLOYER_CONTRIBUTION items; reported separately, not part of gross, deductions or net. */
 public record PayLine(String currency,BigDecimal gross,BigDecimal totalDeductions,BigDecimal net,BigDecimal employerCharges,List<LineItem> items){}

 /**
  * Exact decimal calculation. Every line is rounded once with the rule set's mode/scale; totals are sums of rounded lines,
  * so a payslip always adds up. Deductions are computed on gross (or basic) as the rule set declares.
  */
 public static PayLine calculate(RuleSetSpec rs,String contractCurrency,String payBasis,BigDecimal base,PeriodInputs in){
  return calculate(rs,contractCurrency,List.of(new PayPart(payBasis,base,null,in.hoursWorked(),in.overtimeHours(),in.unpaidDays(),in.bands())),in.workingDays(),in.adjustments());
 }
 /** What one contract contributes to a pay period. contractDays: the working days it covers, or null when it pays the whole period. */
 public record PayPart(String payBasis,BigDecimal base,BigDecimal contractDays,BigDecimal hoursWorked,BigDecimal overtimeHours,BigDecimal unpaidDays,List<OvertimeBand> bands){
  boolean hourly(){return "HOURLY".equals(payBasis);}
 }
 /**
  * One pay line from every contract in force in the period: a monthly salary counts for its share of the working days, hours count at the
  * rate of the contract they were worked under. Amounts are added before rounding, so two contracts with equal terms pay exactly one salary,
  * and fixed allowances and adjustments are paid once.
  */
 public static PayLine calculate(RuleSetSpec rs,String contractCurrency,List<PayPart> parts,BigDecimal workingDays,List<Adjustment> adjustments){
  return calculate(rs,contractCurrency,parts,workingDays,adjustments,Set.of());
 }
 /** cnpsCodes: the components that are CNPS contributions (setting cnps_component_codes). They follow the CNPS mark of an allowance, all others the tax mark. */
 public static PayLine calculate(RuleSetSpec rs,String contractCurrency,List<PayPart> parts,BigDecimal workingDays,List<Adjustment> adjustments,Set<String> cnpsCodes){
  if(!rs.currency().equals(contractCurrency))throw new Violation("currency_mismatch");
  List<LineItem> items=new ArrayList<>();
  // An overtime component pays its hours in full (multiplier x hourly rate), so an hourly basic leaves them out: no hour is paid twice.
  // Without an overtime component the basic still pays every worked hour.
  boolean banded=parts.stream().anyMatch(p->p.bands()!=null&&!p.bands().isEmpty());
  boolean paysOvertime=banded||rs.components().stream().anyMatch(c->"OVERTIME".equals(c.get("type")));
  BigDecimal hours=BigDecimal.ZERO,months=BigDecimal.ZERO,monthDays=BigDecimal.ZERO,overtime=BigDecimal.ZERO,unpaid=BigDecimal.ZERO;
  Map<String,BigDecimal> bandPay=new LinkedHashMap<>();
  for(PayPart p:parts){
   BigDecimal hourly=p.hourly()?p.base():p.base().divide(rs.monthlyHours(),20,RoundingMode.HALF_EVEN);
   overtime=overtime.add(hourly.multiply(p.overtimeHours()));
   if(p.bands()!=null)for(OvertimeBand b:p.bands())bandPay.merge(b.band(),hourly.multiply(b.hours()).multiply(b.multiplier()),BigDecimal::add);
   if(p.hourly())hours=hours.add(p.base().multiply(paysOvertime?p.hoursWorked().subtract(p.overtimeHours()).max(BigDecimal.ZERO):p.hoursWorked()));
   else{
    if(p.contractDays()==null)months=months.add(p.base());else monthDays=monthDays.add(p.base().multiply(p.contractDays()));
    unpaid=unpaid.add(p.base().multiply(p.unpaidDays()));
   }
  }
  // The shares are added before the one division, so 10 + 12 of 22 days is a whole salary and not a rounded one.
  if(monthDays.signum()!=0)months=months.add(perDay(monthDays,workingDays));
  BigDecimal basic=r(rs,hours.add(months));
  BigDecimal gross=BigDecimal.ZERO;
  items.add(new LineItem("BASIC","EARNING",basic));gross=gross.add(basic);
  for(Map<String,Object> c:rs.components()){
   if(!"EARNING".equals(c.get("kind")))continue;
   BigDecimal amt=switch((String)c.get("type")){
    case "FIXED"->r(rs,dec(c.get("amount")));
    case "PERCENT_OF_BASIC"->r(rs,basic.multiply(dec(c.get("rate"))));
    case "OVERTIME"->banded?BigDecimal.ZERO:r(rs,overtime.multiply(dec(c.get("multiplier"))));
    default->throw new IllegalStateException();
   };
   if(amt.signum()!=0){items.add(new LineItem((String)c.get("code"),"EARNING",amt));gross=gross.add(amt);}
  }
  for(var b:bandPay.entrySet()){
   BigDecimal amt=r(rs,b.getValue());
   if(amt.signum()!=0){items.add(new LineItem("OTB_"+b.getKey(),"EARNING",amt));gross=gross.add(amt);}
  }
  BigDecimal deductions=BigDecimal.ZERO,notEarned=BigDecimal.ZERO;
  if(unpaid.signum()>0){
   BigDecimal d=r(rs,perDay(unpaid,workingDays)),salary=r(rs,months);
   if(d.compareTo(salary)>0)d=salary;
   items.add(new LineItem("UNPAID_LEAVE","DEDUCTION",d));deductions=deductions.add(d);notEarned=d;
  }
  BigDecimal untaxed=BigDecimal.ZERO,outsideCnps=BigDecimal.ZERO;
  for(Adjustment a:adjustments){
   BigDecimal amt=r(rs,a.amount());
   if(a.kind().equals("DEDUCTION")){items.add(new LineItem("ADJ_DEDUCTION","DEDUCTION",amt));deductions=deductions.add(amt);}
   else{
    items.add(new LineItem("ADJ_"+a.kind(),"EARNING",amt,a.taxable(),a.cnps()));gross=gross.add(amt);
    if(!a.taxable())untaxed=untaxed.add(amt);
    if(!a.cnps())outsideCnps=outsideCnps.add(amt);
   }
  }
  // Contributions and taxes count what is really paid: days of unpaid leave are not. Otherwise a month of unpaid leave would end below nothing and stop the run.
  BigDecimal paidBasic=basic.subtract(notEarned).max(BigDecimal.ZERO),paidGross=gross.subtract(notEarned).max(BigDecimal.ZERO);
  BigDecimal taxPay=paidGross.subtract(untaxed).max(BigDecimal.ZERO),cnpsPay=paidGross.subtract(outsideCnps).max(BigDecimal.ZERO);
  Map<String,BigDecimal> taken=new HashMap<>();
  for(Map<String,Object> c:rs.components()){
   if(!"DEDUCTION".equals(c.get("kind")))continue;
   BigDecimal amt=componentOnPay(rs,paidBasic,cnpsCodes.contains((String)c.get("code"))?cnpsPay:taxPay,c,taken);taken.put((String)c.get("code"),amt);
   if(amt.signum()!=0){items.add(new LineItem((String)c.get("code"),"DEDUCTION",amt));deductions=deductions.add(amt);}
  }
  BigDecimal net=gross.subtract(deductions);
  if(net.signum()<0)throw new Violation("negative_net");
  BigDecimal employer=BigDecimal.ZERO;
  for(Map<String,Object> c:rs.components()){
   if(!"EMPLOYER_CONTRIBUTION".equals(c.get("kind")))continue;
   BigDecimal amt=componentOnPay(rs,paidBasic,cnpsCodes.contains((String)c.get("code"))?cnpsPay:taxPay,c,taken);
   if(amt.signum()!=0){items.add(new LineItem((String)c.get("code"),"EMPLOYER_CONTRIBUTION",amt));employer=employer.add(amt);}
  }
  return new PayLine(contractCurrency,gross,deductions,net,employer,items);
 }
 /** Divides last and keeps 20 decimals, so that nothing is lost before the one rounding of the pay line. */
 private static BigDecimal perDay(BigDecimal amountTimesDays,BigDecimal workingDays){
  if(workingDays.signum()<=0)throw new Violation("invalid_working_days");
  return amountTimesDays.divide(workingDays,20,RoundingMode.HALF_EVEN);
 }
 /** One approved contract as payroll sees it. settled: it ended with an earlier employment, whose last days the final settlement pays. */
 public record ContractTerm(UUID id,int version,String status,LocalDate from,LocalDate to,boolean settled){}
 /** The days of a period one contract pays. whole: it is the only contract of the period, which pays the period as one (a starter or leaver is entered as part-month pay). */
 public record PaidDays(UUID contractId,LocalDate from,LocalDate to,boolean whole){}
 /**
  * The contract in force on each day of the period, oldest days first; no day belongs to two contracts, because a later contract version
  * replaces an earlier one from its first day. Being superseded says nothing about today: an early renewal is approved while the current contract still runs.
  */
 public static List<PaidDays> daysPaid(LocalDate periodFrom,LocalDate periodTo,Collection<ContractTerm> terms){
  List<ContractTerm> newest=new ArrayList<>(terms);newest.sort(Comparator.comparingInt(ContractTerm::version).reversed());
  List<ContractTerm> used=new ArrayList<>();List<LocalDate[]> days=new ArrayList<>();
  LocalDate limit=periodTo;
  for(ContractTerm t:newest){
   LocalDate f=t.from().isBefore(periodFrom)?periodFrom:t.from(),l=t.to()==null||t.to().isAfter(limit)?limit:t.to();
   if(!f.isAfter(l)){used.add(t);days.add(new LocalDate[]{f,l});}
   if(!t.from().isAfter(limit))limit=t.from().minusDays(1);
  }
  List<PaidDays> out=new ArrayList<>();
  for(int i=used.size()-1;i>=0;i--){
   ContractTerm t=used.get(i);LocalDate[] d=days.get(i);
   // A contract that was ended by decision inside the period pays to its last day only.
   boolean whole=used.size()==1&&!("ENDED".equals(t.status())&&d[1].isBefore(periodTo));
   if(!t.settled())out.add(new PaidDays(t.id(),d[0],d[1],whole));
  }
  return out;
 }
 /** Deduction-style component (also employer contributions). taken: the deductions of the rules already worked out for this pay line, by code. */
 private static BigDecimal componentOnPay(RuleSetSpec rs,BigDecimal basic,BigDecimal gross,Map<String,Object> c,Map<String,BigDecimal> taken){
  if(c.containsKey("fromGross")&&gross.compareTo(dec(c.get("fromGross")))<0)return r(rs,BigDecimal.ZERO);
  return switch((String)c.get("type")){
   case "FIXED"->r(rs,dec(c.get("amount")));
   case "PERCENT_OF_BASIC"->capped(rs,basic.multiply(dec(c.get("rate"))),c);
   case "PERCENT_OF_GROSS"->capped(rs,gross.multiply(dec(c.get("rate"))),c);
   case "BRACKETS"->r(rs,brackets(taxable(gross,c,taken),c));
   case "PERCENT_OF_COMPONENT"->r(rs,taken.getOrDefault((String)c.get("of"),BigDecimal.ZERO).multiply(dec(c.get("rate"))));
   case "AMOUNT_BY_BAND"->r(rs,bandAmount(gross,c));
   default->throw new IllegalStateException();
  };
 }
 private static BigDecimal r(RuleSetSpec rs,BigDecimal v){return v.setScale(rs.scale(),rs.mode());}
 /** Rounds the amount and keeps it at or below the ceiling of the rule, when it has one. */
 private static BigDecimal capped(RuleSetSpec rs,BigDecimal v,Map<String,Object> c){
  BigDecimal x=r(rs,v);
  if(c.containsKey("cap")){BigDecimal cap=r(rs,dec(c.get("cap")));if(x.compareTo(cap)>0)x=cap;}
  return x;
 }
 /** What the bands are applied to: the gross, less the share, the deductions and the amount the rule names. Never below nothing. */
 private static BigDecimal taxable(BigDecimal gross,Map<String,Object> c,Map<String,BigDecimal> taken){
  Map<String,Object> less=mapOf(c.get("less"));if(less==null)return gross;
  BigDecimal v=gross;
  if(less.containsKey("share"))v=v.subtract(gross.multiply(dec(less.get("share"))));
  if(less.get("components") instanceof List<?> names)for(Object name:names)v=v.subtract(taken.getOrDefault(String.valueOf(name),BigDecimal.ZERO));
  if(less.containsKey("amount"))v=v.subtract(dec(less.get("amount")));
  return v.max(BigDecimal.ZERO);
 }
 /** The amount of the first band whose limit the gross does not pass. */
 @SuppressWarnings("unchecked")
 private static BigDecimal bandAmount(BigDecimal gross,Map<String,Object> c){
  for(Map<String,Object> b:(List<Map<String,Object>>)c.get("bands"))if(b.get("upTo")==null||gross.compareTo(dec(b.get("upTo")))<=0)return dec(b.get("amount"));
  return BigDecimal.ZERO;
 }
 /** Progressive rates: each part of the gross is charged at the rate of its own bracket. "upTo" missing means no upper limit. */
 @SuppressWarnings("unchecked")
 private static BigDecimal brackets(BigDecimal gross,Map<String,Object> c){
  BigDecimal total=BigDecimal.ZERO,lower=BigDecimal.ZERO;
  for(Map<String,Object> b:(List<Map<String,Object>>)c.get("brackets")){
   BigDecimal upper=b.get("upTo")==null?null:dec(b.get("upTo"));
   BigDecimal top=upper==null||gross.compareTo(upper)<0?gross:upper;
   if(top.compareTo(lower)>0)total=total.add(top.subtract(lower).multiply(dec(b.get("rate"))));
   if(upper==null||gross.compareTo(upper)<=0)break;
   lower=upper;
  }
  return total;
 }
 /** Reproducible fingerprint of a calculated batch: changing any staff amount, the period or the rule set changes it. */
 public static String batchHash(UUID period,String rulesHash,List<String[]> staffGrossNetContract){
  List<String[]> sorted=new ArrayList<>(staffGrossNetContract);
  sorted.sort(Comparator.comparing(a->a[0]));
  StringBuilder b=new StringBuilder(period+"|"+rulesHash);
  for(String[] l:sorted)b.append('\n').append(String.join("|",l));
  return sha256(b.toString());
 }

 // ================================================================== rostering
 public record Shift(UUID staff,Instant start,Instant end){}
 /** OVERLAP:<staff> and REST:<staff> problems; vacancies (staff == null) are ignored. */
 public static List<String> rosterProblems(Collection<Shift> shifts,Duration minRest){
  Map<UUID,List<Shift>> by=new HashMap<>();
  for(Shift s:shifts)if(s.staff()!=null)by.computeIfAbsent(s.staff(),k->new ArrayList<>()).add(s);
  TreeSet<String> out=new TreeSet<>();
  for(var e:by.entrySet()){
   List<Shift> l=e.getValue();l.sort(Comparator.comparing(Shift::start));
   for(int i=1;i<l.size();i++){
    Shift a=l.get(i-1),b=l.get(i);
    if(b.start().isBefore(a.end()))out.add("OVERLAP:"+e.getKey());
    else if(Duration.between(a.end(),b.start()).compareTo(minRest)<0)out.add("REST:"+e.getKey());
   }
  }
  return List.copyOf(out);
 }
 /** Coverage: for each date and required template, assigned (non-vacant) staff must reach the minimum. */
 public static List<String> coverageGaps(Map<UUID,Integer> minByTemplate,Collection<Object[]> assigned,LocalDate from,LocalDate to){
  Map<String,Integer> count=new HashMap<>();
  for(Object[] a:assigned)count.merge(a[0]+"@"+a[1],1,Integer::sum);
  TreeSet<String> gaps=new TreeSet<>();
  for(LocalDate d=from;!d.isAfter(to);d=d.plusDays(1))
   for(var req:minByTemplate.entrySet())
    if(count.getOrDefault(req.getKey()+"@"+d,0)<req.getValue())gaps.add("GAP:"+req.getKey()+":"+d);
  return List.copyOf(gaps);
 }

 // ================================================================== leave
 /** Whole completed months since hire x monthly accrual, capped. */
 public static BigDecimal accrued(LocalDate hire,LocalDate asOf,BigDecimal perMonth,BigDecimal max){
  if(asOf.isBefore(hire))return BigDecimal.ZERO;
  long months=ChronoUnit.MONTHS.between(hire,asOf);
  BigDecimal v=perMonth.multiply(BigDecimal.valueOf(months));
  return v.compareTo(max)>0?max:v;
 }
 /** Counts working days (Mon-Fri, excluding listed holidays) in an inclusive range. */
 public static int workingDays(LocalDate from,LocalDate to,Set<LocalDate> holidays){
  int n=0;
  for(LocalDate d=from;!d.isAfter(to);d=d.plusDays(1)){
   var dow=d.getDayOfWeek();
   if(dow!=java.time.DayOfWeek.SATURDAY&&dow!=java.time.DayOfWeek.SUNDAY&&!holidays.contains(d))n++;
  }
  return n;
 }
}
