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
 * The stock a department holds and its book (DepartmentStockService). Contract: medicuria-operations-m22-stock-requests-v1.json.
 * POST /doses is for the clinical service alone (its relay of the doses given, a service principal with m22:dose_use): no member of staff holds that right.
 */
@RestController
@RequestMapping("/api/v1/operations/M22/stores/department-stock")
public final class DepartmentStockApi {
 private final WorkforceAdmission admission;
 private final DepartmentStockService service;
 public DepartmentStockApi(WorkforceAdmission admission, DepartmentStockService service) {
  this.admission = admission; this.service = service;
 }
 private OperationWorkflow.Actor actor(Jwt jwt) { return admission.requireAuthoritativeGrant(jwt); }

 @GetMapping("/{unitCode}")
 public Map<String, Object> stock(@PathVariable String unitCode, @AuthenticationPrincipal Jwt jwt) {
  return service.stock(actor(jwt), unitCode);
 }
 @GetMapping("/{unitCode}/movements")
 public List<Map<String, Object>> history(@PathVariable String unitCode, @RequestParam(required = false) String itemKey,
   @RequestParam(defaultValue = "100") int limit, @RequestParam(defaultValue = "0") int offset, @AuthenticationPrincipal Jwt jwt) {
  return service.history(actor(jwt), unitCode, itemKey, limit, offset);
 }
 @PostMapping("/{unitCode}/movements") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> record(@PathVariable String unitCode, @RequestBody DepartmentStockService.NewMovement r, @AuthenticationPrincipal Jwt jwt) {
  return service.record(actor(jwt), unitCode, r);
 }
 @PostMapping("/{unitCode}/article-settings")
 public Map<String, Object> articleSettings(@PathVariable String unitCode, @RequestBody DepartmentStockService.ArticleSettings r, @AuthenticationPrincipal Jwt jwt) {
  return service.articleSettings(actor(jwt), unitCode, r);
 }
 /** One dose given, or one correction of it. sourceEventId is the event of the clinical service and must equal the Idempotency-Key. */
 public record DoseMessage(UUID sourceEventId, UUID doseId, Integer seq, String kind, UUID patientRef, String patientNumber, UUID nurse, String wardCode, String wardName,
   String medicineCode, String medicineName, String doseValue, String doseUnit) {}
 static final String DOSE_RIGHT = "m22:dose_use";
 @PostMapping("/doses")
 public Map<String, Object> dose(@RequestHeader(value = "Idempotency-Key", required = false) String key, @RequestBody DoseMessage m, @AuthenticationPrincipal Jwt jwt) {
  OperationWorkflow.Actor a = actor(jwt);
  a.require(DOSE_RIGHT);
  if (m == null || m.sourceEventId() == null || !m.sourceEventId().toString().equalsIgnoreCase(key) || m.doseId() == null || m.seq() == null) throw new WorkflowViolation("invalid_stock_request");
  java.math.BigDecimal value = null;
  if (m.doseValue() != null && !m.doseValue().isBlank()) {
   try { value = new java.math.BigDecimal(m.doseValue().strip()); } catch (NumberFormatException e) { throw new WorkflowViolation("invalid_stock_request"); }
  }
  return Map.of("status", service.dose(a.cell(), a.facility(), new DepartmentStockService.DoseUse(m.doseId(), m.seq(), m.kind(), m.patientRef(), m.patientNumber(), m.nurse(),
    m.wardCode(), m.wardName(), m.medicineCode(), m.medicineName(), value, m.doseUnit())));
 }
 @ExceptionHandler(WorkflowViolation.class)
 public ResponseEntity<Map<String, String>> refused(WorkflowViolation ex) {
  if ("insufficient_department_stock".equals(ex.getMessage())) return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY).body(Map.of("error", ex.getMessage()));
  return StockRequestApi.refusal(ex);
 }
}
