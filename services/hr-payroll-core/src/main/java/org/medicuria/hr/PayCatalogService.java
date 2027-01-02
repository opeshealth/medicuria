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
 * Drawing 11-payroll registers added in V761: allowance types, overtime rates and statutory declarations, plus the read-only payroll
 * report figures (cost by department, cost by month, payment methods). Every row is proposed by one person and decided by another
 * (also enforced in PostgreSQL), every write is audited with its outbox event in the same transaction, every command is idempotent,
 * and nothing is edited or deleted. Amounts are decimal strings in and out. No money moves here: a declaration only records what was filed.
 */
@Service
public class PayCatalogService {
 private final Db db;
 public PayCatalogService(Db db){this.db=db;}

 public record AllowanceTypeRequest(String code,String nameEn,String nameFr,String usualAmount,Boolean taxable,String reason,Boolean cnpsCounted){
  public AllowanceTypeRequest(String code,String nameEn,String nameFr,String usualAmount,Boolean taxable,String reason){this(code,nameEn,nameFr,usualAmount,taxable,reason,null);}
 }
 /** band (V830): FIRST_8, NEXT_8, BEYOND_16, NIGHT or SUNDAY_HOLIDAY; the pay run pays that band's hours at this rate. Optional. */
 public record OvertimeRateRequest(String code,String nameEn,String nameFr,String extraPercent,String reason,String band){}
 static final Set<String> OVERTIME_BANDS=Set.of("FIRST_8","NEXT_8","BEYOND_16","NIGHT","SUNDAY_HOLIDAY");
 public record CatalogueDecision(long expectedVersion,String decision,String note){}
 public record DeclarationRequest(String kind,LocalDate month,String amount,String currency,UUID runId,String note,String receiptRef){}
 public record FilingRequest(long expectedVersion,boolean filed,String receiptRef,String note){}

 static final Set<String> CATALOGUE_STATUSES=Set.of("PROPOSED","APPROVED","REJECTED","RETIRED");
 static final Set<String> DECLARATION_STATUSES=Set.of("PREPARED","FILED","REJECTED");

 private static String code(String s){
  if(s==null||!s.strip().toUpperCase(Locale.ROOT).matches("[A-Z0-9_-]{1,32}"))throw new Violation("invalid_field",List.of("code"));
  return s.strip().toUpperCase(Locale.ROOT);
 }
 private static String name(String s,String field){
  if(s==null||s.strip().length()<2||s.strip().length()>120)throw new Violation("invalid_field",List.of(field));
  return s.strip();
 }
 private static String note(String s,boolean required){
  if(s==null||s.isBlank()){if(required)throw new Violation("reason_required");return null;}
  if(s.strip().length()>300)throw new Violation("reason_required");
  return s.strip();
 }
 private static BigDecimal amount(String s,String field){
  if(s==null||!s.strip().matches("\\d{1,14}(\\.\\d{1,4})?"))throw new Violation("invalid_field",List.of(field));
  return new BigDecimal(s.strip());
 }
 private static String plain(Object o){return o==null?null:(o instanceof BigDecimal b?b.stripTrailingZeros().toPlainString():o.toString());}
 private static Map<String,Object> plain(Map<String,Object> r,String...keys){for(String k:keys)if(r.containsKey(k))r.put(k,plain(r.get(k)));return r;}
 private static List<Map<String,Object>> plain(List<Map<String,Object>> rs,String...keys){List<Map<String,Object>> out=new ArrayList<>();for(Map<String,Object> r:rs)out.add(plain(new LinkedHashMap<>(r),keys));return out;}
 private static void page(int page,int size){if(page<0||size<1||size>100)throw new Violation("invalid_pagination");}
 private static long version(Map<String,Object> x){return ((Number)x.get("version")).longValue();}
 private Map<String,Object> locked(String table,UUID id){
  List<Map<String,Object>> r=db.rows("SELECT * FROM medicuria_hr."+table+" WHERE id=? FOR UPDATE",id);
  if(r.isEmpty())throw new Violation("not_found");
  return r.getFirst();
 }
 private List<Map<String,Object>> history(String type,UUID id){
  return db.rows("SELECT event_id,action,from_status,to_status,aggregate_version,actor_id,occurred_at FROM medicuria_hr.audit_events WHERE aggregate_type=? AND aggregate_id=? ORDER BY occurred_at,event_id",type,id);
 }

 /* ------------------------------------------------------------ allowance types and overtime rates (one shape, two tables) */
 private static final String AT_COLS="id,code,name_en,name_fr,usual_amount,taxable,cnps_counted,status,proposed_by,reason,decided_by,decided_at,decision_note,version,created_at";
 private static final String OT_COLS="id,code,name_en,name_fr,extra_percent,band,status,proposed_by,reason,decided_by,decided_at,decision_note,version,created_at";

 /** One page of a catalogue table, newest first within a code. Column and table names are constants of this class, never input. */
 private Map<String,Object> list(Actor a,String table,String cols,String status,int page,int size,String...money){
  a.require(Perm.PAYROLL_READ);
  page(page,size);
  if(status!=null&&!CATALOGUE_STATUSES.contains(status))throw new Violation("invalid_status");
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();String w=" WHERE true";
   if(status!=null){w+=" AND status=?";args.add(status);}
   long total=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_hr."+table+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   return db.pageOf(plain(db.rows("SELECT "+cols+" FROM medicuria_hr."+table+w+" ORDER BY code,created_at DESC LIMIT ? OFFSET ?",args.toArray()),money),page,size,total);
  });
 }
 private Map<String,Object> get(Actor a,String table,String cols,String type,UUID id,String...money){
  a.require(Perm.PAYROLL_READ);
  return db.scoped(a,()->{
   Map<String,Object> r=plain(new LinkedHashMap<>(db.one("SELECT "+cols+" FROM medicuria_hr."+table+" WHERE id=?",id)),money);
   r.put("history",history(type,id));
   return r;
  });
 }
 /** APPROVE or REJECT a proposal, or RETIRE an approved row; by someone other than the proposer unless pay_second_person_required was off (V1565); a rate that counts for the decider always needs another person. */
 private Reply decide(Actor a,UUID cmd,String table,String cols,String type,UUID id,CatalogueDecision r,String...money){
  a.require(Perm.RULES_APPROVE);
  return db.command(a,cmd,type+"_DECISION|"+id,r,()->{
   if(r==null||r.decision()==null)throw new Violation("malformed_request");
   Map<String,Object> x=locked(table,id);
   if(version(x)!=r.expectedVersion())throw new Violation("stale_version");
   boolean alone=HrLimits.alone(db,a,table,x,x.get("proposedBy"),"decider_must_be_independent");
   String from=(String)x.get("status"),to;
   switch(r.decision()){
    case "APPROVE"->{if(!"PROPOSED".equals(from))throw new Violation("invalid_transition");to="APPROVED";}
    case "REJECT"->{if(!"PROPOSED".equals(from))throw new Violation("invalid_transition");to="REJECTED";}
    case "RETIRE"->{if(!"APPROVED".equals(from))throw new Violation("invalid_transition");to="RETIRED";}
    default->throw new Violation("invalid_field",List.of("decision"));
   }
   String n=note(r.note(),!"APPROVED".equals(to));
   if("APPROVED".equals(to)&&!db.rows("SELECT 1 FROM medicuria_hr."+table+" WHERE code=? AND status='APPROVED'",x.get("code")).isEmpty())
    throw new Violation("duplicate_record");
   if("APPROVED".equals(to)&&x.get("band")!=null&&!db.rows("SELECT 1 FROM medicuria_hr."+table+" WHERE band=? AND status='APPROVED'",x.get("band")).isEmpty())
    throw new Violation("duplicate_record");
   if("RETIRED".equals(to))
    db.jdbc.update("UPDATE medicuria_hr."+table+" SET status='RETIRED',decision_note=?,version=version+1 WHERE id=?",n,id);
   else
    db.jdbc.update("UPDATE medicuria_hr."+table+" SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE id=?",to,a.id(),n,id);
   db.audit(a,cmd,type,id,r.decision(),from,to,r.expectedVersion()+1,alone?m("code",String.valueOf(x.get("code")),"singlePerson",true):m("code",String.valueOf(x.get("code"))));
   return new Reply(200,plain(new LinkedHashMap<>(db.one("SELECT "+cols+" FROM medicuria_hr."+table+" WHERE id=?",id)),money));
  });
 }

 public Map<String,Object> listAllowanceTypes(Actor a,String status,int page,int size){return list(a,"allowance_types",AT_COLS,status,page,size,"usualAmount");}
 public Map<String,Object> getAllowanceType(Actor a,UUID id){return get(a,"allowance_types",AT_COLS,"ALLOWANCETYPE",id,"usualAmount");}
 /** Proposes an allowance type. It has no effect before another person approves it. Needs m24:rules_manage. */
 public Reply proposeAllowanceType(Actor a,UUID cmd,AllowanceTypeRequest r){
  a.require(Perm.RULES_MANAGE);
  return db.command(a,cmd,"ALLOWANCE_TYPE",r,()->{
   if(r==null||r.taxable()==null)throw new Violation("invalid_field",List.of("taxable"));
   String c=code(r.code());
   BigDecimal amt=amount(r.usualAmount(),"usualAmount");
   TypedPay.check(TypedPay.ofHospital(db),r.usualAmount());
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.allowance_types(id,cell_id,facility_id,code,name_en,name_fr,usual_amount,taxable,cnps_counted,status,proposed_by,reason,version) VALUES (?,?,?,?,?,?,?,?,?,'PROPOSED',?,?,1)",
    id,a.cell(),a.facility(),c,name(r.nameEn(),"nameEn"),name(r.nameFr(),"nameFr"),amt,r.taxable(),!Boolean.FALSE.equals(r.cnpsCounted()),a.id(),note(r.reason(),false));
   db.audit(a,cmd,"ALLOWANCETYPE",id,"PROPOSE",null,"PROPOSED",1,m("code",c));
   DecisionNotices.askOnceADay(db,a,DecisionNotices.ALLOWANCES,null);
   return new Reply(201,plain(new LinkedHashMap<>(db.one("SELECT "+AT_COLS+" FROM medicuria_hr.allowance_types WHERE id=?",id)),"usualAmount"));
  });
 }
 public Reply decideAllowanceType(Actor a,UUID cmd,UUID id,CatalogueDecision r){return decide(a,cmd,"allowance_types",AT_COLS,"ALLOWANCETYPE",id,r,"usualAmount");}

 public Map<String,Object> listOvertimeRates(Actor a,String status,int page,int size){return list(a,"overtime_rates",OT_COLS,status,page,size,"extraPercent");}
 public Map<String,Object> getOvertimeRate(Actor a,UUID id){return get(a,"overtime_rates",OT_COLS,"OVERTIMERATE",id,"extraPercent");}
 /**
  * Proposes the extra percentage of an overtime rate, for one overtime band or none. An approved rate with a band is the one payroll pays (see
  * OvertimeBands). Needs m24:rules_manage.
  */
 public Reply proposeOvertimeRate(Actor a,UUID cmd,OvertimeRateRequest r){
  a.require(Perm.RULES_MANAGE);
  return db.command(a,cmd,"OVERTIME_RATE",r,()->{
   if(r==null)throw new Violation("malformed_request");
   String c=code(r.code());
   if(r.extraPercent()==null||!r.extraPercent().strip().matches("\\d{1,3}(\\.\\d{1,2})?"))throw new Violation("invalid_field",List.of("extraPercent"));
   BigDecimal pct=new BigDecimal(r.extraPercent().strip());
   if(pct.compareTo(new BigDecimal("500"))>0)throw new Violation("invalid_field",List.of("extraPercent"));
   String band=r.band()==null||r.band().isBlank()?null:r.band().strip();
   if(band!=null&&!OVERTIME_BANDS.contains(band))throw new Violation("invalid_field",List.of("band"));
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.overtime_rates(id,cell_id,facility_id,code,name_en,name_fr,extra_percent,band,status,proposed_by,reason,version) VALUES (?,?,?,?,?,?,?,?,'PROPOSED',?,?,1)",
    id,a.cell(),a.facility(),c,name(r.nameEn(),"nameEn"),name(r.nameFr(),"nameFr"),pct,band,a.id(),note(r.reason(),false));
   db.audit(a,cmd,"OVERTIMERATE",id,"PROPOSE",null,"PROPOSED",1,m("code",c));
   DecisionNotices.askOnceADay(db,a,DecisionNotices.OVERTIME_RATES,null);
   return new Reply(201,plain(new LinkedHashMap<>(db.one("SELECT "+OT_COLS+" FROM medicuria_hr.overtime_rates WHERE id=?",id)),"extraPercent"));
  });
 }
 public Reply decideOvertimeRate(Actor a,UUID cmd,UUID id,CatalogueDecision r){return decide(a,cmd,"overtime_rates",OT_COLS,"OVERTIMERATE",id,r,"extraPercent");}

 /* ------------------------------------------------------------ statutory declarations */
 private static final String D_COLS="id,kind,pay_month,amount,currency,run_id,status,prepared_by,note,single_person_allowed,filed_by,filed_at,receipt_ref,decision_note,version,created_at";
 /** The declarations to the pay authorities, newest month first. Needs m24:payroll_read and the right to see other people's pay. */
 public Map<String,Object> listDeclarations(Actor a,String status,int page,int size){
  a.require(Perm.PAYROLL_READ);a.requireOthersPay();
  page(page,size);
  if(status!=null&&!DECLARATION_STATUSES.contains(status))throw new Violation("invalid_status");
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();String w=" WHERE true";
   if(status!=null){w+=" AND status=?";args.add(status);}
   long total=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_hr.statutory_declarations"+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   return db.pageOf(plain(db.rows("SELECT "+D_COLS+" FROM medicuria_hr.statutory_declarations"+w+" ORDER BY pay_month DESC,kind,created_at DESC LIMIT ? OFFSET ?",args.toArray()),"amount"),page,size,total);
  });
 }
 /** One declaration with its history from the audit trail. Same rights as the list. */
 public Map<String,Object> getDeclaration(Actor a,UUID id){
  a.require(Perm.PAYROLL_READ);a.requireOthersPay();
  return db.scoped(a,()->{
   Map<String,Object> r=plain(new LinkedHashMap<>(db.one("SELECT "+D_COLS+" FROM medicuria_hr.statutory_declarations WHERE id=?",id)),"amount");
   r.put("history",history("DECLARATION",id));
   return r;
  });
 }
 /**
  * Prepares the monthly declaration of one kind (CNPS, tax and others). Without an amount it adds up the payslip lines of the run that the hospital
  * counts for it. One live declaration per kind and month.
  */
 public Reply prepareDeclaration(Actor a,UUID cmd,DeclarationRequest r){
  a.require(Perm.PAYROLL_PREPARE);
  return db.command(a,cmd,"DECLARATION",r,()->{
   if(r==null||r.month()==null)throw new Violation("invalid_field",List.of("month"));
   if(r.kind()==null||!r.kind().strip().toUpperCase(Locale.ROOT).matches("[A-Z0-9_-]{2,32}"))throw new Violation("invalid_field",List.of("kind"));
   if(r.currency()==null||!r.currency().strip().matches("[A-Z]{3}"))throw new Violation("invalid_field",List.of("currency"));
   String kind=r.kind().strip().toUpperCase(Locale.ROOT);
   LocalDate month=r.month().withDayOfMonth(1);
   if(r.runId()!=null&&db.rows("SELECT 1 FROM medicuria_hr.payroll_runs WHERE id=?",r.runId()).isEmpty())throw new Violation("not_found");
   // As drawn, the amount comes from the run: the payslip codes the hospital counts on this return (cnps_/tax_component_codes).
   BigDecimal amt;
   if((r.amount()==null||r.amount().isBlank())&&r.runId()!=null&&("CNPS".equals(kind)||"TAX".equals(kind))){
    String[] cs=codes(FacilitySettings.current(db),"CNPS".equals(kind)?"cnps_component_codes":"tax_component_codes").toArray(new String[0]);
    amt=db.jdbc.queryForObject("SELECT coalesce(sum((x->>'amount')::numeric),0) FROM medicuria_hr.payroll_lines l, jsonb_array_elements(l.breakdown) x WHERE l.run_id=? AND x->>'code'=ANY(?)",BigDecimal.class,r.runId(),cs);
   }else{amt=amount(r.amount(),"amount");TypedPay.check(r.currency(),r.amount());}
   if(!db.rows("SELECT 1 FROM medicuria_hr.statutory_declarations WHERE kind=? AND pay_month=? AND status IN ('PREPARED','FILED')",kind,Date.valueOf(month)).isEmpty())
    throw new Violation("duplicate_record");
   // Setting declaration_filing_two_person (default 0, as drawn): when off, the person who prepares may record the receipt in the same step.
   boolean single=FacilitySettings.number(FacilitySettings.current(db),"declaration_filing_two_person")==0;
   String receipt=r.receiptRef()==null||r.receiptRef().isBlank()?null:r.receiptRef().strip();
   if(receipt!=null&&(receipt.length()<2||receipt.length()>120))throw new Violation("invalid_field",List.of("receiptRef"));
   if(receipt!=null&&!single)throw new Violation("decider_must_be_independent");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.statutory_declarations(id,cell_id,facility_id,kind,pay_month,amount,currency,run_id,status,prepared_by,note,single_person_allowed,version) VALUES (?,?,?,?,?,?,?,?,'PREPARED',?,?,?,1)",
    id,a.cell(),a.facility(),kind,Date.valueOf(month),amt,r.currency().strip(),r.runId(),a.id(),note(r.note(),false),single);
   db.audit(a,cmd,"DECLARATION",id,"PREPARE",null,"PREPARED",1,m("kind",kind,"month",month.toString(),"singlePerson",single));
   if(receipt!=null){
    db.jdbc.update("UPDATE medicuria_hr.statutory_declarations SET status='FILED',filed_by=?,filed_at=clock_timestamp(),receipt_ref=?,version=version+1 WHERE id=?",a.id(),receipt,id);
    db.audit(a,cmd,"DECLARATION",id,"FILE","PREPARED","FILED",2,m());
   }
   return new Reply(201,plain(new LinkedHashMap<>(db.one("SELECT "+D_COLS+" FROM medicuria_hr.statutory_declarations WHERE id=?",id)),"amount"));
  });
 }
 /** A second person marks the declaration filed (with the office's receipt reference) or sends it back. */
 public Reply fileDeclaration(Actor a,UUID cmd,UUID id,FilingRequest r){
  a.require(Perm.PAYROLL_APPROVE);
  return db.command(a,cmd,"DECLARATION_FILE|"+id,r,()->{
   if(r==null)throw new Violation("malformed_request");
   Map<String,Object> x=locked("statutory_declarations",id);
   if(version(x)!=r.expectedVersion())throw new Violation("stale_version");
   if(!"PREPARED".equals(x.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(x.get("preparedBy"))&&!Boolean.TRUE.equals(x.get("singlePersonAllowed")))throw new Violation("decider_must_be_independent");
   String to=r.filed()?"FILED":"REJECTED";
   String receipt=null;
   if(r.filed()){
    if(r.receiptRef()==null||r.receiptRef().strip().length()<2||r.receiptRef().strip().length()>120)throw new Violation("invalid_field",List.of("receiptRef"));
    receipt=r.receiptRef().strip();
   }
   db.jdbc.update("UPDATE medicuria_hr.statutory_declarations SET status=?,filed_by=?,filed_at=clock_timestamp(),receipt_ref=?,decision_note=?,version=version+1 WHERE id=?",
    to,a.id(),receipt,note(r.note(),!r.filed()),id);
   db.audit(a,cmd,"DECLARATION",id,r.filed()?"FILE":"REJECT","PREPARED",to,r.expectedVersion()+1,m());
   return new Reply(200,plain(new LinkedHashMap<>(db.one("SELECT "+D_COLS+" FROM medicuria_hr.statutory_declarations WHERE id=?",id)),"amount"));
  });
 }

 /* ------------------------------------------------------------ report figures (read only) */
 /** Cost by department for the latest approved run, net and gross by month over the last {@code months} runs, and people per payment method. */
 public Map<String,Object> reportSummary(Actor a,int months){
  a.require(Perm.PAYROLL_READ);a.requireOthersPay();
  if(months<1||months>36)throw new Violation("invalid_field",List.of("months"));
  return db.scoped(a,()->{
   List<Map<String,Object>> latest=db.rows("SELECT r.id,p.period_start,r.currency FROM medicuria_hr.payroll_runs r JOIN medicuria_hr.pay_periods p ON p.id=r.period_id "+
    "WHERE r.status IN ('APPROVED','RECONCILED') ORDER BY p.period_start DESC,r.run_no DESC LIMIT 1");
   List<Map<String,Object>> byDept=latest.isEmpty()?List.of():plain(db.rows(
    "SELECT d.code,d.name,count(*) AS people,sum(l.gross) AS gross,sum(l.net) AS net FROM medicuria_hr.payroll_lines l JOIN medicuria_hr.staff s ON s.id=l.staff_id "+
    "JOIN medicuria_hr.departments d ON d.id=s.department_id WHERE l.run_id=? GROUP BY d.code,d.name ORDER BY sum(l.gross) DESC,d.code",latest.getFirst().get("id")),"gross","net");
   List<Map<String,Object>> byMonth=plain(db.rows(
    "SELECT p.period_start AS month,r.currency,r.staff_count AS people,r.total_gross AS gross,r.total_net AS net FROM medicuria_hr.payroll_runs r JOIN medicuria_hr.pay_periods p ON p.id=r.period_id "+
    "WHERE r.status IN ('APPROVED','RECONCILED') ORDER BY p.period_start DESC,r.run_no DESC LIMIT ?",months),"gross","net");
   List<Map<String,Object>> methods=db.rows("SELECT method,count(*) AS people FROM medicuria_hr.payment_accounts GROUP BY method ORDER BY method");
   // Where the cost goes: the latest approved run's payslip lines totalled by component (base, allowances, overtime, employer charges).
   // Overtime components are the ones the run's rule set declares with type OVERTIME.
   Map<String,Object> split=latest.isEmpty()?null:plain(new LinkedHashMap<>(db.one(
    "WITH ot AS (SELECT c->>'code' AS code FROM medicuria_hr.payroll_runs r JOIN medicuria_hr.rule_sets rs ON rs.id=r.rule_set_id, jsonb_array_elements(rs.rules->'components') c WHERE r.id=? AND c->>'type'='OVERTIME'), "+
    "i AS (SELECT x->>'code' AS code,x->>'kind' AS kind,(x->>'amount')::numeric AS amount FROM medicuria_hr.payroll_lines l, jsonb_array_elements(l.breakdown) x WHERE l.run_id=?) "+
    "SELECT coalesce(sum(amount) FILTER (WHERE kind='EARNING' AND code='BASIC'),0) AS base,"+
    "coalesce(sum(amount) FILTER (WHERE kind='EARNING' AND code<>'BASIC' AND code NOT IN (SELECT code FROM ot) AND code NOT LIKE 'OTB\\_%'),0) AS allowances,"+
    "coalesce(sum(amount) FILTER (WHERE kind='EARNING' AND (code IN (SELECT code FROM ot) OR code LIKE 'OTB\\_%')),0) AS overtime,"+
    "coalesce(sum(amount) FILTER (WHERE kind='EMPLOYER_CONTRIBUTION'),0) AS employer_charges FROM i",latest.getFirst().get("id"),latest.getFirst().get("id"))),
    "base","allowances","overtime","employerCharges");
   return m("latestRun",latest.isEmpty()?null:latest.getFirst(),"byDepartment",byDept,"byMonth",byMonth,"paymentMethods",methods,"costSplit",split);
  });
 }
 /* ------------------------------------------------------------ printouts from the data (CNPS return, DIPE tax return, accounting journal) */
 static List<String> codes(Map<String,Object> cur,String key){
  return Arrays.stream(FacilitySettings.text(cur,key).split(",")).map(String::strip).filter(x->!x.isEmpty()).toList();
 }
 /**
  * The CNPS rates (hundredths of a percent) and the monthly ceiling a rule set works with, among the payslip lines the hospital counts for the CNPS.
  * CNPS_PF is family allowances and CNPS_AT work accidents, as the rates form names them; the one other counted deduction and the one other counted
  * employer contribution are the pension. Null where the rules hold no single percentage.
  */
 static Map<String,Object> cnpsRates(Map<?,?> rules,List<String> counted){
  Map<?,?> family=null,accident=null;
  List<Map<?,?>> employee=new ArrayList<>(),employer=new ArrayList<>();
  if(rules.get("components") instanceof List<?> all)for(Object o:all){
   if(!(o instanceof Map<?,?> c)||!(c.get("code") instanceof String code)||!counted.contains(code))continue;
   if("CNPS_PF".equals(code))family=c;
   else if("CNPS_AT".equals(code))accident=c;
   else if("DEDUCTION".equals(c.get("kind")))employee.add(c);
   else if("EMPLOYER_CONTRIBUTION".equals(c.get("kind")))employer.add(c);
  }
  Map<?,?> mine=employee.size()==1?employee.getFirst():null,theirs=employer.size()==1?employer.getFirst():null;
  BigDecimal ceiling=ceiling(mine);
  return m("pensionEmployeeBp",hundredths(mine),"pensionEmployerBp",hundredths(theirs),"familyEmployerBp",hundredths(family),"accidentEmployerBp",hundredths(accident),
   "ceiling",ceiling!=null?ceiling:ceiling(theirs));
 }
 private static BigDecimal rate(Map<?,?> c){
  return c!=null&&String.valueOf(c.get("type")).startsWith("PERCENT_OF_")&&c.get("rate") instanceof String r?new BigDecimal(r):null;
 }
 private static BigDecimal hundredths(Map<?,?> c){BigDecimal r=rate(c);return r==null?null:r.movePointRight(4).setScale(4,RoundingMode.HALF_UP);}
 /** The rule keeps the highest contribution ("cap"); the salary it stands for is that amount divided by the rate. */
 private static BigDecimal ceiling(Map<?,?> c){
  BigDecimal r=rate(c);
  return r==null||r.signum()==0||!(c.get("cap") instanceof String cap)?null:new BigDecimal(cap).divide(r,2,RoundingMode.HALF_UP);
 }
 /**
  * One line per person of an approved run with the amounts of the payslip codes the hospital counts on the CNPS or DIPE return
  * (settings cnps_component_codes, tax_component_codes), the per-code totals, and the CNPS rates and ceiling of the rule set
  * the run was calculated with: a rate from the settings could differ from the amounts on the same page.
  */
 public Map<String,Object> declarationReturn(Actor a,UUID runId,String kind){
  a.require(Perm.PAYROLL_READ);a.requireOthersPay();
  if(!"CNPS".equals(kind)&&!"TAX".equals(kind))throw new Violation("invalid_field",List.of("kind"));
  return db.scoped(a,()->{
   Map<String,Object> run=db.one("SELECT r.id,r.status,r.currency,r.staff_count,p.period_start,p.period_end,p.employer_code FROM medicuria_hr.payroll_runs r JOIN medicuria_hr.pay_periods p ON p.id=r.period_id WHERE r.id=?",runId);
   if(!List.of("APPROVED","RECONCILED").contains(run.get("status")))throw new Violation("invalid_transition");
   Map<String,Object> cur=FacilitySettings.current(db);
   List<String> wanted=codes(cur,"CNPS".equals(kind)?"cnps_component_codes":"tax_component_codes");
   List<Map<String,Object>> rows=db.rows("SELECT s.staff_number,s.family_name,s.given_name,l.gross,x->>'code' AS code,x->>'kind' AS item_kind,sum((x->>'amount')::numeric) AS amount "+
    "FROM medicuria_hr.payroll_lines l JOIN medicuria_hr.staff s ON s.id=l.staff_id, jsonb_array_elements(l.breakdown) x WHERE l.run_id=? AND x->>'code' = ANY(?) "+
    "GROUP BY s.staff_number,s.family_name,s.given_name,l.gross,x->>'code',x->>'kind' ORDER BY s.staff_number,x->>'code'",runId,wanted.toArray(new String[0]));
   List<Map<String,Object>> totals=plain(db.rows("SELECT x->>'code' AS code,x->>'kind' AS item_kind,sum((x->>'amount')::numeric) AS amount FROM medicuria_hr.payroll_lines l, jsonb_array_elements(l.breakdown) x "+
    "WHERE l.run_id=? AND x->>'code' = ANY(?) GROUP BY x->>'code',x->>'kind' ORDER BY x->>'code'",runId,wanted.toArray(new String[0])),"amount");
   Map<String,Object> out=m("run",new LinkedHashMap<>(run),"kind",kind,"codes",wanted,"lines",plain(rows,"gross","amount"),"totals",totals);
   if("CNPS".equals(kind)){
    Map<String,Object> used=db.one("SELECT s.rules FROM medicuria_hr.payroll_runs r JOIN medicuria_hr.rule_sets s ON s.id=r.rule_set_id WHERE r.id=?",runId);
    out.put("rates",cnpsRates((Map<?,?>)used.get("rules"),wanted));
   }
   return out;
  });
 }
 /** The pay entry of an approved run in SYSCOHADA form: gross and employer charges debited, net, CNPS and tax withheld credited (accounts are settings). */
 public Map<String,Object> journal(Actor a,UUID runId){
  a.require(Perm.PAYROLL_READ);a.requireOthersPay();
  return db.scoped(a,()->{
   Map<String,Object> run=db.one("SELECT r.id,r.status,r.currency,p.period_start,p.period_end FROM medicuria_hr.payroll_runs r JOIN medicuria_hr.pay_periods p ON p.id=r.period_id WHERE r.id=?",runId);
   if(!List.of("APPROVED","RECONCILED").contains(run.get("status")))throw new Violation("invalid_transition");
   Map<String,Object> cur=FacilitySettings.current(db);
   String[] cnps=codes(cur,"cnps_component_codes").toArray(new String[0]),tax=codes(cur,"tax_component_codes").toArray(new String[0]);
   Map<String,Object> t=db.one("SELECT coalesce(sum(l.gross),0) AS gross,coalesce(sum(l.net),0) AS net,coalesce(sum(l.employer_charges),0) AS employer,"+
    "coalesce((SELECT sum((x->>'amount')::numeric) FROM medicuria_hr.payroll_lines k, jsonb_array_elements(k.breakdown) x WHERE k.run_id=? AND x->>'code'=ANY(?)),0) AS cnps,"+
    "coalesce((SELECT sum((x->>'amount')::numeric) FROM medicuria_hr.payroll_lines k, jsonb_array_elements(k.breakdown) x WHERE k.run_id=? AND x->>'code'=ANY(?)),0) AS tax "+
    "FROM medicuria_hr.payroll_lines l WHERE l.run_id=?",runId,cnps,runId,tax,runId);
   BigDecimal gross=(BigDecimal)t.get("gross"),net=(BigDecimal)t.get("net"),er=(BigDecimal)t.get("employer"),cn=(BigDecimal)t.get("cnps"),tx=(BigDecimal)t.get("tax");
   // anything withheld that is neither CNPS nor tax (advances, court orders, unpaid leave) stays on the staff account
   BigDecimal other=gross.add(er).subtract(net).subtract(cn).subtract(tx);
   List<Map<String,Object>> lines=new ArrayList<>();
   lines.add(m("account",FacilitySettings.text(cur,"acct_salaries"),"label","GROSS","debit",plain(gross),"credit","0"));
   lines.add(m("account",FacilitySettings.text(cur,"acct_employer_charges"),"label","EMPLOYER_CHARGES","debit",plain(er),"credit","0"));
   lines.add(m("account",FacilitySettings.text(cur,"acct_staff_payable"),"label","NET","debit","0","credit",plain(net.add(other))));
   lines.add(m("account",FacilitySettings.text(cur,"acct_social_bodies"),"label","CNPS","debit","0","credit",plain(cn)));
   lines.add(m("account",FacilitySettings.text(cur,"acct_tax_withheld"),"label","TAX","debit","0","credit",plain(tx)));
   return m("run",new LinkedHashMap<>(run),"lines",lines,"debit",plain(gross.add(er)),"credit",plain(net.add(other).add(cn).add(tx)));
  });
 }
}
