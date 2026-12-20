package org.medicuria.privacy;

import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.privacy.Rules.*;

/**
 * HTTP surface for consent follow-ups (contract: contracts/openapi/medicuria-m32-privacy-v1.yaml,
 * paths /api/v1/privacy/consent-followups...). Permissions are checked in ConsentFollowups; every
 * POST needs an Idempotency-Key UUID, like the sibling M32 commands.
 */
@RestController
@RequestMapping("/api/v1/privacy/consent-followups")
public class ConsentFollowupApi {
 private final ConsentFollowups followups;private final Clock clock;
 public ConsentFollowupApi(ConsentFollowups followups,Clock clock){this.followups=followups;this.clock=clock;}
 private Actor actor(Jwt jwt){return PrivacyPlatform.actor(jwt,clock.instant());}
 private static UUID key(String header){
  try{return UUID.fromString(Objects.requireNonNull(header));}
  catch(IllegalArgumentException|NullPointerException e){throw new Problem("idempotency_key_required");}
 }
 private static ResponseEntity<Object> reply(PrivacyStore.Reply r){
  return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());
 }
 /** Facility worklist of pending (or closed) consents. */
 @GetMapping
 public ResponseEntity<Map<String,Object>> worklist(@AuthenticationPrincipal Jwt jwt,
       @RequestParam(required=false)String status,@RequestParam(defaultValue="false")boolean overdueOnly,
       @RequestParam(required=false)UUID subjectRef,
       @RequestParam(defaultValue="25")int limit,@RequestParam(defaultValue="0")int offset){
  return ResponseEntity.ok().header("Cache-Control","no-store")
   .body(followups.worklist(actor(jwt),status,overdueOnly,subjectRef,limit,offset));
 }
 /** Record "consent pending" (Reception answered "Not possible now"). 201 new, 200 already open. */
 @PostMapping
 public ResponseEntity<Object> open(@AuthenticationPrincipal Jwt jwt,
       @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ConsentFollowups.Open req){
  return reply(followups.open(actor(jwt),key(key),req));
 }
 /** Close by hand with a reason code (consent recorded closes automatically). */
 @PostMapping("/{id}/close")
 public ResponseEntity<Object> close(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
       @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ConsentFollowups.Close req){
  return reply(followups.close(actor(jwt),key(key),id,req));
 }
 /** Facility setting m32.consentFollowup.dueHours. */
 @GetMapping("/settings")
 public ResponseEntity<Map<String,Object>> setting(@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(followups.setting(actor(jwt)));
 }
 @PostMapping("/settings")
 public ResponseEntity<Object> saveSetting(@AuthenticationPrincipal Jwt jwt,
       @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ConsentFollowups.Setting req){
  return reply(followups.saveSetting(actor(jwt),key(key),req));
 }
}
