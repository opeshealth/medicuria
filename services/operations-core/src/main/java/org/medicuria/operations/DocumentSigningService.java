package org.medicuria.operations;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M31-S05: the signer is handed the exact stored bytes, that hand-over is audited, and only then can the same person sign the
 * same version. The digest that is signed or amended is always recomputed here from the stored rendition. Signature and
 * amendment remain the existing SIGN/RESIGN/AMEND transitions, with their independent evidence, audit and outbox.
 */
@Service
public final class DocumentSigningService {
 public record ReviewRequest(long expectedVersion,UUID commandId){}
 /** contentDigest is the SHA-256 the signer's browser computed over the bytes it displayed; it is only compared, never stored. */
 public record SignRequest(long expectedVersion,String contentDigest,String signatureRef,UUID commandId){}
 public record AmendRequest(long expectedVersion,String amendmentReason,String previousRef,UUID commandId){}
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 public DocumentSigningService(OperationsStore store,JdbcTemplate jdbc){
  this.store=Objects.requireNonNull(store);this.jdbc=Objects.requireNonNull(jdbc);
 }
 private static boolean blank(String v){return v==null||v.isBlank();}
 private OperationWorkflow.Item document(UUID id){
  var item=store.getLocked("M31",id,true);
  if(!"DOCUMENT".equals(item.recordType()))throw new WorkflowViolation("record_type_denied");
  return item;
 }
 private static Map<String,Object> result(OperationWorkflow.Item item){
  return Map.of("itemId",item.id().toString(),"itemVersion",item.version(),"status",item.status(),
   "contentDigest",item.fields().get("contentDigest"));
 }
 /** True for the current version; an older one is accepted only to repeat the answer of a command that already completed. */
 private boolean current(OperationWorkflow.Actor a,OperationWorkflow.Item item,long expected,UUID command){
  if(item.version()==expected)return true;
  if(Objects.requireNonNull(jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.command_idempotency WHERE cell_id=? AND facility_id=? "+
    "AND actor_id=? AND command_id=? AND item_id=?",Long.class,a.cell(),a.facility(),a.actor(),command,item.id()))<1)
   throw new WorkflowViolation("stale_version");
  return false;
 }
 /**
  * Hands the signer the exact stored page and records that this person received this version. Needs m31:sign. sign() refuses anyone without
  * this record.
  */
 public Map<String,Object> review(OperationWorkflow.Actor actor,UUID id,ReviewRequest req){
  actor.require("m31:sign");
  if(req==null||req.commandId()==null||req.expectedVersion()<1)throw new WorkflowViolation("invalid_signing_request");
  String hash=store.fingerprint("DOCUMENT_REVIEW","M31",id,req.expectedVersion(),OperationsStore.SIGNING_REVIEW,Map.of());
  return store.scoped(actor,()->{
   var item=document(id);
   if(item.version()!=req.expectedVersion())throw new WorkflowViolation("stale_version");
   var stored=store.signableRendition(actor,item);
   if(store.beginCommand(actor,req.commandId(),hash)==null){
    store.recordChange(actor,req.commandId(),item,OperationsStore.SIGNING_REVIEW,item.status());
    store.completeCommand(actor,req.commandId(),item);
   }
   var out=new LinkedHashMap<>(result(item));
   out.put("title",item.fields().get("title"));out.put("language",stored.get("language"));out.put("html",stored.get("body_html"));
   if("DOCUMENT_AMENDED".equals(item.status())){
    out.put("amendmentReason",item.fields().get("amendmentReason"));out.put("previousRef",item.fields().get("previousRef"));
   }
   return out;
  });
 }
 /**
  * Signs the version that was reviewed. Needs m31:sign. Refuses content that differs from the reviewed digest, a signer who did not review it,
  * and signature evidence made for other bytes. Uses the SIGN transition, or RESIGN after an amendment.
  */
 public Map<String,Object> sign(OperationWorkflow.Actor actor,UUID id,SignRequest req){
  actor.require("m31:sign");
  if(req==null||req.commandId()==null||req.expectedVersion()<1||blank(req.signatureRef())
    ||req.contentDigest()==null||!req.contentDigest().matches("[a-f0-9]{64}"))
   throw new WorkflowViolation("invalid_signing_request");
  return store.scoped(actor,()->{
   var item=document(id);
   boolean fresh=current(actor,item,req.expectedVersion(),req.commandId());
   if(fresh){
    if(!req.contentDigest().equals(store.signableRendition(actor,item).get("content_digest")))
     throw new WorkflowViolation("document_content_changed");
    store.requireReviewed(actor,item);
   }
   long earlier=Objects.requireNonNull(jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.document_versions WHERE cell_id=? AND "+
    "facility_id=? AND item_id=? AND document_version<=?",Long.class,actor.cell(),actor.facility(),id,req.expectedVersion()));
   String action=earlier==0?"SIGN":"RESIGN",signature=req.signatureRef().strip();
   var signed=store.transition(actor,"M31",id,new OperationsApi.TransitionItem(action,req.expectedVersion(),
    Map.of("signatureRef",signature,"contentDigest",req.contentDigest()),req.commandId()));
   // the independent signature evidence must be for these bytes, not merely for this document
   if(fresh&&Objects.requireNonNull(jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.external_evidence WHERE cell_id=? AND "+
     "facility_id=? AND item_id=? AND evidence_kind='verified_signature' AND for_action=? AND expected_version=? AND external_ref=? "+
     "AND digest_sha256=? AND approver_id<>? AND revoked_at IS NULL AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",
     Long.class,actor.cell(),actor.facility(),id,action,req.expectedVersion(),signature,req.contentDigest(),signed.createdBy()))<1)
    throw new WorkflowViolation("document_signature_digest_mismatch");
   return result(signed);
  });
 }
 /**
  * Turns the corrected content stored since the last signed version into an amendment. Needs m31:amend, a reason and the reference of the
  * earlier version. The digest is computed here, never taken from the caller.
  */
 public Map<String,Object> amend(OperationWorkflow.Actor actor,UUID id,AmendRequest req){
  actor.require("m31:amend");
  if(req==null||req.commandId()==null||req.expectedVersion()<1||blank(req.amendmentReason())||blank(req.previousRef()))
   throw new WorkflowViolation("invalid_signing_request");
  return store.scoped(actor,()->{
   current(actor,document(id),req.expectedVersion(),req.commandId());
   // renditions are append-only, so a replay of this command finds the same one
   var rows=jdbc.queryForList("SELECT r.item_version,r.body_html,r.content_digest FROM medicuria_operations.document_renditions r "+
    "WHERE r.cell_id=? AND r.facility_id=? AND r.item_id=? AND r.item_version<=? AND r.item_version>(SELECT max(v.document_version) "+
    "FROM medicuria_operations.document_versions v WHERE v.cell_id=r.cell_id AND v.facility_id=r.facility_id AND v.item_id=r.item_id "+
    "AND v.document_version<=?) ORDER BY r.item_version DESC LIMIT 1",actor.cell(),actor.facility(),id,req.expectedVersion(),req.expectedVersion());
   if(rows.isEmpty())throw new WorkflowViolation("document_amendment_not_stored");
   String digest=store.sha((String)rows.getFirst().get("body_html"));
   if(!digest.equals(rows.getFirst().get("content_digest")))throw new WorkflowViolation("document_amendment_not_stored");
   return result(store.transition(actor,"M31",id,new OperationsApi.TransitionItem("AMEND",req.expectedVersion(),
    Map.of("amendmentReason",req.amendmentReason().strip(),"previousRef",req.previousRef().strip(),"contentDigest",digest,
     "storageRef",DocumentPrintService.storageRef(id,((Number)rows.getFirst().get("item_version")).longValue())),req.commandId())));
  });
 }
}
