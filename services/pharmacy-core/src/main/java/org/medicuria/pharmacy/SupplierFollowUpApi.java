package org.medicuria.pharmacy;

import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/** Returns to suppliers and claims, up to the supplier's answer (contract medicuria-m13-pharmacy-supplier-follow-up-v1.yaml). Scope comes only from the verified bearer. */
@RestController
@RequestMapping("/api/v1/pharmacy")
public class SupplierFollowUpApi {
 private final Clock clock;
 private final SupplierFollowUpService service;
 public SupplierFollowUpApi(Clock clock,SupplierFollowUpService service){this.clock=clock;this.service=service;}
 private Actor actor(Jwt jwt){return Platform.actorFrom(jwt,clock.instant());}
 private static UUID key(String k){
  if(k==null)throw new Violation("idempotency_key_required");
  try{return UUID.fromString(k);}catch(IllegalArgumentException e){throw new Violation("idempotency_key_required");}
 }
 private static <T> T req(T b){if(b==null)throw new Violation("malformed_request");return b;}
 private static ResponseEntity<Object> out(Reply r){return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}

 @GetMapping("/supplier-follow-up")
 public ResponseEntity<Map<String,Object>> list(@AuthenticationPrincipal Jwt jwt){return ResponseEntity.ok().header("Cache-Control","no-store").body(service.list(actor(jwt)));}
 @PostMapping("/batches/{id}/supplier-claims")
 public ResponseEntity<Object> propose(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody SupplierFollowUpService.NewClaim b,@AuthenticationPrincipal Jwt jwt){
  return out(service.propose(actor(jwt),key(k),id,req(b)));}
 @PostMapping("/supplier-claims/{id}/decision")
 public ResponseEntity<Object> decide(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody SupplierFollowUpService.DecideClaim b,@AuthenticationPrincipal Jwt jwt){
  return out(service.decide(actor(jwt),key(k),id,req(b)));}
 @PostMapping("/supplier-follow-up/returns/{id}/answer")
 public ResponseEntity<Object> answerReturn(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody SupplierFollowUpService.Answer b,@AuthenticationPrincipal Jwt jwt){
  return out(service.answer(actor(jwt),key(k),false,id,req(b)));}
 @PostMapping("/supplier-follow-up/claims/{id}/answer")
 public ResponseEntity<Object> answerClaim(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody SupplierFollowUpService.Answer b,@AuthenticationPrincipal Jwt jwt){
  return out(service.answer(actor(jwt),key(k),true,id,req(b)));}
}
