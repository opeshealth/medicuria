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
 * "Where it stands" is computed on read: the linked appointment's status, else MISSED when the due date has passed, else DUE.
 */
@Service
public class FollowUpStore {
 public record NewFollowUp(UUID patientRef,LocalDate dueOn,String reason,String contactPhone){}
 public record Change(String action,long expectedVersion,UUID appointmentId){}
 private static final String PHONE="\\+?[0-9 ()-]{6,32}";
 private final SchedulingStore store;private final JdbcTemplate jdbc;private final JsonMapper json;
 public FollowUpStore(SchedulingStore store,JdbcTemplate jdbc,JsonMapper json){this.store=store;this.jdbc=jdbc;this.json=json;}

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
 /** Today in the facility's configured time zone (M02 facility settings); until a zone is set, the server clock's date. */
 public LocalDate today(Actor a,java.time.Clock clock){
  var tz=store.scoped(a,()->jdbc.queryForList("SELECT time_zone FROM medicuria_schedule.facility_settings WHERE cell_id=? AND facility_id=?",String.class,a.cell(),a.facility()));
  java.time.ZoneId z=tz.isEmpty()||tz.get(0)==null?clock.getZone():java.time.ZoneId.of(tz.get(0));
  return LocalDate.now(clock.withZone(z));
 }
 private void audit(Actor a,UUID cmd,UUID id,String action,long version){
  UUID evt=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_schedule.audit_events(id,cell_id,facility_id,aggregate_type,aggregate_id,action,version,actor_id,command_id) VALUES(?,?,?,'follow_up',?,?,?,?,?)",
   evt,a.cell(),a.facility(),id,action,version,a.id(),cmd);
  // ids only: no patient, reason or phone in the integration event
  jdbc.update("INSERT INTO medicuria_schedule.outbox(id,cell_id,facility_id,aggregate_id,event_type,payload) VALUES(?,?,?,?,?,?::jsonb)",
   evt,a.cell(),a.facility(),id,"m02.follow_up."+action,json.writeValueAsString(Map.of("id",id.toString(),"version",version,"action",action)));
 }
 private static final String SELECT="SELECT f.id,f.patient_ref,f.due_on,f.reason,f.contact_phone,f.status,f.appointment_id,f.version,f.requested_by,f.created_at,"+
  "a.status AS appointment_status,(SELECT s.starts_at FROM medicuria_schedule.slots s WHERE s.cell_id=a.cell_id AND s.facility_id=a.facility_id AND s.id=a.slot_id) AS appointment_at "+
  "FROM medicuria_schedule.follow_ups f LEFT JOIN medicuria_schedule.appointments a ON a.cell_id=f.cell_id AND a.facility_id=f.facility_id AND a.id=f.appointment_id ";
 private Map<String,Object> view(Map<String,Object> r,LocalDate today){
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
  return m;
 }
 private Map<String,Object> one(Actor a,UUID id,LocalDate today){
  var l=jdbc.queryForList(SELECT+"WHERE f.cell_id=? AND f.facility_id=? AND f.id=?",a.cell(),a.facility(),id);
  if(l.isEmpty())throw new Denied("not_found");
  return view(l.get(0),today);
 }
 public SchedulingStore.Reply create(Actor a,UUID key,NewFollowUp r,LocalDate today){
  a.require("m02:waitlist");
  if(r==null||r.patientRef()==null||r.dueOn()==null||r.reason()==null)throw new Denied("invalid_follow_up");
  String why=r.reason().trim(),phone=r.contactPhone()==null||r.contactPhone().isBlank()?null:r.contactPhone().trim();
  if(why.length()<2||why.length()>500||(phone!=null&&!phone.matches(PHONE))||r.dueOn().isBefore(today.minusDays(1)))throw new Denied("invalid_follow_up");
  return command(a,key,"follow-up",r,()->{
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_schedule.follow_ups(id,cell_id,facility_id,patient_ref,due_on,reason,contact_phone,requested_by,last_actor) VALUES(?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),r.patientRef(),java.sql.Date.valueOf(r.dueOn()),why,phone,a.id(),a.id());
   audit(a,key,id,"requested",1);
   return new SchedulingStore.Reply(201,one(a,id,today));
  });
 }
 public List<Map<String,Object>> list(Actor a,LocalDate from,LocalDate to,int limit,LocalDate today){
  boolean all=a.grants().contains("m02:read");
  if(!all)a.require("m02:waitlist");
  if(limit<1||limit>200)throw new Denied("invalid_limit");
  if(from!=null&&to!=null&&to.isBefore(from))throw new Denied("invalid_range");
  return store.scoped(a,()->jdbc.queryForList(SELECT+"WHERE f.cell_id=? AND f.facility_id=? AND (? OR f.requested_by=?) "+
   "AND (?::date IS NULL OR f.due_on>=?::date) AND (?::date IS NULL OR f.due_on<=?::date) ORDER BY f.due_on,f.id LIMIT ?",
   a.cell(),a.facility(),all,a.id(),from==null?null:java.sql.Date.valueOf(from),from==null?null:java.sql.Date.valueOf(from),
   to==null?null:java.sql.Date.valueOf(to),to==null?null:java.sql.Date.valueOf(to),limit).stream().map(r->view(r,today)).toList());
 }
 /** LINK (m02:book: reception or the doctor books it), DONE and CANCEL (the requester, or m02:cancel). */
 public SchedulingStore.Reply change(Actor a,UUID key,UUID id,Change c,LocalDate today){
  if(c==null||c.action()==null||c.expectedVersion()<1)throw new Denied("invalid_follow_up");
  String act=c.action().trim().toUpperCase(Locale.ROOT);
  if(!Set.of("LINK","DONE","CANCEL").contains(act))throw new Denied("invalid_follow_up");
  if("LINK".equals(act)){a.require("m02:book");if(c.appointmentId()==null)throw new Denied("invalid_follow_up");}
  return command(a,key,"follow-up/"+id,c,()->{
   var l=jdbc.queryForList("SELECT status,version,requested_by,appointment_id FROM medicuria_schedule.follow_ups WHERE cell_id=? AND facility_id=? AND id=? FOR UPDATE",a.cell(),a.facility(),id);
   if(l.isEmpty())throw new Denied("not_found");
   var r=l.get(0);
   if(!"LINK".equals(act)&&!a.id().equals(r.get("requested_by"))&&!a.grants().contains("m02:cancel"))throw new Denied("permission_denied");
   long v=((Number)r.get("version")).longValue();
   if(v!=c.expectedVersion())throw new Denied("stale_version");
   if(!"OPEN".equals(r.get("status"))||("LINK".equals(act)&&r.get("appointment_id")!=null))throw new Denied("invalid_transition");
   if("LINK".equals(act)){
    Integer same=jdbc.queryForObject("SELECT count(*) FROM medicuria_schedule.appointments a JOIN medicuria_schedule.follow_ups f ON f.cell_id=a.cell_id AND f.facility_id=a.facility_id "+
     "AND f.patient_ref=a.patient_ref WHERE a.cell_id=? AND a.facility_id=? AND a.id=? AND f.id=?",Integer.class,a.cell(),a.facility(),c.appointmentId(),id);
    if(same==null||same==0)throw new Denied("not_found");
    jdbc.update("UPDATE medicuria_schedule.follow_ups SET appointment_id=?,version=?,last_actor=? WHERE cell_id=? AND facility_id=? AND id=?",c.appointmentId(),v+1,a.id(),a.cell(),a.facility(),id);
   }else jdbc.update("UPDATE medicuria_schedule.follow_ups SET status=?,version=?,last_actor=? WHERE cell_id=? AND facility_id=? AND id=?",
    "DONE".equals(act)?"DONE":"CANCELLED",v+1,a.id(),a.cell(),a.facility(),id);
   audit(a,key,id,act.toLowerCase(Locale.ROOT),v+1);
   return new SchedulingStore.Reply(200,one(a,id,today));
  });
 }
}
