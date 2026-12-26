package org.medicuria.portal;

import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.portal.Rules.*;

/** Staff-side administration and decision API. Patient self-service endpoints are deliberately absent:
 * they need the P03 patient identity contract, which this service must not invent. */
@RestController
@RequestMapping("/api/v1/portal")
public class PortalApi {
 private final PortalStore store;private final Clock clock;
 public PortalApi(PortalStore store,Clock clock){this.store=store;this.clock=clock;}
 private Actor actor(Jwt jwt){return PortalPlatform.actor(jwt,clock.instant());}
 private static UUID key(String header){
  try{return UUID.fromString(Objects.requireNonNull(header));}
  catch(IllegalArgumentException|NullPointerException e){throw new Problem("idempotency_key_required");}
 }
 private static ResponseEntity<Object> reply(PortalStore.Reply r){
  return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());
 }
 private static <T> ResponseEntity<T> ok(T body){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(body);
 }
 private ResponseEntity<List<Object>> list(Jwt jwt,String table,int limit){return ok(store.listing(actor(jwt),table,limit));}
 @GetMapping("/config") public ResponseEntity<List<Object>> config(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(defaultValue="50")int limit){return list(jwt,"config_values",limit);}
 @PostMapping("/config") public ResponseEntity<Object> configure(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ConfigValue body){
  return reply(store.configure(actor(jwt),key(key),body));}
 @GetMapping("/accounts") public ResponseEntity<List<Object>> accounts(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(defaultValue="25")int limit){return list(jwt,"accounts",limit);}
 /** Whether one person may invite, check the identity and open. */
 @GetMapping("/accounts/opening-rule") public ResponseEntity<Map<String,Object>> openingRule(@AuthenticationPrincipal Jwt jwt){
  return ok(store.openingRule(actor(jwt)));}
 @PostMapping("/accounts") public ResponseEntity<Object> invite(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Invite body){
  return reply(store.invite(actor(jwt),key(key),body));}
 @PostMapping("/accounts/{id}/verify") public ResponseEntity<Object> verifyAccount(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Verification body){
  return reply(store.verifyAccount(actor(jwt),key(key),id,body));}
 @PostMapping("/accounts/{id}/activate") public ResponseEntity<Object> activateAccount(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Version body){
  return reply(store.activateAccount(actor(jwt),key(key),id,body));}
 @PostMapping("/accounts/{id}/suspend") public ResponseEntity<Object> suspendAccount(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Reasoned body){
  return reply(store.suspendAccount(actor(jwt),key(key),id,body));}
 @PostMapping("/accounts/{id}/reinstate") public ResponseEntity<Object> reinstateAccount(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Version body){
  return reply(store.reinstateAccount(actor(jwt),key(key),id,body));}
 @PostMapping("/accounts/{id}/close") public ResponseEntity<Object> closeAccount(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Reasoned body){
  return reply(store.closeAccount(actor(jwt),key(key),id,body));}
 @GetMapping("/proxy-grants") public ResponseEntity<List<Object>> grants(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(defaultValue="25")int limit){return list(jwt,"proxy_grants",limit);}
 @PostMapping("/proxy-grants") public ResponseEntity<Object> createGrant(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ProxyDraft body){
  return reply(store.createGrant(actor(jwt),key(key),body));}
 @PostMapping("/proxy-grants/{id}/verify") public ResponseEntity<Object> verifyGrant(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Verification body){
  return reply(store.verifyGrant(actor(jwt),key(key),id,body));}
 @PostMapping("/proxy-grants/{id}/activate") public ResponseEntity<Object> activateGrant(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Version body){
  return reply(store.activateGrant(actor(jwt),key(key),id,body));}
 @PostMapping("/proxy-grants/{id}/revoke") public ResponseEntity<Object> revokeGrant(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Reasoned body){
  return reply(store.revokeGrant(actor(jwt),key(key),id,body));}
 @GetMapping("/releases") public ResponseEntity<List<Object>> releases(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(defaultValue="25")int limit){return list(jwt,"result_releases",limit);}
 @PostMapping("/releases") public ResponseEntity<Object> requestRelease(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ReleaseRequest body){
  return reply(store.requestRelease(actor(jwt),key(key),body));}
 @PostMapping("/releases/{id}/approve") public ResponseEntity<Object> approveRelease(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Version body){
  return reply(store.approveRelease(actor(jwt),key(key),id,body));}
 @PostMapping("/releases/{id}/withdraw") public ResponseEntity<Object> withdrawRelease(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Reasoned body){
  return reply(store.withdrawRelease(actor(jwt),key(key),id,body));}
 @GetMapping("/corrections") public ResponseEntity<List<Object>> corrections(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(defaultValue="25")int limit){return list(jwt,"correction_requests",limit);}
 @PostMapping("/corrections") public ResponseEntity<Object> openCorrection(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody CorrectionRequest body){
  return reply(store.openCorrection(actor(jwt),key(key),body));}
 @PostMapping("/corrections/{id}/resolve") public ResponseEntity<Object> resolveCorrection(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Resolution body){
  return reply(store.resolveCorrection(actor(jwt),key(key),id,body));}
 /** Registration tells the portal that a patient has died, or that the mark was taken back. */
 @PostMapping("/patient-deaths") public ResponseEntity<Object> deathMark(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody DeathMark body){
  return reply(store.markDeath(actor(jwt),key(key),body));}
 @GetMapping("/access/evaluate") public ResponseEntity<Map<String,Object>> evaluate(@AuthenticationPrincipal Jwt jwt,
   @RequestParam UUID account,@RequestParam UUID subject,@RequestParam String scope,
   @RequestParam(required=false)String resource){
  return ok(store.evaluate(actor(jwt),account,subject,scope,resource));}
}
