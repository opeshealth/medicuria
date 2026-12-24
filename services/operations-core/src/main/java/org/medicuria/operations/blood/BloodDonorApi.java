package org.medicuria.operations.blood;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.api.WorkforceGrantAdmission;

/**
 * Blood donors and collection (M15), called by the blood bank screens. Contract: contracts/openapi/medicuria-operations-m15-blood-donors-v1.yaml.
 * Every call is admitted against the caller's current grant; the rights and the rules are in {@link BloodDonorStore}.
 */
@RestController
@RequestMapping("/api/v1/operations/M15/donors")
public final class BloodDonorApi {
 private final WorkforceGrantAdmission admission;
 private final BloodDonorStore store;
 public BloodDonorApi(WorkforceGrantAdmission admission,BloodDonorStore store){this.admission=admission;this.store=store;}
 @GetMapping
 public List<BloodDonorStore.DonorView> list(@RequestParam(required=false)String status,@RequestParam(defaultValue="100")int limit,
  @RequestParam(defaultValue="false")boolean awaitingIntake,@RequestParam(defaultValue="0")int offset,@AuthenticationPrincipal Jwt jwt){
  // offset lets the screen read on past one page, so a long donor list is never cut silently.
  return store.list(admission.requireAuthoritativeGrant(jwt),status,limit,awaitingIntake,offset);
 }
 @PostMapping @ResponseStatus(HttpStatus.CREATED)
 public BloodDonorStore.DonorView register(@RequestBody BloodDonorStore.NewDonor r,@AuthenticationPrincipal Jwt jwt){
  return store.register(admission.requireAuthoritativeGrant(jwt),r);
 }
 /** Correct details (V780): append-only, with a reason. */
 @PostMapping("/{id}/corrections")
 public BloodDonorStore.DonorView correct(@PathVariable UUID id,@RequestBody BloodDonorStore.Correction c,@AuthenticationPrincipal Jwt jwt){
  return store.correct(admission.requireAuthoritativeGrant(jwt),id,c);
 }
 @PostMapping("/{id}/step")
 public BloodDonorStore.DonorView step(@PathVariable UUID id,@RequestBody BloodDonorStore.Step s,@AuthenticationPrincipal Jwt jwt){
  return store.step(admission.requireAuthoritativeGrant(jwt),id,s);
 }
}
