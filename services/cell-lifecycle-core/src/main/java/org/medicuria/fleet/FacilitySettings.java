package org.medicuria.fleet;

import static org.medicuria.fleet.Db.m;

import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.fleet.Db.Reply;
import org.medicuria.fleet.domain.Domain.*;

/**
 * Where the work on installations asks for a second person (V006). Each rule ships 1: another person decides. With 0 the same person may, when they hold the
 * right. Switching a rule off takes two people: the first asks, another person sends the same change; switching it on takes one. PostgreSQL reads the same
 * settings and refuses the same things. Never here: the receipt of a fence, which comes from the server of the installation.
 */
@Service
public class FacilitySettings {
 static final List<SettingSpec> SPECS=List.of(
  new SettingSpec("installation_request_needs_second_person","A new installation is approved by another person than the one who asked (if not, the same person may)",
   "Une nouvelle installation est approuvée par une autre personne que celle qui l’a demandée (sinon, la même personne peut le faire)",1,0,1),
  new SettingSpec("installation_check_needs_second_person","The checks before switching on are closed by another person than the one who opened them (if not, the same person may)",
   "Les contrôles avant la mise en service sont clos par une autre personne que celle qui les a ouverts (sinon, la même personne peut le faire)",1,0,1),
  new SettingSpec("installation_config_needs_second_person","The configuration of an installation is approved by another person than its author (if not, the same person may)",
   "La configuration d’une installation est approuvée par une autre personne que son auteur (sinon, la même personne peut le faire)",1,0,1),
  new SettingSpec("release_needs_second_person","A release is approved by another person than the one who registered it (if not, the same person may)",
   "Une version est approuvée par une autre personne que celle qui l’a enregistrée (sinon, la même personne peut le faire)",1,0,1),
  new SettingSpec("installation_move_needs_second_person","A move is switched over, or switched back, by another person than its planner (if not, the same person may)",
   "Un transfert est basculé, ou annulé après la bascule, par une autre personne que celle qui l’a planifié (sinon, la même personne peut le faire)",1,0,1));
 public record Change(Object value,Long expectedVersion,String reason){}
 private record Row(long value,long version){}
 private final Db db;
 public FacilitySettings(Db db){this.db=db;}
 /** The IT side proposes configurations and the director's side approves them: both may change these rules, so two people can switch one off. */
 static boolean mayEdit(Actor a){return a.has(Perm.CONFIG_MANAGE)||a.has(Perm.CONFIG_APPROVE);}
 private static SettingSpec spec(String key){return SPECS.stream().filter(s->s.key().equals(key)).findFirst().orElseThrow(()->new Violation("not_found"));}
 private static Row row(Db db,SettingSpec s){
  var r=db.rows("SELECT value::text AS value,version FROM medicuria_fleet.facility_settings WHERE setting_key=?",s.key());
  return r.isEmpty()?new Row(s.fallback(),0):new Row(s.check(db.decode((String)r.getFirst().get("value"))),((Number)r.getFirst().get("version")).longValue());
 }
 /** True when the hospital lets one person do both steps of this rule. Call inside the scoped transaction of the step. */
 static boolean onePersonAllowed(Db db,String key){return row(db,spec(key)).value()==0;}
 /** Who changes the rules reads them too, without the right that opens the installations. */
 public Map<String,Object> view(Actor a){if(!mayEdit(a))a.require(Perm.FLEET_READ);return db.scoped(a,()->viewOf(a));}
 private Map<String,Object> viewOf(Actor a){
  List<Map<String,Object>> out=new ArrayList<>();
  for(SettingSpec s:SPECS){
   Row now=row(db,s);
   Map<String,Object> one=s.view(now.value(),now.version());
   if(now.value()==1){
    var asked=db.rows("SELECT requested_by,reason FROM medicuria_fleet.second_person_off_requests WHERE setting_key=? AND base_version=?",s.key(),now.version());
    one.put("proposal",asked.isEmpty()?null:m("proposed",0L,"reason",asked.getFirst().get("reason"),"mine",a.id().equals(asked.getFirst().get("requestedBy")),"sendAgain",true));
   }
   out.add(one);
  }
  return m("settings",out,"canEdit",mayEdit(a)&&a.platformWide());
 }
 /** Saves one rule with a reason and its history (200), or asks to switch it off (202). A screen that shows an older version is refused. */
 public Reply change(Actor a,UUID cmd,String key,Change c){
  if(!mayEdit(a))a.require(Perm.CONFIG_MANAGE);
  a.requirePlatformWide();
  SettingSpec s=spec(key);
  String reason=c.reason()==null?"":c.reason().strip();
  if(c.expectedVersion()==null||c.expectedVersion()<0||reason.length()<5||reason.length()>300||reason.chars().anyMatch(x->x<32))throw new Violation("invalid_setting_value");
  long value;
  try{value=s.check(c.value());}catch(IllegalArgumentException e){throw new Violation("invalid_setting_value");}
  UUID settingId=UUID.nameUUIDFromBytes((a.cell()+"|"+a.facility()+"|"+key).getBytes(java.nio.charset.StandardCharsets.UTF_8));
  return db.command(a,cmd,"FACILITY_SETTING|"+key,c,()->{
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,39))::text","facility-settings|"+a.cell()+"|"+a.facility());
   Row now=row(db,s);
   if(now.version()!=c.expectedVersion())throw new Violation("stale_version");
   if(now.value()==1&&value!=1&&db.rows("SELECT 1 AS one FROM medicuria_fleet.second_person_off_requests WHERE setting_key=? AND base_version=? AND requested_by<>?",key,now.version(),a.id()).isEmpty()){
    if(db.jdbc.update("INSERT INTO medicuria_fleet.second_person_off_requests(cell_id,facility_id,setting_key,base_version,reason,requested_by) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING",
      a.cell(),a.facility(),key,now.version(),reason,a.id())!=1)throw new Violation("second_person_required");
    db.audit(a,cmd,"SETTING",settingId,"ASK_OFF",null,"WAITING",now.version()+1,m("key",key));
    return new Reply(202,viewOf(a));
   }
   String encoded=Long.toString(value);
   if(now.version()==0)db.jdbc.update("INSERT INTO medicuria_fleet.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES(?,?,?,?::jsonb,?)",a.cell(),a.facility(),key,encoded,a.id());
   else db.jdbc.update("UPDATE medicuria_fleet.facility_settings SET value=?::jsonb,version=version+1,updated_by=?,updated_at=clock_timestamp() WHERE setting_key=?",encoded,a.id(),key);
   db.jdbc.update("INSERT INTO medicuria_fleet.facility_setting_history(change_id,cell_id,facility_id,setting_key,version,previous_value,value,reason,actor_id,command_id) VALUES(?,?,?,?,?,?::jsonb,?::jsonb,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),key,now.version()+1,now.version()==0?null:Long.toString(now.value()),encoded,reason,a.id(),cmd);
   db.audit(a,cmd,"SETTING",settingId,"CHANGE",null,"IN_FORCE",now.version()+1,m("key",key));
   return new Reply(200,viewOf(a));
  });
 }
}
