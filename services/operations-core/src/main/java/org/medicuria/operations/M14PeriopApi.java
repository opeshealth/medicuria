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

/** Anaesthesia assessment, operation record and medicines given (contracts/openapi/medicuria-m14-periop-v1.json). Same admission and Issue #71 gate as every M14 route. */
@RestController
@RequestMapping("/api/v1/operations/M14")
public final class M14PeriopApi {
 private final WorkforceAdmission admission;private final M14PeriopService service;
 public M14PeriopApi(WorkforceAdmission admission,M14PeriopService service){this.admission=admission;this.service=service;}
 private Actor actor(Jwt jwt){return admission.requireAuthoritativeGrant(jwt);}
 private static <T> ResponseEntity<T> ok(T body){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);}

 @GetMapping("/cases/{caseId}/preop-assessments") public ResponseEntity<Map<String,Object>> assessments(@PathVariable UUID caseId,@AuthenticationPrincipal Jwt jwt){return ok(service.assessments(actor(jwt),caseId));}
 @PostMapping("/cases/{caseId}/preop-assessments") public ResponseEntity<Map<String,Object>> assess(@PathVariable UUID caseId,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.recordAssessment(actor(jwt),caseId,body));}
 @GetMapping("/cases/{caseId}/operative-notes") public ResponseEntity<Map<String,Object>> notes(@PathVariable UUID caseId,@AuthenticationPrincipal Jwt jwt){return ok(service.operativeNotes(actor(jwt),caseId));}
 @PostMapping("/cases/{caseId}/operative-notes") public ResponseEntity<Map<String,Object>> note(@PathVariable UUID caseId,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.recordOperativeNote(actor(jwt),caseId,body));}
 @PostMapping("/cases/{caseId}/operative-notes/{noteId}/sign") public ResponseEntity<Map<String,Object>> sign(@PathVariable UUID caseId,@PathVariable UUID noteId,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.signOperativeNote(actor(jwt),caseId,noteId,body));}
 @GetMapping("/cases/{caseId}/medications") public ResponseEntity<Map<String,Object>> medications(@PathVariable UUID caseId,@AuthenticationPrincipal Jwt jwt){return ok(service.medications(actor(jwt),caseId));}
 @PostMapping("/cases/{caseId}/medications") public ResponseEntity<Map<String,Object>> medication(@PathVariable UUID caseId,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.recordMedication(actor(jwt),caseId,body));}

 static HttpStatus status(String c){
  if(c.startsWith("m14_periop_")||c.equals("m14_sign_own_record_only"))return HttpStatus.UNPROCESSABLE_ENTITY;
  if(c.equals("m14_record_already_signed"))return HttpStatus.CONFLICT;
  return M14Api.status(c);
 }
 @ExceptionHandler(WorkflowViolation.class)
 public ResponseEntity<Map<String,String>> violation(WorkflowViolation ex){
  return ResponseEntity.status(status(ex.getMessage())).body(Map.of("error",ex.getMessage()));
 }
}
