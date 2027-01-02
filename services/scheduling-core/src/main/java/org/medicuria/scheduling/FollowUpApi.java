package org.medicuria.scheduling;

import java.time.Clock;
import java.time.LocalDate;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.scheduling.SchedulingApplication.*;

/** Doctor follow-ups (contract medicuria-m02-follow-ups-v1.yaml). */
@RestController
@RequestMapping("/api/v1/scheduling/follow-ups")
public class FollowUpApi {
 private final FollowUpStore store;private final Clock clock;
 public FollowUpApi(FollowUpStore store,Clock clock){this.store=store;this.clock=clock;}
 private Actor a(Jwt jwt){return actor(jwt,clock.instant());}
 private static UUID key(String v){
  try{return UUID.fromString(Objects.requireNonNull(v));}catch(IllegalArgumentException|NullPointerException e){throw new Denied("idempotency_key_required");}
 }
 private static ResponseEntity<Object> reply(SchedulingStore.Reply r){return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}
 @GetMapping
 public ResponseEntity<List<Map<String,Object>>> list(@AuthenticationPrincipal Jwt jwt,@RequestParam(required=false)LocalDate from,
  @RequestParam(required=false)LocalDate to,@RequestParam(defaultValue="100")int limit,@RequestParam(required=false)UUID patient){
  Actor x=a(jwt);
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.list(x,from,to,limit,store.today(x,clock),patient));
 }
 @PostMapping
 public ResponseEntity<Object> create(@AuthenticationPrincipal Jwt jwt,@RequestHeader(value="Idempotency-Key",required=false)String k,
  @RequestBody FollowUpStore.NewFollowUp r){Actor x=a(jwt);return reply(store.create(x,key(k),r,store.today(x,clock)));}
 @PostMapping("/{id}/actions")
 public ResponseEntity<Object> change(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,
  @RequestBody FollowUpStore.Change c){Actor x=a(jwt);return reply(store.change(x,key(k),id,c,store.today(x,clock)));}
}
