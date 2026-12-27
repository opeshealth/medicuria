package org.medicuria.specialty;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.time.LocalDate;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.ColumnMapRowMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.specialty.SpecialtyApplication.*;

/**
 * M17 episode lifecycle: REGISTERED -> ASSESSED -> TREATMENT_FOLLOWUP -> CLOSED (REGISTERED -> CANCELLED).
 * No clinical rule lives here. Packages, pathways and closure reasons are configured data (empty by default,
 * packages and pathways need an independent approver only when the hospital asks for one, V112); assessments are clinician-authored and never scored.
 */
@Component
public class SpecialtyStore{
 public record Reply(int status,Object body){}
 public record EnrolRequest(UUID patientRef,String packageCode,UUID pathwayId,UUID referralRef,
   UUID responsibleClinician,String teamNote,LocalDate episodeStart){}
 public record AssessRequest(String kindCode,Map<String,Object> content,UUID supersedesId){}
 public record Action(long expectedVersion){}
 public record CloseRequest(long expectedVersion,String closureReasonCode,UUID transferFacility,Map<String,Object> outcome){}
 public record CancelRequest(long expectedVersion,String reasonCode){}
 public record FollowupRequest(LocalDate dueOn,String purposeCode){}
 public record ResolveRequest(String result){}
 public record LinkRequest(String linkKind,String ownerModule,UUID externalRef){}
 public record ActivationRequest(String packageCode,String protocolRef){}
 public record PathwayRequest(String packageCode,String pathwayCode,int pathwayVersion,String labelEn,String labelFr,String protocolRef){}
 /** The hospital setting "one person may switch on a programme or pathway" (V112), with the version the screen showed. */
 public record OnePersonRequest(Boolean value,Long expectedVersion,String reason){}
 /** The specialties kept apart (V113): the whole new list, with the version the screen showed. */
 public record ConfidentialRequest(String codes,Long expectedVersion,String reason){}
 public record ReasonRequest(String code,String labelEn,String labelFr){}
 /** active: true puts a reason back on the list, false takes it off. */
 public record ReasonSwitch(Boolean active){}
 public static final Set<String> PACKAGES=InstalledSpecialtyCodes.VALUES;
 public static final Set<String> STATUSES=Set.of("REGISTERED","ASSESSED","TREATMENT_FOLLOWUP","CLOSED","CANCELLED");
 private static final int MAX_CONTENT=16384;
 private final JdbcTemplate jdbc;private final JsonMapper json;private final TransactionTemplate transaction;
 private final String expectedRole;private final PatientVerifier verifier;
 public SpecialtyStore(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,
   PatientVerifier verifier,@Value("${medicuria.specialty.role}")String role){
  if(!"medicuria_specialty_runtime".equals(role))throw new IllegalStateException("m17_restricted_role_required");
  this.jdbc=jdbc;this.json=json;this.verifier=Objects.requireNonNull(verifier);
  this.expectedRole=role;this.transaction=new TransactionTemplate(manager);
 }
 /** The hospital's time zone (M02, else the zone of the installation). */
 private FacilityZones zones=FacilityZones.fixed("");
 @org.springframework.beans.factory.annotation.Autowired
 void installZone(@Value("${medicuria.specialty.facility-zone:}")String zone){zones(FacilityZones.from(System.getenv(),"MEDICURIA_SPECIALTY_",zone,java.time.Clock.systemUTC()));}
 void zones(FacilityZones z){zones=z;}
 private java.time.LocalDate today(Actor a){return today(a,java.time.Instant.now());}
 java.time.LocalDate today(Actor a,java.time.Instant now){return java.time.LocalDate.ofInstant(now,zones.read(a.cell(),a.facility()).orElse(java.time.ZoneId.of("UTC")));}
 /** The specialties whose episodes need their own right, as installed: they apply until the hospital chooses on the settings page (V113). Package codes; an empty value restricts none. */
 private Set<String> restricted=Set.of("PSYCHIATRY");
 @org.springframework.beans.factory.annotation.Autowired
 void restrictedPackages(@Value("${medicuria.specialty.restricted-packages:PSYCHIATRY}")String codes){
  var out=new TreeSet<String>();
  for(String c:codes.split(","))if(!c.isBlank()){
   if(!c.strip().matches("[A-Z][A-Z0-9_]{1,63}"))throw new IllegalStateException("m17_restricted_packages_invalid");
   out.add(c.strip());
  }
  restricted=Set.copyOf(out);
 }
 /** The list in force at this hospital: its own newest choice, else the installed one. Read inside the scoped transaction, so a change applies to the next request. */
 private Set<String> confidential(Actor a){
  var chosen=jdbc.queryForList("SELECT codes FROM medicuria_specialty.confidential_specialties WHERE cell_id=? AND facility_id=? AND status='IN_FORCE' ORDER BY version DESC LIMIT 1",String.class,a.cell(),a.facility());
  return chosen.isEmpty()?restricted:codeSet(chosen.getFirst());
 }
 private static Set<String> codeSet(String codes){
  var out=new TreeSet<String>();
  for(String c:codes.split(","))if(!c.isBlank())out.add(c.strip());
  return out;
 }
 private boolean mayOpen(Actor a,Object packageCode){return a.permissions().contains(RESTRICTED)||!confidential(a).contains(String.valueOf(packageCode));}
 private void open(Actor a,Object packageCode){if(!mayOpen(a,packageCode))throw new Problem("permission_denied");}
 public static String sha(String text){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 /**
  * Runs work in one transaction limited to the caller's installation and facility by row-level security. The connected role is checked every time: a
  * role that could bypass row-level security is refused.
  */
 public <T>T scoped(Actor actor,Supplier<T> supplier){
  return Objects.requireNonNull(transaction.execute(t->{
   String current=jdbc.queryForObject("SELECT current_user",String.class);
   Boolean restricted=jdbc.queryForObject("SELECT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls "+
    "AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication "+
    "FROM pg_roles WHERE rolname=current_user",Boolean.class);
   if(!expectedRole.equals(current)||!Boolean.TRUE.equals(restricted))throw new Problem("db_role_denied");
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,actor.cell().toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,actor.facility().toString());
   return supplier.get();
  }));
 }
 private String encode(Object x){return json.writeValueAsString(x);}
 private Object decode(String x){return json.readValue(x,Object.class);}
 /**
  * Runs a write once per idempotency key, in one transaction. A repeat gets the stored answer; the same key with other content is refused. Two database
  * refusals get their own code: an owner record that cannot be confirmed, and a referral already used.
  */
 Reply command(Actor actor,UUID key,String name,Object payload,Supplier<Reply> work){
  if(key==null)throw new Problem("idempotency_key_required");
  String digest=sha(name+"|"+encode(payload));
  return scoped(actor,()->{
   jdbc.update("INSERT INTO medicuria_specialty.commands(cell_id,facility_id,actor_id,command_id,request_hash) "+
    "VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",actor.cell(),actor.facility(),actor.id(),key,digest);
   var prior=jdbc.queryForMap("SELECT request_hash,response::text AS response,http_status "+
    "FROM medicuria_specialty.commands WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",
    actor.cell(),actor.facility(),actor.id(),key);
   if(!digest.equals(prior.get("request_hash")))throw new Problem("idempotency_collision");
   if(prior.get("http_status")!=null)
    return new Reply(((Number)prior.get("http_status")).intValue(),decode((String)prior.get("response")));
   Reply response;
   try {
    response=work.get();
   } catch(org.springframework.dao.DataAccessException failure) {
    if(failure.getMostSpecificCause() instanceof java.sql.SQLException sql){
     if("P1701".equals(sql.getSQLState()))throw new Problem("record_owner_unverified");
     if("23505".equals(sql.getSQLState())&&String.valueOf(sql.getMessage()).contains("m17_enrolment_referral_once"))
      throw new Problem("referral_already_used");
    }
    throw failure;
   }
   jdbc.update("UPDATE medicuria_specialty.commands SET response=?::jsonb,http_status=? "+
    "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    encode(response.body()),response.status(),actor.cell(),actor.facility(),actor.id(),key);
   return response;
  });
 }
 private static String code(String v){
  if(v==null||!v.matches("[A-Z][A-Z0-9_]{1,63}"))throw new Problem("invalid_code");
  return v;
 }
 private static String pkg(String v){
  if(v==null||!PACKAGES.contains(v))throw new Problem("invalid_package");
  return v;
 }
 private static String text(String v,int max,String err){
  if(v==null||v.trim().length()<3||v.length()>max)throw new Problem(err);
  return v.trim();
 }
 private static long version(long v){if(v<1)throw new Problem("invalid_version");return v;}
 /** The audit row and its outbox event, in the transaction of the change. Returns the event id. */
 UUID audit(Actor a,UUID key,UUID aggregate,String action,long version,String event,Map<String,Object> payload){
  UUID id=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_specialty.audit_events(id,cell_id,facility_id,aggregate_id,action,version,actor_id,command_id) "+
   "VALUES(?,?,?,?,?,?,?,?)",id,a.cell(),a.facility(),aggregate,action,version,a.id(),key);
  jdbc.update("INSERT INTO medicuria_specialty.outbox(id,cell_id,facility_id,aggregate_id,event_type,payload) VALUES(?,?,?,?,?,?::jsonb)",
   id,a.cell(),a.facility(),aggregate,event,encode(payload));
  return id;
 }
 /** Writes the status history, the audit row and the outbox row of an episode change, in the transaction of that change. */
 private void history(Actor a,UUID key,UUID episode,String from,String to,long version,String reason){
  jdbc.update("INSERT INTO medicuria_specialty.transition_events(id,cell_id,facility_id,episode_id,from_status,to_status,actor_id,version,reason_code) "+
   "VALUES(?,?,?,?,?,?,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),episode,from,to,a.id(),version,reason);
  audit(a,key,episode,to,version,"m17.episode."+to,Map.of("id",episode.toString(),"status",to,"version",version));
 }
 /** Patient and state of an episode this person may open, without locking it. */
 Map<String,Object> episodeSeen(Actor a,UUID id){
  var found=jdbc.queryForList("SELECT patient_ref,package_code,status FROM medicuria_specialty.episodes WHERE cell_id=? AND facility_id=? AND id=?",a.cell(),a.facility(),id);
  if(found.isEmpty())throw new Problem("not_found");
  open(a,found.getFirst().get("package_code"));return found.getFirst();
 }
 private static final String OPEN_SESSION="SELECT id FROM medicuria_specialty.planned_sessions WHERE cell_id=? AND facility_id=? AND episode_id=? AND state IN('WAITING','STARTED') FOR UPDATE";
 /** Ends the open session of an episode without a record (V111). False when there is none. Call inside a command, with the episode locked. */
 boolean endPlanned(Actor a,UUID key,UUID episode,String reason){
  var open=jdbc.queryForList(OPEN_SESSION,UUID.class,a.cell(),a.facility(),episode);
  if(open.isEmpty())return false;
  jdbc.update("UPDATE medicuria_specialty.planned_sessions SET state='CANCELLED',end_reason=?,ended_by=?,ended_at=clock_timestamp(),next_attempt_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",reason,a.id(),a.cell(),a.facility(),open.getFirst());
  audit(a,key,open.getFirst(),"SESSION_CANCELLED",3,"m17.session.cancelled",Map.of("id",open.getFirst().toString()));
  return true;
 }
 /** The id of the session being recorded: that of the open planned one, already on the bill and now done, or a new one. Paid or not does not matter here. */
 private UUID sessionId(Actor a,UUID key,UUID episode){
  var open=jdbc.queryForList(OPEN_SESSION,UUID.class,a.cell(),a.facility(),episode);
  if(open.isEmpty())return UUID.randomUUID();
  jdbc.update("UPDATE medicuria_specialty.planned_sessions SET state='RECORDED',ended_by=?,ended_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",a.id(),a.cell(),a.facility(),open.getFirst());
  audit(a,key,open.getFirst(),"SESSION_RECORDED",3,"m17.session.recorded",Map.of("id",open.getFirst().toString()));
  return open.getFirst();
 }
 Map<String,Object> episode(Actor a,UUID id){
  try{
   var e=jdbc.queryForMap("SELECT * FROM medicuria_specialty.episodes WHERE cell_id=? AND facility_id=? AND id=? FOR UPDATE",a.cell(),a.facility(),id);
   open(a,e.get("package_code"));return e;
  }catch(EmptyResultDataAccessException e){throw new Problem("not_found");}
 }
 private Reply result(int status,UUID id,String state,long version){
  return new Reply(status,Map.of("id",id.toString(),"status",state,"version",version));
 }
 private void bump(Actor a,UUID id,String set,Object...args){
  Object[] all=new Object[args.length+3];
  System.arraycopy(args,0,all,0,args.length);
  all[args.length]=a.cell();all[args.length+1]=a.facility();all[args.length+2]=id;
  jdbc.update("UPDATE medicuria_specialty.episodes SET "+set+",version=version+1,updated_at=clock_timestamp() "+
   "WHERE cell_id=? AND facility_id=? AND id=?",all);
 }
 private String contentJson(Map<String,Object> m,String err){
  if(m==null||m.isEmpty()||m.size()>64)throw new Problem(err);
  String s=encode(m);
  if(s.length()>MAX_CONTENT)throw new Problem("content_too_large");
  return s;
 }

 // ---------------------------------------------------------------- configuration (maker-checker, ships empty)
 public Reply proposeActivation(Actor a,UUID key,ActivationRequest r){
  a.require("m17:configure");
  if(r==null)throw new Problem("invalid_request");
  pkg(r.packageCode());text(r.protocolRef(),240,"protocol_ref_required");
  return command(a,key,"PROPOSE_ACTIVATION",r,()->{
   if(!jdbc.queryForList("SELECT 1 FROM medicuria_specialty.package_activations WHERE cell_id=? AND facility_id=? AND package_code=?",
     a.cell(),a.facility(),r.packageCode()).isEmpty())throw new Problem("duplicate_configuration");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_specialty.package_activations(id,cell_id,facility_id,package_code,protocol_ref,proposed_by) VALUES(?,?,?,?,?,?)",
    id,a.cell(),a.facility(),r.packageCode(),r.protocolRef().trim(),a.id());
   audit(a,key,id,"ACTIVATION_PROPOSED",1,"m17.package.proposed",Map.of("id",id.toString(),"package",r.packageCode()));
   return result(201,id,"PROPOSED",1);
  });
 }
 /** Whether the proposer may also switch on, by the setting in force (yes unless the hospital changed it). The database checks the same rule again. */
 private boolean onePerson(Actor a){
  return Boolean.TRUE.equals(jdbc.queryForObject("SELECT medicuria_specialty.one_person_switches_on(?,?)",Boolean.class,a.cell(),a.facility()));
 }
 private static final String ONE_PERSON="one_person_switches_on";
 /** The newest row: the value in force, or a wish to go back to one person that waits (V114). Null: nobody changed the setting yet. */
 private Map<String,Object> onePersonLatest(Actor a){
  var rows=jdbc.queryForList("SELECT version,status,reason,changed_by,changed_at::text AS changed_at FROM medicuria_specialty.configuration_settings WHERE cell_id=? AND facility_id=? AND setting_key=? ORDER BY version DESC LIMIT 1",a.cell(),a.facility(),ONE_PERSON);
  return rows.isEmpty()?null:rows.getFirst();
 }
 private static long versionOf(Map<String,Object> latest){return latest==null?0:((Number)latest.get("version")).longValue();}
 private static boolean waits(Map<String,Object> latest){return latest!=null&&"ASKED".equals(latest.get("status"));}
 /**
  * Saves a new version of the setting, with a reason. Older versions stay; a screen that shows an older version is refused. Yes to no applies at once
  * (200). No to yes loosens the rule, so it first waits (202) until another person sends yes; sending no refuses the wish. PostgreSQL holds the same (V114).
  */
 public Reply changeOnePerson(Actor a,UUID key,OnePersonRequest r){
  a.require("m17:approve_config");
  if(r==null||r.value()==null||r.expectedVersion()==null||r.expectedVersion()<0)throw new Problem("invalid_request");
  String reason=r.reason()==null?"":r.reason().strip();
  if(reason.length()<5||reason.length()>300)throw new Problem("invalid_request");
  return command(a,key,"CHANGE_ONE_PERSON",r,()->{
   // One change at a time, so that two administrators cannot both write the same version.
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,17))::text","m17|configuration-settings|"+a.cell()+"|"+a.facility());
   var latest=onePersonLatest(a);
   if(versionOf(latest)!=r.expectedVersion())throw new Problem("stale_version");
   long next=r.expectedVersion()+1;
   boolean loosens=r.value()&&!onePerson(a),waiting=waits(latest);
   if(loosens&&waiting&&a.id().equals(latest.get("changed_by")))throw new Problem("independent_approver_required");
   boolean asked=loosens&&!waiting;
   jdbc.update("INSERT INTO medicuria_specialty.configuration_settings(cell_id,facility_id,setting_key,version,value,status,reason,changed_by,command_id) VALUES(?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),ONE_PERSON,next,r.value(),asked?"ASKED":"IN_FORCE",reason,a.id(),key);
   UUID agg=UUID.nameUUIDFromBytes((a.cell()+"|"+a.facility()+"|"+ONE_PERSON).getBytes(StandardCharsets.UTF_8));
   audit(a,key,agg,asked?"ONE_PERSON_SETTING_ASKED":"ONE_PERSON_SETTING_CHANGED",next,asked?"m17.setting.asked":"m17.setting.changed",Map.of("key",ONE_PERSON,"value",r.value(),"version",next));
   return new Reply(asked?202:200,Map.of("key",ONE_PERSON,"value",r.value(),"version",next,"status",asked?"ASKED":"IN_FORCE"));
  });
 }
 private Map<String,Object> confidentialLatest(Actor a){
  var rows=jdbc.queryForList("SELECT version,status,codes,reason,changed_by,changed_at::text AS changed_at FROM medicuria_specialty.confidential_specialties WHERE cell_id=? AND facility_id=? ORDER BY version DESC LIMIT 1",a.cell(),a.facility());
  return rows.isEmpty()?null:rows.getFirst();
 }
 /** For the settings page: the list in force, and the wish that waits for another person. */
 private Map<String,Object> confidentialSetting(Actor a){
  var latest=confidentialLatest(a);Map<String,Object> out=new LinkedHashMap<>();
  out.put("value",String.join(",",new TreeSet<>(confidential(a))));
  out.put("version",latest==null?0L:latest.get("version"));
  out.put("mayChange",a.permissions().contains("m17:approve_config"));
  out.put("waiting",latest==null||!"ASKED".equals(latest.get("status"))?null:Map.of("codes",latest.get("codes"),"reason",latest.get("reason"),
   "askedBy",latest.get("changed_by"),"askedAt",latest.get("changed_at"),"askedByMe",a.id().equals(latest.get("changed_by"))));
  return out;
 }
 /**
  * The specialties kept apart. Keeping more apart applies at once (200). Taking one off opens confidential records, so it first waits (202) until another
  * person sends the same list; sending the list in force again withdraws the wish. PostgreSQL holds the same rule (V113).
  */
 public Reply changeConfidential(Actor a,UUID key,ConfidentialRequest r){
  a.require("m17:approve_config");
  if(r==null||r.codes()==null||r.expectedVersion()==null||r.expectedVersion()<0)throw new Problem("invalid_request");
  String reason=r.reason()==null?"":r.reason().strip();
  if(reason.length()<5||reason.length()>300)throw new Problem("invalid_request");
  Set<String> wanted=codeSet(r.codes());
  for(String c:wanted)if(!c.matches("[A-Z][A-Z0-9_]{1,63}"))throw new Problem("invalid_request");
  String codes=String.join(",",wanted);
  if(codes.length()>1200)throw new Problem("invalid_request");
  return command(a,key,"CHANGE_CONFIDENTIAL",r,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,17))::text","m17|confidential-specialties|"+a.cell()+"|"+a.facility());
   var latest=confidentialLatest(a);long version=latest==null?0:((Number)latest.get("version")).longValue();
   if(version!=r.expectedVersion())throw new Problem("stale_version");
   Set<String> now=confidential(a);boolean waiting=latest!=null&&"ASKED".equals(latest.get("status")),opens=!wanted.containsAll(now);
   if(!waiting&&wanted.equals(now))throw new Problem("invalid_request");
   boolean agreed=waiting&&codes.equals(latest.get("codes"))&&!a.id().equals(latest.get("changed_by"));
   if(opens&&waiting&&!agreed&&codes.equals(latest.get("codes")))throw new Problem("independent_approver_required");
   String status=opens&&!agreed?"ASKED":"IN_FORCE";
   jdbc.update("INSERT INTO medicuria_specialty.confidential_specialties(cell_id,facility_id,version,status,codes,before_codes,reason,changed_by,command_id) VALUES(?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),version+1,status,codes,String.join(",",new TreeSet<>(now)),reason,a.id(),key);
   UUID agg=UUID.nameUUIDFromBytes((a.cell()+"|"+a.facility()+"|confidential_specialties").getBytes(StandardCharsets.UTF_8));
   boolean asked="ASKED".equals(status);
   audit(a,key,agg,asked?"CONFIDENTIAL_SPECIALTIES_ASKED":"CONFIDENTIAL_SPECIALTIES_CHANGED",version+1,asked?"m17.setting.asked":"m17.setting.changed",Map.of("key","confidential_specialties","value",codes,"version",version+1));
   return new Reply(asked?202:200,Map.of("key","confidential_specialties","value",codes,"version",version+1,"status",status));
  });
 }
 /** operation: approve (PROPOSED or SUSPENDED -> ACTIVE) or suspend (ACTIVE -> SUSPENDED). The proposer may do it when the hospital allows one person (V112). */
 public Reply actOnActivation(Actor a,UUID key,UUID id,String operation,Action act){
  a.require("m17:approve_config");
  if(act==null)throw new Problem("invalid_request");version(act.expectedVersion());
  if(!Set.of("approve","suspend").contains(operation))throw new Problem("invalid_action");
  return command(a,key,"ACTIVATION_"+operation,List.of(id,act),()->{
   Map<String,Object> r;
   try{r=jdbc.queryForMap("SELECT * FROM medicuria_specialty.package_activations WHERE cell_id=? AND facility_id=? AND id=? FOR UPDATE",a.cell(),a.facility(),id);}
   catch(EmptyResultDataAccessException e){throw new Problem("not_found");}
   if(((Number)r.get("version")).longValue()!=act.expectedVersion())throw new Problem("stale_version");
   String cur=(String)r.get("status");
   String target="approve".equals(operation)?"ACTIVE":"SUSPENDED";
   boolean ok="approve".equals(operation)?Set.of("PROPOSED","SUSPENDED").contains(cur):"ACTIVE".equals(cur);
   if(!ok)throw new Problem("invalid_transition");
   if(a.id().equals(r.get("proposed_by"))&&!onePerson(a))throw new Problem("independent_approver_required");
   long next=act.expectedVersion()+1;
   jdbc.update("UPDATE medicuria_specialty.package_activations SET status=?,approved_by=?,version=?,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",
    target,a.id(),next,a.cell(),a.facility(),id);
   audit(a,key,id,"ACTIVATION_"+target,next,"m17.package."+target.toLowerCase(),Map.of("id",id.toString(),"status",target));
   return result(200,id,target,next);
  });
 }
 /** Proposes a care pathway for a specialty, with its protocol reference and both labels. Needs m17:configure. */
 public Reply proposePathway(Actor a,UUID key,PathwayRequest r){
  a.require("m17:configure");
  if(r==null||r.pathwayVersion()<1)throw new Problem("invalid_request");
  pkg(r.packageCode());code(r.pathwayCode());text(r.labelEn(),160,"label_required");
  text(r.labelFr(),160,"label_required");text(r.protocolRef(),240,"protocol_ref_required");
  return command(a,key,"PROPOSE_PATHWAY",r,()->{
   if(!jdbc.queryForList("SELECT 1 FROM medicuria_specialty.pathways WHERE cell_id=? AND facility_id=? AND package_code=? AND pathway_code=? AND pathway_version=?",
     a.cell(),a.facility(),r.packageCode(),r.pathwayCode(),r.pathwayVersion()).isEmpty())throw new Problem("duplicate_configuration");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_specialty.pathways(id,cell_id,facility_id,package_code,pathway_code,pathway_version,label_en,label_fr,protocol_ref,proposed_by) VALUES(?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),r.packageCode(),r.pathwayCode(),r.pathwayVersion(),r.labelEn().trim(),r.labelFr().trim(),r.protocolRef().trim(),a.id());
   audit(a,key,id,"PATHWAY_PROPOSED",1,"m17.pathway.proposed",Map.of("id",id.toString(),"package",r.packageCode()));
   return result(201,id,"PROPOSED",1);
  });
 }
 /** operation: approve (PROPOSED -> APPROVED) or retire (APPROVED -> RETIRED). The proposer may do it when the hospital allows one person (V112). */
 public Reply actOnPathway(Actor a,UUID key,UUID id,String operation,Action act){
  a.require("m17:approve_config");
  if(act==null)throw new Problem("invalid_request");version(act.expectedVersion());
  if(!Set.of("approve","retire").contains(operation))throw new Problem("invalid_action");
  return command(a,key,"PATHWAY_"+operation,List.of(id,act),()->{
   Map<String,Object> r;
   try{r=jdbc.queryForMap("SELECT * FROM medicuria_specialty.pathways WHERE cell_id=? AND facility_id=? AND id=? FOR UPDATE",a.cell(),a.facility(),id);}
   catch(EmptyResultDataAccessException e){throw new Problem("not_found");}
   if(((Number)r.get("version")).longValue()!=act.expectedVersion())throw new Problem("stale_version");
   String cur=(String)r.get("status");
   String target="approve".equals(operation)?"APPROVED":"RETIRED";
   if(!("approve".equals(operation)?"PROPOSED":"APPROVED").equals(cur))throw new Problem("invalid_transition");
   if(a.id().equals(r.get("proposed_by"))&&!onePerson(a))throw new Problem("independent_approver_required");
   long next=act.expectedVersion()+1;
   jdbc.update("UPDATE medicuria_specialty.pathways SET status=?,approved_by=?,version=?,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=?",
    target,a.id(),next,a.cell(),a.facility(),id);
   audit(a,key,id,"PATHWAY_"+target,next,"m17.pathway."+target.toLowerCase(),Map.of("id",id.toString(),"status",target));
   return result(200,id,target,next);
  });
 }
 /** Adds a reason for closing or cancelling an episode, in both languages. Needs m17:configure. */
 public Reply addClosureReason(Actor a,UUID key,ReasonRequest r){
  a.require("m17:configure");
  if(r==null)throw new Problem("invalid_request");
  code(r.code());text(r.labelEn(),160,"label_required");text(r.labelFr(),160,"label_required");
  return command(a,key,"ADD_REASON",r,()->{
   if(!jdbc.queryForList("SELECT 1 FROM medicuria_specialty.closure_reasons WHERE cell_id=? AND facility_id=? AND code=?",
     a.cell(),a.facility(),r.code()).isEmpty())throw new Problem("duplicate_configuration");
   jdbc.update("INSERT INTO medicuria_specialty.closure_reasons(cell_id,facility_id,code,label_en,label_fr,configured_by) VALUES(?,?,?,?,?,?)",
    a.cell(),a.facility(),r.code(),r.labelEn().trim(),r.labelFr().trim(),a.id());
   UUID agg=UUID.nameUUIDFromBytes((a.cell()+"|"+a.facility()+"|"+r.code()).getBytes(StandardCharsets.UTF_8));
   audit(a,key,agg,"REASON_ADDED",1,"m17.closure_reason.added",Map.of("code",r.code()));
   return new Reply(201,Map.of("code",r.code()));
  });
 }
 /**
  * Takes a reason off the list, or puts it back. Needs m17:configure, as adding one. It is never deleted: closed episodes keep its words. A reason that
  * is already in the wanted state is refused, so a page that shows an older list cannot undo what somebody else did.
  */
 public Reply switchClosureReason(Actor a,UUID key,String reason,ReasonSwitch r){
  a.require("m17:configure");
  if(r==null||r.active()==null)throw new Problem("invalid_request");
  code(reason);
  return command(a,key,"SWITCH_REASON",List.of(reason,r),()->{
   var found=jdbc.queryForList("SELECT active FROM medicuria_specialty.closure_reasons WHERE cell_id=? AND facility_id=? AND code=? FOR UPDATE",a.cell(),a.facility(),reason);
   if(found.isEmpty())throw new Problem("not_found");
   if(r.active().equals(found.getFirst().get("active")))throw new Problem("invalid_transition");
   jdbc.update("UPDATE medicuria_specialty.closure_reasons SET active=? WHERE cell_id=? AND facility_id=? AND code=?",r.active(),a.cell(),a.facility(),reason);
   UUID agg=UUID.nameUUIDFromBytes((a.cell()+"|"+a.facility()+"|"+reason).getBytes(StandardCharsets.UTF_8));
   audit(a,key,agg,r.active()?"REASON_SWITCHED_ON":"REASON_SWITCHED_OFF",1,"m17.closure_reason.switched",Map.of("code",reason,"active",r.active()));
   return new Reply(200,Map.of("code",reason,"active",r.active()));
  });
 }
 /** The specialties switched on, the pathways and the closing reasons of this hospital. Needs m17:read. */
 public Map<String,Object> configuration(Actor a){
  // The people who propose or approve the set-up read it without m17:read, which opens the patients of the services.
  if(!a.permissions().contains("m17:configure")&&!a.permissions().contains("m17:approve_config"))a.require("m17:read");
  return scoped(a,()->{
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("packages",jdbc.queryForList("SELECT id,package_code,protocol_ref,status,version,proposed_by,approved_by FROM medicuria_specialty.package_activations WHERE cell_id=? AND facility_id=? ORDER BY package_code",a.cell(),a.facility()));
   out.put("pathways",jdbc.queryForList("SELECT id,package_code,pathway_code,pathway_version,label_en,label_fr,protocol_ref,status,version,proposed_by,approved_by FROM medicuria_specialty.pathways WHERE cell_id=? AND facility_id=? ORDER BY package_code,pathway_code,pathway_version",a.cell(),a.facility()));
   out.put("closureReasons",jdbc.queryForList("SELECT code,label_en,label_fr,active FROM medicuria_specialty.closure_reasons WHERE cell_id=? AND facility_id=? ORDER BY code",a.cell(),a.facility()));
   // maySwitchOn: this person holds both rights and the hospital allows one person, so the page offers one direct step.
   boolean allowed=onePerson(a),approver=a.permissions().contains("m17:approve_config");
   out.put("confidential",confidentialSetting(a));
   var latest=onePersonLatest(a);
   Map<String,Object> one=new LinkedHashMap<>(Map.of("value",allowed,"version",versionOf(latest),"mayChange",approver,
    "maySwitchOn",allowed&&approver&&a.permissions().contains("m17:configure")));
   if(waits(latest))one.put("waiting",Map.of("reason",latest.get("reason"),"askedBy",latest.get("changed_by"),"askedAt",latest.get("changed_at"),
    "askedByMe",a.id().equals(latest.get("changed_by"))));
   out.put("onePerson",one);
   return out;
  });
 }

 // ---------------------------------------------------------------- episode lifecycle
 public Reply enrol(Actor a,UUID key,EnrolRequest r){
  a.require("m17:enrol");
  if(r==null||r.patientRef()==null||r.pathwayId()==null||r.responsibleClinician()==null||r.episodeStart()==null)
   throw new Problem("invalid_episode");
  pkg(r.packageCode());
  if(r.teamNote()!=null&&r.teamNote().length()>240)throw new Problem("invalid_episode");
  return command(a,key,"ENROL",r,()->{
   open(a,r.packageCode());
   if(!verifier.verified(a,r.patientRef()))throw new Problem("patient_identity_unverified");
   var act=jdbc.queryForList("SELECT 1 FROM medicuria_specialty.package_activations WHERE cell_id=? AND facility_id=? AND package_code=? AND status='ACTIVE'",
    a.cell(),a.facility(),r.packageCode());
   if(act.isEmpty())throw new Problem("package_not_activated");
   var path=jdbc.queryForList("SELECT 1 FROM medicuria_specialty.pathways WHERE cell_id=? AND facility_id=? AND id=? AND package_code=? AND status='APPROVED'",
    a.cell(),a.facility(),r.pathwayId(),r.packageCode());
   if(path.isEmpty())throw new Problem("pathway_not_approved");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_specialty.episodes(id,cell_id,facility_id,patient_ref,package_code,pathway_id,referral_ref,responsible_clinician,team_note,episode_start,enrolled_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),r.patientRef(),r.packageCode(),r.pathwayId(),r.referralRef(),r.responsibleClinician(),r.teamNote(),r.episodeStart(),a.id());
   history(a,key,id,"NONE","REGISTERED",1,null);
   return result(201,id,"REGISTERED",1);
  });
 }
 /** Records a clinician-authored assessment (append-only; corrections supersede). The first one moves REGISTERED to ASSESSED. */
 public Reply assess(Actor a,UUID key,UUID id,AssessRequest r){
  a.require("m17:assess");
  if(r==null)throw new Problem("invalid_request");
  code(r.kindCode());String content=contentJson(r.content(),"assessment_content_required");
  return command(a,key,"ASSESS",List.of(id,r),()->{
   var e=episode(a,id);
   String st=(String)e.get("status");long v=((Number)e.get("version")).longValue();
   if(!Set.of("REGISTERED","ASSESSED","TREATMENT_FOLLOWUP").contains(st))throw new Problem("invalid_transition");
   // A correction is not another session, so it leaves the planned one open.
   UUID aid=r.supersedesId()==null?sessionId(a,key,id):UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_specialty.assessments(id,cell_id,facility_id,episode_id,kind_code,content,content_sha256,supersedes_id,recorded_by) VALUES(?,?,?,?,?,?::jsonb,?,?,?)",
    aid,a.cell(),a.facility(),id,r.kindCode(),content,sha(content),r.supersedesId(),a.id());
   UUID event=audit(a,key,aid,"ASSESSMENT_RECORDED",v,"m17.assessment.recorded",Map.of("id",aid.toString(),"episode",id.toString()));
   // One session, one bill: a correction is not another session. SpecialtySessionRelay hands it to billing.
   if(r.supersedesId()==null)jdbc.update("INSERT INTO medicuria_specialty.session_handoffs(event_id,cell_id,facility_id,assessment_id) VALUES(?,?,?,?)",event,a.cell(),a.facility(),aid);
   if("REGISTERED".equals(st)){
    bump(a,id,"status='ASSESSED',assessed_at=clock_timestamp()");
    history(a,key,id,"REGISTERED","ASSESSED",v+1,null);
    return new Reply(201,Map.of("id",aid.toString(),"episodeStatus","ASSESSED","episodeVersion",v+1));
   }
   return new Reply(201,Map.of("id",aid.toString(),"episodeStatus",st,"episodeVersion",v));
  });
 }
 /** Moves an assessed episode to treatment and follow-up. Needs m17:advance. */
 public Reply startTreatment(Actor a,UUID key,UUID id,Action act){
  a.require("m17:advance");
  if(act==null)throw new Problem("invalid_request");version(act.expectedVersion());
  return command(a,key,"START_TREATMENT",List.of(id,act),()->{
   var e=episode(a,id);
   if(((Number)e.get("version")).longValue()!=act.expectedVersion())throw new Problem("stale_version");
   if(!"ASSESSED".equals(e.get("status")))throw new Problem("invalid_transition");
   long next=act.expectedVersion()+1;
   bump(a,id,"status='TREATMENT_FOLLOWUP',treatment_started_at=clock_timestamp()");
   history(a,key,id,"ASSESSED","TREATMENT_FOLLOWUP",next,null);
   return result(200,id,"TREATMENT_FOLLOWUP",next);
  });
 }
 /** Plans a follow-up of an episode in treatment, not before the episode began. Needs m17:followup. */
 public Reply scheduleFollowup(Actor a,UUID key,UUID id,FollowupRequest r){
  a.require("m17:followup");
  if(r==null||r.dueOn()==null)throw new Problem("invalid_request");
  code(r.purposeCode());
  return command(a,key,"SCHEDULE_FOLLOWUP",List.of(id,r),()->{
   var e=episode(a,id);
   if(!"TREATMENT_FOLLOWUP".equals(e.get("status")))throw new Problem("invalid_transition");
   if(r.dueOn().isBefore(((java.sql.Date)e.get("episode_start")).toLocalDate()))throw new Problem("followup_before_episode");
   UUID fid=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_specialty.followups(id,cell_id,facility_id,episode_id,due_on,purpose_code,scheduled_by) VALUES(?,?,?,?,?,?,?)",
    fid,a.cell(),a.facility(),id,r.dueOn(),r.purposeCode(),a.id());
   audit(a,key,fid,"FOLLOWUP_SCHEDULED",1,"m17.followup.scheduled",Map.of("id",fid.toString(),"episode",id.toString()));
   return new Reply(201,Map.of("id",fid.toString(),"status","SCHEDULED"));
  });
 }
 /** Records that a planned follow-up took place or was missed, once. Needs m17:followup. */
 public Reply resolveFollowup(Actor a,UUID key,UUID followupId,ResolveRequest r){
  a.require("m17:followup");
  if(r==null||!Set.of("COMPLETED","MISSED").contains(r.result()))throw new Problem("invalid_request");
  return command(a,key,"RESOLVE_FOLLOWUP",List.of(followupId,r),()->{
   for(var e:jdbc.queryForList("SELECT e.package_code FROM medicuria_specialty.followups f JOIN medicuria_specialty.episodes e ON e.cell_id=f.cell_id AND e.facility_id=f.facility_id AND e.id=f.episode_id "+
     "WHERE f.cell_id=? AND f.facility_id=? AND f.id=?",a.cell(),a.facility(),followupId))open(a,e.get("package_code"));
   int n=jdbc.update("UPDATE medicuria_specialty.followups SET status=?,resolved_by=?,resolved_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=? AND status='SCHEDULED'",
    r.result(),a.id(),a.cell(),a.facility(),followupId);
   if(n!=1){
    if(jdbc.queryForList("SELECT 1 FROM medicuria_specialty.followups WHERE cell_id=? AND facility_id=? AND id=?",a.cell(),a.facility(),followupId).isEmpty())
     throw new Problem("not_found");
    throw new Problem("invalid_transition");
   }
   audit(a,key,followupId,"FOLLOWUP_"+r.result(),1,"m17.followup."+r.result().toLowerCase(),Map.of("id",followupId.toString()));
   return new Reply(200,Map.of("id",followupId.toString(),"status",r.result()));
  });
 }
 /** Shared orders/results stay owned by their modules: only an opaque reference is recorded here. */
 public Reply linkOrder(Actor a,UUID key,UUID id,LinkRequest r){
  a.require("m17:link");
  if(r==null||r.externalRef()==null||r.linkKind()==null||!Set.of("ORDER","RESULT","REFERRAL").contains(r.linkKind())
    ||r.ownerModule()==null||!r.ownerModule().matches("M[0-9]{2}")||"M17".equals(r.ownerModule()))
   throw new Problem("invalid_link");
  return command(a,key,"LINK",List.of(id,r),()->{
   var e=episode(a,id);
   if(Set.of("CLOSED","CANCELLED").contains(e.get("status")))throw new Problem("invalid_transition");
   if(!jdbc.queryForList("SELECT 1 FROM medicuria_specialty.order_links WHERE cell_id=? AND facility_id=? AND episode_id=? AND link_kind=? AND external_ref=?",
     a.cell(),a.facility(),id,r.linkKind(),r.externalRef()).isEmpty())throw new Problem("already_linked");
   UUID lid=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_specialty.order_links(id,cell_id,facility_id,episode_id,link_kind,owner_module,external_ref,linked_by) VALUES(?,?,?,?,?,?,?,?)",
    lid,a.cell(),a.facility(),id,r.linkKind(),r.ownerModule(),r.externalRef(),a.id());
   audit(a,key,lid,"ORDER_LINKED",1,"m17.order.linked",Map.of("id",lid.toString(),"episode",id.toString(),"kind",r.linkKind()));
   return new Reply(201,Map.of("id",lid.toString()));
  });
 }
 private void requireReason(Actor a,String reason){
  code(reason);
  if(jdbc.queryForList("SELECT 1 FROM medicuria_specialty.closure_reasons WHERE cell_id=? AND facility_id=? AND code=? AND active",
    a.cell(),a.facility(),reason).isEmpty())throw new Problem("closure_reason_not_configured");
 }
 /**
  * Closes an episode in treatment with a reason and an outcome. Needs m17:close. Refused while a follow-up is still open; sessions still planned are
  * ended with it.
  */
 public Reply close(Actor a,UUID key,UUID id,CloseRequest r){
  a.require("m17:close");
  if(r==null)throw new Problem("invalid_request");version(r.expectedVersion());code(r.closureReasonCode());
  String outcome=contentJson(r.outcome(),"outcome_required");
  return command(a,key,"CLOSE",List.of(id,r),()->{
   var e=episode(a,id);
   if(((Number)e.get("version")).longValue()!=r.expectedVersion())throw new Problem("stale_version");
   if(!"TREATMENT_FOLLOWUP".equals(e.get("status")))throw new Problem("invalid_transition");
   requireReason(a,r.closureReasonCode());
   if(r.transferFacility()!=null&&r.transferFacility().equals(a.facility()))throw new Problem("invalid_transfer");
   Long open=jdbc.queryForObject("SELECT count(*) FROM medicuria_specialty.followups WHERE cell_id=? AND facility_id=? AND episode_id=? AND status='SCHEDULED'",
    Long.class,a.cell(),a.facility(),id);
   if(open!=null&&open>0)throw new Problem("open_followups");
   endPlanned(a,key,id,"Episode closed");
   long next=r.expectedVersion()+1;
   bump(a,id,"status='CLOSED',closed_by=?,closed_at=clock_timestamp(),closure_reason_code=?,transfer_facility=?,outcome=?::jsonb",
    a.id(),r.closureReasonCode(),r.transferFacility(),outcome);
   history(a,key,id,"TREATMENT_FOLLOWUP","CLOSED",next,r.closureReasonCode());
   return result(200,id,"CLOSED",next);
  });
 }
 /** Cancels an episode that was registered but never assessed, with a reason. Needs m17:cancel. Sessions still planned are ended with it. */
 public Reply cancel(Actor a,UUID key,UUID id,CancelRequest r){
  a.require("m17:cancel");
  if(r==null)throw new Problem("invalid_request");version(r.expectedVersion());code(r.reasonCode());
  return command(a,key,"CANCEL",List.of(id,r),()->{
   var e=episode(a,id);
   if(((Number)e.get("version")).longValue()!=r.expectedVersion())throw new Problem("stale_version");
   if(!"REGISTERED".equals(e.get("status")))throw new Problem("invalid_transition");
   requireReason(a,r.reasonCode());
   endPlanned(a,key,id,"Episode cancelled");
   long next=r.expectedVersion()+1;
   bump(a,id,"status='CANCELLED',closed_by=?,closed_at=clock_timestamp(),closure_reason_code=?",a.id(),r.reasonCode());
   history(a,key,id,"REGISTERED","CANCELLED",next,r.reasonCode());
   return result(200,id,"CANCELLED",next);
  });
 }

 // ---------------------------------------------------------------- reads
 // A SQL DATE carries the local calendar day. Leave timestamp columns on the normal instant mapping.
 private static final ColumnMapRowMapper CALENDAR_ROWS=new ColumnMapRowMapper(){
  @Override protected Object getColumnValue(ResultSet rs,int column)throws SQLException{
   if(rs.getMetaData().getColumnType(column)==Types.DATE)return rs.getObject(column,LocalDate.class);
   return super.getColumnValue(rs,column);
  }
 };
 public List<Map<String,Object>> worklist(Actor a,int limit,String status,String packageCode,Boolean followupDue){return worklist(a,limit,status,packageCode,followupDue,null);}
 /**
  * patient: only this patient's episodes, for the patient record. last_entry_at and last_entry_kind: the latest assessment that was not replaced by a
  * correction. Episodes of a restricted specialty are left out for whoever lacks its right.
  */
 public List<Map<String,Object>> worklist(Actor a,int limit,String status,String packageCode,Boolean followupDue,UUID patient){
  a.require("m17:read");
  if(limit<1||limit>100)throw new Problem("invalid_limit");
  if(status!=null&&!STATUSES.contains(status))throw new Problem("invalid_status");
  if(packageCode!=null)pkg(packageCode);
  return worklist(a,limit,status,packageCode,followupDue,patient,today(a));
 }
 /** {@code day}: today at the hospital, so a follow-up is due from midnight there. */
 List<Map<String,Object>> worklist(Actor a,int limit,String status,String packageCode,Boolean followupDue,UUID patient,LocalDate day){
  a.require("m17:read");
  return scoped(a,()->jdbc.query(
   "SELECT e.id,e.patient_ref,e.package_code,e.status,e.version,e.responsible_clinician,e.episode_start,e.created_at,"+
   "(SELECT min(f.due_on) FROM medicuria_specialty.followups f WHERE f.cell_id=e.cell_id AND f.facility_id=e.facility_id AND f.episode_id=e.id AND f.status='SCHEDULED') AS next_followup_due,"+
   "(SELECT count(*) FROM medicuria_specialty.followups f WHERE f.cell_id=e.cell_id AND f.facility_id=e.facility_id AND f.episode_id=e.id AND f.status='SCHEDULED' AND f.due_on<=?::date) AS followups_due,"+
   "l.recorded_at AS last_entry_at,l.kind_code AS last_entry_kind "+
   "FROM medicuria_specialty.episodes e LEFT JOIN LATERAL (SELECT s.recorded_at,s.kind_code FROM medicuria_specialty.assessments s WHERE s.cell_id=e.cell_id AND s.facility_id=e.facility_id AND s.episode_id=e.id "+
   "AND NOT EXISTS (SELECT 1 FROM medicuria_specialty.assessments n WHERE n.cell_id=s.cell_id AND n.facility_id=s.facility_id AND n.supersedes_id=s.id) ORDER BY s.recorded_at DESC,s.id LIMIT 1) l ON true "+
   "WHERE e.cell_id=? AND e.facility_id=? AND (?::text IS NULL OR e.status=?) AND (?::text IS NULL OR e.package_code=?) AND (?::uuid IS NULL OR e.patient_ref=?) AND NOT (e.package_code=ANY(string_to_array(?,','))) "+
   "AND (?::boolean IS NOT TRUE OR EXISTS(SELECT 1 FROM medicuria_specialty.followups f WHERE f.cell_id=e.cell_id AND f.facility_id=e.facility_id AND f.episode_id=e.id AND f.status='SCHEDULED' AND f.due_on<=?::date)) "+
   "ORDER BY e.created_at DESC,e.id LIMIT ?",CALENDAR_ROWS,java.sql.Date.valueOf(day),a.cell(),a.facility(),status,status,packageCode,packageCode,patient,patient,a.permissions().contains(RESTRICTED)?"":String.join(",",confidential(a)),followupDue,java.sql.Date.valueOf(day),limit));
 }
 /**
  * Current standing of a record the owner attested when it was saved. The highest source revision decides: a withdrawal,
  * or a move to another patient or episode, turns a saved link WITHDRAWN. Expiry only limits new links. HISTORICAL rows
  * were never attested.
  */
 private static String ownerStatus(String proof,String module,String kind,String ref){
  return "CASE WHEN "+proof+" IS NULL THEN 'HISTORICAL' WHEN (SELECT c.confirmed AND c.patient_ref=e.patient_ref "+
   "AND (c.episode_id IS NULL OR c.episode_id=e.id) FROM medicuria_specialty.record_correlations c "+
   "WHERE c.cell_id=e.cell_id AND c.facility_id=e.facility_id AND c.owner_module="+module+" AND c.link_kind="+kind+
   " AND c.external_ref="+ref+" ORDER BY c.source_revision DESC LIMIT 1) THEN 'CONFIRMED' ELSE 'WITHDRAWN' END";
 }
 /** One episode with its assessments, follow-ups and linked orders. Needs m17:read. Each link says whether the module that owns the order confirms it. */
 public Map<String,Object> detail(Actor a,UUID id){
  a.require("m17:read");
  return scoped(a,()->{
   var rows=jdbc.query("SELECT id,patient_ref,package_code,pathway_id,referral_ref,CASE WHEN referral_ref IS NOT NULL THEN "+ownerStatus("referral_proof","'M16'","'REFERRAL'","e.referral_ref")+" END AS referral_owner_status,responsible_clinician,team_note,episode_start,status,version,"+
    "enrolled_by,assessed_at,treatment_started_at,closed_by,closed_at,closure_reason_code,transfer_facility,outcome::text AS outcome,created_at,updated_at "+
    "FROM medicuria_specialty.episodes e WHERE cell_id=? AND facility_id=? AND id=?",CALENDAR_ROWS,a.cell(),a.facility(),id);
   if(rows.isEmpty())throw new Problem("not_found");
   open(a,rows.get(0).get("package_code"));
   Map<String,Object> out=new LinkedHashMap<>(rows.get(0));
   out.put("assessments",jdbc.queryForList("SELECT id,kind_code,content::text AS content,content_sha256,supersedes_id,recorded_by,recorded_at FROM medicuria_specialty.assessments WHERE cell_id=? AND facility_id=? AND episode_id=? ORDER BY recorded_at,id",a.cell(),a.facility(),id));
   out.put("followups",jdbc.query("SELECT id,due_on,purpose_code,status,resolved_at FROM medicuria_specialty.followups WHERE cell_id=? AND facility_id=? AND episode_id=? ORDER BY due_on,id",CALENDAR_ROWS,a.cell(),a.facility(),id));
   out.put("orderLinks",jdbc.queryForList("SELECT s.*,(s.owner_status='CONFIRMED') AS owner_verified FROM (SELECT l.id,l.link_kind,l.owner_module,l.external_ref,l.linked_at,"+
    ownerStatus("l.owner_proof","l.owner_module","l.link_kind","l.external_ref")+" AS owner_status FROM medicuria_specialty.order_links l "+
    "JOIN medicuria_specialty.episodes e ON e.cell_id=l.cell_id AND e.facility_id=l.facility_id AND e.id=l.episode_id "+
    "WHERE l.cell_id=? AND l.facility_id=? AND l.episode_id=?) s ORDER BY s.linked_at,s.id",a.cell(),a.facility(),id));
   return out;
  });
 }
 /** The status changes of one episode, newest first. Needs m17:read. */
 public List<Map<String,Object>> transitions(Actor a,UUID id,int limit){
  a.require("m17:read");
  if(limit<1||limit>100)throw new Problem("invalid_limit");
  return scoped(a,()->{
   var found=jdbc.queryForList("SELECT package_code FROM medicuria_specialty.episodes WHERE cell_id=? AND facility_id=? AND id=?",a.cell(),a.facility(),id);
   if(found.isEmpty())throw new Problem("not_found");
   open(a,found.get(0).get("package_code"));
   return jdbc.queryForList("SELECT from_status,to_status,actor_id,version,occurred_at,reason_code FROM medicuria_specialty.transition_events WHERE cell_id=? AND facility_id=? AND episode_id=? ORDER BY version DESC LIMIT ?",
    a.cell(),a.facility(),id,limit);
  });
 }
}
