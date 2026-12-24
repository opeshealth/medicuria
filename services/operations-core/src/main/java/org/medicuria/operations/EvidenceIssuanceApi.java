package org.medicuria.operations;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/**
 * Requests for evidence and the decision on them. The person's rights are read again for every request, not taken from the token alone.
 */
@RestController
@RequestMapping("/api/v1/operations")
public final class EvidenceIssuanceApi {
 private final WorkforceAdmission admission;
 private final EvidenceIssuanceService service;
 public EvidenceIssuanceApi(WorkforceAdmission admission,EvidenceIssuanceService service){
  this.admission=admission;this.service=service;
 }
 @PostMapping("/{module}/items/{itemId}/evidence-requests")
 @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> request(@PathVariable String module,@PathVariable UUID itemId,
   @RequestBody EvidenceIssuanceService.EvidenceRequest body,@AuthenticationPrincipal Jwt jwt){
  return service.request(admission.requireAuthoritativeGrant(jwt),module,itemId,body);
 }
 @GetMapping("/{module}/items/{itemId}/evidence-requests")
 public List<Map<String,Object>> list(@PathVariable String module,@PathVariable UUID itemId,
   @AuthenticationPrincipal Jwt jwt){
  return service.list(admission.requireAuthoritativeGrant(jwt),module,itemId);
 }
 @PostMapping("/{module}/items/{itemId}/evidence-requests/{requestId}/decision")
 public Map<String,Object> decide(@PathVariable String module,@PathVariable UUID itemId,@PathVariable UUID requestId,
   @RequestBody EvidenceIssuanceService.EvidenceDecision body,@AuthenticationPrincipal Jwt jwt){
  return service.decide(admission.requireAuthoritativeGrant(jwt),module,itemId,requestId,body);
 }
}
