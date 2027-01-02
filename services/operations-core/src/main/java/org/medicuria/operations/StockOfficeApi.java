package org.medicuria.operations;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/**
 * Drawn stock-office pages (stores side): item/balance overviews, ledger, batch reconciliation,
 * transfers, holds and recalls, par levels, kits, cold chain, donations, loans, quality complaints,
 * inspections, disposal, period close, audit trail and scan lookup. Contract:
 * contracts/openapi/medicuria-operations-m22-stores-v1.json (office section).
 */
@RestController
@RequestMapping("/api/v1/operations/M22/stores/office")
public final class StockOfficeApi {
 private final WorkforceAdmission admission;
 private final StockOfficeService service;
 private final StockControlService controlService;
 public StockOfficeApi(WorkforceAdmission admission, StockOfficeService service, StockControlService controlService) {
  this.admission = admission; this.service = service; this.controlService = controlService;
 }
 private org.medicuria.operations.domain.OperationWorkflow.Actor actor(Jwt jwt) { return admission.requireAuthoritativeGrant(jwt); }

 @GetMapping("/items-overview")
 public List<Map<String, Object>> items(@RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @RequestParam(required = false) String q, @AuthenticationPrincipal Jwt jwt) {
  return service.itemsOverview(actor(jwt), ListPage.of(limit, offset, q));
 }
 @GetMapping("/stores-bins")
 public List<Map<String, Object>> bins(@RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @RequestParam(required = false) String q, @AuthenticationPrincipal Jwt jwt) {
  return service.storesAndBins(actor(jwt), ListPage.of(limit, offset, q));
 }
 @GetMapping("/ledger")
 public List<Map<String, Object>> ledger(@RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @RequestParam(required = false) String q,
   @RequestParam(required = false) UUID itemId, @RequestParam(required = false) String lot, @AuthenticationPrincipal Jwt jwt) {
  return service.ledger(actor(jwt), ListPage.of(limit, offset, q), itemId, lot);
 }
 @GetMapping("/batch-reconciliation")
 public List<Map<String, Object>> batchReconciliation(@RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @RequestParam(required = false) String q, @AuthenticationPrincipal Jwt jwt) {
  return service.batchReconciliation(actor(jwt), ListPage.of(limit, offset, q));
 }
 @GetMapping("/bin-stores")
 public List<Map<String, Object>> binStores(@AuthenticationPrincipal Jwt jwt) { return service.binStores(actor(jwt)); }
 @GetMapping("/transfers")
 public List<Map<String, Object>> transfers(@RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @RequestParam(required = false) String q, @AuthenticationPrincipal Jwt jwt) {
  return service.transfers(actor(jwt), ListPage.of(limit, offset, q));
 }
 @GetMapping("/held-batches")
 public List<Map<String, Object>> held(@RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @RequestParam(required = false) String q, @AuthenticationPrincipal Jwt jwt) {
  return service.heldBatches(actor(jwt), ListPage.of(limit, offset, q));
 }
 @GetMapping("/counts")
 public List<Map<String, Object>> counts(@RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @RequestParam(required = false) String q, @AuthenticationPrincipal Jwt jwt) {
  return service.allCounts(actor(jwt), ListPage.of(limit, offset, q));
 }
 @GetMapping("/ward-consumption")
 public List<Map<String, Object>> consumption(@RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.wardConsumption(actor(jwt), limit);
 }
 @GetMapping("/controlled")
 public List<Map<String, Object>> controlled(@RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @RequestParam(required = false) String q, @AuthenticationPrincipal Jwt jwt) {
  return service.controlledSummary(actor(jwt), ListPage.of(limit, offset, q));
 }
 @GetMapping("/audit")
 public List<Map<String, Object>> audit(@RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @RequestParam(required = false) String q, @AuthenticationPrincipal Jwt jwt) {
  return service.auditTrail(actor(jwt), ListPage.of(limit, offset, q));
 }
 @GetMapping("/barcode")
 public List<Map<String, Object>> barcode(@RequestParam String code, @AuthenticationPrincipal Jwt jwt) {
  return service.barcodeLookup(actor(jwt), code);
 }

 @GetMapping("/temperature")
 public List<Map<String, Object>> temperatures(@RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.temperatures(actor(jwt), limit);
 }
 @PostMapping("/temperature") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> temperature(@RequestBody StockOfficeService.TemperatureRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.recordTemperature(actor(jwt), r);
 }

 @GetMapping("/par-levels")
 public List<Map<String, Object>> parLevels(@RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @RequestParam(required = false) String q, @AuthenticationPrincipal Jwt jwt) {
  return service.parLevels(actor(jwt), ListPage.of(limit, offset, q));
 }
 @PostMapping("/par-levels") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> parLevel(@RequestBody StockOfficeService.ParRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.setParLevel(actor(jwt), r);
 }
 @PostMapping("/par-levels/{parId}/cupboard")
 public Map<String, Object> cupboard(@PathVariable UUID parId, @RequestBody StockOfficeService.CupboardRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.setCupboard(actor(jwt), parId, r);
 }
 @PostMapping("/par-levels/{parId}/retire")
 public Map<String, Object> retirePar(@PathVariable UUID parId, @RequestBody Map<String, Object> body, @AuthenticationPrincipal Jwt jwt) {
  return service.retireParLevel(actor(jwt), parId, command(body));
 }
 @GetMapping("/topup-days")
 public List<Map<String, Object>> topupDays(@AuthenticationPrincipal Jwt jwt) { return service.topupDays(actor(jwt)); }

 @GetMapping("/kits")
 public List<Map<String, Object>> kits(@RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.kits(actor(jwt), limit);
 }
 @PostMapping("/kits") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> kit(@RequestBody StockOfficeService.KitRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.createKit(actor(jwt), r);
 }
 @PostMapping("/kits/{kitId}/retire")
 public Map<String, Object> retireKit(@PathVariable UUID kitId, @RequestBody Map<String, Object> body, @AuthenticationPrincipal Jwt jwt) {
  return service.retireKit(actor(jwt), kitId, command(body));
 }

 @GetMapping("/donations")
 public List<Map<String, Object>> donations(@RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.donations(actor(jwt), limit);
 }
 @PostMapping("/donations") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> donation(@RequestBody StockOfficeService.DonationRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.recordDonation(actor(jwt), r);
 }
 @PostMapping("/donations/{donationId}/decision")
 public Map<String, Object> donationDecision(@PathVariable UUID donationId, @RequestBody Map<String, Object> body, @AuthenticationPrincipal Jwt jwt) {
  return service.decideDonation(actor(jwt), donationId, Boolean.TRUE.equals(body.get("accept")), command(body));
 }

 @GetMapping("/loans")
 public List<Map<String, Object>> loans(@RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.loans(actor(jwt), limit);
 }
 @PostMapping("/loans") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> loan(@RequestBody StockOfficeService.LoanRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.recordLoan(actor(jwt), r);
 }
 @PostMapping("/loans/{loanId}/approve")
 public Map<String, Object> approveLoan(@PathVariable UUID loanId, @RequestBody Map<String, Object> body, @AuthenticationPrincipal Jwt jwt) {
  return service.approveLoan(actor(jwt), loanId, command(body));
 }
 @PostMapping("/loans/{loanId}/return")
 public Map<String, Object> returnLoan(@PathVariable UUID loanId, @RequestBody Map<String, Object> body, @AuthenticationPrincipal Jwt jwt) {
  return service.returnLoan(actor(jwt), loanId, command(body));
 }
 @PostMapping("/loans/{loanId}/cancel")
 public Map<String, Object> cancelLoan(@PathVariable UUID loanId, @RequestBody Map<String, Object> body, @AuthenticationPrincipal Jwt jwt) {
  return service.cancelLoan(actor(jwt), loanId, command(body));
 }

 @GetMapping("/complaints")
 public List<Map<String, Object>> complaints(@RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.complaints(actor(jwt), limit);
 }
 @PostMapping("/complaints") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> complaint(@RequestBody StockOfficeService.ComplaintRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.recordComplaint(actor(jwt), r);
 }
 @PostMapping("/complaints/{complaintId}/report")
 public Map<String, Object> reportComplaint(@PathVariable UUID complaintId, @RequestBody Map<String, Object> body, @AuthenticationPrincipal Jwt jwt) {
  return service.reportComplaint(actor(jwt), complaintId, String.valueOf(body.getOrDefault("reportedTo", "")), command(body));
 }
 @PostMapping("/complaints/{complaintId}/close")
 public Map<String, Object> closeComplaint(@PathVariable UUID complaintId, @RequestBody Map<String, Object> body, @AuthenticationPrincipal Jwt jwt) {
  return service.closeComplaint(actor(jwt), complaintId, String.valueOf(body.getOrDefault("outcome", "")), command(body));
 }

 @GetMapping("/inspections")
 public List<Map<String, Object>> inspections(@RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.inspections(actor(jwt), limit);
 }
 @PostMapping("/inspections") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> inspection(@RequestBody StockOfficeService.InspectionRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.recordInspection(actor(jwt), r);
 }

 @GetMapping("/disposals")
 public List<Map<String, Object>> disposals(@RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @RequestParam(required = false) String q, @AuthenticationPrincipal Jwt jwt) {
  return service.disposals(actor(jwt), ListPage.of(limit, offset, q));
 }
 @PostMapping("/disposals") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> disposal(@RequestBody StockOfficeService.DisposalRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.requestDisposal(actor(jwt), r);
 }
 @PostMapping("/disposals/{disposalId}/decision")
 public Map<String, Object> disposalDecision(@PathVariable UUID disposalId, @RequestBody Map<String, Object> body, @AuthenticationPrincipal Jwt jwt) {
  return service.decideDisposal(actor(jwt), disposalId, Boolean.TRUE.equals(body.get("accept")), body.get("note") instanceof String s ? s : null, command(body));
 }
 @PostMapping("/disposals/{disposalId}/complete")
 public Map<String, Object> completeDisposal(@PathVariable UUID disposalId, @RequestBody Map<String, Object> body, @AuthenticationPrincipal Jwt jwt) {
  return service.completeDisposal(actor(jwt), disposalId, String.valueOf(body.getOrDefault("certificateRef", "")), command(body));
 }

 @GetMapping("/recalls")
 public List<Map<String, Object>> recalls(@RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.recalls(actor(jwt), limit);
 }
 @PostMapping("/recalls") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> recall(@RequestBody StockOfficeService.RecallRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.startRecall(actor(jwt), r);
 }
 /** Open recalls of the batches the caller's own departments received (m22:request). */
 @GetMapping("/recalls/department")
 public List<Map<String, Object>> departmentRecalls(@AuthenticationPrincipal Jwt jwt) { return service.departmentRecalls(actor(jwt)); }
 @PostMapping("/recalls/{recallId}/answers")
 public Map<String, Object> answerRecall(@PathVariable UUID recallId, @RequestBody StockOfficeService.RecallAnswerRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.answerRecall(actor(jwt), recallId, r);
 }
 @PostMapping("/recalls/{recallId}/close")
 public Map<String, Object> closeRecall(@PathVariable UUID recallId, @RequestBody Map<String, Object> body, @AuthenticationPrincipal Jwt jwt) {
  return service.closeRecall(actor(jwt), recallId, command(body));
 }

 @GetMapping("/periods")
 public List<Map<String, Object>> periods(@AuthenticationPrincipal Jwt jwt) { return service.periods(actor(jwt)); }
 @PostMapping("/periods/close")
 public Map<String, Object> closePeriod(@RequestBody StockOfficeService.PeriodRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.closePeriod(actor(jwt), r);
 }
 @PostMapping("/periods/sign")
 public Map<String, Object> signPeriod(@RequestBody StockOfficeService.PeriodRequest r, @AuthenticationPrincipal Jwt jwt) {
  if (r == null) throw new org.medicuria.operations.domain.WorkflowViolation("invalid_period");
  return service.signPeriod(actor(jwt), r.month(), r.commandId());
 }
 @GetMapping("/periods/checklist")
 public Map<String, Object> checklist(@RequestParam String month, @AuthenticationPrincipal Jwt jwt) {
  return service.periodChecklist(actor(jwt), month);
 }

 // ---- drawn completion (V524): item profiles, intake quarantine, stock card, counts, KPIs, prints ----
 @PostMapping("/items/{itemId}/profile") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> itemProfile(@PathVariable UUID itemId, @RequestBody StockOfficeService.ItemProfileRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.saveItemProfile(actor(jwt), itemId, r);
 }
 /** Edit item: the name and the category; the code never changes. */
 @PostMapping("/items/{itemId}/identity")
 public Map<String, Object> itemIdentity(@PathVariable UUID itemId, @RequestBody StockOfficeService.ItemIdentityRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.setItemIdentity(actor(jwt), itemId, r);
 }
 @GetMapping("/duplicate-check")
 public List<Map<String, Object>> duplicateCheck(@RequestParam(required = false) String sku,
   @RequestParam(required = false) String title, @AuthenticationPrincipal Jwt jwt) {
  return service.duplicateCheck(actor(jwt), sku, title);
 }
 @GetMapping("/intake-holds")
 public List<Map<String, Object>> intakeHolds(@RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.intakeHolds(actor(jwt), limit);
 }
 @PostMapping("/intake-holds/{holdId}/decision")
 public Map<String, Object> intakeDecision(@PathVariable UUID holdId, @RequestBody Map<String, Object> body, @AuthenticationPrincipal Jwt jwt) {
  String note = body == null || body.get("decisionNote") == null ? null : String.valueOf(body.get("decisionNote"));
  return service.decideIntake(actor(jwt), holdId, body != null && Boolean.TRUE.equals(body.get("release")),
    new StockOfficeService.IntakeDecisionRequest(note, command(body)));
 }
 @GetMapping("/items/{itemId}/stock-card")
 public Map<String, Object> stockCard(@PathVariable UUID itemId, @RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @AuthenticationPrincipal Jwt jwt) {
  return service.stockCard(actor(jwt), itemId, new ListPage(limit, offset, null));
 }
 @GetMapping("/count-plan")
 public List<Map<String, Object>> countPlan(@RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.countPlan(actor(jwt), limit);
 }
 @PostMapping("/counts/{countId}/sign")
 public Map<String, Object> signCount(@PathVariable UUID countId, @RequestBody Map<String, Object> body, @AuthenticationPrincipal Jwt jwt) {
  return service.signCount(actor(jwt), countId, body != null && body.get("reasonCode") instanceof String rc ? rc : null,
   body != null && body.get("reason") instanceof String rs ? rs : null, command(body));
 }
 @GetMapping("/count-freezes")
 public List<Map<String, Object>> freezes(@RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.freezes(actor(jwt), limit);
 }
 @PostMapping("/count-freezes") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> startFreeze(@RequestBody StockOfficeService.FreezeRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.startFreeze(actor(jwt), r);
 }
 @PostMapping("/count-freezes/{freezeId}/end")
 public Map<String, Object> endFreeze(@PathVariable UUID freezeId, @RequestBody Map<String, Object> body, @AuthenticationPrincipal Jwt jwt) {
  return service.endFreeze(actor(jwt), freezeId, command(body));
 }
 @GetMapping("/kpis")
 public Map<String, Object> kpis(@AuthenticationPrincipal Jwt jwt) { return service.kpis(actor(jwt)); }
 @GetMapping("/periods/export")
 public List<Map<String, Object>> periodExport(@RequestParam String month, @AuthenticationPrincipal Jwt jwt) {
  return service.periodExport(actor(jwt), month);
 }
 @PostMapping("/lots/use-first") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> useFirst(@RequestBody Map<String, Object> body, @AuthenticationPrincipal Jwt jwt) {
  Object itemId = body == null ? null : body.get("itemId");
  String lot = body == null ? null : String.valueOf(body.getOrDefault("lot", ""));
  if (itemId == null) throw new org.medicuria.operations.domain.WorkflowViolation("invalid_lot");
  UUID id;
  try { id = UUID.fromString(itemId.toString()); }
  catch (RuntimeException e) { throw new org.medicuria.operations.domain.WorkflowViolation("invalid_lot"); }
  return service.setUseFirst(actor(jwt), id, lot, new StockOfficeService.UseFirstRequest(command(body)));
 }
 @PostMapping("/excursions") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> excursion(@RequestBody StockOfficeService.ExcursionRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.startExcursion(actor(jwt), r);
 }
 @PostMapping("/recalls/{recallId}/excursion-decision")
 public Map<String, Object> excursionDecision(@PathVariable UUID recallId, @RequestBody Map<String, Object> body, @AuthenticationPrincipal Jwt jwt) {
  String decision = body == null ? "" : String.valueOf(body.getOrDefault("decision", ""));
  return service.decideExcursion(actor(jwt), recallId, new StockOfficeService.ExcursionDecisionRequest(decision, command(body)));
 }
 @PostMapping("/transfers/{transferId}/receive")
 public Map<String, Object> receiveTransfer(@PathVariable UUID transferId, @RequestBody StockControlService.ReceiveTransferRequest r, @AuthenticationPrincipal Jwt jwt) {
  return controlService.receiveTransfer(actor(jwt), transferId, r);
 }
 @PostMapping("/transfers/{transferId}/return")
 public Map<String, Object> returnTransfer(@PathVariable UUID transferId, @RequestBody StockControlService.ReceiveTransferRequest r, @AuthenticationPrincipal Jwt jwt) {
  return controlService.returnTransfer(actor(jwt), transferId, r);
 }
 @GetMapping("/print-document")
 public Map<String, Object> printDocument(@RequestParam String kind, @RequestParam String key, @AuthenticationPrincipal Jwt jwt) {
  return service.printDocument(actor(jwt), kind, key);
 }

 private static UUID command(Map<String, Object> body) {
  Object v = body == null ? null : body.get("commandId");
  if (v == null) throw new org.medicuria.operations.domain.WorkflowViolation("invalid_stock_office_command");
  try { return UUID.fromString(v.toString()); }
  catch (RuntimeException e) { throw new org.medicuria.operations.domain.WorkflowViolation("invalid_stock_office_command"); }
 }
}
