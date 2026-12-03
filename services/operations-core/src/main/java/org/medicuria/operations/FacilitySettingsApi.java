package org.medicuria.operations;

import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** Facility settings of one operations module. Same verified-JWT and live workforce-grant admission as every operations API. */
@RestController
@RequestMapping("/api/v1/operations/{module}/facility-settings")
public final class FacilitySettingsApi {
 private final WorkforceAdmission admission;private final FacilitySettings settings;
 public FacilitySettingsApi(WorkforceAdmission admission,FacilitySettings settings){this.admission=admission;this.settings=settings;}
 @GetMapping
 public Map<String,Object> view(@PathVariable String module,@AuthenticationPrincipal Jwt jwt){
  return settings.view(admission.requireAuthoritativeGrant(jwt),module);
 }
 @PostMapping("/{key}")
 public Map<String,Object> change(@PathVariable String module,@PathVariable String key,@RequestBody FacilitySettings.Change body,@AuthenticationPrincipal Jwt jwt){
  return settings.change(admission.requireAuthoritativeGrant(jwt),module,key,body);
 }
}
