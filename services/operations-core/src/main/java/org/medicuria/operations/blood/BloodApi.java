package org.medicuria.operations.blood;

import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.WorkforceAdmission;
import org.medicuria.operations.domain.WorkflowViolation;
import static org.medicuria.operations.blood.BloodModels.*;

/**
 * Addresses of the blood bank: units, custody and safety policy. The person's rights are read again for every request, not taken from the token alone.
 */
@RestController
@RequestMapping("/api/v1/operations/M15")
public final class BloodApi {
 private final WorkforceAdmission admission;
 private final BloodStore store;
 public BloodApi(WorkforceAdmission admission,BloodStore store){this.admission=admission;this.store=store;}
 @GetMapping("/units")
 public List<UnitView> list(@RequestParam(required=false)String state,@RequestParam(defaultValue="50")int limit,@RequestParam(defaultValue="0")int offset,
  @RequestParam(defaultValue="false")boolean open,@RequestParam(required=false)String unitRef,@RequestParam(required=false)UUID patientRef,@AuthenticationPrincipal Jwt jwt){
  return store.list(admission.requireAuthoritativeGrant(jwt),state,limit,offset,open,unitRef,patientRef);
 }
 /** M15 settings form: blood bank authority rows are proposed here and used only after a second person approves them. */
 @GetMapping("/policy-proposals")
 public List<java.util.Map<String,Object>> proposals(@RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt jwt){return store.proposals(admission.requireAuthoritativeGrant(jwt),limit);}
 @GetMapping("/policies")
 public List<java.util.Map<String,Object>> policies(@AuthenticationPrincipal Jwt jwt){return store.policies(admission.requireAuthoritativeGrant(jwt));}
 @PostMapping("/policy-proposals") @ResponseStatus(HttpStatus.CREATED)
 public java.util.Map<String,Object> propose(@RequestBody PolicyProposal request,@AuthenticationPrincipal Jwt jwt){
  if(request==null||request.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  return store.propose(admission.requireAuthoritativeGrant(jwt),request);
 }
 @PostMapping("/policy-proposals/{id}/decision")
 public java.util.Map<String,Object> decide(@PathVariable UUID id,@RequestBody PolicyDecision request,@AuthenticationPrincipal Jwt jwt){
  if(request==null||request.expectedVersion()<1)throw new WorkflowViolation("invalid_blood_action");
  return store.decide(admission.requireAuthoritativeGrant(jwt),id,request);
 }
 @GetMapping("/custody-receivers")
 public List<java.util.Map<String,Object>> custodyReceivers(@AuthenticationPrincipal Jwt jwt){return store.custodyReceivers(admission.requireAuthoritativeGrant(jwt));}
 @GetMapping("/policy-status")
 public PolicyStatus policy(@AuthenticationPrincipal Jwt jwt){return store.policyStatus(admission.requireAuthoritativeGrant(jwt));}
 @GetMapping("/units/{id}")
 public UnitView one(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){return store.one(admission.requireAuthoritativeGrant(jwt),id);}
 @PostMapping("/units")
 @ResponseStatus(HttpStatus.CREATED)
 public UnitView receive(@RequestBody Intake request,@AuthenticationPrincipal Jwt jwt){
  if(request==null||request.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  return store.receive(admission.requireAuthoritativeGrant(jwt),request);
 }
 @PostMapping("/units/{id}/actions")
 public UnitView action(@PathVariable UUID id,@RequestBody Change request,@AuthenticationPrincipal Jwt jwt){
  if(request==null||request.commandId()==null||request.expectedVersion()<1)throw new WorkflowViolation("invalid_blood_action");
  return store.change(admission.requireAuthoritativeGrant(jwt),id,request);
 }
 @GetMapping("/units/{id}/screening")
 public List<ScreeningView> screening(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){return store.screening(admission.requireAuthoritativeGrant(jwt),id);}
 @GetMapping("/units/{id}/transfusion")
 public List<TransfusionEventView> transfusion(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){return store.transfusion(admission.requireAuthoritativeGrant(jwt),id);}
 /** Laboratory grouping and crossmatch: recorded by one person (m15:intake), verified, rejected or withdrawn by another (m15:screen_review). */
 @GetMapping("/lab-results")
 public List<LabResultView> labResults(@RequestParam(defaultValue="100")int limit,@RequestParam(required=false)UUID patientRef,@AuthenticationPrincipal Jwt jwt){return store.labResults(admission.requireAuthoritativeGrant(jwt),limit,patientRef);}
 @PostMapping("/lab-results") @ResponseStatus(HttpStatus.CREATED)
 public LabResultView recordLab(@RequestBody LabResult request,@AuthenticationPrincipal Jwt jwt){
  if(request==null||request.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  return store.recordLab(admission.requireAuthoritativeGrant(jwt),request);
 }
 @PostMapping("/lab-results/{id}/decision")
 public LabResultView decideLab(@PathVariable UUID id,@RequestBody LabDecision request,@AuthenticationPrincipal Jwt jwt){
  if(request==null||request.expectedVersion()<1)throw new WorkflowViolation("invalid_blood_action");
  return store.decideLab(admission.requireAuthoritativeGrant(jwt),id,request);
 }
 /** Physician worklist: transfusions with an open reaction waiting for review. */
 @GetMapping("/open-reactions")
 public List<OpenReaction> openReactions(@AuthenticationPrincipal Jwt jwt){return store.openReactions(admission.requireAuthoritativeGrant(jwt));}
 @GetMapping("/units/{id}/trace")
 public List<TraceView> trace(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){return store.trace(admission.requireAuthoritativeGrant(jwt),id);}
}
