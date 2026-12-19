package org.medicuria.operations.blood;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.api.WorkforceGrantAdmission;

/** Blood donors and collection (M15, V621). Contract: contracts/openapi/medicuria-operations-m15-blood-donors-v1.yaml. */
@RestController
@RequestMapping("/api/v1/operations/M15/donors")
public final class BloodDonorApi {
 private final WorkforceGrantAdmission admission;
 private final BloodDonorStore store;
 public BloodDonorApi(WorkforceGrantAdmission admission,BloodDonorStore store){this.admission=admission;this.store=store;}
 @GetMapping
 public List<BloodDonorStore.DonorView> list(@RequestParam(required=false)String status,@RequestParam(defaultValue="100")int limit,@AuthenticationPrincipal Jwt jwt){
  return store.list(admission.requireAuthoritativeGrant(jwt),status,limit);
 }
 @PostMapping @ResponseStatus(HttpStatus.CREATED)
 public BloodDonorStore.DonorView register(@RequestBody BloodDonorStore.NewDonor r,@AuthenticationPrincipal Jwt jwt){
  return store.register(admission.requireAuthoritativeGrant(jwt),r);
 }
 @PostMapping("/{id}/step")
 public BloodDonorStore.DonorView step(@PathVariable UUID id,@RequestBody BloodDonorStore.Step s,@AuthenticationPrincipal Jwt jwt){
  return store.step(admission.requireAuthoritativeGrant(jwt),id,s);
 }
}
