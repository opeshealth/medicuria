package org.medicuria.operations;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/**
 * M29 display profile: the hospital name, print identity, language, currency and date display that every screen and printout shows.
 * Read only. Any signed-in member of the facility may read it (FacilityMembership): no module permission is needed.
 * Cell and facility come from the verified token, never from the request. Who changed the profile, when, and its version are not
 * given here: they stay on FacilityProfileApi, behind the workforce grant.
 */
@RestController
@RequestMapping("/api/v1/operations/M29")
public final class FacilityDisplayApi {
 private final FacilityProfileService service;
 private final FacilityZones zones=FacilityZones.from(System.getenv(),"MEDICURIA_OPERATIONS_","",java.time.Clock.systemUTC());
 /** The saved display values with the live M02 time zone. Null time zone while M02 is not connected or cannot be read. */
 public record Display(boolean configured,FacilityProfileService.Values values,String timeZone){}
 public FacilityDisplayApi(FacilityProfileService service){this.service=service;}
 @GetMapping("/facility-profile/display")
 public ResponseEntity<Display> display(@AuthenticationPrincipal Jwt jwt){
  var member=FacilityMembership.fromVerifiedJwt(jwt);var p=service.current(member);
  return ResponseEntity.ok().header("Cache-Control","no-store").body(new Display(p.configured(),p.values(),zones.read(member.cell(),member.facility()).map(Object::toString).orElse(null)));
 }
}
