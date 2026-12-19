package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * M19 import of the stores journal posted by M22 (operations outbox event STORES_JOURNAL_POSTED) into the ledger. m19:read lists what
 * waits and what was imported; m19:post imports (POST needs an {@code Idempotency-Key} header, UUID). Contract:
 * contracts/openapi/medicuria-operations-m19-billing-v1.json (stores journal section).
 */
@RestController
@RequestMapping("/api/v1/operations/M19/billing/ledger/stores-journal")
public final class StoresJournalImportApi {
 private final BillingAdmission admission;
 private final StoresJournalImportService service;
 public StoresJournalImportApi(BillingAdmission admission, StoresJournalImportService service) { this.admission = admission; this.service = service; }
 private OperationWorkflow.Actor actor(Jwt jwt) { return admission.requireAuthoritativeGrant(jwt); }

 @ExceptionHandler(BillingException.class)
 public org.springframework.http.ResponseEntity<Map<String, String>> billing(BillingException ex) {
  return org.springframework.http.ResponseEntity.status(ex.status()).body(Map.of("error", ex.getMessage()));
 }
 @ExceptionHandler(org.springframework.dao.DataIntegrityViolationException.class)
 public org.springframework.http.ResponseEntity<Map<String, String>> integrity(org.springframework.dao.DataIntegrityViolationException ex) {
  return org.springframework.http.ResponseEntity.status(409).body(Map.of("error", "stores_journal_import_conflict"));
 }

 @GetMapping
 public Map<String, Object> pending(@AuthenticationPrincipal Jwt jwt) { return service.pending(actor(jwt)); }
 @PostMapping("/import")
 public Map<String, Object> importPending(@RequestHeader(value = "Idempotency-Key", required = false) String key, @AuthenticationPrincipal Jwt jwt) {
  OperationWorkflow.Actor a = actor(jwt);
  UUID id;
  try { id = key == null ? null : UUID.fromString(key); } catch (IllegalArgumentException e) { throw BillingException.bad("idempotency_key_required"); }
  return service.importPending(new Cmd(a, id));
 }
}
