package org.medicuria.operations;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/**
 * Drawn stock-office commands with no service before: the stores journal posted to finance through the operations outbox,
 * "Record reason" on count reconciliation and ward consumption, and "Request what is below par". Contract:
 * contracts/openapi/medicuria-operations-m22-stores-v1.json (office section).
 */
@RestController
@RequestMapping("/api/v1/operations/M22/stores/office")
public final class StockOfficeCommandsApi {
 private final WorkforceAdmission admission;
 private final StockOfficeCommandsService service;
 public StockOfficeCommandsApi(WorkforceAdmission admission, StockOfficeCommandsService service) {
  this.admission = admission; this.service = service;
 }
 private org.medicuria.operations.domain.OperationWorkflow.Actor actor(Jwt jwt) { return admission.requireAuthoritativeGrant(jwt); }

 /** What the reader may do under the jobs the hospital picked (stock_decision_approvers, stock_month_approvers, M21 stock_requisition_jobs). */
 @GetMapping("/who-may")
 public Map<String, Object> whoMay(@AuthenticationPrincipal Jwt jwt) {
  return service.whoMay(actor(jwt));
 }
 @GetMapping("/journal")
 public Map<String, Object> journal(@RequestParam String month, @AuthenticationPrincipal Jwt jwt) {
  return service.journal(actor(jwt), month);
 }
 @GetMapping("/journal/postings")
 public List<Map<String, Object>> postings(@RequestParam(required = false) String month, @AuthenticationPrincipal Jwt jwt) {
  return service.journalPostings(actor(jwt), month);
 }
 @PostMapping("/journal/post") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> post(@RequestBody StockOfficeCommandsService.PostJournalRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.postJournal(actor(jwt), r);
 }
 @GetMapping("/variance-reasons")
 public List<Map<String, Object>> reasons(@RequestParam String kind, @RequestParam(defaultValue = "false") boolean all,
   @RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.varianceReasons(actor(jwt), kind, all, limit);
 }
 @PostMapping("/variance-reasons") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> reason(@RequestBody StockOfficeCommandsService.VarianceReasonRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.recordVarianceReason(actor(jwt), r);
 }
 @PostMapping("/par-levels/request-below-par") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> belowPar(@RequestBody StockOfficeCommandsService.BelowParRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.requestBelowPar(actor(jwt), r);
 }
 @GetMapping("/reorder/requisitions/preview")
 public Map<String, Object> reorderPreview(@AuthenticationPrincipal Jwt jwt) { return service.reorderPreview(actor(jwt)); }
 @PostMapping("/reorder/requisitions") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> reorder(@RequestBody StockOfficeCommandsService.ReorderRequisitionsRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.reorderRequisitions(actor(jwt), r);
 }
 @PostMapping("/items/{itemId}/cost-centre")
 public Map<String, Object> costCentre(@PathVariable UUID itemId, @RequestBody StockOfficeCommandsService.ItemCostCentreRequest r,
   @AuthenticationPrincipal Jwt jwt) {
  return service.setItemCostCentre(actor(jwt), itemId, r);
 }
}
