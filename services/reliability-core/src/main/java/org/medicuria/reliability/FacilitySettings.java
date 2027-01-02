package org.medicuria.reliability;

import static org.medicuria.reliability.Db.m;

import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.reliability.Db.Reply;
import org.medicuria.reliability.domain.Domain.*;

/** Per-facility settings. No row means the shipped default, which is the value that was fixed in code before. Audited with the previous value and reason. */
@Service
public class FacilitySettings {
 static final List<SettingSpec> SPECS=List.of(
  SettingSpec.number("signal_freshness_seconds","Seconds a health signal stays current","Secondes de validité d'un signal de santé",300,30,3600),
  SettingSpec.number("latency_warn_ms","Response time warning level (ms)","Seuil d'alerte du temps de réponse (ms)",800,1,60000),
  SettingSpec.number("latency_crit_ms","Response time critical level (ms)","Seuil critique du temps de réponse (ms)",2000,1,60000),
  SettingSpec.number("error_rate_warn_pct","Error rate warning level (%)","Seuil d'alerte du taux d'erreur (%)",1,0,100),
  SettingSpec.number("error_rate_crit_pct","Error rate critical level (%)","Seuil critique du taux d'erreur (%)",5,0,100),
  SettingSpec.number("saturation_warn_pct","Saturation warning level (%)","Seuil d'alerte de saturation (%)",80,1,100),
  SettingSpec.number("saturation_crit_pct","Saturation critical level (%)","Seuil critique de saturation (%)",95,1,100),
  SettingSpec.number("backlog_warn","Backlog warning level (items)","Seuil d'alerte de l'arriéré (éléments)",1000,1,10000000),
  SettingSpec.number("backlog_crit","Backlog critical level (items)","Seuil critique de l'arriéré (éléments)",10000,1,10000000),
  SettingSpec.number("ack_minutes_sev1","Minutes to acknowledge a SEV1 incident","Minutes pour prendre en charge un incident SEV1",5,1,10080),
  SettingSpec.number("ack_minutes_sev2","Minutes to acknowledge a SEV2 incident","Minutes pour prendre en charge un incident SEV2",15,1,10080),
  SettingSpec.number("ack_minutes_sev3","Minutes to acknowledge a SEV3 incident","Minutes pour prendre en charge un incident SEV3",60,1,10080),
  SettingSpec.number("ack_minutes_sev4","Minutes to acknowledge a SEV4 incident","Minutes pour prendre en charge un incident SEV4",240,1,10080),
  SettingSpec.number("backup_retention_days","Days a full backup is kept","Jours de conservation d'une sauvegarde complète",30,1,3650),
  SettingSpec.number("backup_full_interval_hours","Hours between full backups","Heures entre deux sauvegardes complètes",24,1,720),
  // Backups a day or more apart start at this time of the hospital (LogicalBackupService.nextDue); the administrator's settings page shows it as a time.
  SettingSpec.number("backup_night_minute","Start of the nightly backup (minutes after midnight, 120 = 02:00)","Début de la sauvegarde de nuit (minutes après minuit, 120 = 02:00)",120,0,1439),
  SettingSpec.number("backup_auto_enabled","Automatic backups","Sauvegardes automatiques",1,0,1),
  SettingSpec.number("backup_auto_verify","Automatic checking of each backup","Vérification automatique de chaque sauvegarde",1,0,1),
  // Read by ServerWatch, which tells the administrator before the server stops.
  SettingSpec.number("server_watch_enabled","Warn the administrator when the server needs attention","Prévenir l'administrateur quand le serveur demande une intervention",1,0,1),
  SettingSpec.number("errors_warn_per_hour","Failures in the services within an hour before a warning (0 = none)","Pannes des services en une heure avant une alerte (0 = aucune)",10,0,100000),
  SettingSpec.number("disk_warn_free_pct","Disk warning when less than this share is free (%)","Alerte disque quand il reste moins de cette part libre (%)",20,1,90),
  SettingSpec.number("certificate_warn_days","Days before the server certificate ends to start warning","Jours avant la fin du certificat du serveur pour commencer à prévenir",30,1,365),
  SettingSpec.number("nightly_backup_max_age_hours","Hours without a new nightly backup set before a warning (0 = not used)","Heures sans nouvelle sauvegarde de nuit avant une alerte (0 = non utilisé)",30,0,720),
  // How the automatic backups wait: ServerWatch, AutoBackup and BackupDestinations read these three.
  SettingSpec.number("backup_late_after_hours","Hours after its time when an automatic backup counts as late","Heures après son heure où une sauvegarde automatique est en retard",6,1,48),
  SettingSpec.number("backup_retry_minutes","Minutes before a failed backup is tried again","Minutes avant de reprendre une sauvegarde qui a échoué",15,5,240),
  SettingSpec.number("backup_copy_every_hours","Hours between two copies of the backups to the second place","Heures entre deux copies des sauvegardes vers le second emplacement",1,1,24),
  // The colours of the processor and the memory on the server pages. A load above 100 % means that work is waiting for the processor.
  SettingSpec.number("processor_warn_pct","Processor load shown as high from (%)","Charge du processeur affichée comme élevée à partir de (%)",80,1,400),
  SettingSpec.number("processor_crit_pct","Processor load shown as too high from (%)","Charge du processeur affichée comme trop élevée à partir de (%)",100,1,400),
  SettingSpec.number("memory_warn_pct","Memory shown as almost full from (%)","Mémoire affichée comme presque pleine à partir de (%)",85,1,100),
  SettingSpec.number("memory_crit_pct","Memory shown as full from (%)","Mémoire affichée comme pleine à partir de (%)",95,1,100),
  SettingSpec.number("failover_takeover_seconds","Seconds without contact before the standby database takes over","Secondes sans contact avant que la base de secours prenne le relais",30,20,300),
  SettingSpec.number("failover_max_lag_kb","Most data (KB) the standby may be behind and still take over","Retard maximal (Ko) de la base de secours pour pouvoir prendre le relais",1024,0,1048576),
  SettingSpec.number("failover_synchronous","Confirm every save on both database servers","Confirmer chaque enregistrement sur les deux serveurs de base de données",1,0,1),
  // Read by the web speed alarm (apps/web/lib/speed-alarm.mjs), which times staff requests; see docs/operations/PERFORMANCE-TUNING.md.
  SettingSpec.number("speed_alarm_p95_ms","Speed alarm: 95% of requests within (ms) over 5 minutes","Alarme de lenteur : 95 % des requêtes en moins de (ms) sur 5 minutes",1000,100,60000),
  SettingSpec.number("speed_alarm_repeat_minutes","Speed alarm: minutes before the same alarm is sent again","Alarme de lenteur : minutes avant de renvoyer la même alarme",30,5,1440),
  // 1 = another person than its owner and the one who reported it (default), 0 = the same person may. Stamped on the row by the database (V611).
  SettingSpec.number("incident_check_needs_second_person","A solved incident is confirmed by another person than the one who handled it (if not, the same person may)","Un incident résolu est confirmé par une autre personne que celle qui l’a traité (sinon, la même personne peut le faire)",1,0,1),
  SettingSpec.number("backup_policy_needs_second_person","The backup objectives are approved by another person than the one who wrote them (if not, the same person may)","Les objectifs de sauvegarde sont approuvés par une autre personne que celle qui les a rédigés (sinon, la même personne peut le faire)",1,0,1),
  // V612: the steps of a backup and a recovery. Switching any *_needs_second_person off takes two people.
  SettingSpec.number("backup_check_needs_second_person","A backup is checked by another person than the one who recorded it (if not, the same person may)","Une sauvegarde est contrôlée par une autre personne que celle qui l’a enregistrée (sinon, la même personne peut le faire)",1,0,1),
  SettingSpec.number("restore_needs_second_person","Putting a backup back is approved by another person than the one who asked (if not, the same person may)","La restauration d’une sauvegarde est approuvée par une autre personne que celle qui l’a demandée (sinon, la même personne peut le faire)",1,0,1),
  SettingSpec.number("recovery_start_needs_second_person","A recovery is authorised by another person than the one who planned it (if not, the same person may)","Une reprise est autorisée par une autre personne que celle qui l’a planifiée (sinon, la même personne peut le faire)",1,0,1),
  SettingSpec.number("recovery_reopen_needs_second_person","After a recovery, the services are reopened by a person who neither planned nor authorised it (if not, the same person may)","Après une reprise, les services sont rouverts par une personne qui ne l’a ni planifiée ni autorisée (sinon, la même personne peut le faire)",1,0,1));
 public record Change(Object value,Long expectedVersion,String reason){}
 private final Db db;
 public FacilitySettings(Db db){this.db=db;}
 private static SettingSpec spec(String key){return SPECS.stream().filter(s->s.key().equals(key)).findFirst().orElseThrow(()->new Violation("not_found"));}
 /** Values in force. Call inside the scoped transaction that uses them; row level security limits the rows to the facility. */
 static Map<String,Object> current(Db db){
  Map<String,Object> out=new HashMap<>();
  for(SettingSpec s:SPECS)out.put(s.key(),s.fallback());
  for(var r:db.rows("SELECT setting_key,value::text AS value FROM medicuria_reliability.facility_settings"))
   if(out.containsKey((String)r.get("settingKey")))out.put((String)r.get("settingKey"),spec((String)r.get("settingKey")).check(db.decode((String)r.get("value"))));
  return out;
 }
 static long number(Map<String,Object> current,String key){return ((Number)current.get(key)).longValue();}
 /** True when the hospital lets one person do both steps of this rule (its setting is 0). Call inside the scoped transaction. */
 static boolean onePersonAllowed(Db db,String key){return number(current(db),key)==0;}
 static Thresholds thresholds(Map<String,Object> c){
  return new Thresholds(number(c,"latency_warn_ms"),number(c,"latency_crit_ms"),number(c,"error_rate_warn_pct"),number(c,"error_rate_crit_pct"),
   number(c,"saturation_warn_pct"),number(c,"saturation_crit_pct"),number(c,"backlog_warn"),number(c,"backlog_crit"));
 }
 static long ackMinutes(Map<String,Object> c,String severity){return number(c,"ack_minutes_"+severity.toLowerCase(Locale.ROOT));}
 public Map<String,Object> view(Actor a){a.require(Perm.HEALTH_READ);return db.scoped(a,()->viewOf(a));}
 /** Every setting with its value, default and version. */
 private Map<String,Object> viewOf(Actor a){
  Map<String,Map<String,Object>> rows=new HashMap<>();
  for(var r:db.rows("SELECT setting_key,value::text AS value,version FROM medicuria_reliability.facility_settings"))rows.put((String)r.get("settingKey"),r);
  List<Map<String,Object>> out=new ArrayList<>();
  for(SettingSpec s:SPECS){
   var r=rows.get(s.key());
   Object value=r==null?s.fallback():db.decode((String)r.get("value"));long version=r==null?0:((Number)r.get("version")).longValue();
   Map<String,Object> one=new LinkedHashMap<>(s.view(value,s.fallback(),version));
   if(switchesOff(s.key(),value,0L)){
    var asked=db.rows("SELECT requested_by,reason FROM medicuria_reliability.second_person_off_requests WHERE setting_key=? AND base_version=?",s.key(),version);
    one.put("proposal",asked.isEmpty()?null:m("proposed",0L,"reason",asked.getFirst().get("reason"),"mine",a.id().equals(asked.getFirst().get("requestedBy")),"sendAgain",true));
   }
   out.add(one);
  }
  return m("settings",out,"canEdit",a.has(Perm.POLICY_MANAGE));
 }
 private static UUID settingId(Actor a,String key){return UUID.nameUUIDFromBytes((a.cell()+"|"+a.facility()+"|"+key).getBytes(java.nio.charset.StandardCharsets.UTF_8));}
 private static boolean switchesOff(String key,Object now,Object next){
  return key.endsWith("_needs_second_person")&&((Number)now).longValue()==1&&((Number)next).longValue()!=1;
 }
 private boolean anotherAsked(Actor a,String key,long version){
  return !db.rows("SELECT 1 AS one FROM medicuria_reliability.second_person_off_requests WHERE setting_key=? AND base_version=? AND requested_by<>?",key,version,a.id()).isEmpty();
 }
 /**
  * Saves one setting, with a reason. Needs the policy right. A warning limit may never be above its critical limit, and a screen that shows an older
  * version is refused. Switching a second person off is only asked by the first person (202); another person sends the same change.
  */
 public Reply change(Actor a,UUID cmd,String key,Change c){
  a.require(Perm.POLICY_MANAGE);
  SettingSpec s=spec(key);
  String reason=c.reason()==null?"":c.reason().strip();
  if(c.expectedVersion()==null||c.expectedVersion()<0||reason.length()<5||reason.length()>300||reason.chars().anyMatch(x->x<32))throw new Violation("invalid_setting_value");
  Object value;
  try{value=s.check(c.value());}catch(IllegalArgumentException e){throw new Violation("invalid_setting_value");}
  return db.command(a,cmd,"FACILITY_SETTING|"+key,c,()->{
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,40))::text","facility-settings|"+a.cell()+"|"+a.facility());
   var now=db.rows("SELECT value::text AS value,version FROM medicuria_reliability.facility_settings WHERE setting_key=? FOR UPDATE",key);
   long version=now.isEmpty()?0:((Number)now.getFirst().get("version")).longValue();
   if(version!=c.expectedVersion())throw new Violation("stale_version");
   Map<String,Object> next=current(db);next.put(key,value);
   for(String[] p:new String[][]{{"latency_warn_ms","latency_crit_ms"},{"error_rate_warn_pct","error_rate_crit_pct"},{"saturation_warn_pct","saturation_crit_pct"},{"backlog_warn","backlog_crit"},
     {"processor_warn_pct","processor_crit_pct"},{"memory_warn_pct","memory_crit_pct"}})
    if(number(next,p[0])>number(next,p[1]))throw new Violation("setting_order_invalid");
   String encoded=db.encode(value);
   if(switchesOff(key,now.isEmpty()?s.fallback():db.decode((String)now.getFirst().get("value")),value)&&!anotherAsked(a,key,version)){
    if(db.jdbc.update("INSERT INTO medicuria_reliability.second_person_off_requests(cell_id,facility_id,setting_key,base_version,reason,requested_by) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING",
      a.cell(),a.facility(),key,version,reason,a.id())!=1)throw new Violation("second_person_required");
    db.audit(a,cmd,"SETTING",settingId(a,key),"ASK_OFF",null,"WAITING",version+1,m("key",key));
    return new Reply(202,viewOf(a));
   }
   if(now.isEmpty())db.jdbc.update("INSERT INTO medicuria_reliability.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES(?,?,?,?::jsonb,?)",a.cell(),a.facility(),key,encoded,a.id());
   else db.jdbc.update("UPDATE medicuria_reliability.facility_settings SET value=?::jsonb,version=version+1,updated_by=?,updated_at=clock_timestamp() WHERE setting_key=?",encoded,a.id(),key);
   db.jdbc.update("INSERT INTO medicuria_reliability.facility_setting_history(change_id,cell_id,facility_id,setting_key,version,previous_value,value,reason,actor_id,command_id) VALUES(?,?,?,?,?,?::jsonb,?::jsonb,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),key,version+1,now.isEmpty()?null:now.getFirst().get("value"),encoded,reason,a.id(),cmd);
   db.audit(a,cmd,"SETTING",settingId(a,key),"CHANGE",null,"IN_FORCE",version+1,m("key",key));
   return new Reply(200,viewOf(a));
  });
 }
}
