package org.medicuria.operations;

import java.util.*;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;

/** Theatre's hand-offs with the ward and the emergency department (contracts/openapi/medicuria-m14-ward-links-v1.json). Same admission and Issue #71 gate as every M14 route. */
@RestController
@RequestMapping("/api/v1/operations/M14")
public final class M14WardLinkApi {
 private final WorkforceAdmission admission;private final M14WardLinkService service;
 public M14WardLinkApi(WorkforceAdmission admission,M14WardLinkService service){this.admission=admission;this.service=service;}
 private Actor actor(Jwt jwt){return admission.requireAuthoritativeGrant(jwt);}
 private static <T> ResponseEntity<T> ok(T body){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);}

 @GetMapping("/patients/{patientRef}/cases") public ResponseEntity<Map<String,Object>> patientCases(@PathVariable String patientRef,@AuthenticationPrincipal Jwt jwt){return ok(service.patientCases(actor(jwt),patientRef));}
 @PostMapping("/cases/{caseId}/ward-preparation") public ResponseEntity<Map<String,Object>> prepare(@PathVariable UUID caseId,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.recordPreparation(actor(jwt),caseId,body));}
 @GetMapping("/ward-changes") public ResponseEntity<Map<String,Object>> wardChanges(@RequestParam(required=false) String since,@AuthenticationPrincipal Jwt jwt){return ok(service.wardChanges(actor(jwt),since));}
 @GetMapping("/theatre-requests") public ResponseEntity<Map<String,Object>> requests(@AuthenticationPrincipal Jwt jwt){return ok(service.openRequests(actor(jwt)));}
 @PostMapping("/theatre-requests") public ResponseEntity<Map<String,Object>> request(@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.request(actor(jwt),body));}
 @PostMapping("/theatre-requests/withdraw") public ResponseEntity<Map<String,Object>> withdraw(@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.withdrawRequest(actor(jwt),body));}
 @PostMapping("/theatre-requests/{requestId}/close") public ResponseEntity<Map<String,Object>> close(@PathVariable UUID requestId,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.closeRequest(actor(jwt),requestId,body));}

 static HttpStatus status(String c){
  if(c.equals("m14_theatre_request_closed"))return HttpStatus.CONFLICT;
  if(c.equals("m14_theatre_request_other_patient"))return HttpStatus.UNPROCESSABLE_ENTITY;
  return M14Api.status(c);
 }
 @ExceptionHandler(WorkflowViolation.class)
 public ResponseEntity<Map<String,String>> violation(WorkflowViolation ex){
  return ResponseEntity.status(status(ex.getMessage())).body(Map.of("error",ex.getMessage()));
 }
}
