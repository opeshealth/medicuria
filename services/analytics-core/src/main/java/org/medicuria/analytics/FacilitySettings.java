package org.medicuria.analytics;

import static org.medicuria.analytics.Db.m;

import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.analytics.Db.Reply;
import org.medicuria.analytics.domain.Domain.*;

/** Per-facility settings. No row means the shipped default, which is the value that was fixed in code before. Audited with the previous value and reason. */
@Service
public class FacilitySettings {
 static final List<SettingSpec> SPECS=List.of(
  SettingSpec.number("export_ttl_hours","Hours an approved export can be downloaded","Heures pendant lesquelles un export approuvé peut être téléchargé",24,1,168),
  SettingSpec.number("stat_rma_due_day","Day of the following month a monthly statistical report is due","Jour du mois suivant où un rapport statistique mensuel est dû",5,1,28),
  SettingSpec.number("stat_mape_due_weekday","Weekday after the week ends a weekly statistical report is due (1 = Monday)","Jour de la semaine suivante où un rapport statistique hebdomadaire est dû (1 = lundi)",1,1,7),
  SettingSpec.number("stat_daily_due_hour","Hour of the next day a daily statistical report is due","Heure du lendemain où un rapport statistique quotidien est dû",9,0,23),
  // Wards that keep their census on a paper register: their figures are the totals the statistician enters, and a ward without one is shown as not submitted.
  SettingSpec.ownCodes("stat_paper_register_wards","Wards whose figures come from a paper register","Unités dont les chiffres viennent d'un registre papier",40,100),
  // The facility identity printed on a statistical report and written into it at the signature. All optional; empty means "not configured".
  // DHIS2 settings are identifiers only: no DHIS2 address, user name, password or token is ever a setting.
  SettingSpec.text("stat_facility_code","Facility code on statistical reports","Code de la formation sanitaire sur les rapports statistiques",40,"[A-Za-z0-9 ._/-]+"),
  SettingSpec.text("stat_facility_name_on_reports","Facility name printed on statistical reports","Nom de la formation sanitaire imprimé sur les rapports statistiques",160,SettingSpec.NAME_PATTERN),
  SettingSpec.text("stat_district","Health district","District de santé",120,SettingSpec.NAME_PATTERN),
  SettingSpec.text("stat_region","Region","Région",120,SettingSpec.NAME_PATTERN),
  SettingSpec.text("stat_dhis2_org_unit","DHIS2 organisation unit identifier of the facility","Identifiant DHIS2 de l'unité d'organisation de la formation sanitaire",11,SettingSpec.DHIS2_UID),
  SettingSpec.text("stat_dhis2_dataset_rma","DHIS2 data set identifier of the monthly activity report","Identifiant DHIS2 de l'ensemble de données du rapport mensuel d'activités",11,SettingSpec.DHIS2_UID),
  SettingSpec.text("stat_preparer_title","Title of the person who prepares statistical reports","Titre de la personne qui établit les rapports statistiques",120,SettingSpec.NAME_PATTERN),
  SettingSpec.text("stat_approver_title","Title of the person who signs statistical reports","Titre de la personne qui signe les rapports statistiques",120,SettingSpec.NAME_PATTERN),
  SettingSpec.text("stat_submitter_title","Title of the person who submits statistical reports","Titre de la personne qui transmet les rapports statistiques",120,SettingSpec.NAME_PATTERN),
  SettingSpec.text("stat_surveillance_focal_person","Surveillance focal person","Point focal de la surveillance",120,SettingSpec.NAME_PATTERN),
  SettingSpec.choice("stat_census_method","How the inpatient census is counted (EXACT_TIME: each stay to the minute; MIDNIGHT: patients present at midnight)",
   "Mode de calcul du recensement des hospitalisations (EXACT_TIME : chaque séjour à la minute ; MIDNIGHT : patients présents à minuit)","EXACT_TIME","EXACT_TIME","MIDNIGHT"));
 /** Setting keys of the facility identity, in the order and under the names a signed report keeps them. */
 static final List<String[]> IDENTITY=List.of(
  new String[]{"facilityCode","stat_facility_code"},new String[]{"facilityNameOnReports","stat_facility_name_on_reports"},new String[]{"district","stat_district"},
  new String[]{"region","stat_region"},new String[]{"dhis2OrgUnit","stat_dhis2_org_unit"},new String[]{"dhis2DatasetRma","stat_dhis2_dataset_rma"},
  new String[]{"preparerTitle","stat_preparer_title"},new String[]{"approverTitle","stat_approver_title"},new String[]{"submitterTitle","stat_submitter_title"},
  new String[]{"surveillanceFocalPerson","stat_surveillance_focal_person"},new String[]{"censusMethod","stat_census_method"});
 public record Change(Object value,Long expectedVersion,String reason){}
 private final Db db;
 public FacilitySettings(Db db){this.db=db;}
 private static SettingSpec spec(String key){return SPECS.stream().filter(s->s.key().equals(key)).findFirst().orElseThrow(()->new Violation("not_found"));}
 /** Values in force. Call inside the scoped transaction that uses them; row level security limits the rows to the facility. */
 static Map<String,Object> current(Db db){
  Map<String,Object> out=new HashMap<>();
  for(SettingSpec s:SPECS)out.put(s.key(),s.fallback());
  for(var r:db.rows("SELECT setting_key,value::text AS value FROM medicuria_analytics.facility_settings"))
   if(out.containsKey((String)r.get("settingKey")))out.put((String)r.get("settingKey"),spec((String)r.get("settingKey")).check(db.decode((String)r.get("value"))));
  return out;
 }
 static long number(Map<String,Object> current,String key){return ((Number)current.get(key)).longValue();}
 /** A text or choice setting in force, or null when it is empty. */
 static String text(Map<String,Object> current,String key){return current.get(key) instanceof String s&&!s.isBlank()?s:null;}
 /** The facility identity in force now, keyed as a signed report keeps it; an empty setting is null, never an empty text. */
 static Map<String,Object> identity(Map<String,Object> current){
  Map<String,Object> out=new LinkedHashMap<>();
  for(String[] k:IDENTITY)out.put(k[0],text(current,k[1]));
  return out;
 }
 /** Read by the report managers and, for the facility identity, by the statistician. */
 public Map<String,Object> view(Actor a){
  if(!a.has(Perm.REPORT_READ)&&!a.has(Perm.STAT_READ))throw new Violation("permission_denied");
  return db.scoped(a,()->viewOf(a));
 }
 /** Every setting with its value, version and default. */
 private Map<String,Object> viewOf(Actor a){
  Map<String,Map<String,Object>> rows=new HashMap<>();
  for(var r:db.rows("SELECT setting_key,value::text AS value,version FROM medicuria_analytics.facility_settings"))rows.put((String)r.get("settingKey"),r);
  List<Map<String,Object>> out=new ArrayList<>();
  for(SettingSpec s:SPECS){
   var r=rows.get(s.key());
   out.add(s.view(r==null?s.fallback():db.decode((String)r.get("value")),s.fallback(),r==null?0:((Number)r.get("version")).longValue()));
  }
  return m("settings",out,"canEdit",a.has(Perm.SOURCE_MANAGE));
 }
 /**
  * Changes one setting with a reason, its history row and its audit row. The lock lets one change of this hospital's settings run at a time. Refuses
  * a stale version.
  */
 public Reply change(Actor a,UUID cmd,String key,Change c){
  a.require(Perm.SOURCE_MANAGE);
  SettingSpec s=spec(key);
  String reason=c.reason()==null?"":c.reason().strip();
  if(c.expectedVersion()==null||c.expectedVersion()<0||reason.length()<5||reason.length()>300||reason.chars().anyMatch(x->x<32))throw new Violation("invalid_setting_value");
  Object value;
  try{value=s.check(c.value());}catch(IllegalArgumentException e){throw new Violation("invalid_setting_value");}
  return db.command(a,cmd,"FACILITY_SETTING|"+key,c,()->{
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,28))::text","facility-settings|"+a.cell()+"|"+a.facility());
   var now=db.rows("SELECT value::text AS value,version FROM medicuria_analytics.facility_settings WHERE setting_key=? FOR UPDATE",key);
   long version=now.isEmpty()?0:((Number)now.getFirst().get("version")).longValue();
   if(version!=c.expectedVersion())throw new Violation("stale_version");
   String encoded=db.encode(value);
   if(now.isEmpty())db.jdbc.update("INSERT INTO medicuria_analytics.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES(?,?,?,?::jsonb,?)",a.cell(),a.facility(),key,encoded,a.id());
   else db.jdbc.update("UPDATE medicuria_analytics.facility_settings SET value=?::jsonb,version=version+1,updated_by=?,updated_at=clock_timestamp() WHERE setting_key=?",encoded,a.id(),key);
   db.jdbc.update("INSERT INTO medicuria_analytics.facility_setting_history(change_id,cell_id,facility_id,setting_key,version,previous_value,value,reason,actor_id,command_id) VALUES(?,?,?,?,?,?::jsonb,?::jsonb,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),key,version+1,now.isEmpty()?null:now.getFirst().get("value"),encoded,reason,a.id(),cmd);
   db.audit(a,cmd,"SETTING",UUID.nameUUIDFromBytes((a.cell()+"|"+a.facility()+"|"+key).getBytes(java.nio.charset.StandardCharsets.UTF_8)),"CHANGE",null,"IN_FORCE",version+1,m("key",key));
   return new Reply(200,viewOf(a));
  });
 }
}
