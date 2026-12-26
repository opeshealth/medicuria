package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.api.StaffAnnouncements;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * The hospital's emergency status (M29): normal, major-incident alert (standby) or mass casualty declared. Every member of the facility
 * reads it, so every staff screen can show one banner and the emergency desk can switch to mass-casualty triage. Declaring, changing and
 * standing down need m29:emergency_declare; m29:emergency_start (the doctor on duty and the nurse in charge) may start an alert or raise it, never lower it (hospital director, medical director or the person the hospital names as incident commander).
 *
 * Stored as one versioned facility setting (V200 facility_settings, module M29, key emergency_status) with the same permanent history,
 * optimistic version, reason and command id as every other facility setting, so every declaration and stand-down stays on record with who
 * and why. The status holds no patient data. Every change of level is told to the staff through M37's internal inbox, never outside the hospital.
 */
@Service
public final class EmergencyStatus {
 static final String MODULE="M29",KEY="emergency_status";
 /** DECLARE: every change. START: begin an alert or raise it, never lower it. Who holds which is decided in the job rights. */
 static final String DECLARE="m29:emergency_declare",START="m29:emergency_start";
 static final Set<String> HISTORY_READERS=Set.of(DECLARE,START,"m29:read","m29:casualty_read","m29:casualty_record");
 public static final List<String> LEVELS=List.of("NORMAL","ALERT","MASS_CASUALTY");
 public static final List<String> KINDS=List.of("ROAD_TRAFFIC","FIRE","BUILDING_COLLAPSE","VIOLENCE","OUTBREAK","CHEMICAL","FLOOD","OTHER");
 private static final JsonMapper READER=JsonMapper.builder().build();

 public record Change(String level,String kind,String incident,Integer expectedCasualties,String location,Long expectedVersion,String reason,UUID commandId){}

 private final OperationsStore store;private final JdbcTemplate jdbc;private final JsonMapper json;private final StaffAnnouncements staff;
 public EmergencyStatus(OperationsStore store,JdbcTemplate jdbc,JsonMapper json,StaffAnnouncements staff){this.store=store;this.jdbc=jdbc;this.json=json;this.staff=staff;}

 /** Hospital setting: who is told when the level changes. A group is the holders of its jobs (M37); everybody until the hospital chooses. */
 static final String AUDIENCE_KEY="emergency_status_audience";
 static final List<String> AUDIENCES=List.of(StaffAnnouncements.ALL_STAFF,"ED","WRD","THR","EMERGENCY_TEAM");
 /** stored is null until the hospital chooses a group: everybody is told. */
 static String audienceOf(String stored){return stored!=null&&AUDIENCES.contains(stored)?stored:StaffAnnouncements.ALL_STAFF;}

 /**
  * SQL for M37's inbox (aliases n: the message's job, i: its item): this message told the staff of an emergency that has since been stood down.
  * The stand-down is the permanent record of the setting, so an older message is calm too, and one of the next declaration is not.
  */
 static final String STOOD_DOWN="(i.fields->>'routingRef'='module:"+MODULE+"' AND EXISTS(SELECT 1 FROM medicuria_operations.facility_setting_history z WHERE z.cell_id=n.cell_id "+
  "AND z.facility_id=n.facility_id AND z.module_id='"+MODULE+"' AND z.setting_key='"+KEY+"' AND z.value->>'level'='NORMAL' AND z.occurred_at>n.created_at))";

 /** urgent: a mass casualty, the one level that needs everybody at once. */
 record Notice(String title,String body,boolean urgent){}
 /** What the staff read about a change of level, English then French; null when the level stays the same. */
 static Notice notice(String from,Map<String,Object> value,String reason){
  String level=String.valueOf(value.get("level"));
  if(level.equals(from))return null;
  String title=switch(level){
   case "MASS_CASUALTY"->"Mass casualty declared / Afflux massif déclaré";
   case "ALERT"->"Major incident alert / Alerte incident majeur";
   default->"Emergency over: back to normal / Fin de l’urgence : retour à la normale";
  };
  List<String> lines=new ArrayList<>();
  if(value.get("incident") instanceof String s)lines.add("Incident / Incident : "+s);
  if(value.get("location") instanceof String s&&!s.isEmpty())lines.add("Place / Lieu : "+s);
  if(value.get("expectedCasualties") instanceof Number n)lines.add("Casualties expected / Victimes attendues : "+n);
  lines.add("Reason / Motif : "+reason);
  return new Notice(title,String.join("\n",lines),"MASS_CASUALTY".equals(level));
 }
 /** Tells the staff inside the hospital, in the transaction of the change. Returns how many were reached: nobody to tell never stops a declaration. */
 private int tell(OperationWorkflow.Actor a,UUID command,Notice n){
  if(n==null||staff==null)return 0;
  var stored=jdbc.queryForList("SELECT value#>>'{}' FROM medicuria_operations.facility_settings WHERE cell_id=? AND facility_id=? AND module_id=? AND setting_key=?",
   String.class,a.cell(),a.facility(),MODULE,AUDIENCE_KEY);
  String audience=audienceOf(stored.isEmpty()?null:stored.getFirst());
  // A group without anybody would leave the alert unheard: then everybody is told.
  if(staff.reach(a,audience)==0)audience=StaffAnnouncements.ALL_STAFF;
  if(staff.reach(a,audience)==0)return 0;
  UUID message=UUID.nameUUIDFromBytes((command+"|emergency-status").getBytes(StandardCharsets.UTF_8));
  return (n.urgent()?staff.announceUrgently(a,MODULE,message,audience,n.title(),n.body()):staff.announce(a,MODULE,message,audience,n.title(),n.body())).recipients();
 }

 private static String text(String s,int max,boolean required){
  String v=s==null?"":s.strip();
  if(required&&v.isEmpty())throw new IllegalArgumentException("text");
  if(v.length()>max||v.chars().anyMatch(c->c<32||c==127||c=='<'||c=='>'))throw new IllegalArgumentException("text");
  return v;
 }

 /** The stored value for a change, or IllegalArgumentException. Pure, so it is unit tested without a database. */
 public static Map<String,Object> check(Change c,UUID actor,Instant at){
  if(c==null||c.level()==null||!LEVELS.contains(c.level()))throw new IllegalArgumentException("level");
  Map<String,Object> v=new LinkedHashMap<>();
  v.put("level",c.level());
  if(!"NORMAL".equals(c.level())){
   if(c.kind()==null||!KINDS.contains(c.kind()))throw new IllegalArgumentException("kind");
   v.put("kind",c.kind());
   v.put("incident",text(c.incident(),120,true));
   v.put("location",text(c.location(),120,false));
   Integer n=c.expectedCasualties();
   if(n!=null&&(n<0||n>5000))throw new IllegalArgumentException("casualties");
   v.put("expectedCasualties",n);
  }
  v.put("changedAt",at.toString());
  v.put("changedBy",actor.toString());
  return v;
 }

 /** Same level, kind, incident, location, casualties and declarer; numbers compared by value (JSON reads them back as Integer or Long). */
 static boolean sameIntent(Map<String,Object> a,Map<String,Object> b){
  if(!a.keySet().equals(b.keySet()))return false;
  for(var e:a.entrySet()){
   Object x=e.getValue(),y=b.get(e.getKey());
   if(x instanceof Number n&&y instanceof Number m){if(n.longValue()!=m.longValue())return false;}
   else if(!Objects.equals(x,y))return false;
  }
  return true;
 }

 /** The incident id of a stored non-NORMAL status, if any. */
 static Optional<Long> previousIncident(String stored){
  if(stored==null)return Optional.empty();
  try{
   @SuppressWarnings("unchecked") Map<String,Object> m=READER.readValue(stored,Map.class);
   if(m==null||"NORMAL".equals(m.get("level"))||!(m.get("incidentId") instanceof Number n))return Optional.empty();
   return Optional.of(n.longValue());
  }catch(RuntimeException e){return Optional.empty();}
 }

 private record Stored(Map<String,Object> value,long version){}
 /** The stored status and its version. No row means normal; so does a value that cannot be read, so a damaged row never raises an alert. */
 private Stored load(OperationWorkflow.Actor a){
  var rows=jdbc.queryForList("SELECT value::text AS value,version FROM medicuria_operations.facility_settings WHERE cell_id=? AND facility_id=? AND module_id=? AND setting_key=?",
   a.cell(),a.facility(),MODULE,KEY);
  if(rows.isEmpty())return new Stored(Map.of("level","NORMAL"),0);
  Map<String,Object> v;
  try{
   @SuppressWarnings("unchecked") Map<String,Object> m=READER.readValue((String)rows.getFirst().get("value"),Map.class);
   v=m!=null&&LEVELS.contains(m.get("level"))?m:Map.of("level","NORMAL");
  }catch(RuntimeException e){v=Map.of("level","NORMAL");}
  return new Stored(v,((Number)rows.getFirst().get("version")).longValue());
 }

 private Map<String,Object> view(Stored s,boolean canDeclare){
  Map<String,Object> m=new LinkedHashMap<>(s.value());
  m.put("version",s.version());m.put("levels",LEVELS);m.put("kinds",KINDS);m.put("canDeclare",canDeclare);
  return m;
 }

 /** Current status for any signed-in member of the facility. canDeclare is computed by the caller from the workforce grant, if any. */
 public Map<String,Object> current(OperationWorkflow.Actor member,boolean canDeclare){
  return view(store.scoped(member,()->load(member)),canDeclare);
 }

 /** The last 20 changes, newest first: level, incident, reason, who and when. Whoever may open the casualty list of the incident
  *  (declare, start, read or record casualties) also reads how the status changed; nobody else. */
 public Map<String,Object> history(OperationWorkflow.Actor a){
  if(HISTORY_READERS.stream().noneMatch(a.permissions()::contains))a.require("m29:read");
  return store.scoped(a,()->{
   var rows=jdbc.queryForList("SELECT version,value::text AS value,reason,actor_id::text AS actor,occurred_at FROM medicuria_operations.facility_setting_history "+
    "WHERE cell_id=? AND facility_id=? AND module_id=? AND setting_key=? ORDER BY version DESC LIMIT 20",a.cell(),a.facility(),MODULE,KEY);
   List<Map<String,Object>> out=new ArrayList<>();
   for(var r:rows){
    Map<String,Object> e=new LinkedHashMap<>();
    try{@SuppressWarnings("unchecked") Map<String,Object> v=READER.readValue((String)r.get("value"),Map.class);e.putAll(v);}catch(RuntimeException ex){e.put("level","NORMAL");}
    e.put("version",r.get("version"));e.put("reason",r.get("reason"));e.put("actorId",r.get("actor"));e.put("recordedAt",CasualtyBoard.instant(r.get("occurred_at")));
    out.add(e);
   }
   return Map.of("changes",out);
  });
 }

 /** Declares, changes or stands down. Optimistic version, a reason of 5 to 300 characters and one command id per intent. */
 public Map<String,Object> change(OperationWorkflow.Actor a,Change c){
  boolean full=a.permissions().contains(DECLARE);
  if(!full)a.require(START);
  if(c==null||c.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  String reason=c.reason()==null?"":c.reason().strip();
  if(c.expectedVersion()==null||c.expectedVersion()<0||reason.length()<5||reason.length()>300||reason.chars().anyMatch(x->x<32))
   throw new WorkflowViolation("invalid_setting_value");
  return store.scoped(a,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,200))::text","facility-settings|"+a.cell()+"|"+a.facility()+"|"+MODULE);
   var replay=jdbc.queryForList("SELECT version,value::text AS value,reason FROM medicuria_operations.facility_setting_history WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    a.cell(),a.facility(),a.actor(),c.commandId());
   if(!replay.isEmpty()){
    var r=replay.getFirst();
    Map<String,Object> asked;
    try{asked=check(c,a.actor(),Instant.EPOCH);}catch(IllegalArgumentException e){throw new WorkflowViolation("idempotency_collision");}
    Map<String,Object> was;
    try{@SuppressWarnings("unchecked") Map<String,Object> m=READER.readValue((String)r.get("value"),Map.class);was=new LinkedHashMap<>(m);}catch(RuntimeException e){throw new WorkflowViolation("idempotency_collision");}
    asked.remove("changedAt");was.remove("changedAt");was.remove("incidentId");
    if(((Number)r.get("version")).longValue()!=c.expectedVersion()+1||!reason.equals(r.get("reason"))||!sameIntent(asked,was))
     throw new WorkflowViolation("idempotency_collision");
    return view(load(a),true);
   }
   var now=jdbc.queryForList("SELECT value::text AS value,version FROM medicuria_operations.facility_settings WHERE cell_id=? AND facility_id=? AND module_id=? AND setting_key=? FOR UPDATE",
    a.cell(),a.facility(),MODULE,KEY);
   long version=now.isEmpty()?0:((Number)now.getFirst().get("version")).longValue();
   if(version!=c.expectedVersion())throw new WorkflowViolation("stale_version");
   Map<String,Object> value;
   try{value=check(c,a.actor(),Instant.now());}catch(IllegalArgumentException e){throw new WorkflowViolation("invalid_setting_value");}
   // Who may only start an alert never lowers the level and never stands it down.
   String from=String.valueOf(load(a).value().getOrDefault("level","NORMAL"));
   if(!full&&LEVELS.indexOf(String.valueOf(value.get("level")))<=LEVELS.indexOf(from))throw new WorkflowViolation("capability_denied");
   // The incident keeps one id from declaration to stand-down: escalating ALERT to MASS_CASUALTY or updating the details keeps it, so the
   // casualty board (CasualtyBoard) keeps its casualties and tag numbers. A new declaration after NORMAL gets the new version as its id.
   if(!"NORMAL".equals(value.get("level")))value.put("incidentId",previousIncident(now.isEmpty()?null:(String)now.getFirst().get("value")).orElse(version+1));
   String encoded=json.writeValueAsString(value);
   if(now.isEmpty())jdbc.update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,?,?,?::jsonb,?)",
     a.cell(),a.facility(),MODULE,KEY,encoded,a.actor());
   else jdbc.update("UPDATE medicuria_operations.facility_settings SET value=?::jsonb,version=version+1,updated_by=?,updated_at=clock_timestamp() "+
     "WHERE cell_id=? AND facility_id=? AND module_id=? AND setting_key=?",encoded,a.actor(),a.cell(),a.facility(),MODULE,KEY);
   jdbc.update("INSERT INTO medicuria_operations.facility_setting_history(change_id,cell_id,facility_id,module_id,setting_key,version,previous_value,value,reason,actor_id,command_id) "+
    "VALUES(?,?,?,?,?,?,?::jsonb,?::jsonb,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),MODULE,KEY,version+1,now.isEmpty()?null:now.getFirst().get("value"),encoded,reason,a.actor(),c.commandId());
   int told=tell(a,c.commandId(),notice(from,value,reason));
   var out=view(load(a),true);out.put("told",told);return out;
  });
 }
}
