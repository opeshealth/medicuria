package org.medicuria.hr;

import java.time.Clock;
import java.time.LocalDate;
import java.util.*;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain.*;

/** Self-service routes under /api/v1/hr/me (own record only). Contract: contracts/openapi/medicuria-m24-hr-v1.yaml. */
@RestController
@RequestMapping("/api/v1/hr")
public class SelfApi {
 private final Clock clock;
 private final SelfService self;
 public SelfApi(Clock clock,SelfService self){this.clock=clock;this.self=self;}
 private Actor actor(Jwt j){return Platform.actorFrom(j,clock.instant());}
 private static UUID key(String h){
  if(h==null)throw new Violation("idempotency_key_required");
  try{return UUID.fromString(h);}catch(IllegalArgumentException e){throw new Violation("idempotency_key_required");}
 }
 private static ResponseEntity<Object> out(Reply r){return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}
 private static <T> ResponseEntity<T> ok(T b){return ResponseEntity.ok().header("Cache-Control","no-store").body(b);}

 @PostMapping("/me/leave-requests/{id}/cancel")
 public ResponseEntity<Object> cancel(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody SelfService.CancelIn b,@AuthenticationPrincipal Jwt j){
  if(b==null)throw new Violation("malformed_request");
  return out(self.cancelMyLeave(actor(j),key(k),id,b));
 }
 @GetMapping("/me/roster")
 public ResponseEntity<Map<String,Object>> roster(@RequestParam(required=false)@DateTimeFormat(iso=DateTimeFormat.ISO.DATE)LocalDate from,
   @RequestParam(required=false)@DateTimeFormat(iso=DateTimeFormat.ISO.DATE)LocalDate to,@AuthenticationPrincipal Jwt j){
  return ok(self.myRoster(actor(j),from,to));
 }
 @GetMapping("/me/payslips") public ResponseEntity<Map<String,Object>> payslips(@AuthenticationPrincipal Jwt j){return ok(self.myPayslips(actor(j)));}
 @GetMapping("/me/payslips/{id}") public ResponseEntity<Map<String,Object>> payslip(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(self.myPayslip(actor(j),id));}
}
