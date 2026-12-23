package org.medicuria.operations;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Department stock requests (M22). Same verified-JWT + live workforce-grant admission as every
 * operations route; the literal /M22/stores/requests paths sit beside StockControlApi's routes.
 * Contract: contracts/openapi/medicuria-operations-m22-stock-requests-v1.json.
 * Error statuses are mapped here (not in the shared advice) because the stock-request screens sort
 * failures by status: the three person refusals (self_approval_denied, not_unit_member,
 * receipt_by_issuer_denied) and capability refusals are 403, business refusals are 400/409/422, and
 * only stale_version/idempotency_collision were already 409 in OperationsErrors. The global advice
 * still handles everything else (database unavailable 503, integrity conflict 409, framework errors).
 */
@RestController
@RequestMapping("/api/v1/operations/M22/stores")
public final class StockRequestApi {
 private final WorkforceAdmission admission;
 private final StockRequestService service;
 private final HrPendingDecisions hr;
 public StockRequestApi(WorkforceAdmission admission, StockRequestService service, HrPendingDecisions hr) {
  this.admission = admission; this.service = service; this.hr = hr;
 }
 private OperationWorkflow.Actor actor(Jwt jwt) { return admission.requireAuthoritativeGrant(jwt); }

 /** X-Medicuria-Hr-Token (optional) is the caller's own HR token, passed by the web proxy: their department in the staff register gives
  *  their unit (setting request_unit_from_department). It is forwarded to hr-payroll-core only, never stored or logged. */
 @GetMapping("/request-units")
 public List<Map<String, Object>> requestUnits(@RequestHeader(value = "X-Medicuria-Hr-Token", required = false) String hrToken,
   @AuthenticationPrincipal Jwt jwt) {
  OperationWorkflow.Actor a = actor(jwt);
  return service.requestUnits(a, hr.departments(a.actor(), hrToken).orElse(null));
 }
 /** Every request unit and who may ask for it (stock office list "Who may ask"). */
 @GetMapping("/request-unit-directory")
 public List<Map<String, Object>> unitDirectory(@AuthenticationPrincipal Jwt jwt) {
  return service.unitDirectory(actor(jwt));
 }
 @GetMapping("/request-units/{unitCode}/members")
 public List<Map<String, Object>> members(@PathVariable String unitCode, @AuthenticationPrincipal Jwt jwt) {
  return service.members(actor(jwt), unitCode);
 }
 @PostMapping("/request-units/{unitCode}/members") @ResponseStatus(HttpStatus.CREATED)
 public List<Map<String, Object>> assignMember(@PathVariable String unitCode,
   @RequestBody StockRequestService.MemberRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.assignMember(actor(jwt), unitCode, r);
 }
 @GetMapping("/request-units/{unitCode}/helpers")
 public Map<String, Object> unitHelpers(@PathVariable String unitCode, @AuthenticationPrincipal Jwt jwt) {
  return service.unitHelpers(actor(jwt), unitCode);
 }
 /** Reception's request unit (facility setting M22 reception_stock_unit). */
 @GetMapping("/reception-unit")
 public Map<String, Object> receptionUnit(@AuthenticationPrincipal Jwt jwt) {
  return service.receptionUnit(actor(jwt));
 }
 @GetMapping("/request-catalogue")
 public List<Map<String, Object>> catalogue(@RequestParam(required = false) String q,
   @RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @AuthenticationPrincipal Jwt jwt) {
  return service.catalogue(actor(jwt), q, limit, offset);
 }
 @GetMapping("/requests")
 public List<Map<String, Object>> requests(@RequestParam String scope,
   @RequestParam(required = false) String unit, @RequestParam(required = false) String status,
   @RequestParam(required = false) String q, @RequestParam(defaultValue = "100") int limit,
   @RequestParam(defaultValue = "0") int offset, @AuthenticationPrincipal Jwt jwt) {
  return service.listRequests(actor(jwt), scope, unit, status, q, limit, offset);
 }
 @GetMapping("/requests/{requestNo}")
 public Map<String, Object> request(@PathVariable String requestNo, @AuthenticationPrincipal Jwt jwt) {
  return service.getRequest(actor(jwt), requestNo);
 }
 @GetMapping("/requests/{requestNo}/pick-suggestion")
 public List<Map<String, Object>> pickSuggestion(@PathVariable String requestNo, @AuthenticationPrincipal Jwt jwt) {
  return service.pickSuggestion(actor(jwt), requestNo);
 }
 @PostMapping("/requests") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> create(@RequestBody StockRequestService.CreateRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.createRequest(actor(jwt), r);
 }
 @PostMapping("/requests/{requestNo}/draft")
 public Map<String, Object> draft(@PathVariable String requestNo,
   @RequestBody StockRequestService.DraftRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.saveDraft(actor(jwt), requestNo, r);
 }
 @PostMapping("/requests/{requestNo}/submit")
 public Map<String, Object> submit(@PathVariable String requestNo,
   @RequestBody StockRequestService.VersionedCommand r, @AuthenticationPrincipal Jwt jwt) {
  return service.submitRequest(actor(jwt), requestNo, r);
 }
 @PostMapping("/requests/{requestNo}/cancel")
 public Map<String, Object> cancel(@PathVariable String requestNo,
   @RequestBody StockRequestService.CancelRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.cancelRequest(actor(jwt), requestNo, r);
 }
 @PostMapping("/requests/{requestNo}/receipt")
 public Map<String, Object> receipt(@PathVariable String requestNo,
   @RequestBody StockRequestService.ReceiptRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.confirmReceipt(actor(jwt), requestNo, r);
 }
 @PostMapping("/requests/{requestNo}/head-decision")
 public Map<String, Object> headDecision(@PathVariable String requestNo,
   @RequestBody StockRequestService.HeadDecisionRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.headDecision(actor(jwt), requestNo, r);
 }
 @PostMapping("/requests/{requestNo}/approve")
 public Map<String, Object> approve(@PathVariable String requestNo,
   @RequestBody StockRequestService.ApproveRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.approveRequest(actor(jwt), requestNo, r);
 }
 @PostMapping("/requests/{requestNo}/reject")
 public Map<String, Object> reject(@PathVariable String requestNo,
   @RequestBody StockRequestService.RejectRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.rejectRequest(actor(jwt), requestNo, r);
 }
 @PostMapping("/requests/{requestNo}/pick")
 public Map<String, Object> pick(@PathVariable String requestNo,
   @RequestBody StockRequestService.PickRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.pickRequest(actor(jwt), requestNo, r);
 }
 @PostMapping("/requests/{requestNo}/undo-pick")
 public Map<String, Object> undoPick(@PathVariable String requestNo,
   @RequestBody StockRequestService.VersionedCommand r, @AuthenticationPrincipal Jwt jwt) {
  return service.undoPick(actor(jwt), requestNo, r);
 }
 @PostMapping("/requests/{requestNo}/issue")
 public Map<String, Object> issue(@PathVariable String requestNo,
   @RequestBody StockRequestService.IssueRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.issueRequest(actor(jwt), requestNo, r);
 }

 /** The rest of a part delivery, once received, as a new approved request (drawn "Create back-order"). */
 @PostMapping("/requests/{requestNo}/back-order") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> backOrder(@PathVariable String requestNo,
   @RequestBody StockRequestService.VersionedCommand r, @AuthenticationPrincipal Jwt jwt) {
  return service.createBackOrder(actor(jwt), requestNo, r);
 }
 @GetMapping("/issued-lines")
 public List<Map<String, Object>> issuedLines(@RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset,
   @RequestParam(required = false) String q, @AuthenticationPrincipal Jwt jwt) {
  return service.issuedLines(actor(jwt), ListPage.of(limit, offset, q));
 }
 /** Enquiries opened by a short receipt (drawn under Adjustments). */
 @GetMapping("/short-deliveries")
 public List<Map<String, Object>> shortDeliveries(@RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @AuthenticationPrincipal Jwt jwt) {
  return service.shortDeliveries(actor(jwt), limit, offset);
 }
 @PostMapping("/short-deliveries/{enquiryId}/close")
 public Map<String, Object> closeShortDelivery(@PathVariable UUID enquiryId,
   @RequestBody StockRequestService.CloseEnquiryRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.closeShortDelivery(actor(jwt), enquiryId, r);
 }

 @ExceptionHandler(WorkflowViolation.class)
 public ResponseEntity<Map<String, String>> refused(WorkflowViolation ex) { return refusal(ex); }
 /** Shared with MedicineRequestApi, whose screens sort refusals the same way. */
 static ResponseEntity<Map<String, String>> refusal(WorkflowViolation ex) {
  String code = ex.getMessage();
  HttpStatus status = switch (code) {
   case "not_found" -> HttpStatus.NOT_FOUND;
   case "stale_version", "idempotency_collision", "invalid_transition", "stale_stock_balance",
        "cancel_after_picking_denied", "back_order_exists" -> HttpStatus.CONFLICT;
   case "insufficient_available_stock", "lot_expired", "batch_recalled", "stock_not_released",
        "m22_medication_item_refused", "short_reason_required" -> HttpStatus.UNPROCESSABLE_ENTITY;
   case "invalid_reference", "invalid_stock_request", "invalid_limit",
        "idempotency_key_required" -> HttpStatus.BAD_REQUEST;
   default -> HttpStatus.FORBIDDEN;
  };
  return ResponseEntity.status(status).body(Map.of("error", code));
 }
}
