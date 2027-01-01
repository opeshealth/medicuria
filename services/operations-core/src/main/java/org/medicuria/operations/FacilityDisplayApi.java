package org.medicuria.operations;

import org.springframework.beans.factory.annotation.Value;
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
 private final FacilityZones zones;
 private final FacilitySettings settings;
 /** The saved display values with the hospital time zone: M02's setting when M02 is connected, else the install default (medicuria.ops.facility-zone),
  * the same rule as billing and stores. Null only when no default is installed, or while a connected M02 was never read.
  * pausedFormHours: how long the staff phone keeps a paused form (setting paused_form_hours).
  * phoneCountryCode: the dialling code a phone field starts with (setting phone_country_code). */
 public record Display(boolean configured,FacilityProfileService.Values values,String timeZone,int pausedFormHours,String phoneCountryCode){}
 public FacilityDisplayApi(FacilityProfileService service,FacilitySettings settings,@Value("${medicuria.ops.facility-zone:}") String facilityZone){
  this.service=service;this.settings=settings;this.zones=FacilityZones.operations(facilityZone);
 }
 @GetMapping("/facility-profile/display")
 public ResponseEntity<Display> display(@AuthenticationPrincipal Jwt jwt){
  var member=FacilityMembership.fromVerifiedJwt(jwt);var p=service.current(member);
  return ResponseEntity.ok().header("Cache-Control","no-store").body(new Display(p.configured(),p.values(),zones.read(member.cell(),member.facility()).map(Object::toString).orElse(null),settings.pausedFormHours(member),settings.phoneCountryCode(member)));
 }
}
