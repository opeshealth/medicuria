package org.medicuria.pharmacy;

import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/** Medicine reference and relations (contract medicuria-m13-pharmacy-medicine-reference-v1.yaml). Scope comes only from the verified bearer. */
@RestController
@RequestMapping("/api/v1/pharmacy")
public class MedicineReferenceApi {
 private final Clock clock;
 private final MedicineReferenceService service;
 public MedicineReferenceApi(Clock clock,MedicineReferenceService service){this.clock=clock;this.service=service;}
 private Actor actor(Jwt jwt){return Platform.actorFrom(jwt,clock.instant());}
 private static UUID key(String k){
  if(k==null)throw new Violation("idempotency_key_required");
  try{return UUID.fromString(k);}catch(IllegalArgumentException e){throw new Violation("idempotency_key_required");}
 }
 private static <T> T req(T b){if(b==null)throw new Violation("malformed_request");return b;}
 private static ResponseEntity<Object> out(Reply r){return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}
 private static <T> ResponseEntity<T> ok(T body){return ResponseEntity.ok().header("Cache-Control","no-store").body(body);}

 @GetMapping("/medicines/{code}/reference")
 public ResponseEntity<Map<String,Object>> read(@PathVariable String code,@AuthenticationPrincipal Jwt jwt){return ok(service.read(actor(jwt),code));}
 @GetMapping("/medicine-reference/active")
 public ResponseEntity<Map<String,Object>> active(@AuthenticationPrincipal Jwt jwt){return ok(service.active(actor(jwt)));}
 @GetMapping("/medicine-reference/pending")
 public ResponseEntity<Map<String,Object>> pending(@AuthenticationPrincipal Jwt jwt){return ok(service.pending(actor(jwt)));}
 @PostMapping("/medicines/{code}/reference")
 public ResponseEntity<Object> propose(@PathVariable String code,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody MedicineReferenceService.ProposeReference b,@AuthenticationPrincipal Jwt jwt){
  return out(service.proposeReference(actor(jwt),key(k),code,req(b)));}
 @PostMapping("/medicines/{code}/relations")
 public ResponseEntity<Object> proposeRelation(@PathVariable String code,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody MedicineReferenceService.ProposeRelation b,@AuthenticationPrincipal Jwt jwt){
  return out(service.proposeRelation(actor(jwt),key(k),code,req(b)));}
 @PostMapping("/medicine-reference/{id}/decision")
 public ResponseEntity<Object> decideReference(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody MedicineReferenceService.Decide b,@AuthenticationPrincipal Jwt jwt){
  return out(service.decideReference(actor(jwt),key(k),id,req(b)));}
 @PostMapping("/medicine-relations/{id}/decision")
 public ResponseEntity<Object> decideRelation(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody MedicineReferenceService.Decide b,@AuthenticationPrincipal Jwt jwt){
  return out(service.decideRelation(actor(jwt),key(k),id,req(b)));}
 @PostMapping("/medicine-reference/{id}/retire")
 public ResponseEntity<Object> retireReference(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody MedicineReferenceService.Retire b,@AuthenticationPrincipal Jwt jwt){
  return out(service.retire(actor(jwt),key(k),"reference",id,req(b)));}
 @PostMapping("/medicine-relations/{id}/retire")
 public ResponseEntity<Object> retireRelation(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody MedicineReferenceService.Retire b,@AuthenticationPrincipal Jwt jwt){
  return out(service.retire(actor(jwt),key(k),"relation",id,req(b)));}
}
