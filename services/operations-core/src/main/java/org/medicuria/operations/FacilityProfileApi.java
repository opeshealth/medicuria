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
 private final FacilityZones zones=FacilityZones.from(System.getenv(),"MEDICURIA_OPERATIONS_","",java.time.Clock.systemUTC());
 /** The saved profile with the live M02 time zone, which is never stored here. Null while M02 is not connected or cannot be read. */
 public record View(boolean configured,long version,FacilityProfileService.Values values,String changedBy,String changedAt,String timeZone){}
 public FacilityProfileApi(WorkforceAdmission admission,FacilityProfileService service){this.admission=admission;this.service=service;}
 @GetMapping("/facility-profile")
 public ResponseEntity<View> current(@AuthenticationPrincipal Jwt jwt){
  var actor=admission.requireAuthoritativeGrant(jwt);var p=service.current(actor);
  return ResponseEntity.ok().header("Cache-Control","no-store").body(new View(p.configured(),p.version(),p.values(),p.changedBy(),p.changedAt(),zones.read(actor.cell(),actor.facility()).map(Object::toString).orElse(null)));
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
