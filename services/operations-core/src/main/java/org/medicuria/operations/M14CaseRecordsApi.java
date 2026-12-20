package org.medicuria.operations;

import java.util.*;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;

/** Incidents and implants of theatre cases and their registers (contracts/openapi/medicuria-m14-case-records-v1.json). Same admission and Issue #71 gate as every M14 route. */
@RestController
@RequestMapping("/api/v1/operations/M14")
public final class M14CaseRecordsApi {
 private final WorkforceAdmission admission;private final M14CaseRecordsService service;
 public M14CaseRecordsApi(WorkforceAdmission admission,M14CaseRecordsService service){this.admission=admission;this.service=service;}
 private Actor actor(Jwt jwt){return admission.requireAuthoritativeGrant(jwt);}
 private static <T> ResponseEntity<T> ok(T body){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);}

 @GetMapping("/cases/{caseId}/incidents") public ResponseEntity<Map<String,Object>> incidents(@PathVariable UUID caseId,@AuthenticationPrincipal Jwt jwt){return ok(service.caseIncidents(actor(jwt),caseId));}
 @PostMapping("/cases/{caseId}/incidents") public ResponseEntity<Map<String,Object>> report(@PathVariable UUID caseId,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.reportIncident(actor(jwt),caseId,body));}
 @GetMapping("/cases/{caseId}/implants") public ResponseEntity<Map<String,Object>> implants(@PathVariable UUID caseId,@AuthenticationPrincipal Jwt jwt){return ok(service.caseImplants(actor(jwt),caseId));}
 @PostMapping("/cases/{caseId}/implants") public ResponseEntity<Map<String,Object>> implant(@PathVariable UUID caseId,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.recordImplant(actor(jwt),caseId,body));}
 @GetMapping("/cases/{caseId}/times") public ResponseEntity<Map<String,Object>> times(@PathVariable UUID caseId,@AuthenticationPrincipal Jwt jwt){return ok(service.caseTimes(actor(jwt),caseId));}
 @PostMapping("/cases/{caseId}/times") public ResponseEntity<Map<String,Object>> recordTimes(@PathVariable UUID caseId,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.recordTimes(actor(jwt),caseId,body));}
 @GetMapping("/registers/incidents") public ResponseEntity<Map<String,Object>> incidentRegister(@RequestParam(required=false)Integer limit,@RequestParam(required=false)Integer offset,@AuthenticationPrincipal Jwt jwt){return ok(service.incidentRegister(actor(jwt),limit,offset));}
 @GetMapping("/registers/implants") public ResponseEntity<Map<String,Object>> implantRegister(@RequestParam(required=false)Integer limit,@RequestParam(required=false)Integer offset,@AuthenticationPrincipal Jwt jwt){return ok(service.implantRegister(actor(jwt),limit,offset));}

 @ExceptionHandler(WorkflowViolation.class)
 public ResponseEntity<Map<String,String>> violation(WorkflowViolation ex){
  return ResponseEntity.status(M14CssdApi.status(ex.getMessage())).body(Map.of("error",ex.getMessage()));
 }
}
