package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Native signatures (V181): keys of signers, signature and countersignature of the exact stored content, independent verification and revocation.
 * The signer, the version, the digest, the key and the M05 privilege are all checked in the transaction that stores the signature.
 */
@Service
public final class NativeSigningService {
 static final String DOCUMENT="M31_DOCUMENT",OPERATIVE="M14_OPERATIVE_SUMMARY",COUNTERSIGN_REVIEW="REVIEW_FOR_COUNTERSIGNATURE";
 /** Reason codes are per-facility settings (SigningSettings); a code is a word of capitals so it can be checked before the settings are read. */
 private static final java.util.regex.Pattern REASON=java.util.regex.Pattern.compile("[A-Z][A-Z0-9_]{2,39}");
 public record CommandRequest(UUID commandId){}
 public record DecisionRequest(Boolean approve,Integer validDays,UUID commandId){}
 public record RevokeRequest(String reasonCode,UUID commandId){}
 public record SettingsRequest(Long expectedVersion,SigningSettings settings,UUID commandId){}
 public record SettingsDecisionRequest(Boolean approve,UUID commandId){}
 public record PrintSettingsRequest(Long expectedVersion,SigningSettings.Print settings,UUID commandId){}
 public record SignRequest(long expectedVersion,String contentDigest,String attestation,UUID commandId){}
 private final OperationsStore store;private final JdbcTemplate jdbc;private final SigningKeys keys;private final Clock clock;
 @Autowired public NativeSigningService(OperationsStore store,JdbcTemplate jdbc,SigningKeys keys){this(store,jdbc,keys,Clock.systemUTC());}
 NativeSigningService(OperationsStore store,JdbcTemplate jdbc,SigningKeys keys,Clock clock){this.store=store;this.jdbc=jdbc;this.keys=keys;this.clock=clock;}

 private static String iso(Object t){return t==null?null:((Timestamp)t).toInstant().toString();}
 private void event(OperationWorkflow.Actor a,UUID command,UUID subject,String action,Map<String,Object> detail){
  UUID id=UUID.randomUUID();String body=store.encode(new TreeMap<>(detail));
  jdbc.update("INSERT INTO medicuria_operations.m31_signing_audit_events(event_id,cell_id,facility_id,subject_id,action,actor_id,command_id,detail) VALUES(?,?,?,?,?,?,?,?::jsonb)",
   id,a.cell(),a.facility(),subject,action,a.actor(),command,body);
  jdbc.update("INSERT INTO medicuria_operations.m31_signing_outbox(event_id,cell_id,facility_id,event_type,payload) VALUES(?,?,?,?,?::jsonb)",id,a.cell(),a.facility(),action,body);
 }
 /**
  * Runs one command exactly once: the first call stores its result, a retry gets the same result back, and the same command id with other
  * details is refused.
  */
 private Map<String,Object> command(OperationWorkflow.Actor a,UUID command,String kind,Map<String,Object> request,Supplier<Map<String,Object>> work){
  if(command==null)throw new WorkflowViolation("idempotency_key_required");
  String hash=store.sha(kind+"|"+store.encode(new TreeMap<>(request)));
  return store.scoped(a,()->{
   jdbc.update("INSERT INTO medicuria_operations.m31_signing_commands(cell_id,facility_id,actor_id,command_id,request_hash) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",
    a.cell(),a.facility(),a.actor(),command,hash);
   var row=jdbc.queryForMap("SELECT request_hash,result::text AS result FROM medicuria_operations.m31_signing_commands WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",
    a.cell(),a.facility(),a.actor(),command);
   if(!hash.equals(row.get("request_hash")))throw new WorkflowViolation("idempotency_collision");
   if(row.get("result")!=null)return store.decode((String)row.get("result"));
   var out=work.get();
   jdbc.update("UPDATE medicuria_operations.m31_signing_commands SET result=?::jsonb WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    store.encode(out),a.cell(),a.facility(),a.actor(),command);
   return out;
  });
 }

 // ------------------------------------------------------------------ keys of signers
 /** The control panel's right: the signing and printing settings. It opens no key and no signature of anybody. */
 static final String SETTINGS_APPROVE="m31:settings_approve";
 private static boolean settingsOfficer(OperationWorkflow.Actor a){return a.permissions().contains("m31:approve")||a.permissions().contains(SETTINGS_APPROVE);}
 private static void requireSigner(OperationWorkflow.Actor a){if(!a.permissions().contains("m14:sign"))a.require("m31:sign");}
 private static final String KEY="SELECT *,COALESCE(valid_until<=clock_timestamp(),false) lapsed FROM medicuria_operations.m31_signer_credentials WHERE cell_id=? AND facility_id=? ";
 private static Map<String,Object> keyView(OperationWorkflow.Actor a,Map<String,Object> r){
  var out=new LinkedHashMap<String,Object>();
  out.put("credentialId",r.get("credential_id").toString());out.put("signerId",r.get("signer_id").toString());out.put("mine",a.actor().equals(r.get("signer_id")));
  out.put("status","ACTIVE".equals(r.get("status"))&&Boolean.TRUE.equals(r.get("lapsed"))?"EXPIRED":r.get("status"));
  out.put("requestedAt",iso(r.get("requested_at")));out.put("validUntil",iso(r.get("valid_until")));out.put("revokeReason",r.get("revoke_reason"));
  out.put("publicKey",Base64.getEncoder().encodeToString((byte[])r.get("public_key")));
  return out;
 }
 private Map<String,Object> key(OperationWorkflow.Actor a,UUID id,boolean lock){
  var r=jdbc.queryForList(KEY+"AND credential_id=?"+(lock?" FOR UPDATE":""),a.cell(),a.facility(),id);
  if(r.isEmpty())throw new WorkflowViolation("not_found");
  return r.getFirst();
 }
 /** A signer sees their own keys; the officer who approves keys also sees those of others. */
 public Map<String,Object> credentials(OperationWorkflow.Actor a){
  boolean officer=a.permissions().contains("m31:approve");
  if(!officer)requireSigner(a);
  return store.scoped(a,()->Map.of("configured",keys.configured(),"canDecide",officer,"revocationReasons",store.signingSettings(a).keyReasons(),"keyDaysMax",store.signingSettings(a).keyDaysMax(),
   "credentials",jdbc.queryForList(KEY+"AND (? OR signer_id=?) ORDER BY requested_at DESC LIMIT 100",a.cell(),a.facility(),officer,a.actor()).stream().map(r->keyView(a,r)).toList()));
 }
 // ------------------------------------------------------------------ settings of the facility (V183)
 private long latest(OperationWorkflow.Actor a,String table){
  return Objects.requireNonNull(jdbc.queryForObject("SELECT COALESCE(max(settings_version),0) FROM medicuria_operations."+table+" WHERE cell_id=? AND facility_id=?",Long.class,a.cell(),a.facility()));
 }
 /** The hospital lets the person who proposed the signing settings also approve them (V1671); keys and signatures keep their second person. */
 private boolean proposerMayDecide(OperationWorkflow.Actor a){return FacilitySettings.number(jdbc,a.cell(),a.facility(),"M31","signing_settings_need_second_person")==0;}
 /** Any signer may read who signs what; only whether the key files are mounted is shown, never a secret. */
 public Map<String,Object> settings(OperationWorkflow.Actor a){
  boolean officer=settingsOfficer(a);
  if(!officer)requireSigner(a);
  return store.scoped(a,()->{
   var out=new LinkedHashMap<String,Object>();long version=latest(a,"m31_signing_settings");
   out.put("version",version);out.put("canEdit",officer);out.put("configured",keys.configured());out.put("settings",store.signingSettings(a));
   var open=jdbc.queryForList("SELECT settings::text body,changed_by,changed_at FROM medicuria_operations.m31_signing_settings s WHERE cell_id=? AND facility_id=? AND settings_version=? "+
    "AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m31_signing_settings_decisions d WHERE d.cell_id=s.cell_id AND d.facility_id=s.facility_id AND d.settings_version=s.settings_version)",a.cell(),a.facility(),version);
   out.put("pending",open.isEmpty()?null:Map.of("version",version,"settings",store.signingSettings((String)open.getFirst().get("body")),"mine",a.actor().equals(open.getFirst().get("changed_by"))&&!proposerMayDecide(a),
    "proposedBy",open.getFirst().get("changed_by").toString(),"proposedAt",iso(open.getFirst().get("changed_at"))));
   out.put("printVersion",latest(a,"m31_print_settings"));out.put("print",store.printSettings(a,null));
   out.put("templates",jdbc.queryForList("SELECT id::text AS \"templateRef\",fields->>'title' AS title FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? "+
    "AND module_id='M31' AND record_type='TEMPLATE' AND status='PUBLISHED' ORDER BY 2,1 LIMIT 200",a.cell(),a.facility()));
   return out;
  });
 }
 /** Stores a proposal. It changes nothing until another officer approves this version; a newer proposal replaces it. */
 public Map<String,Object> saveSettings(OperationWorkflow.Actor a,SettingsRequest req){
  a.requireAny("m31:approve",SETTINGS_APPROVE);
  if(req==null||req.expectedVersion()==null||req.expectedVersion()<0||req.settings()==null)throw new WorkflowViolation("invalid_signing_settings");
  String body=store.encode(req.settings().checked());
  command(a,req.commandId(),"SETTINGS",Map.of("expectedVersion",req.expectedVersion(),"settings",body),()->{
   if(latest(a,"m31_signing_settings")!=req.expectedVersion()||jdbc.update("INSERT INTO medicuria_operations.m31_signing_settings(cell_id,facility_id,settings_version,settings,changed_by) "+
     "VALUES(?,?,?,?::jsonb,?) ON CONFLICT DO NOTHING",a.cell(),a.facility(),req.expectedVersion()+1,body,a.actor())!=1)throw new WorkflowViolation("stale_version");
   event(a,req.commandId(),a.facility(),"SIGNING_SETTINGS_PROPOSED",Map.of("version",req.expectedVersion()+1,"settings",body));
   return Map.of("version",req.expectedVersion()+1);
  });
  return settings(a);
 }
 /**
  * Approves or rejects proposed signing settings. Needs m31:approve and a person other than the proposer, unless the hospital allows the same one. Only the latest version can be
  * decided.
  */
 public Map<String,Object> decideSettings(OperationWorkflow.Actor a,long version,SettingsDecisionRequest req){
  a.requireAny("m31:approve",SETTINGS_APPROVE);
  if(req==null||req.approve()==null)throw new WorkflowViolation("invalid_signing_settings");
  command(a,req.commandId(),"SETTINGS_DECISION",Map.of("version",version,"approve",req.approve()),()->{
   var rows=jdbc.queryForList("SELECT changed_by FROM medicuria_operations.m31_signing_settings WHERE cell_id=? AND facility_id=? AND settings_version=?",UUID.class,a.cell(),a.facility(),version);
   if(rows.isEmpty())throw new WorkflowViolation("not_found");
   if(a.actor().equals(rows.getFirst())&&!proposerMayDecide(a))throw new WorkflowViolation("second_person_required");
   if(latest(a,"m31_signing_settings")!=version||jdbc.update("INSERT INTO medicuria_operations.m31_signing_settings_decisions(cell_id,facility_id,settings_version,proposed_by,approved,decided_by) "+
     "VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING",a.cell(),a.facility(),version,rows.getFirst(),req.approve(),a.actor())!=1)throw new WorkflowViolation("stale_version");
   // The hospital let the proposer decide: a line of its own, for the audit only.
   if(a.actor().equals(rows.getFirst()))jdbc.update("INSERT INTO medicuria_operations.m31_signing_audit_events(event_id,cell_id,facility_id,subject_id,action,actor_id,command_id,detail) VALUES(?,?,?,?,?,?,?,?::jsonb)",
    UUID.randomUUID(),a.cell(),a.facility(),a.facility(),"SIGNING_SETTINGS_DECIDED_WITHOUT_SECOND_PERSON",a.actor(),req.commandId(),store.encode(Map.of("version",version)));
   event(a,req.commandId(),a.facility(),req.approve()?"SIGNING_SETTINGS_APPROVED":"SIGNING_SETTINGS_REJECTED",Map.of("version",version,"proposedBy",rows.getFirst().toString()));
   return Map.of("version",version);
  });
  return settings(a);
 }
 /** Branding and the reopening window apply at once. */
 public Map<String,Object> savePrintSettings(OperationWorkflow.Actor a,PrintSettingsRequest req){
  a.requireAny("m31:approve",SETTINGS_APPROVE);
  if(req==null||req.expectedVersion()==null||req.expectedVersion()<0||req.settings()==null)throw new WorkflowViolation("invalid_signing_settings");
  var next=req.settings().checked();String body=store.encode(next);
  command(a,req.commandId(),"PRINT_SETTINGS",Map.of("expectedVersion",req.expectedVersion(),"settings",body),()->{
   if(latest(a,"m31_print_settings")!=req.expectedVersion()||jdbc.update("INSERT INTO medicuria_operations.m31_print_settings(cell_id,facility_id,settings_version,branding,reopen_minutes,changed_by) "+
     "VALUES(?,?,?,?::jsonb,?,?) ON CONFLICT DO NOTHING",a.cell(),a.facility(),req.expectedVersion()+1,store.encode(next.branding()),next.reopenMinutes(),a.actor())!=1)throw new WorkflowViolation("stale_version");
   event(a,req.commandId(),a.facility(),"PRINT_SETTINGS_CHANGED",Map.of("version",req.expectedVersion()+1,"settings",body));
   return Map.of("version",req.expectedVersion()+1);
  });
  return settings(a);
 }
 /** Letterhead of every print, the hospital's printing choices, and the note titles that make a discharge summary. Not secret, so any admitted member of staff of the facility reads them. */
 public Map<String,Object> branding(OperationWorkflow.Actor a){return store.scoped(a,()->Map.of("branding",store.printSettings(a,null).branding(),"dischargeSummaryTitles",store.signingSettings(a).summaryTitles(),
  "printing",FacilitySettings.printing(jdbc,a.cell(),a.facility())));}
 private void retire(OperationWorkflow.Actor a,UUID command,UUID id,String reason){
  jdbc.update("UPDATE medicuria_operations.m31_signer_credentials SET status='REVOKED',revoked_by=?,revoked_at=clock_timestamp(),revoke_reason=? WHERE credential_id=?",a.actor(),reason,id);
  event(a,command,id,"SIGNER_KEY_REVOKED",Map.of("reason",reason));
 }
 /**
  * A signer asks for a key of their own. One open or active key per signer; a key past its validity is replaced. The key cannot sign before
  * another person approves it.
  */
 public Map<String,Object> request(OperationWorkflow.Actor a,CommandRequest req){
  requireSigner(a);
  if(req==null)throw new WorkflowViolation("invalid_signing_request");
  return command(a,req.commandId(),"KEY_REQUEST",Map.of(),()->{
   // a key whose validity has ended makes way for its replacement
   jdbc.queryForList(KEY+"AND signer_id=? AND status='ACTIVE' AND valid_until<=clock_timestamp() FOR UPDATE",a.cell(),a.facility(),a.actor())
    .forEach(old->retire(a,req.commandId(),(UUID)old.get("credential_id"),"REPLACED"));
   UUID id=UUID.randomUUID();var k=keys.generate(a,id);
   if(jdbc.update("INSERT INTO medicuria_operations.m31_signer_credentials(credential_id,cell_id,facility_id,signer_id,public_key,wrapped_key,wrap_iv,kek_id) VALUES(?,?,?,?,?,?,?,?) "+
     "ON CONFLICT (cell_id,facility_id,signer_id) WHERE status IN('REQUESTED','ACTIVE') DO NOTHING",id,a.cell(),a.facility(),a.actor(),k.publicKey(),k.wrapped(),k.iv(),k.kekId())!=1)
    throw new WorkflowViolation("signer_credential_exists");
   event(a,req.commandId(),id,"SIGNER_KEY_REQUESTED",Map.of("kekId",k.kekId()));
   return keyView(a,key(a,id,false));
  });
 }
 /** Activates or rejects a requested key. Needs m31:approve; nobody approves their own key. The validity may not exceed the facility's limit. */
 public Map<String,Object> decide(OperationWorkflow.Actor a,UUID id,DecisionRequest req){
  a.require("m31:approve");
  if(req==null||req.approve()==null||req.approve()!=(req.validDays()!=null)||req.approve()&&(req.validDays()<1||req.validDays()>365))throw new WorkflowViolation("invalid_signing_request");
  int days=req.approve()?req.validDays():0;
  return command(a,req.commandId(),"KEY_DECISION",Map.of("credential",id.toString(),"approve",req.approve(),"days",days),()->{
   if(days>store.signingSettings(a).keyDaysMax())throw new WorkflowViolation("signer_key_validity_too_long");
   var k=key(a,id,true);
   if(a.actor().equals(k.get("signer_id")))throw new WorkflowViolation("second_person_required");
   if(!"REQUESTED".equals(k.get("status")))throw new WorkflowViolation("signer_credential_decided");
   jdbc.update("UPDATE medicuria_operations.m31_signer_credentials SET status=?,decided_by=?,decided_at=now(),valid_until=CASE WHEN ? THEN now()+make_interval(days=>?) END WHERE credential_id=?",
    req.approve()?"ACTIVE":"REJECTED",a.actor(),req.approve(),days,id);
   event(a,req.commandId(),id,req.approve()?"SIGNER_KEY_ACTIVATED":"SIGNER_KEY_REJECTED",Map.of("signer",k.get("signer_id").toString()));
   return keyView(a,key(a,id,false));
  });
 }
 /** KEY_COMPROMISE also makes every signature of this key invalid, even when the key was revoked earlier; any other reason only stops new signatures. */
 public Map<String,Object> revokeKey(OperationWorkflow.Actor a,UUID id,RevokeRequest req){
  boolean officer=a.permissions().contains("m31:approve");
  if(!officer)requireSigner(a);
  if(req==null||req.reasonCode()==null||!REASON.matcher(req.reasonCode()).matches())throw new WorkflowViolation("invalid_signing_request");
  return command(a,req.commandId(),"KEY_REVOCATION",Map.of("credential",id.toString(),"reason",req.reasonCode()),()->{
   if(!store.signingSettings(a).keyReasons().contains(req.reasonCode()))throw new WorkflowViolation("invalid_signing_request");
   var k=key(a,id,true);
   if(!a.actor().equals(k.get("signer_id"))&&!officer)throw new WorkflowViolation("not_found");
   if(!"ACTIVE".equals(k.get("status"))&&!("REVOKED".equals(k.get("status"))&&"KEY_COMPROMISE".equals(req.reasonCode())&&!"KEY_COMPROMISE".equals(k.get("revoke_reason"))))
    throw new WorkflowViolation("signer_credential_decided");
   retire(a,req.commandId(),id,req.reasonCode());
   return keyView(a,key(a,id,false));
  });
 }

 // ------------------------------------------------------------------ signature
 static UUID signatureId(OperationWorkflow.Actor a,UUID command){
  return UUID.nameUUIDFromBytes(("m31-signature|"+a.cell()+"|"+a.facility()+"|"+a.actor()+"|"+command).getBytes(StandardCharsets.US_ASCII));
 }
 private static String payload(OperationWorkflow.Actor a,String type,Object subject,Object version,Object role,Object digest,Object signer,Object credential,Object privilege,Instant at){
  return String.join("\n","medicuria-signature-v1","cell:"+a.cell(),"facility:"+a.facility(),"subject:"+type,"id:"+subject,"version:"+version,"role:"+role,
   "sha256:"+digest,"signer:"+signer,"credential:"+credential,"privilege:"+privilege,"at:"+at);
 }
 /** Must run inside the scoped transaction that also records what was signed. */
 UUID sign(OperationWorkflow.Actor a,String type,UUID subject,String template,long version,String role,String digest,String attestation,UUID command){
  var settings=store.signingSettings(a);
  if(!settings.nativeProvider())throw new WorkflowViolation("signature_provider_disabled");
  // the key row lock comes first, so every check below holds until commit
  var found=jdbc.queryForList(KEY+"AND signer_id=? AND status='ACTIVE' AND valid_until>clock_timestamp() FOR UPDATE",a.cell(),a.facility(),a.actor());
  Instant now=Objects.requireNonNull(jdbc.queryForObject("SELECT clock_timestamp()",Timestamp.class)).toInstant();
  String privilege=keys.privilege(a,attestation,OPERATIVE.equals(type)?settings.operativePrivileges():settings.documentPrivileges(template,"COUNTERSIGN".equals(role)),now,clock.instant());
  if(found.isEmpty())throw new WorkflowViolation("signer_credential_missing");
  var k=found.getFirst();UUID credential=(UUID)k.get("credential_id"),id=signatureId(a,command);
  String text=payload(a,type,subject,version,role,digest,a.actor(),credential,privilege,now);
  byte[] signature=keys.sign(a,credential,new SigningKeys.NewKey((byte[])k.get("public_key"),(byte[])k.get("wrapped_key"),(byte[])k.get("wrap_iv"),(String)k.get("kek_id")),text);
  if(jdbc.update("INSERT INTO medicuria_operations.m31_signatures(signature_id,cell_id,facility_id,subject_type,subject_id,subject_version,signature_role,content_digest,signed_payload,"+
    "signature,credential_id,signer_id,privilege_code,signed_at,command_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",id,a.cell(),a.facility(),type,subject,version,
    role,digest,text,signature,credential,a.actor(),privilege,Timestamp.from(now),command)!=1)throw new WorkflowViolation("signature_already_recorded");
  event(a,command,id,"SIGNATURE_RECORDED",Map.of("subject",subject.toString(),"subjectType",type,"version",version,"role",role,"contentDigest",digest));
  return id;
 }
 private static void check(SignRequest req){
  if(req==null||req.commandId()==null||req.expectedVersion()<1||req.contentDigest()==null||!req.contentDigest().matches("[a-f0-9]{64}")||req.attestation()==null)
   throw new WorkflowViolation("invalid_signing_request");
 }
 private OperationWorkflow.Item document(UUID id){
  var item=store.getLocked("M31",id,true);
  if(!"DOCUMENT".equals(item.recordType()))throw new WorkflowViolation("record_type_denied");
  return item;
 }
 /** The signature this command already stored, if any: the answer of a repeated request needs no new attestation. */
 boolean recorded(UUID signature,UUID subject,String role,String digest){
  var rows=jdbc.queryForList("SELECT subject_id,signature_role,content_digest FROM medicuria_operations.m31_signatures WHERE signature_id=?",signature);
  if(rows.isEmpty())return false;
  if(!Map.of("subject_id",subject,"signature_role",role,"content_digest",digest).equals(rows.getFirst()))throw new WorkflowViolation("idempotency_collision");
  return true;
 }
 private static Map<String,Object> answer(OperationWorkflow.Item item,String digest,UUID signature){
  return Map.of("itemId",item.id().toString(),"itemVersion",item.version(),"status",item.status(),"contentDigest",digest,"signatureId",signature.toString());
 }
 /** Author signature of the current draft or amendment: the stored signature is the evidence of the existing SIGN or RESIGN transition. */
 public Map<String,Object> signDocument(OperationWorkflow.Actor a,UUID id,SignRequest req){
  a.require("m31:sign");check(req);
  return store.scoped(a,()->{
   var item=document(id);UUID signature=signatureId(a,req.commandId());
   if(!recorded(signature,id,"AUTHOR",req.contentDigest())){
    if(item.version()!=req.expectedVersion())throw new WorkflowViolation("stale_version");
    if(!req.contentDigest().equals(store.signableRendition(a,item).get("content_digest")))throw new WorkflowViolation("document_content_changed");
    store.requireReviewed(a,item);
    sign(a,DOCUMENT,id,String.valueOf(item.fields().get("templateRef")),item.version()+1,"AUTHOR",req.contentDigest(),req.attestation(),req.commandId());
   }
   long earlier=Objects.requireNonNull(jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.document_versions WHERE cell_id=? AND facility_id=? AND item_id=? AND document_version<=?",
    Long.class,a.cell(),a.facility(),id,req.expectedVersion()));
   return answer(store.transition(a,"M31",id,new OperationsApi.TransitionItem(earlier==0?"SIGN":"RESIGN",req.expectedVersion(),
    Map.of("signatureRef",OperationsStore.NATIVE_SIGNATURE+signature,"contentDigest",req.contentDigest()),req.commandId())),req.contentDigest(),signature);
  });
 }
 private Map<String,Object> inForce(OperationWorkflow.Actor a,OperationWorkflow.Item item){
  if(!"DOCUMENT_SIGNED".equals(item.status()))throw new WorkflowViolation("document_not_signed");
  var rows=jdbc.queryForList("SELECT v.document_version,v.actor_id,v.template_ref,r.body_html,r.language,v.content_digest FROM medicuria_operations.document_versions v "+
   "JOIN medicuria_operations.document_renditions r ON r.cell_id=v.cell_id AND r.facility_id=v.facility_id AND r.item_id=v.item_id AND r.content_digest=v.content_digest "+
   "WHERE v.cell_id=? AND v.facility_id=? AND v.item_id=? ORDER BY v.document_version DESC,r.item_version DESC LIMIT 1",a.cell(),a.facility(),item.id());
  if(rows.isEmpty()||!store.sha((String)rows.getFirst().get("body_html")).equals(rows.getFirst().get("content_digest")))throw new WorkflowViolation("document_rendition_not_stored");
  if(a.actor().equals(rows.getFirst().get("actor_id")))throw new WorkflowViolation("second_person_required");
  return rows.getFirst();
 }
 /** Hands a countersigner the exact signed page and records that they received it. Needs m31:sign. */
 public Map<String,Object> reviewForCountersignature(OperationWorkflow.Actor a,UUID id,DocumentSigningService.ReviewRequest req){
  a.require("m31:sign");
  if(req==null||req.commandId()==null||req.expectedVersion()<1)throw new WorkflowViolation("invalid_signing_request");
  String hash=store.fingerprint("COUNTERSIGN_REVIEW","M31",id,req.expectedVersion(),COUNTERSIGN_REVIEW,Map.of());
  return store.scoped(a,()->{
   var item=document(id);
   if(item.version()!=req.expectedVersion())throw new WorkflowViolation("stale_version");
   var v=inForce(a,item);
   if(store.beginCommand(a,req.commandId(),hash)==null){
    store.recordChange(a,req.commandId(),item,COUNTERSIGN_REVIEW,item.status());
    store.completeCommand(a,req.commandId(),item);
   }
   return Map.of("itemId",id.toString(),"itemVersion",item.version(),"status",item.status(),"documentVersion",v.get("document_version"),
    "contentDigest",v.get("content_digest"),"title",item.fields().get("title"),"language",v.get("language"),"html",v.get("body_html"));
  });
 }
 /** A further signature of the version in force by another person. It neither changes the document nor replaces the author signature. */
 public Map<String,Object> countersign(OperationWorkflow.Actor a,UUID id,SignRequest req){
  a.require("m31:sign");check(req);
  return store.scoped(a,()->{
   var item=document(id);UUID signature=signatureId(a,req.commandId());
   if(!recorded(signature,id,"COUNTERSIGN",req.contentDigest())){
    if(item.version()!=req.expectedVersion())throw new WorkflowViolation("stale_version");
    var v=inForce(a,item);
    if(!req.contentDigest().equals(v.get("content_digest")))throw new WorkflowViolation("document_content_changed");
    if(!store.reviewed(a,item,COUNTERSIGN_REVIEW))throw new WorkflowViolation("document_not_reviewed");
    sign(a,DOCUMENT,id,v.get("template_ref").toString(),((Number)v.get("document_version")).longValue(),"COUNTERSIGN",req.contentDigest(),req.attestation(),req.commandId());
   }
   return answer(item,req.contentDigest(),signature);
  });
 }

 // ------------------------------------------------------------------ verification and revocation
 public Map<String,Object> documentSignatures(OperationWorkflow.Actor a,UUID id){
  a.require("m31:read");
  return store.scoped(a,()->{
   if(!"DOCUMENT".equals(store.getLocked("M31",id,false).recordType()))throw new WorkflowViolation("record_type_denied");
   return Map.of("itemId",id.toString(),"revocationReasons",store.signingSettings(a).signatureReasons(),"signatures",verified(a,DOCUMENT,id,
    "SELECT body_html FROM medicuria_operations.document_renditions WHERE cell_id=? AND facility_id=? AND item_id=? AND content_digest=? LIMIT 1"));
  });
 }
 /** Recomputes the digest from the stored bytes and checks every signature with public material only. {@code content} reads the bytes of a digest. */
 List<Map<String,Object>> verified(OperationWorkflow.Actor a,String type,UUID subject,String content){
  var out=new ArrayList<Map<String,Object>>();
  for(var s:jdbc.queryForList("SELECT s.*,c.public_key,c.revoke_reason key_reason,r.revoked_at,r.reason_code FROM medicuria_operations.m31_signatures s "+
   "JOIN medicuria_operations.m31_signer_credentials c ON c.cell_id=s.cell_id AND c.facility_id=s.facility_id AND c.credential_id=s.credential_id "+
   "LEFT JOIN medicuria_operations.m31_signature_revocations r ON r.signature_id=s.signature_id "+
   "WHERE s.cell_id=? AND s.facility_id=? AND s.subject_type=? AND s.subject_id=? ORDER BY s.subject_version DESC,s.signed_at",a.cell(),a.facility(),type,subject)){
   String text=(String)s.get("signed_payload"),digest=(String)s.get("content_digest");
   var bytes=jdbc.queryForList(content,String.class,a.cell(),a.facility(),subject,digest);
   // Genuine means all three: the stored bytes still give the digest, the signed text still matches the record, and the signature fits the key.
   boolean genuine=!bytes.isEmpty()&&store.sha(bytes.getFirst()).equals(digest)
    &&payload(a,type,subject,s.get("subject_version"),s.get("signature_role"),digest,s.get("signer_id"),s.get("credential_id"),s.get("privilege_code"),
     ((Timestamp)s.get("signed_at")).toInstant()).equals(text)
    &&SigningKeys.verify((byte[])s.get("public_key"),text,(byte[])s.get("signature"));
   var v=new LinkedHashMap<String,Object>();
   v.put("signatureId",s.get("signature_id").toString());v.put("version",s.get("subject_version"));v.put("role",s.get("signature_role"));
   v.put("status",!genuine?"INVALID":"KEY_COMPROMISE".equals(s.get("key_reason"))?"KEY_COMPROMISED":s.get("revoked_at")!=null?"REVOKED":"VALID");
   v.put("signerId",s.get("signer_id").toString());v.put("privilege",s.get("privilege_code"));v.put("signedAt",iso(s.get("signed_at")));
   v.put("revokeReason",s.get("reason_code"));v.put("contentDigest",digest);
   // enough to repeat the check outside Medicuria with any Ed25519 implementation
   v.put("payload",text);v.put("signature",Base64.getEncoder().encodeToString((byte[])s.get("signature")));
   v.put("publicKey",Base64.getEncoder().encodeToString((byte[])s.get("public_key")));
   v.put("canRevoke",s.get("revoked_at")==null&&(a.actor().equals(s.get("signer_id"))||a.permissions().contains("m31:approve")));
   out.add(v);
  }
  return out;
 }
 /** One way. The signer or the approving officer may do it; the stored signature itself never changes. */
 public Map<String,Object> revokeSignature(OperationWorkflow.Actor a,UUID id,RevokeRequest req){
  boolean officer=a.permissions().contains("m31:approve");
  if(!officer)requireSigner(a);
  if(req==null||req.reasonCode()==null||!REASON.matcher(req.reasonCode()).matches())throw new WorkflowViolation("invalid_signing_request");
  return command(a,req.commandId(),"SIGNATURE_REVOCATION",Map.of("signature",id.toString(),"reason",req.reasonCode()),()->{
   if(!store.signingSettings(a).signatureReasons().contains(req.reasonCode()))throw new WorkflowViolation("invalid_signing_request");
   var found=jdbc.queryForList("SELECT signer_id,subject_type,subject_id FROM medicuria_operations.m31_signatures WHERE cell_id=? AND facility_id=? AND signature_id=?",a.cell(),a.facility(),id);
   if(found.isEmpty()||!a.actor().equals(found.getFirst().get("signer_id"))&&!officer)throw new WorkflowViolation("not_found");
   UUID subject=(UUID)found.getFirst().get("subject_id");
   // a print of this document in progress finishes first; the next one sees the revocation
   if(DOCUMENT.equals(found.getFirst().get("subject_type")))store.getLocked("M31",subject,true);
   if(jdbc.update("INSERT INTO medicuria_operations.m31_signature_revocations(signature_id,cell_id,facility_id,revoked_by,reason_code) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",
     id,a.cell(),a.facility(),a.actor(),req.reasonCode())!=1)throw new WorkflowViolation("signature_already_revoked");
   event(a,req.commandId(),id,"SIGNATURE_REVOKED",Map.of("subject",subject.toString(),"reason",req.reasonCode()));
   return Map.of("signatureId",id.toString(),"status","REVOKED");
  });
 }
}
