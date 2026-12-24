package org.medicuria.pharmacy;

import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/** How a prescription ends without a normal hand-over, ward stock and the controlled register. Contract: contracts/openapi/medicuria-m13-pharmacy-v1.json. Scope comes only from the verified bearer. */
@RestController
@RequestMapping("/api/v1/pharmacy")
public class SupplyApi {
 private final Clock clock;
 private final SupplyService supply;
 public SupplyApi(Clock clock,SupplyService supply){this.clock=clock;this.supply=supply;}
 private Actor actor(Jwt jwt){return Platform.actorFrom(jwt,clock.instant());}
 private static UUID key(String header){
  if(header==null)throw new Violation("idempotency_key_required");
  try{return UUID.fromString(header);}catch(IllegalArgumentException e){throw new Violation("idempotency_key_required");}
 }
 private static ResponseEntity<Object> out(Reply r){return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}
 private static <T> ResponseEntity<T> ok(T body){return ResponseEntity.ok().header("Cache-Control","no-store").body(body);}
 private static <T> T req(T body){if(body==null)throw new Violation("malformed_request");return body;}

 @GetMapping("/not-supplied-reasons")
 public ResponseEntity<Map<String,Object>> reasons(@AuthenticationPrincipal Jwt jwt){return ok(Db.m("codes",supply.reasons(actor(jwt))));}
 @PostMapping("/orders/{order}/not-supplied")
 public ResponseEntity<Object> notSupplied(@PathVariable UUID order,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody SupplyService.NotSupplied b,@AuthenticationPrincipal Jwt jwt){return out(supply.notSupplied(actor(jwt),key(k),order,req(b)));}
 @PostMapping("/dispenses/{id}/given-in-error")
 public ResponseEntity<Object> givenInError(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody SupplyService.GivenInError b,@AuthenticationPrincipal Jwt jwt){return out(supply.givenInError(actor(jwt),key(k),id,req(b)));}
 @GetMapping("/orders/{order}/ward-stock")
 public ResponseEntity<Map<String,Object>> wardStock(@PathVariable UUID order,@AuthenticationPrincipal Jwt jwt){return ok(supply.wardStock(actor(jwt),order));}
 @PostMapping("/ward-stock-uses")
 public ResponseEntity<Object> useWardStock(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody SupplyService.WardUse b,@AuthenticationPrincipal Jwt jwt){return out(supply.useWardStock(actor(jwt),key(k),req(b)));}
 @GetMapping("/controlled-register/{from}/{to}")
 public ResponseEntity<Map<String,Object>> register(@PathVariable String from,@PathVariable String to,@AuthenticationPrincipal Jwt jwt){return ok(supply.register(actor(jwt),from,to));}
}
