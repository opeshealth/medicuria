package org.medicuria.operations;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.medicuria.operations.domain.WorkflowViolation;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/**
 * The figures the drawn stock office pages show (drawing 7) and no earlier read gave: reconciliations, batches in every state, reorder
 * suggestions, count sheets, the approvals list, losses, report tabs, list totals, supplier scores and balance. Every list answers with the
 * number of ALL matching records beside one page of them. Contract: contracts/openapi/medicuria-operations-m22-stores-v1.json.
 */
@RestController
@RequestMapping("/api/v1/operations/M22/stores/office")
public final class StockOfficeReadsApi {
 private final WorkforceAdmission admission;
 private final StockOfficeReadsService service;
 public StockOfficeReadsApi(WorkforceAdmission admission, StockOfficeReadsService service) { this.admission = admission; this.service = service; }
 private org.medicuria.operations.domain.OperationWorkflow.Actor actor(Jwt jwt) { return admission.requireAuthoritativeGrant(jwt); }
 /** A search text or month may arrive percent-encoded twice from the web proxy; a text that is not valid encoding is used as it came. */
 private static String plain(String v) {
  if (v == null || v.isBlank()) return null;
  if (v.length() > 240) throw new WorkflowViolation("invalid_range");
  try { return URLDecoder.decode(v.replace("+", "%2B"), StandardCharsets.UTF_8).strip(); } catch (IllegalArgumentException e) { return v.strip(); }
 }

 @GetMapping("/reconciliations/{page}")
 public Map<String, Object> reconciliation(@PathVariable String page, @RequestParam(required = false) String state, @RequestParam(required = false) String q,
   @RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @AuthenticationPrincipal Jwt jwt) {
  return service.reconciliation(actor(jwt), page, state, plain(q), limit, offset);
 }
 @GetMapping("/batches")
 public Map<String, Object> batches(@RequestParam(defaultValue = "ALL") String view, @RequestParam(required = false) String q,
   @RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @AuthenticationPrincipal Jwt jwt) {
  return service.batches(actor(jwt), view, plain(q), limit, offset);
 }
 @GetMapping("/reorder-suggestions")
 public Map<String, Object> reorder(@RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @AuthenticationPrincipal Jwt jwt) {
  return service.reorderSuggestions(actor(jwt), limit, offset);
 }
 @GetMapping("/count-sheets")
 public Map<String, Object> countSheets(@RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @AuthenticationPrincipal Jwt jwt) {
  return service.countSheets(actor(jwt), limit, offset);
 }
 @GetMapping("/approvals")
 public Map<String, Object> approvals(@AuthenticationPrincipal Jwt jwt) { return service.approvals(actor(jwt)); }
 /** The hospital's own names of its currencies (M19 setting), for amounts on the stores and purchasing pages: "FCFA" instead of the code. */
 @GetMapping("/currency-names")
 public Map<String, Object> currencyNames(@AuthenticationPrincipal Jwt jwt) { return service.currencyNames(actor(jwt)); }
 @GetMapping("/losses")
 public Map<String, Object> losses(@RequestParam(required = false) String month, @AuthenticationPrincipal Jwt jwt) {
  return service.losses(actor(jwt), plain(month));
 }
 @GetMapping("/reports/{tab}")
 public Map<String, Object> report(@PathVariable String tab, @RequestParam(required = false) String month, @AuthenticationPrincipal Jwt jwt) { return service.report(actor(jwt), tab, month); }
 @GetMapping("/list-totals")
 public Map<String, Object> totals(@RequestParam String list, @AuthenticationPrincipal Jwt jwt) { return service.listTotals(actor(jwt), list); }
 @GetMapping("/supplier-scores")
 public Map<String, Object> scores(@RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @AuthenticationPrincipal Jwt jwt) {
  return service.supplierScores(actor(jwt), limit, offset);
 }
 @GetMapping("/supplier-balance")
 public Map<String, Object> supplierBalance(@RequestParam UUID supplierId, @AuthenticationPrincipal Jwt jwt) {
  return service.supplierBalance(actor(jwt), supplierId);
 }
 /** Drawn "Supplier invoice: choose the order, enter lines": the invoice total and its lines, recorded together. */
 @PostMapping("/invoices/{itemId}") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> invoice(@PathVariable UUID itemId, @RequestBody StockOfficeReadsService.InvoiceWithLinesRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.recordInvoiceWithLines(actor(jwt), itemId, r);
 }
}
