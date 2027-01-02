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

/** Sale without a prescription (contract medicuria-m13-pharmacy-counter-sales-v1.yaml). Scope and jobs come only from the verified bearer. */
@RestController
@RequestMapping("/api/v1/pharmacy/counter-sales")
public class CounterSaleApi {
 private final Clock clock;
 private final CounterSaleService sales;
 public CounterSaleApi(Clock clock,CounterSaleService sales){this.clock=clock;this.sales=sales;}
 private Actor actor(Jwt jwt){return Platform.actorFrom(jwt,clock.instant());}
 private static UUID key(String header){
  if(header==null)throw new Violation("idempotency_key_required");
  try{return UUID.fromString(header);}catch(IllegalArgumentException e){throw new Violation("idempotency_key_required");}
 }
 private static ResponseEntity<Object> out(Reply r){return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}
 private static <T> ResponseEntity<T> ok(T body){return ResponseEntity.ok().header("Cache-Control","no-store").body(body);}
 private static <T> T req(T body){if(body==null)throw new Violation("malformed_request");return body;}
 /** What is wrong with the sale itself is 422; any other refusal keeps the status the service gives everywhere (Platform.Errors). */
 private static final Set<String> UNPROCESSABLE=Set.of("quantity_not_whole","medicine_not_on_list","counter_sale_medicine_twice","counter_sale_unit_required","counter_sale_name_required","counter_sale_too_many","counter_sale_return_too_much",
  CounterSaleBilling.PRICE_MISSING,"reason_required");
 @ExceptionHandler(Violation.class)
 public ResponseEntity<Map<String,Object>> refused(Violation v){
  HttpStatus status=UNPROCESSABLE.contains(v.code())?HttpStatus.UNPROCESSABLE_ENTITY:Set.of("medicines_list_unavailable",CounterSaleBilling.UNAVAILABLE).contains(v.code())?HttpStatus.SERVICE_UNAVAILABLE
   :CounterSaleBilling.NOT_ALLOWED.equals(v.code())?HttpStatus.FORBIDDEN:Platform.Errors.status(v.code());
  return ResponseEntity.status(status).header("Cache-Control","no-store").body(Map.of("error",v.code(),"details",v.details()));
 }

 @GetMapping
 public ResponseEntity<Map<String,Object>> list(@RequestParam(required=false)String state,@RequestParam(required=false)String day,@RequestParam(required=false)String q,@RequestParam(required=false)Integer page,@AuthenticationPrincipal Jwt jwt){
  return ok(sales.list(actor(jwt),state,day,q,page));}
 /** The same list; the words go in the body, because a name or a phone never stands in an address. Writes nothing of its own, so it needs no key. */
 @PostMapping("/search")
 public ResponseEntity<Map<String,Object>> search(@RequestBody CounterSaleService.Search b,@AuthenticationPrincipal Jwt jwt){
  return ok(sales.list(actor(jwt),req(b).state(),b.day(),b.q(),b.page()));}
 @PostMapping
 public ResponseEntity<Object> create(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody CounterSaleService.NewSale b,@AuthenticationPrincipal Jwt jwt){return out(sales.create(actor(jwt),key(k),req(b)));}
 @GetMapping("/{id}")
 public ResponseEntity<Map<String,Object>> one(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){return ok(sales.one(actor(jwt),id));}
 @PostMapping("/{id}/hand-over")
 public ResponseEntity<Object> handOver(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt jwt){return out(sales.handOver(actor(jwt),key(k),id));}
 @PostMapping("/{id}/cancel")
 public ResponseEntity<Object> cancel(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody CounterSaleService.Cancel b,@AuthenticationPrincipal Jwt jwt){
  return out(sales.cancel(actor(jwt),key(k),id,req(b)));}
 @PostMapping("/{id}/return")
 public ResponseEntity<Object> giveBack(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody CounterSaleService.Return b,@AuthenticationPrincipal Jwt jwt){
  return out(sales.giveBack(actor(jwt),key(k),id,req(b)));}
 @GetMapping("/medicines")
 public ResponseEntity<Map<String,Object>> medicines(@RequestParam(required=false)String q,@RequestParam(required=false,defaultValue="false")boolean all,@RequestParam(required=false)String codes,@AuthenticationPrincipal Jwt jwt){
  return ok(sales.medicines(actor(jwt),q,all,codes));}
 @PostMapping("/medicines/{productCode}/mark")
 public ResponseEntity<Object> mark(@PathVariable String productCode,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody CounterSaleService.Mark b,@AuthenticationPrincipal Jwt jwt){
  return out(sales.mark(actor(jwt),key(k),productCode,req(b)));}
 @PostMapping("/marks/{id}/decision")
 public ResponseEntity<Object> decideMark(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody CounterSaleService.MarkDecision b,@AuthenticationPrincipal Jwt jwt){
  return out(sales.decideMark(actor(jwt),key(k),id,req(b)));}
}
