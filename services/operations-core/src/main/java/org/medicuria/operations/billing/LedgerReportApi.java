package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * M19 ledger reports, manual journals and treasury reconciliations. Admission through {@link BillingAdmission}; m19:read for reads,
 * m19:post for manual journals and reconciliations. Every POST needs an {@code Idempotency-Key} header (UUID).
 */
@RestController
@RequestMapping("/api/v1/operations/M19/billing")
public final class LedgerReportApi {
 private final BillingAdmission admission;
 private final LedgerReportService ledger;
 private final CorrectionRequestService corrections;
 public LedgerReportApi(BillingAdmission admission,LedgerReportService ledger,CorrectionRequestService corrections){this.admission=admission;this.ledger=ledger;this.corrections=corrections;}
 private OperationWorkflow.Actor actor(Jwt jwt){return admission.requireAuthoritativeGrant(jwt);}
 private Cmd cmd(Jwt jwt,String key){
  OperationWorkflow.Actor a=actor(jwt);
  try{return new Cmd(a,key==null?null:UUID.fromString(key));}catch(IllegalArgumentException e){throw BillingException.bad("idempotency_key_required");}
 }
 private static UUID id(String s){try{return UUID.fromString(s);}catch(IllegalArgumentException e){throw BillingException.bad("invalid_id");}}

 // Redacted error mapping for this controller (BillingErrors is limited to its own controllers): stable codes, never SQL text.
 private static final java.util.regex.Pattern CODE=java.util.regex.Pattern.compile("(m19_[a-z_]+)");
 /** The m19_* code of a database refusal as a 409, else the given status and code. */
 private static org.springframework.http.ResponseEntity<Map<String,String>> dbCode(Throwable ex,int fallback,String fallbackCode){
  for(Throwable t=ex;t!=null;t=t.getCause()){
   String m=t.getMessage();
   if(m!=null){java.util.regex.Matcher x=CODE.matcher(m);if(x.find())return org.springframework.http.ResponseEntity.status(409).body(Map.of("error",x.group(1)));}
  }
  return org.springframework.http.ResponseEntity.status(fallback).body(Map.of("error",fallbackCode));
 }
 @ExceptionHandler(BillingException.class)
 public org.springframework.http.ResponseEntity<Map<String,String>> billing(BillingException ex){
  return org.springframework.http.ResponseEntity.status(ex.status()).body(Map.of("error",ex.getMessage()));
 }
 @ExceptionHandler(org.springframework.dao.DataIntegrityViolationException.class)
 public org.springframework.http.ResponseEntity<Map<String,String>> integrity(org.springframework.dao.DataIntegrityViolationException ex){return dbCode(ex,409,"billing_integrity_conflict");}
 @ExceptionHandler(org.springframework.transaction.TransactionSystemException.class)
 public org.springframework.http.ResponseEntity<Map<String,String>> commitFailed(org.springframework.transaction.TransactionSystemException ex){
  var answer=dbCode(ex,503,"billing_unavailable");
  if(answer.getStatusCode().value()==503)org.medicuria.operations.api.FailureLog.logFailure(ex);
  return answer;
 }

 @GetMapping("/ledger/statements") public Map<String,Object> statements(@RequestParam(required=false) String currency,@RequestParam(required=false) String from,@RequestParam(required=false) String to,@AuthenticationPrincipal Jwt jwt){
  return ledger.statements(actor(jwt),currency,from,to);
 }
 @GetMapping("/ledger/aging") public Map<String,Object> aging(@RequestParam(required=false) String currency,@RequestParam(required=false) String asOf,@AuthenticationPrincipal Jwt jwt){
  return ledger.aging(actor(jwt),currency,asOf);
 }
 @PostMapping("/ledger/journals") public Map<String,Object> manualJournal(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return ledger.postManualJournal(cmd(jwt,k),body);
 }
 @PostMapping("/ledger/journals/{id}/reverse") public Map<String,Object> reverseJournal(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return ledger.reverseJournal(cmd(jwt,k),id(id),body);
 }
 @GetMapping("/ledger/periods") public Map<String,Object> periods(@AuthenticationPrincipal Jwt jwt){return ledger.periods(actor(jwt));}
 @PostMapping("/ledger/periods") public Map<String,Object> lockPeriod(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return ledger.lockPeriod(cmd(jwt,k),body);
 }
 @PostMapping("/ledger/periods/reopen") public Map<String,Object> reopenPeriod(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return ledger.reopenPeriod(cmd(jwt,k),body);
 }
 @PostMapping("/ledger/period-steps/{id}/decision") public Map<String,Object> decidePeriodStep(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return ledger.decidePeriodStep(cmd(jwt,k),id(id),body);
 }
 @PostMapping("/ledger/transfers") public Object transferMoney(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  Cmd c=cmd(jwt,k);return corrections.ask("TREASURY_TRANSFER",c,c.id(),body,()->ledger.transferMoney(c,body));
 }
 @GetMapping("/ledger/transfers") public Map<String,Object> transfers(@AuthenticationPrincipal Jwt jwt){return ledger.transfers(actor(jwt));}
 @GetMapping("/ledger/subledger") public Map<String,Object> subledger(@RequestParam String kind,@RequestParam(required=false) String currency,@AuthenticationPrincipal Jwt jwt){
  return ledger.subledger(actor(jwt),kind,currency);
 }
 /** The general ledger of one account, one page at a time, with the balance brought forward and the running balance. */
 @GetMapping("/ledger/movements/{code}") public Map<String,Object> accountMovements(@PathVariable String code,@RequestParam(required=false) String currency,@RequestParam(required=false) String from,
   @RequestParam(required=false) String to,@RequestParam(defaultValue="0") int offset,@RequestParam(defaultValue="100") int limit,@AuthenticationPrincipal Jwt jwt){
  return ledger.accountMovements(actor(jwt),code,currency,from,to,offset,limit);
 }
 /** What the books still carry that a person should look at; nothing is changed. */
 @GetMapping("/ledger/checks") public Map<String,Object> checks(@AuthenticationPrincipal Jwt jwt){return ledger.checks(actor(jwt));}
 @GetMapping("/ledger/export") public Map<String,Object> exportJournals(@RequestParam(required=false) String currency,@RequestParam(required=false) String from,@RequestParam(required=false) String to,@AuthenticationPrincipal Jwt jwt){
  return ledger.exportJournals(actor(jwt),currency,from,to);
 }
 @GetMapping("/reconciliations") public Map<String,Object> reconciliations(@RequestParam(required=false) String status,@AuthenticationPrincipal Jwt jwt){
  return ledger.reconciliations(actor(jwt),status);
 }
 @PostMapping("/reconciliations") public Map<String,Object> createReconciliation(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return ledger.createReconciliation(cmd(jwt,k),body);
 }
 @PostMapping("/reconciliations/{id}/close") public Map<String,Object> closeReconciliation(@PathVariable String id,@RequestBody(required=false) Map<String,Object> body,
   @RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return ledger.closeReconciliation(cmd(jwt,k),id(id),body==null?Map.of():body);
 }
}
