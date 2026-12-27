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
  // 0: the day of the monthly report. The month that follows the quarter, or January for the year.
  SettingSpec.number("stat_quarterly_due_day","Day of the following month a quarterly report is due (0 = the day of the monthly report)","Jour du mois suivant où un rapport trimestriel est dû (0 = le jour du rapport mensuel)",0,0,28),
  SettingSpec.number("stat_annual_due_day","Day of January the annual report is due (0 = the day of the monthly report)","Jour de janvier où le rapport annuel est dû (0 = le jour du rapport mensuel)",0,0,28),
  SettingSpec.number("stat_mape_due_weekday","Day on which the weekly statistical report is due, in the week that follows (1 = Monday, 2 = Tuesday, 3 = Wednesday, 4 = Thursday, 5 = Friday, 6 = Saturday, 7 = Sunday)","Jour où le rapport statistique hebdomadaire est dû, dans la semaine qui suit (1 = lundi, 2 = mardi, 3 = mercredi, 4 = jeudi, 5 = vendredi, 6 = samedi, 7 = dimanche)",1,1,7),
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
  // The other reports a hospital may upload; an empty identifier means that this type is not sent.
  SettingSpec.text("stat_dhis2_dataset_mape","DHIS2 data set identifier of the weekly report (MAPE)","Identifiant DHIS2 de l'ensemble de données du rapport hebdomadaire (MAPE)",11,SettingSpec.DHIS2_UID),
  SettingSpec.text("stat_dhis2_dataset_quarterly","DHIS2 data set identifier of the quarterly report","Identifiant DHIS2 de l'ensemble de données du rapport trimestriel",11,SettingSpec.DHIS2_UID),
  SettingSpec.text("stat_dhis2_dataset_annual","DHIS2 data set identifier of the annual report","Identifiant DHIS2 de l'ensemble de données du rapport annuel",11,SettingSpec.DHIS2_UID),
  SettingSpec.text("stat_preparer_title","Title of the person who prepares statistical reports","Titre de la personne qui établit les rapports statistiques",120,SettingSpec.NAME_PATTERN),
  SettingSpec.text("stat_approver_title","Title of the person who signs statistical reports","Titre de la personne qui signe les rapports statistiques",120,SettingSpec.NAME_PATTERN),
  SettingSpec.text("stat_submitter_title","Title of the person who submits statistical reports","Titre de la personne qui transmet les rapports statistiques",120,SettingSpec.NAME_PATTERN),
  SettingSpec.text("stat_surveillance_focal_person","Surveillance focal person","Point focal de la surveillance",120,SettingSpec.NAME_PATTERN),
  SettingSpec.choice("stat_census_method","How the patients present in the wards are counted",
   "Mode de comptage des patients présents dans les services","EXACT_TIME","EXACT_TIME","MIDNIGHT"),
  // Second person, one setting each; shipped 1, as the service always asked (V016). The database reads the same setting and stamps it on the row.
  SettingSpec.number("metric_needs_second_person","A figure definition is approved by another person than the one who wrote it (if not, the same person may)",
   "Une définition d'indicateur est approuvée par une autre personne que celle qui l'a rédigée (sinon, la même personne peut le faire)",1,0,1),
  SettingSpec.number("export_needs_second_person","A data export is approved by another person than the one who asked for it (if not, the same person may)",
   "Un export de données est approuvé par une autre personne que celle qui l'a demandé (sinon, la même personne peut le faire)",1,0,1),
  SettingSpec.number("stat_report_needs_second_person","A statistical report is signed by another person than the one who prepared it (if not, the same person may)",
   "Un rapport statistique est signé par une autre personne que celle qui l'a préparé (sinon, la même personne peut le faire)",1,0,1),
  // V017: the four checks that were still fixed.
  SettingSpec.number("source_needs_second_person","A source of data is approved by another person than the one who registered it (if not, the same person may)",
   "Une source de données est approuvée par une autre personne que celle qui l'a enregistrée (sinon, la même personne peut le faire)",1,0,1),
  SettingSpec.number("report_definition_needs_second_person","How a report is made up is approved by another person than the one who wrote it (if not, the same person may)",
   "La composition d'un rapport est approuvée par une autre personne que celle qui l'a rédigée (sinon, la même personne peut le faire)",1,0,1),
  SettingSpec.number("suppression_policy_needs_second_person","The smallest group shown in statistics is approved by another person than the one who proposed it (if not, the same person may)",
   "Le plus petit groupe montré dans les statistiques est approuvé par une autre personne que celle qui l'a proposé (sinon, la même personne peut le faire)",1,0,1),
  SettingSpec.number("paper_total_needs_second_person","A total copied from a paper register is checked by another person than the one who entered it (if not, the same person may)",
   "Un total recopié d'un registre papier est vérifié par une autre personne que celle qui l'a saisi (sinon, la même personne peut le faire)",1,0,1));
 /** Setting keys of the facility identity, in the order and under the names a signed report keeps them. */
 static final List<String[]> IDENTITY=List.of(
  new String[]{"facilityCode","stat_facility_code"},new String[]{"facilityNameOnReports","stat_facility_name_on_reports"},new String[]{"district","stat_district"},
  new String[]{"region","stat_region"},new String[]{"dhis2OrgUnit","stat_dhis2_org_unit"},new String[]{"dhis2DatasetRma","stat_dhis2_dataset_rma"},
  new String[]{"preparerTitle","stat_preparer_title"},new String[]{"approverTitle","stat_approver_title"},new String[]{"submitterTitle","stat_submitter_title"},
  new String[]{"surveillanceFocalPerson","stat_surveillance_focal_person"},new String[]{"censusMethod","stat_census_method"});
 public record Change(Object value,Long expectedVersion,String reason){}
 public record SettingDecision(UUID proposalId,String decision,String note){}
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
 /** True when the hospital lets one person do both steps of this rule (its setting is 0). */
 static boolean onePersonAllowed(Db db,String key){return number(current(db),key)==0;}
 /** Only how the patients are counted: the method, and the wards whose figures come from a paper register. */
 public Map<String,Object> counting(Actor a){
  return db.scoped(a,()->{var now=current(db);Object wards=now.get("stat_paper_register_wards");
   return m("censusMethod",text(now,"stat_census_method"),"paperWards",wards instanceof List<?>?wards:List.of());});
 }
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
 /** True when the change switches off a rule that asks for a second person. Only that takes two people; the database refuses it too (V017). */
 static boolean switchesOff(String key,Object now,Object next){return key.endsWith("second_person")&&((Number)now).longValue()==1&&((Number)next).longValue()!=1;}
 /** Every setting with its value, version and default, and the change that waits for a second person. */
 private Map<String,Object> viewOf(Actor a){
  Map<String,Map<String,Object>> rows=new HashMap<>();
  for(var r:db.rows("SELECT setting_key,value::text AS value,version FROM medicuria_analytics.facility_settings"))rows.put((String)r.get("settingKey"),r);
  Map<String,Map<String,Object>> open=new HashMap<>();
  for(var r:db.rows("SELECT proposal_id,setting_key,value::text AS value,base_version,reason,proposed_by,proposed_at FROM medicuria_analytics.facility_setting_proposals WHERE status='PROPOSED'"))
   open.put((String)r.get("settingKey"),r);
  List<Map<String,Object>> out=new ArrayList<>();
  for(SettingSpec s:SPECS){
   var r=rows.get(s.key());
   Map<String,Object> v=new LinkedHashMap<>(s.view(r==null?s.fallback():db.decode((String)r.get("value")),s.fallback(),r==null?0:((Number)r.get("version")).longValue()));
   if(s.key().endsWith("second_person")){
    var p=open.get(s.key());
    v.put("proposal",p==null?null:m("proposalId",p.get("proposalId"),"value",db.decode((String)p.get("value")),"baseVersion",p.get("baseVersion"),"reason",p.get("reason"),
     "proposedBy",p.get("proposedBy"),"proposedAt",p.get("proposedAt"),"canDecide",a.has(Perm.SOURCE_MANAGE)&&!a.id().equals(p.get("proposedBy"))));
   }
   out.add(v);
  }
  return m("settings",out,"canEdit",a.has(Perm.SOURCE_MANAGE));
 }
 /**
  * Changes one setting with a reason, its history row and its audit row. The lock lets one change of this hospital's settings run at a time. Refuses
  * a stale version. Switching off a second person only becomes a proposal here: another person puts it in force with {@link #decide}.
  */
 public Reply change(Actor a,UUID cmd,String key,Change c){
  a.require(Perm.SOURCE_MANAGE);
  SettingSpec s=spec(key);
  String reason=c.reason()==null?"":c.reason().strip();
  if(c.expectedVersion()==null||c.expectedVersion()<0||reason.length()<5||reason.length()>300||reason.chars().anyMatch(x->x<32))throw new Violation("invalid_setting_value");
  Object value;
  try{value=s.check(c.value());}catch(IllegalArgumentException e){throw new Violation("invalid_setting_value");}
  return db.command(a,cmd,"FACILITY_SETTING|"+key,c,()->{
   lock(a);
   var now=stored(key);
   long version=version(now);
   if(version!=c.expectedVersion())throw new Violation("stale_version");
   String encoded=db.encode(value);
   if(switchesOff(key,now.isEmpty()?s.fallback():s.check(db.decode((String)now.getFirst().get("value"))),value)){
    if(!db.rows("SELECT proposal_id FROM medicuria_analytics.facility_setting_proposals WHERE setting_key=? AND status='PROPOSED'",key).isEmpty())throw new Violation("setting_proposal_open");
    UUID id=UUID.randomUUID();
    db.jdbc.update("INSERT INTO medicuria_analytics.facility_setting_proposals(proposal_id,cell_id,facility_id,setting_key,value,base_version,reason,proposed_by) VALUES(?,?,?,?,?::jsonb,?,?,?)",
     id,a.cell(),a.facility(),key,encoded,version,reason,a.id());
    db.audit(a,cmd,"SETTING",id,"PROPOSE",null,"PROPOSED",1,m("key",key));
    return new Reply(202,viewOf(a));
   }
   write(a,cmd,key,now,version,encoded,reason);
   return new Reply(200,viewOf(a));
  });
 }
 /** The second person agrees to, or refuses, switching off a rule. The person who asked never decides it (the database refuses it too). */
 public Reply decide(Actor a,UUID cmd,String key,SettingDecision d){
  a.require(Perm.SOURCE_MANAGE);
  SettingSpec s=spec(key);
  boolean approve="APPROVE".equals(d.decision());
  String note=d.note()==null||d.note().isBlank()?null:d.note().strip();
  if(d.proposalId()==null||!approve&&!"REJECT".equals(d.decision())||!approve&&(note==null||note.length()<5)||note!=null&&(note.length()>300||note.chars().anyMatch(x->x<32)))
   throw new Violation("invalid_setting_value");
  return db.command(a,cmd,"FACILITY_SETTING_DECISION|"+key,d,()->{
   lock(a);
   var p=db.rows("SELECT value::text AS value,base_version,reason,proposed_by FROM medicuria_analytics.facility_setting_proposals WHERE proposal_id=? AND setting_key=? AND status='PROPOSED' FOR UPDATE",d.proposalId(),key);
   if(p.isEmpty())throw new Violation("not_found");
   if(a.id().equals(p.getFirst().get("proposedBy")))throw new Violation("approver_must_be_independent");
   var now=stored(key);
   long version=version(now);
   if(approve&&version!=((Number)p.getFirst().get("baseVersion")).longValue())throw new Violation("stale_version");
   db.jdbc.update("UPDATE medicuria_analytics.facility_setting_proposals SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=? WHERE proposal_id=?",approve?"APPROVED":"REJECTED",a.id(),note,d.proposalId());
   db.audit(a,cmd,"SETTING",d.proposalId(),approve?"APPROVE":"REJECT","PROPOSED",approve?"APPROVED":"REJECTED",2,m("key",key));
   if(approve)write(a,cmd,key,now,version,db.encode(s.check(db.decode((String)p.getFirst().get("value")))),(String)p.getFirst().get("reason"));
   return new Reply(200,viewOf(a));
  });
 }
 private void lock(Actor a){db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,28))::text","facility-settings|"+a.cell()+"|"+a.facility());}
 private List<Map<String,Object>> stored(String key){return db.rows("SELECT value::text AS value,version FROM medicuria_analytics.facility_settings WHERE setting_key=? FOR UPDATE",key);}
 private static long version(List<Map<String,Object>> now){return now.isEmpty()?0:((Number)now.getFirst().get("version")).longValue();}
 /** Saves the new value, its history and its audit row together. */
 private void write(Actor a,UUID cmd,String key,List<Map<String,Object>> now,long version,String encoded,String reason){
   if(now.isEmpty())db.jdbc.update("INSERT INTO medicuria_analytics.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES(?,?,?,?::jsonb,?)",a.cell(),a.facility(),key,encoded,a.id());
   else db.jdbc.update("UPDATE medicuria_analytics.facility_settings SET value=?::jsonb,version=version+1,updated_by=?,updated_at=clock_timestamp() WHERE setting_key=?",encoded,a.id(),key);
   db.jdbc.update("INSERT INTO medicuria_analytics.facility_setting_history(change_id,cell_id,facility_id,setting_key,version,previous_value,value,reason,actor_id,command_id) VALUES(?,?,?,?,?,?::jsonb,?::jsonb,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),key,version+1,now.isEmpty()?null:now.getFirst().get("value"),encoded,reason,a.id(),cmd);
   db.audit(a,cmd,"SETTING",UUID.nameUUIDFromBytes((a.cell()+"|"+a.facility()+"|"+key).getBytes(java.nio.charset.StandardCharsets.UTF_8)),"CHANGE",null,"IN_FORCE",version+1,m("key",key));
 }
}
