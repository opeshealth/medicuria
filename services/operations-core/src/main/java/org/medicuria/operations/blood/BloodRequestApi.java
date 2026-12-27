package org.medicuria.operations.blood;

import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.api.WorkforceGrantAdmission;
import org.medicuria.operations.domain.WorkflowViolation;
import static org.medicuria.operations.blood.BloodRequestStore.*;

/**
 * A doctor's request for blood and the blood bank's answer (M15). Contract: medicuria-operations-m15-blood-requests-v1.yaml. Every call is
 * admitted against the caller's current grant; the rights and the rules are in {@link BloodRequestStore}. A commandId makes a retry safe.
 */
@RestController
@RequestMapping("/api/v1/operations/M15/requests")
public final class BloodRequestApi {
 private final WorkforceGrantAdmission admission;
 private final BloodRequestStore store;
 public BloodRequestApi(WorkforceGrantAdmission admission,BloodRequestStore store){this.admission=admission;this.store=store;}
 @GetMapping
 public List<RequestView> list(@RequestParam(required=false)UUID patientRef,@RequestParam(required=false)String status,
  @RequestParam(defaultValue="50")int limit,@RequestParam(defaultValue="0")int offset,@AuthenticationPrincipal Jwt jwt){
  // offset lets the screen read on past one page, so a long request list is never cut silently.
  return store.list(admission.requireAuthoritativeGrant(jwt),patientRef,status,limit,offset);
 }
 /** The products, the largest number of units and the validity of a sample of this hospital (settings, V1690), for the request forms. */
 @GetMapping("/options")
 public Options options(@AuthenticationPrincipal Jwt jwt){return store.options(admission.requireAuthoritativeGrant(jwt));}
 @PostMapping @ResponseStatus(HttpStatus.CREATED)
 public RequestView create(@RequestBody NewRequest request,@AuthenticationPrincipal Jwt jwt){
  if(request==null||request.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  return store.create(admission.requireAuthoritativeGrant(jwt),request);
 }
 /** Emergency release (V1334): a doctor signs, with a reason, that blood is given before the group and crossmatch are known. */
 @PostMapping("/{id}/emergency-release")
 public RequestView emergencyRelease(@PathVariable UUID id,@RequestBody EmergencyRelease request,@AuthenticationPrincipal Jwt jwt){
  return store.emergencyRelease(admission.requireAuthoritativeGrant(jwt),id,request);
 }
 /** The review afterwards, by another person than the signer. */
 @PostMapping("/{id}/emergency-review")
 public RequestView emergencyReview(@PathVariable UUID id,@RequestBody EmergencyReview request,@AuthenticationPrincipal Jwt jwt){
  return store.emergencyReview(admission.requireAuthoritativeGrant(jwt),id,request);
 }
 @PostMapping("/{id}/decision")
 public RequestView decide(@PathVariable UUID id,@RequestBody Decision request,@AuthenticationPrincipal Jwt jwt){
  return store.decide(admission.requireAuthoritativeGrant(jwt),id,request);
 }
}
