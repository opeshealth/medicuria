package org.medicuria.referrals;

import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.referrals.ReferralApplication.*;
import static org.medicuria.referrals.ReferralStore.*;

/**
 * The drawn referral registers of drawing 17 as recorded cases (V500). The drawn steps, their permissions, the second person and the reason
 * are read from register_transitions, the same table the database checks. Each write: verified-scope RLS transaction, idempotent command,
 * the step row, audit and outbox in one transaction. A step that reaches another hospital only writes an outbox row held for approval (nothing is sent).
 * Whether one person may take a second-person step is the hospital setting register_single_person_allowed (default: no), stamped on the step.
 */
@Component
public class ReferralRegisterStore{
 public record CreateRequest(String screen,Map<String,String> fields,UUID patientRef,Long amountMinor,String currency){}
 public record StepRequest(long expectedVersion,String step,String note){}
 private static final String S="medicuria_referral.";
 private final ReferralStore store;private final JdbcTemplate jdbc;private final JsonMapper json;private final boolean singlePersonAllowed;
 public ReferralRegisterStore(ReferralStore store,JdbcTemplate jdbc,JsonMapper json,
   @Value("${medicuria.referrals.register.single-person-allowed:false}")boolean singlePersonAllowed){
  this.store=store;this.jdbc=jdbc;this.json=json;this.singlePersonAllowed=singlePersonAllowed;
 }
 private static String screen(String s){if(s==null||!s.matches("[a-z]{3,24}"))throw new Problem("not_found");return s;}
 private String encode(Object x){return json.writeValueAsString(x);}
 @SuppressWarnings("unchecked") private Map<String,Object> decode(String x){return x==null?Map.of():json.readValue(x,Map.class);}
 private Map<String,Object> def(String screen){
  try{return jdbc.queryForMap("SELECT start_status,create_permission,required_fields::text AS required,amount_field,patient_field FROM "+S+"register_screens WHERE screen=?",screen);}
  catch(EmptyResultDataAccessException e){throw new Problem("not_found");}
 }
 /**
  * Runs a write once per idempotency key, in one transaction. A repeat of the same request gets the stored answer; the same key with other content is
  * refused.
  */
 private Reply command(Actor a,UUID key,String name,Object payload,Supplier<Reply> work){
  if(key==null)throw new Problem("idempotency_key_required");
  String digest=sha(name+"|"+encode(payload));
  return store.scoped(a,()->{
   jdbc.update("INSERT INTO "+S+"commands(cell_id,facility_id,actor_id,command_id,request_hash) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",a.cell(),a.facility(),a.id(),key,digest);
   var prior=jdbc.queryForMap("SELECT request_hash,response::text AS response,http_status FROM "+S+"commands WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",
    a.cell(),a.facility(),a.id(),key);
   if(!digest.equals(prior.get("request_hash")))throw new Problem("idempotency_collision");
   if(prior.get("http_status")!=null)return new Reply(((Number)prior.get("http_status")).intValue(),json.readValue((String)prior.get("response"),Object.class));
   Reply r=work.get();
   jdbc.update("UPDATE "+S+"commands SET response=?::jsonb,http_status=? WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    encode(r.body()),r.status(),a.cell(),a.facility(),a.id(),key);
   return r;
  });
 }
 /**
  * Writes the audit row and the outbox row of one step. A step that would send a message outside the hospital is only marked as held; nothing is
  * transmitted.
  */
 private void event(Actor a,UUID key,UUID id,String screen,String action,String status,long version,boolean outward){
  UUID ev=UUID.randomUUID();
  jdbc.update("INSERT INTO "+S+"audit_events(id,cell_id,facility_id,aggregate_id,action,version,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?)",
   ev,a.cell(),a.facility(),id,("register."+screen+"."+action),version,a.id(),key);
  Map<String,Object> p=new LinkedHashMap<>();p.put("id",id.toString());p.put("screen",screen);p.put("step",action);p.put("status",status);p.put("version",version);
  if(outward){p.put("held",true);p.put("transmit",false);p.put("reason","outward_message_needs_approval");}
  jdbc.update("INSERT INTO "+S+"outbox(id,cell_id,facility_id,aggregate_id,event_type,payload) VALUES(?,?,?,?,?,?::jsonb)",
   ev,a.cell(),a.facility(),id,outward?"m16.register.outward_held":"m16.register."+action,encode(p));
 }
 private static final String COLS="id::text AS id,screen,status,fields::text AS fields,patient_ref::text AS patient_ref,payer_id::text AS payer_id,"+
  "amount_minor,currency,version,source_case::text AS source_case,source_referral::text AS source_referral,created_by::text AS created_by,last_actor::text AS last_actor,created_at,updated_at,"+
  // A departure handover shows whether its ambulance was asked for (V564); any other record has none.
  "(SELECT h.state FROM "+S+"register_handoffs h WHERE h.cell_id=register_cases.cell_id AND h.facility_id=register_cases.facility_id AND h.case_id=register_cases.id) AS transport_state";
 /** With its zone: a time without one reads an hour wrong in Douala. */
 private static String moment(Object at){return at instanceof java.sql.Timestamp t?t.toInstant().toString():String.valueOf(at);}
 private Map<String,Object> shape(Map<String,Object> r){
  Map<String,Object> m=new LinkedHashMap<>(r);m.put("fields",decode((String)r.get("fields")));m.put("source","REGISTER");
  m.put("created_at",moment(r.get("created_at")));m.put("updated_at",moment(r.get("updated_at")));return m;
 }
 public List<Map<String,Object>> list(Actor a,String screen,int limit){
  a.require("m16:read");String sc=screen(screen);int l=Math.max(1,Math.min(limit,100));
  // A referral form that waits says whether a consent is still missing, so the page can warn before it is signed or sent.
  String missing="rprep".equals(sc)?",status IN('NEW','PENDING') AND fields->>'f5' IS DISTINCT FROM 'Emergency' AND "+S+"form_consent(cell_id,facility_id,patient_ref,COALESCE(fields->>'f1',''),'"+a.id()+"'::uuid) IS NULL AS consent_missing":"";
  return store.scoped(a,()->jdbc.queryForList("SELECT "+COLS+missing+" FROM "+S+"register_cases WHERE cell_id=? AND facility_id=? AND screen=? ORDER BY updated_at DESC LIMIT ?",
   a.cell(),a.facility(),sc,l).stream().map(this::shape).toList());
 }
 public List<Map<String,Object>> steps(Actor a,UUID id){
  a.require("m16:read");
  return store.scoped(a,()->jdbc.queryForList("SELECT step,from_status,to_status,actor_id::text AS actor_id,note,second_person,version,occurred_at::text AS occurred_at FROM "+S+
   "register_steps WHERE cell_id=? AND facility_id=? AND case_id=? ORDER BY version",a.cell(),a.facility(),id));
 }
 private static final java.util.regex.Pattern NUMBER=java.util.regex.Pattern.compile("\\b([0-9a-fA-F]{8})(?:-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})?\\b");
 private static String number(String typed){var m=NUMBER.matcher(typed==null?"":typed);return m.find()?m.group(1).toLowerCase(Locale.ROOT):null;}
 private static String shortId(UUID id){return id.toString().substring(0,8).toUpperCase(Locale.ROOT);}
 /** A key of its own for a record that a step makes on the next page, so a retry of the step never makes a second one. */
 private static UUID derived(UUID key,String what){return UUID.nameUUIDFromBytes((key+"|"+what).getBytes(java.nio.charset.StandardCharsets.UTF_8));}
 /** A record that a step makes on the next person's page, joined to the one it follows; its audit and outbox rows are in the same transaction. */
 private void follow(Actor a,UUID key,String screen,Map<String,String> f,Object patient,UUID source){
  UUID id=UUID.randomUUID(),k=derived(key,screen);String start=(String)def(screen).get("start_status");
  jdbc.update("INSERT INTO "+S+"register_cases(id,cell_id,facility_id,screen,status,fields,patient_ref,created_by,command_id,last_actor,source_case) VALUES(?,?,?,?,?,?::jsonb,?,?,?,?,?)",
   id,a.cell(),a.facility(),screen,start,encode(f),patient,a.id(),k,a.id(),source);
  event(a,k,id,screen,"created",start,1,false);
 }
 /**
  * A referral form that was sent appears on the Referral worklist and waits on Acceptance for the other hospital's answer. Only what the form
  * says is copied: the urgency is written only when the disclosure basis is Emergency; the receiving person and place come with the answer.
  */
 private void sent(Actor a,UUID key,UUID id,Map<String,Object> c){
  Map<String,Object> f=decode(String.valueOf(c.get("fields")));
  String to=String.valueOf(f.getOrDefault("f1",""));
  Map<String,String> w=new TreeMap<>();
  w.put("f0",String.valueOf(f.getOrDefault("f0","")));w.put("f1","Outgoing");w.put("f2",to);
  if("Emergency".equals(f.get("f5")))w.put("f3","Emergency");
  follow(a,key,"rworklist",w,c.get("patient_ref"),id);
  follow(a,key,"raccept",new TreeMap<>(Map.of("f0",(shortId(id)+" "+to).strip())),c.get("patient_ref"),id);
 }
 /**
  * The patient's valid consent for the hospital a drawn referral form names (V570, form_consent), kept with the form. Without one the form still goes: the page
  * says so before. It is refused only where the hospital chose that (referral_form_consent_required, off by default). A form whose disclosure basis is
  * Emergency is never asked for one. The database asks for the same.
  */
 private UUID consentOf(Actor a,Map<String,Object> c){
  Map<String,Object> f=decode(String.valueOf(c.get("fields")));
  if("Emergency".equals(f.get("f5")))return null;
  boolean refuse=yesNoNow(a,FORM_CONSENT_KEY,false);UUID patient=(UUID)c.get("patient_ref");
  UUID id=patient==null?null:jdbc.queryForObject("SELECT "+S+"form_consent(?,?,?,?,?)",UUID.class,a.cell(),a.facility(),patient,String.valueOf(f.getOrDefault("f1","")),a.id());
  if(id!=null)try{
   UUID to=jdbc.queryForObject("SELECT recipient_facility FROM "+S+"authority_proofs WHERE cell_id=? AND facility_id=? AND proof_id=?",UUID.class,a.cell(),a.facility(),id);
   store.proof(a,id,patient,to,null,"PATIENT_CONSENT"); // locked and checked again, as on an ordinary referral
   return id;
  }catch(Problem withdrawn){/* withdrawn a moment ago: the same as none */}
  if(refuse)throw new Problem("form_consent_missing");
  return null;
 }
 /** A departure handover asks the transport desk for a vehicle (setting handover_requests_transport). Only what the form says is handed over. */
 private void requestTransport(Actor a,UUID id,Map<String,String> f,UUID patient){
  if(!yesNoNow(a,TRANSPORT_KEY,transportSeed))return;
  Map<String,String> t=new TreeMap<>();
  t.put("f1","This hospital / Cet h\u00f4pital");t.put("f2",f.get("f4"));
  String needs="Transport: "+f.get("f1")+"\nRisks / Risques: "+f.get("f2")+(f.get("f3")==null?"":"\nResults awaited / R\u00e9sultats attendus: "+f.get("f3"));
  t.put("f3",needs.length()>2000?needs.substring(0,2000):needs);
  t.put("f4","As soon as possible / D\u00e8s que possible");t.put("f5","Referrals / R\u00e9f\u00e9rences "+shortId(id));
  Map<String,Object> p=new LinkedHashMap<>();p.put("screen","trequest");p.put("fields",t);p.put("patientRef",patient==null?null:patient.toString());
  jdbc.update("INSERT INTO "+S+"register_handoffs(id,cell_id,facility_id,case_id,target,payload) VALUES(?,?,?,?,'TRANSPORT_REQUEST',?::jsonb)",UUID.randomUUID(),a.cell(),a.facility(),id,encode(p));
 }
 /**
  * Opens a record on one of the drawn registers. The register's definition in the database decides the right needed, the required fields and the first
  * status. A handover record may also ask for transport.
  */
 public Reply create(Actor a,UUID key,CreateRequest r){
  if(r==null||r.fields()==null)throw new Problem("invalid_request");
  String sc=screen(r.screen());
  Map<String,String> f=new TreeMap<>();
  for(var e:r.fields().entrySet()){
   String k=e.getKey(),v=e.getValue()==null?"":e.getValue().strip();
   if(k==null||!k.matches("f[0-9]")||v.length()>2000||v.chars().anyMatch(c->c<32&&c!='\n'&&c!='\t'))throw new Problem("invalid_field");
   if(!v.isEmpty())f.put(k,v);
  }
  if(r.amountMinor()!=null&&(r.amountMinor()<0||r.currency()==null||!r.currency().matches("[A-Z]{3}")))throw new Problem("invalid_amount");
  return command(a,key,"register.create",r,()->{
   var d=def(sc);
   a.require((String)d.get("create_permission"));
   String req=String.valueOf(d.get("required"));
   for(String k:req.replaceAll("[{}]","").split(","))if(!k.isBlank()&&!f.containsKey(k.strip()))throw new Problem("field_required_"+k.strip());
   String amountField=(String)d.get("amount_field");
   if(amountField!=null&&f.containsKey(amountField)&&r.amountMinor()==null)throw new Problem("invalid_amount");
   UUID payer=null;
   UUID id=UUID.randomUUID();String start=(String)d.get("start_status");
   // Acceptance and Follow-up name a referral by its number: join the record to it, and take the patient from it. Exactly one match, or none.
   UUID sourceCase=null,sourceReferral=null,patient=r.patientRef();
   String no=Set.of("raccept","rfollow").contains(sc)?number(f.get("f0")):null;
   if(no!=null){
    var form=jdbc.queryForList("SELECT id,patient_ref FROM "+S+"register_cases WHERE cell_id=? AND facility_id=? AND screen='rprep' AND left(id::text,8)=? LIMIT 2",a.cell(),a.facility(),no);
    if(form.size()==1){sourceCase=(UUID)form.getFirst().get("id");if(patient==null)patient=(UUID)form.getFirst().get("patient_ref");}
    // Referrals another hospital sent here are readable through the received_read policy (V100) once they were sent.
    var in="raccept".equals(sc)?jdbc.queryForList("SELECT id,patient_ref FROM "+S+"referrals WHERE cell_id=? AND recipient_facility=? AND facility_id<>? AND status='SENT' AND left(id::text,8)=? LIMIT 2",
     a.cell(),a.facility(),a.facility(),no):List.<Map<String,Object>>of();
    if(sourceCase==null&&in.size()==1){sourceReferral=(UUID)in.getFirst().get("id");if(patient==null)patient=(UUID)in.getFirst().get("patient_ref");}
   }
   jdbc.update("INSERT INTO "+S+"register_cases(id,cell_id,facility_id,screen,status,fields,patient_ref,payer_id,amount_minor,currency,created_by,command_id,last_actor,source_case,source_referral) "+
    "VALUES(?,?,?,?,?,?::jsonb,?,?,?,?,?,?,?,?,?)",id,a.cell(),a.facility(),sc,start,encode(f),patient,payer,r.amountMinor(),r.amountMinor()==null?null:r.currency(),a.id(),key,a.id(),sourceCase,sourceReferral);
   event(a,key,id,sc,"created",start,1,false);
   if("rhandover".equals(sc))requestTransport(a,id,f,patient);
   return new Reply(201,shape(jdbc.queryForMap("SELECT "+COLS+" FROM "+S+"register_cases WHERE cell_id=? AND facility_id=? AND id=?",a.cell(),a.facility(),id)));
  });
 }
 /**
  * Moves a record to its next status. The transition table decides what is allowed, the right needed, whether a reason is needed and whether a second
  * person must act. The single-person setting in force is stamped on the step row, so the database can check the same rule.
  */
 public Reply step(Actor a,UUID key,UUID id,StepRequest r){
  if(r==null||r.step()==null||!r.step().matches("a[0-9]"))throw new Problem("invalid_transition");
  String note=r.note()==null||r.note().isBlank()?null:r.note().strip();
  if(note!=null&&(note.length()>500||note.chars().anyMatch(c->c<32&&c!='\n')))throw new Problem("invalid_reason");
  return command(a,key,"register.step",Map.of("id",id.toString(),"v",r.expectedVersion(),"s",r.step(),"n",note==null?"":note),()->{
   Map<String,Object> c;
   try{c=jdbc.queryForMap("SELECT * FROM "+S+"register_cases WHERE cell_id=? AND facility_id=? AND id=? FOR UPDATE",a.cell(),a.facility(),id);}
   catch(EmptyResultDataAccessException e){throw new Problem("not_found");}
   if(((Number)c.get("version")).longValue()!=r.expectedVersion())throw new Problem("stale_version");
   String sc=(String)c.get("screen"),from=(String)c.get("status");
   var t=jdbc.queryForList("SELECT to_status,second_person,reason_required,outward,permission FROM "+S+"register_transitions WHERE screen=? AND step=? AND from_status=?",sc,r.step(),from);
   if(t.isEmpty())throw new Problem("invalid_transition");
   var tr=t.getFirst();
   String needed=(String)tr.get("permission");
   // Same rule as on the hospital's own referrals (ReferralStore.act): the doctor signs their own form, unless the hospital asks for a second person.
   boolean signsOwn="rprep".equals(sc)&&"m16:authorize".equals(needed)&&a.id().equals(c.get("created_by"))&&a.permissions().containsAll(Set.of("m16:create","m16:send"))&&!store.secondPersonNow(a);
   if(!signsOwn)a.require(needed);
   store.requireDoctorRight(a,(String)tr.get("permission")); // the doctor's escalate/answer/close rights are a hospital setting (owner 21 Dec)
   boolean second=Boolean.TRUE.equals(tr.get("second_person"));
   if(Boolean.TRUE.equals(tr.get("reason_required"))&&note==null)throw new Problem("reason_required");
   UUID creator=(UUID)c.get("created_by"),previous=(UUID)c.get("last_actor");
   boolean single=singlePersonNow(a);
   // referral_second_person, as on an ordinary referral: the author does not sign, and whoever signed does not send. The database stamps and checks the same (V571).
   boolean signs="rprep".equals(sc)&&"a0".equals(r.step()),sends="rprep".equals(sc)&&"a1".equals(r.step());
   boolean own=second&&!single&&(a.id().equals(creator)||a.id().equals(previous));
   if(own||(signs&&a.id().equals(creator)||sends&&a.id().equals(previous))&&store.secondPersonNow(a))throw new Problem("independent_checker_required");
   String to=(String)tr.get("to_status");long v=r.expectedVersion()+1;
   UUID consent="rprep".equals(sc)&&Set.of("PENDING","SENT").contains(to)?consentOf(a,c):null;
   jdbc.update("UPDATE "+S+"register_cases SET status=?,version=?,last_actor=?,consent_proof_id=?::uuid,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",
    to,v,a.id(),consent,a.cell(),a.facility(),id);
   jdbc.update("INSERT INTO "+S+"register_steps(id,cell_id,facility_id,case_id,screen,step,from_status,to_status,actor_id,case_creator,previous_actor,second_person,single_person_allowed,note,version) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),id,sc,r.step(),from,to,a.id(),creator,previous,second,single,note,v);
   event(a,key,id,sc,r.step(),to,v,Boolean.TRUE.equals(tr.get("outward")));
   if("rprep".equals(sc)&&"SENT".equals(to))sent(a,key,id,c);
   // The answer about a referral received from another hospital goes back to it, in the same transaction.
   if("raccept".equals(sc)&&c.get("source_referral")!=null){
    Map<String,Object> f=decode(String.valueOf(c.get("fields")));
    store.answerReceived(a,key,(UUID)c.get("source_referral"),"OK".equals(to),"OK".equals(to)
     ?"Receiving person / Receveur: "+f.getOrDefault("f1","")+"\nBed or slot / Place: "+f.getOrDefault("f2",""):note);
   }
   return new Reply(200,shape(jdbc.queryForMap("SELECT "+COLS+" FROM "+S+"register_cases WHERE cell_id=? AND facility_id=? AND id=?",a.cell(),a.facility(),id)));
  });
 }

 // ---------------------------------------------------------------- setting register_single_person_allowed (V501), two-person change
 public record SettingProposal(Boolean value,String reason,String key,Integer number){}
 /** Drawing 17: the number setting of this service (urgent_referral_answer_hours), registered in registers/facility-settings.d/drawn-registers-17.json. */
 static final String NUMBER_KEY="urgent_referral_answer_hours";static final int NUMBER_MAX=168;
 @Value("${medicuria.referrals.register.urgent-answer-hours:2}") int numberSeed=2;
 /** The number of a setting: its limits and the value used until a change is approved. */
 private record NumberRule(int max,int seed){}
 /** "Answer wanted in" of a new referral: the three choices offered, in days (V570). */
 static final List<String> REPLY_KEYS=List.of("referral_reply_days_1","referral_reply_days_2","referral_reply_days_3");
 private NumberRule rule(String settingKey){
  if(NUMBER_KEY.equals(settingKey))return new NumberRule(NUMBER_MAX,numberSeed);
  int i=settingKey==null?-1:REPLY_KEYS.indexOf(settingKey);
  return i<0?null:new NumberRule(90,List.of(1,3,7).get(i));
 }
 /** The number in force: the newest approved change, else the deployment seed. */
 int numberNow(Actor a){return numberNow(a,NUMBER_KEY);}
 private int numberNow(Actor a,String settingKey){
  var r=jdbc.queryForList("SELECT int_value FROM "+S+"register_setting_changes WHERE cell_id=? AND facility_id=? AND setting_key=? AND status='APPROVED' "+
   "ORDER BY decided_at DESC LIMIT 1",a.cell(),a.facility(),settingKey);
  return r.isEmpty()?rule(settingKey).seed():((Number)r.getFirst().get("int_value")).intValue();
 }
 public record SettingDecision(Boolean approve,String note){}
 /** "Print letter on each row" of the doctor's referral lists (V563). The drawing prints the letter from the open referral, so the default is off. */
 static final String LETTER_KEY="referral_letter_on_each_row";
 @Value("${medicuria.referrals.letter-on-each-row:false}") boolean letterSeed=false;
 /** V564: a departure handover asks the transport desk for a vehicle. On by default; the transport desk can cancel a request that is not needed. */
 static final String TRANSPORT_KEY="handover_requests_transport";
 @Value("${medicuria.referrals.handover-requests-transport:true}") boolean transportSeed=true;
 /** V570: a second person approves a change of these settings. On by default; switching it off is itself approved by a second person. */
 static final String CHANGE_KEY="referral_settings_second_person";
 /** V570: refuses the drawn referral form without a recorded consent. Off by default: the page warns and the form goes. */
 static final String FORM_CONSENT_KEY="referral_form_consent_required";
 private static final Set<String> YES_NO_KEYS=Set.of("register_single_person_allowed",LETTER_KEY,TRANSPORT_KEY,ReferralStore.DOCTOR_RIGHTS_KEY,ReferralStore.SECOND_PERSON_KEY,ReferralStore.CONSENT_KEY,CHANGE_KEY,FORM_CONSENT_KEY,ReferralStore.ESCALATION_KEY);
 private boolean changeNeedsSecond(Actor a){return Boolean.TRUE.equals(jdbc.queryForObject("SELECT "+S+"referral_settings_need_second(?,?)",Boolean.class,a.cell(),a.facility()));}
 /** The value in force: the newest approved change, else the deployment seed. Call inside the scoped transaction that uses it. */
 private boolean singlePersonNow(Actor a){return yesNoNow(a,"register_single_person_allowed",singlePersonAllowed);}
 /** A yes/no setting in force: the newest approved change, else the seed given. */
 private boolean yesNoNow(Actor a,String settingKey,boolean seed){
  var r=jdbc.queryForList("SELECT value FROM "+S+"register_setting_changes WHERE cell_id=? AND facility_id=? AND setting_key=? AND status='APPROVED' "+
   "ORDER BY decided_at DESC LIMIT 1",a.cell(),a.facility(),settingKey);
  return r.isEmpty()?seed:Boolean.TRUE.equals(r.getFirst().get("value"));
 }
 private Map<String,Object> reply(Actor a,int i){return Map.of("key",REPLY_KEYS.get(i),"value",numberNow(a,REPLY_KEYS.get(i)),"max",90);}
 /** The register settings in force, 20 change proposals (those still open first, then the newest) and whether the caller may change them. Needs m16:read. */
 public Map<String,Object> settings(Actor a){
  // Whoever may change these settings reads them without m16:read, which opens the referred patients.
  if(!a.permissions().contains("m16:evidence_configure"))a.require("m16:read");
  return store.scoped(a,()->{
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("key","register_single_person_allowed");m.put("value",singlePersonNow(a));
   m.put("settings",List.<Map<String,Object>>of(Map.of("key","register_single_person_allowed","value",singlePersonNow(a)),Map.of("key",NUMBER_KEY,"value",numberNow(a),"max",NUMBER_MAX),Map.of("key",LETTER_KEY,"value",yesNoNow(a,LETTER_KEY,letterSeed)),Map.of("key",TRANSPORT_KEY,"value",yesNoNow(a,TRANSPORT_KEY,transportSeed)),Map.of("key",ReferralStore.DOCTOR_RIGHTS_KEY,"value",yesNoNow(a,ReferralStore.DOCTOR_RIGHTS_KEY,store.doctorRightsSeed)),Map.of("key",ReferralStore.SECOND_PERSON_KEY,"value",yesNoNow(a,ReferralStore.SECOND_PERSON_KEY,false)),
   Map.of("key",ReferralStore.CONSENT_KEY,"value",yesNoNow(a,ReferralStore.CONSENT_KEY,false)),Map.of("key",CHANGE_KEY,"value",changeNeedsSecond(a)),
   Map.of("key",FORM_CONSENT_KEY,"value",yesNoNow(a,FORM_CONSENT_KEY,false)),Map.of("key",ReferralStore.ESCALATION_KEY,"value",yesNoNow(a,ReferralStore.ESCALATION_KEY,true)),
   reply(a,0),reply(a,1),reply(a,2)));
   m.put("changesNeedSecond",changeNeedsSecond(a));m.put("canEdit",a.permissions().contains("m16:evidence_configure"));
   // The referral form asks for the list of issued consents only when this person may read it.
   m.put("mayReadProofs",a.permissions().contains("m16:evidence_request")||a.permissions().contains("m16:evidence_issue"));
   // The same question ReferralStore.requireDoctorRight asks, so the page does not offer a doctor the steps the hospital leaves to the referral office.
   m.put("mayEscalateAnswerClose",!a.permissions().contains("m16:create")||a.permissions().contains("m16:authorize")||yesNoNow(a,ReferralStore.DOCTOR_RIGHTS_KEY,store.doctorRightsSeed));
   m.put("proposals",jdbc.queryForList("SELECT id::text AS \"proposalId\",setting_key AS \"key\",value,int_value AS \"number\",reason,proposed_by::text AS \"proposedBy\",proposed_at::text AS \"proposedAt\",status,"+
    "decided_by::text AS \"decidedBy\",decision_note AS \"decisionNote\" FROM "+S+"register_setting_changes WHERE cell_id=? AND facility_id=? ORDER BY (status='PROPOSED') DESC,proposed_at DESC LIMIT 20",a.cell(),a.facility()));
   return m;
  });
 }
 /** Proposes a new value for a register setting, with a reason. Needs m16:evidence_configure. Nothing changes until another person approves it, unless the hospital lets one person change these settings: then it is in force at once. */
 public Reply proposeSetting(Actor a,UUID key,SettingProposal p){
  NumberRule number=p==null?null:rule(p.key());boolean num=number!=null;
  if(p==null||(p.key()!=null&&!num&&!YES_NO_KEYS.contains(p.key())))throw new Problem("invalid_request");
  if(num?(p.number()==null||p.number()<1||p.number()>number.max()):p.value()==null)throw new Problem("invalid_request");
  String why=p.reason()==null?"":p.reason().strip();
  if(why.length()<3||why.length()>500)throw new Problem("reason_required");
  return command(a,key,"register.setting.propose",p,()->{
   a.require("m16:evidence_configure");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO "+S+"register_setting_changes(id,cell_id,facility_id,setting_key,value,int_value,reason,proposed_by,command_id) VALUES(?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),p.key()==null?"register_single_person_allowed":p.key(),num?null:p.value(),num?p.number():null,why,a.id(),key);
   event(a,key,id,"settings","proposed","PROPOSED",1,false);
   if(changeNeedsSecond(a))return new Reply(201,Map.of("proposalId",id.toString(),"status","PROPOSED"));
   jdbc.update("UPDATE "+S+"register_setting_changes SET status='APPROVED',decided_by=?,decided_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",a.id(),a.cell(),a.facility(),id);
   event(a,derived(key,"approved"),id,"settings","approved","APPROVED",2,false);
   return new Reply(201,Map.of("proposalId",id.toString(),"status","APPROVED"));
  });
 }
 /** Approves or rejects a proposed setting. Needs m16:evidence_configure and another person than the one who proposed it, while the hospital asks for a second person; a rejection needs a reason. */
 public Reply decideSetting(Actor a,UUID key,UUID proposal,SettingDecision d){
  if(d==null||d.approve()==null)throw new Problem("invalid_request");
  String note=d.note()==null||d.note().isBlank()?null:d.note().strip();
  if(!d.approve()&&(note==null||note.length()<3))throw new Problem("reason_required");
  if(note!=null&&note.length()>500)throw new Problem("reason_required");
  return command(a,key,"register.setting.decide",Map.of("p",proposal.toString(),"a",d.approve(),"n",note==null?"":note),()->{
   a.require("m16:evidence_configure");
   var r=jdbc.queryForList("SELECT proposed_by,status FROM "+S+"register_setting_changes WHERE cell_id=? AND facility_id=? AND id=? FOR UPDATE",a.cell(),a.facility(),proposal);
   if(r.isEmpty())throw new Problem("not_found");
   if(!"PROPOSED".equals(r.getFirst().get("status")))throw new Problem("invalid_transition");
   if(a.id().equals(r.getFirst().get("proposed_by"))&&changeNeedsSecond(a))throw new Problem("independent_checker_required");
   String to=d.approve()?"APPROVED":"REJECTED";
   jdbc.update("UPDATE "+S+"register_setting_changes SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=? WHERE cell_id=? AND facility_id=? AND id=?",
    to,a.id(),note,a.cell(),a.facility(),proposal);
   event(a,key,proposal,"settings",d.approve()?"approved":"rejected",to,2,false);
   return new Reply(200,Map.of("proposalId",proposal.toString(),"status",to));
  });
 }

 // ---------------------------------------------------------------- receiving hospitals (V568)
 /** One receiving hospital. hospitalId: only for a new entry of a hospital that runs Medicuria itself; expectedVersion, active and onMedicuria (V569, left out: unchanged): only to change one. */
 public record Hospital(UUID hospitalId,String name,String town,String phone,Boolean active,Long expectedVersion,Boolean onMedicuria){
  public Hospital(UUID hospitalId,String name,String town,String phone,Boolean active,Long expectedVersion){this(hospitalId,name,town,phone,active,expectedVersion,null);}
 }
 private static String line(String v,int min,int max,String allowed){
  String s=v==null?"":v.strip().replaceAll(" {2,}"," ");
  if(s.length()<min||s.length()>max||!s.matches(allowed))throw new Problem("invalid_request");
  return s;
 }
 private static final String LINE="[^\\p{Cntrl}<>]*",PHONE="[0-9+() ./-]*";
 private static final String HOSPITAL="hospital_id::text AS \"hospitalId\",name,town,phone,active,version,NOT "+S+"hospital_is_outside(cell_id,facility_id,hospital_id) AS \"onMedicuria\"";
 public List<Map<String,Object>> hospitals(Actor a){
  a.require("m16:read");
  return store.scoped(a,()->jdbc.queryForList("SELECT "+HOSPITAL+" FROM "+S+"receiving_hospitals WHERE cell_id=? AND facility_id=? ORDER BY active DESC,lower(name),lower(town) LIMIT 1000",a.cell(),a.facility()));
 }
 /** Whoever refers a patient may name a hospital. The same name and town again answers the entry there is, so a hospital is listed once. */
 public Reply addHospital(Actor a,UUID key,Hospital h){
  if(h==null||h.active()!=null||h.expectedVersion()!=null||h.onMedicuria()!=null)throw new Problem("invalid_request");
  String name=line(h.name(),2,160,LINE),town=line(h.town(),0,80,LINE),phone=line(h.phone(),0,40,PHONE);
  return command(a,key,"register.hospital.add",h,()->{
   if(!a.permissions().contains("m16:evidence_configure"))a.require("m16:create");
   if(a.facility().equals(h.hospitalId()))throw new Problem("invalid_request");
   UUID id=h.hospitalId()!=null?h.hospitalId():UUID.randomUUID();
   int made=jdbc.update("INSERT INTO "+S+"receiving_hospitals(cell_id,facility_id,hospital_id,name,town,phone,on_medicuria,created_by,updated_by) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
    a.cell(),a.facility(),id,name,town,phone,h.hospitalId()!=null,a.id(),a.id());
   var row=jdbc.queryForList("SELECT "+HOSPITAL+" FROM "+S+"receiving_hospitals WHERE cell_id=? AND facility_id=? AND (hospital_id=? OR lower(name)=lower(?) AND lower(town)=lower(?)) ORDER BY (hospital_id=?) DESC LIMIT 1",
    a.cell(),a.facility(),id,name,town,id).getFirst();
   if(made==1)event(a,key,id,"hospital","added","ACTIVE",1,false);
   return new Reply(made==1?201:200,row);
  });
 }
 /** The administrator corrects, completes, hides or shows an entry. */
 public Reply changeHospital(Actor a,UUID key,UUID id,Hospital h){
  if(id==null||h==null||h.hospitalId()!=null||h.active()==null||h.expectedVersion()==null)throw new Problem("invalid_request");
  String name=line(h.name(),2,160,LINE),town=line(h.town(),0,80,LINE),phone=line(h.phone(),0,40,PHONE);
  return command(a,key,"register.hospital.change",Map.of("id",id.toString(),"h",h),()->{
   a.require("m16:evidence_configure");
   var r=jdbc.queryForList("SELECT version FROM "+S+"receiving_hospitals WHERE cell_id=? AND facility_id=? AND hospital_id=? FOR UPDATE",a.cell(),a.facility(),id);
   if(r.isEmpty())throw new Problem("not_found");
   long v=((Number)r.getFirst().get("version")).longValue();
   if(v!=h.expectedVersion())throw new Problem("stale_version");
   if(!jdbc.queryForList("SELECT 1 FROM "+S+"receiving_hospitals WHERE cell_id=? AND facility_id=? AND hospital_id<>? AND lower(name)=lower(?) AND lower(town)=lower(?)",a.cell(),a.facility(),id,name,town).isEmpty())throw new Problem("invalid_request");
   jdbc.update("UPDATE "+S+"receiving_hospitals SET name=?,town=?,phone=?,active=?,on_medicuria=COALESCE(?,on_medicuria),version=version+1,updated_by=?,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND hospital_id=?",
    name,town,phone,h.active(),h.onMedicuria(),a.id(),a.cell(),a.facility(),id);
   event(a,key,id,"hospital","changed",h.active()?"ACTIVE":"HIDDEN",v+1,false);
   return new Reply(200,jdbc.queryForMap("SELECT "+HOSPITAL+" FROM "+S+"receiving_hospitals WHERE cell_id=? AND facility_id=? AND hospital_id=?",a.cell(),a.facility(),id));
  });
 }

 // ---------------------------------------------------------------- urgent_referral_answer_hours reminders (drawing 17, V503), handed to M37 by RegisterReminderRelay
 /**
  * Records one reminder for each URGENT question that has waited longer than the setting in force, with its audit and outbox rows, in one transaction:
  * a form on the Acceptance register that comes from an emergency form or an urgent referral, and an ordinary referral, sent or received, that was
  * written as urgent or made urgent since. An ordinary referral with an entry on the Acceptance register is reminded there only.
  */
 int raiseReminders(Actor a){
  return store.scoped(a,()->{
   int limit=numberNow(a);
   var due=jdbc.queryForList("SELECT c.id,c.screen,c.version FROM "+S+"register_cases c WHERE c.cell_id=? AND c.facility_id=? AND c.screen='raccept' AND c.status='PENDING' "+
    "AND c.updated_at<clock_timestamp()-make_interval(hours=>?) AND NOT EXISTS(SELECT 1 FROM "+S+"register_reminders r WHERE r.cell_id=c.cell_id "+
    "AND r.facility_id=c.facility_id AND r.case_id=c.id AND r.case_version=c.version) "+
    "AND (EXISTS(SELECT 1 FROM "+S+"register_cases f WHERE f.cell_id=c.cell_id AND f.facility_id=c.facility_id AND f.id=c.source_case AND f.fields->>'f5'='Emergency') "+
    "OR EXISTS(SELECT 1 FROM "+S+"referrals q WHERE q.cell_id=c.cell_id AND q.id=c.source_referral AND ("+URGENT_SINCE+") IS NOT NULL)) ORDER BY c.updated_at,c.id LIMIT 200 FOR UPDATE OF c SKIP LOCKED",
    a.cell(),a.facility(),limit);
   for(var c:due){
    UUID id=UUID.randomUUID(),caseId=(UUID)c.get("id");long v=((Number)c.get("version")).longValue();
    jdbc.update("INSERT INTO "+S+"register_reminders(id,cell_id,facility_id,case_id,case_version,setting_key,limit_value) VALUES(?,?,?,?,?,?,?)",
     id,a.cell(),a.facility(),caseId,v,NUMBER_KEY,limit);
    event(a,id,caseId,(String)c.get("screen"),"reminder_due","PENDING",v,false);
   }
   int told=due.size();
   // updated_at of a sent referral is the time it was sent: every change of the row is a change of its status.
   var open=jdbc.queryForList("SELECT q.id,q.facility_id,q.version FROM "+S+"referrals q WHERE q.cell_id=? AND (q.facility_id=? OR q.recipient_facility=?) AND q.status='SENT' "+
    "AND ("+URGENT_SINCE+")<clock_timestamp()-make_interval(hours=>?) "+
    "AND NOT EXISTS(SELECT 1 FROM "+S+"referral_notices n WHERE n.cell_id=q.cell_id AND n.sender_facility=q.facility_id AND n.referral_id=q.id AND n.referral_version=q.version AND n.kind IN('ACCEPTED','DECLINED','INFORMATION_REQUEST','OUTSIDE_REPLY')) "+
    "AND NOT EXISTS(SELECT 1 FROM "+S+"register_cases c WHERE c.cell_id=q.cell_id AND c.facility_id=? AND c.source_referral=q.id) "+
    "AND NOT EXISTS(SELECT 1 FROM "+S+"register_reminders r WHERE r.cell_id=q.cell_id AND r.facility_id=? AND r.referral_id=q.id AND r.case_version=q.version) ORDER BY q.updated_at,q.id LIMIT 200",
    a.cell(),a.facility(),a.facility(),limit,a.facility(),a.facility());
   for(var q:open){
    UUID id=UUID.randomUUID(),referral=(UUID)q.get("id");long v=((Number)q.get("version")).longValue();
    // Two workers may read the same referral; the second one writes nothing.
    if(jdbc.update("INSERT INTO "+S+"register_reminders(id,cell_id,facility_id,referral_id,referral_facility,case_version,setting_key,limit_value) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
     id,a.cell(),a.facility(),referral,q.get("facility_id"),v,NUMBER_KEY,limit)!=1)continue;
    event(a,id,referral,"referral","reminder_due","SENT",v,false);told++;
   }
   return told;
  });
 }
 /** Since when a referral "q" is both sent and urgent; NULL when it is not urgent. The receiving hospital sees the notice, the sender also its own escalation. */
 private static final String URGENT_SINCE="SELECT CASE WHEN q.urgency IN('URGENT','EMERGENCY') THEN q.updated_at WHEN u.at IS NOT NULL THEN GREATEST(u.at,q.updated_at) END FROM (SELECT min(x.at) AS at FROM ("+
  "SELECT n.recorded_at AS at FROM medicuria_referral.referral_notices n WHERE n.cell_id=q.cell_id AND n.sender_facility=q.facility_id AND n.referral_id=q.id AND n.kind='URGENT' UNION ALL "+
  "SELECT e.raised_at FROM medicuria_referral.referral_escalations e WHERE e.cell_id=q.cell_id AND e.facility_id=q.facility_id AND e.referral_id=q.id) x) u";
}
