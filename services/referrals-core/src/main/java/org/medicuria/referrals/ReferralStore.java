package org.medicuria.referrals;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.*;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.referrals.ReferralApplication.*;

/**
 * Database side of referrals. Every query runs with the cell and facility of the signed-in person set for the row rules. A change, its audit record and
 * its outbox event are written in one transaction, and the same idempotency key returns the first answer instead of doing the work twice. Whoever raised
 * an escalation cannot acknowledge it.
 */
@Component
public class ReferralStore{
 public record Reply(int status,Object body){}
 public record Attachment(UUID documentRef,String kindCode,String sha256){}
 public record Request(UUID patientRef,UUID recipientFacility,String reasonCode,
                       String summarySha256,UUID consentProofId,String urgency,
                       Instant responseDeadline,List<Attachment> attachments){}
 public record Action(long expectedVersion,UUID proofId,String reasonCode,String capacityCode,
                      String transportCode,List<String> riskCodes,List<String> outstandingResultCodes,
                      String returnedAdviceSha256){
  public Action(long expectedVersion,UUID proofId){this(expectedVersion,proofId,null);}
  public Action(long expectedVersion,UUID proofId,String reasonCode){
   this(expectedVersion,proofId,reasonCode,null,null,null,null,null);
  }
 }
 public record LinkRequest(UUID encounterRef,UUID appointmentRef){}
 public record EscalationRequest(String level,String reasonCode){}
 /** One notice between the two hospitals of a referral (V563). kind: RECEIVED, INFORMATION_REQUEST, ACCEPTED, DECLINED (receiving side), REMINDER (referring side) or OUTSIDE_REPLY (V569: what a hospital without Medicuria answered, written by the referring side). */
 public record NoticeRequest(String kind,String message,String capacityCode,String reasonCode,Instant appointmentAt){}
 private final JdbcTemplate jdbc;private final JsonMapper json;private final Clock clock;

 // ---------------------------------------------------------------- owner decision 21 December 2026: the doctor's referral rights are a hospital setting
 /** Setting key: may a doctor make a referral urgent, answer a received one and close it (default yes, as drawn). */
 static final String DOCTOR_RIGHTS_KEY="m16.doctor.mayEscalateAnswerClose";
 /** The three rights the setting governs. */
 static final Set<String> DOCTOR_RIGHTS=Set.of("m16:escalate","m16:receiving_review","m16:close");
 /** Deployment seed used until an administrator approves a change (two-person proposal on the register settings page). */
 @Value("${medicuria.referrals.doctor-may-escalate-answer-close:true}") boolean doctorRightsSeed=true;
 /**
  * Refuses one of the three governed rights to a doctor when the hospital has switched the setting off, even though the job grants it.
  * The token carries permissions, not job names: a doctor is the person who writes referrals (m16:create) without the coordinator's
  * m16:authorize. Coordinators keep the right whatever the setting says. Call inside the scoped transaction so row-level security applies.
  */
 void requireDoctorRight(Actor a,String permission){
  if(!DOCTOR_RIGHTS.contains(permission)||!a.permissions().contains("m16:create")||a.permissions().contains("m16:authorize"))return;
  var r=jdbc.queryForList("SELECT value FROM medicuria_referral.register_setting_changes WHERE cell_id=? AND facility_id=? AND setting_key=? AND status='APPROVED' "+
   "ORDER BY decided_at DESC LIMIT 1",a.cell(),a.facility(),DOCTOR_RIGHTS_KEY);
  boolean on=r.isEmpty()?doctorRightsSeed:Boolean.TRUE.equals(r.getFirst().get("value"));
  if(!on)throw new Problem("doctor_referral_right_off");
 }
 // ---------------------------------------------------------------- owner decision 22 December 2026: the doctor sends their own referral
 /** Setting key: does a second person authorise, send and close a referral. No approved row means no (V567 reads the same rows and stamps the answer). */
 static final String SECOND_PERSON_KEY="referral_second_person";
 /** Whether the hospital asks for a second person. Call inside the scoped transaction so row-level security applies. */
 boolean secondPersonNow(Actor a){return settingOn(a,SECOND_PERSON_KEY);}
 /** Setting key: does a referral need the patient's consent proof. No approved row means no; a proof that is given is still checked and kept. */
 static final String CONSENT_KEY="referral_consent_required";
 /** Setting key: is an escalation confirmed by another person than the one who raised it. No approved row means yes (V570 stamps the answer). */
 static final String ESCALATION_KEY="referral_escalation_second_person";
 private boolean settingOn(Actor a,String key){
  return Boolean.TRUE.equals(jdbc.queryForObject("SELECT medicuria_referral.referral_setting_on(?,?,?)",Boolean.class,a.cell(),a.facility(),key));
 }
 private final TransactionTemplate transaction;private final String expectedRole;
 private final org.medicuria.privacyclient.PrivacyGate privacy;
 /** Refuses to start with any database role other than the restricted runtime role, or without the privacy check. */
 public ReferralStore(JdbcTemplate jdbc,JsonMapper json,PlatformTransactionManager manager,
   Clock clock,@Value("${medicuria.referrals.role}")String role,org.medicuria.privacyclient.PrivacyGate privacy){
  if(!"medicuria_referral_runtime".equals(role))throw new IllegalStateException("m16_restricted_role_required");
  this.jdbc=jdbc;this.json=json;this.clock=clock;
  this.expectedRole=role;this.transaction=new TransactionTemplate(manager);this.privacy=java.util.Objects.requireNonNull(privacy);
 }
 public static String sha(String text){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
    .digest(text.getBytes(StandardCharsets.UTF_8)));}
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
   if(!expectedRole.equals(current)||!Boolean.TRUE.equals(restricted))
    throw new Problem("db_role_denied");
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,actor.cell().toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,actor.facility().toString());
   return supplier.get();
  }));
 }
 private String encode(Object x){return json.writeValueAsString(x);}
 private Object decode(String x){return json.readValue(x,Object.class);}
 /**
  * Runs a write once per idempotency key, in one transaction. The command row is locked first, so two copies of the same request cannot both do the
  * work; a repeat gets the stored answer and the same key with other content is refused.
  */
 private Reply command(Actor actor,UUID key,String name,Object payload,Supplier<Reply> work){
  if(key==null)throw new Problem("idempotency_key_required");
  String digest=sha(name+"|"+encode(payload));
  return scoped(actor,()->{
   jdbc.update("INSERT INTO medicuria_referral.commands(cell_id,facility_id,actor_id,command_id,request_hash) "+
    "VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",
    actor.cell(),actor.facility(),actor.id(),key,digest);
   var prior=jdbc.queryForMap("SELECT request_hash,response::text AS response,http_status "+
    "FROM medicuria_referral.commands WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",
    actor.cell(),actor.facility(),actor.id(),key);
   if(!digest.equals(prior.get("request_hash")))throw new Problem("idempotency_collision");
   if(prior.get("http_status")!=null)return new Reply(((Number)prior.get("http_status")).intValue(),
    decode((String)prior.get("response")));
   Reply response=work.get();
   jdbc.update("UPDATE medicuria_referral.commands SET response=?::jsonb,http_status=? "+
    "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    encode(response.body()),response.status(),actor.cell(),actor.facility(),actor.id(),key);
   return response;
  });
 }
 private static String code(String value){
  if(value==null||!value.matches("[A-Z][A-Z0-9_]{1,63}"))
   throw new Problem("invalid_reason_code");
  return value;
 }
 private static void codes(List<String> values,String problem){
  if(values==null||values.size()>32)throw new Problem(problem);
  for(String value:values)if(value==null||!value.matches("[A-Z][A-Z0-9_]{1,63}"))throw new Problem(problem);
 }
 /** The fields UI/UX master M16-S03, S04 and S05 require before the decision, handover or closure can be recorded. */
 private static void requireStepFields(String operation,Action action){
  if(action.capacityCode()!=null||"accept".equals(operation)){
   if(action.capacityCode()==null||!action.capacityCode().matches("[A-Z][A-Z0-9_]{1,63}"))throw new Problem("capacity_required");
  }
  if("transfer".equals(operation)){
   if(action.transportCode()==null||!action.transportCode().matches("[A-Z][A-Z0-9_]{1,63}"))throw new Problem("transport_required");
   codes(action.riskCodes(),"risks_required");
   codes(action.outstandingResultCodes(),"outstanding_results_required");
  }
  if("close".equals(operation)){
   if(action.returnedAdviceSha256()==null||!action.returnedAdviceSha256().matches("[0-9a-f]{64}"))throw new Problem("returned_advice_required");
  }
 }
 private static String hash(String value){
  if(value==null||!value.matches("[0-9a-f]{64}"))throw new Problem("invalid_sha256");
  return value;
 }
 /** M32 authorization for sending a referral summary to another facility. Refused unless M32 explicitly allows it. */
 private void disclosureAllowed(Actor actor,UUID patient){
  try{privacy.require(new org.medicuria.privacyclient.PrivacyGate.Evaluation(actor.cell(),actor.facility(),patient,"referral.disclose"));}
  catch(org.medicuria.privacyclient.PrivacyGate.Denied d){throw new Problem(d.code());}
 }
 /**
  * The proof must exist for exactly this patient, receiving hospital, referral and kind, be valid now, not revoked, and not come from the caller. The
  * lock keeps it from being revoked while it is being used.
  */
 void proof(Actor actor,UUID proof,UUID patient,UUID recipient,UUID referral,String kind){
  if(proof==null||patient==null||recipient==null)throw new Problem("evidence_unavailable");
  jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?::text,16))",proof.toString());
  var found=jdbc.queryForList("SELECT proof_id FROM medicuria_referral.authority_proofs WHERE "+
   "cell_id=? AND facility_id=? AND proof_id=? AND patient_ref=? "+
   "AND recipient_facility=? AND referral_id IS NOT DISTINCT FROM ?::uuid "+
   "AND kind=? AND external_actor<>? AND revoked_at IS NULL "+
   "AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",
   actor.cell(),actor.facility(),proof,patient,recipient,referral,kind,actor.id());
  if(found.size()!=1)throw new Problem("evidence_unavailable");
 }
 private Map<String,Object> row(Actor a,UUID id){
  try{return jdbc.queryForMap("SELECT * FROM medicuria_referral.referrals WHERE "+
    "cell_id=? AND facility_id=? AND id=? FOR UPDATE",a.cell(),a.facility(),id);
  }catch(EmptyResultDataAccessException e){throw new Problem("not_found");}
 }
 private void history(Actor actor,UUID key,UUID id,String before,String after,long version,UUID proof){history(actor,key,id,before,after,version,proof,null);}
 /** Writes the status history, the audit row and the outbox row of one change, in the transaction of that change. */
 private void history(Actor actor,UUID key,UUID id,String before,String after,long version,UUID proof,String reason){
  UUID event=UUID.randomUUID(),transition=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_referral.transition_events(id,cell_id,facility_id,"+
   "referral_id,from_status,to_status,actor_id,version,proof_id,reason_code) "+
   "VALUES(?,?,?,?,?,?,?,?,?,?)",
   transition,actor.cell(),actor.facility(),id,before,after,actor.id(),version,proof,reason);
  jdbc.update("INSERT INTO medicuria_referral.audit_events(id,cell_id,facility_id,aggregate_id,"+
   "action,version,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?)",
   event,actor.cell(),actor.facility(),id,after,version,actor.id(),key);
  jdbc.update("INSERT INTO medicuria_referral.outbox(id,cell_id,facility_id,aggregate_id,"+
   "event_type,payload) VALUES(?,?,?,?,?,?::jsonb)",
   event,actor.cell(),actor.facility(),id,"m16.referral."+after,
   encode(Map.of("id",id.toString(),"status",after,"version",version)));
 }
 private Reply result(int status,UUID id,String state,long version){
  return new Reply(status,Map.of("id",id.toString(),"status",state,"version",version));
 }
 /** What the notices (V563) say about a listed referral. A refused and resent referral starts again: while it is SENT only notices of the present version count. */
 static final String NOTICE_COLUMNS=notice("max(n.recorded_at)","n.kind='RECEIVED'","received_at")+
  notice("max(n.recorded_at)","n.kind='REMINDER'","reminded_at")+
  notice("max(n.recorded_at)","n.kind='INFORMATION_REQUEST'","information_requested_at")+
  // the newest answer of the receiving hospital: ACCEPTED or DECLINED
  notice("(array_agg(n.kind ORDER BY n.recorded_at DESC))[1]","n.kind IN('ACCEPTED','DECLINED')","receiver_answer")+
  // 'EMERGENCY' sorts before 'URGENT', so min() is the highest level raised; it stays for the whole life of the referral
  ",(SELECT min(n.level) FROM medicuria_referral.referral_notices n WHERE n.cell_id=referrals.cell_id AND n.sender_facility=referrals.facility_id AND n.referral_id=referrals.id) AS raised_urgency";
 private static String notice(String value,String kinds,String name){
  return ",(SELECT "+value+" FROM medicuria_referral.referral_notices n WHERE n.cell_id=referrals.cell_id AND n.sender_facility=referrals.facility_id "+
   "AND n.referral_id=referrals.id AND "+kinds+" AND (n.referral_version=referrals.version OR referrals.status<>'SENT')) AS "+name;
 }
 public List<Map<String,Object>> list(Actor a,int limit){return list(a,limit,null);}
 /** Referrals written at this hospital, newest first, all or of one status. Needs m16:read. */
 public List<Map<String,Object>> list(Actor a,int limit,String status){
  a.require("m16:read");
  if(status!=null&&!STATUSES.contains(status))throw new Problem("invalid_status");
  if(limit<1||limit>100)throw new Problem("invalid_limit");
  return scoped(a,()->jdbc.queryForList("SELECT id,patient_ref,recipient_facility,reason_code,"+
   "summary_sha256,status,version,created_at,updated_at,urgency,response_deadline,owner_side FROM medicuria_referral.referrals "+
   "WHERE cell_id=? AND facility_id=? AND (?::text IS NULL OR status=?) ORDER BY created_at DESC,id LIMIT ?",
   a.cell(),a.facility(),status,status,limit));
 }
 /** Keyset (cursor) page over the scoped referrals; ordered like list(): newest first, id ascending as the tie-break. */
 public Map<String,Object> page(Actor a,int limit,String cursor){return page(a,limit,cursor,null);}
 public Map<String,Object> page(Actor a,int limit,String cursor,String status){return page(a,limit,cursor,status,null);}
 /** With a patient, only that patient's referrals: a chart never picks them out of the hospital's newest ones. */
 public Map<String,Object> page(Actor a,int limit,String cursor,String status,String patient){
  a.require("m16:read");
  if(patient!=null&&!patient.matches("[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"))throw new Problem("invalid_patient");
  if(status!=null&&!STATUSES.contains(status))throw new Problem("invalid_status");
  if(limit<1||limit>100)throw new Problem("invalid_limit");
  final java.sql.Timestamp after;final UUID afterId;
  if(cursor==null||cursor.isEmpty()){after=null;afterId=null;}
  else{
   if(!cursor.matches("[A-Za-z0-9_-]{20,120}"))throw new Problem("invalid_cursor");
   try{
    String[] parts=new String(Base64.getUrlDecoder().decode(cursor),java.nio.charset.StandardCharsets.UTF_8).split("[|]");
    if(parts.length!=3||!parts[0].equals("referrals"))throw new Problem("invalid_cursor");
    after=java.sql.Timestamp.from(java.time.Instant.parse(parts[1]));afterId=UUID.fromString(parts[2]);
   }catch(IllegalArgumentException|java.time.format.DateTimeParseException e){throw new Problem("invalid_cursor");}
  }
  final String columns="id,patient_ref,recipient_facility,reason_code,summary_sha256,status,version,created_at,updated_at,urgency,response_deadline,owner_side,creator_id"+NOTICE_COLUMNS;
  return scoped(a,()->{
   List<Map<String,Object>> rows=after==null
    ?jdbc.queryForList("SELECT "+columns+" FROM medicuria_referral.referrals WHERE cell_id=? AND facility_id=? AND (?::text IS NULL OR status=?) AND (?::text IS NULL OR lower(patient_ref::text)=lower(?)) ORDER BY created_at DESC,id LIMIT ?",a.cell(),a.facility(),status,status,patient,patient,limit+1)
    :jdbc.queryForList("SELECT "+columns+" FROM medicuria_referral.referrals WHERE cell_id=? AND facility_id=? AND (?::text IS NULL OR status=?) AND (?::text IS NULL OR lower(patient_ref::text)=lower(?)) AND (created_at<? OR (created_at=? AND id>?)) ORDER BY created_at DESC,id LIMIT ?",
      a.cell(),a.facility(),status,status,patient,patient,after,after,afterId,limit+1);
   boolean more=rows.size()>limit;
   List<Map<String,Object>> items=more?new ArrayList<>(rows.subList(0,limit)):rows;
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("items",items);
   if(more){
    var last=items.get(items.size()-1);
    String raw="referrals|"+((java.sql.Timestamp)last.get("created_at")).toInstant()+"|"+last.get("id");
    out.put("nextCursor",Base64.getUrlEncoder().withoutPadding().encodeToString(raw.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
   }
   return out;
  });
 }

 /**
  * 19 Dec, My reports: how many referrals the signed-in person created in [from,to). Bound to the caller (creator_id), never a query field;
  * drafts withdrawn before authorization still count as written. At most 93 days. No patient data is returned.
  */
 public Map<String,Object> myTotals(Actor a,java.time.Instant from,java.time.Instant to){
  a.require("m16:read");
  if(from==null||to==null||!from.isBefore(to)||java.time.Duration.between(from,to).toDays()>93)throw new Problem("invalid_period");
  return scoped(a,()->{
   Long created=jdbc.queryForObject("SELECT count(*) FROM medicuria_referral.referrals WHERE cell_id=? AND facility_id=? AND creator_id=? AND created_at>=? AND created_at<?",
    Long.class,a.cell(),a.facility(),a.id(),java.sql.Timestamp.from(from),java.sql.Timestamp.from(to));
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("from",from.toString());out.put("to",to.toString());out.put("referralsCreated",created==null?0L:created);
   return out;
  });
 }

 private static final Set<String> URGENCIES=Set.of("ROUTINE","URGENT","EMERGENCY");
 private static final Set<String> STATUSES=Set.of("DRAFT","AUTHORIZED","SENT","ACCEPTED","REJECTED","TRANSFERRED","ATTENDED","CLOSED","CANCELLED","WITHDRAWN");
 /** Single scoped referral for the preparation/review/closure screens: state, set-once links, open escalations and the latest recorded reason. Proof ids are never exposed. */
 public Map<String,Object> detail(Actor a,UUID id){
  a.require("m16:read");
  return scoped(a,()->{
   List<Map<String,Object>> rows=jdbc.queryForList("SELECT id,patient_ref,recipient_facility,reason_code,summary_sha256,status,version,"+
    "authorized_by,sent_by,acceptance_actor,decision,decision_at,transferred_at,attended_at,closed_at,created_at,updated_at,urgency,response_deadline,owner_side,reopened_by "+
    "FROM medicuria_referral.referrals WHERE cell_id=? AND facility_id=? AND id=?",a.cell(),a.facility(),id);
   if(rows.isEmpty())throw new Problem("not_found");
   Map<String,Object> out=new LinkedHashMap<>(rows.get(0));
   var link=jdbc.queryForList("SELECT encounter_ref,appointment_ref,linked_at FROM medicuria_referral.referral_links WHERE cell_id=? AND facility_id=? AND referral_id=?",a.cell(),a.facility(),id);
   out.put("link",link.isEmpty()?null:link.get(0));
   // The receiving hospital by name (V568), for the letter; null when it is only known by its identifier.
   out.put("recipientName",jdbc.queryForList("SELECT name||CASE WHEN town='' THEN '' ELSE ', '||town END FROM medicuria_referral.receiving_hospitals WHERE cell_id=? AND facility_id=? AND hospital_id=?",
    String.class,a.cell(),a.facility(),out.get("recipient_facility")).stream().findFirst().orElse(null));
   // V569: a hospital without Medicuria receives nothing by itself; the page then asks for the letter and the telephone.
   out.put("recipientOutside",outside(a,(UUID)out.get("recipient_facility")));
   out.put("openEscalations",jdbc.queryForObject("SELECT count(*) FROM medicuria_referral.referral_escalations WHERE cell_id=? AND facility_id=? AND referral_id=? AND acknowledged_at IS NULL",Long.class,a.cell(),a.facility(),id));
   var reason=jdbc.queryForList("SELECT reason_code FROM medicuria_referral.transition_events WHERE cell_id=? AND facility_id=? AND referral_id=? AND reason_code IS NOT NULL ORDER BY version DESC LIMIT 1",a.cell(),a.facility(),id);
   out.put("lastTransitionReason",reason.isEmpty()?null:reason.get(0).get("reason_code"));
   out.put("attachments",jdbc.queryForList("SELECT document_ref,kind_code,digest_sha256,added_at FROM medicuria_referral.referral_attachments WHERE cell_id=? AND facility_id=? AND referral_id=? ORDER BY added_at,document_ref",a.cell(),a.facility(),id));
   out.put("stepDetails",jdbc.queryForList("SELECT version,capacity_code,transport_code,array_to_string(risk_codes,',') AS risk_codes,array_to_string(outstanding_result_codes,',') AS outstanding_result_codes,returned_advice_sha256,recorded_at FROM medicuria_referral.transition_details WHERE cell_id=? AND facility_id=? AND referral_id=? ORDER BY version DESC",a.cell(),a.facility(),id));
   return out;
  });
 }
 /** The status changes of one referral, newest first. Needs m16:read. */
 public List<Map<String,Object>> transitions(Actor a,UUID referral,int limit){
  a.require("m16:read");
  if(limit<1||limit>100)throw new Problem("invalid_limit");
  return scoped(a,()->{
   // Only shown, so the referral is not locked: reading its history never waits for a decision, and a decision never waits for a reader.
   if(jdbc.queryForList("SELECT 1 FROM medicuria_referral.referrals WHERE cell_id=? AND facility_id=? AND id=?",a.cell(),a.facility(),referral).isEmpty())
    throw new Problem("not_found");
   return jdbc.queryForList("SELECT from_status,to_status,actor_id,version,occurred_at,reason_code "+
    "FROM medicuria_referral.transition_events WHERE cell_id=? AND facility_id=? AND referral_id=? "+
    "ORDER BY version DESC LIMIT ?",a.cell(),a.facility(),referral,limit);
  });
 }
 /** A concurrent submit and reconciliation contend on the same existing primary key.
  * The losing submit can never create a referral after the UI learns it was retired. */
 public Map<String,String> reconcileCommand(Actor a,UUID key){
  a.require("m16:read");
  String retiredHash=sha("m16/retired-command/v1");
  return scoped(a,()->{
   jdbc.update("INSERT INTO medicuria_referral.commands(cell_id,facility_id,actor_id,command_id,request_hash,response,http_status) "+
    "VALUES(?,?,?,?,?,'{}'::jsonb,409) ON CONFLICT DO NOTHING",a.cell(),a.facility(),a.id(),key,retiredHash);
   var previous=jdbc.queryForMap("SELECT request_hash,http_status FROM medicuria_referral.commands "+
    "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",a.cell(),a.facility(),a.id(),key);
   if(retiredHash.equals(previous.get("request_hash")))return Map.of("outcome","retired");
   if(!(previous.get("http_status") instanceof Number status)||status.intValue()<200||status.intValue()>=300)
    throw new Problem("command_outcome_unavailable");
   return Map.of("outcome","recorded");
  });
 }
 /**
  * Writes a referral to another hospital as a draft. Needs m16:create. Urgency and a response deadline in the future are required; a consent proof is
  * checked when the hospital requires one or when one is given. Attachments are references with fingerprints, not files.
  */
 public Reply create(Actor a,UUID key,Request req){
  a.require("m16:create");
  if(req==null||req.patientRef()==null||req.recipientFacility()==null||
     req.recipientFacility().equals(a.facility()))
   throw new Problem("invalid_referral");
  return command(a,key,"CREATE",req,()->{
   code(req.reasonCode());hash(req.summarySha256());
   if(req.urgency()==null||!URGENCIES.contains(req.urgency()))throw new Problem("invalid_urgency");
   if(req.responseDeadline()==null||!req.responseDeadline().isAfter(clock.instant()))throw new Problem("invalid_response_deadline");
   List<Attachment> attachments=req.attachments()==null?List.of():req.attachments();
   if(attachments.size()>20)throw new Problem("invalid_attachment");
   var documents=new HashSet<UUID>();
   for(Attachment x:attachments){
    if(x==null||x.documentRef()==null||!documents.add(x.documentRef())||x.kindCode()==null||!x.kindCode().matches("[A-Z][A-Z0-9_]{1,63}")
      ||x.sha256()==null||!x.sha256().matches("[0-9a-f]{64}"))throw new Problem("invalid_attachment");
   }
   if(req.consentProofId()!=null||settingOn(a,CONSENT_KEY))proof(a,req.consentProofId(),req.patientRef(),req.recipientFacility(),null,"PATIENT_CONSENT");
   UUID uuid=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_referral.referrals(id,cell_id,facility_id,patient_ref,"+
    "recipient_facility,reason_code,summary_sha256,consent_proof_id,creator_id,urgency,response_deadline) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    uuid,a.cell(),a.facility(),req.patientRef(),req.recipientFacility(),req.reasonCode(),
    req.summarySha256(),req.consentProofId(),a.id(),req.urgency(),java.sql.Timestamp.from(req.responseDeadline()));
   history(a,key,uuid,"NONE","DRAFT",1,req.consentProofId());
   for(Attachment x:attachments)
    jdbc.update("INSERT INTO medicuria_referral.referral_attachments(cell_id,facility_id,referral_id,document_ref,kind_code,digest_sha256,added_by) VALUES(?,?,?,?,?,?,?)",
     a.cell(),a.facility(),uuid,x.documentRef(),x.kindCode(),x.sha256(),a.id());
   return result(201,uuid,"DRAFT",1);
  });
 }
 /**
  * Moves a referral one step: authorise, send, accept, reject, transfer, attend, close, cancel, withdraw or reopen. Each step has its own right, an
  * allowed earlier status and, where needed, a proof. Before authorising or sending, the patient's consent to share is checked. Some second-person rules
  * always hold; the others follow the hospital's setting.
  */
 public Reply act(Actor a,UUID key,UUID id,String operation,Action action){
  String permission=switch(operation){
   case "authorize"->"m16:authorize";case "send"->"m16:send";
   case "accept","reject"->"m16:receiving_review";
   case "transfer"->"m16:transfer";case "attend"->"m16:attend";
   case "close","close-outside"->"m16:close";case "cancel"->"m16:cancel";case "withdraw"->"m16:withdraw";
   case "reopen"->"m16:create";
   default->throw new Problem("invalid_action");
  };
  // A doctor who writes and sends referrals (m16:create, m16:send) may also authorise their OWN one, unless the hospital wants a second person. They do
  // not get m16:authorize, which opens everybody's referrals and marks a coordinator.
  boolean ownOnly="authorize".equals(operation)&&!a.permissions().contains(permission);
  if(ownOnly){a.require("m16:create");a.require("m16:send");}else a.require(permission);
  if(action!=null&&action.reasonCode()!=null)code(action.reasonCode());
  if(Set.of("withdraw","reject","reopen").contains(operation)&&(action==null||action.reasonCode()==null))throw new Problem("reason_required");
  if(action==null||action.expectedVersion()<1)throw new Problem("invalid_version");
  requireStepFields(operation,action);
  return command(a,key,"ACTION_"+operation,List.of(id,action),()->{
   requireDoctorRight(a,permission);
   var r=row(a,id);
   boolean second=secondPersonNow(a);
   if(ownOnly&&(second||!a.id().equals(r.get("creator_id"))))throw new Problem("permission_denied");
   if(((Number)r.get("version")).longValue()!=action.expectedVersion())
    throw new Problem("stale_version");
   String previous=(String)r.get("status");
   String target=switch(operation){
    case "authorize"->"AUTHORIZED";case "send"->"SENT";
    case "accept"->"ACCEPTED";case "reject"->"REJECTED";
    case "transfer"->"TRANSFERRED";case "attend"->"ATTENDED";
    case "close","close-outside"->"CLOSED";case "cancel"->"CANCELLED";case "withdraw"->"WITHDRAWN";
    case "reopen"->"DRAFT";
    default->throw new Problem("invalid_action");
   };
   // V569: a referral to a hospital without Medicuria ends on the reply written here; no proof can be issued for it. The database asks the same.
   boolean onReply="close-outside".equals(operation);
   boolean allowed=onReply?"SENT".equals(previous):switch(previous){
    case "DRAFT"->Set.of("AUTHORIZED","CANCELLED").contains(target);
    case "AUTHORIZED"->Set.of("SENT","CANCELLED","WITHDRAWN").contains(target);
    case "SENT"->Set.of("ACCEPTED","REJECTED","WITHDRAWN").contains(target);
    case "REJECTED"->Set.of("DRAFT","WITHDRAWN").contains(target);
    case "ACCEPTED"->"TRANSFERRED".equals(target);
    case "TRANSFERRED"->"ATTENDED".equals(target);
    case "ATTENDED"->"CLOSED".equals(target);
    default->false;
   };
   if(!allowed)throw new Problem("invalid_transition");
   UUID patient=(UUID)r.get("patient_ref"),recipient=(UUID)r.get("recipient_facility");
   if(onReply){
    if(!outside(a,recipient))throw new Problem("hospital_on_medicuria");
    var reply=jdbc.queryForList("SELECT id,reason_code FROM medicuria_referral.referral_notices WHERE cell_id=? AND sender_facility=? AND referral_id=? AND referral_version=? AND kind='OUTSIDE_REPLY' "+
     "ORDER BY recorded_at DESC,id LIMIT 1",a.cell(),a.facility(),id,action.expectedVersion());
    if(reply.isEmpty())throw new Problem("outside_reply_required");
    jdbc.update("UPDATE medicuria_referral.referrals SET status='CLOSED',version=version+1,closed_by=?,closed_at=clock_timestamp(),closed_on_reply=?,updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",
     a.id(),reply.getFirst().get("id"),id,a.cell(),a.facility());
    history(a,key,id,previous,target,action.expectedVersion()+1,null,(String)reply.getFirst().get("reason_code"));
    return result(200,id,target,action.expectedVersion()+1);
   }
   UUID consent=(UUID)r.get("consent_proof_id"),evidence=action.proofId();
   if(Set.of("AUTHORIZED","SENT").contains(target)){
    if(settingOn(a,CONSENT_KEY))proof(a,consent,patient,recipient,null,"PATIENT_CONSENT");
    disclosureAllowed(a,patient);
   }
   if(second&&"AUTHORIZED".equals(target)&&(a.id().equals(r.get("creator_id"))||a.id().equals(r.get("reopened_by")))||
      second&&"SENT".equals(target)&&a.id().equals(r.get("authorized_by"))||
      // Nobody answers a referral they wrote themselves; V566 enforces the same rule in the database.
      Set.of("ACCEPTED","REJECTED").contains(target)&&a.id().equals(r.get("creator_id"))||
      "TRANSFERRED".equals(target)&&a.id().equals(r.get("acceptance_actor"))||
      second&&"CLOSED".equals(target)&&a.id().equals(r.get("attended_by")))
    throw new Problem("independent_checker_required");
   if(Set.of("ACCEPTED","REJECTED").contains(target))
    proof(a,evidence,patient,recipient,id,"RECEIVING_DECISION");
   if("TRANSFERRED".equals(target))
    proof(a,evidence,patient,recipient,id,"HANDOVER_RECEIPT");
   if("ATTENDED".equals(target)||"CLOSED".equals(target))
    proof(a,"CLOSED".equals(target)?(UUID)r.get("followup_proof_id"):evidence,
      patient,recipient,id,"FOLLOWUP_VERIFICATION");
   if("CLOSED".equals(target)&&r.get("followup_proof_id")==null)
    throw new Problem("evidence_unavailable");
   String changes=switch(target){
    case "AUTHORIZED"->"authorized_by=?";
    case "SENT"->"sent_by=?";
    case "ACCEPTED","REJECTED"->"acceptance_actor=?";
    case "TRANSFERRED"->"transfer_actor=?";
    case "ATTENDED"->"attended_by=?";
    case "CLOSED"->"closed_by=?";
    default->"updated_at=clock_timestamp()";
   };
   if("DRAFT".equals(target)){
    jdbc.update("UPDATE medicuria_referral.referrals SET status='DRAFT',version=version+1,reopened_by=?,authorized_by=NULL,"+
     "sent_by=NULL,acceptance_actor=NULL,receiving_proof_id=NULL,decision=NULL,decision_at=NULL,"+
     "updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",
     a.id(),id,a.cell(),a.facility());
   }else if(target.equals("CANCELLED")||target.equals("WITHDRAWN")){
    jdbc.update("UPDATE medicuria_referral.referrals SET status=?,version=version+1,"+
     "updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",
     target,id,a.cell(),a.facility());
   }else{
    jdbc.update("UPDATE medicuria_referral.referrals SET status=?,version=version+1,"+changes+","+
     ("ACCEPTED".equals(target)||"REJECTED".equals(target)?"receiving_proof_id=?,decision=?,decision_at=clock_timestamp(),":
      "TRANSFERRED".equals(target)?"handover_proof_id=?,transferred_at=clock_timestamp(),":
      "ATTENDED".equals(target)?"followup_proof_id=?,attended_at=clock_timestamp(),":
      "CLOSED".equals(target)?"closed_at=clock_timestamp(),":"")+
     "updated_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=?",
     params(target,a,id,evidence));
   }
   history(a,key,id,previous,target,action.expectedVersion()+1,evidence,action.reasonCode());
   if(action.capacityCode()!=null||action.transportCode()!=null||action.returnedAdviceSha256()!=null)
    jdbc.update("INSERT INTO medicuria_referral.transition_details(cell_id,facility_id,referral_id,version,capacity_code,transport_code,"+
     "risk_codes,outstanding_result_codes,returned_advice_sha256,recorded_by) VALUES(?,?,?,?,?,?,string_to_array(?,','),string_to_array(?,','),?,?)",
     a.cell(),a.facility(),id,action.expectedVersion()+1,action.capacityCode(),action.transportCode(),
     action.riskCodes()==null?null:String.join(",",action.riskCodes()),
     action.outstandingResultCodes()==null?null:String.join(",",action.outstandingResultCodes()),
     action.returnedAdviceSha256(),a.id());
   return result(200,id,target,action.expectedVersion()+1);
  });
 }

 private static final Set<String> TERMINAL=Set.of("CLOSED","CANCELLED","REJECTED","WITHDRAWN");
 /** Binds the referral once to the sender-side encounter and/or appointment (opaque ids). Immutable afterwards. */
 public Reply link(Actor a,UUID key,UUID id,LinkRequest req){
  a.require("m16:link");
  if(req==null||(req.encounterRef()==null&&req.appointmentRef()==null))throw new Problem("invalid_link");
  return command(a,key,"LINK",List.of(id,req),()->{
   var r=row(a,id);
   if(TERMINAL.contains((String)r.get("status")))throw new Problem("referral_terminal");
   if(!jdbc.queryForList("SELECT 1 FROM medicuria_referral.referral_links WHERE cell_id=? AND facility_id=? AND referral_id=?",a.cell(),a.facility(),id).isEmpty())
    throw new Problem("already_linked");
   jdbc.update("INSERT INTO medicuria_referral.referral_links(cell_id,facility_id,referral_id,encounter_ref,appointment_ref,linked_by) VALUES(?,?,?,?,?,?)",
    a.cell(),a.facility(),id,req.encounterRef(),req.appointmentRef(),a.id());
   return new Reply(201,Map.of("id",id.toString(),"linked",true));
  });
 }
 /** The visit and the appointment tied to a referral. Needs m16:read. */
 public Map<String,Object> links(Actor a,UUID id){
  a.require("m16:read");
  return scoped(a,()->{
   var rows=jdbc.queryForList("SELECT encounter_ref,appointment_ref,linked_at FROM medicuria_referral.referral_links WHERE cell_id=? AND facility_id=? AND referral_id=?",a.cell(),a.facility(),id);
   if(rows.isEmpty())throw new Problem("not_found");
   Map<String,Object> out=new LinkedHashMap<>();var m=rows.get(0);
   out.put("encounterRef",m.get("encounter_ref")==null?null:m.get("encounter_ref").toString());
   out.put("appointmentRef",m.get("appointment_ref")==null?null:m.get("appointment_ref").toString());
   out.put("linkedAt",String.valueOf(m.get("linked_at")));
   return out;
  });
 }
 /** Raises an audited escalation flag on a live referral. Bypasses no safeguard; needs an independent acknowledgement. */
 public Reply escalate(Actor a,UUID key,UUID id,EscalationRequest req){
  a.require("m16:escalate");
  if(req==null||!Set.of("URGENT","EMERGENCY").contains(req.level()))throw new Problem("invalid_escalation");
  return command(a,key,"ESCALATE",List.of(id,req),()->{
   requireDoctorRight(a,"m16:escalate");
   code(req.reasonCode());
   var r=row(a,id);
   if(TERMINAL.contains((String)r.get("status")))throw new Problem("referral_terminal");
   UUID eid=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_referral.referral_escalations(id,cell_id,facility_id,referral_id,level,reason_code,raised_by) VALUES(?,?,?,?,?,?,?)",
    eid,a.cell(),a.facility(),id,req.level(),req.reasonCode(),a.id());
   UUID event=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_referral.audit_events(id,cell_id,facility_id,aggregate_id,action,version,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?)",
    event,a.cell(),a.facility(),id,"ESCALATED",((Number)r.get("version")).longValue(),a.id(),key);
   jdbc.update("INSERT INTO medicuria_referral.outbox(id,cell_id,facility_id,aggregate_id,event_type,payload) VALUES(?,?,?,?,?,?::jsonb)",
    event,a.cell(),a.facility(),id,"m16.referral.escalated",encode(Map.of("id",id.toString(),"escalationId",eid.toString(),"level",req.level())));
   // Once the referral has left, the receiving hospital sees the new urgency too. The escalation above is its audit and outbox record.
   if(Set.of("SENT","ACCEPTED","TRANSFERRED","ATTENDED").contains((String)r.get("status")))
    insertNotice(a,id,a.facility(),(UUID)r.get("recipient_facility"),((Number)r.get("version")).longValue(),"URGENT",req.level(),new NoticeRequest("URGENT",null,null,req.reasonCode(),null));
   return new Reply(201,Map.of("escalationId",eid.toString(),"referralId",id.toString(),"level",req.level()));
  });
 }
 /** Confirms that an escalation was seen. Needs m16:escalation_ack and, while the hospital asks for it, another person than the one who raised it. An escalation is confirmed once. */
 public Reply acknowledgeEscalation(Actor a,UUID key,UUID escalationId){
  a.require("m16:escalation_ack");
  return command(a,key,"ESCALATION_ACK",escalationId,()->{
   List<Map<String,Object>> rows=jdbc.queryForList("SELECT raised_by,acknowledged_at,referral_id FROM medicuria_referral.referral_escalations WHERE cell_id=? AND facility_id=? AND id=? FOR UPDATE",a.cell(),a.facility(),escalationId);
   if(rows.isEmpty())throw new Problem("not_found");
   var e=rows.get(0);
   if(e.get("acknowledged_at")!=null)throw new Problem("already_acknowledged");
   if(a.id().equals(e.get("raised_by"))&&Boolean.TRUE.equals(jdbc.queryForObject("SELECT medicuria_referral.escalation_needs_second(?,?)",Boolean.class,a.cell(),a.facility())))throw new Problem("independent_checker_required");
   jdbc.update("UPDATE medicuria_referral.referral_escalations SET acknowledged_by=?,acknowledged_at=clock_timestamp() WHERE id=? AND cell_id=? AND facility_id=? AND acknowledged_at IS NULL",
    a.id(),escalationId,a.cell(),a.facility());
   UUID event=UUID.randomUUID();
   long referralVersion=jdbc.queryForObject("SELECT version FROM medicuria_referral.referrals WHERE cell_id=? AND facility_id=? AND id=?",Long.class,a.cell(),a.facility(),e.get("referral_id"));
   jdbc.update("INSERT INTO medicuria_referral.audit_events(id,cell_id,facility_id,aggregate_id,action,version,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?)",
    event,a.cell(),a.facility(),e.get("referral_id"),"ESCALATION_ACKNOWLEDGED",referralVersion,a.id(),key);
   jdbc.update("INSERT INTO medicuria_referral.outbox(id,cell_id,facility_id,aggregate_id,event_type,payload) VALUES(?,?,?,?,?,?::jsonb)",
    event,a.cell(),a.facility(),e.get("referral_id"),"m16.referral.escalation_acknowledged",encode(Map.of("escalationId",escalationId.toString())));
   return new Reply(200,Map.of("escalationId",escalationId.toString(),"acknowledged",true));
  });
 }
 public List<Map<String,Object>> escalations(Actor a,UUID id){
  a.require("m16:read");
  return scoped(a,()->jdbc.queryForList("SELECT id,level,reason_code,raised_by,raised_at,acknowledged_by,acknowledged_at FROM medicuria_referral.referral_escalations WHERE cell_id=? AND facility_id=? AND referral_id=? ORDER BY raised_at DESC,id",a.cell(),a.facility(),id));
 }
 /** V569: true for a hospital that does not use Medicuria. The database function is the one place that decides. */
 private boolean outside(Actor a,UUID hospital){
  return Boolean.TRUE.equals(jdbc.queryForObject("SELECT medicuria_referral.hospital_is_outside(?,?,?)",Boolean.class,a.cell(),a.facility(),hospital));
 }
 private static final Set<String> RECEIVER_NOTICES=Set.of("RECEIVED","INFORMATION_REQUEST","ACCEPTED","DECLINED"),SENDER_NOTICES=Set.of("REMINDER","OUTSIDE_REPLY");
 /**
  * Records one notice about a referral that is SENT. The receiving hospital confirms receipt, asks for more information or gives its answer
  * (m16:receiving_review); the referring hospital reminds, and writes the reply of a hospital without Medicuria (m16:send). The referral row is never changed here: ACCEPTED or DECLINED is the
  * receiver's answer, and the referral still needs its issued receiving proof to move on (act, accept or reject).
  */
 public Reply notice(Actor a,UUID key,UUID id,NoticeRequest req){
  if(req==null||req.kind()==null||!(RECEIVER_NOTICES.contains(req.kind())||SENDER_NOTICES.contains(req.kind())))throw new Problem("invalid_notice");
  boolean receiver=RECEIVER_NOTICES.contains(req.kind());
  a.require(receiver?"m16:receiving_review":"m16:send");
  String message=req.message()==null||req.message().isBlank()?null:req.message().strip();
  if(message!=null&&(message.length()>1000||message.chars().anyMatch(c->c<32&&c!='\n'||c==127)))throw new Problem("invalid_message");
  if(message==null&&Set.of("INFORMATION_REQUEST","DECLINED","OUTSIDE_REPLY").contains(req.kind()))throw new Problem("message_required");
  if("OUTSIDE_REPLY".equals(req.kind())&&req.reasonCode()==null)throw new Problem("reason_required");
  if(req.capacityCode()!=null)code(req.capacityCode());
  if(req.reasonCode()!=null)code(req.reasonCode());
  boolean accepted="ACCEPTED".equals(req.kind());
  if(accepted&&req.appointmentAt()==null)throw new Problem("appointment_required");
  if(!accepted&&req.appointmentAt()!=null)throw new Problem("invalid_notice");
  NoticeRequest clean=new NoticeRequest(req.kind(),message,req.capacityCode(),req.reasonCode(),req.appointmentAt());
  return command(a,key,"NOTICE",List.of(id,clean),()->{
   if(receiver)requireDoctorRight(a,"m16:receiving_review");
   // Checked inside the command, so a retry after a lost reply still gets its first answer when the time has passed since.
   if(accepted&&!req.appointmentAt().isAfter(clock.instant()))throw new Problem("invalid_appointment");
   return noticeInside(a,key,id,clean,receiver);
  });
 }
 /**
  * The drawn Acceptance page answers a referral received from another hospital (V564): the receiving person and the place are the message.
  * Runs inside the caller's transaction and command; the caller has checked m16:receiving_review through the drawn step.
  */
 void answerReceived(Actor a,UUID key,UUID id,boolean accept,String message){
  a.require("m16:receiving_review");
  requireDoctorRight(a,"m16:receiving_review");
  String text=message==null?"":message.strip();
  if(text.isEmpty())throw new Problem("message_required");
  noticeInside(a,key,id,new NoticeRequest(accept?"ACCEPTED":"DECLINED",text.length()>1000?text.substring(0,1000):text,null,null,null),true);
 }
 /**
  * Records a notice between the two hospitals about a sent referral, by the sender or the receiver. The receiver answers once; a repeated receipt
  * changes nothing.
  */
 private Reply noticeInside(Actor a,UUID key,UUID id,NoticeRequest clean,boolean receiver){
   var rows=jdbc.queryForList("SELECT facility_id,recipient_facility,status,version FROM medicuria_referral.referrals WHERE cell_id=? AND id=? AND "+
    (receiver?"recipient_facility":"facility_id")+"=?",a.cell(),id,a.facility());
   if(rows.isEmpty())throw new Problem("not_found");
   var r=rows.get(0);
   if(!"SENT".equals(r.get("status")))throw new Problem("invalid_transition");
   UUID sender=(UUID)r.get("facility_id"),recipient=(UUID)r.get("recipient_facility");
   long version=((Number)r.get("version")).longValue();
   if("OUTSIDE_REPLY".equals(clean.kind())&&!outside(a,recipient))throw new Problem("hospital_on_medicuria");
   if(receiver){
    // One person at a time per referral on the receiving side, so the receipt is written once.
    jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,16))::text","m16|notice|"+id);
    var kinds=jdbc.queryForList("SELECT kind FROM medicuria_referral.referral_notices WHERE cell_id=? AND sender_facility=? AND referral_id=? AND referral_version=?",
     String.class,a.cell(),sender,id,version);
    if(kinds.contains("ACCEPTED")||kinds.contains("DECLINED"))throw new Problem("already_answered");
    boolean received=kinds.contains("RECEIVED"),receipt="RECEIVED".equals(clean.kind());
    if(received&&receipt)return new Reply(200,Map.of("id",id.toString(),"kind","RECEIVED","version",version));
    // Whoever answers has received it: the receipt is recorded first, as its own step.
    if(!received&&!receipt)recordNotice(a,key,id,sender,recipient,version,new NoticeRequest("RECEIVED",null,null,null,null));
   }
   recordNotice(a,key,id,sender,recipient,version,clean);
   return new Reply(201,Map.of("id",id.toString(),"kind",clean.kind(),"version",version));
 }
 /** The notice with its audit and outbox rows, in the caller's transaction. The message text stays out of the event. */
 private void recordNotice(Actor a,UUID key,UUID id,UUID sender,UUID recipient,long version,NoticeRequest n){
  UUID nid=insertNotice(a,id,sender,recipient,version,n.kind(),null,n),event=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_referral.audit_events(id,cell_id,facility_id,aggregate_id,action,version,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?)",
   event,a.cell(),a.facility(),id,"NOTICE_"+n.kind(),version,a.id(),key);
  jdbc.update("INSERT INTO medicuria_referral.outbox(id,cell_id,facility_id,aggregate_id,event_type,payload) VALUES(?,?,?,?,?,?::jsonb)",
   event,a.cell(),a.facility(),id,"m16.referral.notice_recorded",encode(Map.of("id",id.toString(),"noticeId",nid.toString(),"kind",n.kind(),"version",version)));
 }
 /** Saves one notice. It carries both hospitals, so each side can read it. */
 private UUID insertNotice(Actor a,UUID id,UUID sender,UUID recipient,long version,String kind,String level,NoticeRequest n){
  UUID nid=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_referral.referral_notices(id,cell_id,facility_id,sender_facility,recipient_facility,referral_id,referral_version,kind,message,level,capacity_code,reason_code,appointment_at,recorded_by) "+
   "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",nid,a.cell(),a.facility(),sender,recipient,id,version,kind,n.message(),level,n.capacityCode(),n.reasonCode(),
   n.appointmentAt()==null?null:java.sql.Timestamp.from(n.appointmentAt()),a.id());
  return nid;
 }
 /** Every notice of one referral, newest first, for either of its two hospitals. 404 for anyone else. */
 public List<Map<String,Object>> notices(Actor a,UUID id){
  a.require("m16:read");
  return scoped(a,()->{
   if(jdbc.queryForList("SELECT 1 FROM medicuria_referral.referrals WHERE cell_id=? AND id=? AND (facility_id=? OR recipient_facility=?)",a.cell(),id,a.facility(),a.facility()).isEmpty())
    throw new Problem("not_found");
   return jdbc.queryForList("SELECT id,kind,message,level,capacity_code,reason_code,appointment_at,referral_version,recorded_by,recorded_at,(facility_id=sender_facility) AS from_sender "+
    "FROM medicuria_referral.referral_notices WHERE cell_id=? AND referral_id=? ORDER BY recorded_at DESC,id",a.cell(),id);
  });
 }
 private static Object[] params(String target,Actor actor,UUID id,UUID proof){
  var args=new ArrayList<Object>();
  args.add(target);args.add(actor.id());
  if(Set.of("ACCEPTED","REJECTED").contains(target)){
   args.add(proof);args.add(target);
  }else if("TRANSFERRED".equals(target)||"ATTENDED".equals(target))args.add(proof);
  args.add(id);args.add(actor.cell());args.add(actor.facility());
  return args.toArray();
 }
}
