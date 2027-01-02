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

/**
 * Theatre sterilisation (CSSD) routes of M14, contract contracts/openapi/medicuria-m14-cssd-v1.json. Same admission as every M14 route (validated
 * JWT and a current workforce grant) and the same Issue #71 gate (Issue71ModuleGateFilter covers /api/v1/operations/M14).
 */
@RestController
@RequestMapping("/api/v1/operations/M14")
public final class M14CssdApi {
 private final WorkforceAdmission admission;private final M14CssdService service;
 public M14CssdApi(WorkforceAdmission admission,M14CssdService service){this.admission=admission;this.service=service;}
 private Actor actor(Jwt jwt){return admission.requireAuthoritativeGrant(jwt);}
 private static <T> ResponseEntity<T> ok(T body){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);}

 @GetMapping("/cssd/sets") public ResponseEntity<Map<String,Object>> sets(@RequestParam(required=false)String state,@RequestParam(required=false)Integer limit,@RequestParam(required=false)Integer offset,@AuthenticationPrincipal Jwt jwt){return ok(service.listSets(actor(jwt),state,limit,offset));}
 @PostMapping("/cssd/sets") public ResponseEntity<Map<String,Object>> createSet(@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.createSet(actor(jwt),body));}
 @GetMapping("/cssd/sets/{setId}") public ResponseEntity<Map<String,Object>> set(@PathVariable UUID setId,@AuthenticationPrincipal Jwt jwt){return ok(service.setDetails(actor(jwt),setId));}
 @PostMapping("/cssd/sets/{setId}/advance") public ResponseEntity<Map<String,Object>> advance(@PathVariable UUID setId,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.advanceSet(actor(jwt),setId,body));}

 @GetMapping("/cssd/cycles") public ResponseEntity<Map<String,Object>> cycles(@RequestParam(required=false)String state,@RequestParam(required=false)Integer limit,@RequestParam(required=false)Integer offset,@AuthenticationPrincipal Jwt jwt){return ok(service.listCycles(actor(jwt),state,limit,offset));}
 @PostMapping("/cssd/cycles") public ResponseEntity<Map<String,Object>> startCycle(@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.startCycle(actor(jwt),body));}
 @GetMapping("/cssd/cycles/{cycleId}") public ResponseEntity<Map<String,Object>> cycle(@PathVariable UUID cycleId,@AuthenticationPrincipal Jwt jwt){return ok(service.cycleDetails(actor(jwt),cycleId));}
 @PostMapping("/cssd/cycles/{cycleId}/values") public ResponseEntity<Map<String,Object>> values(@PathVariable UUID cycleId,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.recordValues(actor(jwt),cycleId,body));}
 @PostMapping("/cssd/cycles/{cycleId}/release") public ResponseEntity<Map<String,Object>> release(@PathVariable UUID cycleId,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.decideCycle(actor(jwt),cycleId,body));}
 @PostMapping("/cssd/cycles/{cycleId}/recall") public ResponseEntity<Map<String,Object>> recall(@PathVariable UUID cycleId,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.recallCycle(actor(jwt),cycleId,body));}

 @GetMapping("/cssd/sterilisers") public ResponseEntity<Map<String,Object>> sterilisers(@AuthenticationPrincipal Jwt jwt){return ok(service.listSterilisers(actor(jwt)));}
 @PostMapping("/cssd/sterilisers") public ResponseEntity<Map<String,Object>> addSteriliser(@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.addSteriliser(actor(jwt),body));}
 @PostMapping("/cssd/sterilisers/{sterilizerId}/daily-test") public ResponseEntity<Map<String,Object>> dailyTest(@PathVariable UUID sterilizerId,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.dailyTest(actor(jwt),sterilizerId,body));}
 @PostMapping("/cssd/sterilisers/{sterilizerId}/service") public ResponseEntity<Map<String,Object>> service(@PathVariable UUID sterilizerId,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.changeService(actor(jwt),sterilizerId,body));}
 @GetMapping("/cssd/equipment-records") public ResponseEntity<Map<String,Object>> equipmentRecords(@AuthenticationPrincipal Jwt jwt){return ok(service.equipmentRecords(actor(jwt)));}
 @PostMapping("/cssd/sterilisers/{sterilizerId}/asset") public ResponseEntity<Map<String,Object>> asset(@PathVariable UUID sterilizerId,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.linkAsset(actor(jwt),sterilizerId,body));}
 @GetMapping("/cssd/biological-tests") public ResponseEntity<Map<String,Object>> bioTests(@AuthenticationPrincipal Jwt jwt){return ok(service.listBiologicalTests(actor(jwt)));}
 @PostMapping("/cssd/biological-tests") public ResponseEntity<Map<String,Object>> bioTest(@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.biologicalTest(actor(jwt),body));}

 @GetMapping("/cases/{caseId}/sets") public ResponseEntity<List<Map<String,Object>>> caseSets(@PathVariable UUID caseId,@AuthenticationPrincipal Jwt jwt){return ok(service.caseSets(actor(jwt),caseId));}
 @PostMapping("/cases/{caseId}/sets") public ResponseEntity<Map<String,Object>> reserve(@PathVariable UUID caseId,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.reserveSet(actor(jwt),caseId,body));}

 @ExceptionHandler(WorkflowViolation.class)
 public ResponseEntity<Map<String,String>> violation(WorkflowViolation ex){
  return ResponseEntity.status(status(ex.getMessage())).body(Map.of("error",ex.getMessage()));
 }
 static HttpStatus status(String c){
  if(c.equals("asset_already_linked"))return HttpStatus.CONFLICT;
  if(c.startsWith("m14_cssd_")){
   if(c.startsWith("m14_cssd_invalid_")||c.contains("already")||c.endsWith("_immutable")||c.endsWith("_closed")||c.endsWith("_values_recorded"))return HttpStatus.CONFLICT;
   return HttpStatus.UNPROCESSABLE_ENTITY;
  }
  if(c.startsWith("m14_implant_")||c.startsWith("m14_incident_")||c.startsWith("m14_times_"))return HttpStatus.UNPROCESSABLE_ENTITY;
  return M14Api.status(c);
 }
}
