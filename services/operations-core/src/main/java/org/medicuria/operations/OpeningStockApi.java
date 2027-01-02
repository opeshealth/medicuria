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
 * Opening stock from Excel (OpeningStockService, V1870): the template, the check of a filled file, sending it in, and the decision of a leader.
 * Contract: medicuria-operations-m22-stores-v1.json. The file travels as base64 in a JSON body, as the hospital's other files do.
 */
@RestController
@RequestMapping("/api/v1/operations/M22/stores/opening-stock")
public final class OpeningStockApi {
 private final WorkforceAdmission admission;
 private final OpeningStockService service;
 public OpeningStockApi(WorkforceAdmission admission, OpeningStockService service) {
  this.admission = admission; this.service = service;
 }
 private OperationWorkflow.Actor actor(Jwt jwt) { return admission.requireAuthoritativeGrant(jwt); }

 @GetMapping("/template")
 public Map<String, Object> template(@AuthenticationPrincipal Jwt jwt) { return service.template(actor(jwt)); }
 @PostMapping("/check")
 public Map<String, Object> check(@RequestBody OpeningStockService.FileRequest r, @AuthenticationPrincipal Jwt jwt) { return service.check(actor(jwt), r); }
 @GetMapping
 public Map<String, Object> list(@RequestParam(defaultValue = "50") int limit, @RequestParam(defaultValue = "0") int offset, @AuthenticationPrincipal Jwt jwt) {
  return service.list(actor(jwt), limit, offset);
 }
 @PostMapping @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> send(@RequestBody OpeningStockService.SendRequest r, @AuthenticationPrincipal Jwt jwt) { return service.send(actor(jwt), r); }
 @GetMapping("/{importId}")
 public Map<String, Object> one(@PathVariable String importId, @AuthenticationPrincipal Jwt jwt) { return service.one(actor(jwt), importId); }
 @GetMapping("/{importId}/lines")
 public List<Map<String, Object>> lines(@PathVariable String importId, @RequestParam(defaultValue = "200") int limit, @RequestParam(defaultValue = "0") int offset,
   @AuthenticationPrincipal Jwt jwt) {
  return service.lines(actor(jwt), importId, limit, offset);
 }
 @PostMapping("/{importId}/decision")
 public Map<String, Object> decide(@PathVariable String importId, @RequestBody OpeningStockService.DecisionRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.decide(actor(jwt), importId, r);
 }

 /** A file that cannot be read or holds a wrong line is the sender's to correct (422); a file already decided, or stores that changed, is a conflict (409). */
 @ExceptionHandler(WorkflowViolation.class)
 public ResponseEntity<Map<String, String>> refused(WorkflowViolation ex) {
  String code = String.valueOf(ex.getMessage());
  HttpStatus status = switch (code) {
   case "opening_file_type_refused", "opening_file_macros_refused", "opening_file_unreadable", "opening_file_too_many_rows", "opening_file_headings_missing",
        "opening_file_empty", "opening_file_has_errors", "short_reason_required" -> HttpStatus.UNPROCESSABLE_ENTITY;
   case "opening_file_too_large" -> HttpStatus.PAYLOAD_TOO_LARGE;
   case "opening_stock_already_decided", "opening_stock_no_longer_valid", "concurrent_conflict", "stock_count_frozen", "item_retired", "bin_retired",
        "opening_evidence_required" -> HttpStatus.CONFLICT;
   default -> null;
  };
  return status == null ? StockRequestApi.refusal(ex) : ResponseEntity.status(status).body(Map.of("error", code));
 }
}
