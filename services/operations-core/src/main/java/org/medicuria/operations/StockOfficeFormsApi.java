package org.medicuria.operations;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/**
 * Drawn stock office forms register (V900). Contract: contracts/openapi/medicuria-operations-m22-stores-v1.json (office forms section).
 */
@RestController
@RequestMapping("/api/v1/operations/M22/stores/office/forms")
public final class StockOfficeFormsApi {
 private final WorkforceAdmission admission;
 private final StockOfficeFormsService service;
 public StockOfficeFormsApi(WorkforceAdmission admission, StockOfficeFormsService service) { this.admission = admission; this.service = service; }
 private org.medicuria.operations.domain.OperationWorkflow.Actor actor(Jwt jwt) { return admission.requireAuthoritativeGrant(jwt); }

 @GetMapping
 public List<Map<String, Object>> list(@RequestParam(required = false) String kind, @RequestParam(required = false) String page,
   @RequestParam(required = false) String state, @RequestParam(defaultValue = "100") int limit, @AuthenticationPrincipal Jwt jwt) {
  return service.list(actor(jwt), kind, page, state, limit);
 }
 @PostMapping @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> record(@RequestBody StockOfficeFormsService.FormRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.record(actor(jwt), r);
 }
 @PostMapping("/{formId}/sign")
 public Map<String, Object> sign(@PathVariable UUID formId, @RequestBody StockOfficeFormsService.SignRequest r, @AuthenticationPrincipal Jwt jwt) {
  return service.sign(actor(jwt), formId, r);
 }
 @GetMapping("/departments")
 public List<Map<String, Object>> departments(@AuthenticationPrincipal Jwt jwt) { return service.departments(actor(jwt)); }
 /** S344: the store named in the signed-in person's latest keeper assignment (empty when none). */
 @GetMapping("/my-store")
 public Map<String, Object> myStore(@AuthenticationPrincipal Jwt jwt) { return service.myStore(actor(jwt)); }
 @GetMapping("/staff-options")
 public List<Map<String, Object>> staff(@RequestParam(name = "for", required = false) String purpose, @AuthenticationPrincipal Jwt jwt) {
  return service.staffOptions(actor(jwt), purpose);
 }
}
