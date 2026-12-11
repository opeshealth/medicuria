package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.billing.BillingLedgerPort.AllocationView;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Invoice adjustment routes used by the M19 invoice screen. Same admission and Idempotency-Key rules as {@link BillingApi};
 * the path below does not collide with any mapping in BillingApi, PrintApi or RelayApi.
 */
@RestController
@RequestMapping("/api/v1/operations/M19/billing")
public final class InvoiceAdjustmentApi {
 private final BillingAdmission admission;
 private final InvoiceAdjustmentService adjustments;
 public InvoiceAdjustmentApi(BillingAdmission admission,InvoiceAdjustmentService adjustments){this.admission=admission;this.adjustments=adjustments;}
 private Cmd cmd(Jwt jwt,String key){
  OperationWorkflow.Actor a=admission.requireAuthoritativeGrant(jwt);
  try{return new Cmd(a,key==null?null:UUID.fromString(key));}catch(IllegalArgumentException e){throw BillingException.bad("idempotency_key_required");}
 }
 private static UUID id(String s){try{return UUID.fromString(s);}catch(IllegalArgumentException e){throw BillingException.bad("invalid_id");}}

 @PostMapping("/invoices/{id}/allocations") public AllocationView allocate(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return adjustments.allocate(cmd(jwt,k),id(id),body);
 }
}
