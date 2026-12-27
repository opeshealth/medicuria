package org.medicuria.operations;

import java.time.Instant;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M23 preventive-maintenance API. Every call is admitted through the SAME verified-JWT + live workforce-grant gate as the rest of
 * operations; the literal /M23/maintenance prefix is more specific than the generic /{module}/items routes, so no existing route changes.
 */
@RestController
@RequestMapping("/api/v1/operations/M23/maintenance")
public final class MaintenanceApi {
 private final WorkforceAdmission admission;
 private final MaintenanceService service;
 private final FacilitySettings settings;
 public MaintenanceApi(WorkforceAdmission admission,MaintenanceService service,FacilitySettings settings){this.settings=settings;this.admission=admission;this.service=service;}
 public record GenerateRequest(Integer horizonDays,UUID commandId){}
 public record CommandOnly(UUID commandId){}
 private static Instant instant(String value){
  try{return Instant.parse(value);}catch(RuntimeException e){throw new WorkflowViolation("invalid_range");}
 }

 @GetMapping("/policies")
 public List<Map<String,Object>> policies(@AuthenticationPrincipal Jwt jwt){return service.policies(admission.requireAuthoritativeGrant(jwt));}
 @PostMapping("/policies") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> proposePolicy(@RequestBody MaintenanceService.PolicyRequest r,@AuthenticationPrincipal Jwt jwt){
  return service.proposePolicy(admission.requireAuthoritativeGrant(jwt),r);
 }
 @PostMapping("/policies/{safetyClass}/versions/{version}/decision")
 public Map<String,Object> decidePolicy(@PathVariable String safetyClass,@PathVariable int version,@RequestBody MaintenanceService.Decision d,@AuthenticationPrincipal Jwt jwt){
  return service.decidePolicy(admission.requireAuthoritativeGrant(jwt),safetyClass,version,d);
 }

 @GetMapping("/plans")
 public List<Map<String,Object>> plans(@RequestParam(defaultValue="50") int limit,@AuthenticationPrincipal Jwt jwt){return service.plans(admission.requireAuthoritativeGrant(jwt),limit);}
 @PostMapping("/plans") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> proposePlan(@RequestBody MaintenanceService.PlanRequest r,@AuthenticationPrincipal Jwt jwt){
  return service.proposePlan(admission.requireAuthoritativeGrant(jwt),r);
 }
 @PostMapping("/plans/{planId}/versions") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> proposeVersion(@PathVariable UUID planId,@RequestBody MaintenanceService.PlanRequest r,@AuthenticationPrincipal Jwt jwt){
  return service.proposeVersion(admission.requireAuthoritativeGrant(jwt),planId,r);
 }
 @PostMapping("/plans/{planId}/versions/{version}/decision")
 public Map<String,Object> decidePlan(@PathVariable UUID planId,@PathVariable int version,@RequestBody MaintenanceService.Decision d,@AuthenticationPrincipal Jwt jwt){
  return service.decidePlan(admission.requireAuthoritativeGrant(jwt),planId,version,d);
 }

 @PostMapping("/planner/generate")
 public Map<String,Object> generate(@RequestBody GenerateRequest r,@AuthenticationPrincipal Jwt jwt){
  var a=admission.requireAuthoritativeGrant(jwt);
  return service.runPlanner(a,r.commandId(),r.horizonDays()==null?settings.number(a,"M23","planner_horizon_days"):r.horizonDays());
 }
 @PostMapping("/planner/escalate")
 public Map<String,Object> escalate(@RequestBody CommandOnly r,@AuthenticationPrincipal Jwt jwt){
  return service.escalateOverdue(admission.requireAuthoritativeGrant(jwt),r.commandId());
 }
 @GetMapping("/planner/health")
 public Map<String,Object> health(@RequestParam(required=false) Integer staleAfterMinutes,@AuthenticationPrincipal Jwt jwt){
  var a=admission.requireAuthoritativeGrant(jwt);
  return service.health(a,staleAfterMinutes==null?settings.number(a,"M23","planner_stale_minutes"):staleAfterMinutes);
 }

 @GetMapping("/calendar")
 public List<Map<String,Object>> calendar(@RequestParam String from,@RequestParam String to,@RequestParam(defaultValue="100") int limit,@AuthenticationPrincipal Jwt jwt){
  return service.calendar(admission.requireAuthoritativeGrant(jwt),instant(from),instant(to),limit);
 }
 @PostMapping("/occurrences/{occurrenceId}/work-order")
 public Map<String,Object> link(@PathVariable UUID occurrenceId,@RequestBody MaintenanceService.LinkRequest r,@AuthenticationPrincipal Jwt jwt){
  return service.linkWorkOrder(admission.requireAuthoritativeGrant(jwt),occurrenceId,r);
 }
 @PostMapping("/occurrences/{occurrenceId}/completion")
 public Map<String,Object> complete(@PathVariable UUID occurrenceId,@RequestBody MaintenanceService.CompleteRequest r,@AuthenticationPrincipal Jwt jwt){
  return service.completeOccurrence(admission.requireAuthoritativeGrant(jwt),occurrenceId,r);
 }

 @GetMapping("/assets/{assetId}/history")
 public Map<String,Object> history(@PathVariable UUID assetId,@RequestParam(defaultValue="50") int limit,@AuthenticationPrincipal Jwt jwt){
  return service.history(admission.requireAuthoritativeGrant(jwt),assetId,limit);
 }
 @PostMapping("/assets/{assetId}/calibrations") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> calibrate(@PathVariable UUID assetId,@RequestBody MaintenanceService.CalibrationRequest r,@AuthenticationPrincipal Jwt jwt){
  return service.recordCalibration(admission.requireAuthoritativeGrant(jwt),assetId,r);
 }
 @GetMapping("/inspections/pending")
 public List<Map<String,Object>> pending(@RequestParam(defaultValue="50") int limit,@AuthenticationPrincipal Jwt jwt){
  return service.inspectionQueue(admission.requireAuthoritativeGrant(jwt),limit);
 }
 @PostMapping("/work-orders/{workOrderId}/service-references") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> serviceReference(@PathVariable UUID workOrderId,@RequestBody MaintenanceService.ServiceReferenceRequest r,@AuthenticationPrincipal Jwt jwt){
  return service.addServiceReference(admission.requireAuthoritativeGrant(jwt),workOrderId,r);
 }
 @PostMapping("/work-orders/{workOrderId}/costs") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> cost(@PathVariable UUID workOrderId,@RequestBody MaintenanceService.CostRequest r,@AuthenticationPrincipal Jwt jwt){
  return service.addCostReference(admission.requireAuthoritativeGrant(jwt),workOrderId,r);
 }
 @PostMapping("/work-orders/{workOrderId}/parts") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> part(@PathVariable UUID workOrderId,@RequestBody MaintenanceService.PartUsageRequest r,@AuthenticationPrincipal Jwt jwt){
  return service.addPartUsage(admission.requireAuthoritativeGrant(jwt),workOrderId,r);
 }
 @GetMapping("/work-orders/{workOrderId}/parts")
 public List<Map<String,Object>> parts(@PathVariable UUID workOrderId,@RequestParam(defaultValue="100")int limit,@AuthenticationPrincipal Jwt jwt){
  return service.partsUsed(admission.requireAuthoritativeGrant(jwt),workOrderId,limit);
 }
 @GetMapping("/reports/availability")
 public List<Map<String,Object>> availability(@RequestParam String from,@RequestParam String to,@RequestParam(defaultValue="100")int limit,@AuthenticationPrincipal Jwt jwt){
  return service.availability(admission.requireAuthoritativeGrant(jwt),instant(from),instant(to),limit);
 }
 @GetMapping("/reports/lifecycle")
 public List<Map<String,Object>> lifecycle(@AuthenticationPrincipal Jwt jwt){return service.lifecycleSummary(admission.requireAuthoritativeGrant(jwt));}

 /** Who can be given a repair now: the people the step "assign" accepts. Accounts only; the page names them from the staff directory. */
 @GetMapping("/technicians")
 public List<Map<String,Object>> technicians(@AuthenticationPrincipal Jwt jwt){return service.technicians(admission.requireAuthoritativeGrant(jwt));}
 @GetMapping("/holds")
 public List<Map<String,Object>> holds(@RequestParam(defaultValue="true") boolean activeOnly,@RequestParam(defaultValue="100") int limit,@AuthenticationPrincipal Jwt jwt){
  return service.holds(admission.requireAuthoritativeGrant(jwt),activeOnly,limit);
 }
 @PostMapping("/assets/{assetId}/holds") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> placeHold(@PathVariable UUID assetId,@RequestBody MaintenanceService.HoldRequest r,@AuthenticationPrincipal Jwt jwt){
  return service.placeHold(admission.requireAuthoritativeGrant(jwt),assetId,r);
 }
 @PostMapping("/holds/{holdId}/release")
 public Map<String,Object> releaseHold(@PathVariable UUID holdId,@RequestBody MaintenanceService.HoldReleaseRequest r,@AuthenticationPrincipal Jwt jwt){
  return service.releaseHold(admission.requireAuthoritativeGrant(jwt),holdId,r);
 }
}
