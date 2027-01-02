package org.medicuria.hr;

import static org.medicuria.hr.Db.m;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain.*;
import org.springframework.stereotype.Service;

/**
 * One case per person who leaves the hospital (V1539, contracts/openapi/medicuria-m24-leaving-v1.yaml).
 *
 * <p>The employment itself still ends through the existing dated change (staff_changes TERMINATE): the database opens the case with that
 * change and follows its decision, whichever screen was used. This class adds the last working day's hour, the urgent removal, the checklist
 * and the order to the sign-in service. {@link LeavingWorker} carries out what is due.
 *
 * <p>Never settings: nobody records, decides or confirms their own leaving; the sign-in closes on the last day even when a step is open; an
 * urgent removal waits for nobody; the case is complete only after the sign-in service has confirmed the closure. Nothing is deleted.
 */
@Service
public class LeavingService {
 static final Set<String> REASONS=Set.of("RESIGNATION","END_OF_CONTRACT","RETIREMENT","DISMISSAL","DEATH","TRANSFER_OUT","OTHER");
 public record Start(String kind,String reason,LocalDate lastDay,Boolean urgent){}
 public record Decide(Boolean approve,String note){}
 public record Step(String state,String note){}
 public record Why(String reason){}
 /** One group of open work as the clinical service counted it (GET /api/v1/clinical/nursing/staff-open-work). */
 public record Group(String key,Integer count){}
 /** What the person closing the case read, who takes the work over, and a note. */
 public record OpenWork(List<Group> groups,UUID successorStaffId,String note){}
 /** The groups the clinical service counts. Those in BLOCKS_CARE stand between a patient and their care; which ones do is decided here, never by the browser. */
 static final Set<String> OPEN_WORK_GROUPS=Set.of("NOTES_TO_SIGN","RESULTS_TO_READ","PATIENTS_OF_VISIT","PATIENTS_ON_WARD","CONSULTATIONS_OPEN","NURSING_TASKS","HANDOVERS_SENT","HANDOVERS_TO_ACCEPT","PRESCRIPTIONS_ACTIVE");
 static final Set<String> BLOCKS_CARE=Set.of("NOTES_TO_SIGN","RESULTS_TO_READ","PATIENTS_OF_VISIT","PATIENTS_ON_WARD","CONSULTATIONS_OPEN");

 private final Db db;private final StaffService staff;
 public LeavingService(Db db,StaffService staff){this.db=db;this.staff=staff;}

 // ---------------------------------------------------------------- small checks
 private static void requireHr(Actor a){if(!a.has(Perm.STAFF_MANAGE)&&!a.has(Perm.STAFF_APPROVE))throw new Violation("permission_denied");}
 private static String words(String s,int max){
  String t=s==null?"":s.strip();
  if(t.length()<5||t.length()>max||t.chars().anyMatch(c->c<32&&c!='\n'))throw new Violation("reason_required");
  return t;
 }
 /** A command id made from the caller's, so a repeated request repeats the same inner step. */
 private static UUID part(UUID cmd,String name){return UUID.nameUUIDFromBytes((cmd+"|"+name).getBytes(StandardCharsets.UTF_8));}
 private void notOwn(UUID staffId){
  if(Boolean.TRUE.equals(db.jdbc.queryForObject("SELECT medicuria_hr.leaving_is_own(?)",Boolean.class,staffId)))throw new Violation("decider_is_subject");
 }
 private Map<String,Object> lock(UUID id){
  // The person first, like every other change of a staff record, then the case.
  List<Map<String,Object>> s=db.rows("SELECT staff_id FROM medicuria_hr.leaving_cases WHERE id=?",id);
  // An id nobody can see (another hospital, a confidential file) is simply not found.
  if(s.isEmpty()||db.rows("SELECT id FROM medicuria_hr.staff WHERE id=? FOR UPDATE",s.getFirst().get("staffId")).isEmpty())throw new Violation("not_found");
  Map<String,Object> c=db.one("SELECT * FROM medicuria_hr.leaving_cases WHERE id=? FOR UPDATE",id);
  notOwn((UUID)c.get("staffId"));
  return c;
 }
 private void log(Actor a,UUID cmd,UUID id,String action,Object from,String to,Map<String,Object> details){
  long v=((Number)db.one("SELECT version FROM medicuria_hr.leaving_cases WHERE id=?",id).get("version")).longValue();
  db.audit(a,cmd,"LEAVING",id,action,(String)from,to,v,details);
 }

 // ---------------------------------------------------------------- record, decide, urgent, cancel, complete
 public Reply start(Actor a,UUID cmd,UUID staffId,Start r){
  // Human Resources, the IT administrator (m24:staff_manage) and the hospital director (m24:staff_approve). Never one's own leaving: notOwn below.
  requireHr(a);
  if(r==null||r.kind()==null||!REASONS.contains(r.kind()))throw new Violation("invalid_field",List.of("kind"));
  if(r.lastDay()==null)throw new Violation("invalid_field",List.of("lastDay"));
  String reason=words(r.reason(),300);boolean urgent=Boolean.TRUE.equals(r.urgent());
  return db.command(a,cmd,"LEAVING_START|"+staffId,r,()->{
   List<Map<String,Object>> s=db.rows("SELECT version FROM medicuria_hr.staff WHERE id=? FOR UPDATE",staffId);
   if(s.isEmpty())throw new Violation("not_found");
   notOwn(staffId);
   // The existing dated change keeps its own checks (status, dates, one open change); the database opens the case with it.
   Reply change=staff.requestLeaving(a,part(cmd,"change"),staffId,new StaffService.ChangeRequest(((Number)s.getFirst().get("version")).longValue(),"TERMINATE",r.lastDay(),reason,null,null));
   UUID id=(UUID)((Map<?,?>)change.body()).get("id");
   db.jdbc.update("UPDATE medicuria_hr.leaving_cases SET reason_kind=?,urgent_at=CASE WHEN ? THEN clock_timestamp() END,urgent_by=CASE WHEN ? THEN ?::uuid END,urgent_reason=CASE WHEN ? THEN ? END,version=version+1 WHERE id=?",
    r.kind(),urgent,urgent,a.id(),urgent,reason,id);
   log(a,cmd,id,"RECORD",null,"REQUESTED",m("staffId",staffId.toString(),"lastDay",r.lastDay().toString(),"kind",r.kind(),"urgent",urgent));
   Map<String,Object> c=db.one("SELECT * FROM medicuria_hr.leaving_cases WHERE id=?",id);
   // The hospital lets one person decide a leaving; the database stamped that choice on the change.
   if(!Boolean.TRUE.equals(c.get("secondPersonRequired")))approveAlone(a,cmd,id,m("onePersonAllowed",true));
   else if(urgent)order(a,cmd,id,"SUSPEND",db.clock.instant());
   return new Reply(201,view(a,id));
  });
 }
 private void approveAlone(Actor a,UUID cmd,UUID id,Map<String,Object> why){
  db.jdbc.update("UPDATE medicuria_hr.staff_changes SET status='SCHEDULED',decided_at=clock_timestamp(),version=version+1 WHERE id=? AND status='REQUESTED'",id);
  log(a,cmd,id,"APPROVE","REQUESTED","APPROVED",why);
  plan(a,cmd,id);
 }
 /** Inside the approval of a person's own resignation (SelfRequestService, V1560): the person asked and the caller approves, so the case opens approved. */
 void resign(Actor a,UUID cmd,Map<String,Object> request){
  notOwn((UUID)request.get("staffId"));
  UUID id=staff.changeFromOwnRequest(a,cmd,ChangeKind.TERMINATE,request);
  db.jdbc.update("UPDATE medicuria_hr.leaving_cases SET reason_kind='RESIGNATION',version=version+1 WHERE id=?",id);
  log(a,cmd,id,"RECORD",null,"REQUESTED",m("staffId",request.get("staffId").toString(),"lastDay",request.get("workDate"),"kind","RESIGNATION","ownRequest",request.get("id").toString()));
  approveAlone(a,cmd,id,m("ownRequest",request.get("id").toString()));
 }
 /**
  * Second person: approves or refuses the leaving. Never the person who recorded it or the one who leaves. Approval plans the end of employment and
  * the closing of the sign-in.
  */
 public Reply decide(Actor a,UUID cmd,UUID id,Decide d){
  if(d==null||d.approve()==null)throw new Violation("invalid_field",List.of("approve"));
  String note=d.approve()?(d.note()==null?"":d.note().strip()):words(d.note(),300);
  if(note.length()>300)throw new Violation("invalid_field",List.of("note"));
  return db.command(a,cmd,"LEAVING_DECIDE|"+id,d,()->{
   String as=DecisionRules.requireStaffChanges(db,a);
   Map<String,Object> c=lock(id);
   if(!"REQUESTED".equals(c.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(c.get("recordedBy")))throw new Violation("approver_must_be_independent");
   String to=d.approve()?"SCHEDULED":"REJECTED";
   db.jdbc.update("UPDATE medicuria_hr.staff_changes SET status=?,decided_by=?,decided_at=clock_timestamp(),version=version+1 WHERE id=?",to,a.id(),id);
   log(a,cmd,id,d.approve()?"APPROVE":"REFUSE","REQUESTED",d.approve()?"APPROVED":"REFUSED",m("note",note,"decidedAs",as));
   if(d.approve())plan(a,cmd,id);
   return new Reply(200,view(a,id));
  });
 }
 /** Take the sign-in away now. Waits for no approval and no step; one authorised person is enough because it only takes access away. */
 public Reply urgent(Actor a,UUID cmd,UUID id,Why w){
  requireHr(a);String reason=words(w==null?null:w.reason(),300);
  return db.command(a,cmd,"LEAVING_URGENT|"+id,w,()->{
   Map<String,Object> c=lock(id);
   if(!Set.of("REQUESTED","APPROVED").contains(c.get("status"))||c.get("urgentAt")!=null)throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE medicuria_hr.leaving_cases SET urgent_at=clock_timestamp(),urgent_by=?,urgent_reason=?,version=version+1 WHERE id=?",a.id(),reason,id);
   log(a,cmd,id,"URGENT",c.get("status"),(String)c.get("status"),m("reason",reason));
   if("REQUESTED".equals(c.get("status")))order(a,cmd,id,"SUSPEND",db.clock.instant());
   else{
    // The planned closure moves to now: the waiting order is withdrawn and a new one is due at once.
    db.jdbc.update("UPDATE medicuria_hr.leaving_access_orders SET state='WITHDRAWN' WHERE case_id=? AND action='CLOSE' AND state='WAITING'",id);
    if(db.rows("SELECT 1 FROM medicuria_hr.leaving_access_orders WHERE case_id=? AND action='CLOSE' AND state='CONFIRMED'",id).isEmpty())order(a,cmd,id,"CLOSE",db.clock.instant());
    db.jdbc.update("UPDATE medicuria_hr.leaving_cases SET access_ends_at=?,version=version+1 WHERE id=?",Timestamp.from(db.clock.instant()),id);
   }
   return new Reply(200,view(a,id));
  });
 }
 /** The person stays after all, before the employment has ended. A sign-in already taken away comes back only by asking for it again. */
 public Reply cancel(Actor a,UUID cmd,UUID id,Why w){
  String reason=words(w==null?null:w.reason(),300);
  return db.command(a,cmd,"LEAVING_CANCEL|"+id,w,()->{
   String as=DecisionRules.requireStaffChanges(db,a);
   Map<String,Object> c=lock(id);
   if(!"APPROVED".equals(c.get("status"))||db.jdbc.update("UPDATE medicuria_hr.staff_changes SET status='REJECTED',version=version+1 WHERE id=? AND status='SCHEDULED'",id)!=1)throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE medicuria_hr.leaving_access_orders SET state='WITHDRAWN' WHERE case_id=? AND state='WAITING'",id);
   db.jdbc.update("UPDATE medicuria_hr.leaving_cases SET status='CANCELLED',cancelled_by=?,cancelled_at=clock_timestamp(),cancel_reason=?,version=version+1 WHERE id=?",a.id(),reason,id);
   log(a,cmd,id,"CANCEL","APPROVED","CANCELLED",m("reason",reason,"decidedAs",as));
   return new Reply(200,view(a,id));
  });
 }
 /** Closes the case. Refused until the employment has ended, every required step is confirmed and the sign-in service has confirmed the closure. */
 public Reply complete(Actor a,UUID cmd,UUID id){
  requireHr(a);
  return db.command(a,cmd,"LEAVING_COMPLETE|"+id,m("id",id.toString()),()->{
   Map<String,Object> c=lock(id);
   if(!"APPROVED".equals(c.get("status")))throw new Violation("invalid_transition");
   if(db.rows("SELECT 1 FROM medicuria_hr.staff_changes WHERE id=? AND status='APPLIED'",id).isEmpty())throw new Violation("leaving_employment_not_ended");
   List<String> required=LeavingSettings.requiredSteps(db);Map<String,Map<String,Object>> now=latest(id);
   List<String> open=required.stream().filter(s->!now.containsKey(s)||"OPEN".equals(now.get(s).get("state"))).toList();
   if(!open.isEmpty())throw new Violation("leaving_steps_open",open);
   if(db.rows("SELECT 1 FROM medicuria_hr.leaving_access_orders WHERE case_id=? AND action='CLOSE' AND state='CONFIRMED'",id).isEmpty())throw new Violation("leaving_access_not_closed");
   // V1569: the open clinical work. BLOCK: no list, or work that stands between a patient and their care without a named successor, stops the closing.
   // WARN (the default): the case closes and its audit record carries the list as it was read, or says that nobody read it.
   Map<String,Object> work=openWork(id);boolean blocks=LeavingSettings.openWorkBlocks(db);
   boolean remains=work==null||((Number)work.get("blocking")).intValue()>0&&work.get("successorStaffId")==null;
   if(blocks&&remains)throw new Violation("leaving_open_work_remains",work==null?List.of("NOT_READ"):blockingKeys(work));
   db.jdbc.update("UPDATE medicuria_hr.leaving_cases SET status='COMPLETED',required_steps=?,completed_by=?,completed_at=clock_timestamp(),version=version+1 WHERE id=?",String.join(",",required),a.id(),id);
   log(a,cmd,id,"COMPLETE","APPROVED","COMPLETED",m("requiredSteps",required,"openWorkRule",blocks?"BLOCK":"WARN","openWorkRead",work!=null,"openWorkRemains",remains,
    "openWork",work==null?List.of():work.get("groups"),"openWorkReadAt",work==null?null:String.valueOf(work.get("recordedAt")),"successorStaffId",work==null||work.get("successorStaffId")==null?null:work.get("successorStaffId").toString()));
   return new Reply(200,view(a,id));
  });
 }

 // ---------------------------------------------------------------- the open clinical work (V1569)
 /** The newest recorded list of a case, or null when nobody has recorded one. */
 private Map<String,Object> openWork(UUID id){
  List<Map<String,Object>> w=db.rows("SELECT w.groups,w.blocking,w.successor_staff_id,w.note,w.recorded_at,btrim(coalesce(s.given_name,'')||' '||coalesce(s.family_name,'')) AS successor_name,"
   +"btrim(coalesce(p.given_name,'')||' '||coalesce(p.family_name,'')) AS recorded_by_name FROM medicuria_hr.leaving_open_work w LEFT JOIN medicuria_hr.staff s ON s.id=w.successor_staff_id "
   +"LEFT JOIN LATERAL (SELECT given_name,family_name FROM medicuria_hr.staff x WHERE x.user_ref=w.recorded_by ORDER BY (x.status='TERMINATED'),x.id LIMIT 1) p ON true "
   +"WHERE w.case_id=? ORDER BY w.recorded_at DESC,w.id LIMIT 1",id);
  return w.isEmpty()?null:w.getFirst();
 }
 private static List<String> blockingKeys(Map<String,Object> work){
  List<String> out=new ArrayList<>();
  if(work.get("groups") instanceof List<?> groups)for(Object g:groups)if(g instanceof Map<?,?> x&&BLOCKS_CARE.contains(x.get("key"))&&x.get("count") instanceof Number n&&n.intValue()>0)out.add((String)x.get("key"));
  return out;
 }
 /**
  * Records the open work of the person as the caller read it at the clinical service, and who takes it over. Human Resources, the IT administrator
  * and the director; never the person who leaves. A successor is a member of staff who has not left, and never the person who leaves. Rows are only
  * added: reading again after the work was handed over records a new, shorter list.
  */
 public Reply recordOpenWork(Actor a,UUID cmd,UUID id,OpenWork r){
  requireHr(a);
  if(r==null||r.groups()==null||r.groups().isEmpty()||r.groups().size()>OPEN_WORK_GROUPS.size())throw new Violation("invalid_field",List.of("groups"));
  Set<String> seen=new HashSet<>();List<Map<String,Object>> groups=new ArrayList<>();int blocking=0;
  for(Group g:r.groups()){
   if(g==null||g.key()==null||!OPEN_WORK_GROUPS.contains(g.key())||!seen.add(g.key())||g.count()==null||g.count()<0||g.count()>100000)throw new Violation("invalid_field",List.of("groups"));
   boolean blocks=BLOCKS_CARE.contains(g.key());if(blocks)blocking+=g.count();
   groups.add(m("key",g.key(),"count",g.count(),"blocksCare",blocks));
  }
  String note=r.note()==null||r.note().isBlank()?null:words(r.note(),500);int total=blocking;
  return db.command(a,cmd,"LEAVING_OPEN_WORK|"+id,r,()->{
   Map<String,Object> c=lock(id);
   if(!Set.of("REQUESTED","APPROVED").contains(c.get("status")))throw new Violation("invalid_transition");
   if(r.successorStaffId()!=null&&(r.successorStaffId().equals(c.get("staffId"))
     ||db.rows("SELECT 1 FROM medicuria_hr.staff WHERE id=? AND status<>'TERMINATED'",r.successorStaffId()).isEmpty()))throw new Violation("invalid_field",List.of("successorStaffId"));
   db.jdbc.update("INSERT INTO medicuria_hr.leaving_open_work(id,cell_id,facility_id,case_id,recorded_by,groups,blocking,successor_staff_id,note) VALUES (?,?,?,?,?,?::jsonb,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),id,a.id(),db.encode(groups),total,r.successorStaffId(),note);
   log(a,cmd,id,"OPEN_WORK",c.get("status"),(String)c.get("status"),m("groups",groups,"blocking",total,"successorStaffId",r.successorStaffId()==null?null:r.successorStaffId().toString()));
   return new Reply(200,view(a,id));
  });
 }

 // ---------------------------------------------------------------- checklist
 public Reply step(Actor a,UUID cmd,UUID id,String step,Step r){
  requireHr(a);
  if(!LeavingSettings.STEPS.contains(step))throw new Violation("not_found");
  if(r==null||r.state()==null||!Set.of("DONE","NOT_NEEDED","OPEN").contains(r.state()))throw new Violation("invalid_field",List.of("state"));
  // The open clinical work cannot be read here, so the person confirming must write who took it over.
  boolean noteNeeded=!"DONE".equals(r.state())||"CLINICAL_WORK".equals(step);
  String note=noteNeeded?words(r.note(),500):r.note()==null||r.note().isBlank()?null:r.note().strip();
  if(note!=null&&note.length()>500)throw new Violation("invalid_field",List.of("note"));
  return db.command(a,cmd,"LEAVING_STEP|"+id+"|"+step,r,()->{
   Map<String,Object> c=lock(id);
   if(!Set.of("REQUESTED","APPROVED").contains(c.get("status")))throw new Violation("invalid_transition");
   if("ROSTER".equals(step)&&!"OPEN".equals(r.state())&&!shifts(c).isEmpty())throw new Violation("leaving_shifts_remain");
   db.jdbc.update("INSERT INTO medicuria_hr.leaving_steps(id,cell_id,facility_id,case_id,step,state,note,confirmed_by) VALUES (?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),id,step,r.state(),note,a.id());
   log(a,cmd,id,"STEP",c.get("status"),(String)c.get("status"),m("step",step,"state",r.state()));
   return new Reply(200,view(a,id));
  });
 }
 /** Every shift after the person's last day becomes a vacancy on its roster, so the head sees the gap and can give it to somebody else. */
 public Reply vacateShifts(Actor a,UUID cmd,UUID id){
  requireHr(a);
  return db.command(a,cmd,"LEAVING_VACATE|"+id,m("id",id.toString()),()->{
   Map<String,Object> c=lock(id);
   if(!"APPROVED".equals(c.get("status")))throw new Violation("invalid_transition");
   for(Map<String,Object> s:shifts(c)){
    db.rows("SELECT id FROM medicuria_hr.rosters WHERE id=? FOR UPDATE",s.get("rosterId"));
    db.jdbc.update("UPDATE medicuria_hr.roster_shifts SET staff_id=NULL WHERE id=? AND staff_id=?",s.get("shiftId"),c.get("staffId"));
    db.audit(a,cmd,"ROSTER",(UUID)s.get("rosterId"),"VACATE_SHIFT",(String)s.get("rosterStatus"),(String)s.get("rosterStatus"),((Number)s.get("rosterVersion")).longValue(),
     m("shiftId",s.get("shiftId").toString(),"leavingId",id.toString()));
   }
   return new Reply(200,view(a,id));
  });
 }
 /** Shifts that start after the person has gone: after the hour on the last day, or from now on for an urgent removal. */
 private List<Map<String,Object>> shifts(Map<String,Object> c){
  Instant from=c.get("urgentAt")!=null?Instant.parse((String)c.get("urgentAt")):endOf(LocalDate.parse((String)c.get("lastDay")));
  return db.rows("SELECT s.id AS shift_id,s.starts_at,s.ends_at,t.code AS shift_code,d.name AS department,r.id AS roster_id,r.status AS roster_status,r.version AS roster_version "
   +"FROM medicuria_hr.roster_shifts s JOIN medicuria_hr.rosters r ON r.id=s.roster_id JOIN medicuria_hr.shift_templates t ON t.id=s.template_id "
   +"JOIN medicuria_hr.departments d ON d.id=r.department_id WHERE s.staff_id=? AND s.starts_at>=? AND r.status IN ('DRAFT','SUBMITTED','PUBLISHED') ORDER BY s.starts_at,s.id",
   c.get("staffId"),Timestamp.from(from));
 }

 // ---------------------------------------------------------------- the sign-in
 private Instant endOf(LocalDate lastDay){
  int hour=LeavingSettings.endHour(db);
  return (hour==24?lastDay.plusDays(1).atStartOfDay():lastDay.atTime(hour,0)).atZone(db.zone()).toInstant();
 }
 /** Writes the order to the sign-in service in the transaction of the decision; LeavingWorker sends it when it is due. */
 private void order(Actor a,UUID cmd,UUID caseId,String action,Instant due){
  UUID id=part(cmd,"order|"+action);
  db.jdbc.update("INSERT INTO medicuria_hr.leaving_access_orders(id,cell_id,facility_id,case_id,action,authorised_by,due_at,next_attempt_at) VALUES (?,?,?,?,?,?,?,?)",
   id,a.cell(),a.facility(),caseId,action,a.id(),Timestamp.from(due),Timestamp.from(due));
  log(a,cmd,caseId,"ACCESS_"+action,null,"WAITING",m("orderId",id.toString(),"dueAt",due.toString()));
 }
 /** Works out when the employment and the sign-in end, once, and writes the order to close. */
 void plan(Actor a,UUID cmd,UUID id){
  Map<String,Object> c=db.one("SELECT * FROM medicuria_hr.leaving_cases WHERE id=? FOR UPDATE",id);
  if(!"APPROVED".equals(c.get("status"))||c.get("accessEndsAt")!=null)return;
  Instant ends=endOf(LocalDate.parse((String)c.get("lastDay")));
  Instant now=db.clock.instant(),access=c.get("urgentAt")!=null&&now.isBefore(ends)?now:ends;
  db.jdbc.update("UPDATE medicuria_hr.leaving_cases SET employment_ends_at=?,access_ends_at=?,version=version+1 WHERE id=?",Timestamp.from(ends),Timestamp.from(access),id);
  order(a,cmd,id,"CLOSE",access);
 }
 /**
  * Somebody who came back (REHIRE on the same staff record) or who stays after all: asks the sign-in service to propose the account again. The
  * staff ID stays the same. The proposal gives no access until a second person approves it in Administration.
  */
 public Reply askAccessAgain(Actor a,UUID cmd,UUID id){
  requireHr(a);
  return db.command(a,cmd,"LEAVING_REOPEN|"+id,m("id",id.toString()),()->{
   Map<String,Object> c=lock(id);
   String st=(String)db.one("SELECT status FROM medicuria_hr.staff WHERE id=?",c.get("staffId")).get("status");
   boolean stays=Set.of("REFUSED","CANCELLED").contains(c.get("status")),
    back=!db.rows("SELECT 1 FROM medicuria_hr.staff_changes WHERE id=? AND status='APPLIED'",id).isEmpty()&&!"TERMINATED".equals(st);
   if(!(stays||back)||db.rows("SELECT 1 FROM medicuria_hr.leaving_access_orders WHERE case_id=? AND action IN ('SUSPEND','CLOSE') AND state='CONFIRMED'",id).isEmpty()
      ||!db.rows("SELECT 1 FROM medicuria_hr.leaving_access_orders WHERE case_id=? AND action='REOPEN'",id).isEmpty())throw new Violation("invalid_transition");
   order(a,cmd,id,"REOPEN",db.clock.instant());
   return new Reply(200,view(a,id));
  });
 }

 // ---------------------------------------------------------------- reads
 public Map<String,Object> ofStaff(Actor a,UUID staffId){
  a.require(Perm.STAFF_READ);
  return db.scoped(a,()->{
   if(db.rows("SELECT 1 FROM medicuria_hr.staff WHERE id=?",staffId).isEmpty())throw new Violation("not_found");
   List<Map<String,Object>> c=db.rows("SELECT id FROM medicuria_hr.leaving_cases WHERE staff_id=? ORDER BY recorded_at DESC,id LIMIT 1",staffId);
   return m("leaving",c.isEmpty()?null:view(a,(UUID)c.getFirst().get("id")),"secondPersonRequired",LeavingSettings.secondPerson(db)||!HrLimits.mayBeAlone(db,staffId));   // V1566
  });
 }
 public Map<String,Object> get(Actor a,UUID id){a.require(Perm.STAFF_READ);return db.scoped(a,()->view(a,id));}
 /** People leaving: open cases by last day first (status OPEN, the default), or the finished ones (FINISHED). */
 public Map<String,Object> list(Actor a,String status,int page,int size){
  a.require(Perm.STAFF_READ);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  if(status!=null&&!Set.of("OPEN","FINISHED").contains(status))throw new Violation("invalid_field",List.of("status"));
  boolean finished="FINISHED".equals(status);
  return db.scoped(a,()->{
   String where=" WHERE c.status IN ("+(finished?"'COMPLETED','CANCELLED','REFUSED'":"'REQUESTED','APPROVED'")+")";
   String from=" FROM medicuria_hr.leaving_cases c JOIN medicuria_hr.staff s ON s.id=c.staff_id JOIN medicuria_hr.departments d ON d.id=s.department_id JOIN medicuria_hr.positions p ON p.id=s.position_id";
   long total=db.jdbc.queryForObject("SELECT count(*)"+from+where,Long.class);
   List<Map<String,Object>> items=db.rows("SELECT c.id,c.staff_id,s.staff_number,s.given_name,s.family_name,d.name AS department,p.title AS position_title,c.reason_kind,c.last_day,c.status,c.urgent_at,c.access_ends_at"
    +from+where+" ORDER BY "+(finished?"c.last_day DESC":"c.last_day")+",s.family_name,c.id LIMIT ? OFFSET ?",size,(long)page*size);
   List<String> required=LeavingSettings.requiredSteps(db);
   for(Map<String,Object> i:items){
    UUID id=(UUID)i.get("id");Map<String,Map<String,Object>> now=latest(id);
    i.put("stepsRequired",required.size());i.put("stepsDone",required.stream().filter(s->now.containsKey(s)&&!"OPEN".equals(now.get(s).get("state"))).count());
    i.put("access",access(id));
   }
   return db.pageOf(items,page,size,total);
  });
 }
 /** The latest state of every step. Steps are only added, so the newest row counts. */
 private Map<String,Map<String,Object>> latest(UUID id){
  Map<String,Map<String,Object>> out=new LinkedHashMap<>();
  for(Map<String,Object> s:db.rows("SELECT DISTINCT ON (l.step) l.step,l.state,l.note,l.confirmed_at,btrim(coalesce(p.given_name,'')||' '||coalesce(p.family_name,'')) AS confirmed_by_name FROM medicuria_hr.leaving_steps l "
    +"LEFT JOIN LATERAL (SELECT given_name,family_name FROM medicuria_hr.staff x WHERE x.user_ref=l.confirmed_by ORDER BY (x.status='TERMINATED'),x.id LIMIT 1) p ON true WHERE l.case_id=? ORDER BY l.step,l.confirmed_at DESC,l.id",id))out.put((String)s.get("step"),s);
  return out;
 }
 /** What is known of the sign-in. Only an answer of the sign-in service makes it CLOSED; an order that is due and unanswered is NOT_CLOSED_YET. */
 private Map<String,Object> access(UUID id){
  List<Map<String,Object>> o=db.rows("SELECT action,state,due_at,attempts,last_error,result,confirmed_at FROM medicuria_hr.leaving_access_orders WHERE case_id=? AND state<>'WITHDRAWN' ORDER BY ordered_at",id);
  Map<String,Object> reopen=null,closed=null,suspended=null,due=null,planned=null;Instant now=db.clock.instant();
  for(Map<String,Object> x:o){
   boolean confirmed="CONFIRMED".equals(x.get("state"));String action=(String)x.get("action");
   if("REOPEN".equals(action))reopen=x;
   else if(confirmed&&("CLOSE".equals(action)||Set.of("CLOSED","LOCKED","NO_SIGN_IN").contains(x.get("result"))))closed=x;
   else if(confirmed)suspended=x;
   else if(!Instant.parse((String)x.get("dueAt")).isAfter(now))due=x;
   else planned=x;
  }
  Map<String,Object> src;String state;
  if(reopen!=null){src=reopen;state="CONFIRMED".equals(reopen.get("state"))?"ASKED_AGAIN":"ASKING_AGAIN";}
  else if(closed!=null){src=closed;state="CLOSED";}
  // Suspended is already no access; the final closure may still be on its way.
  else if(suspended!=null){src=suspended;state="SUSPENDED";}
  else if(due!=null){src=due;state="NOT_CLOSED_YET";}
  else if(planned!=null){src=planned;state="CLOSES_LATER";}
  else return m("state","OPEN");
  return m("state",state,"dueAt",src.get("dueAt"),"attempts",src.get("attempts"),"lastError",src.get("lastError"),"result",src.get("result"),"confirmedAt",src.get("confirmedAt"));
 }
 /** The case as the screen shows it. A completed case keeps the list of required steps it was closed with, whatever the setting says now. */
 private Map<String,Object> view(Actor a,UUID id){
  Map<String,Object> c=db.one("SELECT c.id,c.staff_id,s.staff_number,s.staff_id AS sign_in_id,s.user_ref AS account_ref,c.open_work_rule,s.given_name,s.family_name,s.status AS staff_status,d.name AS department,p.title AS position_title,c.reason_kind,c.reason,c.last_day,c.status,"
   +"c.recorded_at,c.recorded_by,c.second_person_required,c.decided_at,c.urgent_at,c.urgent_reason,c.employment_ends_at,c.access_ends_at,c.cancel_reason,c.completed_at,c.required_steps,c.version,h.status AS change_status "
   +"FROM medicuria_hr.leaving_cases c JOIN medicuria_hr.staff s ON s.id=c.staff_id JOIN medicuria_hr.departments d ON d.id=s.department_id JOIN medicuria_hr.positions p ON p.id=s.position_id "
   +"JOIN medicuria_hr.staff_changes h ON h.id=c.change_id WHERE c.id=?",id);
  UUID staffId=(UUID)c.get("staffId");
  boolean own=Boolean.TRUE.equals(db.jdbc.queryForObject("SELECT medicuria_hr.leaving_is_own(?)",Boolean.class,staffId)),mine=a.id().equals(c.remove("recordedBy"));
  boolean open=Set.of("REQUESTED","APPROVED").contains(c.get("status")),approved="APPROVED".equals(c.get("status"));
  String fixed=(String)c.remove("requiredSteps");
  List<String> required=fixed!=null?Arrays.asList(fixed.split(",")):LeavingSettings.requiredSteps(db);
  Map<String,Map<String,Object>> now=latest(id);List<Map<String,Object>> steps=new ArrayList<>();
  for(String s:LeavingSettings.STEPS){
   Map<String,Object> x=now.get(s);
   steps.add(m("step",s,"required",required.contains(s),"state",x==null?"OPEN":x.get("state"),"note",x==null?null:x.get("note"),"confirmedAt",x==null?null:x.get("confirmedAt"),
    "confirmedByName",x==null||"".equals(x.get("confirmedByName"))?null:x.get("confirmedByName")));
  }
  c.put("steps",steps);
  Map<String,Object> access=access(id);c.put("access",access);
  c.put("shiftsAfter",open?shifts(c).stream().map(s->m("startsAt",s.get("startsAt"),"endsAt",s.get("endsAt"),"shiftCode",s.get("shiftCode"),"department",s.get("department"))).toList():List.of());
  c.put("leads",db.rows("SELECT l.name AS department,CASE WHEN l.head_staff_id=? THEN 'HEAD' ELSE 'ASSISTANT' END AS post FROM medicuria_hr.department_leads(?,?) l WHERE ? IN (l.head_staff_id,l.assistant_staff_id)",
   staffId,a.id(),java.sql.Date.valueOf(LocalDate.ofInstant(db.clock.instant(),db.zone())),staffId));
  List<Map<String,Object>> pay=db.rows("SELECT status FROM medicuria_hr.final_settlements WHERE staff_id=? AND last_day=? AND status<>'CORRECTED' ORDER BY created_at DESC LIMIT 1",staffId,java.sql.Date.valueOf((String)c.get("lastDay")));
  c.put("finalPayStatus",pay.isEmpty()?null:pay.getFirst().get("status"));
  // This service cannot read the clinical tables. The page reads the counts at the clinical service (accountRef names the person there) and
  // records them here; "recorded" null means nobody has, which is unknown and never "none".
  Map<String,Object> work=openWork(id);boolean blocks=fixed!=null?"BLOCK".equals(c.get("openWorkRule")):LeavingSettings.openWorkBlocks(db);
  c.put("clinicalWork",m("readable",false,"rule",blocks?"BLOCK":"WARN","recorded",work,
   "remains",work==null||((Number)work.get("blocking")).intValue()>0&&work.get("successorStaffId")==null));
  boolean hr=!own&&(a.has(Perm.STAFF_MANAGE)||a.has(Perm.STAFF_APPROVE)),taken=Set.of("CLOSED","SUSPENDED").contains(access.get("state")),ended="APPLIED".equals(c.get("changeStatus"));
  boolean leader=!own&&DecisionRules.decidesStaffChanges(db,a);
  c.put("can",m("decide","REQUESTED".equals(c.get("status"))&&!mine&&leader,"confirmSteps",hr&&open,"urgent",hr&&open&&c.get("urgentAt")==null&&!"CLOSED".equals(access.get("state")),
   "vacateShifts",hr&&approved,"cancel",approved&&leader&&"SCHEDULED".equals(c.get("changeStatus")),"complete",hr&&approved&&ended,
   "askAccessAgain",hr&&taken&&(Set.of("REFUSED","CANCELLED").contains(c.get("status"))||ended&&!"TERMINATED".equals(c.get("staffStatus")))));
  return c;
 }

 // ---------------------------------------------------------------- the background step (LeavingWorker)
 record Work(UUID cell,UUID facility,String kind,UUID id,UUID onBehalfOf){
  /** The person who decided: the audit names them, and the database refuses the step if the case were about them. A confidential file must
   *  be closed like any other, so this step may read it; it shows and logs no name. */
  Actor actor(){return new Actor(onBehalfOf,cell,facility,Set.of(Perm.STAFF_APPROVE,Perm.CONFIDENTIAL_READ));}
 }
 record Order(UUID id,UUID cell,UUID facility,String action,UUID authorisedBy,UUID userRef,String staffId){}
 List<Work> due(int limit){
  return db.jdbc.query("SELECT cell_id,facility_id,work,id,on_behalf_of FROM medicuria_hr.leaving_work(?)",
   (r,n)->new Work(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getString(3),r.getObject(4,UUID.class),r.getObject(5,UUID.class)),limit);
 }
 void planDue(Work w){Actor a=w.actor();db.scoped(a,()->{plan(a,part(w.id(),"plan"),w.id());return true;});}
 /** Ends the employment through the existing step: status, contracts, badge, audit. The same command id every time. */
 void endDue(Work w){staff.applyChange(w.actor(),part(w.id(),"end"),w.id());}
 /** Takes the order for one try and sets the time of the next, so two running services do not send it at once. Empty when somebody else has it. */
 Optional<Order> claim(Work w){
  Actor a=w.actor();
  return db.scoped(a,()->{
   List<Map<String,Object>> r=db.rows("UPDATE medicuria_hr.leaving_access_orders SET attempts=attempts+1,next_attempt_at=clock_timestamp()+least(interval '15 minutes',interval '15 seconds'*power(2,least(attempts,6))) "
    +"WHERE id=? AND state='WAITING' AND next_attempt_at<=clock_timestamp() RETURNING action,case_id",w.id());
   if(r.isEmpty())return Optional.<Order>empty();
   Map<String,Object> s=db.one("SELECT s.user_ref,s.staff_id AS sign_in_id FROM medicuria_hr.leaving_cases c JOIN medicuria_hr.staff s ON s.id=c.staff_id WHERE c.id=?",r.getFirst().get("caseId"));
   return Optional.of(new Order(w.id(),w.cell(),w.facility(),(String)r.getFirst().get("action"),w.onBehalfOf(),(UUID)s.get("userRef"),(String)s.get("signInId")));
  });
 }
 void answered(Work w,String result){settle(w,result,null);}
 void failed(Work w,String error){settle(w,null,error);}
 /** Records the answer to an order. An order already confirmed is left alone, so a late second answer changes nothing. */
 private void settle(Work w,String result,String error){
  Actor a=w.actor();
  db.scoped(a,()->{
   int n=result!=null?db.jdbc.update("UPDATE medicuria_hr.leaving_access_orders SET state='CONFIRMED',result=?,confirmed_at=clock_timestamp(),last_error=NULL WHERE id=? AND state='WAITING'",result,w.id())
    :db.jdbc.update("UPDATE medicuria_hr.leaving_access_orders SET last_error=? WHERE id=? AND state='WAITING'",error,w.id());
   if(n==1&&result!=null){
    Map<String,Object> o=db.one("SELECT case_id,action FROM medicuria_hr.leaving_access_orders WHERE id=?",w.id());
    log(a,part(w.id(),"answer"),(UUID)o.get("caseId"),"ACCESS_CONFIRMED","WAITING","CONFIRMED",m("orderId",w.id().toString(),"action",o.get("action"),"result",result));
   }
   return true;
  });
 }
}
