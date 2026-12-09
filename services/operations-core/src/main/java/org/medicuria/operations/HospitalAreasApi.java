package org.medicuria.operations;

import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/**
 * M29 hospital areas. Cell and facility come from the verified token, never from the request.
 *   GET  /api/v1/operations/M29/hospital-areas            active areas, for any signed-in member of the facility (FacilityMembership)
 *   GET  /api/v1/operations/M29/hospital-areas/settings   every area and the version, m29:read (workforce grant)
 *   POST /api/v1/operations/M29/hospital-areas            {areas,expectedVersion,reason,commandId}, m29:settings_manage (workforce grant)
 */
@RestController
@RequestMapping("/api/v1/operations/M29/hospital-areas")
public final class HospitalAreasApi {
 private final WorkforceAdmission admission;private final HospitalAreas areas;
 public HospitalAreasApi(WorkforceAdmission admission,HospitalAreas areas){this.admission=admission;this.areas=areas;}
 @GetMapping
 public ResponseEntity<Map<String,Object>> display(@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(areas.display(FacilityMembership.fromVerifiedJwt(jwt)));
 }
 @GetMapping("/settings")
 public ResponseEntity<Map<String,Object>> settings(@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(areas.admin(admission.requireAuthoritativeGrant(jwt)));
 }
 @PostMapping
 public Map<String,Object> change(@RequestBody HospitalAreas.Change body,@AuthenticationPrincipal Jwt jwt){
  return areas.change(admission.requireAuthoritativeGrant(jwt),body);
 }
}
