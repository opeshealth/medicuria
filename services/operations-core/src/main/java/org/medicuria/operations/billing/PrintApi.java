package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * M19 printable documents (P10 invoice, P11 receipt, DOC-M19-07 statement). Admission, grants and idempotency are the same
 * as {@link BillingApi}: generation needs m19:print, template maker-checker needs m19:config / m19:config_approve.
 */
@RestController
@RequestMapping("/api/v1/operations/M19/billing/print")
public final class PrintApi {
 private final BillingAdmission admission;
 private final BillingPrintService print;
 public PrintApi(BillingAdmission admission,BillingPrintService print){this.admission=admission;this.print=print;}
 private OperationWorkflow.Actor actor(Jwt jwt){return admission.requireAuthoritativeGrant(jwt);}
 private Cmd cmd(Jwt jwt,String key){
  OperationWorkflow.Actor a=actor(jwt);
  try{return new Cmd(a,key==null?null:UUID.fromString(key));}catch(IllegalArgumentException e){throw BillingException.bad("idempotency_key_required");}
 }
 private static UUID id(String s){try{return UUID.fromString(s);}catch(IllegalArgumentException e){throw BillingException.bad("invalid_id");}}

 @GetMapping("/templates") public List<Map<String,Object>> templates(@AuthenticationPrincipal Jwt jwt){return print.templates(actor(jwt));}
 @PostMapping("/templates") public Map<String,Object> createTemplate(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return print.createTemplate(cmd(jwt,k),body);}
 @PostMapping("/templates/{id}/approve") public Map<String,Object> approve(@PathVariable String id,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return print.approveTemplate(cmd(jwt,k),id(id));}
 @PostMapping("/templates/{id}/retire") public Map<String,Object> retire(@PathVariable String id,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return print.retireTemplate(cmd(jwt,k),id(id));}

 @PostMapping("/invoices/{id}") public Map<String,Object> invoice(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return print.printInvoice(cmd(jwt,k),id(id),Body.of(body,"locale").text("locale",2));
 }
 @PostMapping("/receipts/{paymentId}") public Map<String,Object> receipt(@PathVariable String paymentId,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return print.printReceipt(cmd(jwt,k),id(paymentId),Body.of(body,"locale").text("locale",2));
 }
 @PostMapping("/statements") public Map<String,Object> statement(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  Body b=Body.of(body,"accountId","locale","from","until");
  return print.printStatement(cmd(jwt,k),b.uuid("accountId"),b.text("locale",2),b.optInstant("from"),b.optInstant("until"));
 }
 @PostMapping("/shifts/{id}") public Map<String,Object> shift(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return print.printShift(cmd(jwt,k),id(id),Body.of(body,"locale").text("locale",2));
 }
 @PostMapping("/charge-requests") public Map<String,Object> chargeRequest(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  Body b=Body.of(body,"accountId","locale");
  return print.printChargeRequest(cmd(jwt,k),b.uuid("accountId"),b.text("locale",2));
 }
 @PostMapping("/advance-acknowledgments/{paymentId}") public Map<String,Object> advance(@PathVariable String paymentId,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return print.printAdvanceAcknowledgment(cmd(jwt,k),id(paymentId),Body.of(body,"locale").text("locale",2));
 }
 @PostMapping("/credit-notes/{refundId}") public Map<String,Object> creditNote(@PathVariable String refundId,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return print.printCreditNote(cmd(jwt,k),id(refundId),Body.of(body,"locale").text("locale",2));
 }
 @PostMapping("/cash-authorizations/{refundId}") public Map<String,Object> cashAuthorization(@PathVariable String refundId,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return print.printCashAuthorization(cmd(jwt,k),id(refundId),Body.of(body,"locale").text("locale",2));
 }
 @PostMapping("/daily-reports") public Map<String,Object> dailyReport(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  Body b=Body.of(body,"locale","from","until");
  return print.printDailyReport(cmd(jwt,k),b.optInstant("from"),b.optInstant("until"),b.text("locale",2));
 }
 // ------------------------------------------------------------------ V509: the folio, clearance, ledger and expense screens
 @PostMapping("/deposits/{id}") public Map<String,Object> deposit(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return print.printDepositReceipt(cmd(jwt,k),id(id),Body.of(body,"locale").text("locale",2));
 }
 /** The refund receipt is the existing refund and credit note (DOC-M19-06): a SETTLED refund only. An approved cash pay-out is /cash-authorizations. */
 @PostMapping("/refunds/{id}") public Map<String,Object> refund(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return print.printCreditNote(cmd(jwt,k),id(id),Body.of(body,"locale").text("locale",2));
 }
 @PostMapping("/accounts/{id}/statement") public Map<String,Object> accountStatement(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  Body b=Body.of(body,"locale","from","until");
  return print.printStatement(cmd(jwt,k),id(id),b.text("locale",2),b.optInstant("from"),b.optInstant("until"));
 }
 @PostMapping("/accounts/{id}/preview-summary") public Map<String,Object> previewSummary(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return print.printPreviewSummary(cmd(jwt,k),id(id),Body.of(body,"locale").text("locale",2));
 }
 @PostMapping("/accounts/{id}/discharge-receipt") public Map<String,Object> dischargeReceipt(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return print.printDischargeReceipt(cmd(jwt,k),id(id),Body.of(body,"locale").text("locale",2));
 }
 @PostMapping("/ledger/statements") public Map<String,Object> ledger(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  Body b=Body.of(body,"locale","view");
  return print.printLedgerReport(cmd(jwt,k),b.optText("view",20),b.text("locale",2));
 }
 /** The expense screen sends no language; the voucher is then printed in French, the hospital's working language. */
 @PostMapping("/expenses/{id}") public Map<String,Object> expense(@PathVariable String id,@RequestBody(required=false) Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  String locale=Body.of(body==null?Map.<String,Object>of():body,"locale").optText("locale",2);
  return print.printExpenseVoucher(cmd(jwt,k),id(id),locale==null?"fr":locale);
 }
 @GetMapping("/documents") public List<Map<String,Object>> documents(@RequestParam(required=false) String sourceType,@RequestParam(required=false) String sourceId,@AuthenticationPrincipal Jwt jwt){
  return print.documents(actor(jwt),sourceType,sourceId==null?null:id(sourceId));
 }
 @GetMapping("/documents/{id}") public Map<String,Object> document(@PathVariable String id,@AuthenticationPrincipal Jwt jwt){return print.document(actor(jwt),id(id));}
}
