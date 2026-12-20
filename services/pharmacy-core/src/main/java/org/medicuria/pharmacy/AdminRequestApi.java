package org.medicuria.pharmacy;

import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/** /api/v1/pharmacy/admin-requests (contract medicuria-m13-pharmacy-admin-requests-v1.yaml). Scope comes only from the verified bearer. */
@RestController
@RequestMapping("/api/v1/pharmacy/admin-requests")
public class AdminRequestApi {
 private final Clock clock;
 private final AdminRequestService service;
 public AdminRequestApi(Clock clock,AdminRequestService service){this.clock=clock;this.service=service;}
 private Actor actor(Jwt jwt){return Platform.actorFrom(jwt,clock.instant());}
 @GetMapping
 public ResponseEntity<List<Map<String,Object>>> list(@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(service.list(actor(jwt)));
 }
 @PostMapping("/{id}/close")
 public ResponseEntity<Object> close(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody AdminRequestService.CloseAdminRequest b,@AuthenticationPrincipal Jwt jwt){
  if(k==null)throw new Violation("idempotency_key_required");
  UUID key;try{key=UUID.fromString(k);}catch(IllegalArgumentException e){throw new Violation("idempotency_key_required");}
  if(b==null)throw new Violation("malformed_request");
  Reply r=service.close(actor(jwt),key,id,b);
  return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());
 }
 @PostMapping
 public ResponseEntity<Object> create(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody AdminRequestService.NewAdminRequest b,@AuthenticationPrincipal Jwt jwt){
  if(k==null)throw new Violation("idempotency_key_required");
  UUID key;try{key=UUID.fromString(k);}catch(IllegalArgumentException e){throw new Violation("idempotency_key_required");}
  if(b==null)throw new Violation("malformed_request");
  Reply r=service.create(actor(jwt),key,b);
  return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());
 }
}
