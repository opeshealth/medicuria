package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * The hospital's own areas (M29): duty room, outpatients, inpatient wards, emergency, theatre, maternity and others. The administrator
 * creates them; nothing is shipped and no area is assumed. Each area names the wards (M04 ward ids), consultation points (M03 point ids)
 * and HR departments (M24 department ids, for the duty roster) whose live data its page shows; the page reads that data through the
 * owning services, with their own permissions. The area list itself holds names and references only, no patient data.
 *
 * Stored as one versioned facility setting (V200 facility_settings, module M29, key hospital_areas, V498) with the same permanent history,
 * optimistic version, reason and command id as every other facility setting. Reading the active areas needs only facility membership
 * (every staff member needs the names to find their area); the administrator view needs m29:read and a change needs m29:settings_manage,
 * the permission of the hospital profile.
 */
@Service
public final class HospitalAreas {
 static final String MODULE="M29",KEY="hospital_areas";
 /** Kinds of area. A fixed vocabulary of KINDS is code; the areas themselves, their names and links are the hospital's data. */
 public static final List<String> KINDS=List.of("DUTY_ROOM","OPD","IPD","EMERGENCY","THEATRE","MATERNITY","PAEDIATRICS","INTENSIVE_CARE",
  "LABORATORY","IMAGING","PHARMACY","OTHER");
 static final int MAX_AREAS=30,MAX_LINKS_PER_AREA=8,MAX_LINKS_TOTAL=160;
 /** The facility_settings value column holds at most 16 KiB (V200). */
 static final int MAX_STORED_BYTES=16000;
 private static final Pattern CODE=Pattern.compile("[A-Z][A-Z0-9_]{1,31}");
 private static final Pattern UUID_TEXT=Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
 private static final Set<String> FIELDS=Set.of("code","kind","nameEn","nameFr","active","wardIds","pointIds","departmentIds");
 private static final List<String> LINKS=List.of("wardIds","pointIds","departmentIds");
 private static final JsonMapper READER=JsonMapper.builder().build();

 public record Change(Object areas,Long expectedVersion,String reason,UUID commandId){}
 private record Stored(List<Map<String,Object>> areas,long version){}

 private final OperationsStore store;private final JdbcTemplate jdbc;private final JsonMapper json;
 public HospitalAreas(OperationsStore store,JdbcTemplate jdbc,JsonMapper json){this.store=store;this.jdbc=jdbc;this.json=json;}

 private static String label(Object o){
  if(!(o instanceof String s))throw new IllegalArgumentException("name");
  String v=s.strip();
  if(v.isEmpty()||v.length()>80||v.chars().anyMatch(c->c<32||c==127||c=='<'||c=='>'))throw new IllegalArgumentException("name");
  return v;
 }
 private static List<String> ids(Object o){
  if(o==null)return List.of();
  if(!(o instanceof List<?> l)||l.size()>MAX_LINKS_PER_AREA)throw new IllegalArgumentException("links");
  LinkedHashSet<String> out=new LinkedHashSet<>();
  for(Object x:l){
   if(!(x instanceof String s)||!UUID_TEXT.matcher(s.toLowerCase(Locale.ROOT)).matches()||!out.add(s.toLowerCase(Locale.ROOT)))throw new IllegalArgumentException("link");
  }
  return List.copyOf(out);
 }
 /**
  * The list in its stored form, or IllegalArgumentException. Pure, so it is unit tested without a database. Up to 30 areas with unique
  * codes, a known kind, an English and a French name, an active flag and up to eight distinct links of each kind (160 links in all).
  */
 public static List<Map<String,Object>> check(Object raw){
  if(!(raw instanceof List<?> l)||l.size()>MAX_AREAS)throw new IllegalArgumentException("list");
  Map<String,Map<String,Object>> out=new LinkedHashMap<>();
  int links=0;
  for(Object o:l){
   if(!(o instanceof Map<?,?> m)||!FIELDS.containsAll(m.keySet()))throw new IllegalArgumentException("entry");
   if(!(m.get("code") instanceof String code)||!CODE.matcher(code).matches())throw new IllegalArgumentException("code");
   if(!(m.get("kind") instanceof String kind)||!KINDS.contains(kind))throw new IllegalArgumentException("kind");
   Object active=m.get("active");
   if(active!=null&&!(active instanceof Boolean))throw new IllegalArgumentException("active");
   Map<String,Object> e=new LinkedHashMap<>();
   e.put("code",code);e.put("kind",kind);e.put("nameEn",label(m.get("nameEn")));e.put("nameFr",label(m.get("nameFr")));
   e.put("active",active==null||(Boolean)active);
   for(String k:LINKS){List<String> v=ids(m.get(k));links+=v.size();e.put(k,v);}
   if(out.put(code,Collections.unmodifiableMap(e))!=null)throw new IllegalArgumentException("duplicate");
  }
  if(links>MAX_LINKS_TOTAL)throw new IllegalArgumentException("links");
  return List.copyOf(out.values());
 }

 private Stored load(OperationWorkflow.Actor a){
  var rows=jdbc.queryForList("SELECT value::text AS value,version FROM medicuria_operations.facility_settings WHERE cell_id=? AND facility_id=? AND module_id=? AND setting_key=?",
   a.cell(),a.facility(),MODULE,KEY);
  if(rows.isEmpty())return new Stored(List.of(),0);
  List<Map<String,Object>> areas;
  try{areas=check(READER.readValue((String)rows.getFirst().get("value"),Object.class));}
  catch(IllegalArgumentException e){areas=List.of();}
  return new Stored(areas,((Number)rows.getFirst().get("version")).longValue());
 }

 /** Active areas for any signed-in member of the facility (FacilityMembership). Names and references only. */
 public Map<String,Object> display(OperationWorkflow.Actor member){
  Stored s=store.scoped(member,()->load(member));
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("configured",s.version()>0);
  m.put("areas",s.areas().stream().filter(x->Boolean.TRUE.equals(x.get("active"))).toList());
  return m;
 }

 /** Every area, active or not, with the version an edit must name. */
 public Map<String,Object> admin(OperationWorkflow.Actor a){
  a.require("m29:read");
  return store.scoped(a,()->adminOf(a));
 }

 /** Replaces the list. Optimistic version, a reason of 5 to 300 characters and one command id per intent; the history row is permanent. */
 public Map<String,Object> change(OperationWorkflow.Actor a,Change c){
  a.require("m29:settings_manage");
  if(c==null||c.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  String reason=c.reason()==null?"":c.reason().strip();
  if(c.expectedVersion()==null||c.expectedVersion()<0||reason.length()<5||reason.length()>300||reason.chars().anyMatch(x->x<32))
   throw new WorkflowViolation("invalid_setting_value");
  List<Map<String,Object>> value;
  try{value=check(c.areas());}catch(IllegalArgumentException e){throw new WorkflowViolation("invalid_setting_value");}
  String encoded=json.writeValueAsString(value);
  if(encoded.getBytes(StandardCharsets.UTF_8).length>MAX_STORED_BYTES)throw new WorkflowViolation("invalid_setting_value");
  return store.scoped(a,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,200))::text","facility-settings|"+a.cell()+"|"+a.facility()+"|"+MODULE);
   var replay=jdbc.queryForList("SELECT 1 FROM medicuria_operations.facility_setting_history WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    a.cell(),a.facility(),a.actor(),c.commandId());
   if(!replay.isEmpty()){
    Long same=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.facility_setting_history WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? "+
     "AND module_id=? AND setting_key=? AND version=? AND value=?::jsonb AND reason=?",Long.class,a.cell(),a.facility(),a.actor(),c.commandId(),MODULE,KEY,c.expectedVersion()+1,encoded,reason);
    if(same==null||same!=1)throw new WorkflowViolation("idempotency_collision");
    return adminOf(a);
   }
   var now=jdbc.queryForList("SELECT value::text AS value,version FROM medicuria_operations.facility_settings WHERE cell_id=? AND facility_id=? AND module_id=? AND setting_key=? FOR UPDATE",
    a.cell(),a.facility(),MODULE,KEY);
   long version=now.isEmpty()?0:((Number)now.getFirst().get("version")).longValue();
   if(version!=c.expectedVersion())throw new WorkflowViolation("stale_version");
   if(now.isEmpty())jdbc.update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,?,?,?::jsonb,?)",
     a.cell(),a.facility(),MODULE,KEY,encoded,a.actor());
   else jdbc.update("UPDATE medicuria_operations.facility_settings SET value=?::jsonb,version=version+1,updated_by=?,updated_at=clock_timestamp() "+
     "WHERE cell_id=? AND facility_id=? AND module_id=? AND setting_key=?",encoded,a.actor(),a.cell(),a.facility(),MODULE,KEY);
   jdbc.update("INSERT INTO medicuria_operations.facility_setting_history(change_id,cell_id,facility_id,module_id,setting_key,version,previous_value,value,reason,actor_id,command_id) "+
    "VALUES(?,?,?,?,?,?,?::jsonb,?::jsonb,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),MODULE,KEY,version+1,now.isEmpty()?null:now.getFirst().get("value"),encoded,reason,a.actor(),c.commandId());
   return adminOf(a);
  });
 }
 private Map<String,Object> adminOf(OperationWorkflow.Actor a){
  Stored s=load(a);
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("version",s.version());m.put("areas",s.areas());m.put("kinds",KINDS);m.put("canEdit",a.permissions().contains("m29:settings_manage"));
  m.put("maxAreas",MAX_AREAS);m.put("maxLinksPerArea",MAX_LINKS_PER_AREA);
  return m;
 }
}
