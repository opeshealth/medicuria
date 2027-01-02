package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.billing.BillingCore.Cmd;

/** The bill of a pharmacy counter sale, for a customer who is not a patient (V1900). Admitted like every M19 route; the cashier collects it like any other bill. */
@RestController
@RequestMapping("/api/v1/operations/M19/billing/counter-sales")
public final class CounterSaleApi {
 private final BillingAdmission admission;
 private final CounterSaleService service;
 public CounterSaleApi(BillingAdmission admission,CounterSaleService service){this.admission=admission;this.service=service;}
 private static UUID id(String s,String refusal){try{return UUID.fromString(s);}catch(IllegalArgumentException|NullPointerException e){throw BillingException.bad(refusal);}}
 @PostMapping
 public Map<String,Object> create(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return service.create(new Cmd(admission.requireAuthoritativeGrant(jwt),id(k,"idempotency_key_required")),body);
 }
 /** Up to 100 sales in one question, for a list: {@code ids} separated by commas. */
 @GetMapping
 public Map<String,Object> list(@RequestParam(value="ids",required=false) String ids,@AuthenticationPrincipal Jwt jwt){return service.readMany(admission.requireAuthoritativeGrant(jwt),ids);}
 @GetMapping("/{saleId}")
 public Map<String,Object> read(@PathVariable String saleId,@AuthenticationPrincipal Jwt jwt){return service.read(admission.requireAuthoritativeGrant(jwt),id(saleId,"invalid_id"));}
 /** A sale is cancelled once, so a caller that sends no key gets one made of the sale. */
 @PostMapping("/{saleId}/cancel")
 public Map<String,Object> cancel(@PathVariable String saleId,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  UUID sale=id(saleId,"invalid_id");
  return service.cancel(new Cmd(admission.requireAuthoritativeGrant(jwt),k==null?CounterSaleService.cancelKey(sale):id(k,"idempotency_key_required")),sale,body);
 }
}
