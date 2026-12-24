package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.billing.BillingLedgerPort.AllocationView;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Invoice adjustment routes used by the M19 invoice screen. A typed payer share and a credit note answer with a request (status REQUESTED) while the
 * hospital wants a second person for them ({@link CorrectionRequestService}). Same admission and Idempotency-Key rules as {@link BillingApi};
 * the path below does not collide with any mapping in BillingApi, PrintApi or RelayApi.
 */
@RestController
@RequestMapping("/api/v1/operations/M19/billing")
public final class InvoiceAdjustmentApi {
 private final BillingAdmission admission;
 private final InvoiceAdjustmentService adjustments;
 private final CorrectionRequestService corrections;
 private final AgreedShare shares;
 public InvoiceAdjustmentApi(BillingAdmission admission,InvoiceAdjustmentService adjustments,CorrectionRequestService corrections,AgreedShare shares){this.admission=admission;this.adjustments=adjustments;this.corrections=corrections;this.shares=shares;}
 /** The agreed share is read before any transaction. The insurance token is the caller's own, added by the web proxy; without it the share is billed and marked as not checked. */
 private AgreedShare.Answer agreed(Cmd c,Map<String,Object> body,String insuranceToken){
  BillingService.requireShare(c.actor());
  return shares.read(c.actor().actor(),body!=null&&body.get("payerRef") instanceof String p?p:null,insuranceToken);
 }
 private Cmd cmd(Jwt jwt,String key){
  OperationWorkflow.Actor a=admission.requireAuthoritativeGrant(jwt);
  try{return new Cmd(a,key==null?null:UUID.fromString(key));}catch(IllegalArgumentException e){throw BillingException.bad("idempotency_key_required");}
 }
 private static UUID id(String s){try{return UUID.fromString(s);}catch(IllegalArgumentException e){throw BillingException.bad("invalid_id");}}

 @PostMapping("/invoices/{id}/allocations") public Object allocate(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@RequestHeader(value="X-Medicuria-Insurance-Token",required=false) String insuranceToken,@AuthenticationPrincipal Jwt jwt){
  Cmd c=cmd(jwt,k);var agreed=agreed(c,body,insuranceToken);return corrections.ask("PAYER_SHARE",c,id(id),body,agreed,()->adjustments.allocate(c,id(id),body,agreed));
 }
 @PostMapping("/invoices/{id}/allocations/percent") public Object allocatePercent(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@RequestHeader(value="X-Medicuria-Insurance-Token",required=false) String insuranceToken,@AuthenticationPrincipal Jwt jwt){
  Cmd c=cmd(jwt,k);var agreed=agreed(c,body,insuranceToken);return corrections.ask("PAYER_SHARE",c,id(id),body,agreed,()->adjustments.allocatePercent(c,id(id),body,agreed));
 }
 /** Shares billed without the agreement or different from it, for finance. */
 @GetMapping("/worklists/insurer-shares") public Map<String,Object> insurerShares(@AuthenticationPrincipal Jwt jwt){return shares.toCheck(admission.requireAuthoritativeGrant(jwt));}
 @PostMapping("/invoices/{id}/allocations/{allocationId}/settle") public AllocationView settle(@PathVariable String id,@PathVariable String allocationId,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return adjustments.settle(cmd(jwt,k),id(id),id(allocationId),body);
 }
 @PostMapping("/invoices/{id}/allocations/{allocationId}/release") public AllocationView release(@PathVariable String id,@PathVariable String allocationId,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return adjustments.release(cmd(jwt,k),id(id),id(allocationId),body);
 }
 @PostMapping("/invoices/{id}/allocations/{allocationId}/write-off") public AllocationView writeOff(@PathVariable String id,@PathVariable String allocationId,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return adjustments.writeOff(cmd(jwt,k),id(id),id(allocationId),body);
 }
 @PostMapping("/invoices/{id}/allocations/{allocationId}/clear-settlement") public Map<String,Object> clearSettlement(@PathVariable String id,@PathVariable String allocationId,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return adjustments.clearSettlement(cmd(jwt,k),id(id),id(allocationId),body);
 }
 @PostMapping("/invoices/{id}/credit-note") public Object creditNote(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  Cmd c=cmd(jwt,k);return corrections.ask("CREDIT_NOTE",c,id(id),body,()->adjustments.creditNote(c,id(id),body));
 }
}
