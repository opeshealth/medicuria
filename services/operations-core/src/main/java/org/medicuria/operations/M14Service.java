package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;
import java.util.function.Supplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * M14 surgery, theatre, anaesthesia and recovery. Built at the product owner's direction; M14 source is unknown (Issue #71).
 *
 * Every command runs in ONE scoped PostgreSQL transaction: row-level security (cell + facility), idempotency, the state change,
 * an audit event and an outbox event. The database independently enforces the lifecycle, the gates and append-only evidence
 * (V080-V083), so a bug here cannot skip a gate. Nothing clinical is built in: procedures, rooms, checklist items, monitoring
 * fields, count items, recovery criteria, destinations and emergency reasons exist only as maker-checker configuration and every
 * step that needs one FAILS CLOSED while none is active. Consent proofs are read-only here (issued by an independent consent system).
 * patient_ref is an opaque external reference; no patient identity or consent contract is invented.
 */
@Service
public final class M14Service {
 static final Set<String> KINDS=Set.of("PROCEDURE","ROOM","CHECKLIST_ITEM","MONITORING_FIELD","COUNT_ITEM","RECOVERY_CRITERION","DESTINATION","EMERGENCY_REASON");
 static final Set<String> PHASES=Set.of("SIGN_IN","TIME_OUT","SIGN_OUT");
 static final Set<String> LATERALITY=Set.of("LEFT","RIGHT","BILATERAL","MIDLINE","NOT_APPLICABLE");
 static final Set<String> PRIORITY=Set.of("ELECTIVE","URGENT","EMERGENCY");
 private static final Pattern CODE=Pattern.compile("[A-Za-z0-9_.:-]{1,80}");
 private static final Pattern DB_CODE=Pattern.compile("(?m)ERROR:\\s+(m14_[a-z_]+)\\s*$");
 private final OperationsStore store;private final JdbcTemplate jdbc;private final JsonMapper json;
 /** M37's api for messages to staff; null when the service is built by hand (tests), in which case no theatre notice is sent. */
 private final org.medicuria.operations.api.SystemMessages notices;
 public M14Service(OperationsStore store,JdbcTemplate jdbc,JsonMapper json){this(store,jdbc,json,null);}
 @org.springframework.beans.factory.annotation.Autowired
 public M14Service(OperationsStore store,JdbcTemplate jdbc,JsonMapper json,org.medicuria.operations.api.SystemMessages notices){this.store=store;this.jdbc=jdbc;this.json=json;this.notices=notices;}

 /** Billing's word on payment before the service (V1336). Not wired in a unit test: nothing waits. */
 private org.medicuria.operations.api.ServicePaymentGate payments=org.medicuria.operations.api.ServicePaymentGate.UNCONNECTED;
 @org.springframework.beans.factory.annotation.Autowired(required=false)
 void payments(org.medicuria.operations.api.ServicePaymentGate gate){this.payments=gate;}

 // ---------- helpers ----------
 private static String sha(String s){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException("sha256_unavailable");}
 }
 private static String text(Object o,String code,int max,boolean required){
  if(o==null){if(required)throw new WorkflowViolation(code);return null;}
  if(!(o instanceof String s)||s.length()>max||s.chars().anyMatch(c->c<32&&c!='\n'))throw new WorkflowViolation(code);
  if(s.isBlank()){if(required)throw new WorkflowViolation(code);return null;}
  return s.strip();
 }
 private static String code(Object o,String err){
  String s=text(o,err,80,true);if(!CODE.matcher(s).matches())throw new WorkflowViolation(err);return s;
 }
 private static String oneOf(Object o,Set<String> allowed,String err){
  String s=text(o,err,40,true);if(!allowed.contains(s))throw new WorkflowViolation(err);return s;
 }
 private static UUID uuid(Object o,String err){
  try{return UUID.fromString(text(o,err,40,true));}catch(IllegalArgumentException e){throw new WorkflowViolation(err);}
 }
 private static Instant instant(Object o,String err){
  try{return Instant.parse(text(o,err,40,true));}catch(RuntimeException e){throw new WorkflowViolation(err);}
 }
 private static long version(Object o){
  if(!(o instanceof Number n)||n.longValue()<1)throw new WorkflowViolation("invalid_version");return n.longValue();
 }
 private static Object out(Object v){
  if(v instanceof java.sql.Timestamp t)return t.toInstant().toString();
  if(v instanceof UUID u)return u.toString();
  return v;
 }
 private static Map<String,Object> clean(Map<String,Object> row){
  Map<String,Object> m=new LinkedHashMap<>();row.forEach((k,v)->m.put(k,out(v)));return m;
 }
 private List<Map<String,Object>> rows(String sql,Object...args){
  return jdbc.queryForList(sql,args).stream().map(M14Service::clean).toList();
 }
 private static String dbCode(Throwable t){
  for(Throwable c=t;c!=null;c=c.getCause()){
   String m=c.getMessage();
   if(m!=null){Matcher x=DB_CODE.matcher(m);if(x.find())return x.group(1);}
  }
  return null;
 }
 /** Runs one idempotent command inside the scoped transaction; DB-trigger refusals become stable m14_* error codes. */
 Map<String,Object> cmd(Actor a,Object commandId,String kind,Map<String,Object> req,Supplier<Map<String,Object>> op){
  UUID command=uuid(commandId,"idempotency_key_required");
  String hash=sha(kind+"|"+json.writeValueAsString(new TreeMap<>(req)));
  return store.scoped(a,()->{
   jdbc.update("INSERT INTO medicuria_operations.m14_commands(cell_id,facility_id,actor_id,command_id,request_hash) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",
    a.cell(),a.facility(),a.actor(),command,hash);
   Map<String,Object> row=jdbc.queryForMap("SELECT request_hash,result::text AS result FROM medicuria_operations.m14_commands WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",
    a.cell(),a.facility(),a.actor(),command);
   if(!hash.equals(row.get("request_hash").toString().trim()))throw new WorkflowViolation("idempotency_collision");
   if(row.get("result")!=null){
    @SuppressWarnings("unchecked") Map<String,Object> prior=json.readValue((String)row.get("result"),Map.class);return prior;
   }
   Map<String,Object> result;
   try{result=op.get();}
   catch(DataAccessException e){String c=dbCode(e);if(c!=null)throw new WorkflowViolation(c);throw e;}
   jdbc.update("UPDATE medicuria_operations.m14_commands SET result=?::jsonb WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    json.writeValueAsString(result),a.cell(),a.facility(),a.actor(),command);
   return result;
  });
 }
 void audit(Actor a,Object commandId,UUID caseId,String subject,String action,String from,String to,Long ver,Map<String,Object> detail){
  audit(a,commandId,caseId,subject,action,from,to,ver,detail,Map.of());
 }
 /** routing: opaque identifiers only (never clinical text) that let an outbox consumer reach the right person. */
 void audit(Actor a,Object commandId,UUID caseId,String subject,String action,String from,String to,Long ver,Map<String,Object> detail,Map<String,Object> routing){
  UUID id=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_operations.m14_audit_events(event_id,cell_id,facility_id,case_id,subject,action,from_state,to_state,case_version,actor_id,command_id,detail_digest) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
   id,a.cell(),a.facility(),caseId,subject,action,from,to,ver,a.actor(),uuid(commandId,"idempotency_key_required"),sha(json.writeValueAsString(new TreeMap<>(detail))));
  Map<String,Object> p=new LinkedHashMap<>();if(caseId!=null)p.put("caseId",caseId.toString());p.put("action",action);if(to!=null)p.put("state",to);if(ver!=null)p.put("version",ver);p.putAll(routing);
  jdbc.update("INSERT INTO medicuria_operations.m14_outbox(event_id,cell_id,facility_id,event_type,payload) VALUES(?,?,?,?,?::jsonb)",
   id,a.cell(),a.facility(),"m14."+action.toLowerCase(Locale.ROOT),json.writeValueAsString(p));
 }
 // ---------- messages to staff (the drawn notify(...) of 13-theatre.html) ----------
 /**
  * Tells each named member of staff once, through M37's api and in the caller's transaction, so a notice is never sent for a step that was not
  * saved. The person who did the step is left out. Internal inbox only; the words never carry the patient or a clinical value.
  */
 void tell(Actor a,Collection<UUID> people,String title,String body){
  if(notices==null)return;
  for(UUID person:new LinkedHashSet<>(people))if(person!=null&&!person.equals(a.actor()))notices.sendToStaff(a,MODULE_CODE,UUID.randomUUID(),person,title,body,"en");
 }
 private static final String MODULE_CODE="M14";
 /** Staff on shift here now who hold one of these theatre rights: how the drawn "nurse", "anaesthetist", "recovery" and "sterilisation" are reached. */
 List<UUID> onShift(Actor a,String... rights){
  List<UUID> people=new ArrayList<>();
  for(String right:rights)people.addAll(jdbc.queryForList("SELECT actor_id FROM medicuria_operations.workforce_grants WHERE cell_id=? AND facility_id=? AND active AND ?=ANY(permissions) "+
   "AND shift_from<=clock_timestamp() AND shift_until>clock_timestamp() AND valid_until>clock_timestamp()",UUID.class,a.cell(),a.facility(),right));
  return people;
 }
 /** Those on shift with this right; when nobody is, everybody who holds it, so that a message to maintenance is never lost at night. */
 List<UUID> onShiftOrAll(Actor a,String right){
  List<UUID> now=onShift(a,right);
  return !now.isEmpty()?now:jdbc.queryForList("SELECT actor_id FROM medicuria_operations.workforce_grants WHERE cell_id=? AND facility_id=? AND active AND ?=ANY(permissions) AND valid_until>clock_timestamp()",
   UUID.class,a.cell(),a.facility(),right);
 }
 /** The same for several rights, each on its own: an emergency at night reaches all anaesthetists when none is on shift, although a theatre nurse is. */
 List<UUID> onShiftOrAll(Actor a,String... rights){
  List<UUID> people=new ArrayList<>();
  for(String right:rights)people.addAll(onShiftOrAll(a,right));
  return people;
 }
 /** The people of one case: its surgeon, the named team and who confirmed it ready. On shift or not, they must learn of a recall. */
 List<UUID> caseTeam(Actor a,UUID caseId){
  return jdbc.queryForList("SELECT surgeon_id FROM medicuria_operations.m14_cases WHERE cell_id=? AND facility_id=? AND case_id=? "+
   "UNION SELECT staff_id FROM medicuria_operations.m14_intraop_events WHERE cell_id=? AND facility_id=? AND case_id=? AND event_kind='TEAM_MEMBER' "+
   "UNION SELECT reviewer_id FROM medicuria_operations.m14_readiness_reviews WHERE cell_id=? AND facility_id=? AND case_id=?",UUID.class,
   a.cell(),a.facility(),caseId,a.cell(),a.facility(),caseId,a.cell(),a.facility(),caseId);
 }
 /** Surgeon and team of the case plus the on-shift holders of these rights. */
 List<UUID> caseTeamAnd(Actor a,UUID caseId,String... rights){List<UUID> all=new ArrayList<>(caseTeam(a,caseId));all.addAll(onShift(a,rights));return all;}
 /** Surgeon and team of the case plus the holders of this right, on shift or, when nobody is, all of them. */
 List<UUID> caseTeamAndAll(Actor a,UUID caseId,String right){List<UUID> all=new ArrayList<>(caseTeam(a,caseId));all.addAll(onShiftOrAll(a,right));return all;}
 /** " · Room 2" when the case has a room; it lets the reader find the case without naming the patient. */
 static String inRoom(Map<String,Object> c){return c.get("room_code")==null?"":" · "+c.get("room_code");}
 /** M14 facility setting, stored value or shipped default (call inside the scoped transaction). */
 private long setting(Actor a,String key){return FacilitySettings.number(jdbc,a.cell(),a.facility(),"M14",key);}
 /** Pure rules of the drawn settings rows (V1072/V1073), tested without a database. */
 static boolean clashes(Instant s1,Instant e1,Instant s2,Instant e2,long gapMinutes){
  java.time.Duration g=java.time.Duration.ofMinutes(gapMinutes);
  return s2.isBefore(e1.plus(g))&&s1.isBefore(e2.plus(g));
 }
 static void requireScore(Integer latest,long min){
  if(latest==null)throw new WorkflowViolation("m14_recovery_score_missing");
  if(latest<min)throw new WorkflowViolation("m14_recovery_score_too_low");
 }
 static boolean countBalances(int before,Integer added,int after){return before+(added==null?0:added)==after;}
 static void requireTwoNurses(String role,Collection<String> otherRolesOfThisStaff){
  if(("SCRUB_NURSE".equals(role)&&otherRolesOfThisStaff.contains("CIRCULATING_NURSE"))||("CIRCULATING_NURSE".equals(role)&&otherRolesOfThisStaff.contains("SCRUB_NURSE")))
   throw new WorkflowViolation("m14_scrub_and_circulating_differ");
 }
 /**
  * The doctor named as the surgeon of a case may schedule, start and cancel it, and write and end the operation, without the surgeon's job (setting
  * theatre_operating_doctor_runs_case, on by default): an obstetrician with a doctor's account operates too. Only their own case; reading theatre
  * (m14:read) is still needed, and every check of the case itself stays.
  */
 private boolean operates(Actor a,Map<String,Object> c){
  return a.permissions().contains("m14:read")&&a.actor().equals(c.get("surgeon_id"))&&setting(a,"theatre_operating_doctor_runs_case")==1;
 }
 /** The person holds one of the rights, or operates on this case. The first right is the one named in the refusal. */
 void requireOnCase(Actor a,Map<String,Object> c,String... rights){
  for(String r:rights)if(a.permissions().contains(r))return;
  if(!operates(a,c))a.require(rights[0]);
 }
 /** Refused before anything is read: without one of the rights only somebody who reads theatre can be the operating doctor. */
 static void mayBeOperating(Actor a,String... rights){
  for(String r:rights)if(a.permissions().contains(r))return;
  if(!a.permissions().contains("m14:read"))a.require(rights[0]);
 }
 Map<String,Object> lockCase(Actor a,UUID caseId,boolean lock){
  var r=jdbc.queryForList("SELECT * FROM medicuria_operations.m14_cases WHERE cell_id=? AND facility_id=? AND case_id=?"+(lock?" FOR UPDATE":""),a.cell(),a.facility(),caseId);
  if(r.size()!=1)throw new WorkflowViolation("not_found");return r.getFirst();
 }
 private void expect(Map<String,Object> c,Object expected,String... states){
  if(((Number)c.get("version")).longValue()!=version(expected))throw new WorkflowViolation("stale_version");
  if(!Arrays.asList(states).contains(c.get("state")))throw new WorkflowViolation("invalid_case_state");
 }
 private Map<String,Object> moved(Actor a,Object cmdId,UUID caseId,Map<String,Object> c,String to,String action,Map<String,Object> detail){
  long v=((Number)c.get("version")).longValue();
  if(jdbc.update("UPDATE medicuria_operations.m14_cases SET state=?,version=version+1 WHERE cell_id=? AND facility_id=? AND case_id=? AND version=?",to,a.cell(),a.facility(),caseId,v)!=1)
   throw new WorkflowViolation("stale_version");
  audit(a,cmdId,caseId,null,action,(String)c.get("state"),to,v+1,detail);
  return Map.of("caseId",caseId.toString(),"state",to,"version",v+1);
 }
 private void requireActive(Actor a,String kind,String code,String err){
  if(jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m14_config_entries WHERE cell_id=? AND facility_id=? AND kind=? AND code=? AND status='ACTIVE'",Long.class,a.cell(),a.facility(),kind,code)!=1)
   throw new WorkflowViolation(err);
 }

 // ---------- configuration (ships EMPTY; maker-checker) ----------
 public Map<String,Object> proposeConfig(Actor a,Map<String,Object> b){
  a.requireAny("m14:configure","m14:settings_manage");
  String kind=oneOf(b.get("kind"),KINDS,"invalid_kind"),code=code(b.get("code"),"invalid_code");
  String phase=b.get("phase")==null?null:oneOf(b.get("phase"),PHASES,"invalid_phase");
  if((kind.equals("CHECKLIST_ITEM"))!=(phase!=null))throw new WorkflowViolation("invalid_phase");
  String en=text(b.get("labelEn"),"invalid_label",200,true),fr=text(b.get("labelFr"),"invalid_label",200,true);
  boolean lat=Boolean.TRUE.equals(b.get("requiresLaterality"));
  if(lat&&!kind.equals("PROCEDURE"))throw new WorkflowViolation("invalid_laterality_flag");
  // "Usual minutes" of a procedure (V1072): 1..1440, procedures only; it proposes the booking's end time.
  Integer usual=null;
  if(b.get("usualMinutes")!=null){
   if(!kind.equals("PROCEDURE")||!(b.get("usualMinutes") instanceof Number n)||n.doubleValue()!=n.intValue()||n.intValue()<1||n.intValue()>1440)throw new WorkflowViolation("invalid_usual_minutes");
   usual=n.intValue();
  }
  Map<String,Object> req=new LinkedHashMap<>();req.put("kind",kind);req.put("code",code);req.put("phase",phase==null?"":phase);req.put("en",en);req.put("fr",fr);req.put("lat",lat);req.put("usual",usual==null?-1:usual);
  final Integer usualMinutes=usual;
  return cmd(a,b.get("commandId"),"CONFIG_PROPOSE",req,()->{
   jdbc.update("INSERT INTO medicuria_operations.m14_config_entries(cell_id,facility_id,kind,code,phase,label_en,label_fr,requires_laterality,usual_minutes,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),kind,code,phase,en,fr,lat,usualMinutes,a.actor());
   audit(a,b.get("commandId"),null,kind+":"+code,"CONFIG_PROPOSED",null,"DRAFT",null,req);
   return Map.of("kind",kind,"code",code,"status","DRAFT");
  });
 }
 public Map<String,Object> decideConfig(Actor a,Map<String,Object> b,boolean activate){
  a.require(activate?"m14:configure_approve":"m14:configure_approve");
  String kind=oneOf(b.get("kind"),KINDS,"invalid_kind"),code=code(b.get("code"),"invalid_code");
  Map<String,Object> req=Map.of("kind",kind,"code",code,"activate",activate);
  return cmd(a,b.get("commandId"),"CONFIG_DECIDE",req,()->{
   var cur=jdbc.queryForList("SELECT status,created_by FROM medicuria_operations.m14_config_entries WHERE cell_id=? AND facility_id=? AND kind=? AND code=? FOR UPDATE",a.cell(),a.facility(),kind,code);
   if(cur.size()!=1)throw new WorkflowViolation("not_found");
   String status=(String)cur.getFirst().get("status");
   if(activate){
    if(!status.equals("DRAFT"))throw new WorkflowViolation("invalid_config_state");
    if(a.actor().equals(cur.getFirst().get("created_by")))throw new WorkflowViolation("maker_checker_denied");
    jdbc.update("UPDATE medicuria_operations.m14_config_entries SET status='ACTIVE',approved_by=?,approved_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND kind=? AND code=?",a.actor(),a.cell(),a.facility(),kind,code);
   }else{
    if(!status.equals("ACTIVE"))throw new WorkflowViolation("invalid_config_state");
    jdbc.update("UPDATE medicuria_operations.m14_config_entries SET status='RETIRED',retired_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND kind=? AND code=?",a.cell(),a.facility(),kind,code);
   }
   String to=activate?"ACTIVE":"RETIRED";
   audit(a,b.get("commandId"),null,kind+":"+code,activate?"CONFIG_ACTIVATED":"CONFIG_RETIRED",status,to,null,req);
   return Map.of("kind",kind,"code",code,"status",to);
  });
 }
 public List<Map<String,Object>> listConfig(Actor a,String kind){
  // The people who propose or approve these lists read them without m14:read, which opens the operations and their patients.
  if(!a.permissions().contains("m14:configure")&&!a.permissions().contains("m14:settings_manage")&&!a.permissions().contains("m14:configure_approve"))a.require("m14:read");
  if(kind!=null&&!KINDS.contains(kind))throw new WorkflowViolation("invalid_kind");
  return store.scoped(a,()->rows("SELECT kind,code,phase,label_en AS \"labelEn\",label_fr AS \"labelFr\",requires_laterality AS \"requiresLaterality\",usual_minutes AS \"usualMinutes\",status,created_by AS \"createdBy\",approved_by AS \"approvedBy\" "+
   "FROM medicuria_operations.m14_config_entries WHERE cell_id=? AND facility_id=? AND (?::text IS NULL OR kind=?) ORDER BY kind,phase NULLS FIRST,code LIMIT 500",a.cell(),a.facility(),kind,kind));
 }
 /** Which kinds have at least one ACTIVE entry: the UI uses this to show "not configured" instead of an empty form. */
 public Map<String,Object> configStatus(Actor a){
  a.require("m14:read");
  return store.scoped(a,()->{
   Map<String,Object> m=new LinkedHashMap<>();
   for(String k:new TreeSet<>(KINDS))m.put(k,jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m14_config_entries WHERE cell_id=? AND facility_id=? AND kind=? AND status='ACTIVE'",Long.class,a.cell(),a.facility(),k));
   for(String p:new TreeSet<>(PHASES))m.put("CHECKLIST_"+p,jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m14_config_entries WHERE cell_id=? AND facility_id=? AND kind='CHECKLIST_ITEM' AND phase=? AND status='ACTIVE'",Long.class,a.cell(),a.facility(),p));
   return m;
  });
 }

 // ---------- booking and scheduling (S02, S01) ----------
 public Map<String,Object> submitBooking(Actor a,Map<String,Object> b){
  a.require("m14:book");
  String patient=text(b.get("patientRef"),"invalid_patient_ref",160,true),proc=code(b.get("procedureCode"),"invalid_procedure");
  String lat=oneOf(b.get("laterality"),LATERALITY,"invalid_laterality"),pri=oneOf(b.get("priority"),PRIORITY,"invalid_priority");
  UUID surgeon=uuid(b.get("surgeonId"),"invalid_surgeon");String needs=text(b.get("resourceNeeds"),"invalid_resource_needs",2000,false);
  Map<String,Object> req=new LinkedHashMap<>();req.put("patient",patient);req.put("proc",proc);req.put("lat",lat);req.put("pri",pri);req.put("surgeon",surgeon.toString());req.put("needs",needs==null?"":needs);
  UUID id=UUID.randomUUID();
  return cmd(a,b.get("commandId"),"BOOK",req,()->{
   requireActive(a,"PROCEDURE",proc,"procedure_not_configured");
   jdbc.update("INSERT INTO medicuria_operations.m14_cases(case_id,cell_id,facility_id,patient_ref,procedure_code,laterality,surgeon_id,priority,resource_needs,booked_by) VALUES(?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),patient,proc,lat,surgeon,pri,needs,a.actor());
   audit(a,b.get("commandId"),id,null,"CASE_PROPOSED",null,"PROPOSED",1L,req);
   // Drawn: "New booking" to the theatre nurse and the anaesthetist; the surgeon is told too when somebody else booked.
   boolean emergency="EMERGENCY".equals(pri);
   List<UUID> people=caseTeamAnd(a,id,"m14:intraop","m14:anaesthesia");
   if(emergency)people.addAll(onShiftOrAll(a,"m14:intraop","m14:anaesthesia"));
   tell(a,people,emergency?"EMERGENCY theatre booking / Programmation en URGENCE":"New theatre booking / Nouvelle programmation au bloc",
    "Open the theatre schedule and give it a room and a time. / Ouvrez le programme opératoire et donnez une salle et une heure.");
   return Map.of("caseId",id.toString(),"state","PROPOSED","version",1L);
  });
 }
 public Map<String,Object> schedule(Actor a,UUID caseId,Map<String,Object> b){
  mayBeOperating(a,"m14:schedule");
  String room=code(b.get("roomCode"),"invalid_room");
  // PostgreSQL keeps microseconds: compare and store the same instants the database will hold, so the clash check and the trigger agree at the boundary.
  Instant s=instant(b.get("scheduledStart"),"invalid_time").truncatedTo(java.time.temporal.ChronoUnit.MICROS),e=instant(b.get("scheduledEnd"),"invalid_time").truncatedTo(java.time.temporal.ChronoUnit.MICROS);
  if(!e.isAfter(s))throw new WorkflowViolation("invalid_time");
  // An emergency may take the room of a planned case (V1331): asked for in so many words, with a reason the displaced team reads.
  boolean displace=Boolean.TRUE.equals(b.get("displace"));
  String why=displace?text(b.get("displaceReason"),"invalid_displace_reason",500,true):null;
  Map<String,Object> req=new LinkedHashMap<>(Map.of("case",caseId.toString(),"room",room,"s",s.toString(),"e",e.toString(),"v",version(b.get("expectedVersion"))));
  if(displace)req.put("displaceReason",why);
  return cmd(a,b.get("commandId"),"SCHEDULE",req,()->{
   var c=lockCase(a,caseId,true);requireOnCase(a,c,"m14:schedule");expect(c,b.get("expectedVersion"),"PROPOSED","BOOKED","PRE_OP_VERIFIED");
   requireActive(a,"ROOM",room,"room_not_configured");
   long v=((Number)c.get("version")).longValue();
   // "Time between two cases" (theatre_turnover_minutes, V1072): stamped on the case; the database repeats this check from the stamp.
   long gap=setting(a,"theatre_turnover_minutes");
   if(displace&&(!"EMERGENCY".equals(c.get("priority"))||setting(a,"theatre_emergency_may_displace")!=1))throw new WorkflowViolation("m14_displace_not_allowed");
   int displaced=0;
   for(var o:jdbc.queryForList("SELECT case_id,state,version,priority,room_code,scheduled_start,scheduled_end FROM medicuria_operations.m14_cases WHERE cell_id=? AND facility_id=? AND room_code=? AND case_id<>? "+
     "AND state IN('BOOKED','PRE_OP_VERIFIED','IN_PROCEDURE') AND scheduled_start IS NOT NULL AND displaced_at IS NULL ORDER BY case_id"+(displace?" FOR UPDATE":""),a.cell(),a.facility(),room,caseId)){
    if(!clashes(s,e,((java.sql.Timestamp)o.get("scheduled_start")).toInstant(),((java.sql.Timestamp)o.get("scheduled_end")).toInstant(),gap))continue;
    // Never an operation under way, never another emergency.
    if(!displace||"IN_PROCEDURE".equals(o.get("state"))||"EMERGENCY".equals(o.get("priority")))throw new WorkflowViolation("m14_room_turnover_conflict");
    displaceCase(a,b.get("commandId"),o,caseId,why);displaced++;
   }
   // A case already checked keeps its checks when only its room or time changes; the time-out is still done at the table.
   String next="PRE_OP_VERIFIED".equals(c.get("state"))?"PRE_OP_VERIFIED":"BOOKED";
   jdbc.update("UPDATE medicuria_operations.m14_cases SET state=?,version=version+1,room_code=?,scheduled_start=?,scheduled_end=?,turnover_minutes=?,displaced_at=NULL,displaced_by_case=NULL,displace_reason=NULL WHERE cell_id=? AND facility_id=? AND case_id=?",
    next,room,java.sql.Timestamp.from(s),java.sql.Timestamp.from(e),(int)gap,a.cell(),a.facility(),caseId);
   // Drawn "Reschedule": a case already BOOKED gets a new room and time through the same checks; it is audited as a reschedule and the
   // case team is told, since the time they planned for has changed.
   boolean again=!"PROPOSED".equals(c.get("state"));
   audit(a,b.get("commandId"),caseId,null,again?"CASE_RESCHEDULED":"CASE_BOOKED",(String)c.get("state"),next,v+1,req);
   tell(a,caseTeamAnd(a,caseId,"m14:intraop","m14:anaesthesia"),again?"Theatre case rescheduled / Intervention reprogrammée":"Theatre case scheduled / Intervention programmée",
    again?"Open the theatre schedule to see the new room and time. / Ouvrez le programme opératoire pour voir la nouvelle salle et l’heure."
     :"Open the theatre schedule to see the room and time. / Ouvrez le programme opératoire pour voir la salle et l’heure.");
   return Map.of("caseId",caseId.toString(),"state",next,"version",v+1,"displacedCases",displaced);
  });
 }
 /** A planned case gives its room to an emergency: it keeps its state and checks, waits for a new time, and its team is told why. The caller holds the row lock. */
 private void displaceCase(Actor a,Object commandId,Map<String,Object> o,UUID emergency,String why){
  UUID id=(UUID)o.get("case_id");long v=((Number)o.get("version")).longValue();String st=(String)o.get("state");
  if(jdbc.update("UPDATE medicuria_operations.m14_cases SET displaced_at=clock_timestamp(),displaced_by_case=?,displace_reason=?,version=version+1 WHERE cell_id=? AND facility_id=? AND case_id=? AND version=?",
    emergency,why,a.cell(),a.facility(),id,v)!=1)throw new WorkflowViolation("stale_version");
  audit(a,commandId,id,"by:"+emergency,"CASE_DISPLACED",st,st,v+1,Map.of("case",id.toString(),"by",emergency.toString(),"reason",why));
  tell(a,caseTeamAnd(a,id,"m14:schedule","m14:intraop","m14:anaesthesia"),"Operation moved by an emergency / Opération déplacée par une urgence",
   "An emergency takes the room. Give the planned operation a new time."+inRoom(o)+" / Une urgence prend la salle. Donnez une nouvelle heure à l’opération programmée."+inRoom(o));
 }
 /**
  * Record consent (drawn "Record consent", V781): the surgeon records the signed consent form of this case. It becomes a consent proof the
  * readiness check accepts, valid from now for the facility setting m14_consent_valid_days (default 30). Append-only; audit and outbox in the
  * same transaction; one command id per intent. An emergency without consent keeps using the emergency exception with a second person.
  */
 public Map<String,Object> recordConsent(Actor a,UUID caseId,Map<String,Object> b){
  a.require("m14:book");
  String form=text(b.get("formRef"),"invalid_consent",160,true);
  // Drawn "Consent given by" (V1315): the patient, or the next of kin with their name and relationship to the patient.
  String givenBy=oneOf(b.get("givenBy"),Set.of("PATIENT","NEXT_OF_KIN"),"invalid_consent_giver");
  boolean kin=givenBy.equals("NEXT_OF_KIN");
  String kinName=kin?text(b.get("givenByName"),"invalid_consent_giver",160,true):null,kinRel=kin?text(b.get("givenByRelationship"),"invalid_consent_giver",80,true):null;
  if(kin&&(kinName.strip().length()<2||kinRel.strip().length()<2))throw new WorkflowViolation("invalid_consent_giver");
  Map<String,Object> req=new LinkedHashMap<>();req.put("case",caseId.toString());req.put("form",form);req.put("v",version(b.get("expectedVersion")));
  req.put("givenBy",givenBy);req.put("kinName",kinName==null?"":kinName);req.put("kinRel",kinRel==null?"":kinRel);
  return cmd(a,b.get("commandId"),"CONSENT",req,()->{
   var c=lockCase(a,caseId,true);expect(c,b.get("expectedVersion"),"PROPOSED","BOOKED");
   long days=FacilitySettings.number(jdbc,a.cell(),a.facility(),"M14","m14_consent_valid_days");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.m14_consent_proofs(proof_id,cell_id,facility_id,case_id,external_ref,issuer_ref,valid_from,valid_until,digest_sha256,recorded_by,given_by,given_by_name,given_by_relationship) "+
    "VALUES(?,?,?,?,?,?,clock_timestamp(),clock_timestamp()+make_interval(days=>?),?,?,?,?,?)",id,a.cell(),a.facility(),caseId,form,"M14:"+a.actor(),(int)days,
    sha(caseId+"|"+form+"|"+a.actor()+"|"+givenBy+"|"+(kinName==null?"":kinName)),a.actor(),givenBy,kinName,kinRel);
   long v=((Number)c.get("version")).longValue();
   audit(a,b.get("commandId"),caseId,id.toString(),"CONSENT_RECORDED",(String)c.get("state"),(String)c.get("state"),v,req);
   return Map.of("caseId",caseId.toString(),"proofId",id.toString(),"version",v);
  });
 }
 public Map<String,Object> cancel(Actor a,UUID caseId,Map<String,Object> b){
  mayBeOperating(a,"m14:cancel");
  String reason=text(b.get("reason"),"invalid_reason",500,true);
  Map<String,Object> req=Map.of("case",caseId.toString(),"reason",reason,"v",version(b.get("expectedVersion")));
  return cmd(a,b.get("commandId"),"CANCEL",req,()->{
   var c=lockCase(a,caseId,true);requireOnCase(a,c,"m14:cancel");expect(c,b.get("expectedVersion"),"PROPOSED","BOOKED","PRE_OP_VERIFIED");
   long v=((Number)c.get("version")).longValue();
   jdbc.update("UPDATE medicuria_operations.m14_cases SET state='CANCELLED',version=version+1,cancel_reason=? WHERE cell_id=? AND facility_id=? AND case_id=?",reason,a.cell(),a.facility(),caseId);
   releaseReservedSets(a,b.get("commandId"),caseId);
   audit(a,b.get("commandId"),caseId,null,"CASE_CANCELLED",(String)c.get("state"),"CANCELLED",v+1,req);
   // The team stands down. The reason stays in the case: it can be clinical.
   tell(a,caseTeamAnd(a,caseId,"m14:intraop","m14:anaesthesia"),"Theatre case cancelled / Intervention annulée","Open the case to read why."+inRoom(c)+" / Ouvrez le dossier pour lire le motif."+inRoom(c));
   return Map.of("caseId",caseId.toString(),"state","CANCELLED","version",v+1);
  });
 }
 /**
  * A cancelled case gives back every sterile set it still holds, so the set can be reserved for another case at once (V1290). A set already
  * issued to theatre keeps its trace: it comes back through "Receive back from theatre". Same transaction, one history row and one audit row a set.
  */
 void releaseReservedSets(Actor a,Object commandId,UUID caseId){
  for(var s:jdbc.queryForList("SELECT set_id,version,last_cycle_id FROM medicuria_operations.m14_cssd_sets WHERE cell_id=? AND facility_id=? AND reserved_case_id=? AND state='STERILE' ORDER BY set_id FOR UPDATE",a.cell(),a.facility(),caseId))
   releaseSet(a,commandId,s,caseId);
 }
 /** Ends one reservation: the set stays STERILE and the case it was kept for is written on the history row (UNRESERVED). The caller holds the row lock. */
 void releaseSet(Actor a,Object commandId,Map<String,Object> s,UUID caseId){
  UUID setId=(UUID)s.get("set_id");long v=((Number)s.get("version")).longValue();
  jdbc.update("UPDATE medicuria_operations.m14_cssd_sets SET reserved_case_id=NULL,version=version+1 WHERE cell_id=? AND facility_id=? AND set_id=?",a.cell(),a.facility(),setId);
  jdbc.update("INSERT INTO medicuria_operations.m14_cssd_set_events(cell_id,facility_id,event_id,set_id,action,from_state,to_state,case_id,cycle_id,actor_id) VALUES(?,?,?,?,'UNRESERVED','STERILE','STERILE',?,?,?)",
   a.cell(),a.facility(),UUID.randomUUID(),setId,caseId,s.get("last_cycle_id"),a.actor());
  audit(a,commandId,caseId,"set:"+setId,"CSSD_SET_UNRESERVED","STERILE","STERILE",v+1,Map.of("set",setId.toString(),"case",caseId.toString()));
 }
 public List<Map<String,Object>> listCases(Actor a,String state,Instant from,Instant to,int limit){return listCases(a,state,from,to,limit,0);}
 /** Pages past the first 200 cases: offset 0..1 000 000. Open cases come first, so a long history of finished ones never pushes today's work off the page. */
 public List<Map<String,Object>> listCases(Actor a,String state,Instant from,Instant to,int limit,int offset){
  a.require("m14:read");
  if(limit<1||limit>200)throw new WorkflowViolation("invalid_limit");
  if(offset<0||offset>1_000_000)throw new WorkflowViolation("invalid_offset");
  if(state!=null&&!Set.of("PROPOSED","BOOKED","PRE_OP_VERIFIED","IN_PROCEDURE","RECOVERY","COMPLETED","CANCELLED").contains(state))throw new WorkflowViolation("invalid_state");
  return store.scoped(a,()->rows("SELECT c.case_id AS \"caseId\",c.patient_ref AS \"patientRef\",c.procedure_code AS \"procedureCode\",c.laterality,c.surgeon_id AS \"surgeonId\",c.priority,c.room_code AS \"roomCode\","+
   "c.scheduled_start AS \"scheduledStart\",c.scheduled_end AS \"scheduledEnd\",c.state,c.version,c.displaced_at AS \"displacedAt\","+
   "medicuria_operations.patient_is_deceased(c.cell_id,c.facility_id,c.patient_ref) AS \"patientDeceased\","+
   "medicuria_operations.m14_phase_status(c.cell_id,c.facility_id,c.case_id,'SIGN_IN') AS \"signIn\","+
   "EXISTS(SELECT 1 FROM medicuria_operations.m14_readiness_reviews r WHERE r.cell_id=c.cell_id AND r.facility_id=c.facility_id AND r.case_id=c.case_id) AS \"readinessConfirmed\" "+
   "FROM medicuria_operations.m14_cases c WHERE c.cell_id=? AND c.facility_id=? AND (?::text IS NULL OR c.state=?) AND (?::timestamptz IS NULL OR c.scheduled_start>=?) AND (?::timestamptz IS NULL OR c.scheduled_start<?) "+
   "ORDER BY (c.state IN('COMPLETED','CANCELLED')),CASE WHEN c.state IN('COMPLETED','CANCELLED') THEN COALESCE(c.scheduled_start,c.created_at) END DESC,"+
   "c.scheduled_start NULLS LAST,c.created_at,c.case_id LIMIT ? OFFSET ?",a.cell(),a.facility(),state,state,
   from==null?null:java.sql.Timestamp.from(from),from==null?null:java.sql.Timestamp.from(from),to==null?null:java.sql.Timestamp.from(to),to==null?null:java.sql.Timestamp.from(to),limit,offset));
 }
 /**
  * Theatre summary (drawn home and schedule: Cases today, Ready, In recovery, Not ready, Cases by room, Week), counted by the database so
  * nothing is cut off at a page of 100 (exact-theatre 19). Cases whose start falls in [from,to), counted by state, by room and state, and by
  * day in the hospital's time zone; plus open cases with no time yet and booked cases not yet confirmed ready. At most 62 days per read.
  */
 public Map<String,Object> caseSummary(Actor a,Instant from,Instant to,java.time.ZoneId zone){
  a.require("m14:read");
  if(from==null||to==null||!to.isAfter(from)||java.time.Duration.between(from,to).toDays()>62)throw new WorkflowViolation("invalid_range");
  java.sql.Timestamp f=java.sql.Timestamp.from(from),t=java.sql.Timestamp.from(to);String z=zone.getId();
  return store.scoped(a,()->{
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("from",from.toString());m.put("to",to.toString());m.put("zone",z);
   Map<String,Object> byState=new LinkedHashMap<>();
   for(var r:jdbc.queryForList("SELECT state,count(*) AS n FROM medicuria_operations.m14_cases WHERE cell_id=? AND facility_id=? AND scheduled_start>=? AND scheduled_start<? GROUP BY state ORDER BY state",a.cell(),a.facility(),f,t))
    byState.put((String)r.get("state"),((Number)r.get("n")).longValue());
   m.put("byState",byState);
   m.put("byRoom",rows("SELECT room_code AS \"roomCode\",state,count(*) AS \"count\" FROM medicuria_operations.m14_cases WHERE cell_id=? AND facility_id=? AND scheduled_start>=? AND scheduled_start<? "+
    "GROUP BY room_code,state ORDER BY room_code,state",a.cell(),a.facility(),f,t));
   // By day (hospital zone) and state, so "Cases today" and "Ready" today are both counted here; the screen leaves CANCELLED out.
   m.put("byDay",rows("SELECT to_char((scheduled_start AT TIME ZONE ?)::date,'YYYY-MM-DD') AS \"day\",state,count(*) AS \"count\" FROM medicuria_operations.m14_cases "+
    "WHERE cell_id=? AND facility_id=? AND scheduled_start>=? AND scheduled_start<? GROUP BY 1,2 ORDER BY 1,2",z,a.cell(),a.facility(),f,t));
   // Not tied to the range: every open case still waiting for a room and time, and every booked case without a readiness confirmation.
   Map<String,Object> open=new LinkedHashMap<>();
   for(var r:jdbc.queryForList("SELECT state,count(*) AS n FROM medicuria_operations.m14_cases WHERE cell_id=? AND facility_id=? AND state IN('PROPOSED','BOOKED','PRE_OP_VERIFIED','IN_PROCEDURE','RECOVERY') GROUP BY state ORDER BY state",a.cell(),a.facility()))
    open.put((String)r.get("state"),((Number)r.get("n")).longValue());
   m.put("openByState",open);
   m.put("unscheduled",jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m14_cases WHERE cell_id=? AND facility_id=? AND state='PROPOSED'",Long.class,a.cell(),a.facility()));
   m.put("notReady",jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m14_cases c WHERE c.cell_id=? AND c.facility_id=? AND c.state='BOOKED' AND NOT EXISTS("+
    "SELECT 1 FROM medicuria_operations.m14_readiness_reviews r WHERE r.cell_id=c.cell_id AND r.facility_id=c.facility_id AND r.case_id=c.case_id)",Long.class,a.cell(),a.facility()));
   return m;
  });
 }
 /** The operation record and the end of the operation: written by the theatre nurse, by a surgeon, or by the doctor who operates on this case. */
 void operationRight(Actor a,Map<String,Object> c){requireOnCase(a,c,"m14:intraop","m14:perform");}
 /** What this person may do on a case, so the page offers no form the service would refuse. Each command still checks its own right. */
 private Map<String,Object> may(Actor a,UUID caseId){
  boolean own=operates(a,lockCase(a,caseId,false));
  var p=a.permissions();Map<String,Object> m=new LinkedHashMap<>();
  m.put("schedule",own||p.contains("m14:schedule"));m.put("cancel",own||p.contains("m14:cancel"));m.put("consent",p.contains("m14:book"));
  m.put("readiness",p.contains("m14:readiness"));m.put("checklist",p.contains("m14:checklist"));m.put("start",own||p.contains("m14:perform"));
  m.put("intraop",p.contains("m14:intraop"));m.put("outcome",own||p.contains("m14:intraop")||p.contains("m14:perform"));
  m.put("recovery",p.contains("m14:recovery"));
  return m;
 }
 public Map<String,Object> details(Actor a,UUID caseId){
  a.require("m14:read");
  return store.scoped(a,()->{
   Map<String,Object> m=new LinkedHashMap<>();
   Object[] k={a.cell(),a.facility(),caseId};
   String w=" WHERE cell_id=? AND facility_id=? AND case_id=? ";
   // Same field names as listCases: the workbench and the P13 print read this row.
   m.put("case",rows("SELECT case_id AS \"caseId\",patient_ref AS \"patientRef\",procedure_code AS \"procedureCode\",laterality,surgeon_id AS \"surgeonId\",priority,room_code AS \"roomCode\",scheduled_start AS \"scheduledStart\",scheduled_end AS \"scheduledEnd\",state,version,resource_needs AS \"resourceNeeds\",cancel_reason AS \"cancelReason\",readiness_required AS \"readinessRequired\",displaced_at AS \"displacedAt\",displace_reason AS \"displaceReason\" FROM medicuria_operations.m14_cases"+w,k).stream().findFirst().orElseThrow(()->new WorkflowViolation("not_found")));
   // Whether the hospital asks for the readiness check now (setting theatre_readiness_check); the case carries its own stamp once it is ready.
   m.put("readinessCheckRequired",setting(a,"theatre_readiness_check")==1);
   // An emergency consent exception may be used before the second person confirms it (setting, V1331), and how an unusual case ended.
   m.put("exceptionBeforeConfirmation",setting(a,"theatre_exception_before_confirmation")==1);
   m.put("emergencyMayDisplace",setting(a,"theatre_emergency_may_displace")==1);
   m.put("closure",rows("SELECT outcome,note,closed_by AS \"closedBy\",closed_at AS \"closedAt\" FROM medicuria_operations.m14_case_closures"+w,k).stream().findFirst().orElse(null));
   m.put("checklist",rows("SELECT phase,item_code AS \"itemCode\",result,note,recorded_by AS \"recordedBy\",recorded_at AS \"recordedAt\" FROM medicuria_operations.m14_checklist_responses"+w+"ORDER BY recorded_at",k));
   Map<String,Object> ph=new LinkedHashMap<>();
   for(String p:new String[]{"SIGN_IN","TIME_OUT","SIGN_OUT"})ph.put(p,jdbc.queryForObject("SELECT medicuria_operations.m14_phase_status(?,?,?,?)",String.class,a.cell(),a.facility(),caseId,p));
   m.put("phaseStatus",ph);
   m.put("consentProofs",rows("SELECT proof_id AS \"proofId\",external_ref AS \"externalRef\",issuer_ref AS \"issuerRef\",valid_from AS \"validFrom\",valid_until AS \"validUntil\",revoked_at AS \"revokedAt\",given_by AS \"givenBy\",given_by_name AS \"givenByName\",given_by_relationship AS \"givenByRelationship\" FROM medicuria_operations.m14_consent_proofs"+w+"ORDER BY valid_from",k));
   m.put("exceptions",rows("SELECT exception_id AS \"exceptionId\",scope,phase,reason_code AS \"reasonCode\",rationale,recorded_by AS \"recordedBy\",approved_by AS \"approvedBy\",approved_at AS \"approvedAt\",confirm_due_at AS \"confirmDueAt\",approval_note AS \"approvalNote\",(approved_at>confirm_due_at) AS \"confirmedLate\" FROM medicuria_operations.m14_emergency_exceptions"+w+"ORDER BY recorded_at",k));
   m.put("readiness",rows("SELECT review_id AS \"reviewId\",reviewer_id AS \"reviewerId\",confirmed_laterality AS \"confirmedLaterality\",consent_proof_id AS \"consentProofId\",consent_exception_id AS \"consentExceptionId\",investigations_note AS \"investigationsNote\",equipment_note AS \"equipmentNote\",reviewed_at AS \"reviewedAt\" FROM medicuria_operations.m14_readiness_reviews"+w+"ORDER BY reviewed_at",k));
   m.put("anaesthesia",rows("SELECT entry_id AS \"entryId\",entry_kind AS \"entryKind\",field_code AS \"fieldCode\",value_text AS \"value\",observed_at AS \"observedAt\",clinician_id AS \"clinicianId\",corrects_entry_id AS \"correctsEntryId\" FROM medicuria_operations.m14_anaesthesia_entries"+w+"ORDER BY observed_at,recorded_at",k));
   m.put("intraop",rows("SELECT event_id AS \"eventId\",event_kind AS \"eventKind\",staff_id AS \"staffId\",item_code AS \"itemCode\",text_value AS \"value\",note,count_before AS \"countBefore\",count_added AS \"countAdded\",count_after AS \"countAfter\",specimen_no AS \"specimenNo\",count_phase AS \"countPhase\",recorded_at AS \"recordedAt\" FROM medicuria_operations.m14_intraop_events"+w+"ORDER BY recorded_at",k));
   m.put("outcome",rows("SELECT completed_at AS \"completedAt\",summary,recorded_by AS \"recordedBy\" FROM medicuria_operations.m14_operative_outcomes"+w,k).stream().findFirst().orElse(null));
   m.put("recovery",rows("SELECT criterion_code AS \"criterionCode\",met,observation,aldrete_score AS \"aldreteScore\",assessed_by AS \"assessedBy\",assessed_at AS \"assessedAt\" FROM medicuria_operations.m14_recovery_assessments"+w+"ORDER BY assessed_at",k));
   m.put("canRequestHandover",a.permissions().contains("m14:handover"));
   m.put("may",may(a,caseId));
   m.put("handoverRequest",latestHandover(a,caseId).orElse(null));
   m.put("handoverHistory",rows("SELECT revision,destination_code AS \"destinationCode\",receiver_id AS \"receiverId\",receiver_name AS \"receiverName\",submitted_by AS \"submittedBy\",submitted_at AS \"submittedAt\",reassign_reason AS \"reassignReason\" FROM medicuria_operations.m14_handover_requests"+w+"ORDER BY revision",k));
   // The accepted handover keeps the four SBAR parts of the request it answers: the case page and the printed sheet read them here.
   m.put("handover",rows("SELECT h.identity_confirmed AS \"identityConfirmed\",h.read_back AS \"readBack\",h.acknowledged_by AS \"acknowledgedBy\",h.destination_code AS \"destinationCode\",h.receiver_name AS \"receiverName\",h.receiver_id AS \"receiverId\",h.completed_by AS \"completedBy\",h.completed_at AS \"completedAt\","+
    "q.situation,q.background,q.assessment,q.recommendation FROM medicuria_operations.m14_handovers h LEFT JOIN medicuria_operations.m14_handover_requests q ON q.cell_id=h.cell_id AND q.facility_id=h.facility_id AND q.case_id=h.case_id AND q.request_id=h.request_id "+
    "WHERE h.cell_id=? AND h.facility_id=? AND h.case_id=?",k).stream().findFirst().orElse(null));
   // The ward nurse's "Before theatre" checks (V1291), newest first: theatre sees them before it confirms the patient ready.
   m.put("wardPreparation",rows("SELECT "+M14WardLinkService.PREP_COLS+" FROM medicuria_operations.m14_ward_preparations p WHERE p.cell_id=? AND p.facility_id=? AND p.case_id=? ORDER BY p.recorded_at DESC,p.preparation_id",k));
   m.put("audit",rows("SELECT action,from_state AS \"fromState\",to_state AS \"toState\",case_version AS version,actor_id AS \"actorId\",occurred_at AS \"occurredAt\" FROM medicuria_operations.m14_audit_events"+w+"ORDER BY occurred_at LIMIT 200",k));
   return m;
  });
 }

 // ---------- readiness (S03) ----------
 public Map<String,Object> recordChecklist(Actor a,UUID caseId,Map<String,Object> b){
  a.require("m14:checklist");
  String phase=oneOf(b.get("phase"),PHASES,"invalid_phase"),item=code(b.get("itemCode"),"invalid_item"),res=oneOf(b.get("result"),Set.of("CONFIRMED","NOT_APPLICABLE"),"invalid_result");
  String note=text(b.get("note"),"invalid_note",500,false);
  if(res.equals("NOT_APPLICABLE")&&note==null)throw new WorkflowViolation("note_required");
  Map<String,Object> req=new LinkedHashMap<>();req.put("case",caseId.toString());req.put("phase",phase);req.put("item",item);req.put("res",res);req.put("note",note==null?"":note);
  return cmd(a,b.get("commandId"),"CHECKLIST",req,()->{
   lockCase(a,caseId,true);
   jdbc.update("INSERT INTO medicuria_operations.m14_checklist_responses(response_id,cell_id,facility_id,case_id,phase,item_code,result,note,recorded_by) VALUES(?,?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),caseId,phase,item,res,note,a.actor());
   audit(a,b.get("commandId"),caseId,phase+":"+item,"CHECKLIST_RECORDED",null,null,null,req);
   return Map.of("caseId",caseId.toString(),"phase",phase,"itemCode",item,"phaseStatus",jdbc.queryForObject("SELECT medicuria_operations.m14_phase_status(?,?,?,?)",String.class,a.cell(),a.facility(),caseId,phase));
  });
 }
 public Map<String,Object> recordException(Actor a,UUID caseId,Map<String,Object> b){
  // The surgeon and the anaesthetist of an emergency record the exception themselves; otherwise the right to record exceptions is asked.
  if(!a.permissions().contains("m14:perform")&&!a.permissions().contains("m14:anaesthesia"))a.require("m14:emergency_record");
  String scope=oneOf(b.get("scope"),Set.of("CONSENT","CHECKLIST"),"invalid_scope");
  String phase=b.get("phase")==null?null:oneOf(b.get("phase"),PHASES,"invalid_phase");
  if(scope.equals("CHECKLIST")!=(phase!=null))throw new WorkflowViolation("invalid_phase");
  String reason=code(b.get("reasonCode"),"invalid_reason"),why=text(b.get("rationale"),"invalid_rationale",1000,true);
  Map<String,Object> req=new LinkedHashMap<>();req.put("case",caseId.toString());req.put("scope",scope);req.put("phase",phase==null?"":phase);req.put("reason",reason);req.put("why",why);
  UUID id=UUID.randomUUID();
  return cmd(a,b.get("commandId"),"EXC_RECORD",req,()->{
   lockCase(a,caseId,true);
   // "Emergency consent exception confirmed within" (theatre_consent_exception_confirm_hours, V1072): the due time is stamped at recording.
   java.sql.Timestamp due=scope.equals("CONSENT")?java.sql.Timestamp.from(Instant.now().plus(java.time.Duration.ofHours(setting(a,"theatre_consent_exception_confirm_hours")))):null;
   jdbc.update("INSERT INTO medicuria_operations.m14_emergency_exceptions(exception_id,cell_id,facility_id,case_id,scope,phase,reason_code,rationale,recorded_by,confirm_due_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),caseId,scope,phase,reason,why,a.actor(),due);
   audit(a,b.get("commandId"),caseId,scope,"EMERGENCY_EXCEPTION_RECORDED",null,null,null,req);
   return Map.of("exceptionId",id.toString(),"status","PENDING_APPROVAL");
  });
 }
 public Map<String,Object> approveException(Actor a,UUID caseId,UUID exceptionId,Map<String,Object> b){
  a.require("m14:emergency_approve");
  // "Your confirmation" (V1072): the second person's note; required when the exception is a consent exception.
  String note=text(b.get("note"),"invalid_note",500,false);
  Map<String,Object> req=new LinkedHashMap<>();req.put("case",caseId.toString());req.put("exc",exceptionId.toString());req.put("note",note==null?"":note);
  return cmd(a,b.get("commandId"),"EXC_APPROVE",req,()->{
   var cur=jdbc.queryForList("SELECT recorded_by,approved_by,scope FROM medicuria_operations.m14_emergency_exceptions WHERE cell_id=? AND facility_id=? AND case_id=? AND exception_id=? FOR UPDATE",a.cell(),a.facility(),caseId,exceptionId);
   if(cur.size()!=1)throw new WorkflowViolation("not_found");
   if(cur.getFirst().get("approved_by")!=null)throw new WorkflowViolation("decision_already_made");
   if(a.actor().equals(cur.getFirst().get("recorded_by")))throw new WorkflowViolation("maker_checker_denied");
   if("CONSENT".equals(cur.getFirst().get("scope"))&&(note==null||note.strip().length()<3))throw new WorkflowViolation("m14_consent_confirmation_note_required");
   jdbc.update("UPDATE medicuria_operations.m14_emergency_exceptions SET approved_by=?,approved_at=clock_timestamp(),approval_note=? WHERE exception_id=?",a.actor(),note,exceptionId);
   audit(a,b.get("commandId"),caseId,"exception:"+exceptionId,"EMERGENCY_EXCEPTION_APPROVED",null,null,null,req);
   return Map.of("exceptionId",exceptionId.toString(),"status","APPROVED");
  });
 }
 public Map<String,Object> confirmReadiness(Actor a,UUID caseId,Map<String,Object> b){
  if(Boolean.TRUE.equals(b.get("withoutCheck")))return readyWithoutCheck(a,caseId,b);
  a.require("m14:readiness");
  if(!Boolean.TRUE.equals(b.get("identityConfirmed")))throw new WorkflowViolation("identity_confirmation_required");
  String lat=oneOf(b.get("confirmedLaterality"),LATERALITY,"invalid_laterality");
  UUID proof=b.get("consentProofId")==null?null:uuid(b.get("consentProofId"),"invalid_consent_proof");
  UUID exc=b.get("consentExceptionId")==null?null:uuid(b.get("consentExceptionId"),"invalid_exception");
  if((proof==null)==(exc==null))throw new WorkflowViolation("consent_basis_required");
  String inv=text(b.get("investigationsNote"),"invalid_note",1000,false),eq=text(b.get("equipmentNote"),"invalid_note",1000,false);
  Map<String,Object> req=new LinkedHashMap<>();req.put("case",caseId.toString());req.put("lat",lat);req.put("proof",proof==null?"":proof.toString());req.put("exc",exc==null?"":exc.toString());
  req.put("inv",inv==null?"":inv);req.put("eq",eq==null?"":eq);req.put("v",version(b.get("expectedVersion")));
  unpaidReason(b,req);
  return cmd(a,b.get("commandId"),"READINESS",req,()->{
   var c=lockCase(a,caseId,true);expect(c,b.get("expectedVersion"),"BOOKED");
   jdbc.update("INSERT INTO medicuria_operations.m14_readiness_reviews(review_id,cell_id,facility_id,case_id,reviewer_id,identity_confirmed,confirmed_laterality,consent_proof_id,consent_exception_id,investigations_note,equipment_note) VALUES(?,?,?,?,?,true,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),caseId,a.actor(),lat,proof,exc,inv,eq);
   return ready(a,b.get("commandId"),caseId,c,setting(a,"theatre_readiness_check")==1,"READINESS_CONFIRMED",req);
  });
 }
 /**
  * The hospital switched the readiness check off (theatre_readiness_check = 0): the theatre nurse or the surgeon marks the case ready alone.
  * It is audited with their name, and the database accepts it only while the stored setting is 0 (V1328). While the check is on this is refused.
  */
 private Map<String,Object> readyWithoutCheck(Actor a,UUID caseId,Map<String,Object> b){
  if(!a.permissions().contains("m14:readiness"))a.require("m14:perform");
  Map<String,Object> req=new LinkedHashMap<>(Map.of("case",caseId.toString(),"withoutCheck",true,"v",version(b.get("expectedVersion"))));
  unpaidReason(b,req);
  return cmd(a,b.get("commandId"),"READINESS",req,()->{
   var c=lockCase(a,caseId,true);expect(c,b.get("expectedVersion"),"BOOKED");
   if(setting(a,"theatre_readiness_check")==1)throw new WorkflowViolation("m14_readiness_check_required");
   return ready(a,b.get("commandId"),caseId,c,false,"READINESS_NOT_REQUIRED",req);
  });
 }
 /** The reason to go on although the patient has not paid; it is part of the command only when it is given. */
 private static void unpaidReason(Map<String,Object> b,Map<String,Object> req){
  String why=text(b.get("paymentOverrideReason"),"invalid_payment_reason",500,false);
  if(why!=null)req.put("paymentOverrideReason",why);
 }
 /**
  * Moves a booked case to ready and stamps, in one update, whether the hospital asked for the readiness check and on what ground the procedure is given
  * (paid, pays later, or a person's reason; V1336). An urgent or emergency case never waits for a payment.
  */
 private Map<String,Object> ready(Actor a,Object cmdId,UUID caseId,Map<String,Object> c,boolean required,String action,Map<String,Object> detail){
  long v=((Number)c.get("version")).longValue();
  UUID patient;try{patient=UUID.fromString(String.valueOf(c.get("patient_ref")).strip());}catch(IllegalArgumentException e){patient=null;}
  var paid=payments.ask(a,org.medicuria.operations.api.ServicePaymentGate.PROCEDURE,caseId,patient,!"ELECTIVE".equals(c.get("priority")),(String)detail.get("paymentOverrideReason"));
  if(jdbc.update("UPDATE medicuria_operations.m14_cases SET state='PRE_OP_VERIFIED',version=version+1,readiness_required=?,payment_basis=?,payment_state=?,payment_reason=? WHERE cell_id=? AND facility_id=? AND case_id=? AND version=?",
    required,paid.basis(),paid.state(),paid.reason(),a.cell(),a.facility(),caseId,v)!=1)throw new WorkflowViolation("stale_version");
  audit(a,cmdId,caseId,null,action,(String)c.get("state"),"PRE_OP_VERIFIED",v+1,detail);
  if("OVERRIDE".equals(paid.basis()))audit(a,cmdId,caseId,null,"READY_WITHOUT_PAYMENT","PRE_OP_VERIFIED","PRE_OP_VERIFIED",v+1,detail);
  return Map.of("caseId",caseId.toString(),"state","PRE_OP_VERIFIED","version",v+1);
 }
 public Map<String,Object> startProcedure(Actor a,UUID caseId,Map<String,Object> b){
  mayBeOperating(a,"m14:perform");
  Map<String,Object> req=Map.of("case",caseId.toString(),"v",version(b.get("expectedVersion")));
  return cmd(a,b.get("commandId"),"START",req,()->{
   var c=lockCase(a,caseId,true);requireOnCase(a,c,"m14:perform");expect(c,b.get("expectedVersion"),"PRE_OP_VERIFIED");
   // Drawn "team named before entry" and "first count before incision" (V1315): the two facility settings (default on) are stamped on the
   // case in the same update that starts it; the database trigger m14_case_start_prereq refuses the start from that stamp.
   long v=((Number)c.get("version")).longValue();
   if(jdbc.update("UPDATE medicuria_operations.m14_cases SET state='IN_PROCEDURE',version=version+1,start_team_required=?,start_first_count_required=? WHERE cell_id=? AND facility_id=? AND case_id=? AND version=?",
     setting(a,"theatre_team_before_entry")==1,setting(a,"theatre_first_count_before_incision")==1,a.cell(),a.facility(),caseId,v)!=1)throw new WorkflowViolation("stale_version");
   audit(a,b.get("commandId"),caseId,null,"PROCEDURE_STARTED",(String)c.get("state"),"IN_PROCEDURE",v+1,req);
   return Map.of("caseId",caseId.toString(),"state","IN_PROCEDURE","version",v+1);
  });
 }

 // ---------- anaesthesia (S04) ----------
 public Map<String,Object> recordAnaesthesia(Actor a,UUID caseId,Map<String,Object> b){
  a.require("m14:anaesthesia");
  // NOTE (a note with its reason) and SIGNATURE (signing the chart, once per case) are drawn chart actions; they carry fixed
  // field codes, and the database guard (V1307) enforces the same rule, including the single signature.
  String kind=oneOf(b.get("entryKind"),Set.of("ASSESSMENT","RECORD","NOTE","SIGNATURE"),"invalid_entry_kind");
  String field=kind.equals("NOTE")?"NOTE":kind.equals("SIGNATURE")?"CHART":code(b.get("fieldCode"),"invalid_field");
  String value=text(b.get("value"),"invalid_value",500,true);Instant at=instant(b.get("observedAt"),"invalid_time");
  if(kind.equals("SIGNATURE")&&b.get("correctsEntryId")!=null)throw new WorkflowViolation("invalid_correction");
  UUID corrects=b.get("correctsEntryId")==null?null:uuid(b.get("correctsEntryId"),"invalid_correction");
  Map<String,Object> req=new LinkedHashMap<>();req.put("case",caseId.toString());req.put("kind",kind);req.put("field",field);req.put("value",value);req.put("at",at.toString());req.put("corr",corrects==null?"":corrects.toString());
  UUID id=UUID.randomUUID();
  return cmd(a,b.get("commandId"),"ANAES",req,()->{
   var c=lockCase(a,caseId,true);
   jdbc.update("INSERT INTO medicuria_operations.m14_anaesthesia_entries(entry_id,cell_id,facility_id,case_id,entry_kind,field_code,value_text,observed_at,clinician_id,corrects_entry_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),caseId,kind,field,value,java.sql.Timestamp.from(at),a.actor(),corrects);
   audit(a,b.get("commandId"),caseId,field,"ANAESTHESIA_RECORDED",(String)c.get("state"),(String)c.get("state"),((Number)c.get("version")).longValue(),req);
   return Map.of("entryId",id.toString());
  });
 }

 // ---------- intra-operative record (S05) ----------
 public Map<String,Object> recordIntraop(Actor a,UUID caseId,Map<String,Object> b){
  a.require("m14:intraop");
  String kind=oneOf(b.get("eventKind"),Set.of("TEAM_MEMBER","COUNT","SPECIMEN","EVENT"),"invalid_event_kind");
  UUID staff=b.get("staffId")==null?null:uuid(b.get("staffId"),"invalid_staff");
  String item=b.get("itemCode")==null?null:code(b.get("itemCode"),"invalid_item"),value=text(b.get("value"),"invalid_value",500,false),note=text(b.get("note"),"invalid_note",500,false);
  Integer before=null,after=null,added=null;
  if(kind.equals("COUNT")){
   if(!(b.get("countBefore") instanceof Number x)||!(b.get("countAfter") instanceof Number y)||x.intValue()<0||y.intValue()<0||x.doubleValue()!=x.intValue()||y.doubleValue()!=y.intValue())throw new WorkflowViolation("invalid_count");
   before=x.intValue();after=y.intValue();
   // "Added during the operation" (V1077): the closing count is right when before + added = after.
   if(b.get("countAdded")!=null){if(!(b.get("countAdded") instanceof Number z)||z.doubleValue()!=z.intValue()||z.intValue()<0)throw new WorkflowViolation("invalid_count");added=z.intValue();}
   if(!countBalances(before,added,after)&&note==null)throw new WorkflowViolation("count_discrepancy_note_required");
  }
  // Drawn "first count before incision" (V1315): a FIRST count is the number counted before the start (before = after, nothing added);
  // it may be recorded once the case is ready. Any other count is a CLOSING count and is what the outcome gate needs.
  String phase=kind.equals("COUNT")?(b.get("countPhase")==null?"CLOSING":oneOf(b.get("countPhase"),Set.of("FIRST","CLOSING"),"invalid_count")):null;
  if("FIRST".equals(phase)&&(added!=null||!before.equals(after)))throw new WorkflowViolation("invalid_count");
  Map<String,Object> req=new LinkedHashMap<>();req.put("case",caseId.toString());req.put("kind",kind);if(phase!=null)req.put("phase",phase);req.put("staff",staff==null?"":staff.toString());req.put("item",item==null?"":item);
  req.put("value",value==null?"":value);req.put("note",note==null?"":note);req.put("b",before==null?-1:before);req.put("a",after==null?-1:after);req.put("add",added==null?-1:added);
  if(kind.equals("TEAM_MEMBER")&&(staff==null||value==null))throw new WorkflowViolation("invalid_team_member");
  UUID id=UUID.randomUUID();final Integer fb=before,fa=after,fadd=added;
  return cmd(a,b.get("commandId"),"INTRAOP",req,()->{
   var c=lockCase(a,caseId,true);
   if(kind.equals("TEAM_MEMBER")){
    // Case team roles (theatre_team_roles, V1073); scrub and circulating are two people (also a database rule).
    FacilitySettings.requireCode(jdbc,a.cell(),a.facility(),"M14","theatre_team_roles",value,"m14_team_role_not_configured");
    requireTwoNurses(value,jdbc.queryForList("SELECT text_value FROM medicuria_operations.m14_intraop_events WHERE cell_id=? AND facility_id=? AND case_id=? AND event_kind='TEAM_MEMBER' AND staff_id=?",
     String.class,a.cell(),a.facility(),caseId,staff));
   }
   // A specimen receives its own number here (drawn "it receives a number and a label"); nobody types it, so two pots never share one.
   String specimenNo=kind.equals("SPECIMEN")?nextSpecimenNo(a):null;
   jdbc.update("INSERT INTO medicuria_operations.m14_intraop_events(event_id,cell_id,facility_id,case_id,event_kind,staff_id,item_code,text_value,note,count_before,count_after,count_added,specimen_no,recorded_by,count_phase) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),caseId,kind,staff,item,value,note,fb,fa,fadd,specimenNo,a.actor(),phase);
   // Drawn: a wrong count is told at once to the surgeon, the theatre nurse and the anaesthetist.
   if(kind.equals("COUNT")&&!countBalances(fb,fadd,fa))tell(a,caseTeamAnd(a,caseId,"m14:intraop","m14:anaesthesia"),"Count is wrong: search before closing / Compte faux : chercher avant de fermer",
    "Open the operation record of the case."+inRoom(c)+" / Ouvrez le compte rendu opératoire de l’intervention."+inRoom(c));
   // A specimen goes out as its own outbox event "m14.specimen_recorded" carrying only identifiers (event, specimen number, patient
   // reference), so the laboratory side can open its order from the event; the specimen text stays in the theatre record.
   if(specimenNo!=null)audit(a,b.get("commandId"),caseId,kind,"SPECIMEN_RECORDED",(String)c.get("state"),(String)c.get("state"),((Number)c.get("version")).longValue(),req,
    Map.of("eventId",id.toString(),"specimenNo",specimenNo,"patientRef",String.valueOf(c.get("patient_ref"))));
   else audit(a,b.get("commandId"),caseId,kind,"INTRAOP_RECORDED",(String)c.get("state"),(String)c.get("state"),((Number)c.get("version")).longValue(),req);
   return specimenNo==null?Map.of("eventId",id.toString()):Map.of("eventId",id.toString(),"specimenNo",specimenNo);
  });
 }
 /** Next specimen number of this facility, SP-000001 upwards; the lock makes two theatres recording at once take two numbers. */
 private String nextSpecimenNo(Actor a){
  jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,0))::text","m14-specimen|"+a.cell()+"|"+a.facility());
  long n=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m14_intraop_events WHERE cell_id=? AND facility_id=? AND specimen_no IS NOT NULL",Long.class,a.cell(),a.facility())+1;
  return "SP-"+String.format(Locale.ROOT,"%06d",n);
 }
 /** Records the operative outcome and moves IN_PROCEDURE -> RECOVERY; DB gates require counts and the SIGN_OUT checklist (or an approved exception). */
 public Map<String,Object> recordOutcome(Actor a,UUID caseId,Map<String,Object> b){
  mayBeOperating(a,"m14:intraop","m14:perform");
  Instant done=instant(b.get("completedAt"),"invalid_time");String summary=text(b.get("summary"),"invalid_summary",2000,true);
  Map<String,Object> req=Map.of("case",caseId.toString(),"at",done.toString(),"summary",summary,"v",version(b.get("expectedVersion")));
  return cmd(a,b.get("commandId"),"OUTCOME",req,()->{
   var c=lockCase(a,caseId,true);operationRight(a,c);expect(c,b.get("expectedVersion"),"IN_PROCEDURE");
   jdbc.update("INSERT INTO medicuria_operations.m14_operative_outcomes(cell_id,facility_id,case_id,completed_at,summary,recorded_by) VALUES(?,?,?,?,?,?)",
    a.cell(),a.facility(),caseId,java.sql.Timestamp.from(done),summary,a.actor());
   tell(a,onShift(a,"m14:recovery"),"Patient coming to recovery / Patient au réveil","Open Recovery and handover."+inRoom(c)+" / Ouvrez Réveil et transmission."+inRoom(c));
   return moved(a,b.get("commandId"),caseId,c,"RECOVERY","OUTCOME_RECORDED",req);
  });
 }

 /**
  * Closes a case that no ward handover will close (V1331): the patient died, went to intensive care or to another hospital, or the operation was
  * abandoned. No recovery criterion and no score is asked. The case must be in recovery, so the counts and the sign-out are done; only a death
  * closes it from the operating table. The death itself is still certified by a doctor in the patient's record.
  */
 public Map<String,Object> closeCase(Actor a,UUID caseId,Map<String,Object> b){
  if(!a.permissions().contains("m14:perform"))a.require("m14:anaesthesia");
  String how=oneOf(b.get("outcome"),Set.of("DIED","INTENSIVE_CARE","TRANSFERRED","ABANDONED"),"invalid_closure");
  String note=text(b.get("note"),"invalid_note",1000,true);
  if(note.strip().length()<3)throw new WorkflowViolation("invalid_note");
  Map<String,Object> req=Map.of("case",caseId.toString(),"outcome",how,"note",note,"v",version(b.get("expectedVersion")));
  return cmd(a,b.get("commandId"),"CLOSE_CASE",req,()->{
   var c=lockCase(a,caseId,true);
   if(how.equals("DIED"))expect(c,b.get("expectedVersion"),"IN_PROCEDURE","RECOVERY");else expect(c,b.get("expectedVersion"),"RECOVERY");
   jdbc.update("INSERT INTO medicuria_operations.m14_case_closures(cell_id,facility_id,case_id,outcome,note,closed_by) VALUES(?,?,?,?,?,?)",a.cell(),a.facility(),caseId,how,note,a.actor());
   tell(a,caseTeamAnd(a,caseId,"m14:recovery"),"Theatre case closed / Dossier du bloc clos","Open the case to read how it ended."+inRoom(c)+" / Ouvrez le dossier pour lire l’issue."+inRoom(c));
   return moved(a,b.get("commandId"),caseId,c,"COMPLETED","CASE_CLOSED",req);
  });
 }

 // ---------- recovery and handover (S06) ----------
 public Map<String,Object> assessRecovery(Actor a,UUID caseId,Map<String,Object> b){
  a.require("m14:recovery");
  String crit=code(b.get("criterionCode"),"invalid_criterion");
  if(!(b.get("met") instanceof Boolean met))throw new WorkflowViolation("invalid_met");
  String obs=text(b.get("observation"),"invalid_observation",500,false);
  Integer score=null;
  if(b.get("aldreteScore")!=null){if(!(b.get("aldreteScore") instanceof Number n)||n.doubleValue()!=n.intValue()||n.intValue()<0||n.intValue()>10)throw new WorkflowViolation("invalid_aldrete_score");score=n.intValue();}
  Map<String,Object> req=new LinkedHashMap<>();req.put("case",caseId.toString());req.put("crit",crit);req.put("met",met);req.put("obs",obs==null?"":obs);req.put("aldrete",score==null?-1:score);
  final Integer aldrete=score;
  // The reserved ALDRETE entry (V1074) records the score alone, from the handover screen; it must carry the score.
  if("ALDRETE".equals(crit)&&score==null)throw new WorkflowViolation("m14_recovery_score_missing");
  UUID id=UUID.randomUUID();
  return cmd(a,b.get("commandId"),"RECOVERY",req,()->{
   var c=lockCase(a,caseId,true);
   jdbc.update("INSERT INTO medicuria_operations.m14_recovery_assessments(assessment_id,cell_id,facility_id,case_id,criterion_code,met,observation,assessed_by,aldrete_score) VALUES(?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),caseId,crit,met,obs,a.actor(),aldrete);
   audit(a,b.get("commandId"),caseId,crit,"RECOVERY_ASSESSED",(String)c.get("state"),(String)c.get("state"),((Number)c.get("version")).longValue(),req);
   return Map.of("assessmentId",id.toString(),"met",met);
  });
 }
 private Optional<Map<String,Object>> latestHandover(Actor a,UUID caseId){
  return rows("SELECT request_id AS \"requestId\",revision,destination_code AS \"destinationCode\",receiver_id AS \"receiverId\","+
   "receiver_name AS \"receiverName\",submitted_by AS \"submittedBy\",submitted_at AS \"submittedAt\",situation,background,assessment,recommendation,"+
   "(medicuria_operations.m14_receiver_on_shift(cell_id,facility_id,receiver_id) OR (single_person_allowed AND receiver_id=submitted_by AND medicuria_operations.m14_sender_on_shift(cell_id,facility_id,receiver_id))) AS \"receiverOnShift\",receiver_id=? AS \"isReceiver\" FROM medicuria_operations.m14_handover_requests "+
   "WHERE cell_id=? AND facility_id=? AND case_id=? ORDER BY revision DESC LIMIT 1",a.actor(),a.cell(),a.facility(),caseId).stream().findFirst();
 }
 private void bindHandoverActor(Actor a){
  jdbc.queryForObject("SELECT set_config('medicuria.m14_actor',?,true)",String.class,a.actor().toString());
 }
 /** The hospital chooses whether the person who hands over may also receive (setting recovery_handover_needs_second_person, ships 1). Inside the scoped transaction. */
 private boolean oneReceives(Actor a){return FacilitySettings.number(jdbc,a.cell(),a.facility(),"M14","recovery_handover_needs_second_person")==0;}
 /**
  * Staff the roster shows as current, active, on shift here and able to receive. Identifiers only: this service holds no staff names.
  * Where one person may do both, the person who asks is on the list by their own m14:handover right (V1790): no standard job holds both rights.
  */
 public List<Map<String,Object>> handoverReceivers(Actor a){
  a.require("m14:handover");
  return store.scoped(a,()->rows("SELECT actor_id AS \"receiverId\",shift_until AS \"shiftUntil\" FROM medicuria_operations.workforce_grants "+
   "WHERE cell_id=? AND facility_id=? AND (actor_id<>? OR ?) AND (medicuria_operations.m14_receiver_on_shift(cell_id,facility_id,actor_id) "+
   "OR (actor_id=? AND medicuria_operations.m14_sender_on_shift(cell_id,facility_id,actor_id))) ORDER BY actor_id LIMIT 500",a.cell(),a.facility(),a.actor(),oneReceives(a),a.actor()));
 }
 /** Handovers currently awaiting the signed-in receiver. Needs only m14:receive, so ward staff do not need the theatre record; m14:handover also, for a person who hands over and receives alone. */
 public List<Map<String,Object>> incomingHandovers(Actor a){
  if(!a.permissions().contains("m14:handover"))a.require("m14:receive");
  // Each handover carries what was given in theatre and the orders after the operation, so the receiver reads them before accepting.
  return store.scoped(a,()->rows("SELECT r.request_id AS \"requestId\",r.case_id AS \"caseId\",c.version,c.patient_ref AS \"patientRef\",c.procedure_code AS \"procedureCode\",c.laterality,"+
   "r.destination_code AS \"destinationCode\",r.receiver_name AS \"receiverName\",r.submitted_by AS \"submittedBy\",r.submitted_at AS \"submittedAt\","+
   "r.situation,r.background,r.assessment,r.recommendation FROM medicuria_operations.m14_handover_requests r "+
   "JOIN medicuria_operations.m14_cases c ON c.cell_id=r.cell_id AND c.facility_id=r.facility_id AND c.case_id=r.case_id AND c.state='RECOVERY' "+
   "WHERE r.cell_id=? AND r.facility_id=? AND r.receiver_id=? AND r.revision=(SELECT max(x.revision) FROM medicuria_operations.m14_handover_requests x "+
   "WHERE x.cell_id=r.cell_id AND x.facility_id=r.facility_id AND x.case_id=r.case_id) ORDER BY r.submitted_at,r.request_id LIMIT 200",a.cell(),a.facility(),a.actor()).stream().map(r->withTheatreCare(a,r)).toList());
 }
 /**
  * Adds to one case row the medicines and fluids given in theatre and recovery (a corrected line is left out, its correction is shown) and the
  * "Orders after the operation" of the latest operation record. For the ward: the medicines are already given, so nobody gives them twice.
  */
 Map<String,Object> withTheatreCare(Actor a,Map<String,Object> row){
  UUID caseId=UUID.fromString((String)row.get("caseId"));Object[] k={a.cell(),a.facility(),caseId};
  Map<String,Object> m=new LinkedHashMap<>(row);
  m.put("medications",rows("SELECT t.entry_id AS \"entryId\",t.kind,t.name,t.dose,t.route,t.given_at AS \"givenAt\",t.given_by AS \"givenBy\" FROM medicuria_operations.m14_medication_entries t WHERE t.cell_id=? AND t.facility_id=? AND t.case_id=? "+
   "AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_medication_entries x WHERE x.cell_id=t.cell_id AND x.facility_id=t.facility_id AND x.corrects_entry_id=t.entry_id) ORDER BY t.given_at,t.entry_id",k));
  m.put("postOp",rows("SELECT t.procedure_done AS \"procedureDone\",t.blood_loss_ml AS \"bloodLossMl\",t.post_op_orders AS \"orders\",t.recorded_by AS \"recordedBy\",t.recorded_at AS \"recordedAt\" FROM medicuria_operations.m14_operative_notes t "+
   "WHERE t.cell_id=? AND t.facility_id=? AND t.case_id=? ORDER BY t.recorded_at DESC,t.note_id LIMIT 1",k).stream().findFirst().orElse(null));
  return m;
 }
 /** The inbox recognises this title and opens Recovery and handover (PersonalInbox.tsx); keep the two in step. */
 static final String HANDOVER_TITLE="Patient to accept from theatre / Patient à accepter du bloc";
 /**
  * Queues an M37 internal message to the named receiver through the existing message path (its own audit, outbox and delivery queue) in
  * the caller's transaction. It carries no patient or clinical content. The sender needs no general m37 permission for this one message.
  */
 private void notifyReceiver(Actor a,UUID requestId,UUID receiverId){
  // Through M37's api the message has a template and is really delivered. The older direct item stays only for a service built without the api.
  if(notices!=null){notices.sendToStaff(a,MODULE_CODE,requestId,receiverId,HANDOVER_TITLE,
   "Open Recovery and handover, confirm who the patient is and accept. / Ouvrez Réveil et transmission, vérifiez l’identité du patient et acceptez.","en");return;}
  store.create(new Actor(a.actor(),a.cell(),a.facility(),Set.of("m37:create")),"M37",new OperationsApi.NewItem("MESSAGE",Map.of(
   "title","Surgical handover awaiting acknowledgement","recipientRef",receiverId.toString(),"templateRef","M14_HANDOVER_REQUEST","channel","internal"),requestId));
 }
 public Map<String,Object> requestHandover(Actor a,UUID caseId,Map<String,Object> b){
  a.require("m14:handover");
  String dest=code(b.get("destinationCode"),"invalid_destination"),receiver=text(b.get("receiverName"),"invalid_receiver",200,true);
  UUID receiverId=uuid(b.get("receiverId"),"invalid_receiver");
  if(receiverId.equals(a.actor())&&!store.scoped(a,()->oneReceives(a)))throw new WorkflowViolation("independent_receiver_required");
  UUID previous=b.get("previousRequestId")==null?null:uuid(b.get("previousRequestId"),"invalid_request");
  String[] parts={"situation","background","assessment","recommendation"},sbar=new String[4];
  for(int i=0;i<4;i++)sbar[i]=text(b.get(parts[i]),"invalid_sbar",1000,true);
  String reason=text(b.get("reassignReason"),"invalid_reassign_reason",500,previous!=null);
  if(previous==null?reason!=null:reason.length()<8)throw new WorkflowViolation("invalid_reassign_reason");
  Map<String,Object> req=new LinkedHashMap<>();for(int i=0;i<4;i++)req.put(parts[i],sbar[i]);req.put("reason",reason==null?"":reason);
  req.put("case",caseId.toString());req.put("dest",dest);req.put("receiver",receiver);req.put("rid",receiverId.toString());req.put("previous",previous==null?"":previous.toString());req.put("v",version(b.get("expectedVersion")));
  return cmd(a,b.get("commandId"),"REQUEST_HANDOVER",req,()->{
   var c=lockCase(a,caseId,true);expect(c,b.get("expectedVersion"),"RECOVERY");
   var prior=latestHandover(a,caseId);
   if(!Objects.equals(prior.map(r->r.get("requestId")).orElse(null),previous==null?null:previous.toString()))
    throw new WorkflowViolation("stale_handover_request");
   long revision=prior.map(r->((Number)r.get("revision")).longValue()+1).orElse(1L);
   UUID requestId=UUID.randomUUID();
   // "Recovery score needed to leave" (theatre_recovery_score_to_leave, V1072): stamped on the request; the database repeats the check.
   long minScore=setting(a,"theatre_recovery_score_to_leave");
   var scores=jdbc.queryForList("SELECT aldrete_score FROM medicuria_operations.m14_recovery_assessments WHERE cell_id=? AND facility_id=? AND case_id=? AND aldrete_score IS NOT NULL ORDER BY assessed_at DESC,assessment_id DESC LIMIT 1",
    Integer.class,a.cell(),a.facility(),caseId);
   requireScore(scores.isEmpty()?null:scores.getFirst(),minScore);
   bindHandoverActor(a);
   jdbc.update("INSERT INTO medicuria_operations.m14_handover_requests(cell_id,facility_id,case_id,request_id,revision,submitted_by,receiver_id,receiver_name,destination_code,situation,background,assessment,recommendation,reassign_reason,min_aldrete) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),caseId,requestId,revision,a.actor(),receiverId,receiver,dest,sbar[0],sbar[1],sbar[2],sbar[3],reason,(int)minScore);
   Map<String,Object> routing=new LinkedHashMap<>(Map.of("requestId",requestId.toString(),"receiverId",receiverId.toString()));
   prior.ifPresent(r->routing.put("previousReceiverId",r.get("receiverId")));
   notifyReceiver(a,requestId,receiverId);
   audit(a,b.get("commandId"),caseId,requestId.toString(),previous==null?"HANDOVER_REQUESTED":"HANDOVER_REASSIGNED","RECOVERY","RECOVERY",version(b.get("expectedVersion")),req,routing);
   return Map.of("requestId",requestId.toString(),"state","RECOVERY","version",version(b.get("expectedVersion")));
  });
 }
 public Map<String,Object> acknowledgeHandover(Actor a,UUID caseId,Map<String,Object> b){
  final boolean receives=a.permissions().contains("m14:receive");
  if(!receives)a.require("m14:handover");
  UUID requestId=uuid(b.get("requestId"),"invalid_request");
  if(!Boolean.TRUE.equals(b.get("identityConfirmed")))throw new WorkflowViolation("identity_confirmation_required");
  String readBack=text(b.get("readBack"),"invalid_read_back",1000,true);
  Map<String,Object> req=Map.of("case",caseId.toString(),"requestId",requestId.toString(),"readBack",readBack,"v",version(b.get("expectedVersion")));
  return cmd(a,b.get("commandId"),"ACK_HANDOVER",req,()->{
   var c=lockCase(a,caseId,true);expect(c,b.get("expectedVersion"),"RECOVERY");
   var pending=latestHandover(a,caseId).orElseThrow(()->new WorkflowViolation("stale_handover_request"));
   // m14:handover alone accepts only the person's own hand-over, which the database lets them send to themselves where the hospital allows one person.
   if(!receives&&!(Boolean.TRUE.equals(pending.get("isReceiver"))&&a.actor().toString().equals(String.valueOf(pending.get("submittedBy")))))throw new WorkflowViolation("capability_denied");
   if(!requestId.toString().equals(pending.get("requestId")))throw new WorkflowViolation("stale_handover_request");
   if(!Boolean.TRUE.equals(pending.get("isReceiver")))throw new WorkflowViolation("assigned_receiver_required");
   bindHandoverActor(a);
   jdbc.update("INSERT INTO medicuria_operations.m14_handovers(cell_id,facility_id,case_id,destination_code,receiver_name,receiver_id,completed_by,request_id,acknowledged_by,identity_confirmed,read_back) "+
    "SELECT cell_id,facility_id,case_id,destination_code,receiver_name,receiver_id,submitted_by,request_id,?,true,? FROM medicuria_operations.m14_handover_requests "+
    "WHERE cell_id=? AND facility_id=? AND case_id=? AND request_id=?",a.actor(),readBack,a.cell(),a.facility(),caseId,requestId);
   return moved(a,b.get("commandId"),caseId,c,"COMPLETED",a.actor().toString().equals(String.valueOf(pending.get("submittedBy")))?"HANDOVER_ONE_PERSON":"HANDOVER_COMPLETED",req);
  });
 }
}
