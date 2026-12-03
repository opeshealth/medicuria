package org.medicuria.operations;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** Read-only M29 effective-dating query. Cell/facility come from the verified grant, never the request. */
@RestController
@RequestMapping("/api/v1/operations/M29")
public final class M29InForceApi {
 private final WorkforceAdmission admission;
 private final M29InForceService service;
 private final M29HierarchyService hierarchy;
 public M29InForceApi(WorkforceAdmission admission,M29InForceService service,M29HierarchyService hierarchy){
  this.admission=admission;this.service=service;this.hierarchy=hierarchy;
 }
 @GetMapping("/hierarchy")
 public M29HierarchyService.Hierarchy hierarchy(@AuthenticationPrincipal Jwt jwt){
  return hierarchy.hierarchy(admission.requireAuthoritativeGrant(jwt));
 }
 @GetMapping("/items/{itemId}/impact")
 public M29HierarchyService.Impact impact(@PathVariable java.util.UUID itemId,@AuthenticationPrincipal Jwt jwt){
  return hierarchy.impact(admission.requireAuthoritativeGrant(jwt),itemId);
 }
 @GetMapping("/publications/in-force")
 public M29InForceService.Page inForce(@RequestParam(required=false)String at,
  @RequestParam(required=false)String key,@RequestParam(required=false)String afterKey,
  @RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt jwt){
  return service.inForce(admission.requireAuthoritativeGrant(jwt),at,key,afterKey,limit);
 }
}
