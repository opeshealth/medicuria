package org.medicuria.offline;

import static org.medicuria.offline.Db.m;

import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.offline.Db.Reply;
import org.medicuria.offline.domain.Domain.*;

/** Per-facility settings. No row means the shipped default, which is the value that was fixed in code before. Audited with the previous value and reason. */
@Service
public class FacilitySettings {
 static final List<SettingSpec> SPECS=List.of(
  SettingSpec.number("device_stale_minutes","Minutes without contact before a device is shown as stale","Minutes sans contact avant qu'un appareil soit signalé périmé",60,5,10080),
  SettingSpec.number("device_session_minutes","Longest time a device works without the server, in minutes (also suggested when it is registered)","Durée maximale de travail d'un appareil sans le serveur, en minutes (aussi proposée à son enregistrement)",480,5,1440),
  SettingSpec.codes("conflict_reasons","Reasons for a conflict decision","Motifs de décision sur un conflit",24,Set.of("OTHER"),
   "CLINICAL_REVIEW","Clinical review","Revue clinique","DUPLICATE_ENTRY","Duplicate entry","Saisie en double","SUPERSEDED_BY_NEWER","Superseded by newer","Remplacé par plus récent",
   "DATA_ERROR","Data error","Erreur de données","OTHER","Other","Autre"),
  SettingSpec.number("rules_second_person_required","A second person approves the rules for offline work (1 = yes, 0 = no)","Une seconde personne approuve les règles du travail hors ligne (1 = oui, 0 = non)",1,0,1),
  SettingSpec.number("device_second_person_required","A second person confirms a new device (1 = yes, 0 = no)","Une seconde personne confirme un nouvel appareil (1 = oui, 0 = non)",1,0,1),
  SettingSpec.number("entry_second_person_required","A second person confirms offline entries and settles conflicts (1 = yes, 0 = no)","Une seconde personne confirme les saisies hors ligne et règle les conflits (1 = oui, 0 = non)",1,0,1),
  SettingSpec.number("move_second_person_required","A second person approves moving a record to another site (1 = yes, 0 = no)","Une seconde personne approuve le transfert d'un dossier vers un autre site (1 = oui, 0 = non)",1,0,1));
 /**
  * Whether this person took the first step of the record and may not take the second. The choice of the hospital is written on the record by the database
  * (V009) when the first step is taken; whoever switched the second person off cannot use that for their own records.
  */
 static boolean needsAnother(Actor a,Map<String,Object> row,String firstStep){return a.id().equals(row.get(firstStep))&&!Boolean.TRUE.equals(row.get("singlePersonAllowed"));}
 public record Change(Object value,Long expectedVersion,String reason){}
 private final Db db;
 public FacilitySettings(Db db){this.db=db;}
 private static SettingSpec spec(String key){return SPECS.stream().filter(s->s.key().equals(key)).findFirst().orElseThrow(()->new Violation("not_found"));}
 /** Values in force. Call inside the scoped transaction that uses them; row level security limits the rows to the facility. */
 static Map<String,Object> current(Db db){
  Map<String,Object> out=new HashMap<>();
  for(SettingSpec s:SPECS)out.put(s.key(),s.fallback());
  for(var r:db.rows("SELECT setting_key,value::text AS value FROM medicuria_offline.facility_settings"))
   if(out.containsKey((String)r.get("settingKey")))out.put((String)r.get("settingKey"),spec((String)r.get("settingKey")).check(db.decode((String)r.get("value"))));
  return out;
 }
 static long number(Map<String,Object> current,String key){return ((Number)current.get(key)).longValue();}
 /** The settings only. Whoever may change them reads them without the synchronisation right, which opens the devices and what they sent. */
 public Map<String,Object> view(Actor a){if(!a.has(Perm.CONTRACT_MANAGE))a.require(Perm.SYNC_READ);return db.scoped(a,()->viewOf(a));}
 /** Every setting with its value, default and version. */
 private Map<String,Object> viewOf(Actor a){
  Map<String,Map<String,Object>> rows=new HashMap<>();
  for(var r:db.rows("SELECT setting_key,value::text AS value,version FROM medicuria_offline.facility_settings"))rows.put((String)r.get("settingKey"),r);
  List<Map<String,Object>> out=new ArrayList<>();
  for(SettingSpec s:SPECS){
   var r=rows.get(s.key());
   Object value=r==null?s.fallback():db.decode((String)r.get("value"));long version=r==null?0:((Number)r.get("version")).longValue();
   Map<String,Object> one=new LinkedHashMap<>(s.view(value,s.fallback(),version));
   if(switchesOff(s.key(),value,0L)){
    var asked=db.rows("SELECT requested_by,reason FROM medicuria_offline.second_person_off_requests WHERE setting_key=? AND base_version=?",s.key(),version);
    one.put("proposal",asked.isEmpty()?null:m("proposed",0L,"reason",asked.getFirst().get("reason"),"mine",a.id().equals(asked.getFirst().get("requestedBy")),"sendAgain",true));
   }
   out.add(one);
  }
  return m("settings",out,"canEdit",a.has(Perm.CONTRACT_MANAGE));
 }
 private static UUID settingId(Actor a,String key){return UUID.nameUUIDFromBytes((a.cell()+"|"+a.facility()+"|"+key).getBytes(java.nio.charset.StandardCharsets.UTF_8));}
 private static boolean switchesOff(String key,Object now,Object next){
  return key.endsWith("_second_person_required")&&((Number)now).longValue()==1&&((Number)next).longValue()!=1;
 }
 private boolean anotherAsked(Actor a,String key,long version){
  return !db.rows("SELECT 1 AS one FROM medicuria_offline.second_person_off_requests WHERE setting_key=? AND base_version=? AND requested_by<>?",key,version,a.id()).isEmpty();
 }
 /** Saves one setting, with a reason and its history. Switching a second person off is only asked by the first person; another person sends the same change. Needs the contract right. A screen that shows an older version is refused. */
 public Reply change(Actor a,UUID cmd,String key,Change c){
  a.require(Perm.CONTRACT_MANAGE);
  SettingSpec s=spec(key);
  String reason=c.reason()==null?"":c.reason().strip();
  if(c.expectedVersion()==null||c.expectedVersion()<0||reason.length()<5||reason.length()>300||reason.chars().anyMatch(x->x<32))throw new Violation("invalid_setting_value");
  Object value;
  try{value=s.check(c.value());}catch(IllegalArgumentException e){throw new Violation("invalid_setting_value");}
  return db.command(a,cmd,"FACILITY_SETTING|"+key,c,()->{
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,38))::text","facility-settings|"+a.cell()+"|"+a.facility());
   var now=db.rows("SELECT value::text AS value,version FROM medicuria_offline.facility_settings WHERE setting_key=? FOR UPDATE",key);
   long version=now.isEmpty()?0:((Number)now.getFirst().get("version")).longValue();
   if(version!=c.expectedVersion())throw new Violation("stale_version");
   String encoded=db.encode(value);
   if(switchesOff(key,now.isEmpty()?s.fallback():db.decode((String)now.getFirst().get("value")),value)&&!anotherAsked(a,key,version)){
    // V009: the first person asks, another person sends the same change. Until then the second person stays.
    if(db.jdbc.update("INSERT INTO medicuria_offline.second_person_off_requests(cell_id,facility_id,setting_key,base_version,reason,requested_by) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING",
      a.cell(),a.facility(),key,version,reason,a.id())!=1)throw new Violation("second_person_required");
    db.audit(a,cmd,"SETTING",settingId(a,key),"ASK_OFF",null,"WAITING",version+1,m("key",key));
    return new Reply(202,viewOf(a));
   }
   if(now.isEmpty())db.jdbc.update("INSERT INTO medicuria_offline.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES(?,?,?,?::jsonb,?)",a.cell(),a.facility(),key,encoded,a.id());
   else db.jdbc.update("UPDATE medicuria_offline.facility_settings SET value=?::jsonb,version=version+1,updated_by=?,updated_at=clock_timestamp() WHERE setting_key=?",encoded,a.id(),key);
   db.jdbc.update("INSERT INTO medicuria_offline.facility_setting_history(change_id,cell_id,facility_id,setting_key,version,previous_value,value,reason,actor_id,command_id) VALUES(?,?,?,?,?,?::jsonb,?::jsonb,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),key,version+1,now.isEmpty()?null:now.getFirst().get("value"),encoded,reason,a.id(),cmd);
   db.audit(a,cmd,"SETTING",settingId(a,key),"CHANGE",null,"IN_FORCE",version+1,m("key",key));
   return new Reply(200,viewOf(a));
  });
 }
}
