package org.medicuria.hr;

import static org.medicuria.hr.Db.m;

import java.sql.Date;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.*;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain;
import org.medicuria.hr.domain.Domain.*;
import org.springframework.stereotype.Service;

/**
 * Who leads each department (head, V1520; assistant, V1538) and what that post allows. Being head or assistant is a relationship to one
 * department, never a permission: it opens the roster of that department only, and nothing in it changes anybody's access rights.
 * The rules about oneself (own appointment, own roster, own swap) are fixed; everything else is a hospital setting.
 */
@Service
public class DepartmentService {
 private final Db db;
 public DepartmentService(Db db){this.db=db;}

 /** The two posts share one procedure; only the table and the names differ. */
 enum Post{
  HEAD("department_head_changes","head_staff_id","DEPARTMENT_HEAD"),ASSISTANT("department_assistant_changes","assistant_staff_id","DEPARTMENT_ASSISTANT");
  final String table,column,audit;
  Post(String table,String column,String audit){this.table="medicuria_hr."+table;this.column=column;this.audit=audit;}
  /** invalid_department_head or invalid_department_assistant */ String invalid(){return "invalid_"+audit.toLowerCase(Locale.ROOT);}
  /** department_head_exists or department_assistant_exists */ String exists(){return audit.toLowerCase(Locale.ROOT)+"_exists";}
  Post other(){return this==HEAD?ASSISTANT:HEAD;}
 }
 public record AssistantChange(UUID assistantStaffId,String reason){}
 public record AssistantEnd(String reason){}

 // ---------------------------------------------------------------- what the relationship allows (used by TimeService inside its own transaction)
 private static LocalDate today(Db db){return LocalDate.ofInstant(db.clock.instant(),db.zone());}
 /** One row per department of the facility: who holds each post today and whether that is the given person. */
 static List<Map<String,Object>> leads(Db db,UUID person){
  return db.rows("SELECT * FROM medicuria_hr.department_leads(?,?) ORDER BY name,code",person,Date.valueOf(today(db)));
 }
 private static boolean yes(Map<String,Object> row,String key){return Boolean.TRUE.equals(row.get(key));}
 private static boolean on(Db db,String setting){return FacilitySettings.number(FacilitySettings.current(db),setting)==1;}
 /** The assistant stands in while the head is on approved leave, marked absent or suspended. A department without any head has nobody to stand in for. */
 private static boolean acting(Db db,Map<String,Object> d){
  return yes(d,"assistantIsActor")&&d.get("headStaffId")!=null&&yes(d,"headAway")&&on(db,"department_assistant_acts_for_head");
 }
 private static Optional<Map<String,Object>> of(List<Map<String,Object>> leads,Object department){
  return leads.stream().filter(d->String.valueOf(d.get("departmentId")).equals(String.valueOf(department))).findFirst();
 }
 /** In what capacity the caller may prepare this department's roster: head, acting head, or assistant when the hospital allows it. Empty: none. */
 private static Optional<String> capacityIn(Db db,Map<String,Object> d){
  if(yes(d,"headIsActor"))return Optional.of("HEAD");
  if(acting(db,d))return Optional.of("ACTING_HEAD");
  if(yes(d,"assistantIsActor")&&on(db,"department_assistant_prepares_roster"))return Optional.of("ASSISTANT");
  return Optional.empty();
 }
 /** In which capacity the caller may prepare this department's roster: HR (hospital-wide permission), HEAD, ACTING_HEAD or ASSISTANT; refused otherwise. */
 static String requirePreparer(Db db,Actor a,Object department){
  if(a.has(Perm.ROSTER_MANAGE))return "HR";
  return of(leads(db,a.id()),department).flatMap(d->capacityIn(db,d)).orElseThrow(()->new Violation("permission_denied"));
 }
 /** Departments the caller is head or assistant of. Empty for everybody else. */
 static List<UUID> led(Db db,Actor a){
  return leads(db,a.id()).stream().filter(d->yes(d,"headIsActor")||yes(d,"assistantIsActor")).map(d->(UUID)d.get("departmentId")).toList();
 }
 /** Hospital-wide roster reading, or the caller's own post in that department. */
 static void requireRosterReader(Db db,Actor a,Object department){
  if(!a.has(Perm.ROSTER_READ)&&led(db,a).stream().noneMatch(x->x.toString().equals(String.valueOf(department))))throw new Violation("permission_denied");
 }
 /** The setting department_roster_approver: DIRECTOR is the holder of m24:department_head_manage (the hospital director and the acting director). */
 static boolean approves(Db db,Actor a){
  return switch(FacilitySettings.text(FacilitySettings.current(db),"department_roster_approver")){
   case "REVIEWER"->a.has(Perm.ROSTER_REVIEW);
   case "EITHER"->a.has(Perm.ROSTER_REVIEW)||a.has(Perm.DEPARTMENT_HEAD_MANAGE);
   default->a.has(Perm.DEPARTMENT_HEAD_MANAGE);
  };
 }
 static void requireApprover(Db db,Actor a){
  // the detail tells a refused reviewer who the hospital has chosen
  if(!approves(db,a))throw new Violation("permission_denied",List.of("ROSTER_APPROVER_"+FacilitySettings.text(FacilitySettings.current(db),"department_roster_approver")));
 }
 /** Everybody who opened, filled, changed or submitted the roster, from the audit trail (the database repeats this check, V1538). */
 static boolean prepared(Db db,Actor a,UUID roster){
  return !db.rows("SELECT 1 AS x FROM medicuria_hr.rosters r WHERE r.id=? AND (r.created_by=? OR r.submitted_by=?) "+
   "UNION ALL SELECT 1 FROM medicuria_hr.audit_events e WHERE e.aggregate_type='ROSTER' AND e.aggregate_id=? AND e.actor_id=? "+
   "AND e.action IN ('CREATE','REVISE','ADD_SHIFT','COPY_LAST_WEEK','REMOVE_SHIFT','SUBMIT') LIMIT 1",roster,a.id(),a.id(),roster,a.id()).isEmpty();
 }
 static void requireAssistantIfAsked(Db db,Actor a,Object department){
  if(on(db,"department_roster_needs_assistant")&&!of(leads(db,a.id()),department).map(d->yes(d,"assistantActive")).orElse(false))throw new Violation("assistant_required");
 }
 /** Swaps are decided by a roster reviewer, by whoever approves rosters, or by the head (or the assistant standing in) once the roster is published. True when it is the head deciding. */
 static boolean requireSwapDecider(Db db,Actor a,Map<String,Object> roster){
  if(a.has(Perm.ROSTER_REVIEW)||approves(db,a))return false;
  boolean head=of(leads(db,a.id()),roster.get("departmentId")).map(d->yes(d,"headIsActor")||acting(db,d)).orElse(false);
  if(!head||!"PUBLISHED".equals(roster.get("status"))||!on(db,"department_head_decides_swaps"))throw new Violation("permission_denied");
  return true;
 }
 /** Is one of these staff records the caller's own? Used to refuse decisions about oneself. */
 static boolean isSelf(Db db,Object... staff){
  Set<String> mine=new HashSet<>();
  for(var s:db.rows("SELECT id FROM medicuria_hr.self_staff()"))mine.add(String.valueOf(s.get("id")));
  return Arrays.stream(staff).anyMatch(x->x!=null&&mine.contains(x.toString()));
 }
 /** The staff who hold a post today (staff id to HEAD or ASSISTANT); head wins when somebody holds one of each in two departments. */
 static Map<String,String> posts(Db db,Actor a){
  Map<String,String> out=new HashMap<>();
  for(var d:leads(db,a.id())){
   if(yes(d,"closed"))continue;
   if(d.get("headStaffId")!=null)out.put(d.get("headStaffId").toString(),"HEAD");
   if(d.get("assistantStaffId")!=null)out.putIfAbsent(d.get("assistantStaffId").toString(),"ASSISTANT");
  }
  return out;
 }
 /**
  * For the leave of ordinary staff: the departments whose leave the caller decides as head (or as the assistant standing in), and the
  * departments where nobody can do that today (no head, or the head is away and no assistant stands in). Closed departments count as the second.
  */
 record LeaveDesks(Set<String> mine,Set<String> withoutHead){}
 static LeaveDesks leaveDesks(Db db,Actor a){
  Set<String> mine=new HashSet<>(),without=new HashSet<>();boolean actsFor=on(db,"department_assistant_acts_for_head");
  for(var d:leads(db,a.id())){
   String id=d.get("departmentId").toString();
   if(yes(d,"headIsActor")||acting(db,d))mine.add(id);
   if(yes(d,"closed")||d.get("headStaffId")==null||yes(d,"headAway")&&!(actsFor&&yes(d,"assistantActive")))without.add(id);
  }
  return new LeaveDesks(mine,without);
 }
 /** The sign-in of whoever leads the department today, to tell them a request waits. Empty: no head with a sign-in that can be seen here. */
 static Optional<UUID> leadAccount(Db db,Object department){
  var d=of(leads(db,null),department).orElse(null);
  if(d==null||yes(d,"closed")||d.get("headStaffId")==null)return Optional.empty();
  Object person=!yes(d,"headAway")?d.get("headStaffId"):yes(d,"assistantActive")&&on(db,"department_assistant_acts_for_head")?d.get("assistantStaffId"):null;
  if(person==null)return Optional.empty();
  return db.rows("SELECT user_ref FROM medicuria_hr.staff WHERE id=? AND user_ref IS NOT NULL",person).stream().findFirst().map(x->(UUID)x.get("userRef"));
 }
 static boolean inDepartment(Db db,Object staff,Object department){
  return !db.rows("SELECT 1 AS x FROM medicuria_hr.staff WHERE id=? AND department_id=?",staff,department).isEmpty();
 }

 // ---------------------------------------------------------------- naming, replacing and ending
 /** Head of department: called by StaffService so the existing routes keep their shape. */
 Reply nameHead(Actor a,UUID cmd,UUID department,StaffService.HeadChange r){
  a.require(Perm.DEPARTMENT_HEAD_MANAGE);
  return db.command(a,cmd,"DEPT_HEAD|"+department,r,()->new Reply(201,name(a,cmd,Post.HEAD,department,r==null?null:r.headStaffId(),r==null?null:r.reason(),false,false)));
 }
 /** Names an assistant of a department, at once or as a proposal for a second person when the hospital asks for one. Needs m24:department_head_manage. */
 public Reply nameAssistant(Actor a,UUID cmd,UUID department,AssistantChange r){
  a.require(Perm.DEPARTMENT_HEAD_MANAGE);
  return db.command(a,cmd,"DEPT_ASSISTANT|"+department,r,()->new Reply(201,name(a,cmd,Post.ASSISTANT,department,r==null?null:r.assistantStaffId(),r==null?null:r.reason(),false,false)));
 }
 /** The assistant leaves the post. The reason is required; with the two-person setting a different person confirms it. */
 public Reply endAssistant(Actor a,UUID cmd,UUID department,AssistantEnd r){
  a.require(Perm.DEPARTMENT_HEAD_MANAGE);
  return db.command(a,cmd,"DEPT_ASSISTANT_END|"+department,r,()->{
   String reason=reason(Post.ASSISTANT,r==null?null:r.reason());
   if(reason==null)throw new Violation("reason_required");
   lock(department);
   Object now=holder(a,Post.ASSISTANT,department);
   if(now==null)throw new Violation("invalid_transition",List.of("NO_ASSISTANT"));
   refuseSecondOpenChange(Post.ASSISTANT,department);
   return new Reply(201,insert(a,cmd,Post.ASSISTANT,department,(UUID)now,"END",reason,on(db,"department_head_two_person"),false));
  });
 }
 private static String reason(Post p,String raw){
  if(raw==null||raw.isBlank())return null;
  if(raw.strip().length()>300)throw new Violation(p.invalid(),List.of("REASON_TOO_LONG"));
  return raw.strip();
 }
 /** One change at a time per department, whichever post it concerns. */
 private void lock(UUID department){
  List<Map<String,Object>> d=db.rows("SELECT closed FROM medicuria_hr.departments WHERE id=? FOR UPDATE",department);
  if(d.isEmpty())throw new Violation("not_found");
  if(yes(d.getFirst(),"closed"))throw new Violation("invalid_transition",List.of("DEPARTMENT_CLOSED"));
 }
 Object holder(Actor a,Post p,UUID department){
  return of(leads(db,a.id()),department).map(d->d.get(p==Post.HEAD?"headStaffId":"assistantStaffId")).orElse(null);
 }
 private void refuseSecondOpenChange(Post p,UUID department){
  if(!db.rows("SELECT 1 AS x FROM "+p.table+" WHERE department_id=? AND status='PROPOSED'",department).isEmpty())throw new Violation("duplicate_record",List.of("CHANGE_WAITING"));
 }
 /** The person must be staff of this department and not hold the other post. ONBOARDING is accepted only while registering a new person. */
 private void checkPerson(Actor a,Post p,UUID department,UUID person,boolean registering){
  List<Map<String,Object>> s=db.rows("SELECT status,department_id FROM medicuria_hr.staff WHERE id=?",person);
  if(s.isEmpty()||!("ACTIVE".equals(s.getFirst().get("status"))||registering&&"ONBOARDING".equals(s.getFirst().get("status"))))
   throw new Violation(p.invalid(),List.of(p.name()+"_NOT_ACTIVE_STAFF"));
  if(!department.equals(s.getFirst().get("departmentId")))throw new Violation(p.invalid(),List.of(p.name()+"_NOT_IN_DEPARTMENT"));
  if(person.equals(holder(a,p.other(),department)))throw new Violation(p.invalid(),List.of("ALREADY_"+p.other().name()));
 }
 /** Inside a command: names a person. {@code requestOnly}: the caller may not name anybody, so a holder of m24:department_head_manage must apply it. */
 Map<String,Object> name(Actor a,UUID cmd,Post p,UUID department,UUID person,String why,boolean requestOnly,boolean registering){
  if(person==null)throw new Violation(p.invalid());
  String reason=reason(p,why);
  lock(department);
  checkPerson(a,p,department,person,registering);
  if(person.equals(holder(a,p,department)))throw new Violation("duplicate_record",List.of("ALREADY_"+p.name()));
  refuseSecondOpenChange(p,department);
  boolean two=requestOnly||on(db,"department_head_two_person");
  if(!two&&isSelf(db,person))throw new Violation("decider_is_subject");   // nobody gives themselves the post; a second person may
  return insert(a,cmd,p,department,person,"APPOINT",reason,two,requestOnly);
 }
 private static String columns(Post p){
  return "id,department_id,"+p.column+(p==Post.ASSISTANT?",action":"")+",reason,two_person,requested_only,status,proposed_by,proposed_at,decided_by,decided_at,decision_note,applied_at,version";
 }
 /** Writes the appointment row and its audit row: APPLIED at once, or PROPOSED when a second person decides. */
 private Map<String,Object> insert(Actor a,UUID cmd,Post p,UUID department,UUID person,String action,String reason,boolean two,boolean requestOnly){
  UUID id=UUID.randomUUID();
  boolean assistant=p==Post.ASSISTANT;
  List<Object> args=new ArrayList<>(Arrays.asList(id,a.cell(),a.facility(),department,person,reason,two,requestOnly,two?"PROPOSED":"APPLIED",a.id()));
  if(assistant)args.add(action);
  db.jdbc.update("INSERT INTO "+p.table+"(id,cell_id,facility_id,department_id,"+p.column+",reason,two_person,requested_only,status,proposed_by"+(assistant?",action":"")+",applied_at)"+
   " VALUES (?,?,?,?,?,?,?,?,?,?"+(assistant?",?":"")+","+(two?"NULL":"clock_timestamp()")+")",args.toArray());
  String step="END".equals(action)?(two?"PROPOSE_END":"END"):two?"PROPOSE":"APPLY";
  db.audit(a,cmd,p.audit,id,step,null,two?"PROPOSED":"APPLIED",1,m("departmentId",department.toString(),p==Post.HEAD?"headStaffId":"assistantStaffId",person.toString()));
  if(two)DecisionNotices.ask(db,a,cmd,p==Post.HEAD?DecisionNotices.HEAD:DecisionNotices.ASSISTANT,null,"/workforce/hr/work",List.of(requestOnly?DecisionNotices.Job.DIRECTOR:DecisionNotices.Job.HR));
  return db.one("SELECT "+columns(p)+" FROM "+p.table+" WHERE id=?",id);
 }
 Reply decideHead(Actor a,UUID cmd,UUID id,StaffService.StepDecision d){return decide(a,cmd,Post.HEAD,id,d);}
 public Reply decideAssistant(Actor a,UUID cmd,UUID id,StaffService.StepDecision d){return decide(a,cmd,Post.ASSISTANT,id,d);}
 /** The second person applies or refuses. A change asked for by somebody who may not name heads is applied only by a person who may. */
 private Reply decide(Actor a,UUID cmd,Post p,UUID id,StaffService.StepDecision d){
  if(!a.has(Perm.STAFF_APPROVE))a.require(Perm.DEPARTMENT_HEAD_MANAGE);
  if(d==null)throw new Violation("malformed_request");
  return db.command(a,cmd,(p==Post.HEAD?"DEPT_HEAD_DECIDE|":"DEPT_ASSISTANT_DECIDE|")+id,d,()->{
   List<Map<String,Object>> first=db.rows("SELECT department_id FROM "+p.table+" WHERE id=?",id);
   if(first.isEmpty())throw new Violation("not_found");
   UUID department=(UUID)first.getFirst().get("departmentId");
   if(d.approve())lock(department);
   Map<String,Object> x=db.one("SELECT * FROM "+p.table+" WHERE id=? FOR UPDATE",id);
   a.require(yes(x,"requestedOnly")?Perm.DEPARTMENT_HEAD_MANAGE:Perm.STAFF_APPROVE);
   if(((Number)x.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"PROPOSED".equals(x.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(x.get("proposedBy")))throw new Violation("approver_must_be_independent");
   String note=reason(p,d.note());
   if(!d.approve()&&note==null)throw new Violation("reason_required");
   UUID person=(UUID)x.get(Db.camel(p.column));
   boolean end="END".equals(x.get("action"));
   if(d.approve()&&!end){
    if(isSelf(db,person))throw new Violation("decider_is_subject");
    checkPerson(a,p,department,person,true);   // the person may have moved or left since the change was asked for
   }
   String to=d.approve()?"APPLIED":"REFUSED";
   db.jdbc.update("UPDATE "+p.table+" SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,applied_at="+(d.approve()?"clock_timestamp()":"NULL")+",version=version+1 WHERE id=?",to,a.id(),note,id);
   db.audit(a,cmd,p.audit,id,!d.approve()?"REFUSE":end?"END":"APPLY","PROPOSED",to,d.expectedVersion()+1,m("departmentId",department.toString()));
   DecisionNotices.tell(db,a,cmd,p==Post.HEAD?DecisionNotices.HEAD:DecisionNotices.ASSISTANT,d.approve(),"/workforce/hr/work",x.get("proposedBy"));
   return new Reply(200,m("id",id,"status",to,"version",d.expectedVersion()+1));
  });
 }
 /** The onboarding choice "head" or "assistant" for one person, inside StaffService.setDepartmentRole. Repeating a choice already made changes nothing. */
 Map<String,Object> choose(Actor a,UUID cmd,Post p,UUID department,UUID person,boolean onboarding,boolean replace,String reason){
  lock(department);
  Object now=holder(a,p,department);
  if(person.equals(now))return role(p,"UNCHANGED",null,onboarding?"ON_ACTIVATION":"NOW",null);
  List<Map<String,Object>> open=db.rows("SELECT id,"+p.column+" AS person"+(p==Post.ASSISTANT?",action":"")+" FROM "+p.table+" WHERE department_id=? AND status='PROPOSED'",department);
  if(!open.isEmpty()&&person.equals(open.getFirst().get("person"))&&!"END".equals(open.getFirst().get("action")))
   return role(p,"WAITING_APPROVAL",open.getFirst().get("id"),"ON_APPROVAL",now);
  if(now!=null){
   if(!replace)throw new Violation(p.exists(),List.of(now.toString()));
   // a department never loses its head to somebody whose employment has not started
   if(onboarding)throw new Violation(p.invalid(),List.of(p.name()+"_NOT_ACTIVE_STAFF"));
  }
  Map<String,Object> made=name(a,cmd,p,department,person,reason,!a.has(Perm.DEPARTMENT_HEAD_MANAGE),onboarding);
  boolean waits="PROPOSED".equals(made.get("status"));
  return role(p,waits?"WAITING_APPROVAL":"APPLIED",made.get("id"),waits?"ON_APPROVAL":onboarding?"ON_ACTIVATION":"NOW",now);
 }
 private static Map<String,Object> role(Post p,String status,Object change,String effect,Object replaces){
  return m("role",p.name(),"status",status,"changeId",change,"takesEffect",effect,"replacesStaffId",replaces);
 }

 // ---------------------------------------------------------------- reads
 private Map<String,Object> person(Object staff){
  if(staff==null)return null;
  List<Map<String,Object>> s=db.rows("SELECT id,given_name||' '||family_name AS name FROM medicuria_hr.staff WHERE id=?",staff);
  return s.isEmpty()?m("id",staff,"name",null):s.getFirst();   // a confidential file keeps its name hidden
 }
 /** The signed-in person's departments with their place in each and what it allows today. Own record only, so any signed-in staff member may ask. */
 public Map<String,Object> mine(Actor a){
  return db.scoped(a,()->{
   List<Map<String,Object>> out=new ArrayList<>();
   Map<String,Object> french=new HashMap<>();
   for(var x:db.rows("SELECT id,name_fr FROM medicuria_hr.departments WHERE name_fr IS NOT NULL"))french.put(String.valueOf(x.get("id")),x.get("nameFr"));
   for(Map<String,Object> d:leads(db,a.id())){
    boolean head=yes(d,"headIsActor"),assistant=yes(d,"assistantIsActor");
    if(yes(d,"closed")||!head&&!assistant&&!yes(d,"actorIsMember"))continue;
    boolean stands=acting(db,d);
    out.add(m("id",d.get("departmentId"),"code",d.get("code"),"name",d.get("name"),"nameFr",french.get(String.valueOf(d.get("departmentId"))),"role",head?"HEAD":assistant?"ASSISTANT":"MEMBER","actingHead",stands,
     "head",person(d.get("headStaffId")),"headAway",yes(d,"headAway"),"assistant",person(d.get("assistantStaffId")),
     "canPrepareRoster",a.has(Perm.ROSTER_MANAGE)||capacityIn(db,d).isPresent(),
     "canDecideSwaps",a.has(Perm.ROSTER_REVIEW)||approves(db,a)||(head||stands)&&on(db,"department_head_decides_swaps")));
   }
   return m("items",out,"canApproveRosters",approves(db,a));
  });
 }
 /** Staff of one department for its head, its assistant, or anybody who may read rosters or staff hospital-wide. */
 public Map<String,Object> staffOf(Actor a,UUID department){
  return db.scoped(a,()->{
   List<Map<String,Object>> leads=leads(db,a.id());
   Optional<Map<String,Object>> d=of(leads,department);
   if(!a.has(Perm.STAFF_READ)&&!a.has(Perm.ROSTER_READ)&&!d.map(x->yes(x,"headIsActor")||yes(x,"assistantIsActor")).orElse(false))throw new Violation("permission_denied");
   Map<String,Object> x=d.orElseThrow(()->new Violation("not_found"));
   Date day=Date.valueOf(today(db));
   List<Map<String,Object>> items=db.rows("SELECT s.id,s.staff_number,s.staff_id AS sign_in_id,s.given_name,s.family_name,p.title AS job_title,s.status,s.user_ref IS NOT NULL AS has_account,"+
    "EXISTS(SELECT 1 FROM medicuria_hr.leave_requests l WHERE l.staff_id=s.id AND l.status='APPROVED' AND l.from_date<=? AND l.to_date>=?) AS on_leave_today,"+
    "CASE WHEN s.id=?::uuid THEN 'HEAD' WHEN s.id=?::uuid THEN 'ASSISTANT' ELSE 'MEMBER' END AS role "+
    "FROM medicuria_hr.staff s JOIN medicuria_hr.positions p ON p.id=s.position_id WHERE s.department_id=? AND s.status<>'TERMINATED' ORDER BY s.family_name,s.given_name,s.id",
    day,day,x.get("headStaffId"),x.get("assistantStaffId"),department);
   return m("department",m("id",x.get("departmentId"),"code",x.get("code"),"name",x.get("name")),"items",items);
  });
 }
 /** Submitted rosters of every department that the caller may decide. Someone who is not the approver gets an empty list and canApprove=false. */
 public Map<String,Object> awaitingApproval(Actor a){
  return db.scoped(a,()->{
   String rule=FacilitySettings.text(FacilitySettings.current(db),"department_roster_approver");
   if(!approves(db,a))return m("items",List.of(),"canApprove",false,"approver",rule);
   List<Map<String,Object>> out=new ArrayList<>();
   for(Map<String,Object> r:db.rows("SELECT r.id,r.department_id,d.code AS department_code,d.name AS department_name,r.period_start,r.period_end,r.revision,r.submitted_at,r.submitted_as,r.version,r.single_person_allowed,"+
     "(SELECT s.given_name||' '||s.family_name FROM medicuria_hr.staff s WHERE s.user_ref=r.submitted_by LIMIT 1) AS submitted_by_name,"+
     "(SELECT count(*) FROM medicuria_hr.roster_shifts x WHERE x.roster_id=r.id) AS shift_count,"+
     "(SELECT count(*) FROM medicuria_hr.roster_shifts x WHERE x.roster_id=r.id AND x.staff_id IS NULL) AS vacancies "+
     "FROM medicuria_hr.rosters r JOIN medicuria_hr.departments d ON d.id=r.department_id WHERE r.status='SUBMITTED' ORDER BY r.period_start,d.name,r.id LIMIT 500"))
    if(HrLimits.oneIsEnough(r)||!prepared(db,a,(UUID)r.get("id")))out.add(r);
   return m("items",out,"canApprove",true,"approver",rule);
  });
 }
 /** Departments still missing a head, an assistant or a published roster for every day of the coming week (Monday to Sunday, hospital time). */
 public Map<String,Object> gaps(Actor a){
  if(!a.has(Perm.DEPARTMENT_HEAD_MANAGE)&&!a.has(Perm.STAFF_READ))a.require(Perm.ROSTER_READ);
  return db.scoped(a,()->{
   LocalDate monday=today(db).with(TemporalAdjusters.next(DayOfWeek.MONDAY)),sunday=monday.with(TemporalAdjusters.next(DayOfWeek.SUNDAY));
   Set<String> covered=new HashSet<>();
   for(var r:db.rows("SELECT d.id FROM medicuria_hr.departments d WHERE NOT EXISTS(SELECT 1 FROM generate_series(0,?::date-?::date) g(n) "+
     "WHERE NOT EXISTS(SELECT 1 FROM medicuria_hr.rosters r WHERE r.department_id=d.id AND r.status='PUBLISHED' AND r.period_start<=?::date+g.n AND r.period_end>=?::date+g.n))",
     Date.valueOf(sunday),Date.valueOf(monday),Date.valueOf(monday),Date.valueOf(monday)))covered.add(String.valueOf(r.get("id")));
   List<Map<String,Object>> out=new ArrayList<>();int heads=0,assistants=0,rosters=0;
   for(Map<String,Object> d:leads(db,a.id())){
    if(yes(d,"closed"))continue;
    boolean noHead=d.get("headStaffId")==null,noAssistant=d.get("assistantStaffId")==null,noRoster=!covered.contains(String.valueOf(d.get("departmentId")));
    if(noHead)heads++;if(noAssistant)assistants++;if(noRoster)rosters++;
    if(noHead||noAssistant||noRoster)out.add(m("id",d.get("departmentId"),"code",d.get("code"),"name",d.get("name"),"noHead",noHead,"noAssistant",noAssistant,"noRosterNextWeek",noRoster));
   }
   return m("weekStart",monday.toString(),"weekEnd",sunday.toString(),"noHead",heads,"noAssistant",assistants,"noRosterNextWeek",rosters,"items",out);
  });
 }
 /** Every change of head and assistant of one department, newest first. */
 public Map<String,Object> history(Actor a,UUID department){
  if(!a.has(Perm.STAFF_READ))a.require(Perm.DEPARTMENT_HEAD_MANAGE);
  return db.scoped(a,()->{
   if(db.rows("SELECT 1 AS x FROM medicuria_hr.departments WHERE id=?",department).isEmpty())throw new Violation("not_found");
   return m("items",db.rows("SELECT c.*,(SELECT s.given_name||' '||s.family_name FROM medicuria_hr.staff s WHERE s.id=c.staff_id) AS staff_name FROM ("+
    "SELECT id,'HEAD' AS post,'APPOINT' AS action,head_staff_id AS staff_id,reason,two_person,requested_only,status,proposed_by,proposed_at,decided_by,decided_at,decision_note,applied_at,version FROM medicuria_hr.department_head_changes WHERE department_id=? "+
    "UNION ALL SELECT id,'ASSISTANT',action,assistant_staff_id,reason,two_person,requested_only,status,proposed_by,proposed_at,decided_by,decided_at,decision_note,applied_at,version FROM medicuria_hr.department_assistant_changes WHERE department_id=?) c "+
    "ORDER BY c.proposed_at DESC,c.id LIMIT 200",department,department));
  });
 }
 /**
  * For other services (service credential with m24:shift_authority_read, the one they already hold): what one signed-in person is in the
  * departments of the facility. actorId is the account reference, as in the shift-authority feed. No name and no permission is returned.
  */
 public Map<String,Object> leadsOf(Actor a,UUID actorId,String departmentCode){return leadsOf(a,actorId,null,departmentCode);}
 /**
  * The same answer for a person named by their HR staff id (somebody picked from the staff of a department). The reply then carries the
  * account reference, or null when the person has no account or no longer works here. Exactly one of the two ids is given.
  */
 public Map<String,Object> leadsOf(Actor a,UUID asked,UUID staffId,String departmentCode){
  a.require(Perm.SHIFT_AUTHORITY_READ);
  if((asked==null)==(staffId==null))throw new Violation("invalid_field",List.of("actorId"));
  if(departmentCode!=null&&!Domain.validCode(departmentCode))throw new Violation("invalid_field",List.of("departmentCode"));
  return db.scoped(a,()->{
   Object account=asked;
   if(staffId!=null){
    var found=db.rows("SELECT user_ref FROM medicuria_hr.staff WHERE id=? AND status='ACTIVE'",staffId);
    account=found.isEmpty()?null:found.getFirst().get("userRef");
   }
   UUID actorId=account==null?null:UUID.fromString(account.toString());
   List<Map<String,Object>> out=new ArrayList<>();
   if(actorId!=null)for(Map<String,Object> d:leads(db,actorId)){
    boolean head=yes(d,"headIsActor"),assistant=yes(d,"assistantIsActor");
    if(yes(d,"closed")||departmentCode!=null&&!departmentCode.equals(d.get("code"))||!head&&!assistant&&!yes(d,"actorIsMember"))continue;
    boolean stands=acting(db,d);
    out.add(m("departmentId",d.get("departmentId"),"departmentCode",d.get("code"),"departmentName",d.get("name"),"role",head?"HEAD":assistant?"ASSISTANT":"MEMBER","actingHead",stands,"actsAsHead",head||stands));
   }
   return m("source","M24_DEPARTMENT_LEADS","generatedAt",db.clock.instant().toString(),"actorId",actorId,"staffId",staffId,"items",out);
  });
 }
}
