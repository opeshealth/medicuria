package org.medicuria.referrals;
import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.referrals.ReferralApplication.*;
import static org.medicuria.referrals.ReferralStore.*;

/**
 * Addresses of the referral service. It only reads the request; rights and rules are in the store.
 */
@RestController @RequestMapping("/api/v1/referrals")
public class ReferralApi{
 private final ReferralStore store;private final Clock clock;
 public ReferralApi(ReferralStore store,Clock clock){this.store=store;this.clock=clock;}
 private Actor a(Jwt jwt){return actor(jwt,clock.instant());}
 /** Who a browser's change belongs to: sent with a read, and asked back with the change. */
 static String commandScope(Actor actor){
  return sha("m16/v1|"+actor.cell()+"|"+actor.facility()+"|"+actor.id());
 }
 @ModelAttribute
 public void verifyBrowserCommandScope(@AuthenticationPrincipal Jwt jwt,
     @RequestHeader(value="X-Referral-Scope",required=false)String expected){
  if(expected!=null&&!commandScope(a(jwt)).equals(expected))throw new Problem("grant_denied");
 }
 private static UUID key(String text){
  try{return UUID.fromString(Objects.requireNonNull(text));}
  catch(IllegalArgumentException|NullPointerException e){throw new Problem("idempotency_key_required");}
 }
 private static ResponseEntity<Object> reply(Reply r){
  return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());
 }
 @GetMapping
 public ResponseEntity<List<Map<String,Object>>> list(@AuthenticationPrincipal Jwt jwt,
     @RequestParam(defaultValue="25")int limit,@RequestParam(required=false)String status){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.list(a(jwt),limit,status));
 }
 /** 19 Dec: the caller's own referral count for a period (My reports). */
 @GetMapping("/my-totals")
 public ResponseEntity<Map<String,Object>> myTotals(@AuthenticationPrincipal Jwt jwt,@RequestParam String from,@RequestParam String to){
  java.time.Instant f,t;
  try{f=java.time.Instant.parse(from);t=java.time.Instant.parse(to);}catch(java.time.format.DateTimeParseException e){throw new Problem("invalid_period");}
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.myTotals(a(jwt),f,t));
 }
 @GetMapping("/page")
 public ResponseEntity<Map<String,Object>> page(@AuthenticationPrincipal Jwt jwt,
     @RequestParam(defaultValue="25")int limit,@RequestParam(required=false)String after,@RequestParam(required=false)String status,
     @RequestParam(required=false)String patient){
  Actor actor=a(jwt);
  return ResponseEntity.ok().header("Cache-Control","no-store").header("X-Referral-Scope",commandScope(actor))
   .body(store.page(actor,limit,after,status,patient));
 }
 @PostMapping("/commands/{commandId}/reconcile")
 public ResponseEntity<Map<String,String>> reconcile(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID commandId,
     @RequestHeader("Idempotency-Key")String requestKey){
  if(!commandId.equals(key(requestKey)))throw new Problem("idempotency_key_required");
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.reconcileCommand(a(jwt),commandId));
 }
 @GetMapping("/{id}")
 public ResponseEntity<Map<String,Object>> detail(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.detail(a(jwt),id));
 }
 @GetMapping("/{id}/history")
 public ResponseEntity<List<Map<String,Object>>> history(@AuthenticationPrincipal Jwt jwt,
     @PathVariable UUID id,@RequestParam(defaultValue="25")int limit){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.transitions(a(jwt),id,limit));
 }
 @PostMapping
 public ResponseEntity<Object> create(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,
   @RequestBody Request req){
  return reply(store.create(a(jwt),key(key),req));
 }
 @PostMapping("/{id}/links")
 public ResponseEntity<Object> link(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody LinkRequest req){
  return reply(store.link(a(jwt),key(key),id,req));
 }
 @GetMapping("/{id}/links")
 public ResponseEntity<Map<String,Object>> links(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.links(a(jwt),id));
 }
 @PostMapping("/{id}/escalations")
 public ResponseEntity<Object> escalate(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody EscalationRequest req){
  return reply(store.escalate(a(jwt),key(key),id,req));
 }
 @GetMapping("/{id}/escalations")
 public ResponseEntity<List<Map<String,Object>>> escalations(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.escalations(a(jwt),id));
 }
 /** V563: what the two hospitals told each other about this referral (receipt, question, answer, reminder). */
 @PostMapping("/{id}/notices")
 public ResponseEntity<Object> notice(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody NoticeRequest req){
  return reply(store.notice(a(jwt),key(key),id,req));
 }
 @GetMapping("/{id}/notices")
 public ResponseEntity<List<Map<String,Object>>> notices(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.notices(a(jwt),id));
 }
 @PostMapping("/escalations/{escalationId}/acknowledge")
 public ResponseEntity<Object> acknowledge(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID escalationId,
   @RequestHeader(value="Idempotency-Key",required=false)String key){
  return reply(store.acknowledgeEscalation(a(jwt),key(key),escalationId));
 }
 @PostMapping("/{id}/{action}")
 public ResponseEntity<Object> action(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@PathVariable String action,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Action payload){
  return reply(store.act(a(jwt),key(key),id,action,payload));
 }
}
