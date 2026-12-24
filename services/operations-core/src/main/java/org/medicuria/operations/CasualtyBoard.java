package org.medicuria.operations;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * The mass-casualty board (M29, V504). While the hospital is on ALERT or MASS_CASUALTY (EmergencyStatus) the emergency team registers each
 * casualty under the next tag number of that declaration, sets and changes the triage tag, links the patient once identified and records
 * where the casualty went. Reading needs m29:casualty_read, m29:casualty_record or m29:emergency_declare; every change needs
 * m29:casualty_record. Each change is optimistic (expectedVersion), carries one command id (a replay with the same intent returns the same
 * casualty; a different intent is idempotency_collision) and adds a permanent event with who and when. Quick entry may leave the sex empty;
 * once the casualty is identified the patient record holds it.
 */
@Service
public final class CasualtyBoard {
 public static final List<String> TAGS=List.of("IMMEDIATE","DELAYED","MINIMAL","EXPECTANT","DEAD");
 /** Male or female (V510). A casualty registered before the sex is known has none (null): "not recorded" is not a sex. */
 public static final List<String> SEXES=List.of("MALE","FEMALE");
 public static final List<String> DISPOSITIONS=List.of("IN_DEPARTMENT","THEATRE","WARD","INTENSIVE_CARE","TRANSFERRED","DISCHARGED","DIED");
 public static final List<String> ACTIONS=List.of("TRIAGE","IDENTIFY","DISPOSITION","DESCRIBE");
 private static final String T="medicuria_operations.m29_casualties",E="medicuria_operations.m29_casualty_events";

 public record Register(String triageTag,String sex,Integer estimatedAge,String description,UUID commandId){}
 public record Command(String action,Long expectedVersion,String triageTag,UUID patientId,String disposition,String dispositionDetail,String description,UUID commandId){}

 private final OperationsStore store;private final JdbcTemplate jdbc;private final JsonMapper json;
 public CasualtyBoard(OperationsStore store,JdbcTemplate jdbc,JsonMapper json){this.store=store;this.jdbc=jdbc;this.json=json;}

 static String text(String s,int max){
  if(s==null)return null;
  String v=s.strip();
  if(v.isEmpty())return null;
  if(v.length()>max||v.chars().anyMatch(c->c<32||c==127||c=='<'||c=='>'))throw new IllegalArgumentException("text");
  return v;
 }
 /** Checks a registration; pure, unit tested. */
 static void checkRegister(Register r){
  if(r==null||r.commandId()==null)throw new IllegalArgumentException("command");
  if(!TAGS.contains(r.triageTag()))throw new IllegalArgumentException("tag");
  if(r.sex()!=null&&!SEXES.contains(r.sex()))throw new IllegalArgumentException("sex");
  if(r.estimatedAge()!=null&&(r.estimatedAge()<0||r.estimatedAge()>120))throw new IllegalArgumentException("age");
  text(r.description(),200);
 }
 /** Checks a command; pure, unit tested. */
 static void checkCommand(Command c){
  if(c==null||c.commandId()==null||c.expectedVersion()==null||c.expectedVersion()<1||!ACTIONS.contains(c.action()))throw new IllegalArgumentException("command");
  switch(c.action()){
   case "TRIAGE"->{if(!TAGS.contains(c.triageTag()))throw new IllegalArgumentException("tag");}
   case "IDENTIFY"->{if(c.patientId()==null)throw new IllegalArgumentException("patient");}
   case "DISPOSITION"->{if(!DISPOSITIONS.contains(c.disposition()))throw new IllegalArgumentException("disposition");text(c.dispositionDetail(),120);}
   default->{if(text(c.description(),200)==null)throw new IllegalArgumentException("description");}
  }
 }

 /** What may still be recorded on a casualty: everything while its incident is the active one, afterwards only who the person is. */
 static boolean openFor(String action,long incident,long active){return incident==active||"IDENTIFY".equals(action)||"DESCRIBE".equals(action);}

 private static void canRead(OperationWorkflow.Actor a){
  var p=a.permissions();
  if(!p.contains("m29:casualty_read")&&!p.contains("m29:casualty_record")&&!p.contains("m29:emergency_declare")&&!p.contains(EmergencyStatus.START))throw new WorkflowViolation("capability_denied");
 }
 /** The current declaration: the incident id of emergency_status (the version that declared it) when its level is not NORMAL, else 0. */
 private long activeIncident(OperationWorkflow.Actor a){
  var rows=jdbc.queryForList("SELECT value->>'level' AS level,value->>'incidentId' AS incident,version FROM medicuria_operations.facility_settings WHERE cell_id=? AND facility_id=? AND module_id='M29' AND setting_key='emergency_status'",
   a.cell(),a.facility());
  if(rows.isEmpty()||"NORMAL".equals(rows.getFirst().get("level")))return 0;
  // EmergencyStatus keeps incidentId from declaration to stand-down; a status stored before it existed falls back to its version.
  Object id=rows.getFirst().get("incident");
  return id!=null?Long.parseLong((String)id):((Number)rows.getFirst().get("version")).longValue();
 }
 /** A database time as an instant with its zone (UTC), so a phone or a page shows it in hospital time and never an hour off. */
 static String instant(Object at){return at==null?null:at instanceof java.sql.Timestamp ts?ts.toInstant().toString():at instanceof java.time.OffsetDateTime o?o.toInstant().toString():String.valueOf(at);}
 /** One casualty as the board shows it; the tag number is printed as MC-001. */
 private static Map<String,Object> row(Map<String,Object> r){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("casualtyId",String.valueOf(r.get("casualty_id")));m.put("incidentVersion",r.get("incident_version"));
  int n=((Number)r.get("tag_number")).intValue();
  m.put("tagNumber",n);m.put("tag",String.format("MC-%03d",n));m.put("triageTag",r.get("triage_tag"));m.put("sex",r.get("sex"));
  m.put("estimatedAge",r.get("estimated_age"));m.put("description",r.get("description"));
  m.put("patientId",r.get("patient_id")==null?null:String.valueOf(r.get("patient_id")));
  m.put("disposition",r.get("disposition"));m.put("dispositionDetail",r.get("disposition_detail"));m.put("version",r.get("version"));
  m.put("registeredAt",instant(r.get("registered_at")));m.put("updatedAt",instant(r.get("updated_at")));
  return m;
 }
 private Map<String,Object> one(OperationWorkflow.Actor a,UUID id){
  var rows=jdbc.queryForList("SELECT * FROM "+T+" WHERE cell_id=? AND facility_id=? AND casualty_id=?",a.cell(),a.facility(),id);
  if(rows.isEmpty())throw new WorkflowViolation("not_found");
  return row(rows.getFirst());
 }

 /** One casualty's history (drawn 10-emergency Mass casualty > casualty "History"): every recorded step of the append-only V505 event store, oldest first. */
 public Map<String,Object> history(OperationWorkflow.Actor a,UUID casualtyId){
  canRead(a);
  if(casualtyId==null)throw new WorkflowViolation("not_found");
  return store.scoped(a,()->{
   if(jdbc.queryForList("SELECT 1 FROM "+T+" WHERE cell_id=? AND facility_id=? AND casualty_id=?",a.cell(),a.facility(),casualtyId).isEmpty())throw new WorkflowViolation("not_found");
   List<Map<String,Object>> out=new ArrayList<>();
   for(var r:jdbc.queryForList("SELECT version,action,snapshot::text AS snapshot,actor_id,occurred_at FROM "+E+" WHERE cell_id=? AND facility_id=? AND casualty_id=? ORDER BY version",a.cell(),a.facility(),casualtyId)){
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("version",((Number)r.get("version")).longValue());m.put("action",r.get("action"));
    m.put("snapshot",json.readValue((String)r.get("snapshot"),Map.class));
    m.put("actorId",String.valueOf(r.get("actor_id")));m.put("at",instant(r.get("occurred_at")));
    out.add(m);
   }
   return Map.of("casualtyId",casualtyId.toString(),"events",out);
  });
 }

 /** Casualties of one declaration (default: the active one), by tag number, with counts per triage tag and per disposition. */
 public Map<String,Object> list(OperationWorkflow.Actor a,Long incident){
  canRead(a);
  return store.scoped(a,()->{
   long active=activeIncident(a);
   long v=incident==null?active:incident;
   List<Map<String,Object>> out=new ArrayList<>();
   Map<String,Integer> tags=new LinkedHashMap<>(),disp=new LinkedHashMap<>();
   TAGS.forEach(x->tags.put(x,0));DISPOSITIONS.forEach(x->disp.put(x,0));
   if(v>0)for(var r:jdbc.queryForList("SELECT * FROM "+T+" WHERE cell_id=? AND facility_id=? AND incident_version=? ORDER BY tag_number",a.cell(),a.facility(),v)){
    var m=row(r);out.add(m);tags.merge((String)m.get("triageTag"),1,Integer::sum);disp.merge((String)m.get("disposition"),1,Integer::sum);
   }
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("activeIncident",active);m.put("incidentVersion",v);m.put("casualties",out);m.put("byTriageTag",tags);m.put("byDisposition",disp);
   boolean records=a.permissions().contains("m29:casualty_record");
   m.put("canRecord",records&&v==active&&active>0);
   m.put("canIdentify",records&&!out.isEmpty());
   return m;
  });
 }

 /** Registers a casualty under the next tag number of the active declaration. Refused (no_active_incident) on normal status. */
 public Map<String,Object> register(OperationWorkflow.Actor a,Register r){
  a.require("m29:casualty_record");
  try{checkRegister(r);}catch(IllegalArgumentException e){throw new WorkflowViolation("invalid_casualty");}
  return store.scoped(a,()->{
   long incident=activeIncident(a);
   if(incident==0)throw new WorkflowViolation("no_active_incident");
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,504))::text","m29-casualty|"+a.cell()+"|"+a.facility()+"|"+incident);
   var replay=jdbc.queryForList("SELECT casualty_id,action,snapshot->>'triageTag' AS tag,snapshot->>'sex' AS sex,snapshot->>'estimatedAge' AS age,snapshot->>'description' AS description FROM "+E+
    " WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",a.cell(),a.facility(),a.actor(),r.commandId());
   if(!replay.isEmpty()){
    var ev=replay.getFirst();
    if(!"REGISTER".equals(ev.get("action"))||!r.triageTag().equals(ev.get("tag"))||!Objects.equals(r.sex(),ev.get("sex"))
       ||!Objects.equals(r.estimatedAge()==null?null:String.valueOf(r.estimatedAge()),ev.get("age"))||!Objects.equals(text(r.description(),200),ev.get("description")))
     throw new WorkflowViolation("idempotency_collision");
    return one(a,(UUID)ev.get("casualty_id"));
   }
   Integer next=jdbc.queryForObject("SELECT coalesce(max(tag_number),0)+1 FROM "+T+" WHERE cell_id=? AND facility_id=? AND incident_version=?",Integer.class,a.cell(),a.facility(),incident);
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO "+T+"(cell_id,facility_id,casualty_id,incident_version,tag_number,triage_tag,sex,estimated_age,description,registered_by,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),id,incident,next,r.triageTag(),r.sex(),r.estimatedAge(),text(r.description(),200),a.actor(),a.actor());
   var c=one(a,id);
   event(a,id,1,"REGISTER",c,r.commandId());
   return c;
  });
 }

 /** Triage, identify, disposition or describe one casualty. After the stand-down only identify and describe: relatives often come later. */
 public Map<String,Object> command(OperationWorkflow.Actor a,UUID id,Command c){
  a.require("m29:casualty_record");
  if(id==null)throw new WorkflowViolation("not_found");
  try{checkCommand(c);}catch(IllegalArgumentException e){throw new WorkflowViolation("invalid_casualty");}
  return store.scoped(a,()->{
   var replay=jdbc.queryForList("SELECT casualty_id,action,version,snapshot->>'triageTag' AS tag,snapshot->>'patientId' AS patient,snapshot->>'disposition' AS disposition,"+
    "snapshot->>'dispositionDetail' AS detail,snapshot->>'description' AS description FROM "+E+" WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    a.cell(),a.facility(),a.actor(),c.commandId());
   if(!replay.isEmpty()){
    var ev=replay.getFirst();
    if(!id.equals(ev.get("casualty_id"))||!c.action().equals(ev.get("action"))||((Number)ev.get("version")).longValue()!=c.expectedVersion()+1||!sameRequest(c,ev))
     throw new WorkflowViolation("idempotency_collision");
    return one(a,id);
   }
   var rows=jdbc.queryForList("SELECT incident_version,version FROM "+T+" WHERE cell_id=? AND facility_id=? AND casualty_id=? FOR UPDATE",a.cell(),a.facility(),id);
   if(rows.isEmpty())throw new WorkflowViolation("not_found");
   if(!openFor(c.action(),((Number)rows.getFirst().get("incident_version")).longValue(),activeIncident(a)))throw new WorkflowViolation("incident_closed");
   if(((Number)rows.getFirst().get("version")).longValue()!=c.expectedVersion())throw new WorkflowViolation("stale_version");
   String set=switch(c.action()){
    case "TRIAGE"->"triage_tag=?";
    case "IDENTIFY"->"patient_id=?";
    case "DISPOSITION"->"disposition=?,disposition_detail=?";
    default->"description=?";
   };
   List<Object> args=new ArrayList<>();
   switch(c.action()){
    case "TRIAGE"->args.add(c.triageTag());
    case "IDENTIFY"->args.add(c.patientId());
    case "DISPOSITION"->{args.add(c.disposition());args.add(text(c.dispositionDetail(),120));}
    default->args.add(text(c.description(),200));
   }
   args.addAll(List.of(a.actor(),a.cell(),a.facility(),id));
   jdbc.update("UPDATE "+T+" SET "+set+",version=version+1,updated_by=?,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND casualty_id=?",args.toArray());
   var out=one(a,id);
   event(a,id,c.expectedVersion()+1,c.action(),out,c.commandId());
   return out;
  });
 }

 /** The event's snapshot carries what the command set; a replay must ask for the same values. */
 static boolean sameRequest(Command c,Map<String,Object> ev){
  return switch(c.action()){
   case "TRIAGE"->c.triageTag().equals(ev.get("tag"));
   case "IDENTIFY"->c.patientId().toString().equals(ev.get("patient"));
   case "DISPOSITION"->c.disposition().equals(ev.get("disposition"))&&Objects.equals(text(c.dispositionDetail(),120),ev.get("detail"));
   default->Objects.equals(text(c.description(),200),ev.get("description"));
  };
 }

 private void event(OperationWorkflow.Actor a,UUID id,long version,String action,Map<String,Object> snapshot,UUID command){
  jdbc.update("INSERT INTO "+E+"(cell_id,facility_id,event_id,casualty_id,version,action,snapshot,actor_id,command_id) VALUES(?,?,?,?,?,?,?::jsonb,?,?)",
   a.cell(),a.facility(),UUID.randomUUID(),id,version,action,json.writeValueAsString(snapshot),a.actor(),command);
 }
}
