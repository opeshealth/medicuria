package org.medicuria.operations;

import java.util.*;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.WorkflowViolation;

/** Operative summary of a case (print P13): exact stored text, its versions and the signature of the responsible surgeon. M14 stays behind the Issue #71 gate. */
@RestController
@RequestMapping("/api/v1/operations/M14/cases/{caseId}/operative-summary")
public final class M14OperativeSummaryApi {
 private final WorkforceAdmission admission;
 private final M14OperativeSummaryService service;
 public M14OperativeSummaryApi(WorkforceAdmission admission,M14OperativeSummaryService service){this.admission=admission;this.service=service;}
 private static ResponseEntity<Map<String,Object>> noStore(Map<String,Object> body){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);}
 @GetMapping
 public ResponseEntity<Map<String,Object>> read(@PathVariable UUID caseId,@AuthenticationPrincipal Jwt jwt){
  return noStore(service.read(admission.requireAuthoritativeGrant(jwt),caseId));
 }
 @PostMapping
 public ResponseEntity<Map<String,Object>> prepare(@PathVariable UUID caseId,@RequestBody M14OperativeSummaryService.PrepareRequest request,@AuthenticationPrincipal Jwt jwt){
  return noStore(service.prepare(admission.requireAuthoritativeGrant(jwt),caseId,request));
 }
 @PostMapping("/signatures")
 public ResponseEntity<Map<String,Object>> sign(@PathVariable UUID caseId,@RequestBody M14OperativeSummaryService.SignRequest request,@AuthenticationPrincipal Jwt jwt){
  return noStore(service.sign(admission.requireAuthoritativeGrant(jwt),caseId,request));
 }
 /** Signing codes keep the status of the signing routes; M14 codes keep the status of the M14 routes. */
 @ExceptionHandler(WorkflowViolation.class)
 public ResponseEntity<Map<String,String>> violation(WorkflowViolation ex){
  String c=ex.getMessage();
  if(c.startsWith("m14_")||c.equals("invalid_summary")||c.equals("invalid_amendment"))return ResponseEntity.status(M14Api.status(c)).body(Map.of("error",c));
  return new OperationsErrors().denied(ex);
 }
}
