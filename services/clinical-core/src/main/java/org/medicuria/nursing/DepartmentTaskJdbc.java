package org.medicuria.nursing;

import java.sql.*;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.nursing.NursingTaskJdbc.Result;
import org.medicuria.nursing.NursingTaskJdbc.T;
import org.medicuria.security.TrustedAccessContext;

/**
 * Tasks of any hospital department (V1209), on the same table, ledger, reminders, audit chain and outbox as the nursing tasks.
 *  - The head or the assistant of a department writes a task, gives it to a member of that same department, gives it to somebody else, withdraws
 *    it and sees all of them. Both posts come from the HR service ({@link DepartmentLeads}) on every request; no permission replaces them, and
 *    when HR cannot answer the action is refused.
 *  - The person who holds a task sees it, starts it and records it as done. That needs no answer from HR.
 *  - A department task has no patient, stay, ward, policy or shift. Patient and ward tasks keep their own rules in {@link NursingTaskJdbc}, which
 *    does not reach department tasks; this class reaches nothing else.
 */
public final class DepartmentTaskJdbc {
 public record Create(String description,String instructions,String priority,Instant dueAt,UUID assigneeStaff,String repeatInterval,Integer repeatTotal){}
 /** The kind stored on the row (the column is required); it is not a clinical category. */
 private static final String SYSTEM="urn:medicuria:task-kind",CODE="DEPARTMENT",DISPLAY="Department task";
 private static final Set<String> REPEATS=Set.of("DAILY","WEEKLY");
 private static final String COLS=NursingTaskJdbc.COLS+",department_id,assigned_staff_id";
 private final NursingDb.Open connections;private final DepartmentLeads leads;private final NursingTaskJdbc tasks;private final String authRef;
 public DepartmentTaskJdbc(NursingDb.Open connections,DepartmentLeads leads,NursingTaskJdbc tasks,String authorizationRef){
  this.connections=Objects.requireNonNull(connections);this.leads=Objects.requireNonNull(leads);this.tasks=Objects.requireNonNull(tasks);this.authRef=NursingDb.authRef(authorizationRef);
 }

 private void requireLead(TrustedAccessContext a,UUID department){
  if(!leads.byAccount(a,a.actorId()).in(department).map(DepartmentLeads.Post::leads).orElse(false))throw new Refused("not_department_lead");
 }
 /** The account of the person chosen, who must belong to this department now. */
 private UUID member(TrustedAccessContext a,UUID department,UUID staff){
  var person=leads.byStaff(a,staff);
  if(person.account()==null)throw new Refused("assignee_without_account");
  if(person.in(department).isEmpty())throw new Refused("assignee_not_in_department");
  return person.account();
 }
 /** The department of a task never changes (V1209), so it is read first and HR is asked before the row is locked. */
 private UUID departmentOf(UUID task){
  return NursingDb.inTx(connections,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT department_id FROM nursing_tasks WHERE task_id=? AND department_id IS NOT NULL")){
    s.setQueryTimeout(5);s.setObject(1,task);
    try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");return r.getObject(1,UUID.class);}
   }
  });
 }
 private static T lock(Connection c,UUID task) throws SQLException {
  T t=NursingTaskJdbc.read(c,task);
  if(t.department()==null)throw new Refused("not_found");
  return t;
 }
 private static void open(T t){if(!Set.of("PLANNED","ASSIGNED").contains(t.status()))throw new Refused("task_state");}
 private static void version(T t,long expected){if(t.version()!=expected)throw new Refused("version_conflict");}

 /**
  * Creates a department task, and gives it to a member when one is named. Only the head or the assistant of the department may.
  * Writes the task, its ledger rows, the audit record and the outbox event in one transaction. A repeating task starts its own series.
  */
 public Result create(TrustedAccessContext a,UUID command,UUID department,Create in,Instant now){
  if(in.description()==null||in.description().isBlank()||in.description().length()>500||in.dueAt()==null||!NursingTaskJdbc.PRIORITY.contains(in.priority()))throw new Refused("invalid_task");
  if(in.instructions()!=null&&(in.instructions().isBlank()||in.instructions().length()>2000))throw new Refused("invalid_instructions");
  boolean repeating=in.repeatInterval()!=null;
  if(repeating!=(in.repeatTotal()!=null)||(repeating&&(!REPEATS.contains(in.repeatInterval())||in.repeatTotal()<2||in.repeatTotal()>366)))throw new Refused("invalid_task");
  String what=in.description().strip(),how=in.instructions()==null?null:in.instructions().strip();
  Instant due=in.dueAt().truncatedTo(ChronoUnit.MICROS);
  // HR is asked before the transaction opens, so no row is locked while another service answers.
  requireLead(a,department);
  UUID holder=in.assigneeStaff()==null?null:member(a,department,in.assigneeStaff());
  return NursingDb.inTx(connections,c->{
   // a retry after a lost answer gives the same task back; the same command id with other content is refused
   try(PreparedStatement s=c.prepareStatement("SELECT task_id,department_id,description,instructions,priority,due_at,repeat_interval_code,repeat_total,created_by FROM nursing_tasks WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(!department.equals(r.getObject(2,UUID.class))||!what.equals(r.getString(3))||!Objects.equals(how,r.getString(4))||!in.priority().equals(r.getString(5))||!due.equals(NursingDb.ts(r,6))
        ||!Objects.equals(in.repeatInterval(),r.getString(7))||!Objects.equals(in.repeatTotal(),r.getObject(8,Integer.class))||!a.actorId().equals(r.getObject(9,UUID.class)))throw new Refused("command_id_reused");
     return NursingTaskJdbc.now(c,r.getObject(1,UUID.class),true);
    }}
   }
   UUID id=UUID.randomUUID();
   NursingDb.exec(c,"INSERT INTO nursing_tasks (tenant_id,facility_id,task_id,command_id,department_id,category_system,category_code,category_display,description,instructions,priority,status,due_at,grace_seconds,is_critical,requires_verification,version,authorization_ref,created_by,created_at,series_id,repeat_interval_code,repeat_total,repeat_index) VALUES (?,?,?,?,?,?,?,?,?,?,?,'PLANNED',?,0,false,false,1,?,?,?,?,?,?,1)",
    a.tenantId(),a.facilityId(),id,command,department,SYSTEM,CODE,DISPLAY,what,how,in.priority(),due,authRef,a.actorId(),now,repeating?id:null,in.repeatInterval(),in.repeatTotal());
   tasks.event(c,a,id,UUID.randomUUID(),"CREATED",now,null,null,null);
   NursingDb.outbox(c,a,"nursing_task",id,1,"nursing_task.created",command,authRef,"\"departmentLevel\":true");
   if(holder==null)return new Result(id,"PLANNED",1,false);
   // the command id already names the task itself, so the ledger row of the first assignment gets its own
   give(c,a,id,command,UUID.randomUUID(),1,false,in.assigneeStaff(),holder,now);
   return new Result(id,"ASSIGNED",2,false);
  });
 }
 /** Gives the locked task to a person. A new holder has not started it; the same holder keeps their start. */
 private void give(Connection c,TrustedAccessContext a,UUID task,UUID command,UUID ledger,long version,boolean again,UUID staff,UUID holder,Instant now) throws SQLException {
  NursingTaskJdbc.bump(c,"status='ASSIGNED',assigned_to=?,assigned_staff_id=?,assigned_by=?,assigned_at=?,accepted_by=CASE WHEN assigned_to IS NOT DISTINCT FROM ?::uuid THEN accepted_by END,accepted_at=CASE WHEN assigned_to IS NOT DISTINCT FROM ?::uuid THEN accepted_at END",
   version,task,holder,staff,a.actorId(),now,holder,holder);
  tasks.event(c,a,task,ledger,again?"REASSIGNED":"ASSIGNED",now,null,holder,null);
  NursingDb.outbox(c,a,"nursing_task",task,version+1,again?"nursing_task.reassigned":"nursing_task.assigned",command,authRef,null);
 }

 /** Gives an open task to a member of the same department, or to somebody else than before. Head or assistant only; refuses a version the caller did not see. */
 public Result assign(TrustedAccessContext a,UUID command,UUID task,UUID staff,long expected,Instant now){
  UUID department=departmentOf(task);
  requireLead(a,department);
  UUID holder=member(a,department,staff);
  return NursingDb.inTx(connections,c->{
   T t=lock(c,task);
   if(NursingTaskJdbc.replayed(c,command,task,Set.of("ASSIGNED","REASSIGNED")))return NursingTaskJdbc.now(c,task,true);
   open(t);version(t,expected);
   give(c,a,task,command,command,expected,"ASSIGNED".equals(t.status()),staff,holder,now);
   return new Result(task,"ASSIGNED",expected+1,false);
  });
 }
 /** The person who holds the task starts it. */
 public Result start(TrustedAccessContext a,UUID command,UUID task,long expected,Instant now){
  return NursingDb.inTx(connections,c->{
   T t=lock(c,task);
   if(NursingTaskJdbc.replayed(c,command,task,Set.of("ACCEPTED")))return NursingTaskJdbc.now(c,task,true);
   if(!a.actorId().equals(t.assignedTo()))throw new Refused("not_assignee");
   if(!"ASSIGNED".equals(t.status()))throw new Refused("task_state");
   if(t.acceptedBy()!=null)throw new Refused("already_accepted");
   version(t,expected);
   NursingTaskJdbc.bump(c,"accepted_by=?,accepted_at=?",expected,task,a.actorId(),now);
   tasks.event(c,a,task,command,"ACCEPTED",now,null,null,null);
   NursingDb.outbox(c,a,"nursing_task",task,expected+1,"nursing_task.accepted",command,authRef,null);
   return new Result(task,"ASSIGNED",expected+1,false);
  });
 }
 /** The person who holds the task records it as done, started first or not. A repeating task gets its next round in the same transaction. */
 public Result complete(TrustedAccessContext a,UUID command,UUID task,long expected,String note,Instant now){
  if(note!=null&&(note.isBlank()||note.length()>500))throw new Refused("invalid_note");
  return NursingDb.inTx(connections,c->{
   T t=lock(c,task);
   if(NursingTaskJdbc.replayed(c,command,task,Set.of("PERFORMED")))return NursingTaskJdbc.now(c,task,true);
   if(!a.actorId().equals(t.assignedTo()))throw new Refused("not_assignee");
   if(!"ASSIGNED".equals(t.status()))throw new Refused("task_state");
   version(t,expected);
   NursingTaskJdbc.bump(c,"status='PERFORMED',outcome_by=?,outcome_at=?,outcome_note=?",expected,task,a.actorId(),now,note==null?null:note.strip());
   tasks.event(c,a,task,command,"PERFORMED",now,null,null,null);
   NursingDb.outbox(c,a,"nursing_task",task,expected+1,"nursing_task.performed",command,authRef,null);
   tasks.spawnNext(c,a,command,t,task,null,now);
   return new Result(task,"PERFORMED",expected+1,false);
  });
 }
 /** The head or the assistant withdraws an open task; its history stays. */
 public Result cancel(TrustedAccessContext a,UUID command,UUID task,long expected,String reasonCode,Instant now){
  NursingDb.reason(reasonCode);
  requireLead(a,departmentOf(task));
  return NursingDb.inTx(connections,c->{
   T t=lock(c,task);
   if(NursingTaskJdbc.replayed(c,command,task,Set.of("CANCELLED")))return NursingTaskJdbc.now(c,task,true);
   open(t);version(t,expected);
   NursingTaskJdbc.bump(c,"status='CANCELLED',cancelled_by=?,cancelled_at=?,cancel_reason_code=?",expected,task,a.actorId(),now,reasonCode);
   tasks.event(c,a,task,command,"CANCELLED",now,null,null,reasonCode);
   NursingDb.outbox(c,a,"nursing_task",task,expected+1,"nursing_task.cancelled",command,authRef,null);
   return new Result(task,"CANCELLED",expected+1,false);
  });
 }
 /** Ends a series. Only the round now open can create another one, so only that row is marked. */
 public Result stopRepeating(TrustedAccessContext a,UUID command,UUID task,long expected,Instant now){
  requireLead(a,departmentOf(task));
  return NursingDb.inTx(connections,c->{
   T t=lock(c,task);
   if(NursingTaskJdbc.replayed(c,command,task,Set.of("REPEAT_STOPPED")))return NursingTaskJdbc.now(c,task,true);
   if(t.repeatInterval()==null||t.repeatStopped())throw new Refused("not_repeating");
   open(t);version(t,expected);
   NursingTaskJdbc.bump(c,"repeat_stopped=true",expected,task);
   tasks.event(c,a,task,command,"REPEAT_STOPPED",now,null,null,null);
   NursingDb.outbox(c,a,"nursing_task",task,expected+1,"nursing_task.repeat_stopped",command,authRef,null);
   return new Result(task,t.status(),expected+1,false);
  });
 }

 /** Every task of the department, for its head or assistant, with how many are open, late and held by nobody. */
 public Map<String,Object> ofDepartment(TrustedAccessContext a,UUID department,String scope,UUID after,int limit){
  check(scope,limit);requireLead(a,department);
  return NursingDb.inTx(connections,c->{
   Map<String,Object> out=page(c,a,"department_id=?",department,scope,after,limit);
   try(PreparedStatement s=c.prepareStatement("SELECT count(*),count(*) FILTER (WHERE clock_timestamp()>due_at),count(*) FILTER (WHERE status='PLANNED') FROM nursing_tasks WHERE department_id=? AND status IN ('PLANNED','ASSIGNED')")){
    s.setQueryTimeout(5);s.setObject(1,department);
    try(ResultSet r=s.executeQuery()){
     r.next();Map<String,Object> n=new LinkedHashMap<>();
     n.put("open",r.getLong(1));n.put("overdue",r.getLong(2));n.put("unassigned",r.getLong(3));out.put("counts",n);
    }
   }
   return out;
  });
 }
 /** The department tasks the caller holds or has finished; the caller never names another person. */
 public Map<String,Object> mine(TrustedAccessContext a,String scope,UUID after,int limit){
  check(scope,limit);
  return NursingDb.inTx(connections,c->page(c,a,"department_id IS NOT NULL AND assigned_to=?",a.actorId(),scope,after,limit));
 }
 private static void check(String scope,int limit){if(!Set.of("open","finished").contains(scope)||limit<1||limit>100)throw new Refused("invalid_filter");}
 /** One page of tasks. Open tasks run from the earliest due date, closed ones from the latest; "after" is the last task id of the page before. */
 private static Map<String,Object> page(Connection c,TrustedAccessContext a,String where,UUID whose,String scope,UUID after,int limit) throws SQLException {
  boolean open="open".equals(scope);
  List<Object> rows=new ArrayList<>();
  try(PreparedStatement s=c.prepareStatement("SELECT "+COLS+" FROM nursing_tasks WHERE "+where+(open?" AND status IN ('PLANNED','ASSIGNED')":" AND status IN ('PERFORMED','CANCELLED')")
    +(after==null?"":" AND (due_at,task_id) "+(open?">":"<")+" (SELECT due_at,task_id FROM nursing_tasks WHERE task_id=?)")+(open?" ORDER BY due_at,task_id LIMIT ?":" ORDER BY due_at DESC,task_id DESC LIMIT ?"))){
   s.setQueryTimeout(5);int i=1;s.setObject(i++,whose);if(after!=null)s.setObject(i++,after);s.setInt(i,limit);
   try(ResultSet r=s.executeQuery()){while(r.next())rows.add(view(NursingTaskJdbc.row(r),r.getString(36),r.getString(37),a));}
  }
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("tasks",rows);out.put("nextAfter",rows.size()==limit?((Map<?,?>)rows.getLast()).get("taskId"):null);
  return out;
 }
 /** Only the fields the contract names (DepartmentTask). */
 private static Map<String,Object> view(Map<String,Object> t,String department,String staff,TrustedAccessContext a){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("taskId",t.get("taskId"));m.put("departmentId",department);m.put("assignedStaffId",staff);
  for(String k:List.of("description","instructions","priority","status","dueAt","overdue","overdueSeconds","assignedTo","repeatInterval","repeatTotal","repeatIndex","repeatStopped","version"))m.put(k,t.get(k));
  m.put("mine",a.actorId().toString().equals(t.get("assignedTo")));
  m.put("startedAt",t.get("acceptedAt"));m.put("doneAt",t.get("outcomeAt"));m.put("doneNote",t.get("outcomeNote"));
  return m;
 }
}
