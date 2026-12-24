package org.medicuria.operations;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/** The pharmacy's medicine requests to the stores (MedicineRequestService). Contract: medicuria-operations-m22-stock-requests-v1.json. */
@RestController
@RequestMapping("/api/v1/operations/M22/stores/medicine-requests")
public final class MedicineRequestApi {
 private final WorkforceAdmission admission;
 private final MedicineRequestService service;
 public MedicineRequestApi(WorkforceAdmission admission, MedicineRequestService service) {
  this.admission = admission; this.service = service;
 }
 private OperationWorkflow.Actor actor(Jwt jwt) { return admission.requireAuthoritativeGrant(jwt); }

 @GetMapping
 public List<Map<String, Object>> list(@RequestParam String scope, @RequestParam(defaultValue = "100") int limit,
   @RequestParam(defaultValue = "0") int offset, @AuthenticationPrincipal Jwt jwt) {
  return service.list(actor(jwt), scope, limit, offset);
 }
 @PostMapping @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> create(@RequestBody MedicineRequestService.NewMedicineRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.create(actor(jwt), r);
 }
 @PostMapping("/{requestNo}/decision")
 public Map<String, Object> decide(@PathVariable String requestNo, @RequestBody MedicineRequestService.MedicineDecision r,
   @AuthenticationPrincipal Jwt jwt) {
  return service.decide(actor(jwt), requestNo, r);
 }
 @PostMapping("/{requestNo}/receipt")
 public Map<String, Object> receive(@PathVariable String requestNo, @RequestBody MedicineRequestService.MedicineReceipt r,
   @AuthenticationPrincipal Jwt jwt) {
  return service.receive(actor(jwt), requestNo, r);
 }
 @ExceptionHandler(WorkflowViolation.class)
 public ResponseEntity<Map<String, String>> refused(WorkflowViolation ex) { return StockRequestApi.refusal(ex); }
}
