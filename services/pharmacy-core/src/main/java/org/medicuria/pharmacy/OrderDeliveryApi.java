package org.medicuria.pharmacy;

import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/** /api/v1/pharmacy/order-deliveries (contract medicuria-m13-pharmacy-order-deliveries-v1.yaml). Scope comes only from the verified bearer. */
@RestController
@RequestMapping("/api/v1/pharmacy/order-deliveries")
public class OrderDeliveryApi {
 private final Clock clock;
 private final OrderDeliveryService service;
 public OrderDeliveryApi(Clock clock,OrderDeliveryService service){this.clock=clock;this.service=service;}
 private Actor actor(Jwt jwt){return Platform.actorFrom(jwt,clock.instant());}
 @GetMapping
 public ResponseEntity<Map<String,Object>> list(@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(service.list(actor(jwt)));
 }
 @PostMapping("/{id}/send-again")
 public ResponseEntity<Object> sendAgain(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt jwt){
  if(k==null)throw new Violation("idempotency_key_required");
  UUID key;try{key=UUID.fromString(k);}catch(IllegalArgumentException e){throw new Violation("idempotency_key_required");}
  Reply r=service.sendAgain(actor(jwt),key,id);
  return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());
 }
}
