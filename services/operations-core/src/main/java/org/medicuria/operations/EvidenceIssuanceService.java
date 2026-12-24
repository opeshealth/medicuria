package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.ModuleCatalog;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * Two-person issuance of external_evidence rows. One actor records a claim about an external artifact,
 * a different actor issues it, and neither may be the maker of the record the evidence is for.
 * Issuance attests that two authorized people reviewed the reference; it does not verify a signature
 * or inspect the artifact itself.
 */
@Service
public final class EvidenceIssuanceService {
 public record EvidenceRequest(String forAction,long expectedVersion,String evidenceKind,String externalRef,
   String issuerRef,String digestSha256,String validFrom,String validUntil,UUID commandId){}
 public record EvidenceDecision(String decision,String reason,UUID commandId){}

 /** Evidence consumed outside the item state machine, keyed by module, then for_action, to evidence_kind. */
 private static final Map<String,Map<String,String>> DIRECT_ACTIONS=Map.of(
  "M22",Map.of("RECEIVE_STOCK","stock_receipt","RETURN_STOCK","stock_return"),
  "M23",Map.of("RECORD_CALIBRATION","calibration_safe"));
 private static final String CODE="[A-Za-z0-9_.:/-]{1,160}";
 private static final String COLUMNS="request_id,item_id,module_id,for_action,expected_version,evidence_kind,external_ref,"+
  "issuer_ref,digest_sha256,valid_from,valid_until,requested_by,requested_at,state,decided_by,decided_at,decision_reason,evidence_id";

 private final EvidenceIssuerGateway issuer;
 private final JsonMapper json;
 public EvidenceIssuanceService(EvidenceIssuerGateway issuer,JsonMapper json){this.issuer=issuer;this.json=json;}

 private record ItemState(String status,long version,UUID createdBy){}
 private static String permission(String module,String verb){return module.toLowerCase(Locale.ROOT)+":evidence_"+verb;}
 private static String sha(String text){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));}
  catch(NoSuchAlgorithmException e){throw new IllegalStateException("sha256_unavailable");}
 }
 private static Instant instant(String value){
  try{return Instant.parse(Objects.requireNonNull(value));}
  catch(RuntimeException e){throw new WorkflowViolation("invalid_evidence_request");}
 }
 // Every statement names the caller's cell and facility as well as relying on row-level security: a policy fault must not widen what is read or changed.
 private ItemState item(OperationWorkflow.Actor actor,String module,UUID id){
  var rows=issuer.jdbc().query("SELECT status,version,created_by FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND module_id=? AND id=?",
   (rs,i)->new ItemState(rs.getString("status"),rs.getLong("version"),rs.getObject("created_by",UUID.class)),actor.cell(),actor.facility(),module,id);
  if(rows.size()!=1)throw new WorkflowViolation("not_found");
  return rows.getFirst();
 }
 private static void requireLegal(String module,ItemState item,String action,String kind){
  if(kind.equals(DIRECT_ACTIONS.getOrDefault(module,Map.of()).get(action)))return;
  boolean step=ModuleCatalog.require(module).steps().stream().anyMatch(
   s->s.from().equals(item.status())&&s.action().equals(action)&&s.evidence().equals(kind));
  if(!step)throw new WorkflowViolation("evidence_not_applicable");
 }
 /** Audit row and outbox event of one evidence step, written through the issuer login in the same transaction. */
 private void audit(OperationWorkflow.Actor actor,UUID item,String module,String action,String from,String to,
                    long version,UUID command,UUID request){
  UUID event=UUID.randomUUID();
  issuer.jdbc().update("INSERT INTO medicuria_operations.audit_events(event_id,cell_id,facility_id,item_id,module_id,action,"+
   "from_status,to_status,item_version,actor_id,command_id,field_digest) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
   event,actor.cell(),actor.facility(),item,module,action,from,to,version,actor.actor(),command,sha(request.toString()));
  issuer.jdbc().update("INSERT INTO medicuria_operations.outbox(event_id,cell_id,facility_id,item_id,module_id,event_type,event_version,payload) "+
   "VALUES(?,?,?,?,?,?,?,?::jsonb)",event,actor.cell(),actor.facility(),item,module,action,version,
   json.writeValueAsString(Map.of("itemId",item.toString(),"module",module,"requestId",request.toString(),"state",to)));
 }
 private Map<String,Object> byId(OperationWorkflow.Actor actor,UUID id){
  return issuer.jdbc().queryForMap("SELECT "+COLUMNS+" FROM medicuria_operations.evidence_issuance_requests WHERE cell_id=? AND facility_id=? AND request_id=?",
   actor.cell(),actor.facility(),id);
 }

 /**
  * Records a claim that an external reference supports one action on one version of a record. Needs the module's evidence request right. The
  * creator of the record is refused, and so is a record that has moved on.
  */
 public Map<String,Object> request(OperationWorkflow.Actor actor,String module,UUID itemId,EvidenceRequest req){
  ModuleCatalog.require(module);
  actor.require(permission(module,"request"));
  if(req==null||req.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  if(req.forAction()==null||req.evidenceKind()==null||req.externalRef()==null||req.issuerRef()==null
     ||!req.forAction().matches("[A-Z_]{2,64}")||req.expectedVersion()<1
     ||!req.externalRef().matches(CODE)||!req.issuerRef().matches(CODE)
     ||req.digestSha256()==null||!req.digestSha256().matches("[0-9a-f]{64}"))
   throw new WorkflowViolation("invalid_evidence_request");
  Instant from=instant(req.validFrom()),until=instant(req.validUntil());
  if(!until.isAfter(from)||!until.isAfter(Instant.now()))throw new WorkflowViolation("invalid_evidence_request");
  String hash=sha(module+"|"+itemId+"|"+req.forAction()+"|"+req.expectedVersion()+"|"+req.evidenceKind()+"|"+
   req.externalRef()+"|"+req.issuerRef()+"|"+req.digestSha256()+"|"+from+"|"+until);
  return issuer.scoped(actor,()->{
   ItemState item=item(actor,module,itemId);
   if(actor.actor().equals(item.createdBy()))throw new WorkflowViolation("evidence_self_issue_denied");
   if(item.version()!=req.expectedVersion())throw new WorkflowViolation("stale_version");
   requireLegal(module,item,req.forAction(),req.evidenceKind());
   UUID id=UUID.randomUUID();
   int inserted=issuer.jdbc().update("INSERT INTO medicuria_operations.evidence_issuance_requests(request_id,cell_id,facility_id,item_id,"+
    "module_id,for_action,expected_version,evidence_kind,external_ref,issuer_ref,digest_sha256,valid_from,valid_until,requested_by,"+
    "request_command,request_hash) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
    id,actor.cell(),actor.facility(),itemId,module,req.forAction(),req.expectedVersion(),req.evidenceKind(),req.externalRef(),
    req.issuerRef(),req.digestSha256(),Timestamp.from(from),Timestamp.from(until),actor.actor(),req.commandId(),hash);
   if(inserted==0){
    var prior=issuer.jdbc().queryForList("SELECT request_id,request_hash FROM medicuria_operations.evidence_issuance_requests "+
     "WHERE cell_id=? AND facility_id=? AND requested_by=? AND request_command=?",actor.cell(),actor.facility(),actor.actor(),req.commandId());
    if(prior.isEmpty())throw new WorkflowViolation("evidence_request_already_pending");
    if(!hash.equals(prior.getFirst().get("request_hash")))throw new WorkflowViolation("idempotency_collision");
    return byId(actor,(UUID)prior.getFirst().get("request_id"));
   }
   audit(actor,itemId,module,"EVIDENCE_REQUESTED",null,"PENDING",item.version(),req.commandId(),id);
   return byId(actor,id);
  });
 }

 /** The latest 50 evidence requests of one record. Needs the module's evidence request or issue right. */
 public List<Map<String,Object>> list(OperationWorkflow.Actor actor,String module,UUID itemId){
  ModuleCatalog.require(module);
  if(!actor.permissions().contains(permission(module,"request"))&&!actor.permissions().contains(permission(module,"issue")))
   throw new WorkflowViolation("capability_denied");
  return issuer.scoped(actor,()->{
   item(actor,module,itemId);
   return issuer.jdbc().queryForList("SELECT "+COLUMNS+" FROM medicuria_operations.evidence_issuance_requests "+
    "WHERE cell_id=? AND facility_id=? AND module_id=? AND item_id=? ORDER BY requested_at DESC,request_id LIMIT 50",actor.cell(),actor.facility(),module,itemId);
  });
 }

 /**
  * Issues or rejects a pending claim. Needs the module's evidence issue right. The decider must be neither the requester nor the creator of the
  * record. Issuing refuses a record that changed since the request, and an expired claim.
  */
 public Map<String,Object> decide(OperationWorkflow.Actor actor,String module,UUID itemId,UUID requestId,EvidenceDecision d){
  ModuleCatalog.require(module);
  actor.require(permission(module,"issue"));
  if(d==null||d.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  if(!"ISSUE".equals(d.decision())&&!"REJECT".equals(d.decision()))throw new WorkflowViolation("invalid_evidence_request");
  String reason=d.reason()==null?null:d.reason().strip();
  if("REJECT".equals(d.decision())&&(reason==null||reason.isEmpty()))throw new WorkflowViolation("evidence_reject_reason_required");
  if(reason!=null&&(reason.length()>500||reason.chars().anyMatch(c->c<32)))throw new WorkflowViolation("invalid_evidence_request");
  return issuer.scoped(actor,()->{
   var rows=issuer.jdbc().queryForList("SELECT * FROM medicuria_operations.evidence_issuance_requests "+
    "WHERE cell_id=? AND facility_id=? AND request_id=? AND item_id=? AND module_id=? FOR UPDATE",actor.cell(),actor.facility(),requestId,itemId,module);
   if(rows.size()!=1)throw new WorkflowViolation("not_found");
   Map<String,Object> row=rows.getFirst();
   UUID requester=(UUID)row.get("requested_by");
   if(actor.actor().equals(requester))throw new WorkflowViolation("maker_checker_denied");
   if(!"PENDING".equals(row.get("state"))){
    boolean sameDecision=d.commandId().equals(row.get("decision_command"))&&actor.actor().equals(row.get("decided_by"))
     &&("ISSUE".equals(d.decision())?"ISSUED":"REJECTED").equals(row.get("state"));
    if(sameDecision)return byId(actor,requestId);
    throw new WorkflowViolation("evidence_request_already_decided");
   }
   ItemState item=item(actor,module,itemId);
   if(actor.actor().equals(item.createdBy())||requester.equals(item.createdBy()))
    throw new WorkflowViolation("evidence_self_issue_denied");
   long expected=((Number)row.get("expected_version")).longValue();
   if("REJECT".equals(d.decision())){
    issuer.jdbc().update("UPDATE medicuria_operations.evidence_issuance_requests SET state='REJECTED',decided_by=?,decision_command=?,"+
     "decided_at=clock_timestamp(),decision_reason=? WHERE cell_id=? AND facility_id=? AND request_id=?",actor.actor(),d.commandId(),reason,actor.cell(),actor.facility(),requestId);
    audit(actor,itemId,module,"EVIDENCE_REJECTED","PENDING","REJECTED",item.version(),d.commandId(),requestId);
    return byId(actor,requestId);
   }
   if(item.version()!=expected)throw new WorkflowViolation("evidence_item_version_changed");
   requireLegal(module,item,(String)row.get("for_action"),(String)row.get("evidence_kind"));
   if(!((Timestamp)row.get("valid_until")).toInstant().isAfter(Instant.now()))throw new WorkflowViolation("evidence_request_expired");
   UUID evidence=UUID.randomUUID();
   issuer.jdbc().update("INSERT INTO medicuria_operations.external_evidence(evidence_id,cell_id,facility_id,item_id,for_action,expected_version,"+
    "evidence_kind,external_ref,issuer_ref,approver_id,valid_from,valid_until,digest_sha256) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
    evidence,actor.cell(),actor.facility(),itemId,row.get("for_action"),expected,row.get("evidence_kind"),row.get("external_ref"),
    row.get("issuer_ref"),actor.actor(),row.get("valid_from"),row.get("valid_until"),String.valueOf(row.get("digest_sha256")));
   issuer.jdbc().update("UPDATE medicuria_operations.evidence_issuance_requests SET state='ISSUED',decided_by=?,decision_command=?,"+
    "decided_at=clock_timestamp(),decision_reason=?,evidence_id=? WHERE cell_id=? AND facility_id=? AND request_id=?",actor.actor(),d.commandId(),reason,evidence,actor.cell(),actor.facility(),requestId);
   audit(actor,itemId,module,"EVIDENCE_ISSUED","PENDING","ISSUED",item.version(),d.commandId(),requestId);
   return byId(actor,requestId);
  });
 }
}
