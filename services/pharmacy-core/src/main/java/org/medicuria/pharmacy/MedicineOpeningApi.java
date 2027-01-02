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
 * The opening stock of medicines from an Excel file: template, check, sending in, decision, and the files sent in.
 * Contract: contracts/openapi/medicuria-m13-pharmacy-v1.json. Scope comes only from the verified bearer.
 */
@RestController
@RequestMapping("/api/v1/pharmacy")
public class MedicineOpeningApi {
 private final Clock clock;
 private final MedicineOpeningService opening;
 public MedicineOpeningApi(Clock clock,MedicineOpeningService opening){this.clock=clock;this.opening=opening;}
 private Actor actor(Jwt jwt){return Platform.actorFrom(jwt,clock.instant());}
 private static UUID key(String header){
  if(header==null)throw new Violation("idempotency_key_required");
  try{return UUID.fromString(header);}catch(IllegalArgumentException e){throw new Violation("idempotency_key_required");}
 }
 private static ResponseEntity<Object> out(Reply r){return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}
 private static <T> ResponseEntity<T> ok(T body){return ResponseEntity.ok().header("Cache-Control","no-store").body(body);}
 private static <T> T req(T body){if(body==null)throw new Violation("malformed_request");return body;}
 /** What is wrong with the file itself is 422; any other refusal keeps the status the service gives everywhere (Platform.Errors). */
 private static final Set<String> UNPROCESSABLE=Set.of("opening_file_type_refused","opening_file_macros_refused","opening_file_unreadable","opening_file_too_large","opening_file_too_many_rows",
  "opening_file_headings_missing","opening_file_empty","opening_file_has_errors","refusal_reason_required");
 @ExceptionHandler(Violation.class)
 public ResponseEntity<Map<String,Object>> refused(Violation v){
  HttpStatus status=UNPROCESSABLE.contains(v.code())?HttpStatus.UNPROCESSABLE_ENTITY:"medicines_list_unavailable".equals(v.code())?HttpStatus.SERVICE_UNAVAILABLE:Platform.Errors.status(v.code());
  return ResponseEntity.status(status).header("Cache-Control","no-store").body(Map.of("error",v.code(),"details",v.details()));
 }

 @GetMapping("/opening-stock")
 public ResponseEntity<Map<String,Object>> openingStockList(@AuthenticationPrincipal Jwt jwt){return ok(opening.list(actor(jwt)));}
 @GetMapping("/opening-stock/template")
 public ResponseEntity<Map<String,Object>> openingStockTemplate(@AuthenticationPrincipal Jwt jwt){return ok(opening.template(actor(jwt)));}
 @PostMapping("/opening-stock/check")
 public ResponseEntity<Map<String,Object>> openingStockCheck(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody MedicineOpeningService.FileRequest b,@AuthenticationPrincipal Jwt jwt){key(k);return ok(opening.check(actor(jwt),req(b)));}
 @PostMapping("/opening-stock")
 public ResponseEntity<Object> openingStockSend(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody MedicineOpeningService.FileRequest b,@AuthenticationPrincipal Jwt jwt){return out(opening.send(actor(jwt),key(k),req(b)));}
 @GetMapping("/opening-stock/{id}")
 public ResponseEntity<Map<String,Object>> openingStockOne(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){return ok(opening.one(actor(jwt),id));}
 @GetMapping("/opening-stock/{id}/lines/{offset}")
 public ResponseEntity<Map<String,Object>> openingStockLines(@PathVariable UUID id,@PathVariable int offset,@AuthenticationPrincipal Jwt jwt){return ok(opening.lines(actor(jwt),id,offset));}
 @GetMapping("/opening-stock/{id}/printed")
 public ResponseEntity<Map<String,Object>> openingStockPrinted(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){return ok(opening.printed(actor(jwt),id));}
 @PostMapping("/opening-stock/{id}/decision")
 public ResponseEntity<Object> openingStockDecision(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody MedicineOpeningService.OpeningDecision b,@AuthenticationPrincipal Jwt jwt){return out(opening.decide(actor(jwt),key(k),id,req(b)));}
}
