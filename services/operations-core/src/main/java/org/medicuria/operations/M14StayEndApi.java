package org.medicuria.operations;

import java.util.*;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.WorkflowViolation;

/** Operations still booked when a stay ends (contracts/openapi/medicuria-m14-ward-links-v1.json). Same admission and Issue #71 gate as every M14 route. */
@RestController
@RequestMapping("/api/v1/operations/M14")
public final class M14StayEndApi {
 private final WorkforceAdmission admission;private final M14StayEndService service;
 public M14StayEndApi(WorkforceAdmission admission,M14StayEndService service){this.admission=admission;this.service=service;}
 private static ResponseEntity<Map<String,Object>> ok(Map<String,Object> body){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);}

 @GetMapping("/patients/{patientRef}/still-booked") public ResponseEntity<Map<String,Object>> stillBooked(@PathVariable String patientRef,@AuthenticationPrincipal Jwt jwt){
  return ok(service.stillBooked(admission.requireAuthoritativeGrant(jwt),patientRef));
 }
 @PostMapping("/cases/{caseId}/stay-ended") public ResponseEntity<Map<String,Object>> stayEnded(@PathVariable UUID caseId,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){
  return ok(service.stayEnded(admission.requireAuthoritativeGrant(jwt),caseId,body));
 }
 @ExceptionHandler(WorkflowViolation.class)
 public ResponseEntity<Map<String,String>> violation(WorkflowViolation ex){return ResponseEntity.status(M14Api.status(ex.getMessage())).body(Map.of("error",ex.getMessage()));}
}
