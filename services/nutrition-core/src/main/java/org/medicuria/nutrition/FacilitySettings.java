package org.medicuria.nutrition;

import static org.medicuria.nutrition.Db.m;

import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.nutrition.Db.Reply;
import org.medicuria.nutrition.domain.Domain.*;

/** Per-facility settings. No row means the shipped default, which is the value that was fixed in code before. Audited with the previous value and reason. */
@Service
public class FacilitySettings {
 static final List<SettingSpec> SPECS=List.of(
  SettingSpec.number("meal_cutoff_hours","Hours until the order cutoff suggested for a new meal batch","Heures avant la limite de commande proposée pour un nouveau lot de repas",4,1,24));
 public record Change(Object value,Long expectedVersion,String reason){}
 private final Db db;
 public FacilitySettings(Db db){this.db=db;}
 private static SettingSpec spec(String key){return SPECS.stream().filter(s->s.key().equals(key)).findFirst().orElseThrow(()->new Violation("not_found"));}
 /** Values in force. Call inside the scoped transaction that uses them; row level security limits the rows to the facility. */
 static Map<String,Object> current(Db db){
  Map<String,Object> out=new HashMap<>();
  for(SettingSpec s:SPECS)out.put(s.key(),s.fallback());
  for(var r:db.rows("SELECT setting_key,value::text AS value FROM medicuria_nutrition.facility_settings"))
   if(out.containsKey((String)r.get("settingKey")))out.put((String)r.get("settingKey"),spec((String)r.get("settingKey")).check(db.decode((String)r.get("value"))));
  return out;
 }
 static long number(Map<String,Object> current,String key){return ((Number)current.get(key)).longValue();}
 public Map<String,Object> view(Actor a){a.require(Perm.WORKLIST_READ);return db.scoped(a,()->viewOf(a));}
 private Map<String,Object> viewOf(Actor a){
  Map<String,Map<String,Object>> rows=new HashMap<>();
  for(var r:db.rows("SELECT setting_key,value::text AS value,version FROM medicuria_nutrition.facility_settings"))rows.put((String)r.get("settingKey"),r);
  List<Map<String,Object>> out=new ArrayList<>();
  for(SettingSpec s:SPECS){
   var r=rows.get(s.key());
   out.add(s.view(r==null?s.fallback():db.decode((String)r.get("value")),s.fallback(),r==null?0:((Number)r.get("version")).longValue()));
  }
  return m("settings",out,"canEdit",a.grants().contains(Perm.PLAN_RELEASE));
 }
 public Reply change(Actor a,UUID cmd,String key,Change c){
  a.require(Perm.PLAN_RELEASE);
  SettingSpec s=spec(key);
  String reason=c.reason()==null?"":c.reason().strip();
  if(c.expectedVersion()==null||c.expectedVersion()<0||reason.length()<5||reason.length()>300||reason.chars().anyMatch(x->x<32))throw new Violation("invalid_setting_value");
  Object value;
  try{value=s.check(c.value());}catch(IllegalArgumentException e){throw new Violation("invalid_setting_value");}
  return db.command(a,cmd,"FACILITY_SETTING|"+key,c,()->{
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,26))::text","facility-settings|"+a.cell()+"|"+a.facility());
   var now=db.rows("SELECT value::text AS value,version FROM medicuria_nutrition.facility_settings WHERE setting_key=? FOR UPDATE",key);
   long version=now.isEmpty()?0:((Number)now.getFirst().get("version")).longValue();
   if(version!=c.expectedVersion())throw new Violation("stale_version");
   String encoded=db.encode(value);
   if(now.isEmpty())db.jdbc.update("INSERT INTO medicuria_nutrition.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES(?,?,?,?::jsonb,?)",a.cell(),a.facility(),key,encoded,a.id());
   else db.jdbc.update("UPDATE medicuria_nutrition.facility_settings SET value=?::jsonb,version=version+1,updated_by=?,updated_at=clock_timestamp() WHERE setting_key=?",encoded,a.id(),key);
   db.jdbc.update("INSERT INTO medicuria_nutrition.facility_setting_history(change_id,cell_id,facility_id,setting_key,version,previous_value,value,reason,actor_id,command_id) VALUES(?,?,?,?,?,?::jsonb,?::jsonb,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),key,version+1,now.isEmpty()?null:now.getFirst().get("value"),encoded,reason,a.id(),cmd);
   db.audit(a,cmd,"SETTING",UUID.nameUUIDFromBytes((a.cell()+"|"+a.facility()+"|"+key).getBytes(java.nio.charset.StandardCharsets.UTF_8)),"CHANGE",null,"IN_FORCE",version+1,m("key",key));
   return new Reply(200,viewOf(a));
  });
 }
}
