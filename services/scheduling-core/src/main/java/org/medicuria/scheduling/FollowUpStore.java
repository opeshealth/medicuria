package org.medicuria.scheduling;

import java.time.LocalDate;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.scheduling.SchedulingApplication.*;

/**
 * Doctor follow-ups (V100). m02:waitlist asks for one (the doctor); the requester reads their own, m02:read reads the facility's
 * (reception books them). Linking an appointment, closing (DONE) and cancelling are versioned. Every write keeps one reply per
 * Idempotency-Key in medicuria_schedule.commands and writes its audit event and outbox row in the same transaction.
 * A call outcome and a move to a new date are kept as append-only follow_up_events (V569). The waiting-list entry written with a
 * follow-up stays in step: a move changes its wished window, and booking, closing or cancelling the follow-up takes it off the list.
 * "Where it stands" is computed on read: the linked appointment's status, else MISSED when the due date has passed, else DUE.
 */
@Service
public class FollowUpStore {
 /** waitlistId is optional: the waiting-list entry of the same patient, written just before for the same follow-up. */
 public record NewFollowUp(UUID patientRef,LocalDate dueOn,String reason,String contactPhone,UUID waitlistId){
  public NewFollowUp(UUID patientRef,LocalDate dueOn,String reason,String contactPhone){this(patientRef,dueOn,reason,contactPhone,null);}
 }
 /** outcome goes with CALL, dueOn with MOVE, appointmentId with LINK. */
 public record Change(String action,long expectedVersion,UUID appointmentId,String outcome,LocalDate dueOn){
  public Change(String action,long expectedVersion,UUID appointmentId){this(action,expectedVersion,appointmentId,null,null);}
 }
 /** What happened on the call, as drawn. "Not called" is the absence of a call and is never recorded. */
 static final Set<String> CALL_OUTCOMES=Set.of("PATIENT_COMING","NO_ANSWER","PATIENT_BETTER","SENT_ELSEWHERE");
 private static final String PHONE="\\+?[0-9 ()-]{6,32}";
 private final SchedulingStore store;private final JdbcTemplate jdbc;private final JsonMapper json;
 public FollowUpStore(SchedulingStore store,JdbcTemplate jdbc,JsonMapper json){this.store=store;this.jdbc=jdbc;this.json=json;}

 /**
  * Runs a change once per command id, in one transaction with its audit and outbox rows. A repeat gets the first answer; the same id with other
  * content is refused.
  */
 private SchedulingStore.Reply command(Actor a,UUID key,String name,Object req,java.util.function.Supplier<SchedulingStore.Reply> op){
  if(key==null)throw new Denied("idempotency_key_required");
  String hash=SchedulingStore.sha(name+"|"+json.writeValueAsString(req));
  return store.scoped(a,()->{
   jdbc.update("INSERT INTO medicuria_schedule.commands(cell_id,facility_id,actor_id,command_id,request_hash) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",
    a.cell(),a.facility(),a.id(),key,hash);
   var last=jdbc.queryForMap("SELECT request_hash,response::text AS response,http_status FROM medicuria_schedule.commands "+
    "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",a.cell(),a.facility(),a.id(),key);
   if(!hash.equals(last.get("request_hash")))throw new Denied("idempotency_collision");
   if(last.get("http_status")!=null)return new SchedulingStore.Reply(((Number)last.get("http_status")).intValue(),json.readValue((String)last.get("response"),Map.class));
   var r=op.get();
   jdbc.update("UPDATE medicuria_schedule.commands SET response=?::jsonb,http_status=? WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    json.writeValueAsString(r.body()),r.status(),a.cell(),a.facility(),a.id(),key);
   return r;
  });
 }
 /** Today in the hospital's time zone (M02 facility settings, or the zone given at installation until one is saved). */
 public LocalDate today(Actor a,java.time.Clock clock){
  return LocalDate.now(clock.withZone(store.scoped(a,()->store.zoneOf(a))));
 }
 /** The hospital's time zone, read inside the command's own transaction, as in today(). */
 private java.time.ZoneId zone(Actor a){return store.zoneOf(a);}
 private void audit(Actor a,UUID cmd,UUID id,String action,long version){audit(a,cmd,"follow_up",id,action,version);}
 /** Writes the audit row and the outbox event together, in the caller's transaction. */
 private void audit(Actor a,UUID cmd,String type,UUID id,String action,long version){
  UUID evt=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_schedule.audit_events(id,cell_id,facility_id,aggregate_type,aggregate_id,action,version,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?,?)",
   evt,a.cell(),a.facility(),type,id,action,version,a.id(),cmd);
  // ids only: no patient, reason or phone in the integration event
  jdbc.update("INSERT INTO medicuria_schedule.outbox(id,cell_id,facility_id,aggregate_id,event_type,payload) VALUES(?,?,?,?,?,?::jsonb)",
   evt,a.cell(),a.facility(),id,"m02."+type+"."+action,json.writeValueAsString(Map.of("id",id.toString(),"version",version,"action",action)));
 }
 private static final String SELECT="SELECT f.id,f.patient_ref,f.due_on,f.reason,f.contact_phone,f.status,f.appointment_id,f.version,f.requested_by,f.created_at,"+
  "a.status AS appointment_status,(SELECT s.starts_at FROM medicuria_schedule.slots s WHERE s.cell_id=a.cell_id AND s.facility_id=a.facility_id AND s.id=a.slot_id) AS appointment_at,"+
  "f.waitlist_id,w.status AS waitlist_status,c.outcome AS call_outcome,c.recorded_at AS call_at,"+
  "(SELECT e.from_due FROM medicuria_schedule.follow_up_events e WHERE e.cell_id=f.cell_id AND e.facility_id=f.facility_id AND e.follow_up_id=f.id AND e.kind='MOVE' ORDER BY e.recorded_at,e.id LIMIT 1) AS first_due "+
  "FROM medicuria_schedule.follow_ups f LEFT JOIN medicuria_schedule.appointments a ON a.cell_id=f.cell_id AND a.facility_id=f.facility_id AND a.id=f.appointment_id "+
  "LEFT JOIN medicuria_schedule.waitlist w ON w.cell_id=f.cell_id AND w.facility_id=f.facility_id AND w.id=f.waitlist_id "+
  "LEFT JOIN LATERAL (SELECT e.outcome,e.recorded_at FROM medicuria_schedule.follow_up_events e WHERE e.cell_id=f.cell_id AND e.facility_id=f.facility_id AND e.follow_up_id=f.id AND e.kind='CALL' "+
  "ORDER BY e.recorded_at DESC,e.id LIMIT 1) c ON true ";
 private static boolean mayClose(Actor a,Object requestedBy){return a.id().equals(requestedBy)||a.grants().contains("m02:cancel");}
 private static boolean mayCall(Actor a,Object requestedBy){return a.grants().contains("m02:waitlist")&&(a.id().equals(requestedBy)||a.grants().contains("m02:read"));}
 /** The follow-up as the screen shows it. "stands" is worked out from the status, the linked appointment and the due day. */
 private Map<String,Object> view(Actor a,Map<String,Object> r,LocalDate today){
  var m=new LinkedHashMap<String,Object>();
  m.put("followUpId",r.get("id"));m.put("patientRef",r.get("patient_ref"));m.put("dueOn",String.valueOf(r.get("due_on")));
  m.put("reason",r.get("reason"));m.put("contactPhone",r.get("contact_phone"));m.put("status",r.get("status"));
  m.put("appointmentId",r.get("appointment_id"));m.put("appointmentStatus",r.get("appointment_status"));
  m.put("appointmentAt",r.get("appointment_at")==null?null:((java.sql.Timestamp)r.get("appointment_at")).toInstant().toString());
  m.put("version",((Number)r.get("version")).longValue());m.put("requestedBy",r.get("requested_by"));
  m.put("createdAt",((java.sql.Timestamp)r.get("created_at")).toInstant().toString());
  String st=(String)r.get("status"),ap=(String)r.get("appointment_status");
  LocalDate due=LocalDate.parse(String.valueOf(r.get("due_on")));
  m.put("stands",!"OPEN".equals(st)?st:"FULFILLED".equals(ap)?"DONE":"NO_SHOW".equals(ap)?"MISSED":ap!=null&&!"CANCELLED".equals(ap)?"BOOKED":due.isBefore(today)?"MISSED":"DUE");
  // Came: the linked appointment says the patient arrived. "stands" keeps its V100 values for the readers that know them.
  m.put("came","ARRIVED".equals(ap)||"FULFILLED".equals(ap));
  m.put("originalDueOn",r.get("first_due")==null?m.get("dueOn"):String.valueOf(r.get("first_due")));
  m.put("waitlistId",r.get("waitlist_id"));m.put("waitlistStatus",r.get("waitlist_status"));
  m.put("lastCallOutcome",r.get("call_outcome"));
  m.put("lastCallAt",r.get("call_at")==null?null:((java.sql.Timestamp)r.get("call_at")).toInstant().toString());
  // What this caller may do with it, so a page never offers a button the service refuses. change() checks again.
  boolean open="OPEN".equals(st);
  m.put("viewerMayClose",open&&mayClose(a,r.get("requested_by")));m.put("viewerMayCall",open&&mayCall(a,r.get("requested_by")));
  return m;
 }
 private Map<String,Object> one(Actor a,UUID id,LocalDate today){
  var l=jdbc.queryForList(SELECT+"WHERE f.cell_id=? AND f.facility_id=? AND f.id=?",a.cell(),a.facility(),id);
  if(l.isEmpty())throw new Denied("not_found");
  return view(a,l.get(0),today);
 }
 /** Records that a patient should come back on a day. Refuses a day before yesterday and a waiting-list entry of another patient. Needs m02:waitlist. */
 public SchedulingStore.Reply create(Actor a,UUID key,NewFollowUp r,LocalDate today){
  a.require("m02:waitlist");
  if(r==null||r.patientRef()==null||r.dueOn()==null||r.reason()==null)throw new Denied("invalid_follow_up");
  String why=r.reason().trim(),phone=r.contactPhone()==null||r.contactPhone().isBlank()?null:r.contactPhone().trim();
  if(why.length()<2||why.length()>500||(phone!=null&&!phone.matches(PHONE))||r.dueOn().isBefore(today.minusDays(1)))throw new Denied("invalid_follow_up");
  return command(a,key,"follow-up",r,()->{
   if(r.waitlistId()!=null&&jdbc.queryForList("SELECT 1 FROM medicuria_schedule.waitlist WHERE cell_id=? AND facility_id=? AND id=? AND patient_ref=?",
     a.cell(),a.facility(),r.waitlistId(),r.patientRef()).isEmpty())throw new Denied("invalid_follow_up");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_schedule.follow_ups(id,cell_id,facility_id,patient_ref,due_on,reason,contact_phone,requested_by,last_actor,waitlist_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),r.patientRef(),java.sql.Date.valueOf(r.dueOn()),why,phone,a.id(),a.id(),r.waitlistId());
   audit(a,key,id,"requested",1);
   return new SchedulingStore.Reply(201,one(a,id,today));
  });
 }
 /** Follow-ups by due day. A person without m02:read sees only the ones they asked for. */
 public List<Map<String,Object>> list(Actor a,LocalDate from,LocalDate to,int limit,LocalDate today){return list(a,from,to,limit,today,null);}
 /**
  * Same list; with patient only that patient's. Whoever may read a patient's appointments (m02:read_patient) then sees the follow-ups every
  * doctor asked for, and those nobody has booked come first, the longest overdue at the top, so the limit never cuts one of them for a closed one.
  */
 public List<Map<String,Object>> list(Actor a,LocalDate from,LocalDate to,int limit,LocalDate today,UUID patient){
  boolean all=a.grants().contains("m02:read")||patient!=null&&a.grants().contains("m02:read_patient");
  if(!all)a.require("m02:waitlist");
  if(limit<1||limit>200)throw new Denied("invalid_limit");
  if(from!=null&&to!=null&&to.isBefore(from))throw new Denied("invalid_range");
  return store.scoped(a,()->jdbc.queryForList(SELECT+"WHERE f.cell_id=? AND f.facility_id=? AND (? OR f.requested_by=?) AND (?::uuid IS NULL OR f.patient_ref=?::uuid) "+
   "AND (?::date IS NULL OR f.due_on>=?::date) AND (?::date IS NULL OR f.due_on<=?::date) "+
   "ORDER BY CASE WHEN ?::uuid IS NULL OR f.status='OPEN' AND (a.status IS NULL OR a.status IN ('CANCELLED','NO_SHOW')) THEN 0 ELSE 1 END,f.due_on,f.id LIMIT ?",
   a.cell(),a.facility(),all,a.id(),patient,patient,from==null?null:java.sql.Date.valueOf(from),from==null?null:java.sql.Date.valueOf(from),
   to==null?null:java.sql.Date.valueOf(to),to==null?null:java.sql.Date.valueOf(to),patient,limit).stream().map(r->view(a,r,today)).toList());
 }
 /** Takes the waiting-list entry of a follow-up that is booked, closed or cancelled off the list; an entry that already ended is left as it is. */
 private void closeWait(Actor a,UUID key,Map<String,Object> wait,String reasonCode){
  if(wait==null||!Set.of("WAITING","OFFERED").contains(String.valueOf(wait.get("status"))))return;
  long next=((Number)wait.get("version")).longValue()+1;
  jdbc.update("UPDATE medicuria_schedule.waitlist SET status='CANCELLED',cancel_reason=?,offered_slot_id=NULL,offer_expires_at=NULL,updated_by=?,version=?,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",
   reasonCode,a.id(),next,a.cell(),a.facility(),wait.get("id"));
  audit(a,key,"waitlist",(UUID)wait.get("id"),"CANCELLED",next);
 }
 /**
  * MOVE: the follow-up is due on another day. An appointment still to come is moved on Appointments, not here; one that was cancelled or
  * missed is let go. The waiting-list entry, while still waiting, is wished for the whole new day at the hospital.
  */
 private void move(Actor a,UUID key,UUID id,Change c,Map<String,Object> r,Map<String,Object> wait,long next){
  UUID linked=(UUID)r.get("appointment_id");
  if(linked!=null){
   String at=jdbc.queryForObject("SELECT status FROM medicuria_schedule.appointments WHERE cell_id=? AND facility_id=? AND id=? FOR UPDATE",String.class,a.cell(),a.facility(),linked);
   if("FULFILLED".equals(at))throw new Denied("invalid_transition");
   if(!"CANCELLED".equals(at)&&!"NO_SHOW".equals(at))throw new Denied("follow_up_booked");
  }
  if(wait!=null&&"OFFERED".equals(wait.get("status")))throw new Denied("follow_up_offer_open");
  LocalDate due=LocalDate.parse(String.valueOf(r.get("due_on")));
  if(linked==null&&due.equals(c.dueOn()))throw new Denied("invalid_follow_up");
  jdbc.update("INSERT INTO medicuria_schedule.follow_up_events(id,cell_id,facility_id,follow_up_id,kind,from_due,to_due,released_appointment_id,recorded_by) VALUES(?,?,?,?,'MOVE',?,?,?,?)",
   UUID.randomUUID(),a.cell(),a.facility(),id,java.sql.Date.valueOf(due),java.sql.Date.valueOf(c.dueOn()),linked,a.id());
  jdbc.update("UPDATE medicuria_schedule.follow_ups SET due_on=?,appointment_id=NULL,version=?,last_actor=? WHERE cell_id=? AND facility_id=? AND id=?",
   java.sql.Date.valueOf(c.dueOn()),next,a.id(),a.cell(),a.facility(),id);
  if(wait==null||!"WAITING".equals(wait.get("status")))return;
  var z=zone(a);var from=java.sql.Timestamp.from(c.dueOn().atStartOfDay(z).toInstant());var until=java.sql.Timestamp.from(c.dueOn().plusDays(1).atStartOfDay(z).toInstant());
  // Already wished for exactly that day: nothing to change on the list.
  if(from.equals(wait.get("preferred_from"))&&until.equals(wait.get("preferred_until")))return;
  long waitNext=((Number)wait.get("version")).longValue()+1;
  jdbc.update("UPDATE medicuria_schedule.waitlist SET preferred_from=?,preferred_until=?,updated_by=?,version=?,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",
   from,until,a.id(),waitNext,a.cell(),a.facility(),wait.get("id"));
  audit(a,key,"waitlist",(UUID)wait.get("id"),"WINDOW_MOVED",waitNext);
 }
 /** LINK (m02:book: reception or the doctor books it), DONE, CANCEL and MOVE (the requester, or m02:cancel), CALL (m02:waitlist: the
  *  requester, or a reader of the facility's follow-ups, such as reception, who made the call). */
 public SchedulingStore.Reply change(Actor a,UUID key,UUID id,Change c,LocalDate today){
  if(c==null||c.action()==null||c.expectedVersion()<1)throw new Denied("invalid_follow_up");
  String act=c.action().trim().toUpperCase(Locale.ROOT);
  if(!Set.of("LINK","DONE","CANCEL","CALL","MOVE").contains(act))throw new Denied("invalid_follow_up");
  if("CALL".equals(act)&&(c.outcome()==null||!CALL_OUTCOMES.contains(c.outcome())))throw new Denied("invalid_follow_up");
  if("MOVE".equals(act)&&(c.dueOn()==null||c.dueOn().isBefore(today)))throw new Denied("invalid_follow_up");
  if("LINK".equals(act)){a.require("m02:book");if(c.appointmentId()==null)throw new Denied("invalid_follow_up");}
  return command(a,key,"follow-up/"+id,c,()->{
   // The waiting-list entry is locked first, in the order accepting an offer locks the two rows, so they cannot wait for each other.
   var waits=jdbc.queryForList("SELECT w.id,w.status,w.version,w.preferred_from,w.preferred_until FROM medicuria_schedule.waitlist w WHERE w.cell_id=? AND w.facility_id=? "+
    "AND w.id=(SELECT f.waitlist_id FROM medicuria_schedule.follow_ups f WHERE f.cell_id=? AND f.facility_id=? AND f.id=?) FOR UPDATE",a.cell(),a.facility(),a.cell(),a.facility(),id);
   Map<String,Object> wait=waits.isEmpty()?null:waits.get(0);
   var l=jdbc.queryForList("SELECT status,version,requested_by,appointment_id,due_on FROM medicuria_schedule.follow_ups WHERE cell_id=? AND facility_id=? AND id=? FOR UPDATE",a.cell(),a.facility(),id);
   if(l.isEmpty())throw new Denied("not_found");
   var r=l.get(0);
   if("CALL".equals(act)?!mayCall(a,r.get("requested_by")):!"LINK".equals(act)&&!mayClose(a,r.get("requested_by")))throw new Denied("permission_denied");
   long v=((Number)r.get("version")).longValue();
   if(v!=c.expectedVersion())throw new Denied("stale_version");
   if(!"OPEN".equals(r.get("status"))||("LINK".equals(act)&&r.get("appointment_id")!=null))throw new Denied("invalid_transition");
   if("LINK".equals(act)){
    Integer same=jdbc.queryForObject("SELECT count(*) FROM medicuria_schedule.appointments a JOIN medicuria_schedule.follow_ups f ON f.cell_id=a.cell_id AND f.facility_id=a.facility_id "+
     "AND f.patient_ref=a.patient_ref WHERE a.cell_id=? AND a.facility_id=? AND a.id=? AND f.id=?",Integer.class,a.cell(),a.facility(),c.appointmentId(),id);
    if(same==null||same==0)throw new Denied("not_found");
    jdbc.update("UPDATE medicuria_schedule.follow_ups SET appointment_id=?,version=?,last_actor=? WHERE cell_id=? AND facility_id=? AND id=?",c.appointmentId(),v+1,a.id(),a.cell(),a.facility(),id);
    closeWait(a,key,wait,"FOLLOW_UP_BOOKED");
   }else if("CALL".equals(act)){
    jdbc.update("INSERT INTO medicuria_schedule.follow_up_events(id,cell_id,facility_id,follow_up_id,kind,outcome,recorded_by) VALUES(?,?,?,?,'CALL',?,?)",
     UUID.randomUUID(),a.cell(),a.facility(),id,c.outcome(),a.id());
    jdbc.update("UPDATE medicuria_schedule.follow_ups SET version=?,last_actor=? WHERE cell_id=? AND facility_id=? AND id=?",v+1,a.id(),a.cell(),a.facility(),id);
   }else if("MOVE".equals(act))move(a,key,id,c,r,wait,v+1);
   else{
    jdbc.update("UPDATE medicuria_schedule.follow_ups SET status=?,version=?,last_actor=? WHERE cell_id=? AND facility_id=? AND id=?",
    "DONE".equals(act)?"DONE":"CANCELLED",v+1,a.id(),a.cell(),a.facility(),id);
    closeWait(a,key,wait,"DONE".equals(act)?"FOLLOW_UP_DONE":"FOLLOW_UP_CANCELLED");
   }
   audit(a,key,id,act.toLowerCase(Locale.ROOT),v+1);
   return new SchedulingStore.Reply(200,one(a,id,today));
  });
 }
}
