package org.medicuria.operations;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Drawn procurement forms of the stock office (V980 register). Contract: contracts/openapi/medicuria-operations-m21-procurement-forms-v1.json.
 */
@RestController
@RequestMapping("/api/v1/operations/M21/procurement/forms")
public final class ProcurementFormsApi {
 private final WorkforceAdmission admission;
 private final ProcurementFormsService service;
 public ProcurementFormsApi(WorkforceAdmission admission, ProcurementFormsService service) { this.admission = admission; this.service = service; }
 private OperationWorkflow.Actor actor(Jwt jwt) { return admission.requireAuthoritativeGrant(jwt); }

 @GetMapping
 public List<Map<String, Object>> list(@RequestParam(required = false) String kind, @RequestParam(required = false) UUID subjectId,
   @RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.list(actor(jwt), kind, subjectId, limit);
 }
 @GetMapping("/item-categories")
 public List<Map<String, Object>> itemCategories(@AuthenticationPrincipal Jwt jwt) { return service.itemCategories(actor(jwt)); }

 @PostMapping("/suppliers") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> registerSupplier(@RequestBody ProcurementFormsService.SupplierRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.registerSupplier(actor(jwt), r);
 }
 @PostMapping("/suppliers/{supplierId}/edit") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> editSupplier(@PathVariable UUID supplierId, @RequestBody ProcurementFormsService.SupplierEditRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.editSupplier(actor(jwt), supplierId, r);
 }
 @PostMapping("/suppliers/{supplierId}/registration") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> registerListedSupplier(@PathVariable UUID supplierId, @RequestBody ProcurementFormsService.SupplierRegistrationRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.registerListedSupplier(actor(jwt), supplierId, r);
 }
 @PostMapping("/suppliers/{supplierId}/approve")
 public Map<String, Object> approveSupplier(@PathVariable UUID supplierId, @RequestBody ProcurementFormsService.ApprovalRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.approveSupplier(actor(jwt), supplierId, r);
 }
 @PostMapping("/suppliers/{supplierId}/status-requests") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> requestSupplierStatus(@PathVariable UUID supplierId, @RequestBody ProcurementFormsService.SupplierStatusRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.requestSupplierStatus(actor(jwt), supplierId, r);
 }
 @PostMapping("/suppliers/{supplierId}/change-decision")
 public Map<String, Object> decideSupplierChange(@PathVariable UUID supplierId, @RequestBody ProcurementFormsService.DecisionRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.decideSupplierChange(actor(jwt), supplierId, r);
 }
 @PostMapping("/suppliers/{supplierId}/statement-totals") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> statementTotal(@PathVariable UUID supplierId, @RequestBody ProcurementFormsService.StatementTotalRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.statementTotal(actor(jwt), supplierId, r);
 }
 @PostMapping("/supplier-categories/{categoryId}/edit") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> editCategory(@PathVariable UUID categoryId, @RequestBody ProcurementFormsService.CategoryEditRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.editCategory(actor(jwt), categoryId, r);
 }
 @PostMapping("/contracts/{contractId}/extend") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> extendContract(@PathVariable UUID contractId, @RequestBody ProcurementFormsService.ContractExtendRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.extendContract(actor(jwt), contractId, r);
 }
 @PostMapping("/contracts/{contractId}/end") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> endContract(@PathVariable UUID contractId, @RequestBody ProcurementFormsService.ReasonRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.endContract(actor(jwt), contractId, r);
 }
 @PostMapping("/orders/{itemId}/match") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> match(@PathVariable UUID itemId, @RequestBody ProcurementFormsService.MatchRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.match(actor(jwt), itemId, r);
 }
 @PostMapping("/orders/{itemId}/decision") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> decideOrder(@PathVariable UUID itemId, @RequestBody ProcurementFormsService.DecisionRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.decideOrder(actor(jwt), itemId, r);
 }
 @PostMapping("/orders/{itemId}/cancel") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> cancelOrder(@PathVariable UUID itemId, @RequestBody ProcurementFormsService.ReasonRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.cancelOrder(actor(jwt), itemId, r);
 }
 @PostMapping("/requisitions") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> newRequisition(@RequestBody ProcurementFormsService.RequisitionRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.newRequisition(actor(jwt), r);
 }
 @PostMapping("/requisitions/{itemId}/quotations") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> addQuotation(@PathVariable UUID itemId, @RequestBody ProcurementFormsService.QuotationRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.addQuotation(actor(jwt), itemId, r);
 }
 @PostMapping("/requisitions/{itemId}/choice") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> chooseQuotation(@PathVariable UUID itemId, @RequestBody ProcurementFormsService.ChoiceRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.chooseQuotation(actor(jwt), itemId, r);
 }
}
