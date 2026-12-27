package org.medicuria.operations;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Drawn buying lists of the stock office (procurement side): requisitions, orders, receipts,
 * invoices, suppliers, quotations overview, contracts, supplier returns and statements, budgets
 * (provisioning, V521), supplier categories and the three-way match read model.
 * Contract: contracts/openapi/medicuria-m21-procurement-routes-v1.json (office section).
 */
@RestController
@RequestMapping("/api/v1/operations/M21/procurement/office")
public final class ProcurementOfficeApi {
 private final WorkforceAdmission admission;
 private final ProcurementOfficeService service;
 private final ProcurementService procurementService;
 public ProcurementOfficeApi(WorkforceAdmission admission, ProcurementOfficeService service, ProcurementService procurementService) {
  this.admission = admission; this.service = service; this.procurementService = procurementService;
 }
 private org.medicuria.operations.domain.OperationWorkflow.Actor actor(Jwt jwt) { return admission.requireAuthoritativeGrant(jwt); }

 @GetMapping("/requisitions")
 public List<Map<String, Object>> requisitions(@RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @RequestParam(required = false) String q, @AuthenticationPrincipal Jwt jwt) {
  return service.requisitions(actor(jwt), ListPage.of(limit, offset, q));
 }
 @GetMapping("/orders")
 public List<Map<String, Object>> orders(@RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @RequestParam(required = false) String q, @AuthenticationPrincipal Jwt jwt) {
  return service.orders(actor(jwt), ListPage.of(limit, offset, q));
 }
 @GetMapping("/receipts")
 public List<Map<String, Object>> receipts(@RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @RequestParam(required = false) String q, @AuthenticationPrincipal Jwt jwt) {
  return service.receipts(actor(jwt), ListPage.of(limit, offset, q));
 }
 @GetMapping("/invoices")
 public List<Map<String, Object>> invoices(@RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @RequestParam(required = false) String q, @AuthenticationPrincipal Jwt jwt) {
  return service.invoices(actor(jwt), ListPage.of(limit, offset, q));
 }
 @GetMapping("/suppliers")
 public List<Map<String, Object>> suppliers(@RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @RequestParam(required = false) String q, @AuthenticationPrincipal Jwt jwt) {
  return service.suppliers(actor(jwt), ListPage.of(limit, offset, q));
 }
 @GetMapping("/quotations-overview")
 public List<Map<String, Object>> quotations(@RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.quotationsOverview(actor(jwt), limit);
 }
 @GetMapping("/contracts")
 public List<Map<String, Object>> contracts(@RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.contracts(actor(jwt), limit);
 }
 @GetMapping("/supplier-returns")
 public List<Map<String, Object>> returns(@RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.supplierReturns(actor(jwt), limit);
 }
 @GetMapping("/supplier-debts")
 public Map<String, Object> debts(@AuthenticationPrincipal Jwt jwt) { return service.supplierDebts(actor(jwt)); }
 @GetMapping("/supplier-statements")
 public List<Map<String, Object>> statements(@RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.supplierStatements(actor(jwt), limit);
 }
 @GetMapping("/three-way")
 public List<Map<String, Object>> threeWay(@RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.threeWay(actor(jwt), limit);
 }
 @GetMapping("/budgets")
 public List<Map<String, Object>> budgets(@RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.budgets(actor(jwt), limit);
 }
 @PostMapping("/budgets") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> provisionBudget(@RequestBody ProcurementOfficeService.BudgetRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.provisionBudget(actor(jwt), r);
 }
 @GetMapping("/supplier-categories")
 public List<Map<String, Object>> categories(@RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.supplierCategories(actor(jwt), limit);
 }
 @PostMapping("/supplier-categories") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> category(@RequestBody ProcurementOfficeService.SupplierCategoryRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.createSupplierCategory(actor(jwt), r);
 }
 @PostMapping("/supplier-categories/{categoryId}/state")
 public Map<String, Object> categoryState(@PathVariable UUID categoryId, @RequestBody Map<String, Object> body, @AuthenticationPrincipal Jwt jwt) {
  Object v = body == null ? null : body.get("commandId");
  if (v == null) throw new WorkflowViolation("invalid_supplier_category");
  UUID command;
  try { command = UUID.fromString(v.toString()); } catch (RuntimeException e) { throw new WorkflowViolation("invalid_supplier_category"); }
  boolean retire = body.get("state") == null || "RETIRED".equals(String.valueOf(body.get("state")));
  return service.retireSupplierCategory(actor(jwt), categoryId, retire, command);
 }

 @GetMapping("/supplier-performance")
 public List<Map<String, Object>> supplierPerformance(@RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return procurementService.supplierPerformance(actor(jwt), limit);
 }
 @GetMapping("/supplier-returns-credit")
 public List<Map<String, Object>> supplierReturnsCredit(@RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return procurementService.supplierReturnsCredit(actor(jwt), limit);
 }
 @GetMapping("/documents/{itemId}/purchase-requisition")
 public Map<String, Object> requisitionDocument(@PathVariable UUID itemId, @AuthenticationPrincipal Jwt jwt) {
  return procurementService.document(actor(jwt), itemId, "REQUISITION", null);
 }
 @GetMapping("/documents/{itemId}/request-for-quotation")
 public Map<String, Object> rfqDocument(@PathVariable UUID itemId, @AuthenticationPrincipal Jwt jwt) {
  return procurementService.document(actor(jwt), itemId, "RFQ", null);
 }
 @PostMapping("/supplier-returns/{returnId}/credit")
 public Map<String, Object> recordCredit(@PathVariable UUID returnId, @RequestBody ProcurementService.CreditNoteRequest r, @AuthenticationPrincipal Jwt jwt) {
  return procurementService.recordCreditNote(actor(jwt), returnId, r);
 }
 @GetMapping("/supplier-payments")
 public List<Map<String, Object>> supplierPayments(@RequestParam(required = false) String supplierRef,
   @RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.supplierPayments(actor(jwt), supplierRef == null || supplierRef.isBlank() ? null : supplierRef.strip(), limit);
 }
 @PostMapping("/supplier-payments") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> recordSupplierPayment(@RequestBody ProcurementOfficeService.SupplierPaymentRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.recordSupplierPayment(actor(jwt), r);
 }
 @GetMapping("/supplier-documents")
 public List<Map<String, Object>> supplierDocuments(@RequestParam(required = false) String supplierRef,
   @RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.supplierDocuments(actor(jwt), supplierRef == null || supplierRef.isBlank() ? null : supplierRef.strip(), limit);
 }
 /** The products, quotations and batches of one supplier, for its profile (m21:read). */
 @GetMapping("/suppliers/{supplierId}/supplied")
 public Map<String, Object> suppliedBy(@PathVariable UUID supplierId, @AuthenticationPrincipal Jwt jwt) {
  return service.suppliedBy(actor(jwt), supplierId);
 }
 @PostMapping("/supplier-documents") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> recordSupplierDocument(@RequestBody ProcurementOfficeService.SupplierDocumentRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.recordSupplierDocument(actor(jwt), r);
 }
 @GetMapping("/budgets/orders")
 public List<Map<String, Object>> budgetOrders(@RequestParam String costCentre, @RequestParam String currency,
   @RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.budgetOrders(actor(jwt), costCentre, currency, limit);
 }
 @GetMapping("/orders/{itemId}/delivery-dates")
 public Map<String, Object> deliveryDates(@PathVariable UUID itemId, @AuthenticationPrincipal Jwt jwt) {
  return service.deliveryDates(actor(jwt), itemId);
 }
 @PostMapping("/orders/{itemId}/delivery-dates") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> setDeliveryDate(@PathVariable UUID itemId, @RequestBody ProcurementOfficeService.DueDeliveryRequest r,
   @AuthenticationPrincipal Jwt jwt) {
  return service.setDueDelivery(actor(jwt), itemId, r);
 }
 @GetMapping("/delivery-performance")
 public Map<String, Object> deliveryPerformance(@AuthenticationPrincipal Jwt jwt) {
  return service.deliveryPerformance(actor(jwt));
 }
}
