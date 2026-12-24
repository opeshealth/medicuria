package org.medicuria.programmes;

import static org.medicuria.programmes.Db.m;

import java.nio.charset.StandardCharsets;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.programmes.Db.Reply;
import org.medicuria.programmes.Domain.*;

/** Exchange schedule, retry and time limits of one hospital. No row means the shipped default. Each change is audited and is in force at the next worker pass. */
@Service
public class FacilitySettings {
 record Spec(String key,String labelEn,String labelFr,long fallback,long min,long max){}
 static final List<Spec> SPECS=List.of(
  new Spec("send_interval_seconds","Seconds between automatic send passes","Secondes entre deux envois automatiques",30,5,3600),
  new Spec("feedback_interval_seconds","Seconds between checks for OHN feedback","Secondes entre deux lectures des retours OHN",300,30,86400),
  new Spec("reconcile_interval_hours","Hours between automatic reconciliations","Heures entre deux rapprochements automatiques",24,1,168),
  new Spec("retry_base_seconds","First wait after a failed send, in seconds","Première attente après un échec d'envoi, en secondes",30,5,3600),
  new Spec("retry_max_seconds","Longest wait between two attempts, in seconds","Attente maximale entre deux essais, en secondes",3600,60,86400),
  new Spec("max_attempts","Attempts before a message is quarantined","Essais avant la mise en quarantaine d'un message",12,1,100),
  new Spec("max_redrives","Approved resends of one quarantined message","Renvois approuvés d'un message en quarantaine",3,1,10),
  new Spec("request_timeout_ms","Time limit for one OHN request, in milliseconds","Délai maximal d'une requête OHN, en millisecondes",10000,1000,60000),
  new Spec("receipt_overdue_minutes","Minutes before a message without receipt is raised","Minutes avant le signalement d'un message sans accusé",60,5,10080),
  new Spec("circuit_failures","Failures in a row before sending pauses","Échecs consécutifs avant la pause des envois",5,1,50),
  new Spec("circuit_open_seconds","Length of the pause, in seconds","Durée de la pause, en secondes",300,10,3600),
  new Spec("health_id_link","OHN Health ID search, link and request (0 off, 1 on)","Recherche, liaison et demande d'identifiant de santé OHN (0 désactivé, 1 activé)",0,0,1),
  new Spec("uhc_registry_adapter","CSU national registry lookup (0 off, 1 on)","Recherche au registre national CSU (0 désactivé, 1 activé)",0,0,1),
  new Spec("uhc_authority_adapter","Enrolment authority decision lookup (0 off, 1 on)","Consultation des décisions de l'autorité d'adhésion (0 désactivé, 1 activé)",0,0,1),
  new Spec("uhc_eligibility_adapter","Payer eligibility check (0 off, 1 on)","Vérification de l'éligibilité auprès du payeur (0 désactivé, 1 activé)",0,0,1),
  new Spec("uhc_tariff_adapter","Payer package and tariff lookup (0 off, 1 on)","Consultation des forfaits et tarifs du payeur (0 désactivé, 1 activé)",0,0,1),
  new Spec("commodity_stale_minutes","Minutes after which a commodity balance read from pharmacy or general stores is shown as stale","Minutes après lesquelles un solde de produit lu dans la pharmacie ou les magasins généraux est signalé comme périmé",15,1,1440),
  new Spec("ageing_bucket_days","Days in each payer ageing band (four bands; the last is open)","Jours par tranche d'ancienneté des créances des payeurs (quatre tranches ; la dernière est ouverte)",30,7,120),
  new Spec("require_client_certificate","Require a client certificate before a real-data OHN connection is approved (0 off, 1 on)","Exiger un certificat client avant l'approbation d'une connexion OHN en données réelles (0 désactivé, 1 activé)",1,0,1),
  new Spec("certificate_warning_days","Days before the client certificate expires when the warning starts","Jours avant l'expiration du certificat client à partir desquels l'avertissement s'affiche",30,1,365),
  new Spec("certificate_notify","Send a message to the people who set up the OHN connection when its certificate is about to expire (0 off, 1 on)","Envoyer un message aux personnes qui ont configuré la connexion OHN lorsque son certificat arrive à expiration (0 désactivé, 1 activé)",1,0,1),
  new Spec("surveillance_weekly_threshold","Cases of one condition in a week that raise an alert on the surveillance board","Cas d'une même affection dans la semaine qui déclenchent une alerte sur le tableau de surveillance",5,1,10000),
  new Spec("surveillance_weekly_report_day","Day the weekly surveillance report is due (ISO day: 1 Monday to 7 Sunday)","Jour où le rapport hebdomadaire de surveillance est dû (jour ISO : 1 lundi à 7 dimanche)",1,1,7),
  new Spec("surveillance_zero_report_required","Require a zero report when a week has no case (0 off, 1 on)","Exiger un rapport zéro quand une semaine n'a aucun cas (0 désactivé, 1 activé)",1,0,1),
  new Spec("register_single_person_verify","Let the author also take a programme register step drawn for a second person (0 off, 1 on)","Permettre à l'auteur de prendre aussi une étape de registre de programme prévue pour une seconde personne (0 désactivé, 1 activé)",0,0,1),
  new Spec("estimate_scheme_share_percent","Share of a covered service's approved tariff paid by the scheme in a benefit estimate, in percent","Part du tarif approuvé d'un acte couvert payée par le régime dans une estimation, en pourcentage",80,0,100));
 public record Change(Long value,Long expectedVersion,String reason){}
 private final Db db;
 public FacilitySettings(Db db){this.db=db;}
 private static Spec spec(String key){return SPECS.stream().filter(s->s.key().equals(key)).findFirst().orElseThrow(()->new Violation("not_found"));}
 /** Values in force. Call inside a scoped transaction; row level security limits the rows to the facility. */
 static Map<String,Long> current(Db db){
  Map<String,Long> out=new HashMap<>();
  for(Spec s:SPECS)out.put(s.key(),s.fallback());
  db.jdbc.query("SELECT setting_key,(value#>>'{}')::bigint AS v FROM medicuria_programmes.facility_settings",rs->{out.replace(rs.getString(1),rs.getLong(2));});
  return out;
 }
 public Map<String,Object> view(Actor a){a.require(Perm.CONNECTION_READ);return db.scoped(a,()->viewOf(a));}
 /** Every setting with its value, version and default. */
 private Map<String,Object> viewOf(Actor a){
  Map<String,Long> versions=new HashMap<>();
  db.jdbc.query("SELECT setting_key,version FROM medicuria_programmes.facility_settings",rs->{versions.put(rs.getString(1),rs.getLong(2));});
  var now=current(db);
  List<Map<String,Object>> out=new ArrayList<>();
  for(Spec s:SPECS)out.add(m("key",s.key(),"type","INTEGER","labelEn",s.labelEn(),"labelFr",s.labelFr(),"value",now.get(s.key()),"default",s.fallback(),"min",s.min(),"max",s.max(),
   "locked",List.of(),"version",versions.getOrDefault(s.key(),0L)));
  return m("settings",out,"canEdit",a.has(Perm.SETTINGS_MANAGE));
 }
 /**
  * Changes one setting with a reason, its history row and its audit row. The lock lets one change of this hospital's settings run at a time. Refuses
  * a stale version.
  */
 public Reply change(Actor a,UUID cmd,String key,Change c){
  a.require(Perm.SETTINGS_MANAGE);
  Spec s=spec(key);
  if(c.value()==null||c.value()<s.min()||c.value()>s.max()||c.expectedVersion()==null||c.expectedVersion()<0)throw new Violation("invalid_setting_value");
  String reason=Domain.reason(c.reason());
  return db.command(a,cmd,"FACILITY_SETTING|"+key,c,()->{
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,39))::text","programme-settings|"+a.cell()+"|"+a.facility());
   var now=db.rows("SELECT value::text AS value,version FROM medicuria_programmes.facility_settings WHERE setting_key=?",key);
   long version=now.isEmpty()?0:((Number)now.getFirst().get("version")).longValue();
   if(version!=c.expectedVersion())throw new Violation("stale_version");
   var next=current(db);next.put(key,c.value());
   if(next.get("retry_base_seconds")>next.get("retry_max_seconds"))throw new Violation("invalid_setting_value");
   if(now.isEmpty())db.jdbc.update("INSERT INTO medicuria_programmes.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES(?,?,?,to_jsonb(?::bigint),?)",a.cell(),a.facility(),key,c.value(),a.id());
   else db.jdbc.update("UPDATE medicuria_programmes.facility_settings SET value=to_jsonb(?::bigint),version=version+1,updated_by=?,updated_at=clock_timestamp() WHERE setting_key=?",c.value(),a.id(),key);
   db.jdbc.update("INSERT INTO medicuria_programmes.facility_setting_history(change_id,cell_id,facility_id,setting_key,version,previous_value,value,reason,actor_id,command_id) VALUES(?,?,?,?,?,?::jsonb,to_jsonb(?::bigint),?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),key,version+1,now.isEmpty()?null:now.getFirst().get("value"),c.value(),reason,a.id(),cmd);
   db.audit(a,cmd,"SETTING",UUID.nameUUIDFromBytes((a.cell()+"|"+a.facility()+"|"+key).getBytes(StandardCharsets.UTF_8)),"CHANGED",null,"IN_FORCE",version+1,m("key",key));
   return new Reply(200,viewOf(a));
  });
 }
}
