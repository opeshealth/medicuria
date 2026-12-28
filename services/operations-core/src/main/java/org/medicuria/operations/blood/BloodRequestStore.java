package org.medicuria.operations.blood;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * Doctor blood requests (M15, V600). A doctor holding m15:request asks the blood bank for a product for one patient; the blood bank
 * (m15:read) reads the list and acknowledges (m15:reserve); the requester may cancel while it is still REQUESTED. One transaction
 * writes the row, its append-only event and its outbox row. One command id per intent: a retry returns the same request.
 */
@Service
public final class BloodRequestStore {
 private static final String ROLE="medicuria_operations_runtime";
 static final Set<String> URGENCY=Set.of("ROUTINE","URGENT","EMERGENCY");
 private static final java.util.regex.Pattern PRODUCT=java.util.regex.Pattern.compile("[A-Z][A-Z0-9_]{1,23}");
 /** What a request form of this hospital offers (V1690): the products with their names, the largest number of units, and how long a sample serves. */
 public record Options(Object products,long maxUnits,long sampleValidityDays,/** After those days: WARN or REFUSE. */Object sampleAfterValidity,
  /** The tests a bag needs before release. */Object screeningTests,/** The pages say what the setting says. */boolean bedsideNeedsSecondPerson,boolean reviewNeedsSecondPerson){}
 private long setting(OperationWorkflow.Actor a,String key){return org.medicuria.operations.api.FacilitySettingValues.number(jdbc,a.cell(),a.facility(),"M15",key);}
 /** The hospital's own list for the forms; no patient data. For whoever asks for blood (m15:request) or works in the blood bank (m15:read). */
 public Options options(OperationWorkflow.Actor a){
  if(!a.permissions().contains("m15:request"))a.require("m15:read");
  return scoped(a,()->new Options(org.medicuria.operations.api.FacilitySettingValues.storedOrDefault(jdbc,a.cell(),a.facility(),"M15","blood_request_products"),
   setting(a,"blood_request_max_units"),setting(a,"blood_sample_validity_days"),
   org.medicuria.operations.api.FacilitySettingValues.storedOrDefault(jdbc,a.cell(),a.facility(),"M15","blood_sample_after_validity"),
   org.medicuria.operations.api.FacilitySettingValues.storedOrDefault(jdbc,a.cell(),a.facility(),"M15","blood_screening_tests_required"),
   setting(a,BloodStore.BEDSIDE_RULE)!=0,setting(a,BloodStore.REVIEW_RULE)!=0));
 }
 /** emergencyReason (V1334): the doctor signs an emergency release with the request itself; null = an ordinary request. */
 public record NewRequest(UUID commandId,UUID patientRef,String product,int units,String urgency,BigDecimal haemoglobin,String indication,boolean consentRecorded,Instant requiredBy,String emergencyReason){}
 /** A doctor signs that blood is given before the group and crossmatch are known. */
 public record EmergencyRelease(UUID commandId,String reason){}
 /** Another person's review afterwards. outcome: JUSTIFIED or NOT_JUSTIFIED (then with a note). */
 public record EmergencyReview(UUID commandId,String outcome,String note){}
 public record Decision(UUID commandId,long expectedVersion,String action,String reason){
  public Decision(UUID commandId,long expectedVersion,String action){this(commandId,expectedVersion,action,null);}
 }
 public record RequestView(UUID requestId,UUID patientRef,String product,int units,String urgency,BigDecimal haemoglobin,String indication,
  boolean consentRecorded,String status,long version,UUID requestedBy,Instant createdAt,UUID decidedBy,Instant decidedAt,Instant requiredBy,String refusalReason,
  String emergencyReason,UUID emergencySignedBy,Instant emergencySignedAt,UUID emergencyReviewedBy,Instant emergencyReviewedAt,String emergencyReviewOutcome,
  /** V1810: the registry says the patient has died; the request stands until a person cancels it. */ boolean patientDeceased){}
 /** V630 lifecycle; mirrored by the database guard blood_request_guard. */
 static final Set<String> STATUSES=Set.of("REQUESTED","ACKNOWLEDGED","CROSSMATCHED","RESERVED","ISSUED","CLOSED","CANCELLED","REFUSED");
 static final Map<String,Set<String>> NEXT=Map.of("REQUESTED",Set.of("ACKNOWLEDGED","CROSSMATCHED","RESERVED","CANCELLED","REFUSED"),
  "ACKNOWLEDGED",Set.of("CROSSMATCHED","RESERVED","CANCELLED","REFUSED"),"CROSSMATCHED",Set.of("RESERVED","CANCELLED","REFUSED"),
  "RESERVED",Set.of("ISSUED","CANCELLED"),"ISSUED",Set.of("CLOSED"));
 static boolean canMove(String from,String to){return NEXT.getOrDefault(from,Set.of()).contains(to);}
 private final JdbcTemplate jdbc;
 private final TransactionTemplate tx;
 private final JsonMapper json;
 /** M37's api: an urgent request, an emergency release and a refusal reach the people concerned. Null only where no messaging module is wired (store tests). */
 private final org.medicuria.operations.api.SystemMessages messages;
 /** A savepoint: a message that cannot be written is undone alone and never undoes the request. */
 private final TransactionTemplate nested;
 private static final System.Logger LOG=System.getLogger(BloodRequestStore.class.getName());
 public BloodRequestStore(JdbcTemplate jdbc,PlatformTransactionManager manager,JsonMapper json,String role){this(jdbc,manager,json,role,null);}
 @org.springframework.beans.factory.annotation.Autowired
 public BloodRequestStore(JdbcTemplate jdbc,PlatformTransactionManager manager,JsonMapper json,@Value("${medicuria.ops.db-runtime-role}")String role,
                          org.medicuria.operations.api.SystemMessages messages){
  if(!ROLE.equals(role))throw new IllegalStateException("blood_non_owner_runtime_required");
  this.jdbc=jdbc;this.tx=new TransactionTemplate(manager);this.json=json;this.messages=messages;
  this.nested=new TransactionTemplate(manager);this.nested.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_NESTED);
 }
 /** One transaction bound to the caller's cell and facility (row-level security), refused under any other database role. */
 <T> T scoped(OperationWorkflow.Actor a,Supplier<T> op){
  return Objects.requireNonNull(tx.execute(s->{
   String user=jdbc.queryForObject("SELECT current_user",String.class);
   if(!ROLE.equals(user))throw new WorkflowViolation("database_role_denied");
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,a.cell().toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,a.facility().toString());
   return op.get();
  }));
 }
 static String digest(String v){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(v.getBytes(StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 private static RequestView row(ResultSet rs,int n)throws SQLException{
  var dec=rs.getTimestamp("decided_at");var by=rs.getTimestamp("required_by");var signed=rs.getTimestamp("emergency_signed_at");var reviewed=rs.getTimestamp("emergency_reviewed_at");
  return new RequestView(rs.getObject("request_id",UUID.class),rs.getObject("patient_ref",UUID.class),rs.getString("product"),rs.getInt("units"),
   rs.getString("urgency"),rs.getBigDecimal("haemoglobin_g_dl"),rs.getString("indication"),rs.getBoolean("consent_recorded"),rs.getString("status"),
   rs.getLong("version"),rs.getObject("requested_by",UUID.class),rs.getTimestamp("created_at").toInstant(),rs.getObject("decided_by",UUID.class),
   dec==null?null:dec.toInstant(),by==null?null:by.toInstant(),rs.getString("refusal_reason"),
   rs.getString("emergency_reason"),rs.getObject("emergency_signed_by",UUID.class),signed==null?null:signed.toInstant(),
   rs.getObject("emergency_reviewed_by",UUID.class),reviewed==null?null:reviewed.toInstant(),rs.getString("emergency_review_outcome"),rs.getBoolean("patient_deceased"));
 }
 private static final String COLS="medicuria_operations.patient_is_deceased(cell_id,facility_id,patient_ref::text) AS patient_deceased,request_id,patient_ref,product,units,urgency,haemoglobin_g_dl,indication,consent_recorded,status,version,requested_by,created_at,decided_by,decided_at,required_by,refusal_reason,"+
  released("reason","emergency_reason")+","+released("signed_by","emergency_signed_by")+","+released("signed_at","emergency_signed_at")+","+
  released("reviewed_by","emergency_reviewed_by")+","+released("reviewed_at","emergency_reviewed_at")+","+released("review_outcome","emergency_review_outcome");
 /** One column of the request's emergency release (at most one per request, V1334). */
 private static String released(String column,String as){
  return "(SELECT er."+column+" FROM medicuria_operations.blood_emergency_releases er WHERE er.cell_id=blood_requests.cell_id AND er.facility_id=blood_requests.facility_id AND er.request_id=blood_requests.request_id) AS "+as;
 }

 /**
  * A doctor asks for blood for one patient. Needs m15:request; with an emergency reason also m15:reaction_review, which signs the emergency
  * release at once. Refused without recorded consent when the hospital requires it. An urgent request also sends a message to the blood bank.
  */
 public RequestView create(OperationWorkflow.Actor a,NewRequest r){
  a.require("m15:request");
  if(r==null||r.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  if(r.patientRef()==null)throw new WorkflowViolation("missing_required_identifier");
  String product=r.product()==null?"":r.product().trim().toUpperCase(Locale.ROOT);
  String urgency=r.urgency()==null?"ROUTINE":r.urgency().trim().toUpperCase(Locale.ROOT);
  String why=r.indication()==null?"":r.indication().trim();
  if(!PRODUCT.matcher(product).matches()||!URGENCY.contains(urgency)||r.units()<1||why.length()<3||why.length()>1000)
   throw new WorkflowViolation("invalid_blood_action");
  BigDecimal hb=r.haemoglobin();
  final String emergency=r.emergencyReason()==null||r.emergencyReason().isBlank()?null:emergencyReason(a,r.emergencyReason());
  // V1261: when the hospital requires recorded transfusion consent (M15 setting blood_request_consent_required, default 0 = the request is not held),
  // a request without it is refused before anything is written.
  boolean consentRequired=scoped(a,()->org.medicuria.operations.api.FacilitySettingValues.number(jdbc,a.cell(),a.facility(),"M15","blood_request_consent_required")!=0);
  if(consentRequired&&!r.consentRecorded())throw new WorkflowViolation("transfusion_consent_required");
  if(hb!=null&&(hb.signum()<0||hb.compareTo(BigDecimal.valueOf(30))>0))throw new WorkflowViolation("invalid_blood_action");
  String hash0=digest(String.join("|",r.patientRef().toString(),product,Integer.toString(r.units()),urgency,hb==null?"":hb.stripTrailingZeros().toPlainString(),why,Boolean.toString(r.consentRecorded())))
   ;String hash1=r.requiredBy()==null?hash0:digest(hash0+"|"+r.requiredBy()); // V630: appended only when present, so V600 command hashes are unchanged
  final String hash=emergency==null?hash1:digest(hash1+"|EMERGENCY|"+emergency); // V1334, same rule
  return scoped(a,()->{
   var prior=jdbc.query("SELECT "+COLS+",request_sha256 FROM medicuria_operations.blood_requests WHERE cell_id=? AND facility_id=? AND requested_by=? AND command_id=?",
    (rs,n)->Map.entry(rs.getString("request_sha256"),row(rs,n)),a.cell(),a.facility(),a.actor(),r.commandId());
   if(!prior.isEmpty()){
    if(!hash.equals(prior.get(0).getKey()))throw new WorkflowViolation("idempotency_collision");
    return prior.get(0).getValue();
   }
   // V1690: the hospital's own list and limit, read after the replay check, so a retry of a stored request is never refused by a later change.
   if(!org.medicuria.operations.api.FacilitySettingValues.codes(jdbc,a.cell(),a.facility(),"M15","blood_request_products").contains(product))throw new WorkflowViolation("blood_product_not_offered");
   if(r.units()>setting(a,"blood_request_max_units"))throw new WorkflowViolation("blood_units_over_maximum");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.blood_requests(request_id,cell_id,facility_id,patient_ref,product,units,urgency,haemoglobin_g_dl,indication,"+
    "consent_recorded,requested_by,command_id,request_sha256,required_by,consent_required) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(cell_id,facility_id,requested_by,command_id) DO NOTHING",
    id,a.cell(),a.facility(),r.patientRef(),product,r.units(),urgency,hb,why,r.consentRecorded(),a.actor(),r.commandId(),hash,
    r.requiredBy()==null?null:java.sql.Timestamp.from(r.requiredBy()),consentRequired);
   var now=one(a,"requested_by=? AND command_id=?",a.actor(),r.commandId());
   if(!now.requestId().equals(id)){ // a concurrent retry won the insert
    String h=jdbc.queryForObject("SELECT request_sha256 FROM medicuria_operations.blood_requests WHERE cell_id=? AND facility_id=? AND request_id=?",String.class,a.cell(),a.facility(),now.requestId());
    if(!hash.equals(h))throw new WorkflowViolation("idempotency_collision");
    return now;
   }
   event(a,id,1,"REQUESTED",r.commandId(),hash,urgency);
   if(emergency!=null)sign(a,id,r.patientRef(),emergency,r.commandId());
   else if(!"ROUTINE".equals(urgency))tellBank(a,r.commandId(),id,"EMERGENCY".equals(urgency)?"Emergency blood request / Demande de sang en extrême urgence":"Urgent blood request / Demande de sang urgente",
    "Blood request {ref}: open Blood bank > Blood requests now. / Demande de sang {ref} : ouvrir Banque de sang > Demandes de sang maintenant.");
   return emergency==null?now:one(a,"request_id=?",id);
  });
 }

 // ---------- Emergency release (V1334): signed by a doctor, used by the blood bank for the units its own rules name, reviewed afterwards ----------
 /** The recipient code of the hospital's own compatibility rules that name the units given to a patient whose group is not known. None is shipped. */
 static final String GROUP_NOT_KNOWN="GROUP_NOT_KNOWN";
 /** The reason of an emergency release, checked together with the right to sign one. */
 private static String emergencyReason(OperationWorkflow.Actor a,String raw){
  // The signature is a doctor's: the right to ask for blood and the right to review reactions, which only doctors hold together.
  a.require("m15:request");a.require("m15:reaction_review");
  String v=raw==null?"":raw.strip();
  if(v.length()<3||v.length()>500)throw new WorkflowViolation("emergency_reason_required");
  return v;
 }
 /** Writes the signed emergency release with its event and tells the blood bank, in the caller's transaction. It is reviewed afterwards. */
 private void sign(OperationWorkflow.Actor a,UUID request,UUID patient,String reason,UUID cmd){
  UUID release=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_operations.blood_emergency_releases(release_id,cell_id,facility_id,request_id,patient_ref,reason,signed_by,command_id) VALUES(?,?,?,?,?,?,?,?)",
   release,a.cell(),a.facility(),request,patient,reason,a.actor(),cmd);
  releaseEvent(a,release,"SIGNED",cmd,reason);
  tellBank(a,cmd,request,"Emergency release of blood: act now / Délivrance de sang en urgence vitale : agir maintenant",
   "A doctor has signed the emergency release for blood request {ref}. Reserve one of the units the hospital allows when the group is not known, then do the group and cross-match. / "+
   "Un médecin a signé la délivrance en urgence vitale pour la demande {ref}. Réservez une poche autorisée par l’hôpital quand le groupe est inconnu, puis faites le groupage et l’épreuve de compatibilité.");
 }
 private void releaseEvent(OperationWorkflow.Actor a,UUID release,String action,UUID cmd,String detail){
  jdbc.update("INSERT INTO medicuria_operations.blood_emergency_release_events(event_id,cell_id,facility_id,release_id,action,actor_id,command_id,evidence_hash) VALUES(?,?,?,?,?,?,?,?)",
   UUID.randomUUID(),a.cell(),a.facility(),release,action,a.actor(),cmd,digest(release+"|"+action+"|"+detail));
 }
 /** Signs the release for a request already sent. Any doctor may sign; a retry with the same command returns the request. */
 public RequestView emergencyRelease(OperationWorkflow.Actor a,UUID id,EmergencyRelease r){
  if(r==null||r.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  String reason=emergencyReason(a,r.reason());
  return scoped(a,()->{
   var cur=lockRequest(a,id);
   var was=jdbc.queryForList("SELECT signed_by,command_id,reason FROM medicuria_operations.blood_emergency_releases WHERE cell_id=? AND facility_id=? AND request_id=?",a.cell(),a.facility(),id);
   if(!was.isEmpty()){
    var w=was.getFirst();
    if(a.actor().equals(w.get("signed_by"))&&r.commandId().equals(w.get("command_id"))&&reason.equals(w.get("reason")))return one(a,"request_id=?",id);
    throw new WorkflowViolation("emergency_release_already_signed");
   }
   if(Set.of("CLOSED","CANCELLED","REFUSED").contains(cur.status()))throw new WorkflowViolation("invalid_state_transition");
   sign(a,id,cur.patientRef(),reason,r.commandId());
   return one(a,"request_id=?",id);
  });
 }
 /** The review afterwards, by a doctor or the blood bank's reviewer, by another person than the one who signed unless the hospital chose otherwise (blood_review_needs_second_person). */
 public RequestView emergencyReview(OperationWorkflow.Actor a,UUID id,EmergencyReview r){
  if(r==null||r.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  if(!a.permissions().contains("m15:reaction_review"))a.require("m15:screen_review");
  String note=r.note()==null||r.note().isBlank()?null:r.note().strip();
  if(!Set.of("JUSTIFIED","NOT_JUSTIFIED").contains(r.outcome()==null?"":r.outcome())||(note!=null&&note.length()>500)||("NOT_JUSTIFIED".equals(r.outcome())&&(note==null||note.length()<3)))
   throw new WorkflowViolation("invalid_blood_action");
  return scoped(a,()->{
   lockRequest(a,id);
   var l=jdbc.queryForList("SELECT release_id,signed_by,reviewed_by,review_command_id FROM medicuria_operations.blood_emergency_releases WHERE cell_id=? AND facility_id=? AND request_id=?",a.cell(),a.facility(),id);
   if(l.isEmpty())throw new WorkflowViolation("not_found");
   var e=l.getFirst();
   if(e.get("reviewed_by")!=null){
    if(a.actor().equals(e.get("reviewed_by"))&&r.commandId().equals(e.get("review_command_id")))return one(a,"request_id=?",id);
    throw new WorkflowViolation("emergency_release_already_reviewed");
   }
   // The hospital chooses whether the person who signed may write the review (V1780). The review itself is always written.
   boolean alone=a.actor().equals(e.get("signed_by"));
   if(alone&&org.medicuria.operations.api.FacilitySettingValues.number(jdbc,a.cell(),a.facility(),"M15",BloodStore.REVIEW_RULE)!=0)throw new WorkflowViolation("second_person_required");
   UUID release=(UUID)e.get("release_id");
   jdbc.update("UPDATE medicuria_operations.blood_emergency_releases SET reviewed_by=?,reviewed_at=clock_timestamp(),review_outcome=?,review_note=?,review_command_id=? "+
    "WHERE cell_id=? AND facility_id=? AND release_id=? AND reviewed_by IS NULL",a.actor(),r.outcome(),note,r.commandId(),a.cell(),a.facility(),release);
   releaseEvent(a,release,alone?"REVIEWED_ALONE":"REVIEWED",r.commandId(),r.outcome()+"|"+(note==null?"":note));
   return one(a,"request_id=?",id);
  });
 }
 /** The request, locked, so two people cannot decide it at the same moment. */
 private RequestView lockRequest(OperationWorkflow.Actor a,UUID id){
  if(id==null)throw new WorkflowViolation("missing_required_identifier");
  var l=jdbc.query("SELECT "+COLS+" FROM medicuria_operations.blood_requests WHERE cell_id=? AND facility_id=? AND request_id=? FOR UPDATE",BloodRequestStore::row,a.cell(),a.facility(),id);
  if(l.isEmpty())throw new WorkflowViolation("not_found");
  return l.getFirst();
 }
 /** The signed release of this request for this patient, or null. requestRef is the full request (fullRef). */
 static UUID signedRelease(JdbcTemplate jdbc,OperationWorkflow.Actor a,String requestRef,UUID patient){
  return jdbc.queryForList("SELECT release_id FROM medicuria_operations.blood_emergency_releases WHERE cell_id=? AND facility_id=? AND request_id::text=? AND patient_ref=?",
   UUID.class,a.cell(),a.facility(),requestRef,patient).stream().findFirst().orElse(null);
 }

 // ---------- Messages (M37), in the same transaction; the text carries the request number, never the patient ----------
 /**
  * Everyone on shift who prepares blood (m15:reserve). With nobody on shift, everybody who holds that right is told, for too many people is better than
  * nobody, and the person who asked reads that they must call.
  */
 void tellBank(OperationWorkflow.Actor a,UUID cmd,UUID request,String title,String body){
  if(messages==null)return;
  String holders="SELECT DISTINCT g.actor_id FROM medicuria_operations.workforce_grants g WHERE g.cell_id=? AND g.facility_id=? AND g.active AND g.valid_until>clock_timestamp() AND 'm15:reserve'=ANY(g.permissions)";
  List<UUID> to=jdbc.queryForList(holders+" AND g.shift_from<=clock_timestamp() AND g.shift_until>clock_timestamp()",UUID.class,a.cell(),a.facility());
  if(to.stream().allMatch(a.actor()::equals)){
   to=jdbc.queryForList(holders,UUID.class,a.cell(),a.facility());
   LOG.log(System.Logger.Level.WARNING,"blood_request_nobody_on_shift command="+cmd);
   send(a,cmd,a.actor(),request,"Nobody of the blood bank is on shift: call them / Personne de la banque du sang n’est de service : appelez",
    "Blood request {ref} is saved, but nobody who prepares blood is on shift in Medicuria. Call the blood bank now. / La demande de sang {ref} est enregistrée, mais personne qui prépare le sang n’est de service dans Medicuria. Appelez la banque du sang maintenant.");
  }
  tell(a,cmd,to,request,title,body);
 }
 /** body is "English / Français" on one line: a message keeps no line break, and the inbox shows the reader's half. */
 private void tell(OperationWorkflow.Actor a,UUID cmd,List<UUID> to,UUID request,String title,String body){
  if(messages!=null)for(UUID who:to)if(!who.equals(a.actor()))send(a,cmd,who,request,title,body);
 }
 /** One message to one person. Written behind a savepoint: a message that fails is logged and the blood request is still saved. */
 private void send(OperationWorkflow.Actor a,UUID cmd,UUID who,UUID request,String title,String body){
  String ref=request.toString().substring(0,8).toUpperCase(Locale.ROOT);
  try{
   nested.executeWithoutResult(s->messages.sendToStaff(a,"M15",UUID.nameUUIDFromBytes((cmd+"|"+who+"|blood-request").getBytes(StandardCharsets.UTF_8)),who,title,body.replace("{ref}",ref),"en"));
  }catch(RuntimeException e){LOG.log(System.Logger.Level.ERROR,"blood_request_message_not_delivered command="+cmd+" "+e.getClass().getSimpleName());}
 }
 RequestView one(OperationWorkflow.Actor a,String where,Object...args){
  List<Object> p=new ArrayList<>(List.of(a.cell(),a.facility()));p.addAll(List.of(args));
  var l=jdbc.query("SELECT "+COLS+" FROM medicuria_operations.blood_requests WHERE cell_id=? AND facility_id=? AND "+where,BloodRequestStore::row,p.toArray());
  if(l.isEmpty())throw new WorkflowViolation("not_found");
  return l.get(0);
 }
 /** The append-only event of a step and its outbox row, in the transaction that changes the request. */
 private void event(OperationWorkflow.Actor a,UUID id,long version,String action,UUID cmd,String hash,String urgency){
  UUID evt=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_operations.blood_request_events(event_id,cell_id,facility_id,request_id,request_version,action,actor_id,command_id,evidence_hash) "+
   "VALUES(?,?,?,?,?,?,?,?,?)",evt,a.cell(),a.facility(),id,version,action,a.actor(),cmd,digest(hash+"|"+action+"|"+version));
  // Opaque ids and codes only: no patient reference, no free text.
  String payload=json.writeValueAsString(Map.of("requestId",id.toString(),"module","M15","version",version,"action",action,"urgency",urgency));
  jdbc.update("INSERT INTO medicuria_operations.blood_request_outbox(event_id,cell_id,facility_id,event_type,payload) VALUES(?,?,?,?,?::jsonb)",
   evt,a.cell(),a.facility(),"BLOOD_REQUEST_"+action,payload);
 }

 /**
  * Called by BloodStore inside the unit action's transaction: RESERVE moves the named request to RESERVED, ISSUE to ISSUED. A requestRef
  * that is not a request id of this facility is left alone (free-text references from before V630 still work). Already at the target: no-op.
  */
 static void advanceFromUnit(JdbcTemplate jdbc,OperationWorkflow.Actor a,String requestRef,UUID patient,String to,UUID unitId,UUID commandId){
  UUID id;
  try{id=UUID.fromString(requestRef);}catch(RuntimeException e){return;}
  if(!id.toString().equals(requestRef))return;
  var cur=jdbc.queryForList("SELECT status,version,patient_ref,urgency FROM medicuria_operations.blood_requests WHERE cell_id=? AND facility_id=? AND request_id=? FOR UPDATE",
   a.cell(),a.facility(),id);
  if(cur.isEmpty())return;
  var r=cur.getFirst();String from=(String)r.get("status");
  if(!patient.equals(r.get("patient_ref")))throw new WorkflowViolation("blood_request_patient_mismatch");
  if(to.equals(from))return;
  // A request for several units is ISSUED from its first bag on; its further bags leave it there (V1292 checks how many are still due).
  if("RESERVED".equals(to)&&"ISSUED".equals(from))return;
  if(!canMove(from,to))throw new WorkflowViolation("invalid_state_transition");
  long v=((Number)r.get("version")).longValue()+1;
  jdbc.update("UPDATE medicuria_operations.blood_requests SET status=?,version=? WHERE cell_id=? AND facility_id=? AND request_id=?",to,v,a.cell(),a.facility(),id);
  UUID evt=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_operations.blood_request_events(event_id,cell_id,facility_id,request_id,request_version,action,actor_id,command_id,evidence_hash) "+
   "VALUES(?,?,?,?,?,?,?,?,?)",evt,a.cell(),a.facility(),id,v,to,a.actor(),commandId,digest(id+"|"+unitId+"|"+to+"|"+v));
  // Opaque ids and fixed codes only; built by hand so the static path needs no mapper.
  String payload="{\"requestId\":\""+id+"\",\"module\":\"M15\",\"version\":"+v+",\"action\":\""+to+"\",\"urgency\":\""+r.get("urgency")+"\",\"unitId\":\""+unitId+"\"}";
  jdbc.update("INSERT INTO medicuria_operations.blood_request_outbox(event_id,cell_id,facility_id,event_type,payload) VALUES(?,?,?,?,?::jsonb)",
   evt,a.cell(),a.facility(),"BLOOD_REQUEST_"+to,payload);
 }

 /**
  * The number staff read on the request list is the first 8 characters of the request. Typed at reservation, it is turned into the full
  * request when exactly one live request of this same patient starts with it; anything else is kept as written.
  */
 static String fullRef(JdbcTemplate jdbc,OperationWorkflow.Actor a,String written,UUID patient){
  String w=written.toLowerCase(Locale.ROOT);
  if(w.matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"))return w;
  if(!w.matches("[0-9a-f]{8}"))return written;
  var l=jdbc.queryForList("SELECT request_id::text FROM medicuria_operations.blood_requests WHERE cell_id=? AND facility_id=? AND patient_ref=? AND left(request_id::text,8)=? "
   +"AND status NOT IN('CLOSED','CANCELLED','REFUSED')",String.class,a.cell(),a.facility(),patient,w);
  return l.size()==1?l.getFirst():written;
 }

 /** The blood bank (m15:read) sees every request of the facility; a requester without m15:read sees only their own. */
 public List<RequestView> list(OperationWorkflow.Actor a,UUID patientRef,String status,int limit){return list(a,patientRef,status,limit,0);}
 /** The same list read from a later page (offset), so callers can read every request instead of the first page only. */
 public List<RequestView> list(OperationWorkflow.Actor a,UUID patientRef,String status,int limit,int offset){
  if(limit<1||limit>200)throw new WorkflowViolation("invalid_limit");
  if(offset<0)throw new WorkflowViolation("invalid_limit");
  boolean bank=a.permissions().contains("m15:read");
  if(!bank)a.require("m15:request");
  if(status!=null&&!STATUSES.contains(status))throw new WorkflowViolation("invalid_blood_action");
  return scoped(a,()->jdbc.query("SELECT "+COLS+" FROM medicuria_operations.blood_requests WHERE cell_id=? AND facility_id=? "+
   "AND (? OR requested_by=?) AND (?::uuid IS NULL OR patient_ref=ANY(medicuria_operations.patient_records(cell_id,facility_id,?::uuid))) AND (?::text IS NULL OR status=?::text) ORDER BY created_at DESC,request_id DESC LIMIT ? OFFSET ?",
   BloodRequestStore::row,a.cell(),a.facility(),bank,a.actor(),patientRef,patientRef,status,status,limit,offset));
 }

 /** ACKNOWLEDGE or REFUSE ("Cannot supply", with a reason; blood bank, m15:reserve, never the requester) or CANCEL (the requester). Optimistic version; replay-safe per command id. */
 public RequestView decide(OperationWorkflow.Actor a,UUID id,Decision d){
  if(d==null||d.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  if(d.expectedVersion()<1)throw new WorkflowViolation("invalid_blood_action");
  String act=d.action()==null?"":d.action().trim().toUpperCase(Locale.ROOT);
  String to=switch(act){case "ACKNOWLEDGE"->"ACKNOWLEDGED";case "CROSSMATCH"->"CROSSMATCHED";case "CLOSE"->"CLOSED";case "CANCEL"->"CANCELLED";case "REFUSE"->"REFUSED";
   default->throw new WorkflowViolation("invalid_blood_action");};
  String reason=d.reason()==null?null:d.reason().strip();
  if("REFUSE".equals(act)&&(reason==null||reason.length()<3||reason.length()>500))throw new WorkflowViolation("refusal_reason_required");
  if(!"REFUSE".equals(act))reason=null;
  final String why=reason;
  if("CANCEL".equals(act))a.require("m15:request");else a.require("m15:reserve");
  return scoped(a,()->{
   var replay=jdbc.queryForList("SELECT request_version FROM medicuria_operations.blood_request_events WHERE cell_id=? AND facility_id=? AND request_id=? AND actor_id=? AND command_id=? AND action=?",
    Long.class,a.cell(),a.facility(),id,a.actor(),d.commandId(),to);
   if(!replay.isEmpty())return one(a,"request_id=?",id);
   // Before the request is locked (the order a reservation uses). A refusal below undoes it with the rest of the transaction.
   int freed="CANCEL".equals(act)?BloodStore.releaseForCancelled(jdbc,a,id,d.commandId()):0;
   var cur=jdbc.query("SELECT "+COLS+" FROM medicuria_operations.blood_requests WHERE cell_id=? AND facility_id=? AND request_id=? FOR UPDATE",
    BloodRequestStore::row,a.cell(),a.facility(),id);
   if(cur.isEmpty())throw new WorkflowViolation("not_found");
   var r=cur.get(0);
   if(r.version()!=d.expectedVersion())throw new WorkflowViolation("stale_version");
   if(!canMove(r.status(),to))throw new WorkflowViolation("invalid_state_transition");
   if(("ACKNOWLEDGE".equals(act)||"REFUSE".equals(act))&&r.requestedBy().equals(a.actor())&&setting(a,BloodStore.ANSWER_RULE)!=0)throw new WorkflowViolation("maker_checker_denied");
   if("CANCEL".equals(act)&&!r.requestedBy().equals(a.actor()))throw new WorkflowViolation("capability_denied");
   long v=r.version()+1;
   jdbc.update("UPDATE medicuria_operations.blood_requests SET status=?,version=?,decided_by=?,decided_at=clock_timestamp(),refusal_reason=COALESCE(?,refusal_reason) WHERE cell_id=? AND facility_id=? AND request_id=?",
    to,v,a.actor(),why,a.cell(),a.facility(),id);
   event(a,id,v,to,d.commandId(),id.toString(),r.urgency());
   // The doctor who asked learns at once that the blood will not come, with the reason.
   if("REFUSED".equals(to))tell(a,d.commandId(),List.of(r.requestedBy()),id,"The blood bank cannot supply / La banque de sang ne peut pas fournir",
    "Blood request {ref} was refused. Reason: "+why+" / La demande de sang {ref} a été refusée. Motif : "+why);
   // A request the blood bank has already taken up: they stop preparing it and know that the bag is free again.
   if("CANCELLED".equals(to)&&!"REQUESTED".equals(r.status()))tellBank(a,d.commandId(),id,"Blood request cancelled / Demande de sang annulée",
    "The doctor cancelled blood request {ref}. "+(freed>0?"Bags put back in stock: "+freed+".":"No bag was reserved for it.")+
    " / Le médecin a annulé la demande de sang {ref}. "+(freed>0?"Poches remises en stock : "+freed+".":"Aucune poche n’était réservée."));
   return one(a,"request_id=?",id);
  });
 }
}
