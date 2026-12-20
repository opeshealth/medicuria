package org.medicuria.operations;

import java.util.*;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/**
 * Approvals inbox, two-signature policy and the M21 first signature. Contract contracts/openapi/medicuria-director-governance-v1.yaml.
 * Validated JWT plus a current workforce grant. X-Medicuria-Hr-Token (optional) is the viewer's own HR token, passed by the web proxy
 * so HR items are read with the viewer's HR permissions; it is forwarded to hr-payroll-core only, never stored or logged.
 */
@RestController
public final class ApprovalsInboxApi {
 private final WorkforceAdmission admission;private final ApprovalsInbox inbox;private final ProcurementTwoSignatures two;
 public ApprovalsInboxApi(WorkforceAdmission admission,ApprovalsInbox inbox,ProcurementTwoSignatures two){this.admission=admission;this.inbox=inbox;this.two=two;}
 private static <T> ResponseEntity<T> ok(T body){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);}

 @GetMapping("/api/v1/operations/governance/approvals-inbox")
 public ResponseEntity<Map<String,Object>> inbox(@RequestHeader(value="X-Medicuria-Hr-Token",required=false) String hrToken,@AuthenticationPrincipal Jwt jwt){
  return ok(inbox.inbox(admission.requireAuthoritativeGrant(jwt),hrToken));
 }
 @GetMapping("/api/v1/operations/governance/approvals-policy")
 public ResponseEntity<Map<String,Object>> policy(@AuthenticationPrincipal Jwt jwt){return ok(two.policy(admission.requireAuthoritativeGrant(jwt)));}
 @PostMapping("/api/v1/operations/M21/procurement/requisitions/{itemId}/first-signature")
 public ResponseEntity<Map<String,Object>> firstSignature(@PathVariable UUID itemId,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){
  return ok(two.firstSignature(admission.requireAuthoritativeGrant(jwt),itemId,body));
 }

 @GetMapping("/api/v1/operations/governance/decisions")
 public ResponseEntity<Map<String,Object>> decisions(@RequestParam java.time.Instant from,@RequestParam java.time.Instant to,@AuthenticationPrincipal Jwt jwt){
  return ok(inbox.decisions(admission.requireAuthoritativeGrant(jwt),from,to));
 }
}
