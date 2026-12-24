package org.medicuria.referrals;

import java.util.*;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.referrals.ReferralApplication.*;

/**
 * The hospital's own statistics settings for referrals (V007, medicuria_referral.statistics_settings). Append-only and versioned: a change is a
 * new version with its reason and author, the newest version is in force, and nothing ships, so with no version the figure that needs the setting
 * stays "needs hospital definition". Kept apart from the evidence settings, which govern proof issuance.
 */
@Component
public class ReferralStatisticsSettings{
 public static final String REASON_GROUPS="referral_reason_groups";
 /** Changes the setting. Held by whoever configures M16 evidence today; no new permission is introduced. */
 public static final String EDIT="m16:evidence_configure";
 /** Group under which a reason code the hospital has not grouped is counted; it may not be used as a group of the hospital. */
 public static final String UNMAPPED="UNMAPPED";
 static final int MAX_REASONS=200;
 private static final Pattern REASON=Pattern.compile("[A-Z][A-Z0-9_]{1,63}"),GROUP=Pattern.compile("[A-Z][A-Z0-9_]{1,39}");
 public record Change(Object value,Long expectedVersion,String reason,UUID commandId){}

 private final ReferralStore store;private final JdbcTemplate jdbc;private final JsonMapper json;
 public ReferralStatisticsSettings(ReferralStore store,JdbcTemplate jdbc,JsonMapper json){this.store=store;this.jdbc=jdbc;this.json=json;}

 /**
  * The reason code to group mapping in its stored form: 0 to 200 entries, each reason code as on a referral, each group an upper-case code that
  * is not UNMAPPED. Pure; anything else is IllegalArgumentException.
  */
 static Map<String,String> checkReasonGroups(Object raw){
  if(!(raw instanceof Map<?,?> m)||m.size()>MAX_REASONS)throw new IllegalArgumentException("object");
  Map<String,String> out=new TreeMap<>();
  for(var e:m.entrySet()){
   if(!(e.getKey() instanceof String reason)||!REASON.matcher(reason).matches())throw new IllegalArgumentException("reason");
   if(!(e.getValue() instanceof String group)||!GROUP.matcher(group).matches()||UNMAPPED.equals(group))throw new IllegalArgumentException("group");
   out.put(reason,group);
  }
  return Collections.unmodifiableMap(out);
 }
 private static void canRead(Actor a){
  if(!a.permissions().contains(EDIT)&&!a.permissions().contains(ReferralStatistics.PERMISSION))throw new Problem("permission_denied");
 }
 private static String key(String key){
  if(!REASON_GROUPS.equals(key))throw new Problem("not_found");
  return key;
 }

 /** The mapping in force for the caller's facility, or null when the hospital has not set it (no version, or an empty newest version). Call inside the scoped transaction. */
 private static final JsonMapper READER=JsonMapper.builder().build();
 static Map<String,String> reasonGroups(JdbcTemplate jdbc){
  var rows=jdbc.queryForList("SELECT value::text FROM medicuria_referral.statistics_settings WHERE setting_key=? ORDER BY version DESC LIMIT 1",String.class,REASON_GROUPS);
  if(rows.isEmpty())return null;
  try{Map<String,String> groups=checkReasonGroups(READER.readValue(rows.getFirst(),Object.class));return groups.isEmpty()?null:groups;}
  catch(IllegalArgumentException e){return null;}
 }

 public Map<String,Object> view(Actor a,String key){
  canRead(a);key(key);
  return store.scoped(a,()->viewOf(a,key));
 }
 /** The setting as the screen shows it; version 0 means the hospital has not set it yet. */
 private Map<String,Object> viewOf(Actor a,String key){
  var rows=jdbc.queryForList("SELECT version,value::text AS value,reason,changed_at FROM medicuria_referral.statistics_settings WHERE setting_key=? ORDER BY version DESC LIMIT 1",key);
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("key",key);
  m.put("labelEn","Reason group of each referral reason code (used by the referrals statistics)");
  m.put("labelFr","Groupe de motifs de chaque code de motif de référence (utilisé par les statistiques des références)");
  m.put("type","REASON_GROUPS");
  m.put("defined",!rows.isEmpty());
  m.put("value",rows.isEmpty()?Map.of():json.readValue((String)rows.getFirst().get("value"),Object.class));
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
  Map<String,String> value;
  try{value=checkReasonGroups(c.value());}catch(IllegalArgumentException e){throw new Problem("invalid_setting_value");}
  String encoded=json.writeValueAsString(value);
  return store.scoped(a,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,16))::text","m16|statistics-settings|"+a.cell()+"|"+a.facility()+"|"+key);
   var replay=jdbc.queryForList("SELECT setting_key,version,value::text AS value,reason FROM medicuria_referral.statistics_settings WHERE changed_by=? AND command_id=?",a.id(),c.commandId());
   if(!replay.isEmpty()){
    var r=replay.getFirst();
    boolean same=key.equals(r.get("setting_key"))&&((Number)r.get("version")).longValue()==c.expectedVersion()+1&&reason.equals(r.get("reason"))
     &&value.equals(checkReasonGroups(json.readValue((String)r.get("value"),Object.class)));
    if(!same)throw new Problem("idempotency_collision");
    return viewOf(a,key);
   }
   Long latest=jdbc.queryForObject("SELECT coalesce(max(version),0) FROM medicuria_referral.statistics_settings WHERE setting_key=?",Long.class,key);
   if(latest==null||latest.longValue()!=c.expectedVersion())throw new Problem("stale_version");
   jdbc.update("INSERT INTO medicuria_referral.statistics_settings(cell_id,facility_id,setting_key,version,value,reason,changed_by,command_id) VALUES(?,?,?,?,?::jsonb,?,?,?)",
    a.cell(),a.facility(),key,latest+1,encoded,reason,a.id(),c.commandId());
   jdbc.update("INSERT INTO medicuria_referral.audit_events(id,cell_id,facility_id,aggregate_id,action,version,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),UUID.nameUUIDFromBytes(("m16|statistics-settings|"+key).getBytes(java.nio.charset.StandardCharsets.UTF_8)),"STATISTICS_SETTING_CHANGED",latest+1,a.id(),c.commandId());
   return viewOf(a,key);
  });
 }
}
