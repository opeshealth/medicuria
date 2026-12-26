package org.medicuria.operations;

import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/** M31 template designer storage, the usual templates of a new hospital and the fail-closed e-signature request. Scope comes from the verified grant. */
@RestController
@RequestMapping("/api/v1/operations/M31")
public final class M31TemplateApi {
 public record SaveDefinition(Map<String,Object> definition,long expectedVersion,UUID commandId){}
 private final WorkforceAdmission admission;
 private final OperationsStore store;
 private final ESignatureProvider signatures;
 private final UsualTemplates usual;
 public M31TemplateApi(WorkforceAdmission admission,OperationsStore store,ESignatureProvider signatures,UsualTemplates usual){
  this.admission=admission;this.store=store;this.signatures=signatures;this.usual=usual;
 }
 public record UsualTemplatesCommand(UUID commandId){}
 @GetMapping("/usual-templates")
 public Map<String,Object> usualTemplates(@AuthenticationPrincipal Jwt jwt){return usual.list(admission.requireAuthoritativeGrant(jwt));}
 @PostMapping("/usual-templates/prepare")
 public Map<String,Object> prepareUsualTemplates(@RequestBody UsualTemplatesCommand request,@AuthenticationPrincipal Jwt jwt){
  return usual.prepare(admission.requireAuthoritativeGrant(jwt),request==null?null:request.commandId());
 }
 @PostMapping("/usual-templates/publish")
 public Map<String,Object> publishUsualTemplates(@RequestBody UsualTemplatesCommand request,@AuthenticationPrincipal Jwt jwt){
  return usual.publish(admission.requireAuthoritativeGrant(jwt),request==null?null:request.commandId());
 }
 @GetMapping("/templates/{itemId}/definition")
 public OperationsStore.TemplateDefinition definition(@PathVariable UUID itemId,@AuthenticationPrincipal Jwt jwt){
  return store.templateDefinition(admission.requireAuthoritativeGrant(jwt),itemId);
 }
 @PostMapping("/templates/{itemId}/definition")
 public OperationWorkflow.Item save(@PathVariable UUID itemId,@RequestBody SaveDefinition request,@AuthenticationPrincipal Jwt jwt){
  if(request==null||request.commandId()==null||request.expectedVersion()<1)throw new WorkflowViolation("invalid_transition");
  return store.saveTemplateDefinition(admission.requireAuthoritativeGrant(jwt),itemId,request.expectedVersion(),request.commandId(),request.definition());
 }
 @PostMapping("/items/{itemId}/signature-requests")
 @ResponseStatus(HttpStatus.ACCEPTED)
 public Map<String,String> requestSignature(@PathVariable UUID itemId,@AuthenticationPrincipal Jwt jwt){
  return requestSignature(admission.requireAuthoritativeGrant(jwt),itemId);
 }
 Map<String,String> requestSignature(OperationWorkflow.Actor actor,UUID itemId){
  actor.require("m31:sign");
  ESignatureProvider.SignatureRequest request=store.signatureRequest(actor,itemId);
  ESignatureProvider.Accepted accepted=signatures.request(request);
  if(accepted==null||accepted.providerRequestRef()==null||accepted.providerRequestRef().isBlank())
   throw new WorkflowViolation("esignature_provider_invalid_response");
  return Map.of("providerRequestRef",accepted.providerRequestRef(),"state","PENDING_EXTERNAL_SIGNATURE");
 }
}
