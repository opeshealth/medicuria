package org.medicuria.pharmacy;

import java.time.Clock;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/**
 * Medicines supplied to departments (contract medicuria-m13-pharmacy-department-supplies-v1.yaml). POST /told is for operations-core alone, a service
 * principal with pharmacy.department_supply; no member of staff holds that right. Scope comes only from the verified bearer.
 */
@RestController
@RequestMapping("/api/v1/pharmacy/department-supplies")
public class DepartmentSupplyApi {
 private final Clock clock;
 private final DepartmentSupplyService supplies;
 public DepartmentSupplyApi(Clock clock,DepartmentSupplyService supplies){this.clock=clock;this.supplies=supplies;}
 private Actor actor(Jwt jwt){return Platform.actorFrom(jwt,clock.instant());}
 private static UUID key(String header){
  if(header==null)throw new Violation("idempotency_key_required");
  try{return UUID.fromString(header);}catch(IllegalArgumentException e){throw new Violation("idempotency_key_required");}
 }
 private static ResponseEntity<Object> out(Reply r){return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}
 private static <T> T req(T body){if(body==null)throw new Violation("malformed_request");return body;}
 private static final Set<String> UNPROCESSABLE=Set.of("more_than_department_said","reason_required","quarantine_place_required","not_from_quarantine","batch_of_another_medicine");
 @ExceptionHandler(Violation.class)
 public ResponseEntity<Map<String,Object>> refused(Violation v){
  return ResponseEntity.status(UNPROCESSABLE.contains(v.code())?HttpStatus.UNPROCESSABLE_ENTITY:Platform.Errors.status(v.code())).header("Cache-Control","no-store").body(Map.of("error",v.code(),"details",v.details()));
 }

 @GetMapping
 public ResponseEntity<Map<String,Object>> list(@AuthenticationPrincipal Jwt jwt){return ResponseEntity.ok().header("Cache-Control","no-store").body(supplies.list(actor(jwt)));}
 /** The Idempotency-Key is the event itself. */
 @PostMapping("/told")
 public ResponseEntity<Map<String,Object>> told(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody DepartmentSupplyService.Told b,@AuthenticationPrincipal Jwt jwt){
  Actor a=actor(jwt);
  if(!key(k).equals(req(b).eventId()))throw new Violation("malformed_request");
  return ResponseEntity.ok().header("Cache-Control","no-store").body(supplies.told(a,b));
 }
 @PostMapping("/{id}/proposal")
 public ResponseEntity<Object> propose(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody DepartmentSupplyService.Proposal b,@AuthenticationPrincipal Jwt jwt){
  return out(supplies.propose(actor(jwt),key(k),id,req(b)));}
 @PostMapping("/{id}/decision")
 public ResponseEntity<Object> decide(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody DepartmentSupplyService.Decision b,@AuthenticationPrincipal Jwt jwt){
  return out(supplies.decide(actor(jwt),key(k),id,req(b)));}
}
