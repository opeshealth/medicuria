package org.medicuria.hr;

import static org.medicuria.hr.Db.m;

import java.math.BigDecimal;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain.*;
import org.medicuria.hr.domain.ReadQueries;

/**
 * Payroll registers of 11-payroll.html that need tables of their own (V520-V522):
 * bank file layouts, the payment method of each person and of each payment instruction, and salary grades with steps.
 * Every proposal is decided by a different person (also enforced in PostgreSQL), every write is audited in the same
 * transaction, and nothing is edited or deleted: a change is a new row, a decision only moves a status forward.
 */
@Service
public class PayRegisters {
 public record LayoutRequest(String bankName,List<String> columns,String separator,Boolean testedWithBank){}
 public record Decision(long expectedVersion,boolean approve,String note){}
 public record RetireRequest(long expectedVersion,String reason){}
 public record MethodRequest(String method,String accountToken,String accountMask,UUID bankLayoutId){}
 public record GradeRequest(String code,String nameEn,String nameFr,String baseAmount,String stepAmount,String reason){}
 public record GradeChange(long expectedVersion,String baseAmount,String stepAmount,String reason){}
 /** V737: a person's grade and step from a date, proposed by one person and decided by another. */
 public record GradeAssignmentRequest(UUID gradeId,int step,java.time.LocalDate effectiveFrom,String reason){}

 static final List<String> LAYOUT_COLUMNS=List.of("STAFF_NUMBER","NAME","ACCOUNT","AMOUNT","CURRENCY","REFERENCE","PERIOD");
 static final Set<String> SEPARATORS=Set.of("SEMICOLON","COMMA","FIXED");
 static final Set<String> METHODS=Set.of("BANK","MOBILE_MONEY","CASH");
 static final Set<String> LAYOUT_STATUSES=Set.of("PROPOSED","ACTIVE","REJECTED","RETIRED");
 static final Set<String> GRADE_STATUSES=Set.of("PROPOSED","APPROVED","REJECTED","SUPERSEDED");
 private final Db db;
 public PayRegisters(Db db){this.db=db;}

 private static String note(String n,boolean required){
  if(n==null||n.isBlank()){if(required)throw new Violation("reason_required");return null;}
  if(n.strip().length()>300)throw new Violation("reason_required");
  return n.strip();
 }
 private static BigDecimal money(String s,boolean positive){
  if(s==null||!s.strip().matches("\\d{1,16}(\\.\\d{1,4})?"))throw new Violation("invalid_amount");
  BigDecimal v=new BigDecimal(s.strip());
  if(positive&&v.signum()<=0)throw new Violation("invalid_amount");
  return v;
 }

 /* ------------------------------------------------------------ bank file layouts */
 public Map<String,Object> listLayouts(Actor a,String status,int page,int size){
  a.require(Perm.PAYROLL_READ);
  ReadQueries.page(page,size);
  ReadQueries.status(status,LAYOUT_STATUSES);
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();String w=" WHERE true";
   if(status!=null){w+=" AND status=?";args.add(status);}
   long total=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_hr.bank_file_layouts"+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   return db.pageOf(db.rows("SELECT id,bank_name,column_order,separator,tested_with_bank,requires_bank_test,status,requested_by,decided_by,decided_at,decision_note,retired_by,retired_at,retire_reason,version,created_at "+
    "FROM medicuria_hr.bank_file_layouts"+w+" ORDER BY lower(bank_name),created_at DESC LIMIT ? OFFSET ?",args.toArray()),page,size,total);
  });
 }
 /** One bank file layout with its history from the audit trail. */
 public Map<String,Object> getLayout(Actor a,UUID id){
  a.require(Perm.PAYROLL_READ);
  return db.scoped(a,()->{
   Map<String,Object> r=layout(id);
   r.put("history",db.rows("SELECT event_id,action,from_status,to_status,aggregate_version,actor_id,occurred_at FROM medicuria_hr.audit_events WHERE aggregate_type='BANKLAYOUT' AND aggregate_id=? ORDER BY occurred_at,event_id",id));
   return r;
  });
 }
 private Map<String,Object> layout(UUID id){
  List<Map<String,Object>> r=db.rows("SELECT id,bank_name,column_order,separator,tested_with_bank,requires_bank_test,status,requested_by,decided_by,decided_at,decision_note,retired_by,retired_at,retire_reason,version,created_at FROM medicuria_hr.bank_file_layouts WHERE id=?",id);
  if(r.isEmpty())throw new Violation("not_found");
  return new LinkedHashMap<>(r.getFirst());
 }
 /**
  * Proposes the column order of a bank's payment file. One live layout per bank. Whether it must be tested with the bank first is a setting, stamped
  * on the row.
  */
 public Reply proposeLayout(Actor a,UUID cmd,LayoutRequest r){
  a.require(Perm.PAYROLL_PREPARE);
  if(r==null||r.bankName()==null||r.bankName().strip().length()<2||r.bankName().strip().length()>80)throw new Violation("invalid_field",List.of("bankName"));
  if(r.columns()==null||r.columns().isEmpty()||r.columns().size()>LAYOUT_COLUMNS.size()||!LAYOUT_COLUMNS.containsAll(r.columns())||new HashSet<>(r.columns()).size()!=r.columns().size())
   throw new Violation("invalid_field",List.of("columns"));
  if(r.separator()==null||!SEPARATORS.contains(r.separator()))throw new Violation("invalid_field",List.of("separator"));
  boolean tested=Boolean.TRUE.equals(r.testedWithBank());
  return db.command(a,cmd,"BANK_LAYOUT",r,()->{
   if(!db.rows("SELECT 1 FROM medicuria_hr.bank_file_layouts WHERE lower(btrim(bank_name))=lower(?) AND status IN ('PROPOSED','ACTIVE')",r.bankName().strip()).isEmpty())throw new Violation("duplicate_record");
   boolean requiresTest=FacilitySettings.number(FacilitySettings.current(db),"bank_layout_requires_bank_test")==1;
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.bank_file_layouts(id,cell_id,facility_id,bank_name,column_order,separator,tested_with_bank,requires_bank_test,status,requested_by,version) "+
    "VALUES (?,?,?,?,?::text[],?,?,?,'PROPOSED',?,1)",id,a.cell(),a.facility(),r.bankName().strip(),"{"+String.join(",",r.columns())+"}",r.separator(),tested,requiresTest,a.id());
   db.audit(a,cmd,"BANKLAYOUT",id,"PROPOSE",null,"PROPOSED",1,m("bankName",r.bankName().strip(),"columns",String.join(",",r.columns()),"separator",r.separator(),"testedWithBank",tested));
   if(tested||!requiresTest)DecisionNotices.askOnceADay(db,a,DecisionNotices.BANK_FORMATS,DecisionNotices.PAYROLL);   // before the bank tested it, nobody can approve it
   return new Reply(201,layout(id));
  });
 }
 /** Put into use (approve) or refuse, by someone other than the proposer unless pay_second_person_required was off (V1565). */
 public Reply decideLayout(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.PAYROLL_APPROVE);
  if(d==null)throw new Violation("malformed_request");
  return db.command(a,cmd,"BANK_LAYOUT_DECIDE|"+id,d,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.bank_file_layouts WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> l=rows.getFirst();
   if(((Number)l.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"PROPOSED".equals(l.get("status")))throw new Violation("invalid_transition");
   boolean alone=HrLimits.alone(db,a,"bank_file_layouts",l,l.get("requestedBy"),"approver_must_be_independent");
   String n=note(d.note(),!d.approve());
   if(d.approve()&&Boolean.TRUE.equals(l.get("requiresBankTest"))&&!Boolean.TRUE.equals(l.get("testedWithBank")))throw new Violation("invalid_transition",List.of("NOT_TESTED_WITH_BANK"));
   String to=d.approve()?"ACTIVE":"REJECTED";
   db.jdbc.update("UPDATE medicuria_hr.bank_file_layouts SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE id=?",to,a.id(),n,id);
   db.audit(a,cmd,"BANKLAYOUT",id,d.approve()?"PUT_IN_USE":"REJECT","PROPOSED",to,d.expectedVersion()+1,alone?m("singlePerson",true):m());
   return new Reply(200,layout(id));
  });
 }
 /** Takes a layout out of use with a reason. The row stays. */
 public Reply retireLayout(Actor a,UUID cmd,UUID id,RetireRequest r){
  a.require(Perm.PAYROLL_APPROVE);
  if(r==null)throw new Violation("malformed_request");
  String why=note(r.reason(),true);
  return db.command(a,cmd,"BANK_LAYOUT_RETIRE|"+id,r,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.bank_file_layouts WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> l=rows.getFirst();
   if(((Number)l.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   if(!"ACTIVE".equals(l.get("status")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE medicuria_hr.bank_file_layouts SET status='RETIRED',retired_by=?,retired_at=clock_timestamp(),retire_reason=?,version=version+1 WHERE id=?",a.id(),why,id);
   db.audit(a,cmd,"BANKLAYOUT",id,"RETIRE","ACTIVE","RETIRED",r.expectedVersion()+1,m());
   return new Reply(200,layout(id));
  });
 }

 /* ------------------------------------------------------------ payment method */
 /**
  * Requests a new payment method (and account) for a person. It is an ordinary two-person payment account change (V003):
  * the current method stays until someone else approves it through POST /payment-account-changes/{id}/decision.
  */
 public Reply requestMethod(Actor a,UUID cmd,UUID staffId,MethodRequest r){
  a.require(Perm.CONTRACT_MANAGE);
  if(r==null||r.method()==null||!METHODS.contains(r.method()))throw new Violation("invalid_field",List.of("method"));
  boolean cash="CASH".equals(r.method());
  String token=cash?"CASH-"+staffId:r.accountToken();
  String mask=cash?"CASH":r.accountMask();
  if(token==null||token.length()<8||token.length()>120||!token.matches("[A-Za-z0-9._:/+=-]+")||mask==null||!mask.matches("[*A-Za-z0-9 -]{4,20}"))throw new Violation("invalid_account");
  if(r.bankLayoutId()!=null&&!"BANK".equals(r.method()))throw new Violation("invalid_field",List.of("bankLayoutId"));
  return db.command(a,cmd,"PAY_METHOD|"+staffId,r,()->{
   if(db.rows("SELECT 1 FROM medicuria_hr.staff WHERE id=?",staffId).isEmpty())throw new Violation("not_found");
   boolean cashAllowed=FacilitySettings.number(FacilitySettings.current(db),"cash_payment_allowed")==1;
   if(cash&&!cashAllowed)throw new Violation("invalid_field",List.of("CASH_NOT_ALLOWED"));
   if(PayrollService.filesOff(FacilitySettings.current(db)).contains(r.method()))throw new Violation("payment_file_off");
   if(r.bankLayoutId()!=null&&db.rows("SELECT 1 FROM medicuria_hr.bank_file_layouts WHERE id=? AND status='ACTIVE'",r.bankLayoutId()).isEmpty())throw new Violation("not_found");
   if(!db.rows("SELECT 1 FROM medicuria_hr.payment_account_changes WHERE staff_id=? AND status='REQUESTED'",staffId).isEmpty())throw new Violation("duplicate_record");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.payment_account_changes(id,cell_id,facility_id,staff_id,account_token,account_mask,status,requested_by,version,method,bank_layout_id,cash_allowed) "+
    "VALUES (?,?,?,?,?,?,'REQUESTED',?,1,?,?,?)",id,a.cell(),a.facility(),staffId,token,mask,a.id(),r.method(),r.bankLayoutId(),cashAllowed);
   db.audit(a,cmd,"ACCOUNTCHANGE",id,"REQUEST",null,"REQUESTED",1,m("staffId",staffId.toString(),"method",r.method()));   // token never audited
   return new Reply(201,db.one("SELECT id,staff_id,account_mask,method,bank_layout_id,status,requested_by,version,created_at FROM medicuria_hr.payment_account_changes WHERE id=?",id));
  });
 }
 /** Current method of every person who has an account, with counts per method; masks only, never the token. */
 public Map<String,Object> listMethods(Actor a){
  a.require(Perm.COMP_READ);
  return db.scoped(a,()->m(
   "items",db.rows("SELECT p.staff_id,s.staff_number,p.method,p.account_mask,p.bank_layout_id,l.bank_name FROM medicuria_hr.payment_accounts p JOIN medicuria_hr.staff s ON s.id=p.staff_id "+
    "LEFT JOIN medicuria_hr.bank_file_layouts l ON l.id=p.bank_layout_id ORDER BY s.staff_number"),
   "counts",db.rows("SELECT method,count(*) AS people FROM medicuria_hr.payment_accounts GROUP BY method ORDER BY method")));
 }
 /** Per run: each instruction's method, and people and total per method (the drawn Bank / Mobile money / Cash cards). */
 public Map<String,Object> runMethods(Actor a,UUID runId){
  a.require(Perm.PAYROLL_READ);a.requireOthersPay();
  return db.scoped(a,()->{
   if(db.rows("SELECT 1 FROM medicuria_hr.payroll_runs WHERE id=?",runId).isEmpty())throw new Violation("not_found");
   return m("instructions",db.rows("SELECT i.id,i.method,i.bank_layout_id,l.bank_name FROM medicuria_hr.payment_instructions i LEFT JOIN medicuria_hr.bank_file_layouts l ON l.id=i.bank_layout_id WHERE i.run_id=? ORDER BY i.created_at,i.id",runId),
    "totals",db.rows("SELECT method,currency,count(DISTINCT staff_id) AS people,sum(amount) AS total FROM medicuria_hr.payment_instructions WHERE run_id=? AND status<>'CANCELLED' GROUP BY method,currency ORDER BY method",runId));
  });
 }

 /* ------------------------------------------------------------ grades and steps */
 public Map<String,Object> listGrades(Actor a,String status,int page,int size){
  a.require(Perm.PAYROLL_READ);
  ReadQueries.page(page,size);
  ReadQueries.status(status,GRADE_STATUSES);
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();String w=status==null?" WHERE status IN ('PROPOSED','APPROVED')":" WHERE status=?";
   if(status!=null)args.add(status);
   long total=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_hr.pay_grades"+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   return db.pageOf(db.rows("SELECT id,code,name_en,name_fr,base_amount,step_amount,max_step,supersedes_id,reason,status,requested_by,decided_by,decided_at,decision_note,version,created_at "+
    "FROM medicuria_hr.pay_grades"+w+" ORDER BY code,created_at DESC LIMIT ? OFFSET ?",args.toArray()),page,size,total);
  });
 }
 /** A grade with the salary of each step and its earlier versions. */
 public Map<String,Object> getGrade(Actor a,UUID id){
  a.require(Perm.PAYROLL_READ);
  return db.scoped(a,()->{
   Map<String,Object> g=grade(id);
   List<Map<String,Object>> steps=new ArrayList<>();
   BigDecimal base=(BigDecimal)g.get("baseAmount"),step=(BigDecimal)g.get("stepAmount");
   for(int i=0;i<=((Number)g.get("maxStep")).intValue();i++)steps.add(m("step",i,"monthlyBase",base.add(step.multiply(BigDecimal.valueOf(i)))));
   g.put("steps",steps);
   g.put("earlier",db.rows("WITH RECURSIVE h AS (SELECT id,supersedes_id,0 AS depth FROM medicuria_hr.pay_grades WHERE id=? UNION ALL "+
    "SELECT p.id,p.supersedes_id,h.depth+1 FROM medicuria_hr.pay_grades p JOIN h ON p.id=h.supersedes_id WHERE h.depth<100) "+
    "SELECT g.id,g.base_amount,g.step_amount,g.status,g.decided_at FROM h JOIN medicuria_hr.pay_grades g ON g.id=h.id WHERE h.depth>0 ORDER BY h.depth",id));
   g.put("history",db.rows("SELECT event_id,action,from_status,to_status,aggregate_version,actor_id,occurred_at FROM medicuria_hr.audit_events WHERE aggregate_type='PAYGRADE' AND aggregate_id=? ORDER BY occurred_at,event_id",id));
   return g;
  });
 }
 private Map<String,Object> grade(UUID id){
  List<Map<String,Object>> r=db.rows("SELECT id,code,name_en,name_fr,base_amount,step_amount,max_step,supersedes_id,reason,status,requested_by,decided_by,decided_at,decision_note,version,created_at FROM medicuria_hr.pay_grades WHERE id=?",id);
  if(r.isEmpty())throw new Violation("not_found");
  return new LinkedHashMap<>(r.getFirst());
 }
 /** Proposes a new salary grade. Refused while the code has a waiting or approved grade: that one is changed by a new version. */
 public Reply proposeGrade(Actor a,UUID cmd,GradeRequest r){
  a.require(Perm.PAYROLL_PREPARE);
  if(r==null||r.code()==null||!r.code().matches("[A-Z0-9_-]{1,16}"))throw new Violation("invalid_field",List.of("code"));
  if(r.nameEn()==null||r.nameEn().isBlank()||r.nameEn().strip().length()>80)throw new Violation("invalid_field",List.of("nameEn"));
  if(r.nameFr()==null||r.nameFr().isBlank()||r.nameFr().strip().length()>80)throw new Violation("invalid_field",List.of("nameFr"));
  BigDecimal base=money(r.baseAmount(),true),step=money(r.stepAmount(),false);
  String why=note(r.reason(),false);
  return db.command(a,cmd,"PAY_GRADE",r,()->{
   TypedPay.check(TypedPay.ofHospital(db),r.baseAmount(),r.stepAmount());
   if(!db.rows("SELECT 1 FROM medicuria_hr.pay_grades WHERE code=? AND status IN ('PROPOSED','APPROVED')",r.code()).isEmpty())throw new Violation("duplicate_record");
   return insertGrade(a,cmd,r.code(),r.nameEn().strip(),r.nameFr().strip(),base,step,null,why);
  });
 }
 /** A change to an approved grade: a new proposal that supersedes it once approved. */
 public Reply proposeGradeChange(Actor a,UUID cmd,UUID id,GradeChange r){
  a.require(Perm.PAYROLL_PREPARE);
  if(r==null)throw new Violation("malformed_request");
  BigDecimal base=money(r.baseAmount(),true),step=money(r.stepAmount(),false);
  String why=note(r.reason(),false);
  return db.command(a,cmd,"PAY_GRADE_CHANGE|"+id,r,()->{
   TypedPay.check(TypedPay.ofHospital(db),r.baseAmount(),r.stepAmount());
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.pay_grades WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> g=rows.getFirst();
   if(((Number)g.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   if(!"APPROVED".equals(g.get("status")))throw new Violation("invalid_transition");
   if(!db.rows("SELECT 1 FROM medicuria_hr.pay_grades WHERE code=? AND status='PROPOSED'",g.get("code")).isEmpty())throw new Violation("duplicate_record");
   return insertGrade(a,cmd,(String)g.get("code"),(String)g.get("nameEn"),(String)g.get("nameFr"),base,step,id,why);
  });
 }
 /** Writes a proposed grade, new or replacing another. The highest step is the hospital's setting at this moment. */
 private Reply insertGrade(Actor a,UUID cmd,String code,String en,String fr,BigDecimal base,BigDecimal step,UUID supersedes,String why){
  int maxStep=(int)FacilitySettings.number(FacilitySettings.current(db),"pay_grade_max_step");
  UUID id=UUID.randomUUID();
  db.jdbc.update("INSERT INTO medicuria_hr.pay_grades(id,cell_id,facility_id,code,name_en,name_fr,base_amount,step_amount,max_step,supersedes_id,reason,status,requested_by,version) "+
   "VALUES (?,?,?,?,?,?,?,?,?,?,?,'PROPOSED',?,1)",id,a.cell(),a.facility(),code,en,fr,base,step,maxStep,supersedes,why,a.id());
  db.audit(a,cmd,"PAYGRADE",id,supersedes==null?"PROPOSE":"PROPOSE_CHANGE",null,"PROPOSED",1,
   m("code",code,"baseAmount",base.toPlainString(),"stepAmount",step.toPlainString(),"maxStep",maxStep,"supersedes",supersedes==null?"":supersedes.toString()));
  DecisionNotices.askOnceADay(db,a,DecisionNotices.PAY_GRADES,DecisionNotices.PAYROLL);
  return new Reply(201,grade(id));
 }
 /**
  * Another person decides. Approval supersedes the earlier version in the same transaction, and is refused when that version is no longer the
  * current one.
  */
 public Reply decideGrade(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.PAYROLL_APPROVE);
  if(d==null)throw new Violation("malformed_request");
  return db.command(a,cmd,"PAY_GRADE_DECIDE|"+id,d,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.pay_grades WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> g=rows.getFirst();
   if(((Number)g.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"PROPOSED".equals(g.get("status")))throw new Violation("invalid_transition");
   boolean alone=HrLimits.alone(db,a,"pay_grades",g,g.get("requestedBy"),"approver_must_be_independent");
   String n=note(d.note(),!d.approve());
   String to=d.approve()?"APPROVED":"REJECTED";
   Object old=g.get("supersedesId");
   if(d.approve()&&old!=null){
    List<Map<String,Object>> prev=db.rows("SELECT status,version FROM medicuria_hr.pay_grades WHERE id=? FOR UPDATE",old);
    if(prev.isEmpty()||!"APPROVED".equals(prev.getFirst().get("status")))throw new Violation("invalid_transition",List.of("SUPERSEDED_GRADE_NOT_CURRENT"));
    db.jdbc.update("UPDATE medicuria_hr.pay_grades SET status='SUPERSEDED',version=version+1 WHERE id=?",old);
    db.audit(a,cmd,"PAYGRADE",UUID.fromString(old.toString()),"SUPERSEDE","APPROVED","SUPERSEDED",((Number)prev.getFirst().get("version")).longValue()+1,m("by",id.toString()));
   }
   db.jdbc.update("UPDATE medicuria_hr.pay_grades SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE id=?",to,a.id(),n,id);
   db.audit(a,cmd,"PAYGRADE",id,d.approve()?"APPROVE":"REJECT","PROPOSED",to,d.expectedVersion()+1,alone?m("singlePerson",true):m());
   return new Reply(200,grade(id));
  });
 }

 /* ------------------------------------------------------------ a person's grade and step (V737) */
 private static final String GA_COLS="a.id,a.staff_id,a.grade_id,g.code AS grade_code,g.name_en AS grade_name_en,g.name_fr AS grade_name_fr,a.step,"+
  "g.base_amount+g.step_amount*a.step AS monthly_base,a.effective_from,a.reason,a.supersedes_id,a.status,a.requested_by,a.decided_by,a.decided_at,a.decision_note,a.version,a.created_at";
 private Map<String,Object> assignment(UUID id){
  List<Map<String,Object>> r=db.rows("SELECT "+GA_COLS+" FROM medicuria_hr.staff_grade_assignments a JOIN medicuria_hr.pay_grades g ON g.id=a.grade_id WHERE a.id=?",id);
  if(r.isEmpty())throw new Violation("not_found");
  return new LinkedHashMap<>(r.getFirst());
 }
 /** A person's current grade, any open proposal and the full history: payroll, HR, the director and the person. */
 public Map<String,Object> gradeAssignments(Actor a,UUID staffId){
  if(!a.has(Perm.STAFF_READ)&&!a.has(Perm.PAYROLL_READ))throw new Violation("permission_denied");
  return db.scoped(a,()->{
   if(!a.readsPay()&&!db.ownRecord(staffId))throw new Violation("permission_denied");   // it shows the monthly base
   if(db.rows("SELECT 1 FROM medicuria_hr.staff WHERE id=?",staffId).isEmpty())throw new Violation("not_found");
   List<Map<String,Object>> all=db.rows("SELECT "+GA_COLS+" FROM medicuria_hr.staff_grade_assignments a JOIN medicuria_hr.pay_grades g ON g.id=a.grade_id WHERE a.staff_id=? ORDER BY a.created_at DESC,a.id",staffId);
   Map<String,Object> current=all.stream().filter(x->"APPROVED".equals(x.get("status"))).findFirst().orElse(null);
   Map<String,Object> open=all.stream().filter(x->"PROPOSED".equals(x.get("status"))).findFirst().orElse(null);
   return m("current",current,"proposed",open,"items",all);
  });
 }
 /** Proposes a grade and step for a person. Refused for oneself, for somebody who has left and while another proposal waits. */
 public Reply proposeGradeAssignment(Actor a,UUID cmd,UUID staffId,GradeAssignmentRequest r){
  a.require(Perm.PAYROLL_PREPARE);
  if(r==null||r.gradeId()==null)throw new Violation("invalid_field",List.of("gradeId"));
  java.time.LocalDate from=r.effectiveFrom()!=null?r.effectiveFrom():java.time.LocalDate.ofInstant(db.clock.instant(),db.zone(a));
  if(r.step()<0)throw new Violation("invalid_field",List.of("step"));
  String why=note(r.reason(),false);
  return db.command(a,cmd,"GRADE_ASSIGN|"+staffId,r,()->{
   List<Map<String,Object>> person=db.rows("SELECT status,user_ref FROM medicuria_hr.staff WHERE id=? FOR UPDATE",staffId);
   if(person.isEmpty())throw new Violation("not_found");
   if(a.id().equals(person.getFirst().get("userRef")))throw new Violation("editor_must_be_independent");
   if("TERMINATED".equals(person.getFirst().get("status")))throw new Violation("invalid_transition");
   List<Map<String,Object>> g=db.rows("SELECT status,max_step FROM medicuria_hr.pay_grades WHERE id=?",r.gradeId());
   if(g.isEmpty()||!"APPROVED".equals(g.getFirst().get("status")))throw new Violation("invalid_field",List.of("gradeId"));
   if(r.step()>((Number)g.getFirst().get("maxStep")).intValue())throw new Violation("invalid_field",List.of("step"));
   if(!db.rows("SELECT 1 FROM medicuria_hr.staff_grade_assignments WHERE staff_id=? AND status='PROPOSED'",staffId).isEmpty())throw new Violation("duplicate_record");
   List<Map<String,Object>> cur=db.rows("SELECT id FROM medicuria_hr.staff_grade_assignments WHERE staff_id=? AND status='APPROVED'",staffId);
   UUID supersedes=cur.isEmpty()?null:(UUID)cur.getFirst().get("id");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.staff_grade_assignments(id,cell_id,facility_id,staff_id,grade_id,step,effective_from,reason,supersedes_id,status,requested_by,version) "+
    "VALUES (?,?,?,?,?,?,?,?,?,'PROPOSED',?,1)",id,a.cell(),a.facility(),staffId,r.gradeId(),r.step(),from,why,supersedes,a.id());
   db.audit(a,cmd,"GRADE_ASSIGNMENT",id,"PROPOSE",null,"PROPOSED",1,m("staffId",staffId.toString(),"gradeId",r.gradeId().toString(),"step",r.step(),"effectiveFrom",from.toString()));
   DecisionNotices.askOnceADay(db,a,DecisionNotices.GRADES_OF_PEOPLE,DecisionNotices.PAYROLL);
   return new Reply(201,assignment(id));
  });
 }
 /** Never decided by the person concerned, nor by the proposer unless pay_second_person_required was off (V1565). Refused when the person's grade changed since the proposal. */
 public Reply decideGradeAssignment(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.PAYROLL_APPROVE);
  if(d==null)throw new Violation("malformed_request");
  return db.command(a,cmd,"GRADE_ASSIGN_DECIDE|"+id,d,()->{
   List<Map<String,Object>> rows=db.rows("SELECT a.*,s.user_ref FROM medicuria_hr.staff_grade_assignments a JOIN medicuria_hr.staff s ON s.id=a.staff_id WHERE a.id=? FOR UPDATE OF a",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> g=rows.getFirst();
   if(((Number)g.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"PROPOSED".equals(g.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(g.get("userRef")))throw new Violation("approver_must_be_independent");
   boolean alone=HrLimits.alone(db,a,"staff_grade_assignments",g,g.get("requestedBy"),"approver_must_be_independent");
   String n=note(d.note(),!d.approve());
   String to=d.approve()?"APPROVED":"REJECTED";
   if(d.approve()){
    List<Map<String,Object>> prev=db.rows("SELECT id,version FROM medicuria_hr.staff_grade_assignments WHERE staff_id=? AND status='APPROVED' FOR UPDATE",g.get("staffId"));
    if(!prev.isEmpty()){
     Object pid=prev.getFirst().get("id");
     if(!pid.equals(g.get("supersedesId")))throw new Violation("invalid_transition",List.of("CURRENT_GRADE_CHANGED"));
     db.jdbc.update("UPDATE medicuria_hr.staff_grade_assignments SET status='SUPERSEDED',version=version+1 WHERE id=?",pid);
     db.audit(a,cmd,"GRADE_ASSIGNMENT",(UUID)pid,"SUPERSEDE","APPROVED","SUPERSEDED",((Number)prev.getFirst().get("version")).longValue()+1,m("by",id.toString()));
    }
   }
   db.jdbc.update("UPDATE medicuria_hr.staff_grade_assignments SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE id=?",to,a.id(),n,id);
   db.audit(a,cmd,"GRADE_ASSIGNMENT",id,d.approve()?"APPROVE":"REJECT","PROPOSED",to,d.expectedVersion()+1,alone?m("singlePerson",true):m());
   return new Reply(200,assignment(id));
  });
 }
}
