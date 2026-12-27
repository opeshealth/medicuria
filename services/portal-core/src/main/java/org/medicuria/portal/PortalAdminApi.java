package org.medicuria.portal;

import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.portal.Rules.*;

/** Portal settings with a two-person change, and the installer step log.
 * Contract: contracts/openapi/medicuria-m18-portal-admin-v1.yaml. */
@RestController
@RequestMapping("/api/v1/portal/admin")
public class PortalAdminApi {
 private final PortalAdminStore store;private final Clock clock;
 public PortalAdminApi(PortalAdminStore store,Clock clock){this.store=store;this.clock=clock;}
 private Actor actor(Jwt jwt){return PortalPlatform.actor(jwt,clock.instant());}
 private static UUID key(String header){
  try{return UUID.fromString(Objects.requireNonNull(header));}
  catch(IllegalArgumentException|NullPointerException e){throw new Problem("idempotency_key_required");}
 }
 private static ResponseEntity<Object> reply(PortalStore.Reply r){
  return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());
 }
 @GetMapping("/settings") public ResponseEntity<List<Map<String,Object>>> settings(@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.settings(actor(jwt)));}
 @org.springframework.beans.factory.annotation.Autowired private SettingHistory settingHistory;
 /** Who asked for, approved or declined which setting, from which value to which, and why; newest first. */
 @GetMapping("/settings/history") public ResponseEntity<Map<String,Object>> settingsHistory(@AuthenticationPrincipal Jwt jwt,@RequestParam(required=false)Instant from,@RequestParam(required=false)Instant to,
  @RequestParam(required=false)UUID staff,@RequestParam(defaultValue="0")int offset,@RequestParam(defaultValue="50")int limit){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(settingHistory.list(actor(jwt),from,to,staff,offset,limit));}
 @PostMapping("/settings/changes") public ResponseEntity<Object> request(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody PortalAdminStore.ChangeRequest body){
  return reply(store.requestChange(actor(jwt),key(key),body));}
 @PostMapping("/settings/changes/{id}/approve") public ResponseEntity<Object> approve(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody PortalAdminStore.Decision body){
  return reply(store.approve(actor(jwt),key(key),id,body));}
 @PostMapping("/settings/changes/{id}/reject") public ResponseEntity<Object> reject(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody PortalAdminStore.Decision body){
  return reply(store.reject(actor(jwt),key(key),id,body));}
 @GetMapping("/installer-steps") public ResponseEntity<List<Map<String,Object>>> steps(@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.steps(actor(jwt)));}
 @PostMapping("/installer-steps") public ResponseEntity<Object> record(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody PortalAdminStore.StepRecord body){
  return reply(store.recordStep(actor(jwt),key(key),body));}
}
