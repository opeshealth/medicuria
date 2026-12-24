package org.medicuria.operations.mortuary;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.WorkforceAdmission;
import org.medicuria.operations.domain.WorkflowViolation;
import static org.medicuria.operations.mortuary.MortuaryModels.*;

/**
 * Addresses of the mortuary: cases, custody, holds and approvals. The person's rights are read again for every request, not taken from the token alone.
 * Every change needs a command id, so a retry is not done twice.
 */
@RestController
@RequestMapping("/api/v1/operations/M27")
public final class MortuaryApi {
 private final WorkforceAdmission admission;
 private final MortuaryStore store;
 public MortuaryApi(WorkforceAdmission admission,MortuaryStore store){
  this.admission=admission;this.store=store;
 }
 @GetMapping("/cases")
 public List<CaseView> list(@RequestParam(defaultValue="50")int limit,
                           @AuthenticationPrincipal Jwt jwt){
  return store.list(admission.requireAuthoritativeGrant(jwt),limit);
 }
 @GetMapping("/cases/{id}")
 public CaseView one(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){
  return store.one(admission.requireAuthoritativeGrant(jwt),id);
 }
 @GetMapping("/custody-receivers")
 public List<CustodyReceiverView> custodyReceivers(@AuthenticationPrincipal Jwt jwt){
  return store.custodyReceivers(admission.requireAuthoritativeGrant(jwt));
 }
 @GetMapping("/intake-candidates")
 public List<IntakeCandidateView> intakeCandidates(@AuthenticationPrincipal Jwt jwt){
  return store.intakeCandidates(admission.requireAuthoritativeGrant(jwt));
 }
 @GetMapping("/cases/{id}/evidence-options")
 public List<EvidenceOptionView> evidenceOptions(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){
  return store.evidenceOptions(admission.requireAuthoritativeGrant(jwt),id);
 }
 @GetMapping("/decedents/{decedentRef}/intake-evidence")
 public List<EvidenceOptionView> intakeEvidence(@PathVariable UUID decedentRef,@AuthenticationPrincipal Jwt jwt){
  return store.intakeEvidence(admission.requireAuthoritativeGrant(jwt),decedentRef);
 }
 @PostMapping("/cases")
 @ResponseStatus(HttpStatus.CREATED)
 public CaseView receive(@RequestBody Intake request,@AuthenticationPrincipal Jwt jwt){
  if(request==null||request.commandId()==null)
   throw new WorkflowViolation("idempotency_key_required");
  return store.receive(admission.requireAuthoritativeGrant(jwt),request);
 }
 @PostMapping("/cases/{id}/actions")
 public CaseView action(@PathVariable UUID id,@RequestBody Change request,
                         @AuthenticationPrincipal Jwt jwt){
  if(request==null||request.commandId()==null||request.expectedVersion()<1)
   throw new WorkflowViolation("invalid_mortuary_action");
  return store.change(admission.requireAuthoritativeGrant(jwt),id,request);
 }
 @GetMapping("/cases/{id}/custody")
 public List<CustodyView> custody(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){
  return store.custodyHistory(admission.requireAuthoritativeGrant(jwt),id);
 }
 @GetMapping("/cases/{id}/holds")
 public List<HoldView> holds(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){
  return store.legalHolds(admission.requireAuthoritativeGrant(jwt),id);
 }
 @GetMapping("/cases/{id}/approvals")
 public List<ApprovalView> approvals(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){
  return store.approvals(admission.requireAuthoritativeGrant(jwt),id);
 }
 @GetMapping("/decedents/{decedentRef}/mortality-reference")
 public MortalityReferenceView mortalityReference(@PathVariable UUID decedentRef,
                                                   @AuthenticationPrincipal Jwt jwt){
  return store.mortalityReference(admission.requireAuthoritativeGrant(jwt),decedentRef);
 }
 @GetMapping("/cases/{id}/release-record")
 public ReleaseRecordView releaseRecord(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){
  return store.releaseRecord(admission.requireAuthoritativeGrant(jwt),id);
 }
 @GetMapping("/cases/reports/summary")
 public SummaryView summary(@AuthenticationPrincipal Jwt jwt){
  return store.summary(admission.requireAuthoritativeGrant(jwt));
 }
 @GetMapping("/cases/{id}/audit")
 public List<AuditView> audit(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){
  return store.audit(admission.requireAuthoritativeGrant(jwt),id);
 }
}
