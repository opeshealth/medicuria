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
 /** Written on each new row by the database (V109 stamp_single_person_decision), never by the service. */
 static final String DECISION_SECOND_PERSON="decision_second_person_required";
 /** Payment differences, the monthly close and payer prices (V110). It protects money: switching it off waits for another person. */
 static final String MONEY_SECOND_PERSON="money_second_person_required";
 /** What decides what leaves the hospital: connection, policies, switches, mappings, routes, resends, Health ID links, reports to the authority, adapters (V111). */
 static final String SHARING_SECOND_PERSON="sharing_second_person_required";
 /** A complaint is reviewed by another person than the one who recorded it (V111). */
 static final String GRIEVANCE_SECOND_PERSON="grievance_second_person_required";
 /** With 1 the author verifies their own entry of a programme register: going to 1 waits for another person. */
 static final String REGISTER_ALONE="register_single_person_verify";
 /** With 1 the registration desk (right programmes:healthid:read) reads the Health ID a patient already has. With 0 only the holders of programmes:identity:read do. */
 static final String RECEPTION_READS_HEALTH_ID="reception_reads_health_id";
 /** The value of a rule that lets one person do both steps; reaching it takes two people, here and in the database (V110 loose_setting_needs_two). */
 static final Map<String,Long> LOOSE=Map.of(MONEY_SECOND_PERSON,0L,DECISION_SECOND_PERSON,0L,REGISTER_ALONE,1L,SHARING_SECOND_PERSON,0L,GRIEVANCE_SECOND_PERSON,0L);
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
  new Spec(RECEPTION_READS_HEALTH_ID,"Reception sees the patient's Health ID","La réception voit l'identifiant santé du patient",1,0,1),
  new Spec("health_id_link","OHN Health ID search, link and request","Recherche, liaison et demande d'identifiant de santé OHN",0,0,1),
  new Spec("uhc_registry_adapter","CSU national registry lookup","Recherche au registre national CSU",0,0,1),
  new Spec("uhc_authority_adapter","Enrolment authority decision lookup","Consultation des décisions de l'autorité d'adhésion",0,0,1),
  new Spec("uhc_eligibility_adapter","Payer eligibility check","Vérification de l'éligibilité auprès du payeur",0,0,1),
  new Spec("uhc_tariff_adapter","Payer package and tariff lookup","Consultation des forfaits et tarifs du payeur",0,0,1),
  new Spec("commodity_stale_minutes","Minutes after which a commodity balance read from pharmacy or general stores is shown as stale","Minutes après lesquelles un solde de produit lu dans la pharmacie ou les magasins généraux est signalé comme périmé",15,1,1440),
  new Spec("ageing_bucket_days","Days in each payer ageing band (four bands; the last is open)","Jours par tranche d'ancienneté des créances des payeurs (quatre tranches ; la dernière est ouverte)",30,7,120),
  new Spec("require_client_certificate","Require a client certificate before a real-data OHN connection is approved","Exiger un certificat client avant l'approbation d'une connexion OHN en données réelles",1,0,1),
  new Spec("certificate_warning_days","Days before the client certificate expires when the warning starts","Jours avant l'expiration du certificat client à partir desquels l'avertissement s'affiche",30,1,365),
  new Spec("certificate_notify","Send a message to the people who set up the OHN connection when its certificate is about to expire","Envoyer un message aux personnes qui ont configuré la connexion OHN lorsque son certificat arrive à expiration",1,0,1),
  new Spec("surveillance_weekly_threshold","Cases of one condition in a week that raise an alert on the surveillance board","Cas d'une même affection dans la semaine qui déclenchent une alerte sur le tableau de surveillance",5,1,10000),
  new Spec("surveillance_weekly_report_day","Day the weekly surveillance report is due (1 = Monday, 2 = Tuesday, 3 = Wednesday, 4 = Thursday, 5 = Friday, 6 = Saturday, 7 = Sunday)","Jour où le rapport hebdomadaire de surveillance est dû (1 = lundi, 2 = mardi, 3 = mercredi, 4 = jeudi, 5 = vendredi, 6 = samedi, 7 = dimanche)",1,1,7),
  new Spec("surveillance_zero_report_required","Require a zero report when a week has no case","Exiger un rapport zéro quand une semaine n'a aucun cas",1,0,1),
  new Spec("register_single_person_verify","The author may also verify an entry of a programme register","L'auteur peut aussi vérifier une inscription d'un registre de programme",0,0,1),
  new Spec(DECISION_SECOND_PERSON,"A second person decides in the health programmes","Une seconde personne décide dans les programmes de santé",1,0,1),
  new Spec(MONEY_SECOND_PERSON,"A second person decides on the money of the health programmes","Une seconde personne décide pour l'argent des programmes de santé",1,0,1),
  new Spec(SHARING_SECOND_PERSON,"A second person decides what leaves the hospital","Une seconde personne décide de ce qui sort de l'hôpital",1,0,1),
  new Spec(GRIEVANCE_SECOND_PERSON,"A complaint is reviewed by another person than the one who recorded it","Une réclamation est examinée par une autre personne que celle qui l'a enregistrée",1,0,1),
  new Spec("estimate_scheme_share_percent","Share of a covered service's approved tariff paid by the scheme in a benefit estimate, in percent","Part du tarif approuvé d'un acte couvert payée par le régime dans une estimation, en pourcentage",80,0,100));
 public record Change(Long value,Long expectedVersion,String reason){}
 private final Db db;
 public FacilitySettings(Db db){this.db=db;}
 /** Refuses the author's own decision, unless the hospital allowed one person when the record was made (the value on the row, which the database also checks). */
 static void otherPerson(Actor a,Map<String,Object> row){otherPerson(a,row,"createdBy");}
 /** The same, where the first step is kept under another name (a proposal, not the making of the record). */
 static void otherPerson(Actor a,Map<String,Object> row,String firstStep){
  if(a.id().equals(row.get(firstStep))&&!Boolean.TRUE.equals(row.get("singlePersonAllowed")))throw new Violation("second_person_required");
 }
 /** A complaint has its own choice, kept beside the one of the other requests. */
 static void otherPersonOnRequest(Actor a,Map<String,Object> row){
  if(!"GRIEVANCE".equals(row.get("kind"))){otherPerson(a,row);return;}
  if(a.id().equals(row.get("createdBy"))&&!Boolean.TRUE.equals(row.get("grievanceSinglePersonAllowed")))throw new Violation("second_person_required");
 }
 /** What the audit record says of a decision; when the author decided alone (allowed by the setting) it says that too. */
 static Map<String,Object> decided(Actor a,Map<String,Object> row,Map<String,Object> detail){return decided(a,row,"createdBy",detail);}
 static Map<String,Object> decided(Actor a,Map<String,Object> row,String firstStep,Map<String,Object> detail){
  if(!a.id().equals(row.get(firstStep)))return detail;
  var out=new LinkedHashMap<>(detail);out.put("singlePerson",true);return out;
 }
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
  // A rule whose next change waits for a second person carries its open wish, or null, so the page says "asked" and not "saved".
  Map<Object,Map<String,Object>> open=new HashMap<>();
  for(var r:db.rows(OPEN))open.put(r.get("settingKey"),r);
  for(var one:out){
   Long loose=LOOSE.get(one.get("key"));var wish=open.get(one.get("key"));
   if(loose!=null&&(wish!=null||!loose.equals(one.get("value"))))one.put("proposal",wish==null?null:asked(a,wish));
  }
  return m("settings",out,"canEdit",a.has(Perm.SETTINGS_MANAGE));
 }
 private static final String OPEN="SELECT proposal_id,setting_key,value::text AS value,base_version,reason,status,proposed_by,proposed_at FROM medicuria_programmes.facility_setting_proposals WHERE status='PROPOSED' ";
 /** One open wish as the pages read it: who asked, why, the value in use and the one asked for. */
 private Map<String,Object> asked(Actor a,Map<String,Object> r){
  Spec s=spec((String)r.get("settingKey"));
  return m("proposalId",r.get("proposalId"),"key",s.key(),"labelEn",s.labelEn(),"labelFr",s.labelFr(),"value",current(db).get(s.key()),"proposed",Long.valueOf((String)r.get("value")),
   "baseVersion",r.get("baseVersion"),"reason",r.get("reason"),"status",r.get("status"),"proposedBy",r.get("proposedBy"),"proposedAt",r.get("proposedAt"),"mine",a.id().equals(r.get("proposedBy")));
 }
 /** The changes that wait for a second person. */
 public Map<String,Object> proposals(Actor a){
  a.require(Perm.CONNECTION_READ);
  return db.scoped(a,()->m("items",db.rows(OPEN+"ORDER BY proposed_at,proposal_id").stream().map(r->asked(a,r)).toList()));
 }
 public record ProposalDecision(Boolean approve,String note,UUID commandId){}
 /** Another person allows or refuses the loosening of a second-person rule. Allowed: the value is in force in the same transaction. A refusal says why. */
 public Reply decide(Actor a,UUID cmd,UUID id,ProposalDecision d){
  a.require(Perm.SETTINGS_MANAGE);
  if(d.approve()==null)throw new Violation("invalid_field",List.of("approve"));
  String note=d.approve()&&(d.note()==null||d.note().isBlank())?null:Domain.reason(d.note());
  return db.command(a,cmd,"FACILITY_SETTING_DECISION|"+id,d,()->{
   lock(a);
   var p=db.one("SELECT setting_key,value::text AS value,base_version,reason,status,proposed_by,version FROM medicuria_programmes.facility_setting_proposals WHERE proposal_id=? FOR UPDATE",id);
   if(!"PROPOSED".equals(p.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(p.get("proposedBy")))throw new Violation("second_person_required");
   String key=(String)p.get("settingKey"),to=d.approve()?"APPROVED":"REJECTED";long base=((Number)p.get("baseVersion")).longValue();
   db.jdbc.update("UPDATE medicuria_programmes.facility_setting_proposals SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE proposal_id=?",to,a.id(),note,id);
   db.audit(a,cmd,"SETTING_PROPOSAL",id,to,"PROPOSED",to,((Number)p.get("version")).longValue()+1,m("key",key));
   if(d.approve())write(a,cmd,key,Long.parseLong((String)p.get("value")),base,(String)p.get("reason"));
   return new Reply(200,viewOf(a));
  });
 }
 private void lock(Actor a){db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,39))::text","programme-settings|"+a.cell()+"|"+a.facility());}
 /**
  * Changes one setting with a reason, its history row and its audit row. The lock lets one change of this hospital's settings run at a time. Refuses
  * a stale version. Letting one person do both steps (LOOSE) is only asked for here: another person decides (decide above), and the database refuses it otherwise.
  */
 public Reply change(Actor a,UUID cmd,String key,Change c){
  a.require(Perm.SETTINGS_MANAGE);
  Spec s=spec(key);
  if(c.value()==null||c.value()<s.min()||c.value()>s.max()||c.expectedVersion()==null||c.expectedVersion()<0)throw new Violation("invalid_setting_value");
  String reason=Domain.reason(c.reason());
  return db.command(a,cmd,"FACILITY_SETTING|"+key,c,()->{
   lock(a);
   if(c.value().equals(LOOSE.get(key))&&!c.value().equals(current(db).get(key))){
    var held=db.rows("SELECT version FROM medicuria_programmes.facility_settings WHERE setting_key=?",key);
    if((held.isEmpty()?0:((Number)held.getFirst().get("version")).longValue())!=c.expectedVersion())throw new Violation("stale_version");
    if(!db.rows(OPEN+"AND setting_key=?",key).isEmpty())throw new Violation("request_pending");
    UUID id=UUID.randomUUID();
    db.jdbc.update("INSERT INTO medicuria_programmes.facility_setting_proposals(proposal_id,cell_id,facility_id,setting_key,value,base_version,reason,proposed_by) VALUES(?,?,?,?,to_jsonb(?::bigint),?,?,?)",
     id,a.cell(),a.facility(),key,c.value(),c.expectedVersion(),reason,a.id());
    db.audit(a,cmd,"SETTING_PROPOSAL",id,"PROPOSED",null,"PROPOSED",1,m("key",key));
    return new Reply(200,viewOf(a));
   }
   write(a,cmd,key,c.value(),c.expectedVersion(),reason);
   return new Reply(200,viewOf(a));
  });
 }
 /** Puts one value in force with its history and audit rows. Call inside the locked command. */
 private void write(Actor a,UUID cmd,String key,long value,long expected,String reason){
   var now=db.rows("SELECT value::text AS value,version FROM medicuria_programmes.facility_settings WHERE setting_key=?",key);
   long version=now.isEmpty()?0:((Number)now.getFirst().get("version")).longValue();
   if(version!=expected)throw new Violation("stale_version");
   var next=current(db);next.put(key,value);
   if(next.get("retry_base_seconds")>next.get("retry_max_seconds"))throw new Violation("invalid_setting_value");
   if(now.isEmpty())db.jdbc.update("INSERT INTO medicuria_programmes.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES(?,?,?,to_jsonb(?::bigint),?)",a.cell(),a.facility(),key,value,a.id());
   else db.jdbc.update("UPDATE medicuria_programmes.facility_settings SET value=to_jsonb(?::bigint),version=version+1,updated_by=?,updated_at=clock_timestamp() WHERE setting_key=?",value,a.id(),key);
   db.jdbc.update("INSERT INTO medicuria_programmes.facility_setting_history(change_id,cell_id,facility_id,setting_key,version,previous_value,value,reason,actor_id,command_id) VALUES(?,?,?,?,?,?::jsonb,to_jsonb(?::bigint),?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),key,version+1,now.isEmpty()?null:now.getFirst().get("value"),value,reason,a.id(),cmd);
   db.audit(a,cmd,"SETTING",UUID.nameUUIDFromBytes((a.cell()+"|"+a.facility()+"|"+key).getBytes(StandardCharsets.UTF_8)),"CHANGED",null,"IN_FORCE",version+1,m("key",key));
 }
}
