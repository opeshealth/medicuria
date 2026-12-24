package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * M19 vendor bills and operating expenses (V506). Admitted through {@link BillingAdmission} like {@link BillingApi}; permissions are checked in
 * {@link ExpenseService}. Every POST needs an {@code Idempotency-Key} header (UUID).
 */
@RestController
@RequestMapping("/api/v1/operations/M19/billing")
public final class ExpenseApi {
 private final BillingAdmission admission;
 private final ExpenseService expenses;
 public ExpenseApi(BillingAdmission admission,ExpenseService expenses){this.admission=admission;this.expenses=expenses;}
 private OperationWorkflow.Actor actor(Jwt jwt){return admission.requireAuthoritativeGrant(jwt);}
 private Cmd cmd(Jwt jwt,String key){
  OperationWorkflow.Actor a=actor(jwt);
  try{return new Cmd(a,key==null?null:UUID.fromString(key));}catch(IllegalArgumentException e){throw BillingException.bad("idempotency_key_required");}
 }
 private static UUID id(String s){try{return UUID.fromString(s);}catch(IllegalArgumentException e){throw BillingException.bad("invalid_id");}}

 @GetMapping("/expenses") public Map<String,Object> list(@RequestParam(required=false) String status,@RequestParam(defaultValue="0") int offset,@RequestParam(defaultValue="200") int limit,@AuthenticationPrincipal Jwt jwt){
  return expenses.list(actor(jwt),status,offset,limit);
 }
 @GetMapping("/expenses/{id}") public Map<String,Object> detail(@PathVariable String id,@AuthenticationPrincipal Jwt jwt){return expenses.detail(actor(jwt),id(id));}
 @PostMapping("/expenses") public Map<String,Object> record(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return expenses.record(cmd(jwt,k),body);
 }
 @PostMapping("/expenses/{id}/approve") public Map<String,Object> approve(@PathVariable String id,@RequestBody(required=false) Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return expenses.approve(cmd(jwt,k),id(id),body==null?Map.of():body);
 }
 /** The first of two signatures on a bill above the hospital's limit. */
 @PostMapping("/expenses/{id}/first-signature") public Map<String,Object> firstSignature(@PathVariable String id,@RequestBody(required=false) Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return expenses.firstSignature(cmd(jwt,k),id(id),body==null?Map.of():body);
 }
 @PostMapping("/expenses/{id}/refuse") public Map<String,Object> refuse(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return expenses.refuse(cmd(jwt,k),id(id),body);
 }
 @PostMapping("/expenses/{id}/pay") public Map<String,Object> pay(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return expenses.pay(cmd(jwt,k),id(id),body);
 }
}
