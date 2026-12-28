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

/** People who leave: the case, its checklist and the state of their sign-in. Contract: contracts/openapi/medicuria-m24-leaving-v1.yaml. */
@RestController
@RequestMapping("/api/v1/hr")
public class LeavingApi {
 private static final String K="Idempotency-Key";
 private final LeavingService leaving;private final Clock clock;
 public LeavingApi(LeavingService leaving,Clock clock){this.leaving=leaving;this.clock=clock;}
 private Actor actor(Jwt j){return Platform.actorFrom(j,clock.instant());}
 private static UUID key(String h){try{return UUID.fromString(h);}catch(IllegalArgumentException|NullPointerException e){throw new Violation("idempotency_key_required");}}
 private static ResponseEntity<Object> out(Reply r){return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}
 private static ResponseEntity<Map<String,Object>> ok(Map<String,Object> b){return ResponseEntity.ok().header("Cache-Control","no-store").body(b);}

 @GetMapping("/leavings") public ResponseEntity<Map<String,Object>> list(@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="50")int size,@AuthenticationPrincipal Jwt j){return ok(leaving.list(actor(j),status,page,size));}
 @GetMapping("/leavings/{id}") public ResponseEntity<Map<String,Object>> get(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(leaving.get(actor(j),id));}
 @GetMapping("/staff/{id}/leaving") public ResponseEntity<Map<String,Object>> ofStaff(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(leaving.ofStaff(actor(j),id));}
 @PostMapping("/staff/{id}/leaving") public ResponseEntity<Object> start(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody LeavingService.Start b,@AuthenticationPrincipal Jwt j){return out(leaving.start(actor(j),key(k),id,b));}
 @PostMapping("/leavings/{id}/decision") public ResponseEntity<Object> decide(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody LeavingService.Decide b,@AuthenticationPrincipal Jwt j){return out(leaving.decide(actor(j),key(k),id,b));}
 @PostMapping("/leavings/{id}/urgent") public ResponseEntity<Object> urgent(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody LeavingService.Why b,@AuthenticationPrincipal Jwt j){return out(leaving.urgent(actor(j),key(k),id,b));}
 @PostMapping("/leavings/{id}/steps/{step}") public ResponseEntity<Object> step(@PathVariable UUID id,@PathVariable String step,@RequestHeader(value=K,required=false)String k,@RequestBody LeavingService.Step b,@AuthenticationPrincipal Jwt j){return out(leaving.step(actor(j),key(k),id,step,b));}
 @PostMapping("/leavings/{id}/open-work") public ResponseEntity<Object> openWork(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody LeavingService.OpenWork b,@AuthenticationPrincipal Jwt j){return out(leaving.recordOpenWork(actor(j),key(k),id,b));}
 @PostMapping("/leavings/{id}/vacate-shifts") public ResponseEntity<Object> vacate(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){return out(leaving.vacateShifts(actor(j),key(k),id));}
 @PostMapping("/leavings/{id}/cancel") public ResponseEntity<Object> cancel(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody LeavingService.Why b,@AuthenticationPrincipal Jwt j){return out(leaving.cancel(actor(j),key(k),id,b));}
 @PostMapping("/leavings/{id}/complete") public ResponseEntity<Object> complete(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){return out(leaving.complete(actor(j),key(k),id));}
 @PostMapping("/leavings/{id}/ask-access-again") public ResponseEntity<Object> again(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){return out(leaving.askAccessAgain(actor(j),key(k),id));}
}
