package org.medicuria.pharmacy;

import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/** Versioned API /api/v1/pharmacy (GATED BUILD, Issue #71). Contract: contracts/openapi/medicuria-m13-pharmacy-v1.json. Scope comes only from the verified bearer. */
@RestController
@RequestMapping("/api/v1/pharmacy")
public class Api {
 private final Clock clock;
 private final ConfigService config;
 private final StockService stock;
 private final DispenseService dispense;
 private final ExceptionService exceptions;
 private final CountsCounsellingService counts;
 private final ReportsService reports;

 public Api(Clock clock,ConfigService config,StockService stock,DispenseService dispense,ExceptionService exceptions,CountsCounsellingService counts,ReportsService reports){
  this.clock=clock;this.config=config;this.stock=stock;this.dispense=dispense;this.exceptions=exceptions;this.counts=counts;this.reports=reports;
 }
 private Actor actor(Jwt jwt){return Platform.actorFrom(jwt,clock.instant());}
 private static UUID key(String header){
  if(header==null)throw new Violation("idempotency_key_required");
  try{return UUID.fromString(header);}catch(IllegalArgumentException e){throw new Violation("idempotency_key_required");}
 }
 private static ResponseEntity<Object> out(Reply r){return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}
 private static <T> ResponseEntity<T> ok(T body){return ResponseEntity.ok().header("Cache-Control","no-store").body(body);}
 private static <T> T req(T body){if(body==null)throw new Violation("malformed_request");return body;}

 // ---- governed configuration
 @GetMapping("/config/{kind}")
 public ResponseEntity<List<Map<String,Object>>> configList(@PathVariable String kind,@AuthenticationPrincipal Jwt jwt){return ok(config.list(actor(jwt),kind));}
 @PostMapping("/config/{kind}")
 public ResponseEntity<Object> configPropose(@PathVariable String kind,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody ConfigService.Propose b,@AuthenticationPrincipal Jwt jwt){return out(config.propose(actor(jwt),key(k),kind,req(b)));}
 @PostMapping("/config/versions/{id}/review")
 public ResponseEntity<Object> configReview(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody ConfigService.Review b,@AuthenticationPrincipal Jwt jwt){return out(config.review(actor(jwt),key(k),id,req(b)));}
 @PostMapping("/config/versions/{id}/retire")
 public ResponseEntity<Object> configRetire(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt jwt){return out(config.retire(actor(jwt),key(k),id));}

 // ---- consumed M08 feeds
 @PutMapping("/feed/orders/{order}")
 public ResponseEntity<Object> feedOrder(@PathVariable UUID order,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody DispenseService.OrderFeed b,@AuthenticationPrincipal Jwt jwt){return out(dispense.feedOrder(actor(jwt),key(k),order,req(b)));}
 @PostMapping("/feed/stop-requests")
 public ResponseEntity<Object> feedStop(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody DispenseService.StopEvent b,@AuthenticationPrincipal Jwt jwt){return out(dispense.stopRequested(actor(jwt),key(k),req(b)));}

 // ---- S01 queue, S02 workbench
 @GetMapping("/queue")
 public ResponseEntity<List<Map<String,Object>>> queue(@AuthenticationPrincipal Jwt jwt){return ok(dispense.queue(actor(jwt)));}
 @GetMapping("/orders/{order}/dispenses")
 public ResponseEntity<List<Map<String,Object>>> dispensesOf(@PathVariable UUID order,@AuthenticationPrincipal Jwt jwt){return ok(dispense.dispensesOf(actor(jwt),order));}
 @GetMapping("/orders/{order}/substitutions")
 public ResponseEntity<List<Map<String,Object>>> substitutionsOf(@PathVariable UUID order,@AuthenticationPrincipal Jwt jwt){return ok(dispense.substitutionsOf(actor(jwt),order));}
 @PostMapping("/orders/{order}/substitutions")
 public ResponseEntity<Object> proposeSubstitution(@PathVariable UUID order,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody DispenseService.NewSubstitution b,@AuthenticationPrincipal Jwt jwt){return out(dispense.proposeSubstitution(actor(jwt),key(k),order,req(b)));}
 @PostMapping("/substitutions/{id}/decision")
 public ResponseEntity<Object> decideSubstitution(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody DispenseService.Decide b,@AuthenticationPrincipal Jwt jwt){return out(dispense.decideSubstitution(actor(jwt),key(k),id,req(b)));}
 @GetMapping("/dispenses")
 public ResponseEntity<List<Map<String,Object>>> dispenseList(@AuthenticationPrincipal Jwt jwt){return ok(dispense.dispenseList(actor(jwt)));}
 @PostMapping("/dispenses")
 public ResponseEntity<Object> reserve(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody DispenseService.Reserve b,@AuthenticationPrincipal Jwt jwt){return out(dispense.reserve(actor(jwt),key(k),req(b)));}
 @GetMapping("/dispenses/{id}")
 public ResponseEntity<Map<String,Object>> detail(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){return ok(dispense.detail(actor(jwt),id));}
 @GetMapping("/dispenses/{id}/fhir")
 public ResponseEntity<Map<String,Object>> fhir(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){return ok(dispense.fhir(actor(jwt),id));}
 @PostMapping("/dispenses/{id}/reservation-release")
 public ResponseEntity<Object> releaseReservation(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt jwt){return out(dispense.releaseReservation(actor(jwt),key(k),id));}
 @PostMapping("/dispenses/{id}/preparation")
 public ResponseEntity<Object> prepare(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody DispenseService.Prepare b,@AuthenticationPrincipal Jwt jwt){return out(dispense.prepare(actor(jwt),key(k),id,req(b)));}

 // ---- S03 release
 @PostMapping("/dispenses/{id}/release-request")
 public ResponseEntity<Object> requestRelease(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt jwt){return out(dispense.requestRelease(actor(jwt),key(k),id));}
 @PostMapping("/dispenses/{id}/release-consumption")
 public ResponseEntity<Object> consume(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt jwt){return out(dispense.consume(actor(jwt),key(k),id));}
 @PostMapping("/dispenses/{id}/status-lookup")
 public ResponseEntity<Object> statusLookup(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt jwt){return out(dispense.statusLookup(actor(jwt),key(k),id));}

 // ---- S04 handover
 @PostMapping("/dispenses/{id}/handover")
 public ResponseEntity<Object> handover(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody DispenseService.Handover b,@AuthenticationPrincipal Jwt jwt){return out(dispense.handover(actor(jwt),key(k),id,req(b)));}
 @PostMapping("/dispenses/{id}/handover-confirmation")
 public ResponseEntity<Object> retryConfirmation(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt jwt){return out(dispense.retryConfirmation(actor(jwt),key(k),id));}
 @PostMapping("/dispenses/{id}/reconciliation")
 public ResponseEntity<Object> reconcile(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt jwt){return out(dispense.reconcile(actor(jwt),key(k),id));}

 // ---- S05 exceptions
 @GetMapping("/exceptions")
 public ResponseEntity<List<Map<String,Object>>> exceptionList(@AuthenticationPrincipal Jwt jwt){return ok(exceptions.list(actor(jwt)));}
 @PostMapping("/exceptions")
 public ResponseEntity<Object> openDiscrepancy(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody ExceptionService.Open b,@AuthenticationPrincipal Jwt jwt){return out(exceptions.openDiscrepancy(actor(jwt),key(k),req(b)));}
 @GetMapping("/exceptions/sweep-status")
 public ResponseEntity<Map<String,Object>> lastSweep(@AuthenticationPrincipal Jwt jwt){return ok(exceptions.lastSweep(actor(jwt)));}
 @PostMapping("/exceptions/sweep")
 public ResponseEntity<Object> sweep(@RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt jwt){return out(exceptions.sweep(actor(jwt),key(k)));}
 @PostMapping("/exceptions/{id}/proposal")
 public ResponseEntity<Object> proposeOutcome(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody ExceptionService.Propose b,@AuthenticationPrincipal Jwt jwt){return out(exceptions.propose(actor(jwt),key(k),id,req(b)));}
 @PostMapping("/exceptions/{id}/resolution")
 public ResponseEntity<Object> resolve(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt jwt){return out(exceptions.resolve(actor(jwt),key(k),id));}

 // ---- S06, S07 stock
 @GetMapping("/stock")
 public ResponseEntity<List<Map<String,Object>>> stockList(@AuthenticationPrincipal Jwt jwt){return ok(stock.stock(actor(jwt)));}
 @PostMapping("/batches")
 public ResponseEntity<Object> createBatch(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody StockService.NewBatch b,@AuthenticationPrincipal Jwt jwt){return out(stock.createBatch(actor(jwt),key(k),req(b)));}
 @GetMapping("/batches/{id}")
 public ResponseEntity<Map<String,Object>> batch(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){return ok(stock.batch(actor(jwt),id));}
 @PostMapping("/batches/{id}/quarantine")
 public ResponseEntity<Object> quarantine(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody StockService.Hold b,@AuthenticationPrincipal Jwt jwt){return out(stock.quarantine(actor(jwt),key(k),id,req(b)));}
 @PostMapping("/batches/{id}/quarantine-release")
 public ResponseEntity<Object> releaseQuarantine(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt jwt){return out(stock.releaseQuarantine(actor(jwt),key(k),id));}
 @PostMapping("/batches/{id}/recall")
 public ResponseEntity<Object> recall(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody StockService.Hold b,@AuthenticationPrincipal Jwt jwt){return out(stock.recall(actor(jwt),key(k),id,req(b)));}
 @GetMapping("/movements")
 public ResponseEntity<List<Map<String,Object>>> movementList(@AuthenticationPrincipal Jwt jwt){return ok(stock.movements(actor(jwt)));}
 @PostMapping("/movements")
 public ResponseEntity<Object> proposeMovement(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody StockService.NewMovement b,@AuthenticationPrincipal Jwt jwt){return out(stock.proposeMovement(actor(jwt),key(k),req(b)));}
 @PostMapping("/movements/{id}/decision")
 public ResponseEntity<Object> decideMovement(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody StockService.Decide b,@AuthenticationPrincipal Jwt jwt){return out(stock.decideMovement(actor(jwt),key(k),id,req(b)));}
 @GetMapping("/batches/{id}/dispenses")
 public ResponseEntity<List<Map<String,Object>>> batchDispenses(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){return ok(stock.dispensesOfBatch(actor(jwt),id));}

 // ---- stock counts (blind count, variance, maker-checker approval)
 @GetMapping("/counts")
 public ResponseEntity<List<Map<String,Object>>> countList(@AuthenticationPrincipal Jwt jwt){return ok(counts.counts(actor(jwt)));}
 @PostMapping("/counts")
 public ResponseEntity<Object> startCount(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody CountsCounsellingService.StartCount b,@AuthenticationPrincipal Jwt jwt){return out(counts.startCount(actor(jwt),key(k),req(b)));}
 @GetMapping("/counts/{id}")
 public ResponseEntity<Map<String,Object>> countDetail(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){return ok(counts.count(actor(jwt),id));}
 @PostMapping("/counts/{id}/submit")
 public ResponseEntity<Object> submitCount(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody CountsCounsellingService.SubmitCount b,@AuthenticationPrincipal Jwt jwt){return out(counts.submitCount(actor(jwt),key(k),id,req(b)));}
 @PostMapping("/counts/{id}/reasons")
 public ResponseEntity<Object> countReasons(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody CountsCounsellingService.CountReasons b,@AuthenticationPrincipal Jwt jwt){return out(counts.countReasons(actor(jwt),key(k),id,req(b)));}
 @PostMapping("/counts/{id}/decision")
 public ResponseEntity<Object> decideCount(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody CountsCounsellingService.DecideCount b,@AuthenticationPrincipal Jwt jwt){return out(counts.decideCount(actor(jwt),key(k),id,req(b)));}

 // ---- counselling records
 @GetMapping("/counselling")
 public ResponseEntity<List<Map<String,Object>>> counsellingList(@AuthenticationPrincipal Jwt jwt){return ok(counts.counselling(actor(jwt)));}
 @PostMapping("/counselling")
 public ResponseEntity<Object> createCounselling(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody CountsCounsellingService.NewCounselling b,@AuthenticationPrincipal Jwt jwt){return out(counts.createCounselling(actor(jwt),key(k),req(b)));}
 @PostMapping("/counselling/{id}/done")
 public ResponseEntity<Object> doneCounselling(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody CountsCounsellingService.DoneCounselling b,@AuthenticationPrincipal Jwt jwt){return out(counts.doneCounselling(actor(jwt),key(k),id,req(b)));}

 // ---- pharmacist reports figures (1, 7 or 30 days ending today, path form: the browser proxy takes no query)
 @GetMapping("/reports/summary/{days}")
 public ResponseEntity<Map<String,Object>> reportSummary(@PathVariable int days,@AuthenticationPrincipal Jwt jwt){return ok(reports.summary(actor(jwt),days));}
}
