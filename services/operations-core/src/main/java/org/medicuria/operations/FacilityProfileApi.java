package org.medicuria.operations;

import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** M29 shared facility profile. Cell and facility come from the verified grant, never from the request. */
@RestController
@RequestMapping("/api/v1/operations/M29")
public final class FacilityProfileApi {
 private final WorkforceAdmission admission;
 private final FacilityProfileService service;
 public FacilityProfileApi(WorkforceAdmission admission,FacilityProfileService service){this.admission=admission;this.service=service;}
 @GetMapping("/facility-profile")
 public ResponseEntity<FacilityProfileService.Profile> current(@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(service.current(admission.requireAuthoritativeGrant(jwt)));
 }
 @GetMapping("/facility-profile/history")
 public List<FacilityProfileService.Change> history(@RequestParam(defaultValue="20")int limit,@AuthenticationPrincipal Jwt jwt){
  return service.history(admission.requireAuthoritativeGrant(jwt),limit);
 }
 @PutMapping("/facility-profile")
 public FacilityProfileService.Profile change(@RequestBody FacilityProfileService.ChangeRequest request,@AuthenticationPrincipal Jwt jwt){
  return service.change(admission.requireAuthoritativeGrant(jwt),request);
 }
}
