package org.medicuria.specialty;

import java.util.*;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.specialty.SpecialtyApplication.*;

/**
 * The hospital's own statistics settings for specialty care (V107, medicuria_specialty.statistics_settings). Append-only and versioned: a change
 * is a new version with its reason and author, the newest version is in force, and nothing ships, so with no version the figure that needs the
 * setting stays "needs hospital definition". Which purpose codes are antenatal contacts is the hospital's decision, never this service's.
 */
@Component
public class SpecialtyStatisticsSettings{
 public static final String ANTENATAL_PURPOSES="antenatal_contact_purpose_codes";
 /** Changes the setting: the M17 configuration permission. Reading needs that or the statistics permission. */
 public static final String EDIT="m17:configure";
 static final int MAX_CODES=50;
 private static final Pattern PURPOSE=Pattern.compile("[A-Z][A-Z0-9_]{1,63}");
 public record Change(Object value,Long expectedVersion,String reason,UUID commandId){}

 private final SpecialtyStore store;private final JdbcTemplate jdbc;private final JsonMapper json;
 public SpecialtyStatisticsSettings(SpecialtyStore store,JdbcTemplate jdbc,JsonMapper json){this.store=store;this.jdbc=jdbc;this.json=json;}

 /** 0 to 50 follow-up purpose codes, as a follow-up stores them, without repeats; kept in the order given. Pure; anything else is IllegalArgumentException. */
 static List<String> checkPurposeCodes(Object raw){
  if(!(raw instanceof List<?> l)||l.size()>MAX_CODES)throw new IllegalArgumentException("list");
  LinkedHashSet<String> out=new LinkedHashSet<>();
  for(Object o:l)if(!(o instanceof String c)||!PURPOSE.matcher(c).matches()||!out.add(c))throw new IllegalArgumentException("code");
  return List.copyOf(out);
 }
 private static void canRead(Actor a){
  if(!a.permissions().contains(EDIT)&&!a.permissions().contains(SpecialtyStatistics.PERMISSION))throw new Problem("permission_denied");
 }
 private static String key(String key){
  if(!ANTENATAL_PURPOSES.equals(key))throw new Problem("not_found");
  return key;
 }

 private static final JsonMapper READER=JsonMapper.builder().build();
 /** The purpose codes in force for the caller's facility, or null when the hospital has not set them (no version, or an empty newest version). Call inside the scoped transaction. */
 static List<String> antenatalPurposes(JdbcTemplate jdbc){
  var rows=jdbc.queryForList("SELECT value::text FROM medicuria_specialty.statistics_settings WHERE setting_key=? ORDER BY version DESC LIMIT 1",String.class,ANTENATAL_PURPOSES);
  if(rows.isEmpty())return null;
  try{List<String> codes=checkPurposeCodes(READER.readValue(rows.getFirst(),Object.class));return codes.isEmpty()?null:codes;}
  catch(IllegalArgumentException e){return null;}
 }

 public Map<String,Object> view(Actor a,String key){
  canRead(a);key(key);
  return store.scoped(a,()->viewOf(a,key));
 }
 /** The setting as the screen shows it; version 0 means the hospital has not set it yet. */
 private Map<String,Object> viewOf(Actor a,String key){
  var rows=jdbc.queryForList("SELECT version,value::text AS value,reason,changed_at FROM medicuria_specialty.statistics_settings WHERE setting_key=? ORDER BY version DESC LIMIT 1",key);
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("key",key);
  m.put("labelEn","Follow-up purpose codes that are antenatal contacts (used by the specialty statistics)");
  m.put("labelFr","Codes d'objet de suivi qui sont des contacts prénatals (utilisés par les statistiques de spécialité)");
  m.put("type","CODE_LIST");
  m.put("defined",!rows.isEmpty());
  m.put("value",rows.isEmpty()?List.of():json.readValue((String)rows.getFirst().get("value"),Object.class));
  m.put("version",rows.isEmpty()?0L:((Number)rows.getFirst().get("version")).longValue());
  m.put("reason",rows.isEmpty()?null:rows.getFirst().get("reason"));
  m.put("changedAt",rows.isEmpty()?null:String.valueOf(rows.getFirst().get("changed_at")));
  m.put("canEdit",a.permissions().contains(EDIT));
  return m;
 }

 /**
  * Saves a new version of the setting, with a reason. Needs the edit right. Older versions stay, the same command sent again changes nothing, and a
  * screen that shows an older version is refused.
  */
 public Map<String,Object> change(Actor a,String key,Change c){
  a.require(EDIT);key(key);
  if(c==null||c.commandId()==null)throw new Problem("idempotency_key_required");
  String reason=c.reason()==null?"":c.reason().strip();
  if(c.expectedVersion()==null||c.expectedVersion()<0||reason.length()<5||reason.length()>300||reason.chars().anyMatch(x->x<32))
   throw new Problem("invalid_setting_value");
  List<String> value;
  try{value=checkPurposeCodes(c.value());}catch(IllegalArgumentException e){throw new Problem("invalid_setting_value");}
  String encoded=json.writeValueAsString(value);
  return store.scoped(a,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,17))::text","m17|statistics-settings|"+a.cell()+"|"+a.facility()+"|"+key);
   var replay=jdbc.queryForList("SELECT setting_key,version,value::text AS value,reason FROM medicuria_specialty.statistics_settings WHERE changed_by=? AND command_id=?",a.id(),c.commandId());
   if(!replay.isEmpty()){
    var r=replay.getFirst();
    boolean same=key.equals(r.get("setting_key"))&&((Number)r.get("version")).longValue()==c.expectedVersion()+1&&reason.equals(r.get("reason"))
     &&value.equals(checkPurposeCodes(json.readValue((String)r.get("value"),Object.class)));
    if(!same)throw new Problem("idempotency_collision");
    return viewOf(a,key);
   }
   Long latest=jdbc.queryForObject("SELECT coalesce(max(version),0) FROM medicuria_specialty.statistics_settings WHERE setting_key=?",Long.class,key);
   if(latest==null||latest.longValue()!=c.expectedVersion())throw new Problem("stale_version");
   jdbc.update("INSERT INTO medicuria_specialty.statistics_settings(cell_id,facility_id,setting_key,version,value,reason,changed_by,command_id) VALUES(?,?,?,?,?::jsonb,?,?,?)",
    a.cell(),a.facility(),key,latest+1,encoded,reason,a.id(),c.commandId());
   jdbc.update("INSERT INTO medicuria_specialty.audit_events(id,cell_id,facility_id,aggregate_id,action,version,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),UUID.nameUUIDFromBytes(("m17|statistics-settings|"+key).getBytes(java.nio.charset.StandardCharsets.UTF_8)),"STATISTICS_SETTING_CHANGED",latest+1,a.id(),c.commandId());
   return viewOf(a,key);
  });
 }
}
