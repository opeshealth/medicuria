package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;

/** Corrections waiting for a second person and their decision ({@link CorrectionRequestService}). Same admission and Idempotency-Key rules as {@link BillingApi}. */
@RestController
@RequestMapping("/api/v1/operations/M19/billing")
public final class CorrectionRequestApi {
 private final BillingAdmission admission;
 private final CorrectionRequestService requests;
 public CorrectionRequestApi(BillingAdmission admission,CorrectionRequestService requests){this.admission=admission;this.requests=requests;}
 private static UUID id(String s){try{return UUID.fromString(s);}catch(IllegalArgumentException e){throw BillingException.bad("invalid_id");}}

 @GetMapping("/worklists/correction-requests") public List<Map<String,Object>> waiting(@RequestParam(required=false) String status,@AuthenticationPrincipal Jwt jwt){
  return requests.list(admission.requireAuthoritativeGrant(jwt),status);
 }
 @PostMapping("/correction-requests/{id}/decision") public Map<String,Object> decide(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  OperationWorkflow.Actor a=admission.requireAuthoritativeGrant(jwt);
  Cmd c;
  try{c=new Cmd(a,k==null?null:UUID.fromString(k));}catch(IllegalArgumentException e){throw BillingException.bad("idempotency_key_required");}
  return requests.decide(c,id(id),body);
 }
}
