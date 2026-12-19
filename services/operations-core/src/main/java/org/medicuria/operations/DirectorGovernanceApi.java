package org.medicuria.operations;

import java.time.LocalDate;
import java.util.*;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.OperationWorkflow.Actor;

/** Director governance routes, contract contracts/openapi/medicuria-director-governance-v1.yaml. Validated JWT plus a current workforce grant. */
@RestController
@RequestMapping("/api/v1/operations/governance")
public final class DirectorGovernanceApi {
 private final WorkforceAdmission admission;private final DirectorGovernance service;
 public DirectorGovernanceApi(WorkforceAdmission admission,DirectorGovernance service){this.admission=admission;this.service=service;}
 private Actor actor(Jwt jwt){return admission.requireAuthoritativeGrant(jwt);}
 private static <T> ResponseEntity<T> ok(T body){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);}

 @GetMapping("/complaints") public ResponseEntity<Map<String,Object>> complaints(@RequestParam(required=false)String state,@RequestParam(required=false)Integer limit,@AuthenticationPrincipal Jwt jwt){return ok(service.complaints(actor(jwt),state,limit));}
 @PostMapping("/complaints") public ResponseEntity<Map<String,Object>> register(@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.registerComplaint(actor(jwt),body));}
 @PostMapping("/complaints/{id}/{step:assign|answer|close}") public ResponseEntity<Map<String,Object>> step(@PathVariable UUID id,@PathVariable String step,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.complaintStep(actor(jwt),id,step,body));}

 @GetMapping("/actions") public ResponseEntity<Map<String,Object>> actions(@RequestParam(required=false)String state,@RequestParam(required=false)Integer limit,@AuthenticationPrincipal Jwt jwt){return ok(service.actions(actor(jwt),state,limit));}
 @PostMapping("/actions") public ResponseEntity<Map<String,Object>> give(@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.giveAction(actor(jwt),body));}
 @PostMapping("/actions/{id}/done") public ResponseEntity<Map<String,Object>> done(@PathVariable UUID id,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.markDone(actor(jwt),id,body));}

 @GetMapping("/budgets") public ResponseEntity<Map<String,Object>> budgets(@RequestParam(required=false)LocalDate from,@RequestParam(required=false)LocalDate to,@AuthenticationPrincipal Jwt jwt){return ok(service.budgets(actor(jwt),from,to));}
 @PostMapping("/budgets") public ResponseEntity<Map<String,Object>> setBudget(@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.setBudget(actor(jwt),body));}
}
