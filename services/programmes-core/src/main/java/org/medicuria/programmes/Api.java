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
 private final Clock clock;private final Governance g;private final Exchange x;private final FacilitySettings settings;private final Surveillance sur;private final HealthIds hid;private final Care care;private final Coverage cov;private final UhcAdapters uhc;private final OwnerViews views;private final Indicators ind;private final IdentityMerges merges;
 public Api(Clock clock,Governance g,Exchange x,FacilitySettings settings,Surveillance sur,HealthIds hid,Care care,Coverage cov,UhcAdapters uhc,OwnerViews views,Indicators ind,IdentityMerges merges){this.merges=merges;this.uhc=uhc;this.views=views;this.ind=ind;this.care=care;this.cov=cov;this.hid=hid;this.clock=clock;this.g=g;this.x=x;this.settings=settings;this.sur=sur;}
 /** Part B programme pages: read-only overviews (MAL-F-P01 breakdown, surveillance board). Field injection keeps the constructor above unchanged. */
 @org.springframework.beans.factory.annotation.Autowired private ProgrammeOverviews overviews;
 @GetMapping("/mal/overview/breakdown") public ResponseEntity<Map<String,Object>> malBreakdown(@RequestParam(required=false)Integer months,@AuthenticationPrincipal Jwt j){return ok(overviews.malBreakdown(actor(j),months));}
 @GetMapping("/sur/weekly") public ResponseEntity<Map<String,Object>> surWeekly(@AuthenticationPrincipal Jwt j){return ok(overviews.weeklyCounts(actor(j)));}
 @GetMapping("/uhc/preauthorisations") public ResponseEntity<Map<String,Object>> uhcPreauthorisations(@AuthenticationPrincipal Jwt j){return ok(views.preauthorisations(actor(j)));}
 private Actor actor(Jwt j){return Platform.actorFrom(j,clock.instant());}
 private static UUID key(String h){
  if(h==null)throw new Violation("idempotency_key_required");
  try{return UUID.fromString(h);}catch(IllegalArgumentException e){throw new Violation("idempotency_key_required");}
 }
 private static ResponseEntity<Object> out(Reply r){return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}
 private static <T> ResponseEntity<T> ok(T b){return ResponseEntity.ok().header("Cache-Control","no-store").body(b);}
 private static <T> T req(T b){if(b==null)throw new Violation("malformed_request");return b;}

 @org.springframework.beans.factory.annotation.Autowired private SecondJobs secondJobs;
 /** Which jobs may be the second person. BY_RIGHT: everybody who holds the right. */
 @GetMapping("/second-jobs") public ResponseEntity<Map<String,Object>> secondJobsView(@AuthenticationPrincipal Jwt j){return ok(secondJobs.settings(actor(j)));}
 @PostMapping("/second-jobs") public ResponseEntity<Object> secondJobsChoose(@RequestHeader(value=K,required=false)String k,@RequestBody SecondJobs.SecondJobsChange b,@AuthenticationPrincipal Jwt j){return out(secondJobs.choose(actor(j),key(k),b));}
 @GetMapping("/facility-settings") public ResponseEntity<Map<String,Object>> settingsView(@AuthenticationPrincipal Jwt j){return ok(settings.view(actor(j)));}
 @org.springframework.beans.factory.annotation.Autowired private SettingHistory settingHistory;
 /** Who changed which setting, from which value to which, and why; newest first. */
 @GetMapping("/facility-settings/history") public ResponseEntity<Map<String,Object>> settingsHistory(@RequestParam(required=false)Instant from,@RequestParam(required=false)Instant to,@RequestParam(required=false)UUID staff,@RequestParam(defaultValue="0")int offset,@RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt j){return ok(settingHistory.list(actor(j),from,to,staff,offset,limit));}
 @PostMapping("/facility-settings/{settingKey}") public ResponseEntity<Object> settingsChange(@PathVariable String settingKey,@RequestHeader(value=K,required=false)String k,@RequestBody FacilitySettings.Change b,@AuthenticationPrincipal Jwt j){return out(settings.change(actor(j),key(k),settingKey,req(b)));}
 @GetMapping("/facility-settings/proposals") public ResponseEntity<Map<String,Object>> settingsProposals(@AuthenticationPrincipal Jwt j){return ok(settings.proposals(actor(j)));}
 @PostMapping("/facility-settings/proposals/{id}/decision") public ResponseEntity<Object> settingsDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody FacilitySettings.ProposalDecision b,@AuthenticationPrincipal Jwt j){return out(settings.decide(actor(j),key(k),id,req(b)));}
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
 @PostMapping("/policies/{id}/resume") public ResponseEntity<Object> policyResume(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Governance.Revise b,@AuthenticationPrincipal Jwt j){return out(g.resumePolicy(actor(j),key(k),id,req(b)));}
 @PostMapping("/mappings/{id}/revision") public ResponseEntity<Object> mappingRevise(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Governance.Revise b,@AuthenticationPrincipal Jwt j){return out(g.reviseMapping(actor(j),key(k),id,req(b)));}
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
 @GetMapping("/inbox") public ResponseEntity<Map<String,Object>> inbox(@RequestParam(required=false)String state,@RequestParam(required=false)String dataset,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(x.inbox(actor(j),state,dataset,page,size));}
 @GetMapping("/inbox/{id}") public ResponseEntity<Map<String,Object>> feedback(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(x.feedback(actor(j),id));}
 @PostMapping("/inbox/{id}/decision") public ResponseEntity<Object> feedbackDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Exchange.FeedbackDecision b,@AuthenticationPrincipal Jwt j){return out(x.decideFeedback(actor(j),key(k),id,req(b)));}
 // ---- X-F-P07
 @GetMapping("/reconciliations") public ResponseEntity<Map<String,Object>> runs(@RequestParam(required=false)String dataset,@AuthenticationPrincipal Jwt j){return ok(x.runs(actor(j),dataset));}
 @PostMapping("/reconciliations") public ResponseEntity<Object> run(@RequestHeader(value=K,required=false)String k,@RequestBody Exchange.RunRequest b,@AuthenticationPrincipal Jwt j){return out(x.reconcile(actor(j),key(k),req(b)));}
 @GetMapping("/report-routes") public ResponseEntity<Map<String,Object>> routes(@AuthenticationPrincipal Jwt j){return ok(Map.of("items",g.routes(actor(j))));}
 @PostMapping("/report-routes") public ResponseEntity<Object> routePropose(@RequestHeader(value=K,required=false)String k,@RequestBody Governance.RouteRequest b,@AuthenticationPrincipal Jwt j){return out(g.proposeRoute(actor(j),key(k),req(b)));}
 @PostMapping("/report-routes/{id}/decision") public ResponseEntity<Object> routeDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Governance.Decision b,@AuthenticationPrincipal Jwt j){return out(g.decideRoute(actor(j),key(k),id,req(b)));}
 // ---- X-F-P08
 @GetMapping("/identity-links/counts") public ResponseEntity<Map<String,Object>> linkCounts(@AuthenticationPrincipal Jwt j){return ok(g.linkCounts(actor(j)));}
 @GetMapping("/identity-links") public ResponseEntity<Map<String,Object>> links(@RequestParam(required=false)UUID patient,@AuthenticationPrincipal Jwt j){return ok(g.links(actor(j),patient));}
 @PostMapping("/identity-links") public ResponseEntity<Object> linkPropose(@RequestHeader(value=K,required=false)String k,@RequestBody Governance.LinkRequest b,@AuthenticationPrincipal Jwt j){return out(g.proposeLink(actor(j),key(k),HealthIds.notTyped(req(b))));}
 @PostMapping("/identity-links/{id}/decision") public ResponseEntity<Object> linkDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Governance.LinkDecision b,@AuthenticationPrincipal Jwt j){return out(g.decideLink(actor(j),key(k),id,req(b)));}

 @GetMapping("/sur/conditions") public ResponseEntity<Map<String,Object>> surConditions(@AuthenticationPrincipal Jwt j){return ok(sur.conditions(actor(j)));}
 @PostMapping("/sur/conditions") public ResponseEntity<Object> surConditionCreate(@RequestHeader(value=K,required=false)String k,@RequestBody Surveillance.ConditionRequest b,@AuthenticationPrincipal Jwt j){return out(sur.proposeCondition(actor(j),key(k),req(b)));}
 @PostMapping("/sur/conditions/shipped-list") public ResponseEntity<Object> surConditionCatalogue(@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){return out(sur.loadCatalogue(actor(j),key(k)));}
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

 @PostMapping("/identity/merge-notices") public ResponseEntity<Object> mergeHandover(@RequestHeader(value=K,required=false)String k,@RequestBody IdentityMerges.Handover b,@AuthenticationPrincipal Jwt j){return out(merges.handover(actor(j),key(k),req(b)));}
 @GetMapping("/identity/merge-notices") public ResponseEntity<Map<String,Object>> mergeNotices(@RequestParam(required=false)UUID patient,@AuthenticationPrincipal Jwt j){return ok(merges.notices(actor(j),patient));}
 @PostMapping("/health-ids/lookup") public ResponseEntity<Map<String,Object>> hidLookup(@RequestBody HealthIds.Lookup b,@AuthenticationPrincipal Jwt j){return ok(hid.lookup(actor(j),req(b)));}
 @PostMapping("/health-ids/match") public ResponseEntity<Map<String,Object>> hidMatch(@RequestBody HealthIds.Demographics b,@AuthenticationPrincipal Jwt j){return ok(hid.match(actor(j),req(b)));}
 @PostMapping("/health-ids/links") public ResponseEntity<Object> hidLink(@RequestHeader(value=K,required=false)String k,@RequestBody HealthIds.LinkRequest b,@AuthenticationPrincipal Jwt j){return out(hid.link(actor(j),key(k),req(b)));}
 // Issued OHN Health IDs for up to 100 patients (comma list); read-only, RLS-scoped.
 @GetMapping("/identity/health-id-links") public ResponseEntity<Map<String,Object>> hidIssued(@RequestParam String patientRef,@AuthenticationPrincipal Jwt j){return ok(hid.issuedLinks(actor(j),patientRef));}
 @GetMapping("/health-ids/requests") public ResponseEntity<Map<String,Object>> hidRequests(@RequestParam(required=false)UUID patient,@AuthenticationPrincipal Jwt j){return ok(hid.requests(actor(j),patient));}
 @PostMapping("/health-ids/requests") public ResponseEntity<Object> hidRequest(@RequestHeader(value=K,required=false)String k,@RequestBody HealthIds.IssueRequest b,@AuthenticationPrincipal Jwt j){return out(hid.request(actor(j),key(k),req(b)));}
 // ---- approved programme code lists (MAL-F-P03, P04, P10, P12, P13; FIN-F-P13)
 @GetMapping("/code-lists") public ResponseEntity<Map<String,Object>> codeLists(@RequestParam String programme,@AuthenticationPrincipal Jwt j){return ok(care.codeLists(actor(j),programme));}
 @PostMapping("/code-lists") public ResponseEntity<Object> codeListCreate(@RequestHeader(value=K,required=false)String k,@RequestBody Care.CodeListRequest b,@AuthenticationPrincipal Jwt j){return out(care.proposeCodeList(actor(j),key(k),req(b)));}
 @PostMapping("/code-lists/{id}/decision") public ResponseEntity<Object> codeListDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Care.CodeListDecision b,@AuthenticationPrincipal Jwt j){return out(care.decideCodeList(actor(j),key(k),id,req(b)));}
 // ---- MAL-F-P01, P02, P03, P04, P07, P08, P09, P10, P12
 @GetMapping("/mal/overview") public ResponseEntity<Map<String,Object>> malOverview(@AuthenticationPrincipal Jwt j){return ok(care.overview(actor(j)));}
 @GetMapping("/mal/links") public ResponseEntity<Map<String,Object>> malLinks(@RequestParam(name="case",required=false)UUID caseId,@RequestParam(required=false)UUID patient,@RequestParam(required=false)String page,@AuthenticationPrincipal Jwt j){return ok(care.links(actor(j),caseId,patient,page));}
 @PostMapping("/mal/links") public ResponseEntity<Object> malLink(@RequestHeader(value=K,required=false)String k,@RequestBody Care.CareLinkRequest b,@AuthenticationPrincipal Jwt j){return out(care.link(actor(j),key(k),req(b)));}
 @PostMapping("/mal/links/{id}/withdraw") public ResponseEntity<Object> malLinkWithdraw(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Care.Withdraw b,@AuthenticationPrincipal Jwt j){return out(care.withdraw(actor(j),key(k),id,req(b)));}
 @PostMapping("/mal/lab-evidence") public ResponseEntity<Object> malLabEvidence(@RequestHeader(value=K,required=false)String k,@RequestBody Care.LabEvidence b,@AuthenticationPrincipal Jwt j){return out(care.labEvidence(actor(j),key(k),req(b)));}
 @GetMapping("/mal/outcomes") public ResponseEntity<Map<String,Object>> malAllOutcomes(@RequestParam(required=false)String status,@AuthenticationPrincipal Jwt j){return ok(care.allOutcomes(actor(j),status));}
 @GetMapping("/mal/cases/{id}/outcomes") public ResponseEntity<Map<String,Object>> malOutcomes(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(care.outcomes(actor(j),id));}
 @PostMapping("/mal/cases/{id}/outcomes") public ResponseEntity<Object> malOutcome(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Care.OutcomeRequest b,@AuthenticationPrincipal Jwt j){return out(care.proposeOutcome(actor(j),key(k),id,req(b)));}
 @PostMapping("/mal/outcomes/{id}/review") public ResponseEntity<Object> malOutcomeReview(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Care.OutcomeReview b,@AuthenticationPrincipal Jwt j){return out(care.reviewOutcome(actor(j),key(k),id,req(b)));}
 @GetMapping("/mal/commodities") public ResponseEntity<Map<String,Object>> malCommodities(@AuthenticationPrincipal Jwt j){return ok(views.commodities(actor(j)));}
 @GetMapping("/mal/interventions") public ResponseEntity<Map<String,Object>> malInterventions(@RequestParam(required=false)String kind,@RequestParam(required=false)UUID patient,@AuthenticationPrincipal Jwt j){return ok(care.interventions(actor(j),kind,patient));}
 @PostMapping("/mal/interventions") public ResponseEntity<Object> malIntervention(@RequestHeader(value=K,required=false)String k,@RequestBody Care.InterventionRequest b,@AuthenticationPrincipal Jwt j){return out(care.recordIntervention(actor(j),key(k),req(b)));}
 @PostMapping("/mal/interventions/{id}/void") public ResponseEntity<Object> malInterventionVoid(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Care.Withdraw b,@AuthenticationPrincipal Jwt j){return out(care.voidIntervention(actor(j),key(k),id,req(b)));}
 // ---- UHC-F-P01, P03, P09, P10, P11
 @GetMapping("/uhc/overview") public ResponseEntity<Map<String,Object>> uhcOverview(@AuthenticationPrincipal Jwt j){return ok(cov.overview(actor(j)));}
 @GetMapping("/uhc/applications") public ResponseEntity<Map<String,Object>> uhcApplications(@RequestParam(required=false)String kind,@RequestParam(required=false)UUID patient,@RequestParam(required=false)String status,@AuthenticationPrincipal Jwt j){return ok(cov.applications(actor(j),kind,patient,status));}
 @PostMapping("/uhc/applications") public ResponseEntity<Object> uhcSubmit(@RequestHeader(value=K,required=false)String k,@RequestBody Coverage.ApplicationRequest b,@AuthenticationPrincipal Jwt j){return out(cov.submit(actor(j),key(k),req(b)));}
 @PostMapping("/uhc/applications/{id}/review") public ResponseEntity<Object> uhcReview(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Coverage.ApplicationStep b,@AuthenticationPrincipal Jwt j){return out(cov.review(actor(j),key(k),id,req(b)));}
 @PostMapping("/uhc/applications/{id}/decision") public ResponseEntity<Object> uhcDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Coverage.ApplicationDecision b,@AuthenticationPrincipal Jwt j){return out(cov.decide(actor(j),key(k),id,req(b)));}
 @PostMapping("/uhc/applications/{id}/withdraw") public ResponseEntity<Object> uhcWithdraw(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Coverage.ApplicationStep b,@AuthenticationPrincipal Jwt j){return out(cov.withdraw(actor(j),key(k),id,req(b)));}
 @PostMapping("/uhc/applications/{id}/owner-record") public ResponseEntity<Object> uhcOwnerRecord(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Coverage.OwnerRecord b,@AuthenticationPrincipal Jwt j){return out(cov.ownerRecord(actor(j),key(k),id,req(b)));}
 // ---- UHC adapters: X-F-P01 configuration; UHC-F-P02 registry, P03 authority, P04 eligibility, P05 tariff; P08 stays closed
 @GetMapping("/uhc/adapters") public ResponseEntity<Map<String,Object>> uhcAdapters(@AuthenticationPrincipal Jwt j){return ok(uhc.adapters(actor(j)));}
 @PostMapping("/uhc/adapters") public ResponseEntity<Object> uhcAdapterDraft(@RequestHeader(value=K,required=false)String k,@RequestBody UhcAdapters.AdapterRequest b,@AuthenticationPrincipal Jwt j){return out(uhc.draftAdapter(actor(j),key(k),req(b)));}
 @PostMapping("/uhc/adapters/{id}/decision") public ResponseEntity<Object> uhcAdapterDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody UhcAdapters.Decision b,@AuthenticationPrincipal Jwt j){return out(uhc.decideAdapter(actor(j),key(k),id,req(b)));}
 @PostMapping("/uhc/adapters/{id}/stop") public ResponseEntity<Object> uhcAdapterStop(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody UhcAdapters.Decision b,@AuthenticationPrincipal Jwt j){return out(uhc.stopAdapter(actor(j),key(k),id,req(b)));}
 @GetMapping("/uhc/answers") public ResponseEntity<Map<String,Object>> uhcAnswers(@RequestParam(required=false)String kind,@RequestParam(required=false)UUID subject,@AuthenticationPrincipal Jwt j){return ok(uhc.calls(actor(j),kind,subject));}
 @PostMapping("/uhc/eligibility/check") public ResponseEntity<Object> uhcEligibility(@RequestHeader(value=K,required=false)String k,@RequestBody UhcAdapters.EligibilityCheck b,@AuthenticationPrincipal Jwt j){return out(uhc.checkEligibility(actor(j),key(k),req(b)));}
 @PostMapping("/uhc/registry/search") public ResponseEntity<Object> uhcRegistry(@RequestHeader(value=K,required=false)String k,@RequestBody UhcAdapters.RegistrySearch b,@AuthenticationPrincipal Jwt j){return out(uhc.searchRegistry(actor(j),key(k),req(b)));}
 @PostMapping("/uhc/authority/check") public ResponseEntity<Object> uhcAuthority(@RequestHeader(value=K,required=false)String k,@RequestBody UhcAdapters.AuthorityCheck b,@AuthenticationPrincipal Jwt j){return out(uhc.checkAuthority(actor(j),key(k),req(b)));}
 @PostMapping("/uhc/tariffs/lookup") public ResponseEntity<Object> uhcTariffLookup(@RequestHeader(value=K,required=false)String k,@RequestBody UhcAdapters.TariffLookup b,@AuthenticationPrincipal Jwt j){return out(uhc.lookupTariff(actor(j),key(k),req(b)));}
 @GetMapping("/uhc/tariffs") public ResponseEntity<Map<String,Object>> uhcTariffs(@RequestParam(required=false)String source,@AuthenticationPrincipal Jwt j){return ok(uhc.tariffs(actor(j),source));}
 @PostMapping("/uhc/tariffs") public ResponseEntity<Object> uhcTariffDraft(@RequestHeader(value=K,required=false)String k,@RequestBody UhcAdapters.TariffRequest b,@AuthenticationPrincipal Jwt j){return out(uhc.draftTariff(actor(j),key(k),req(b)));}
 @PostMapping("/uhc/tariffs/{id}/decision") public ResponseEntity<Object> uhcTariffDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody UhcAdapters.Decision b,@AuthenticationPrincipal Jwt j){return out(uhc.decideTariff(actor(j),key(k),id,req(b)));}
 @PostMapping("/uhc/tariffs/{id}/retire") public ResponseEntity<Object> uhcTariffRetire(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody UhcAdapters.Decision b,@AuthenticationPrincipal Jwt j){return out(uhc.retireTariff(actor(j),key(k),id,req(b)));}
 @GetMapping("/uhc/consumption") public ResponseEntity<Map<String,Object>> uhcConsumption(@AuthenticationPrincipal Jwt j){return ok(uhc.consumption(actor(j)));}
 // ---- FIN-F-P08, P09, P11, P12
 @GetMapping("/fin/receivables") public ResponseEntity<Map<String,Object>> finReceivables(@AuthenticationPrincipal Jwt j){return ok(views.payerAgeing(actor(j)));}
 @GetMapping("/fin/closes") public ResponseEntity<Map<String,Object>> finCloses(@AuthenticationPrincipal Jwt j){return ok(cov.closes(actor(j)));}
 @PostMapping("/fin/closes") public ResponseEntity<Object> finClose(@RequestHeader(value=K,required=false)String k,@RequestBody Coverage.CloseRequest b,@AuthenticationPrincipal Jwt j){return out(cov.proposeClose(actor(j),key(k),req(b)));}
 @PostMapping("/fin/closes/{id}/decision") public ResponseEntity<Object> finCloseDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Coverage.CloseDecision b,@AuthenticationPrincipal Jwt j){return out(cov.decideClose(actor(j),key(k),id,req(b)));}
 @GetMapping("/fin/remittances") public ResponseEntity<Map<String,Object>> finRemittances(@RequestParam(required=false)String status,@AuthenticationPrincipal Jwt j){return ok(cov.remittances(actor(j),status));}
 @PostMapping("/fin/remittances") public ResponseEntity<Object> finRemittance(@RequestHeader(value=K,required=false)String k,@RequestBody Coverage.RemittanceRequest b,@AuthenticationPrincipal Jwt j){return out(cov.recordRemittance(actor(j),key(k),req(b)));}
 @PostMapping("/fin/remittance-lines/{id}/proposal") public ResponseEntity<Object> finLineProposal(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Coverage.LineProposal b,@AuthenticationPrincipal Jwt j){return out(cov.proposeLine(actor(j),key(k),id,req(b)));}
 @PostMapping("/fin/remittance-lines/{id}/decision") public ResponseEntity<Object> finLineDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Coverage.LineDecision b,@AuthenticationPrincipal Jwt j){return out(cov.decideLine(actor(j),key(k),id,req(b)));}
 @GetMapping("/fin/cost-centres") public ResponseEntity<Map<String,Object>> finCostCentres(@AuthenticationPrincipal Jwt j){return ok(cov.costCentres(actor(j)));}
 @PostMapping("/fin/cost-centres") public ResponseEntity<Object> finCostCentre(@RequestHeader(value=K,required=false)String k,@RequestBody Coverage.CostCentreRequest b,@AuthenticationPrincipal Jwt j){return out(cov.addCostCentre(actor(j),key(k),req(b)));}
 @PostMapping("/fin/cost-snapshots") public ResponseEntity<Object> finSnapshot(@RequestHeader(value=K,required=false)String k,@RequestBody Coverage.SnapshotRequest b,@AuthenticationPrincipal Jwt j){return out(cov.draftSnapshot(actor(j),key(k),req(b)));}
 @PostMapping("/fin/cost-snapshots/{id}/decision") public ResponseEntity<Object> finSnapshotDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Coverage.SnapshotDecision b,@AuthenticationPrincipal Jwt j){return out(cov.decideSnapshot(actor(j),key(k),id,req(b)));}
 // ---- programme indicator definitions (MAL-F-P01, UHC-F-P12, FIN-F-P13); values are computed and read in M28
 @GetMapping("/indicators") public ResponseEntity<Map<String,Object>> indicators(@RequestParam String page,@AuthenticationPrincipal Jwt j){return ok(ind.definitions(actor(j),page));}
 @PostMapping("/indicators") public ResponseEntity<Object> indicatorPropose(@RequestHeader(value=K,required=false)String k,@RequestBody Indicators.DefinitionRequest b,@AuthenticationPrincipal Jwt j){return out(ind.propose(actor(j),key(k),req(b)));}
 @PostMapping("/indicators/{id}/decision") public ResponseEntity<Object> indicatorDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Indicators.DefinitionDecision b,@AuthenticationPrincipal Jwt j){return out(ind.decide(actor(j),key(k),id,req(b)));}
 @PostMapping("/indicators/{id}/retire") public ResponseEntity<Object> indicatorRetire(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody Indicators.DefinitionDecision b,@AuthenticationPrincipal Jwt j){return out(ind.retire(actor(j),key(k),id,req(b)));}
 // ---- FIN-F-P13: M19 expenditure feed
 @GetMapping("/fin/expenditure-feeds") public ResponseEntity<Map<String,Object>> finFeeds(@AuthenticationPrincipal Jwt j){return ok(ind.feeds(actor(j)));}
 @PostMapping("/fin/expenditure-feeds") public ResponseEntity<Object> finFeed(@RequestHeader(value=K,required=false)String k,@RequestBody Indicators.FeedRequest b,@AuthenticationPrincipal Jwt j){return out(ind.recordFeed(actor(j),key(k),req(b)));}
 // ---- Drawn programme registers, part A (Registers, V097): check-in exceptions, fever, community events and visits, investigations, contacts,
 // district feedback, benefit estimates, covered services used, and the computed use and access report. Field injection keeps the constructor unchanged.
 @org.springframework.beans.factory.annotation.Autowired private Registers reg;
 @GetMapping("/registers/{register}") public ResponseEntity<Map<String,Object>> registerList(@PathVariable String register,@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(reg.list(actor(j),register,status,page,size));}
 @PostMapping("/registers/{register}") public ResponseEntity<Object> registerCreate(@PathVariable String register,@RequestHeader(value=K,required=false)String k,@RequestBody Registers.RegisterEntry b,@AuthenticationPrincipal Jwt j){return out(reg.create(actor(j),key(k),register,req(b)));}
 @GetMapping("/registers/{register}/{id}") public ResponseEntity<Map<String,Object>> registerRecord(@PathVariable String register,@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(reg.history(actor(j),register,id));}
 @PostMapping("/registers/{register}/{id}/{step}") public ResponseEntity<Object> registerStep(@PathVariable String register,@PathVariable UUID id,@PathVariable String step,@RequestHeader(value=K,required=false)String k,@RequestBody Registers.RegisterStep b,@AuthenticationPrincipal Jwt j){return out(reg.step(actor(j),key(k),register,id,step,req(b)));}
 // ---- HIV and tuberculosis follow-up and the missed-visit list (FollowUps, V107).
 @org.springframework.beans.factory.annotation.Autowired private FollowUps followUps;
 @GetMapping("/follow-up") public ResponseEntity<Map<String,Object>> followUpList(@RequestParam(required=false)String programme,@RequestParam(required=false)String state,@RequestParam(required=false)UUID patient,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(followUps.list(actor(j),programme,state,patient,page,size));}
 @PostMapping("/follow-up") public ResponseEntity<Object> followUpEnrol(@RequestHeader(value=K,required=false)String k,@RequestBody FollowUps.Enrol b,@AuthenticationPrincipal Jwt j){return out(followUps.enrol(actor(j),key(k),req(b)));}
 @GetMapping("/follow-up/{id}") public ResponseEntity<Map<String,Object>> followUpDetail(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(followUps.detail(actor(j),id));}
 @PostMapping("/follow-up/{id}/entries") public ResponseEntity<Object> followUpEntry(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody FollowUps.Entry b,@AuthenticationPrincipal Jwt j){return out(followUps.entry(actor(j),key(k),id,req(b)));}
 @PostMapping("/follow-up/{id}/end") public ResponseEntity<Object> followUpEnd(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody FollowUps.End b,@AuthenticationPrincipal Jwt j){return out(followUps.end(actor(j),key(k),id,req(b)));}
 // ---- Drawn sign-off steps and corrections on MAL care links and interventions (DrawnSteps, V100). The source records are never changed here.
 @org.springframework.beans.factory.annotation.Autowired private DrawnSteps drawn;
 @GetMapping("/drawn/{screen}") public ResponseEntity<Map<String,Object>> drawnList(@PathVariable String screen,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(drawn.list(actor(j),screen,page,size));}
 @GetMapping("/drawn/{screen}/{id}") public ResponseEntity<Map<String,Object>> drawnHistory(@PathVariable String screen,@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(drawn.history(actor(j),screen,id));}
 @PostMapping("/drawn/{screen}/{id}/corrections") public ResponseEntity<Object> drawnCorrect(@PathVariable String screen,@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody DrawnSteps.Correction b,@AuthenticationPrincipal Jwt j){return out(drawn.correct(actor(j),key(k),screen,id,req(b)));}
 // ---- Drawn steps on computed or owner-module rows (KeyedSteps, V103): the row is named by its key in the body.
 @org.springframework.beans.factory.annotation.Autowired private KeyedSteps keyed;
 @GetMapping("/keyed/{screen}") public ResponseEntity<Map<String,Object>> keyedList(@PathVariable String screen,@AuthenticationPrincipal Jwt j){return ok(keyed.list(actor(j),screen));}
 @PostMapping("/keyed/{screen}/{step}") public ResponseEntity<Object> keyedStep(@PathVariable String screen,@PathVariable String step,@RequestHeader(value=K,required=false)String k,@RequestBody KeyedSteps.KeyedStep b,@AuthenticationPrincipal Jwt j){return out(keyed.step(actor(j),key(k),screen,step,req(b)));}
 @PostMapping("/drawn/{screen}/{id}/{step}") public ResponseEntity<Object> drawnStep(@PathVariable String screen,@PathVariable UUID id,@PathVariable String step,@RequestHeader(value=K,required=false)String k,@RequestBody DrawnSteps.DrawnStep b,@AuthenticationPrincipal Jwt j){return out(drawn.step(actor(j),key(k),screen,id,step,req(b)));}
 @GetMapping("/uhc/access-report") public ResponseEntity<Map<String,Object>> uhcAccessReport(@RequestParam(required=false)Integer months,@RequestParam(required=false)String zone,@AuthenticationPrincipal Jwt j){return ok(reg.accessReport(actor(j),months,zone));}
}
