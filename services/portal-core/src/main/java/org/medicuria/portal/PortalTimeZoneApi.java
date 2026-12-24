package org.medicuria.portal;

import java.util.*;
import org.medicuria.portal.PatientPorts.*;
import org.medicuria.portal.Rules.Problem;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/**
 * The facility time zone for the patient screens (M18), so times show in the hospital's zone and never the browser's or a fixed one.
 * The facility comes from the verified patient session only. No patient data; read outside any transaction.
 */
@RestController
@RequestMapping("/api/v1/portal")
public class PortalTimeZoneApi {
 private final PatientSessionResolver sessions;private final FacilityZones zones;
 public PortalTimeZoneApi(PatientSessionResolver sessions,FacilityZones zones){this.sessions=sessions;this.zones=zones;}
 /** The hospital's time zone for the patient's app. "configured" is false when it cannot be known, so the app never shows a guessed hospital time. */
 @GetMapping("/me/time-zone") public ResponseEntity<Map<String,Object>> zone(@AuthenticationPrincipal Jwt jwt){
  PatientSession s;
  try{s=sessions.resolve(jwt);}
  catch(Problem p){throw p;}
  catch(RuntimeException e){throw new Problem("patient_identity_unverified");}
  if(s==null)throw new Problem("patient_identity_unverified");
  var zone=zones.read(s.cell(),s.facility());
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("configured",zone.isPresent());
  out.put("timeZone",zone.map(java.time.ZoneId::getId).orElse(null));
  return ResponseEntity.ok().header("Cache-Control","no-store").body(out);
 }
}
