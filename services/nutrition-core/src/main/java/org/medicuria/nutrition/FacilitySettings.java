package org.medicuria.nutrition;

import static org.medicuria.nutrition.Db.m;

import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.nutrition.Db.Reply;
import org.medicuria.nutrition.domain.Domain.*;

/**
 * Per-facility settings. No row means the shipped default, which is the value that was fixed in code before. Audited with the previous value and reason.
 * A governed setting ({@link SettingSpec#twoPerson()}) has no shipped value: a change is only a proposal until a second, independent person approves it.
 * Until then the deployment value, when one is set, stands in as a seed; with neither, the action that needs it is refused with setting_not_approved.
 */
@Service
public class FacilitySettings {
 static final List<SettingSpec> SPECS=List.of(
  SettingSpec.number("meal_cutoff_hours","Hours until the order cutoff suggested for a new meal batch","Heures avant la limite de commande proposée pour un nouveau lot de repas",4,1,24),
  // 1: whoever writes a diet order may also put it in force. 2: a second person does (the rule of the first versions).
  SettingSpec.number("diet_order_people","People needed to put a diet order in force (1: the person who wrote it may do it alone)","Personnes nécessaires pour mettre en vigueur une prescription de régime (1 : la personne qui l’a rédigée peut le faire seule)",1,1,2),
  // 1: whoever planned a meal may also allow it to leave the kitchen, so one dietitian can work alone. 2: a second person does. The person who cooked it never may.
  SettingSpec.number("meal_dispatch_people","People needed to let a meal leave the kitchen (1: the person who planned it may allow it)","Personnes nécessaires pour autoriser le départ d’un repas (1 : la personne qui l’a planifié peut l’autoriser)",1,1,2),
  // The person who cooked a meal sees least well what is wrong with it: loosening this needs a reason and a second person (V017).
  SettingSpec.guarded("cooked_meal_release_people","People needed when the person who cooked a meal lets it leave (1: the cook may, 2: another person does)","Personnes nécessaires quand la personne qui a préparé un repas autorise son départ (1 : le cuisinier peut le faire, 2 : une autre personne le fait)",2,1,2),
  // Three steps of the kitchen: 2 as in the first versions, 1 where one person works alone. The answer is stamped on the row (V017).
  SettingSpec.guarded("tray_acknowledgement_people","People needed before the ward confirms a tray (1: the person who delivered it may confirm it)","Personnes nécessaires pour que le service confirme un plateau (1 : la personne qui l’a livré peut le confirmer)",2,1,2),
  SettingSpec.guarded("incident_resolution_people","People needed to close a kitchen incident (1: the person who reported it may close it)","Personnes nécessaires pour clôturer un incident de cuisine (1 : la personne qui l’a signalé peut le clôturer)",2,1,2),
  SettingSpec.guarded("substitution_people","People needed to replace a food of a meal (1: the person who proposed it may decide it; the allergies are always checked)","Personnes nécessaires pour remplacer un aliment d’un repas (1 : la personne qui l’a proposé peut en décider ; les allergies sont toujours vérifiées)",2,1,2),
  SettingSpec.governed("allergy_max_age_hours","Longest time since allergies were last verified before a tray is blocked, in hours","Délai maximal depuis la dernière vérification des allergies avant blocage du plateau, en heures",1,72),
  // 1: the ward's daily news that the allergy list is unchanged counts as recent. 0: only a new check of the allergies does (the rule of the first versions).
  SettingSpec.number("accept_daily_allergy_news","Kitchen accepts the daily allergy news of the ward (1: yes, 0: somebody confirms the allergies again)","La cuisine accepte les nouvelles quotidiennes du service sur les allergies (1 : oui, 0 : quelqu’un confirme de nouveau les allergies)",1,0,1),
  // 1: an allergy the kitchen's list has no code for is shown in words, and the person who approves the diet confirms it. 0: such a patient gets no diet order.
  SettingSpec.number("allergies_in_words_accepted","A person may confirm a diet against allergies written in words (1: yes, 0: only allergies with a code)","Une personne peut confirmer un régime d’après des allergies écrites en mots (1 : oui, 0 : seulement les allergies codées)",1,0,1),
  SettingSpec.governed("meal_window_minutes","Length of a meal service checked against fasting periods, in minutes","Durée d’un service de repas comparée aux périodes de jeûne, en minutes",15,720),
  // When each meal starts, on the hospital's clock: a meal is compared with the patient's fasting from this hour (Safety.nominalStart). The limits keep the
  // four meals in the order of the day. A wrong hour could let a meal through before an operation, so a change waits for a second person.
  SettingSpec.guarded("breakfast_start_hour","Hour when breakfast starts (7 = 07:00)","Heure du petit-déjeuner (7 = 07:00)",7,5,9),
  SettingSpec.guarded("lunch_start_hour","Hour when lunch starts (12 = 12:00)","Heure du déjeuner (12 = 12:00)",12,10,14),
  SettingSpec.guarded("snack_start_hour","Hour when the afternoon snack starts (15 = 15:00)","Heure du goûter (15 = 15:00)",15,15,16),
  SettingSpec.guarded("dinner_start_hour","Hour when dinner starts (18 = 18:00)","Heure du dîner (18 = 18:00)",18,17,21),
  // R-W6-02: who a delivery incident can be escalated to, chosen from this list instead of a typed role. A meal the system stops goes to the first one. Codes use capital letters and underscores only.
  SettingSpec.codes("incident_escalation_roles","Roles a delivery incident can be escalated to","Rôles vers lesquels un incident de distribution peut être escaladé",40,Set.of("NURSE_IN_CHARGE"),
   "DIETITIAN","Dietitian","Diététicien","NUTRITION_MANAGER","Nutrition service manager","Responsable du service de nutrition",
   "KITCHEN_SUPERVISOR","Kitchen supervisor","Chef de cuisine","WARD_MANAGER","Ward manager","Cadre de santé du service",
   "NURSE_IN_CHARGE","Nurse in charge","Infirmier responsable"));
 /** Ship 1 and protect the patient once a hospital chose 2: going back to 1 waits for a second person (also in the database, V018); going up does not. */
 static final Set<String> FEWER_NEEDS_TWO=Set.of("diet_order_people","meal_dispatch_people");
 /** Weakens a check of the patient's allergies when it is switched on: 0 to 1 waits in the same way, 1 to 0 does not. */
 static final Set<String> ON_NEEDS_TWO=Set.of("allergies_in_words_accepted");
 /** The codes of a pick-list setting in force. */
 @SuppressWarnings("unchecked")
 static Set<String> codes(Db db,String key){
  Object v=current(db).get(key);
  Set<String> out=new HashSet<>();
  if(v instanceof List<?> list)for(Object o:list)if(o instanceof Map<?,?> m&&m.get("code") instanceof String c)out.add(c);
  return out;
 }
 /** The first code of a pick list in force, in the order the hospital wrote it. A list is never empty (SettingSpec.check). */
 static String firstCode(Db db,String key){return SettingSpec.codesOf(current(db).get(key)).iterator().next();}
 public record Change(Object value,Long expectedVersion,String reason){}
 public record Decision(UUID proposalId,String decision,String note){}
 private final Db db;
 public FacilitySettings(Db db){this.db=db;}
 private static SettingSpec spec(String key){return SPECS.stream().filter(s->s.key().equals(key)).findFirst().orElseThrow(()->new Violation("not_found"));}
 /** Values in force. Call inside the scoped transaction that uses them; row level security limits the rows to the facility. A governed value without approval is the seed or null. */
 static Map<String,Object> current(Db db){
  Map<String,Object> out=new HashMap<>();
  for(SettingSpec s:SPECS)out.put(s.key(),start(db,s));
  for(var r:db.rows("SELECT setting_key,value::text AS value FROM medicuria_nutrition.facility_settings"))
   if(out.containsKey((String)r.get("settingKey")))out.put((String)r.get("settingKey"),spec((String)r.get("settingKey")).check(db.decode((String)r.get("value"))));
  return out;
 }
 /** The value before anybody saved one: the shipped one, or the deployment's seed of a governed value, which has none. */
 private static Object start(Db db,SettingSpec s){return s.twoPerson()&&s.fallback()==null?db.settingSeed(s.key()):s.fallback();}
 static long number(Map<String,Object> current,String key){return ((Number)current.get(key)).longValue();}
 /** A governed number in force, or setting_not_approved naming the key when nobody has approved one and the deployment gave no seed. */
 static long governed(Db db,String key){
  Object v=current(db).get(key);
  if(v==null)throw new Violation("setting_not_approved",List.of(key));
  return ((Number)v).longValue();
 }
 /** The settings only. Whoever may change them reads them without the worklist right, which opens the patients' diets. */
 public Map<String,Object> view(Actor a){if(!a.grants().contains(Perm.SETTINGS_MANAGE))a.require(Perm.WORKLIST_READ);return db.scoped(a,()->viewOf(a));}
 /** Each setting with its value, where it comes from (approved, installation or not set) and the open proposal. */
 private Map<String,Object> viewOf(Actor a){
  Map<String,Map<String,Object>> rows=new HashMap<>();
  for(var r:db.rows("SELECT setting_key,value::text AS value,version FROM medicuria_nutrition.facility_settings"))rows.put((String)r.get("settingKey"),r);
  Map<String,Map<String,Object>> open=new HashMap<>();
  for(var r:db.rows("SELECT proposal_id,setting_key,value::text AS value,base_version,reason,proposed_by,proposed_at FROM medicuria_nutrition.facility_setting_proposals WHERE status='PROPOSED'"))
   open.put((String)r.get("settingKey"),r);
  List<Map<String,Object>> out=new ArrayList<>();
  for(SettingSpec s:SPECS){
   var r=rows.get(s.key());
   Object seed=s.twoPerson()?start(db,s):null;
   Map<String,Object> v=new LinkedHashMap<>(s.view(r!=null?db.decode((String)r.get("value")):s.twoPerson()?seed:s.fallback(),s.fallback(),r==null?0:((Number)r.get("version")).longValue()));
   if(s.twoPerson()){
    v.put("source",r!=null?"approved":s.fallback()!=null?"shipped":seed!=null?"deployment_seed":"not_set");
    var p=open.get(s.key());
    if(p!=null){
     v.put("proposal",proposal(a,p));
    }else v.put("proposal",null);
   }else if(guarded(s.key())){
    // The key is there only while the next change can wait, so the page says "asked" and not "saved".
    var p=open.get(s.key());
    if(p!=null||(ON_NEEDS_TWO.contains(s.key())?((Number)v.get("value")).longValue()==0:((Number)v.get("value")).longValue()>1))v.put("proposal",p==null?null:proposal(a,p));
   }
   out.add(v);
  }
  return m("settings",out,"canEdit",a.grants().contains(Perm.SETTINGS_MANAGE));
 }
 /** An open wish as the pages read it. */
 private Map<String,Object> proposal(Actor a,Map<String,Object> p){
  Map<String,Object> pm=new LinkedHashMap<>();
  pm.put("proposalId",p.get("proposalId"));pm.put("value",db.decode((String)p.get("value")));pm.put("baseVersion",p.get("baseVersion"));
  pm.put("reason",p.get("reason"));pm.put("proposedBy",p.get("proposedBy"));pm.put("proposedAt",p.get("proposedAt"));
  pm.put("canDecide",a.grants().contains(Perm.SETTINGS_MANAGE)&&!a.id().equals(p.get("proposedBy")));
  return pm;
 }
 private static boolean guarded(String key){return FEWER_NEEDS_TWO.contains(key)||ON_NEEDS_TWO.contains(key);}
 /** True when this change asks for fewer people than the value in force, or switches a weaker allergy check on, and so waits for a second person. */
 private boolean fewer(SettingSpec s,List<Map<String,Object>> now,Object value){
  if(!guarded(s.key()))return false;
  Object held=now.isEmpty()?s.fallback():db.decode((String)now.getFirst().get("value"));
  long wanted=((Number)value).longValue(),before=((Number)held).longValue();
  return ON_NEEDS_TWO.contains(s.key())?wanted>before:wanted<before;
 }
 private static String reason(String raw){
  String reason=raw==null?"":raw.strip();
  if(reason.length()<5||reason.length()>300||reason.chars().anyMatch(x->x<32))throw new Violation("invalid_setting_value");
  return reason;
 }
 /** Changes a setting, with a reason. A setting that needs two people, or asking for fewer people, only becomes a proposal here; the others take effect at once. */
 public Reply change(Actor a,UUID cmd,String key,Change c){
  a.require(Perm.SETTINGS_MANAGE);
  SettingSpec s=spec(key);
  if(c.expectedVersion()==null||c.expectedVersion()<0)throw new Violation("invalid_setting_value");
  String reason=reason(c.reason());
  Object value;
  try{value=s.check(c.value());}catch(IllegalArgumentException e){throw new Violation("invalid_setting_value");}
  return db.command(a,cmd,"FACILITY_SETTING|"+key,c,()->{
   lock(a);
   var now=db.rows("SELECT value::text AS value,version FROM medicuria_nutrition.facility_settings WHERE setting_key=? FOR UPDATE",key);
   long version=now.isEmpty()?0:((Number)now.getFirst().get("version")).longValue();
   if(version!=c.expectedVersion())throw new Violation("stale_version");
   String encoded=db.encode(value);
   if(s.twoPerson()||fewer(s,now,value)){
    // A newer proposal replaces the open one; nothing takes force until an independent person approves.
    db.jdbc.update("UPDATE medicuria_nutrition.facility_setting_proposals SET status='SUPERSEDED',decided_at=clock_timestamp() WHERE setting_key=? AND status='PROPOSED'",key);
    UUID id=UUID.randomUUID();
    db.jdbc.update("INSERT INTO medicuria_nutrition.facility_setting_proposals(proposal_id,cell_id,facility_id,setting_key,value,base_version,reason,proposed_by,command_id) VALUES(?,?,?,?,?::jsonb,?,?,?,?)",
     id,a.cell(),a.facility(),key,encoded,version,reason,a.id(),cmd);
    db.audit(a,cmd,"SETTING",id,"PROPOSE",null,"PROPOSED",1,m("key",key));
    return new Reply(202,viewOf(a));
   }
   // A change that applies at once ends a wish that still waited for this setting.
   db.jdbc.update("UPDATE medicuria_nutrition.facility_setting_proposals SET status='SUPERSEDED',decided_at=clock_timestamp() WHERE setting_key=? AND status='PROPOSED'",key);
   write(a,cmd,key,now,version,encoded,reason);
   return new Reply(200,viewOf(a));
  });
 }
 /** The second person approves or rejects the open proposal. The proposer can never decide it (also enforced by a database constraint). */
 public Reply decide(Actor a,UUID cmd,String key,Decision d){
  a.require(Perm.SETTINGS_MANAGE);
  SettingSpec s=spec(key);
  if(!(s.twoPerson()||guarded(key))||d.proposalId()==null||!("APPROVE".equals(d.decision())||"REJECT".equals(d.decision())))throw new Violation("invalid_setting_value");
  String note=d.note()==null||d.note().isBlank()?null:reason(d.note());
  if("REJECT".equals(d.decision())&&note==null)throw new Violation("invalid_setting_value");
  return db.command(a,cmd,"FACILITY_SETTING_DECISION|"+key,d,()->{
   lock(a);
   var p=db.rows("SELECT value::text AS value,base_version,reason,proposed_by FROM medicuria_nutrition.facility_setting_proposals WHERE proposal_id=? AND setting_key=? AND status='PROPOSED' FOR UPDATE",d.proposalId(),key);
   if(p.isEmpty())throw new Violation("not_found");
   if(a.id().equals(p.getFirst().get("proposedBy")))throw new Violation("approver_must_be_independent");
   var now=db.rows("SELECT value::text AS value,version FROM medicuria_nutrition.facility_settings WHERE setting_key=? FOR UPDATE",key);
   long version=now.isEmpty()?0:((Number)now.getFirst().get("version")).longValue();
   boolean approve="APPROVE".equals(d.decision());
   if(approve&&version!=((Number)p.getFirst().get("baseVersion")).longValue())throw new Violation("stale_version");
   db.jdbc.update("UPDATE medicuria_nutrition.facility_setting_proposals SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=? WHERE proposal_id=?",
    approve?"APPROVED":"REJECTED",a.id(),note,d.proposalId());
   db.audit(a,cmd,"SETTING",d.proposalId(),approve?"APPROVE":"REJECT","PROPOSED",approve?"APPROVED":"REJECTED",2,m("key",key));
   if(approve){
    Object value=s.check(db.decode((String)p.getFirst().get("value")));
    write(a,cmd,key,now,version,db.encode(value),(String)p.getFirst().get("reason"));
   }
   return new Reply(200,viewOf(a));
  });
 }
 private void lock(Actor a){db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,26))::text","facility-settings|"+a.cell()+"|"+a.facility());}
 /** Saves the new value, its history and its audit row together. */
 private void write(Actor a,UUID cmd,String key,List<Map<String,Object>> now,long version,String encoded,String reason){
  if(now.isEmpty())db.jdbc.update("INSERT INTO medicuria_nutrition.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES(?,?,?,?::jsonb,?)",a.cell(),a.facility(),key,encoded,a.id());
  else db.jdbc.update("UPDATE medicuria_nutrition.facility_settings SET value=?::jsonb,version=version+1,updated_by=?,updated_at=clock_timestamp() WHERE setting_key=?",encoded,a.id(),key);
  db.jdbc.update("INSERT INTO medicuria_nutrition.facility_setting_history(change_id,cell_id,facility_id,setting_key,version,previous_value,value,reason,actor_id,command_id) VALUES(?,?,?,?,?,?::jsonb,?::jsonb,?,?,?)",
   UUID.randomUUID(),a.cell(),a.facility(),key,version+1,now.isEmpty()?null:now.getFirst().get("value"),encoded,reason,a.id(),cmd);
  db.audit(a,cmd,"SETTING",UUID.nameUUIDFromBytes((a.cell()+"|"+a.facility()+"|"+key).getBytes(java.nio.charset.StandardCharsets.UTF_8)),"CHANGE",null,"IN_FORCE",version+1,m("key",key));
 }
}
