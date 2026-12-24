package org.medicuria.privacy;

import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.privacy.Rules.*;

/** Consent for care: record it, read one patient's state, and the facility settings (contract: medicuria-m32-privacy-v1.yaml, /care-consents). */
@RestController
@RequestMapping("/api/v1/privacy/care-consents")
public class CareConsentApi {
 private final CareConsents consents;private final Clock clock;
 public CareConsentApi(CareConsents consents,Clock clock){this.consents=consents;this.clock=clock;}
 private Actor actor(Jwt jwt){return PrivacyPlatform.actor(jwt,clock.instant());}
 private static UUID key(String header){
  try{return UUID.fromString(Objects.requireNonNull(header));}
  catch(IllegalArgumentException|NullPointerException e){throw new Problem("idempotency_key_required");}
 }
 private static ResponseEntity<Object> answer(int status,Object body){return ResponseEntity.status(status).header("Cache-Control","no-store").body(body);}
 @GetMapping
 public ResponseEntity<Object> state(@AuthenticationPrincipal Jwt jwt,@RequestParam UUID subjectRef){
  return answer(200,consents.stateOf(actor(jwt),subjectRef));
 }
 @PostMapping
 public ResponseEntity<Object> record(@AuthenticationPrincipal Jwt jwt,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody CareConsents.Statement said){
  var r=consents.record(actor(jwt),key(key),said);return answer(r.status(),r.body());
 }
 @GetMapping("/settings")
 public ResponseEntity<Object> setting(@AuthenticationPrincipal Jwt jwt){return answer(200,consents.setting(actor(jwt)));}
 @PostMapping("/settings")
 public ResponseEntity<Object> saveSetting(@AuthenticationPrincipal Jwt jwt,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody CareConsents.Setting change){
  var r=consents.saveSetting(actor(jwt),key(key),change);return answer(r.status(),r.body());
 }
}
