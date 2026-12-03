package org.medicuria.programmes;

import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.programmes.Db.Reply;
import org.medicuria.programmes.Domain.*;

/** Versioned API /api/v1/programmes. Contract: contracts/openapi/medicuria-programmes-v1.yaml. */
@RestController
@RequestMapping("/api/v1/programmes")
public class Api {
 private static final String K="Idempotency-Key";
 private final Clock clock;private final Governance g;private final Exchange x;private final FacilitySettings settings;private final Surveillance sur;private final HealthIds hid;
 public Api(Clock clock,Governance g,Exchange x,FacilitySettings settings,Surveillance sur,HealthIds hid){this.hid=hid;this.clock=clock;this.g=g;this.x=x;this.settings=settings;this.sur=sur;}
 private Actor actor(Jwt j){return Platform.actorFrom(j,clock.instant());}
 private static UUID key(String h){
  if(h==null)throw new Violation("idempotency_key_required");
  try{return UUID.fromString(h);}catch(IllegalArgumentException e){throw new Violation("idempotency_key_required");}
 }
 private static ResponseEntity<Object> out(Reply r){return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}
 private static <T> ResponseEntity<T> ok(T b){return ResponseEntity.ok().header("Cache-Control","no-store").body(b);}
 private static <T> T req(T b){if(b==null)throw new Violation("malformed_request");return b;}

 @GetMapping("/facility-settings") public ResponseEntity<Map<String,Object>> settingsView(@AuthenticationPrincipal Jwt j){return ok(settings.view(actor(j)));}
 @PostMapping("/facility-settings/{settingKey}") public ResponseEntity<Object> settingsChange(@PathVariable String settingKey,@RequestHeader(value=K,required=false)String k,@RequestBody FacilitySettings.Change b,@AuthenticationPrincipal Jwt j){return out(settings.change(actor(j),key(k),settingKey,req(b)));}
 // ---- X-F-P01
 @GetMapping("/connection") public ResponseEntity<Map<String,Object>> connection(@AuthenticationPrincipal Jwt j){return ok(g.connections(actor(j)));}
 @PostMapping("/connection") public ResponseEntity<Object> connectionCreate(@RequestHeader(value=K,required=false)String k,@RequestBody Governance.ConnectionRequest b,@AuthenticationPrincipal Jwt j){return out(g.createConnection(actor(j),key(k),req(b)));}
 @PostMapping("/connection/{id}/handshake") public ResponseEntity<Object> connectionHandshake(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Governance.Step b,@AuthenticationPrincipal Jwt j){return out(g.handshake(actor(j),key(k),id,req(b)));}
 @PostMapping("/connection/{id}/decision") public ResponseEntity<Object> connectionDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Governance.Decision b,@AuthenticationPrincipal Jwt j){return out(g.decideConnection(actor(j),key(k),id,req(b)));}
 @PostMapping("/connection/{id}/stop") public ResponseEntity<Object> connectionStop(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Governance.Decision b,@AuthenticationPrincipal Jwt j){return out(g.stopConnection(actor(j),key(k),id,req(b)));}
 @PostMapping("/datasets/{dataset}/switch") public ResponseEntity<Object> datasetSwitch(@PathVariable String dataset,@RequestHeader(value=K,required=false)String k,@RequestBody Governance.SwitchRequest b,@AuthenticationPrincipal Jwt j){return out(g.setSwitch(actor(j),key(k),dataset,req(b)));}
 // ---- X-F-P02
 @GetMapping("/policies") public ResponseEntity<Map<String,Object>> policies(@AuthenticationPrincipal Jwt j){return ok(g.policies(actor(j)));}
 @PostMapping("/policies") public ResponseEntity<Object> policyCreate(@RequestHeader(value=K,required=false)String k,@RequestBody Governance.PolicyRequest b,@AuthenticationPrincipal Jwt j){return out(g.createPolicy(actor(j),key(k),req(b)));}
 @PostMapping("/policies/{id}/decision") public ResponseEntity<Object> policyDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Governance.Decision b,@AuthenticationPrincipal Jwt j){return out(g.decidePolicy(actor(j),key(k),id,req(b)));}
 @PostMapping("/policies/{id}/stop") public ResponseEntity<Object> policyStop(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Governance.Decision b,@AuthenticationPrincipal Jwt j){return out(g.stopPolicy(actor(j),key(k),id,req(b)));}
 // ---- X-F-P03
 @GetMapping("/mappings") public ResponseEntity<Map<String,Object>> mappings(@AuthenticationPrincipal Jwt j){return ok(g.mappings(actor(j)));}
 @GetMapping("/mappings/{id}") public ResponseEntity<Map<String,Object>> mapping(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(g.mapping(actor(j),id));}
 @PostMapping("/mappings") public ResponseEntity<Object> mappingCreate(@RequestHeader(value=K,required=false)String k,@RequestBody Governance.MappingRequest b,@AuthenticationPrincipal Jwt j){return out(g.createMapping(actor(j),key(k),req(b)));}
 @PostMapping("/mappings/{id}/test") public ResponseEntity<Object> mappingTest(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Governance.Fixture b,@AuthenticationPrincipal Jwt j){return out(g.testMapping(actor(j),key(k),id,req(b)));}
 @PostMapping("/mappings/{id}/decision") public ResponseEntity<Object> mappingDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Governance.Decision b,@AuthenticationPrincipal Jwt j){return out(g.decideMapping(actor(j),key(k),id,req(b)));}
 // ---- X-F-P04
 @GetMapping("/outbox") public ResponseEntity<Map<String,Object>> outbox(@RequestParam(required=false)Instant from,@RequestParam(required=false)Instant to,@RequestParam(required=false)String dataset,@RequestParam(required=false)String state,
  @RequestParam(required=false)UUID correlation,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(x.outbox(actor(j),from,to,dataset,state,correlation,page,size));}
 @GetMapping("/outbox/{id}") public ResponseEntity<Map<String,Object>> message(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(x.message(actor(j),id));}
 @PostMapping("/outbox") public ResponseEntity<Object> submit(@RequestHeader(value=K,required=false)String k,@RequestBody Exchange.Event b,@AuthenticationPrincipal Jwt j){return out(x.submit(actor(j),key(k),req(b)));}
 // ---- X-F-P05
 @GetMapping("/exceptions") public ResponseEntity<Map<String,Object>> exceptions(@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(x.exceptions(actor(j),status,page,size));}
 @PostMapping("/exceptions/{id}/resolution") public ResponseEntity<Object> resolve(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Exchange.Resolution b,@AuthenticationPrincipal Jwt j){return out(x.resolve(actor(j),key(k),id,req(b)));}
 // ---- X-F-P06
 @GetMapping("/inbox") public ResponseEntity<Map<String,Object>> inbox(@RequestParam(required=false)String state,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(x.inbox(actor(j),state,page,size));}
 @GetMapping("/inbox/{id}") public ResponseEntity<Map<String,Object>> feedback(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(x.feedback(actor(j),id));}
 @PostMapping("/inbox/{id}/decision") public ResponseEntity<Object> feedbackDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Exchange.FeedbackDecision b,@AuthenticationPrincipal Jwt j){return out(x.decideFeedback(actor(j),key(k),id,req(b)));}
 // ---- X-F-P07
 @GetMapping("/reconciliations") public ResponseEntity<Map<String,Object>> runs(@RequestParam(required=false)String dataset,@AuthenticationPrincipal Jwt j){return ok(x.runs(actor(j),dataset));}
 @PostMapping("/reconciliations") public ResponseEntity<Object> run(@RequestHeader(value=K,required=false)String k,@RequestBody Exchange.RunRequest b,@AuthenticationPrincipal Jwt j){return out(x.reconcile(actor(j),key(k),req(b)));}
 @GetMapping("/report-routes") public ResponseEntity<Map<String,Object>> routes(@AuthenticationPrincipal Jwt j){return ok(Map.of("items",g.routes(actor(j))));}
 @PostMapping("/report-routes") public ResponseEntity<Object> routePropose(@RequestHeader(value=K,required=false)String k,@RequestBody Governance.RouteRequest b,@AuthenticationPrincipal Jwt j){return out(g.proposeRoute(actor(j),key(k),req(b)));}
 @PostMapping("/report-routes/{id}/decision") public ResponseEntity<Object> routeDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Governance.Decision b,@AuthenticationPrincipal Jwt j){return out(g.decideRoute(actor(j),key(k),id,req(b)));}
 // ---- X-F-P08
 @GetMapping("/identity-links") public ResponseEntity<Map<String,Object>> links(@RequestParam(required=false)UUID patient,@AuthenticationPrincipal Jwt j){return ok(g.links(actor(j),patient));}
 @PostMapping("/identity-links") public ResponseEntity<Object> linkPropose(@RequestHeader(value=K,required=false)String k,@RequestBody Governance.LinkRequest b,@AuthenticationPrincipal Jwt j){return out(g.proposeLink(actor(j),key(k),req(b)));}
 @PostMapping("/identity-links/{id}/decision") public ResponseEntity<Object> linkDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Governance.LinkDecision b,@AuthenticationPrincipal Jwt j){return out(g.decideLink(actor(j),key(k),id,req(b)));}

 @GetMapping("/sur/conditions") public ResponseEntity<Map<String,Object>> surConditions(@AuthenticationPrincipal Jwt j){return ok(sur.conditions(actor(j)));}
 @PostMapping("/sur/conditions") public ResponseEntity<Object> surConditionCreate(@RequestHeader(value=K,required=false)String k,@RequestBody Surveillance.ConditionRequest b,@AuthenticationPrincipal Jwt j){return out(sur.proposeCondition(actor(j),key(k),req(b)));}
 @PostMapping("/sur/conditions/{id}/decision") public ResponseEntity<Object> surConditionDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Surveillance.Decision b,@AuthenticationPrincipal Jwt j){return out(sur.decideCondition(actor(j),key(k),id,req(b)));}
 @GetMapping("/sur/signals") public ResponseEntity<Map<String,Object>> surSignals(@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(sur.signals(actor(j),status,page,size));}
 @PostMapping("/sur/signals") public ResponseEntity<Object> surSignalRaise(@RequestHeader(value=K,required=false)String k,@RequestBody Surveillance.SignalRequest b,@AuthenticationPrincipal Jwt j){return out(sur.raiseSignal(actor(j),key(k),req(b)));}
 @PostMapping("/sur/signals/{id}/review") public ResponseEntity<Object> surSignalReview(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Surveillance.Review b,@AuthenticationPrincipal Jwt j){return out(sur.reviewSignal(actor(j),key(k),id,req(b)));}
 @GetMapping("/sur/cases") public ResponseEntity<Map<String,Object>> surCases(@RequestParam(required=false)String condition,@RequestParam(required=false)String state,@RequestParam(required=false)String programme,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(sur.cases(actor(j),condition,state,programme,page,size));}
 @GetMapping("/sur/cases/{id}") public ResponseEntity<Map<String,Object>> surCase(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(sur.caseDetail(actor(j),id));}
 @PostMapping("/sur/cases/{id}/revision") public ResponseEntity<Object> surCaseRevise(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Surveillance.CaseRevision b,@AuthenticationPrincipal Jwt j){return out(sur.reviseCase(actor(j),key(k),id,req(b)));}
 @PostMapping("/sur/cases/{id}/notification") public ResponseEntity<Object> surCaseNotify(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Surveillance.Notify b,@AuthenticationPrincipal Jwt j){return out(sur.notifyCase(actor(j),key(k),id,req(b)));}
 @GetMapping("/sur/reports") public ResponseEntity<Map<String,Object>> surReports(@RequestParam(required=false)String programme,@AuthenticationPrincipal Jwt j){return ok(sur.reports(actor(j),programme));}
 @PostMapping("/sur/reports/roster") public ResponseEntity<Object> surRoster(@RequestHeader(value=K,required=false)String k,@RequestBody Surveillance.RosterRequest b,@AuthenticationPrincipal Jwt j){return out(sur.addRoster(actor(j),key(k),req(b)));}
 @PostMapping("/sur/reports/drafts") public ResponseEntity<Object> surDraft(@RequestHeader(value=K,required=false)String k,@RequestBody Surveillance.DraftRequest b,@AuthenticationPrincipal Jwt j){return out(sur.draftReport(actor(j),key(k),req(b)));}
 @PostMapping("/sur/reports/{id}/decision") public ResponseEntity<Object> surReportDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Surveillance.ReportDecision b,@AuthenticationPrincipal Jwt j){return out(sur.decideReport(actor(j),key(k),id,req(b)));}

 @PostMapping("/health-ids/lookup") public ResponseEntity<Map<String,Object>> hidLookup(@RequestBody HealthIds.Lookup b,@AuthenticationPrincipal Jwt j){return ok(hid.lookup(actor(j),req(b)));}
 @PostMapping("/health-ids/match") public ResponseEntity<Map<String,Object>> hidMatch(@RequestBody HealthIds.Demographics b,@AuthenticationPrincipal Jwt j){return ok(hid.match(actor(j),req(b)));}
 @PostMapping("/health-ids/links") public ResponseEntity<Object> hidLink(@RequestHeader(value=K,required=false)String k,@RequestBody HealthIds.LinkRequest b,@AuthenticationPrincipal Jwt j){return out(hid.link(actor(j),key(k),req(b)));}
 @GetMapping("/health-ids/requests") public ResponseEntity<Map<String,Object>> hidRequests(@RequestParam(required=false)UUID patient,@AuthenticationPrincipal Jwt j){return ok(hid.requests(actor(j),patient));}
 @PostMapping("/health-ids/requests") public ResponseEntity<Object> hidRequest(@RequestHeader(value=K,required=false)String k,@RequestBody HealthIds.IssueRequest b,@AuthenticationPrincipal Jwt j){return out(hid.request(actor(j),key(k),req(b)));}
}
