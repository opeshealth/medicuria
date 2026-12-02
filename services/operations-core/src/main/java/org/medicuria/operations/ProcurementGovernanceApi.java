package org.medicuria.operations;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** M21 procurement policy, RFQ comparison, supplier contracts, budget/supplier reports and fail-closed seams. Scope comes only from the verified grant. */
@RestController
@RequestMapping("/api/v1/operations/M21/procurement")
public final class ProcurementGovernanceApi {
 private final WorkforceAdmission admission;
 private final ProcurementGovernanceService service;
 public ProcurementGovernanceApi(WorkforceAdmission admission,ProcurementGovernanceService service){
  this.admission=admission;this.service=service;
 }
 @GetMapping("/policy")
 public Map<String,Object> policy(@AuthenticationPrincipal Jwt jwt){
  return service.policy(admission.requireAuthoritativeGrant(jwt));
 }
 @PostMapping("/policy")
 @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> setPolicy(@RequestBody ProcurementGovernanceService.PolicyRequest request,@AuthenticationPrincipal Jwt jwt){
  return service.setPolicy(admission.requireAuthoritativeGrant(jwt),request);
 }
 @PostMapping("/policy/{version}/activate")
 @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> activatePolicy(@PathVariable int version,@RequestBody ProcurementGovernanceService.ActivationRequest request,
   @AuthenticationPrincipal Jwt jwt){
  return service.activatePolicy(admission.requireAuthoritativeGrant(jwt),version,request);
 }
 @GetMapping("/{itemId}/quotation-comparison")
 public Map<String,Object> compare(@PathVariable UUID itemId,@AuthenticationPrincipal Jwt jwt){
  return service.compare(admission.requireAuthoritativeGrant(jwt),itemId);
 }
 @GetMapping("/suppliers/{supplierId}/contracts")
 public List<Map<String,Object>> contracts(@PathVariable UUID supplierId,@AuthenticationPrincipal Jwt jwt){
  return service.listContracts(admission.requireAuthoritativeGrant(jwt),supplierId);
 }
 @PostMapping("/suppliers/{supplierId}/contracts")
 @ResponseStatus(HttpStatus.CREATED)
 public List<Map<String,Object>> recordContract(@PathVariable UUID supplierId,
   @RequestBody ProcurementGovernanceService.ContractRequest request,@AuthenticationPrincipal Jwt jwt){
  return service.recordContract(admission.requireAuthoritativeGrant(jwt),supplierId,request);
 }
 @GetMapping("/reports/budget-commitments")
 public Map<String,Object> budgetCommitments(@AuthenticationPrincipal Jwt jwt){
  return service.budgetCommitments(admission.requireAuthoritativeGrant(jwt));
 }
 @GetMapping("/reports/supplier-performance")
 public Map<String,Object> supplierPerformance(@AuthenticationPrincipal Jwt jwt){
  return service.supplierPerformance(admission.requireAuthoritativeGrant(jwt));
 }
 @GetMapping("/integrations/status")
 public Map<String,Object> integrationStatus(@AuthenticationPrincipal Jwt jwt){
  return service.integrationStatus(admission.requireAuthoritativeGrant(jwt));
 }
 @PostMapping("/integrations/{seam}/dispatch")
 public Map<String,Object> dispatch(@PathVariable String seam,@AuthenticationPrincipal Jwt jwt){
  return service.dispatch(admission.requireAuthoritativeGrant(jwt),seam);
 }
}
