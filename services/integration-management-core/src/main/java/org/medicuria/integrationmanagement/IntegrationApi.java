package org.medicuria.integrationmanagement;

import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.integrationmanagement.IntegrationApplication.*;
import static org.medicuria.integrationmanagement.IntegrationStore.*;

/**
 * Addresses of the integration service. It only reads the request; rights and rules are in the store.
 */
@RestController
@RequestMapping("/api/v1/integrations")
public class IntegrationApi{
 private final IntegrationStore store;private final Clock clock;
 public IntegrationApi(IntegrationStore store,Clock clock){this.store=store;this.clock=clock;}
 private Actor a(Jwt jwt){return actor(jwt,clock.instant());}
 private UUID key(String text){
  try{return UUID.fromString(Objects.requireNonNull(text));}
  catch(IllegalArgumentException|NullPointerException e){throw new Problem("idempotency_key_required");}
 }
 private static ResponseEntity<Object> reply(Reply result){
  return ResponseEntity.status(result.status()).header("Cache-Control","no-store").body(result.body());
 }
 @GetMapping("/{collection}")
 public ResponseEntity<List<Map<String,Object>>> list(@AuthenticationPrincipal Jwt jwt,
  @PathVariable String collection,@RequestParam(defaultValue="25")int limit){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.list(a(jwt),collection,limit));
 }
 @GetMapping("/facility-settings")
 public ResponseEntity<Map<String,Object>> settings(@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.settings(a(jwt)));
 }
 @org.springframework.beans.factory.annotation.Autowired private SettingHistory settingHistory;
 /** Who changed which setting, from which value to which, and why; newest first. */
 @GetMapping("/facility-settings/history")
 public ResponseEntity<Map<String,Object>> settingsHistory(@AuthenticationPrincipal Jwt jwt,@RequestParam(required=false)Instant from,@RequestParam(required=false)Instant to,
  @RequestParam(required=false)UUID staff,@RequestParam(defaultValue="0")int offset,@RequestParam(defaultValue="50")int limit){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(settingHistory.list(a(jwt),from,to,staff,offset,limit));
 }
 @PostMapping("/facility-settings/{settingKey}")
 public ResponseEntity<Object> changeSetting(@AuthenticationPrincipal Jwt jwt,@PathVariable String settingKey,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody SettingChange req){
  return reply(store.changeSetting(a(jwt),key(key),settingKey,req));
 }
 @PostMapping("/partners")
 public ResponseEntity<Object> partner(@AuthenticationPrincipal Jwt jwt,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Partner req){
  return reply(store.partner(a(jwt),key(key),req));
 }
 @PostMapping("/partners/{id}/{action}")
 public ResponseEntity<Object> partnerAction(@AuthenticationPrincipal Jwt jwt,
  @PathVariable UUID id,@PathVariable String action,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Version req){
  return reply(store.partnerAction(a(jwt),key(key),id,action,req));
 }
 @PostMapping("/api_products")
 public ResponseEntity<Object> product(@AuthenticationPrincipal Jwt jwt,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ApiProduct req){
  return reply(store.product(a(jwt),key(key),req));
 }
 @PostMapping("/api_products/{id}/publish")
 public ResponseEntity<Object> publish(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Version req){
  return reply(store.publish(a(jwt),key(key),id,req));
 }
 @PostMapping("/developer_apps")
 public ResponseEntity<Object> application(@AuthenticationPrincipal Jwt jwt,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody DeveloperApp req){
  return reply(store.application(a(jwt),key(key),req));
 }
 /** Drawing 15 Renew secret (V403): a new credential reference and generation; the previous one is revoked. */
 @PostMapping("/developer_apps/{id}/credentials")
 public ResponseEntity<Object> rotateCredential(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody IntegrationStore.CredentialRotation req){
  return reply(store.rotateCredential(a(jwt),key(key),id,req));
 }
 @PostMapping("/developer_apps/{id}/{action}")
 public ResponseEntity<Object> appAction(@AuthenticationPrincipal Jwt jwt,
  @PathVariable UUID id,@PathVariable String action,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Version req){
  return reply(store.appAction(a(jwt),key(key),id,action,req));
 }
 @PostMapping("/mapping_versions")
 public ResponseEntity<Object> mapping(@AuthenticationPrincipal Jwt jwt,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody IntegrationStore.Mapping req){
  return reply(store.mapping(a(jwt),key(key),req));
 }
 @PostMapping("/mapping_versions/{id}/{action}")
 public ResponseEntity<Object> mappingAction(@AuthenticationPrincipal Jwt jwt,
  @PathVariable UUID id,@PathVariable String action,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Version req){
  return reply(store.mappingAction(a(jwt),key(key),id,action,req));
 }
 @PostMapping("/messages/ingest")
 public ResponseEntity<Object> ingest(@AuthenticationPrincipal Jwt jwt,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Ingest req){
  return reply(store.ingest(a(jwt),key(key),req));
 }
 @PostMapping("/messages/{id}/review")
 public ResponseEntity<Object> reviewMessage(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Version req){
  return reply(store.reviewMessage(a(jwt),key(key),id,req));
 }
 @PostMapping("/replay_requests")
 public ResponseEntity<Object> replay(@AuthenticationPrincipal Jwt jwt,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Replay req){
  return reply(store.replay(a(jwt),key(key),req));
 }
 @PostMapping("/replay_requests/{id}/review")
 public ResponseEntity<Object> reviewReplay(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Decision req){
  return reply(store.reviewReplay(a(jwt),key(key),id,req));
 }
 @PostMapping("/event_types")
 public ResponseEntity<Object> eventType(@AuthenticationPrincipal Jwt jwt,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody EventType req){
  return reply(store.eventType(a(jwt),key(key),req));
 }
 @PostMapping("/event_types/{id}/{action}")
 public ResponseEntity<Object> eventTypeAction(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
  @PathVariable String action,@RequestHeader(value="Idempotency-Key",required=false)String key,
  @RequestBody Version req){
  return reply(store.eventTypeAction(a(jwt),key(key),id,action,req));
 }
 @PostMapping("/deliveries/dispatch")
 public ResponseEntity<Object> dispatch(@AuthenticationPrincipal Jwt jwt,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Dispatch req){
  return reply(store.dispatch(a(jwt),key(key),req));
 }
 @PostMapping("/deliveries/schedule")
 public ResponseEntity<Object> schedule(@AuthenticationPrincipal Jwt jwt,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ScheduleRequest req){
  return reply(store.schedule(a(jwt),key(key),req));
 }
 /** Explicit worker tick: leases due schedules, calls adapters, records fenced results. */
 @PostMapping("/deliveries/run-due")
 public ResponseEntity<Object> runDue(@AuthenticationPrincipal Jwt jwt,@RequestBody(required=false) RunRequest req){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.runDue(a(jwt),req));
 }
 @PostMapping("/dead_letters/{id}/resolve")
 public ResponseEntity<Object> resolveDeadLetter(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody DeadLetterDecision req){
  return reply(store.resolveDeadLetter(a(jwt),key(key),id,req));
 }
}
