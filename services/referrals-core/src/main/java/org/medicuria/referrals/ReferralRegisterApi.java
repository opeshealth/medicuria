package org.medicuria.referrals;

import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.referrals.ReferralApplication.*;

/** Drawn referral registers (drawing 17), contract contracts/openapi/medicuria-referrals-registers-v1.yaml. Every write needs an Idempotency-Key (UUID). */
@RestController @RequestMapping("/api/v1/referrals/registers")
public class ReferralRegisterApi{
 private final ReferralRegisterStore store;private final Clock clock;
 public ReferralRegisterApi(ReferralRegisterStore store,Clock clock){this.store=store;this.clock=clock;}
 private Actor a(Jwt jwt){return actor(jwt,clock.instant());}
 private static UUID key(String text){
  try{return UUID.fromString(Objects.requireNonNull(text));}
  catch(IllegalArgumentException|NullPointerException e){throw new Problem("idempotency_key_required");}
 }
 private static <T> ResponseEntity<T> ok(T body){return ResponseEntity.ok().header("Cache-Control","no-store").body(body);}
 @GetMapping("/{screen}") public ResponseEntity<List<Map<String,Object>>> list(@AuthenticationPrincipal Jwt jwt,@PathVariable String screen,@RequestParam(defaultValue="50")int limit){
  return ok(store.list(a(jwt),screen,limit));
 }
 @GetMapping("/cases/{id}/steps") public ResponseEntity<List<Map<String,Object>>> steps(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id){return ok(store.steps(a(jwt),id));}
 @PostMapping("/cases") public ResponseEntity<Object> create(@AuthenticationPrincipal Jwt jwt,@RequestHeader(value="Idempotency-Key",required=false)String key,
   @RequestBody ReferralRegisterStore.CreateRequest r){
  var x=store.create(a(jwt),key(key),r);return ResponseEntity.status(x.status()).header("Cache-Control","no-store").body(x.body());
 }
 @PostMapping("/cases/{id}/step") public ResponseEntity<Object> step(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,
   @RequestBody ReferralRegisterStore.StepRequest r){
  var x=store.step(a(jwt),key(key),id,r);return ResponseEntity.status(x.status()).header("Cache-Control","no-store").body(x.body());
 }

 /** The hospitals patients are referred to (V568). */
 @GetMapping("/hospitals") public ResponseEntity<List<Map<String,Object>>> hospitals(@AuthenticationPrincipal Jwt jwt){return ok(store.hospitals(a(jwt)));}
 @PostMapping("/hospitals") public ResponseEntity<Object> addHospital(@AuthenticationPrincipal Jwt jwt,@RequestHeader(value="Idempotency-Key",required=false)String key,
   @RequestBody ReferralRegisterStore.Hospital r){
  var x=store.addHospital(a(jwt),key(key),r);return ResponseEntity.status(x.status()).header("Cache-Control","no-store").body(x.body());
 }
 @PostMapping("/hospitals/{id}") public ResponseEntity<Object> changeHospital(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,
   @RequestBody ReferralRegisterStore.Hospital r){
  var x=store.changeHospital(a(jwt),key(key),id,r);return ResponseEntity.status(x.status()).header("Cache-Control","no-store").body(x.body());
 }

 @GetMapping("/settings") public ResponseEntity<Map<String,Object>> settings(@AuthenticationPrincipal Jwt jwt){
  Actor who=a(jwt); // the settings page changes a setting for the scope it was read in
  return ResponseEntity.ok().header("Cache-Control","no-store").header("X-Referral-Scope",ReferralApi.commandScope(who)).body(store.settings(who));
 }
 @PostMapping("/settings/proposals") public ResponseEntity<Object> propose(@AuthenticationPrincipal Jwt jwt,@RequestHeader(value="Idempotency-Key",required=false)String key,
   @RequestBody ReferralRegisterStore.SettingProposal r){
  var x=store.proposeSetting(a(jwt),key(key),r);return ResponseEntity.status(x.status()).header("Cache-Control","no-store").body(x.body());
 }
 @PostMapping("/settings/proposals/{id}/decision") public ResponseEntity<Object> decide(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,
   @RequestBody ReferralRegisterStore.SettingDecision r){
  var x=store.decideSetting(a(jwt),key(key),id,r);return ResponseEntity.status(x.status()).header("Cache-Control","no-store").body(x.body());
 }
}
