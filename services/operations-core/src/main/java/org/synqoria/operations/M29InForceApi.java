package org.synqoria.operations;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** Read-only M29 effective-dating query. Cell/facility come from the verified grant, never the request. */
@RestController
@RequestMapping("/api/v1/operations/M29")
public final class M29InForceApi {
 private final WorkforceAdmission admission;
 private final M29InForceService service;
 public M29InForceApi(WorkforceAdmission admission,M29InForceService service){
  this.admission=admission;this.service=service;
 }
 @GetMapping("/publications/in-force")
 public M29InForceService.Page inForce(@RequestParam(required=false)String at,
  @RequestParam(required=false)String key,@RequestParam(required=false)String afterKey,
  @RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt jwt){
  return service.inForce(admission.requireAuthoritativeGrant(jwt),at,key,afterKey,limit);
 }
}
