package org.medicuria.privacy;

import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.privacy.Rules.*;

/**
 * Addresses for consent, disclosures and legal holds. Every change needs an idempotency key, so a retry is not recorded twice.
 */
@RestController
@RequestMapping("/api/v1/privacy")
public class PrivacyApi {
 private final PrivacyStore store;private final Clock clock;
 public PrivacyApi(PrivacyStore store,Clock clock){this.store=store;this.clock=clock;}
 private Actor actor(Jwt jwt){return PrivacyPlatform.actor(jwt,clock.instant());}
 private static UUID key(String header){
  try{return UUID.fromString(Objects.requireNonNull(header));}
  catch(IllegalArgumentException|NullPointerException e){throw new Problem("idempotency_key_required");}
 }
 private static ResponseEntity<Object> reply(PrivacyStore.Reply r){
  return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());
 }
 private static <T> ResponseEntity<T> ok(T body){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(body);
 }
 @GetMapping("/directives")
 public ResponseEntity<List<Map<String,Object>>> directives(@AuthenticationPrincipal Jwt jwt,
       @RequestParam(defaultValue="25")int limit,
       @RequestParam(defaultValue="0")int offset,@RequestParam(required=false)String status,
       // Optional patient filter: only this subject's directives, filtered in SQL (no browser-side filtering).
       @RequestParam(required=false)java.util.UUID subjectRef){
  return ok(store.directivesForSubject(actor(jwt),subjectRef,limit,offset,status));
 }
 @PostMapping("/directives")
 public ResponseEntity<Object> newDirective(@AuthenticationPrincipal Jwt jwt,
       @RequestHeader(value="Idempotency-Key",required=false)String key,
       @RequestBody Directive request){
  return reply(store.create(actor(jwt),key(key),request));
 }
 @PostMapping("/directives/expire-due")
 public ResponseEntity<Object> expireDue(@AuthenticationPrincipal Jwt jwt,
       @RequestHeader(value="Idempotency-Key",required=false)String key){
  return reply(store.expireDue(actor(jwt),key(key)));
 }
 @PostMapping("/directives/{id}/verify")
 public ResponseEntity<Object> verify(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
       @RequestHeader(value="Idempotency-Key",required=false)String key,
       @RequestBody Verification req){
  return reply(store.verify(actor(jwt),key(key),id,req));
 }
 @PostMapping("/directives/{id}/activate")
 public ResponseEntity<Object> activate(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
       @RequestHeader(value="Idempotency-Key",required=false)String key,
       @RequestBody Version req){
  return reply(store.activate(actor(jwt),key(key),id,req));
 }
 @PostMapping("/directives/{id}/revoke")
 public ResponseEntity<Object> revoke(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
       @RequestHeader(value="Idempotency-Key",required=false)String key,
       @RequestBody Version req){
  return reply(store.revoke(actor(jwt),key(key),id,req));
 }
 @GetMapping("/authorization/evaluate")
 public ResponseEntity<Map<String,Object>> evaluate(@AuthenticationPrincipal Jwt jwt,
       @RequestParam UUID subject,@RequestParam String purpose,
       @RequestParam String recipient,@RequestParam String operation){
  return ok(store.evaluate(actor(jwt),subject,purpose,recipient,operation));
 }
 @GetMapping("/disclosures")
 public ResponseEntity<List<Map<String,Object>>> disclosures(@AuthenticationPrincipal Jwt jwt,
       @RequestParam(defaultValue="25")int limit,
       @RequestParam(defaultValue="0")int offset,@RequestParam(required=false)String status){
  return ok(store.listing(actor(jwt),"disclosures",limit,offset,status));
 }
 @PostMapping("/disclosures")
 public ResponseEntity<Object> disclosure(@AuthenticationPrincipal Jwt jwt,
       @RequestHeader(value="Idempotency-Key",required=false)String key,
       @RequestBody Disclosure req){
  return reply(store.requestDisclosure(actor(jwt),key(key),req));
 }
 @PostMapping("/disclosures/{id}/review")
 public ResponseEntity<Object> review(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
       @RequestHeader(value="Idempotency-Key",required=false)String key,
       @RequestBody Decision req){
  return reply(store.reviewDisclosure(actor(jwt),key(key),id,req));
 }
 @GetMapping("/cases")
 public ResponseEntity<List<Map<String,Object>>> cases(@AuthenticationPrincipal Jwt jwt,
       @RequestParam(defaultValue="25")int limit,
       @RequestParam(defaultValue="0")int offset,@RequestParam(required=false)String status){
  return ok(store.listing(actor(jwt),"privacy_cases",limit,offset,status));
 }
 @PostMapping("/cases")
 public ResponseEntity<Object> privacyCase(@AuthenticationPrincipal Jwt jwt,
       @RequestHeader(value="Idempotency-Key",required=false)String key,
       @RequestBody PrivacyCase req){
  return reply(store.openCase(actor(jwt),key(key),req));
 }
 @GetMapping("/disclosure-accounting")
 public ResponseEntity<Map<String,Object>> accounting(@AuthenticationPrincipal Jwt jwt,
       @RequestParam UUID subject,@RequestParam(defaultValue="25")int limit,
       @RequestParam(defaultValue="0")int offset){
  return ok(store.disclosureAccounting(actor(jwt),subject,limit,offset));
 }
 @GetMapping("/retention-policies")
 public ResponseEntity<List<Map<String,Object>>> policies(@AuthenticationPrincipal Jwt jwt,@RequestParam(defaultValue="25")int limit,
       @RequestParam(defaultValue="0")int offset,@RequestParam(required=false)String status){
  return ok(store.listing(actor(jwt),"retention_policies",limit,offset,status));
 }
 @PostMapping("/retention-policies")
 public ResponseEntity<Object> newPolicy(@AuthenticationPrincipal Jwt jwt,
       @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody RetentionPolicy req){
  return reply(store.createPolicy(actor(jwt),key(key),req));
 }
 /** The usual periods, as drafts for another person to check. */
 @PostMapping("/retention-policies/usual")
 public ResponseEntity<Object> usualPolicies(@AuthenticationPrincipal Jwt jwt,@RequestHeader(value="Idempotency-Key",required=false)String key){
  return reply(store.proposeUsualPolicies(actor(jwt),key(key)));
 }
 @PostMapping("/retention-policies/{id}/activate")
 public ResponseEntity<Object> activatePolicy(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
       @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Version req){
  return reply(store.activatePolicy(actor(jwt),key(key),id,req));
 }
 @PostMapping("/retention-policies/{id}/retire")
 public ResponseEntity<Object> retirePolicy(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
       @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Version req){
  return reply(store.retirePolicy(actor(jwt),key(key),id,req));
 }
 @GetMapping("/legal-holds")
 public ResponseEntity<List<Map<String,Object>>> holds(@AuthenticationPrincipal Jwt jwt,@RequestParam(defaultValue="25")int limit,
       @RequestParam(defaultValue="0")int offset,@RequestParam(required=false)String status){
  return ok(store.listing(actor(jwt),"legal_holds",limit,offset,status));
 }
 @PostMapping("/legal-holds")
 public ResponseEntity<Object> placeHold(@AuthenticationPrincipal Jwt jwt,
       @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody LegalHold req){
  return reply(store.placeHold(actor(jwt),key(key),req));
 }
 @PostMapping("/legal-holds/{id}/release")
 public ResponseEntity<Object> releaseHold(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
       @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Version req){
  return reply(store.releaseHold(actor(jwt),key(key),id,req));
 }
 @GetMapping("/erasure-requests")
 public ResponseEntity<List<Map<String,Object>>> erasures(@AuthenticationPrincipal Jwt jwt,@RequestParam(defaultValue="25")int limit,
       @RequestParam(defaultValue="0")int offset,@RequestParam(required=false)String status){
  return ok(store.listing(actor(jwt),"erasure_requests",limit,offset,status));
 }
 @PostMapping("/erasure-requests")
 public ResponseEntity<Object> requestErasure(@AuthenticationPrincipal Jwt jwt,
       @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ErasureRequest req){
  return reply(store.requestErasure(actor(jwt),key(key),req));
 }
 @PostMapping("/erasure-requests/{id}/review")
 public ResponseEntity<Object> reviewErasure(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
       @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Decision req){
  return reply(store.reviewErasure(actor(jwt),key(key),id,req));
 }
 @PostMapping("/erasure-requests/{id}/fulfil")
 public ResponseEntity<Object> fulfilErasure(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
       @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Fulfilment req){
  return reply(store.fulfilErasure(actor(jwt),key(key),id,req));
 }
 @GetMapping("/cases/{id}/breach")
 public ResponseEntity<List<Map<String,Object>>> breaches(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id){
  return ok(store.breaches(actor(jwt),id));
 }
 @PostMapping("/cases/{id}/breach")
 public ResponseEntity<Object> recordBreach(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
       @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Breach req){
  return reply(store.recordBreach(actor(jwt),key(key),id,req));
 }
 @PostMapping("/cases/{id}/close")
 public ResponseEntity<Object> closeCase(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
       @RequestHeader(value="Idempotency-Key",required=false)String key,
       @RequestBody Decision req){
  return reply(store.closeCase(actor(jwt),key(key),id,req));
 }
}
