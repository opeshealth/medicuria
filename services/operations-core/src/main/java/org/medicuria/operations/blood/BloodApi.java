package org.medicuria.operations.blood;

import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.WorkforceAdmission;
import org.medicuria.operations.domain.WorkflowViolation;
import static org.medicuria.operations.blood.BloodModels.*;

@RestController
@RequestMapping("/api/v1/operations/M15")
public final class BloodApi {
 private final WorkforceAdmission admission;
 private final BloodStore store;
 public BloodApi(WorkforceAdmission admission,BloodStore store){this.admission=admission;this.store=store;}
 @GetMapping("/units")
 public List<UnitView> list(@RequestParam(required=false)String state,@RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt jwt){
  return store.list(admission.requireAuthoritativeGrant(jwt),state,limit);
 }
 @GetMapping("/policy-status")
 public PolicyStatus policy(@AuthenticationPrincipal Jwt jwt){return store.policyStatus(admission.requireAuthoritativeGrant(jwt));}
 @GetMapping("/units/{id}")
 public UnitView one(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){return store.one(admission.requireAuthoritativeGrant(jwt),id);}
 @PostMapping("/units")
 @ResponseStatus(HttpStatus.CREATED)
 public UnitView receive(@RequestBody Intake request,@AuthenticationPrincipal Jwt jwt){
  if(request==null||request.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  return store.receive(admission.requireAuthoritativeGrant(jwt),request);
 }
 @PostMapping("/units/{id}/actions")
 public UnitView action(@PathVariable UUID id,@RequestBody Change request,@AuthenticationPrincipal Jwt jwt){
  if(request==null||request.commandId()==null||request.expectedVersion()<1)throw new WorkflowViolation("invalid_blood_action");
  return store.change(admission.requireAuthoritativeGrant(jwt),id,request);
 }
 @GetMapping("/units/{id}/screening")
 public List<ScreeningView> screening(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){return store.screening(admission.requireAuthoritativeGrant(jwt),id);}
 @GetMapping("/units/{id}/transfusion")
 public List<TransfusionEventView> transfusion(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){return store.transfusion(admission.requireAuthoritativeGrant(jwt),id);}
 @GetMapping("/units/{id}/trace")
 public List<TraceView> trace(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){return store.trace(admission.requireAuthoritativeGrant(jwt),id);}
}
