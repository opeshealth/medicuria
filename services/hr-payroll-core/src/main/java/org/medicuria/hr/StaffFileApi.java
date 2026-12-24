package org.medicuria.hr;

import java.time.Clock;
import java.util.*;
import org.medicuria.hr.domain.Domain.Actor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** The pay part of a staff file, the identity shown when an account is prepared, and the latest activity of human resources. Contract: tools/gen_m24_openapi_extra.yaml (contracts/openapi/medicuria-m24-hr-v1.yaml). */
@RestController
@RequestMapping("/api/v1/hr")
public class StaffFileApi {
 private final StaffFileReads reads;private final Clock clock;
 public StaffFileApi(StaffFileReads reads,Clock clock){this.reads=reads;this.clock=clock;}
 private Actor actor(Jwt j){return Platform.actorFrom(j,clock.instant());}
 private static ResponseEntity<Map<String,Object>> ok(Map<String,Object> b){return ResponseEntity.ok().header("Cache-Control","no-store").body(b);}

 @GetMapping("/staff/{id}/pay-file") public ResponseEntity<Map<String,Object>> payFile(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(reads.payFile(actor(j),id));}
 @GetMapping("/staff/{id}/onboarding-identity") public ResponseEntity<Map<String,Object>> onboardingIdentity(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(reads.onboardingIdentity(actor(j),id));}
 @GetMapping("/activity") public ResponseEntity<Map<String,Object>> activity(@RequestParam(defaultValue="5")int size,@AuthenticationPrincipal Jwt j){return ok(reads.activity(actor(j),size));}
}
