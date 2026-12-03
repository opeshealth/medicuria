package org.medicuria.operations;

import java.time.Instant;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.WorkflowViolation;

/** M25 trip response/events/costs/utilization. Same verified-JWT + live workforce-grant admission as every operations API. */
@RestController
@RequestMapping("/api/v1/operations/M25/transport")
public final class TransportApi {
 private final WorkforceAdmission admission;
 private final TransportService service;
 public TransportApi(WorkforceAdmission admission,TransportService service){this.admission=admission;this.service=service;}
 public record DispatchResponse(boolean accept,String reason){}
 private static Instant instant(String v){try{return Instant.parse(v);}catch(RuntimeException e){throw new WorkflowViolation("invalid_range");}}

 @PostMapping("/trips/{tripId}/dispatch-response") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> respond(@PathVariable UUID tripId,@RequestBody DispatchResponse r,@AuthenticationPrincipal Jwt jwt){
  return service.respondToDispatch(admission.requireAuthoritativeGrant(jwt),tripId,r.accept(),r.reason());
 }
 @PostMapping("/trips/{tripId}/events") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> event(@PathVariable UUID tripId,@RequestBody TransportService.EventRequest r,@AuthenticationPrincipal Jwt jwt){
  return service.recordEvent(admission.requireAuthoritativeGrant(jwt),tripId,r);
 }
 @GetMapping("/trips/{tripId}/events")
 public List<Map<String,Object>> events(@PathVariable UUID tripId,@RequestParam(defaultValue="200")int limit,@AuthenticationPrincipal Jwt jwt){
  return service.events(admission.requireAuthoritativeGrant(jwt),tripId,limit);
 }
 @PostMapping("/trips/{tripId}/exceptions") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> raiseException(@PathVariable UUID tripId,@RequestBody TransportService.ExceptionRequest r,@AuthenticationPrincipal Jwt jwt){
  return service.raiseException(admission.requireAuthoritativeGrant(jwt),tripId,r);
 }
 public record ExceptionResolution(String outcome,String note){}
 @PostMapping("/exceptions/{exceptionId}/resolve") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> resolveException(@PathVariable UUID exceptionId,@RequestBody ExceptionResolution r,@AuthenticationPrincipal Jwt jwt){
  return service.resolveException(admission.requireAuthoritativeGrant(jwt),exceptionId,r.outcome(),r.note());
 }
 @GetMapping("/exceptions")
 public List<Map<String,Object>> exceptions(@RequestParam(defaultValue="OPEN")String state,@RequestParam(required=false)UUID tripId,@RequestParam(defaultValue="100")int limit,@AuthenticationPrincipal Jwt jwt){
  return service.exceptions(admission.requireAuthoritativeGrant(jwt),tripId,state,limit);
 }

 @PostMapping("/trips/{tripId}/costs") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> cost(@PathVariable UUID tripId,@RequestBody TransportService.CostRequest r,@AuthenticationPrincipal Jwt jwt){
  return service.addCost(admission.requireAuthoritativeGrant(jwt),tripId,r);
 }
 @GetMapping("/reports/utilization")
 public List<Map<String,Object>> utilization(@RequestParam String from,@RequestParam String to,@RequestParam(defaultValue="100")int limit,@AuthenticationPrincipal Jwt jwt){
  return service.utilization(admission.requireAuthoritativeGrant(jwt),instant(from),instant(to),limit);
 }
}
