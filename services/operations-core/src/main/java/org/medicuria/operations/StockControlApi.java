package org.medicuria.operations;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M22 stores controls. Same verified-JWT + live workforce-grant admission as every operations route;
 * the literal /M22/stores prefix is more specific than /{module}/items so no existing route changes.
 */
@RestController
@RequestMapping("/api/v1/operations/M22/stores")
public final class StockControlApi {
 private final WorkforceAdmission admission;
 private final StockControlService service;
 private final FacilitySettings settings;
 public StockControlApi(WorkforceAdmission admission,StockControlService service,FacilitySettings settings){
  this.settings=settings;this.admission=admission;this.service=service;
 }
 @PostMapping("/items/{itemId}/lots") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> lot(@PathVariable UUID itemId,@RequestBody StockControlService.LotRequest r,@AuthenticationPrincipal Jwt jwt){
  return service.recordLot(admission.requireAuthoritativeGrant(jwt),itemId,r);
 }
 @PostMapping("/items/{itemId}/reorder-level")
 public Map<String,Object> reorder(@PathVariable UUID itemId,@RequestBody StockControlService.ReorderRequest r,@AuthenticationPrincipal Jwt jwt){
  return service.setReorderLevel(admission.requireAuthoritativeGrant(jwt),itemId,r);
 }
 @GetMapping("/reports/reorder")
 public List<Map<String,Object>> reorderReport(@RequestParam(defaultValue="100")int limit, @RequestParam(defaultValue = "0") int offset, @RequestParam(required = false) String q,@AuthenticationPrincipal Jwt jwt){
  return service.reorderReport(admission.requireAuthoritativeGrant(jwt),ListPage.of(limit, offset, q));
 }
 @GetMapping("/reports/expiry")
 public List<Map<String,Object>> expiry(@RequestParam(required=false)Integer withinDays,@RequestParam(defaultValue="100")int limit, @RequestParam(defaultValue = "0") int offset, @RequestParam(required = false) String q,
   @AuthenticationPrincipal Jwt jwt){
  var a=admission.requireAuthoritativeGrant(jwt);
  return service.expiryReport(a,withinDays==null?settings.number(a,"M22","expiry_warning_days"):withinDays,ListPage.of(limit, offset, q));
 }
 @PostMapping("/items/{itemId}/adjustments") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> adjust(@PathVariable UUID itemId,@RequestBody StockControlService.AdjustmentRequest r,@AuthenticationPrincipal Jwt jwt){
  return service.requestAdjustment(admission.requireAuthoritativeGrant(jwt),itemId,r);
 }
 @PostMapping("/stock-counts/{countId}/adjustment") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> adjustFromCount(@PathVariable UUID countId,@RequestBody StockControlService.CountAdjustmentRequest r,
   @AuthenticationPrincipal Jwt jwt){
  return service.requestAdjustmentFromCount(admission.requireAuthoritativeGrant(jwt),countId,r);
 }
 @PostMapping("/adjustments/{adjustmentId}/decision")
 public Map<String,Object> decide(@PathVariable UUID adjustmentId,@RequestBody StockControlService.Decision d,@AuthenticationPrincipal Jwt jwt){
  if(d==null)throw new WorkflowViolation("invalid_stock_adjustment");
  return service.decideAdjustment(admission.requireAuthoritativeGrant(jwt),adjustmentId,d.accept(),d.note());
 }
 @GetMapping("/adjustments")
 public List<Map<String,Object>> adjustments(@RequestParam(required=false)String state,@RequestParam(defaultValue="50")int limit, @RequestParam(defaultValue = "0") int offset, @RequestParam(required = false) String q,
   @AuthenticationPrincipal Jwt jwt){
  return service.adjustments(admission.requireAuthoritativeGrant(jwt),state,ListPage.of(limit, offset, q));
 }
 @GetMapping("/stock-counts")
 public List<Map<String,Object>> openCounts(@RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt jwt){
  return service.openCounts(admission.requireAuthoritativeGrant(jwt),limit);
 }
 @PostMapping("/items/{itemId}/transfers") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> transfer(@PathVariable UUID itemId,@RequestBody StockControlService.TransferRequest r,@AuthenticationPrincipal Jwt jwt){
  return service.transfer(admission.requireAuthoritativeGrant(jwt),itemId,r);
 }
 @GetMapping("/issue-notes/{referenceCode}")
 public Map<String,Object> issueNote(@PathVariable String referenceCode,@AuthenticationPrincipal Jwt jwt){
  return service.issueNote(admission.requireAuthoritativeGrant(jwt),referenceCode);
 }
 @GetMapping("/lots/{lot}/trace")
 public Map<String,Object> trace(@PathVariable String lot,@RequestParam(defaultValue="100")int limit,@AuthenticationPrincipal Jwt jwt){
  return service.lotTrace(admission.requireAuthoritativeGrant(jwt),lot,limit);
 }

 @PostMapping("/movements/{movementId}/custody") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> custody(@PathVariable UUID movementId,@RequestBody StockControlService.CustodyRequest r,@AuthenticationPrincipal Jwt jwt){
  return service.recordCustody(admission.requireAuthoritativeGrant(jwt),movementId,r);
 }
 @PostMapping("/returns/{movementId}/disposition") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> disposeReturn(@PathVariable UUID movementId,@RequestBody StockControlService.DispositionRequest r,
   @AuthenticationPrincipal Jwt jwt){
  return service.disposeReturn(admission.requireAuthoritativeGrant(jwt),movementId,r);
 }
 @GetMapping("/reports/returns-review")
 public List<Map<String,Object>> returnsReview(@RequestParam(defaultValue="100")int limit,@AuthenticationPrincipal Jwt jwt){
  return service.returnsNeedingReview(admission.requireAuthoritativeGrant(jwt),limit);
 }

 @GetMapping("/reports/classification-review")
 public List<Map<String,Object>> classificationReview(@RequestParam(defaultValue="100")int limit,@AuthenticationPrincipal Jwt jwt){
  return service.classificationReview(admission.requireAuthoritativeGrant(jwt),limit);
 }
}
