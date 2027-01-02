package org.medicuria.hr;

import java.time.Clock;
import java.util.*;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain.Actor;
import org.medicuria.hr.domain.Domain.Violation;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** A staff record made by mistake is removed, never erased. Contract: contracts/openapi/medicuria-m24-staff-removal-v1.yaml. */
@RestController
@RequestMapping("/api/v1/hr")
public class StaffRemovalApi {
 private static final String K="Idempotency-Key";
 private final StaffRemovalService removal;private final Clock clock;
 public StaffRemovalApi(StaffRemovalService removal,Clock clock){this.removal=removal;this.clock=clock;}
 private Actor actor(Jwt j){return Platform.actorFrom(j,clock.instant());}
 private static UUID key(String h){try{return UUID.fromString(h);}catch(IllegalArgumentException|NullPointerException e){throw new Violation("idempotency_key_required");}}
 private static ResponseEntity<Object> out(Reply r){return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}

 @GetMapping("/staff/{id}/removal") public ResponseEntity<Map<String,Object>> preview(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ResponseEntity.ok().header("Cache-Control","no-store").body(removal.preview(actor(j),id));}
 @PostMapping("/staff/{id}/removal") public ResponseEntity<Object> remove(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffRemovalService.RemovalRequest b,@AuthenticationPrincipal Jwt j){return out(removal.remove(actor(j),key(k),id,b));}
 @GetMapping("/staff-removals") public ResponseEntity<Map<String,Object>> proposals(@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="50")int size,@AuthenticationPrincipal Jwt j){return ResponseEntity.ok().header("Cache-Control","no-store").body(removal.proposals(actor(j),status,page,size));}
 @PostMapping("/staff-removals/{id}/decision") public ResponseEntity<Object> decide(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffRemovalService.RemovalDecision b,@AuthenticationPrincipal Jwt j){return out(removal.decide(actor(j),key(k),id,b));}
}
