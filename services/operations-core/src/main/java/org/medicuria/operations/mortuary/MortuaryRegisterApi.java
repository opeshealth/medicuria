package org.medicuria.operations.mortuary;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.api.WorkforceGrantAdmission;

/** The drawn mortuary registers (M27, V940). Contract: contracts/openapi/medicuria-m27-mortuary-registers-v1.yaml. */
@RestController
@RequestMapping("/api/v1/operations/M27/registers")
public final class MortuaryRegisterApi {
 private final WorkforceGrantAdmission admission;
 private final MortuaryRegisterStore store;
 public MortuaryRegisterApi(WorkforceGrantAdmission admission,MortuaryRegisterStore store){this.admission=admission;this.store=store;}
 @GetMapping
 public List<MortuaryRegisterStore.RecordView> list(@RequestParam(required=false)String kind,@RequestParam(defaultValue="100")int limit,@AuthenticationPrincipal Jwt jwt){
  return store.list(admission.requireAuthoritativeGrant(jwt),kind,limit);
 }
 @GetMapping("/{id}")
 public MortuaryRegisterStore.RecordView one(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){
  return store.get(admission.requireAuthoritativeGrant(jwt),id);
 }
 @GetMapping("/{id}/history")
 public List<MortuaryRegisterStore.EventView> history(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){
  return store.history(admission.requireAuthoritativeGrant(jwt),id);
 }
 @PostMapping @ResponseStatus(HttpStatus.CREATED)
 public MortuaryRegisterStore.RecordView create(@RequestBody MortuaryRegisterStore.NewRecord r,@AuthenticationPrincipal Jwt jwt){
  return store.create(admission.requireAuthoritativeGrant(jwt),r);
 }
 @PostMapping("/{id}/step")
 public MortuaryRegisterStore.RecordView step(@PathVariable UUID id,@RequestBody MortuaryRegisterStore.Step s,@AuthenticationPrincipal Jwt jwt){
  return store.step(admission.requireAuthoritativeGrant(jwt),id,s);
 }
}
