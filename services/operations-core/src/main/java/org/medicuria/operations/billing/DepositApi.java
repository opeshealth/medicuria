package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * M19 deposit application and refund (V511). Admitted through {@link BillingAdmission} like {@link BillingApi}; permissions are checked in
 * {@link DepositService}. Every POST needs an {@code Idempotency-Key} header (UUID).
 */
@RestController
@RequestMapping("/api/v1/operations/M19/billing")
public final class DepositApi {
 private final BillingAdmission admission;
 private final DepositService deposits;
 public DepositApi(BillingAdmission admission,DepositService deposits){this.admission=admission;this.deposits=deposits;}
 private OperationWorkflow.Actor actor(Jwt jwt){return admission.requireAuthoritativeGrant(jwt);}
 private Cmd cmd(Jwt jwt,String key){
  OperationWorkflow.Actor a=actor(jwt);
  try{return new Cmd(a,key==null?null:UUID.fromString(key));}catch(IllegalArgumentException e){throw BillingException.bad("idempotency_key_required");}
 }
 private static UUID id(String s){try{return UUID.fromString(s);}catch(IllegalArgumentException e){throw BillingException.bad("invalid_id");}}

 @PostMapping("/deposits/{id}/applications") public Map<String,Object> apply(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return deposits.apply(cmd(jwt,k),id(id),body);
 }
 @GetMapping("/deposits/{id}/applications") public List<Map<String,Object>> uses(@PathVariable String id,@AuthenticationPrincipal Jwt jwt){
  return deposits.uses(actor(jwt),id(id));
 }
 @PostMapping("/deposit-applications/{id}/release") public Map<String,Object> release(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return deposits.release(cmd(jwt,k),id(id),body);
 }
 @PostMapping("/deposits/{id}/verification") public Map<String,Object> verify(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return deposits.verify(cmd(jwt,k),id(id),body);
 }
 @PostMapping("/deposits/{id}/not-received") public Map<String,Object> notReceived(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return deposits.notReceived(cmd(jwt,k),id(id),body);
 }
 @PostMapping("/deposits/{id}/refunds") public Map<String,Object> requestRefund(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return deposits.requestRefund(cmd(jwt,k),id(id),body);
 }
 @GetMapping("/deposit-refunds") public List<Map<String,Object>> refunds(@RequestParam(required=false) String status,@RequestParam(required=false) String from,@RequestParam(required=false) String to,@AuthenticationPrincipal Jwt jwt){
  return deposits.refunds(actor(jwt),status,from,to);
 }
 @PostMapping("/deposit-refunds/{id}/decision") public Map<String,Object> decide(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return deposits.decideRefund(cmd(jwt,k),id(id),body);
 }
 @PostMapping("/deposit-refunds/{id}/settle") public Map<String,Object> settle(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return deposits.settleRefund(cmd(jwt,k),id(id),body);
 }
}
