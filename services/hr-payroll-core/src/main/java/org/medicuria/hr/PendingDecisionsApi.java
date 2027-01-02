package org.medicuria.hr;

import java.time.Clock;
import java.util.*;
import org.medicuria.hr.domain.Domain.Actor;
import org.medicuria.hr.domain.Domain.ChangeKind;
import org.medicuria.hr.domain.Domain.Perm;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * GET /api/v1/hr/pending-decisions (contracts/openapi/medicuria-m24-hr-v1.yaml): the HR items waiting for a decision the caller may make,
 * read by the operations approvals inbox ("Waiting for you") with the caller's own HR token. Read-only, no state change.
 * Filtered by the caller's own permissions and the hospital's choice of who decides (DecisionRules), and never an item the caller asked
 * for, prepared or submitted (the same independence rules as TimeService.decideLeave, StaffRecordService.step and PayrollService.decide).
 * The pay of an approver, held out of the run that person approved (V1546), waits here for every other approver, never for its owner.
 * A caller who may decide none of these gets an empty list, not an error, so the combined inbox still answers.
 */
@RestController
public class PendingDecisionsApi {
 static final int LIMIT=100;
 private final Db db;private final Clock clock;
 public PendingDecisionsApi(Db db,Clock clock){this.db=db;this.clock=clock;}

 @GetMapping("/api/v1/hr/pending-decisions")
 public ResponseEntity<Map<String,Object>> pending(@AuthenticationPrincipal Jwt j){
  Actor a=Platform.actorFrom(j,clock.instant());
  return ResponseEntity.ok().header("Cache-Control","no-store").body(Map.of("items",items(a)));
 }

 /** Sign-in account of the asker, to their name for the inbox; empty when the account has no staff file or the file is confidential. */
 private static final String NAME_OF="(SELECT s.given_name||' '||s.family_name FROM medicuria_hr.staff s WHERE s.user_ref=%s LIMIT 1)";
 /** The recruitment records that wait for the hospital's decision: record kind, status that waits, kind shown in the inbox, and whether a refusal is drawn. */
 private record Waiting(String record,String status,String kind,boolean refusable){}
 private static final List<Waiting> RECRUITMENT=List.of(new Waiting("vacancies","SUBMITTED","VACANCY",true),new Waiting("establishment","PROPOSED","POSTS",false),
  new Waiting("workforce-plan","FINANCE","WORKFORCE_PLAN",true),new Waiting("offers","DRAFT","OFFER",false));

 /** Collects the waiting items the caller may decide, oldest first and at most LIMIT of each kind. The services check every rule again at the decision. */
 List<Map<String,Object>> items(Actor a){
  boolean recruits=a.has(Perm.RECRUITMENT_DECIDE)||a.has(Perm.STAFF_APPROVE),pay=a.has(Perm.PAYROLL_APPROVE);
  return db.scoped(a,()->{
   List<Map<String,Object>> out=new ArrayList<>();
   leave(a,out);   // also for a head of department, who holds no permission for it
   if(recruits&&DecisionRules.decidesRecruitment(db,a))recruitment(a,out);
   if(DecisionRules.decidesStaffChanges(db,a))changes(a,out);
   if(pay)payroll(a,out);
   payItems(a,out);
   return out;
  });
 }
 private static Map<String,Object> item(String kind,Object id,String title,Object requestedBy,Object requestedByName,Object since,Object version,String permission){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("source","M24");m.put("kind",kind);m.put("id",String.valueOf(id));m.put("title",title);m.put("requestedBy",String.valueOf(requestedBy));m.put("requestedByName",requestedByName);
  m.put("since",since);m.put("version",version);m.put("decidePermission",permission);
  return m;
 }
 /** Leave the caller may decide (settings head_leave_approver and staff_leave_approver); never one's own leave or request. */
 private void leave(Actor a,List<Map<String,Object>> out){
  var right=DecisionRules.leaveRight(db,a);
  if(right.none())return;
  Set<String> desks=new HashSet<>(right.desks().mine());if(right.director())desks.addAll(right.desks().withoutHead());
  for(var r:db.rows("SELECT l.id,l.staff_id,l.requested_by,"+NAME_OF.formatted("l.requested_by")+" AS asker,s.family_name AS who,t.code AS leave_type,l.from_date,l.to_date,l.days,l.created_at,l.version FROM medicuria_hr.leave_requests l "+
    "JOIN medicuria_hr.staff s ON s.id=l.staff_id JOIN medicuria_hr.leave_types t ON t.id=l.leave_type_id "+
    "WHERE l.status='SUBMITTED' AND l.requested_by<>? AND s.user_ref IS DISTINCT FROM ? AND CASE WHEN l.staff_id::text=ANY(?) THEN ? ELSE ? OR s.department_id::text=ANY(?) END ORDER BY l.created_at,l.id LIMIT ?",
    a.id(),a.id(),right.posts().keySet().toArray(new String[0]),right.heads(),right.all(),desks.toArray(new String[0]),LIMIT)){
   String post=right.posts().get(r.get("staffId").toString());
   Map<String,Object> m=item("LEAVE",r.get("id"),r.get("leaveType")+" "+r.get("fromDate")+" – "+r.get("toDate"),r.get("requestedBy"),r.get("asker"),r.get("createdAt"),r.get("version"),
    right.all()?Perm.LEAVE_DECIDE:a.has(Perm.DEPARTMENT_HEAD_MANAGE)?Perm.DEPARTMENT_HEAD_MANAGE:null);   // null: decided as head of the department
   m.put("who",r.get("who"));m.put("days",r.get("days"));m.put("post",post);
   out.add(m);
  }
 }
 /** Vacancies, posts, the staffing plan and offers. An offer names no candidate, and is left out for a person who may not read private matters. */
 private void recruitment(Actor a,List<Map<String,Object>> out){
  String permission=a.has(Perm.RECRUITMENT_DECIDE)?Perm.RECRUITMENT_DECIDE:Perm.STAFF_APPROVE;
  for(Waiting w:RECRUITMENT){
   if(w.record().equals("offers")&&!a.readsPrivate())continue;
   for(var r:db.rows("SELECT r.id,r.fields,r.requested_by,"+NAME_OF.formatted("r.requested_by")+" AS asker,r.created_at,r.version FROM medicuria_hr.staff_records r "+
     "WHERE r.kind=? AND r.status=? AND r.requested_by<>? ORDER BY r.created_at,r.id LIMIT ?",w.record(),w.status(),a.id(),LIMIT)){
    @SuppressWarnings("unchecked") Map<String,Object> f=(Map<String,Object>)r.get("fields");
    Map<String,Object> m=item(w.kind(),r.get("id"),title(f),r.get("requestedBy"),r.get("asker"),r.get("createdAt"),r.get("version"),permission);
    m.put("who",f.getOrDefault("dept",null));m.put("record",w.record());m.put("refusable",w.refusable());m.put("reason",f.getOrDefault("why",f.get("reason")));
    m.put("amount",amount(a,f));
    out.add(m);
   }
  }
  for(var r:db.rows("SELECT h.id,h.planned_headcount,h.reason,h.proposed_by,"+NAME_OF.formatted("h.proposed_by")+" AS asker,h.proposed_at,h.version,p.title,d.name AS department FROM medicuria_hr.position_headcount_plans h "+
    "JOIN medicuria_hr.positions p ON p.id=h.position_id JOIN medicuria_hr.departments d ON d.id=p.department_id WHERE h.status='PROPOSED' AND (h.proposed_by<>? OR h.single_person_allowed) ORDER BY h.proposed_at,h.id LIMIT ?",a.id(),LIMIT)){
   Map<String,Object> m=item("HEADCOUNT",r.get("id"),r.get("title")+" × "+r.get("plannedHeadcount"),r.get("proposedBy"),r.get("asker"),r.get("proposedAt"),r.get("version"),permission);
   m.put("who",r.get("department"));m.put("refusable",true);m.put("reason",r.get("reason"));
   out.add(m);
  }
 }
 /** The person's own words of the request: the post, and how many. Never the name of a candidate. */
 private static String title(Map<String,Object> f){return f.get("job")+(f.get("count")==null?"":" × "+f.get("count"));}
 /** The yearly cost of a plan, or the pay of an offer, only for a person who may read pay. */
 private static Object amount(Actor a,Map<String,Object> f){
  if(f.get("cost")!=null)return f.get("cost");
  return a.readsPay()?f.get("base"):null;
 }
 /** The dated changes of a staff file, by the kind shown in the inbox. */
 static final Map<String,String> STAFF_CHANGES=Map.of("ACTIVATE","STAFF_START","SUSPEND","STAFF_SUSPENSION","REINSTATE","STAFF_RETURN","TRANSFER","STAFF_TRANSFER","TERMINATE","STAFF_LEAVING","REHIRE","STAFF_REHIRE");
 /** The changes that wait. The same three rules as StaffService.decideChange and LeavingService.decide: a leader the hospital picked, not one's own request (unless the hospital chose one person, V1563), not one's own file. */
 private void changes(Actor a,List<Map<String,Object>> out){
  for(var r:db.rows("SELECT c.id,c.kind,s.given_name||' '||s.family_name AS who,p.title AS post,c.effective_date,c.reason,c.requested_by,"+NAME_OF.formatted("c.requested_by")+" AS asker,c.created_at,c.version "+CHANGE_FROM+
    "WHERE c.status='REQUESTED' AND (c.requested_by<>? OR (c.single_person_allowed AND c.kind<>'TERMINATE' AND medicuria_hr.one_person_may_decide(c.staff_id))) AND NOT medicuria_hr.leaving_is_own(c.staff_id) ORDER BY c.created_at,c.id LIMIT ?",a.id(),LIMIT)){
   Map<String,Object> m=item(STAFF_CHANGES.get(r.get("kind")),r.get("id"),changeTitle(r),r.get("requestedBy"),r.get("asker"),r.get("createdAt"),r.get("version"),
    a.has(Perm.STAFF_APPROVE)?Perm.STAFF_APPROVE:null);   // null: decided as another picked leader, or as stand-in
   m.put("who",r.get("who"));m.put("reason",r.get("reason"));   // private, and shown to the person who must decide it
   out.add(m);
  }
 }
 /** The post is the new one of a transfer. */
 private static final String CHANGE_FROM="FROM medicuria_hr.staff_changes c JOIN medicuria_hr.staff s ON s.id=c.staff_id LEFT JOIN medicuria_hr.positions p ON p.id=coalesce(c.to_position_id,s.position_id) "+
  "LEFT JOIN medicuria_hr.leaving_cases x ON x.change_id=c.id ";
 /** What changes, for whom, in which post and from which day. */
 private static String changeTitle(Map<String,Object> r){
  return DecisionNotices.CHANGE.get(ChangeKind.valueOf((String)r.get("kind"))).en()+": "+r.get("who")+(r.get("post")==null?"":", "+r.get("post"))+" · "+r.get("effectiveDate");
 }
 private void payroll(Actor a,List<Map<String,Object>> out){
  // A 3-step run that the accountant has not checked yet cannot be approved, and the checker is not the approver, so neither is offered here
  for(var r:db.rows("SELECT r.id,r.run_no,r.period_id,r.submitted_at,r.version,r.prepared_by,"+NAME_OF.formatted("r.prepared_by")+" AS asker,r.total_net,r.currency FROM medicuria_hr.payroll_runs r "+
    "WHERE r.status='SUBMITTED' AND r.prepared_by<>? AND (r.submitted_by IS NULL OR r.submitted_by<>?) AND r.checked_by IS DISTINCT FROM ? AND (r.approval_steps IS DISTINCT FROM 3 OR r.checked_by IS NOT NULL) "+
    "ORDER BY r.submitted_at NULLS LAST,r.id LIMIT ?",a.id(),a.id(),a.id(),LIMIT)){
   Map<String,Object> m=item("PAYROLL_RUN",r.get("id"),"Payroll run "+r.get("runNo"),r.get("preparedBy"),r.get("asker"),r.get("submittedAt"),r.get("version"),Perm.PAYROLL_APPROVE);
   m.put("periodId",String.valueOf(r.get("periodId")));m.put("amount",r.get("totalNet"));m.put("currency",r.get("currency"));
   // true: the approval needs notPaidHere=true, so the form asks "none of these lines is my pay"
   m.put("ownPayUnknown",PayrollService.ownPayUnknown(db,a,(UUID)r.get("id")));
   out.add(m);
  }
  // Same people as PayrollService.approveHeldPay. The title names the run, not the person: the file may be confidential.
  for(var r:db.rows("SELECT r.id,r.run_no,r.period_id,r.approved_by,"+NAME_OF.formatted("r.approved_by")+" AS asker,r.approved_at,r.version FROM medicuria_hr.payroll_runs r "+
    "WHERE r.status='APPROVED' AND r.held_staff_id IS NOT NULL AND r.held_approved_by IS NULL AND r.approved_by<>? AND r.prepared_by<>? "+
    "AND (r.submitted_by IS NULL OR r.submitted_by<>?) AND NOT medicuria_hr.leaving_is_own(r.held_staff_id) ORDER BY r.approved_at,r.id LIMIT ?",a.id(),a.id(),a.id(),LIMIT)){
   Map<String,Object> m=item("PAYROLL_HELD_PAY",r.get("id"),"Held pay "+r.get("runNo"),r.get("approvedBy"),r.get("asker"),r.get("approvedAt"),r.get("version"),Perm.PAYROLL_APPROVE);
   m.put("periodId",String.valueOf(r.get("periodId")));
   out.add(m);
  }
 }

 /**
  * One kind of pay decision that the payroll desk prepares and another person decides. Without them here, a salary advance waited on the payroll page
  * while the director's home said that nothing waits. `title`, `who`, `amount`, `currency` and `reason` are SQL on the row x; `waits` is the same rule as
  * the service that decides it, which checks it again.
  */
 private record PayItem(String kind,String permission,String table,String waiting,String waits,String maker,String title,String who,String amount,String currency,String reason,String at,String by,String refused,String decided,String note){}
 private static final String STAFF_OF="(SELECT s.given_name||' '||s.family_name FROM medicuria_hr.staff s WHERE s.id=x.staff_id)";
 /** The currency a person is paid in, as TypedPay.ofStaff: the contract in force first, then the latest one. */
 private static final String PAID_IN="(SELECT c.currency FROM medicuria_hr.contracts c WHERE c.staff_id=x.staff_id ORDER BY (c.status='ACTIVE') DESC,c.contract_version DESC LIMIT 1)";
 private static final String HOSPITAL_CURRENCY="(SELECT p.currency FROM medicuria_hr.pay_periods p ORDER BY p.period_start DESC LIMIT 1)";
 private static final String NOT_MINE="NOT medicuria_hr.leaving_is_own(x.staff_id)";
 /** The maker decides alone only when the row was stamped so and it does not concern the maker (V1565). */
 private static String maker(String column,String table){return "(x."+column+"<>medicuria_hr.session_actor() OR (x.single_person_allowed AND medicuria_hr.alone_refused('"+table+"',to_jsonb(x)) IS NULL))";}
 private static final List<PayItem> PAY_ITEMS=List.of(
  new PayItem("PAY_CHANGE",Perm.PAYROLL_APPROVE,"pay_adjustments","REQUESTED","x.requested_by<>medicuria_hr.session_actor() AND "+NOT_MINE+" AND EXISTS(SELECT 1 FROM medicuria_hr.pay_periods p WHERE p.id=x.period_id AND p.status='OPEN')",
   "requested_by","'Pay change: '||x.kind||coalesce(' every month until '||to_char(x.repeat_until,'YYYY-MM'),'')||' · '||coalesce("+STAFF_OF+",'—')",STAFF_OF,"x.amount","(SELECT p.currency FROM medicuria_hr.pay_periods p WHERE p.id=x.period_id)","x.reason","x.approved_at","x.approved_by","x.status='REJECTED'","true","NULL::text"),
  new PayItem("PAY_ADVANCE",Perm.PAYROLL_APPROVE,"pay_advances","REQUESTED","x.requested_by<>medicuria_hr.session_actor() AND "+NOT_MINE,
   "requested_by","'Advance or deduction: '||x.kind||' · '||coalesce("+STAFF_OF+",'—')",STAFF_OF,"x.total_amount",PAID_IN,"x.reason","x.decided_at","x.decided_by","x.status='REJECTED'","true","x.decision_note"),
  // V1591 keeps who sent a settlement back, at the check or at the approval; one sent back earlier has no name and is not in the register.
  new PayItem("FINAL_SETTLEMENT",Perm.PAYROLL_APPROVE,"final_settlements","CHECKED","x.entered_by<>medicuria_hr.session_actor() AND x.checked_by IS DISTINCT FROM medicuria_hr.session_actor() AND "+NOT_MINE,
   "entered_by","'Final settlement: '||coalesce("+STAFF_OF+",'—')||' · '||x.last_day",STAFF_OF,"x.total_before_tax",PAID_IN,"x.correction_reason","coalesce(x.approved_at,x.sent_back_at)","coalesce(x.approved_by,x.sent_back_by)","x.sent_back_by IS NOT NULL","true","x.decision_note"),
  new PayItem("PAY_GRADE",Perm.PAYROLL_APPROVE,"pay_grades","PROPOSED",maker("requested_by","pay_grades"),
   "requested_by","'Salary grade: '||x.code","NULL::text","x.base_amount",HOSPITAL_CURRENCY,"x.reason","x.decided_at","x.decided_by","x.status='REJECTED'","true","x.decision_note"),
  new PayItem("GRADE_ASSIGNMENT",Perm.PAYROLL_APPROVE,"staff_grade_assignments","PROPOSED",NOT_MINE+" AND "+maker("requested_by","staff_grade_assignments"),
   "requested_by","'Grade of a person: '||coalesce("+STAFF_OF+",'—')||' · '||(SELECT g.code FROM medicuria_hr.pay_grades g WHERE g.id=x.grade_id)||' / '||x.step",STAFF_OF,
   "(SELECT g.base_amount+g.step_amount*x.step FROM medicuria_hr.pay_grades g WHERE g.id=x.grade_id)",PAID_IN,"x.reason","x.decided_at","x.decided_by","x.status='REJECTED'","true","x.decision_note"),
  // A file format the bank must test first cannot be approved before it was: it is offered once it was tested.
  new PayItem("BANK_LAYOUT",Perm.PAYROLL_APPROVE,"bank_file_layouts","PROPOSED","(x.tested_with_bank OR NOT x.requires_bank_test) AND "+maker("requested_by","bank_file_layouts"),
   "requested_by","'Bank file format: '||x.bank_name","NULL::text","NULL::numeric","NULL::text","NULL::text","x.decided_at","x.decided_by","x.status='REJECTED'","true","x.decision_note"),
  // A retired type or rate carries the decision of whoever retired it, which is another decision than the approval.
  new PayItem("ALLOWANCE_TYPE",Perm.RULES_APPROVE,"allowance_types","PROPOSED",maker("proposed_by","allowance_types"),
   "proposed_by","'Allowance: '||x.code","NULL::text","x.usual_amount",HOSPITAL_CURRENCY,"x.reason","x.decided_at","x.decided_by","x.status='REJECTED'","x.status<>'RETIRED'","x.decision_note"),
  new PayItem("OVERTIME_RATE",Perm.RULES_APPROVE,"overtime_rates","PROPOSED",maker("proposed_by","overtime_rates"),
   "proposed_by","'Overtime rate: '||x.code||' +'||trim_scale(x.extra_percent)||' %'","NULL::text","NULL::numeric","NULL::text","x.reason","x.decided_at","x.decided_by","x.status='REJECTED'","x.status<>'RETIRED'","x.decision_note"));
 private void payItems(Actor a,List<Map<String,Object>> out){
  for(PayItem p:PAY_ITEMS){
   if(!a.has(p.permission()))continue;
   for(var r:db.rows("SELECT x.id,"+p.title()+" AS title,"+p.who()+" AS who,x."+p.maker()+" AS maker,"+NAME_OF.formatted("x."+p.maker())+" AS asker,x.created_at,x.version,"+
     p.amount()+" AS amount,"+p.currency()+" AS currency,"+p.reason()+" AS reason FROM medicuria_hr."+p.table()+" x WHERE x.status=? AND "+p.waits()+" ORDER BY x.created_at,x.id LIMIT ?",p.waiting(),LIMIT)){
    Map<String,Object> m=item(p.kind(),r.get("id"),(String)r.get("title"),r.get("maker"),r.get("asker"),r.get("createdAt"),r.get("version"),p.permission());
    m.put("who",r.get("who"));m.put("amount",r.get("amount"));m.put("currency",r.get("currency"));m.put("reason",r.get("reason"));
    out.add(m);
   }
  }
 }

 /**
  * GET /api/v1/hr/decisions/mine?from&to: the HR decisions the caller made in [from,to) (leave, payroll runs, pay changes, advances, settlements, grades, posts,
  * vacancies, staffing plans and offers), for the director's register of decisions. Read-only; only the caller's own decisions, so no extra permission is needed.
  */
 @GetMapping("/api/v1/hr/decisions/mine")
 public ResponseEntity<Map<String,Object>> mine(@RequestParam java.time.Instant from,@RequestParam java.time.Instant to,@AuthenticationPrincipal Jwt j){
  Actor a=Platform.actorFrom(j,clock.instant());
  if(!to.isAfter(from))return ResponseEntity.badRequest().body(Map.of("error","invalid_range"));
  return ResponseEntity.ok().header("Cache-Control","no-store").body(Map.of("items",decided(a,from,to)));
 }
 List<Map<String,Object>> decided(Actor a,java.time.Instant from,java.time.Instant to){
  java.sql.Timestamp f=java.sql.Timestamp.from(from),t=java.sql.Timestamp.from(to);
  return db.scoped(a,()->{
   List<Map<String,Object>> l=new ArrayList<>();
   for(var r:db.rows("SELECT l.id,t.code AS leave_type,l.from_date,l.to_date,l.days,l.status,l.decided_at,l.decision_note,l.requested_by,"+NAME_OF.formatted("l.requested_by")+" AS asker FROM medicuria_hr.leave_requests l JOIN medicuria_hr.leave_types t ON t.id=l.leave_type_id "+
     "WHERE l.decided_by=? AND l.decided_at>=? AND l.decided_at<? ORDER BY l.decided_at LIMIT 500",a.id(),f,t)){
    var x=row("LEAVE",r,r.get("leaveType")+" "+r.get("fromDate")+" – "+r.get("toDate"),"REJECTED".equals(r.get("status"))?"REJECTED":"APPROVED",r.get("decidedAt"),r.get("requestedBy"));x.put("days",r.get("days"));l.add(x);
   }
   for(var r:db.rows("SELECT r.id,r.run_no,r.status,r.approved_at,r.decision_note,r.prepared_by,"+NAME_OF.formatted("r.prepared_by")+" AS asker,r.total_net,r.currency FROM medicuria_hr.payroll_runs r WHERE r.approved_by=? AND r.approved_at>=? AND r.approved_at<? ORDER BY r.approved_at LIMIT 500",a.id(),f,t)){
    var x=row("PAYROLL_RUN",r,"Payroll run "+r.get("runNo"),"REJECTED".equals(r.get("status"))?"REJECTED":"APPROVED",r.get("approvedAt"),r.get("preparedBy"));
    x.put("amount",r.get("totalNet"));x.put("currency",r.get("currency"));l.add(x);
   }
   for(var r:db.rows("SELECT r.id,r.run_no,r.held_approved_at,r.approved_by,"+NAME_OF.formatted("r.approved_by")+" AS asker FROM medicuria_hr.payroll_runs r WHERE r.held_approved_by=? AND r.held_approved_at>=? AND r.held_approved_at<? ORDER BY r.held_approved_at LIMIT 500",a.id(),f,t))
    l.add(row("PAYROLL_HELD_PAY",r,"Held pay "+r.get("runNo"),"APPROVED",r.get("heldApprovedAt"),r.get("approvedBy")));
   for(var r:db.rows("SELECT h.id,h.planned_headcount,h.status,h.decided_at,h.decision_note,h.reason,h.proposed_by,"+NAME_OF.formatted("h.proposed_by")+" AS asker,p.title FROM medicuria_hr.position_headcount_plans h JOIN medicuria_hr.positions p ON p.id=h.position_id "+
     "WHERE h.decided_by=? AND h.decided_at>=? AND h.decided_at<? ORDER BY h.decided_at LIMIT 500",a.id(),f,t)){
    var x=row("HEADCOUNT",r,r.get("title")+" × "+r.get("plannedHeadcount"),"REFUSED".equals(r.get("status"))?"REJECTED":"APPROVED",r.get("decidedAt"),r.get("proposedBy"));x.put("reason",r.get("reason"));l.add(x);
   }
   // An approved leaving that was cancelled later is REJECTED on the change, but this person had approved it.
   for(var r:db.rows("SELECT c.id,c.kind,s.given_name||' '||s.family_name AS who,p.title AS post,c.effective_date,(c.status='REJECTED' AND x.status IS DISTINCT FROM 'CANCELLED') AS refused,c.decided_at,c.requested_by,"+NAME_OF.formatted("c.requested_by")+" AS asker "+CHANGE_FROM+
     "WHERE c.decided_by=? AND c.decided_at>=? AND c.decided_at<? ORDER BY c.decided_at LIMIT 500",a.id(),f,t))
    l.add(row(STAFF_CHANGES.get(r.get("kind")),r,changeTitle(r),Boolean.TRUE.equals(r.get("refused"))?"REJECTED":"APPROVED",r.get("decidedAt"),r.get("requestedBy")));
   for(PayItem p:PAY_ITEMS)for(var r:db.rows("SELECT x.id,"+p.title()+" AS title,x."+p.maker()+" AS maker,"+NAME_OF.formatted("x."+p.maker())+" AS asker,("+p.refused()+") AS refused,"+p.at()+" AS at,"+
     p.note()+" AS decision_note,"+p.amount()+" AS amount,"+p.currency()+" AS currency,"+p.reason()+" AS reason FROM medicuria_hr."+p.table()+" x WHERE "+p.by()+"=? AND "+p.at()+">=? AND "+p.at()+"<? AND "+p.decided()+
     " ORDER BY "+p.at()+" LIMIT 500",a.id(),f,t)){
    var x=row(p.kind(),r,(String)r.get("title"),Boolean.TRUE.equals(r.get("refused"))?"REJECTED":"APPROVED",r.get("at"),r.get("maker"));
    x.put("amount",r.get("amount"));x.put("currency",r.get("currency"));x.put("reason",r.get("reason"));l.add(x);
   }
   // From the audit trail: a later step (an offer sent, a vacancy closed) replaces the last action on the record itself, and its note with it
   for(Waiting w:RECRUITMENT)for(var r:db.rows("SELECT r.id,r.fields,r.requested_by,"+NAME_OF.formatted("r.requested_by")+" AS asker,e.action,e.occurred_at,CASE WHEN r.last_actor=e.actor_id AND upper(r.last_action)=e.action THEN r.last_note END AS decision_note "+
     "FROM medicuria_hr.audit_events e JOIN medicuria_hr.staff_records r ON r.id=e.aggregate_id WHERE e.aggregate_type='STAFFRECORD' AND e.action IN ('APPROVE','REJECT') AND e.actor_id=? AND e.occurred_at>=? AND e.occurred_at<? AND r.kind=? "+
     "ORDER BY e.occurred_at LIMIT 500",a.id(),f,t,w.record())){
    @SuppressWarnings("unchecked") Map<String,Object> v=(Map<String,Object>)r.get("fields");
    var x=row(w.kind(),r,title(v),"REJECT".equals(r.get("action"))?"REJECTED":"APPROVED",r.get("occurredAt"),r.get("requestedBy"));
    x.put("record",w.record());x.put("reason",v.getOrDefault("why",v.get("reason")));x.put("amount",amount(a,v));l.add(x);
   }
   return l;
  });
 }
 /** One line of the register: what was decided, when, who asked and the words given with the decision. */
 private static Map<String,Object> row(String kind,Map<String,Object> r,String title,Object decision,Object at,Object requestedBy){
  Map<String,Object> m=new LinkedHashMap<>();m.put("source","M24");m.put("kind",kind);m.put("id",String.valueOf(r.get("id")));m.put("title",title);
  m.put("decision",String.valueOf(decision));m.put("decidedAt",String.valueOf(at));
  m.put("requestedBy",String.valueOf(requestedBy));m.put("requestedByName",r.get("asker"));m.put("note",r.get("decisionNote"));return m;
 }
}
