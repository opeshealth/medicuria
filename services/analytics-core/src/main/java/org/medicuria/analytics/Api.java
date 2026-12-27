package org.medicuria.analytics;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.analytics.Db.Reply;
import org.medicuria.analytics.domain.Domain.*;

/** Versioned API /api/v1/analytics. Contract: contracts/openapi/medicuria-m28-analytics-v1.yaml (generated from this class). */
@RestController
@RequestMapping("/api/v1/analytics")
public class Api {
 private final Clock clock;
 private final FacilitySettings settings;
 private final IngestService ingest;
 private final MetricService metrics;
 private final ReportService reports;
 private final ProgrammeIndicatorService programmes;
 private final StatReportService stats;
 public Api(Clock clock,IngestService ingest,MetricService metrics,ReportService reports,FacilitySettings settings,ProgrammeIndicatorService programmes,StatReportService stats){this.stats=stats;this.programmes=programmes;this.settings=settings;this.clock=clock;this.ingest=ingest;this.metrics=metrics;this.reports=reports;}
 private Actor actor(Jwt j){return Platform.actorFrom(j,clock.instant());}
 private static UUID key(String h){
  if(h==null)throw new Violation("idempotency_key_required");
  try{
   UUID id=UUID.fromString(h);
   if(!id.toString().equalsIgnoreCase(h))throw new Violation("idempotency_key_required");
   return id;
  }catch(IllegalArgumentException e){throw new Violation("idempotency_key_required");}
 }
 private static ResponseEntity<Object> out(Reply r){return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}
 private static <T> ResponseEntity<T> ok(T b){return ResponseEntity.ok().header("Cache-Control","no-store").body(b);}
 private static <T> T req(T b){if(b==null)throw new Violation("malformed_request");return b;}

 // ---- hospital settings
 @GetMapping("/facility-settings") public ResponseEntity<Map<String,Object>> settingsView(@AuthenticationPrincipal Jwt j){return ok(settings.view(actor(j)));}
 /** How the patients in the wards are counted: read with every inpatient figure, so every person of the hospital may read it. */
 @GetMapping("/facility-settings/counting") public ResponseEntity<Map<String,Object>> settingsCounting(@AuthenticationPrincipal Jwt j){return ok(settings.counting(Platform.memberFrom(j,clock.instant())));}
 @org.springframework.beans.factory.annotation.Autowired private SettingHistory settingHistory;
 /** Who changed which setting, from which value to which, and why; newest first. */
 @GetMapping("/facility-settings/history") public ResponseEntity<Map<String,Object>> settingsHistory(@RequestParam(required=false)Instant from,@RequestParam(required=false)Instant to,@RequestParam(required=false)UUID staff,@RequestParam(defaultValue="0")int offset,@RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt j){return ok(settingHistory.list(actor(j),from,to,staff,offset,limit));}
 @PostMapping("/facility-settings/{settingKey}") public ResponseEntity<Object> settingsChange(@PathVariable String settingKey,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody FacilitySettings.Change b,@AuthenticationPrincipal Jwt j){return out(settings.change(actor(j),key(k),settingKey,req(b)));}
 /** The second person decides on switching off a rule that asks for a second person. */
 @PostMapping("/facility-settings/{settingKey}/decision") public ResponseEntity<Object> settingsDecide(@PathVariable String settingKey,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody FacilitySettings.SettingDecision b,@AuthenticationPrincipal Jwt j){return out(settings.decide(actor(j),key(k),settingKey,req(b)));}
 private static final String K="Idempotency-Key";

 // ---- sources, freshness, ingestion
 @GetMapping("/sources") public ResponseEntity<List<Map<String,Object>>> sources(@AuthenticationPrincipal Jwt j){return ok(ingest.sources(actor(j)));}
 @PostMapping("/sources") public ResponseEntity<Object> registerSource(@RequestHeader(value=K,required=false)String k,@RequestBody IngestService.SourceRequest b,@AuthenticationPrincipal Jwt j){return out(ingest.register(actor(j),key(k),req(b)));}
 @PostMapping("/sources/{id}/verification") public ResponseEntity<Object> verifySource(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody IngestService.Decision b,@AuthenticationPrincipal Jwt j){return out(ingest.verify(actor(j),key(k),id,req(b)));}
 @PostMapping("/sources/{id}/suspension") public ResponseEntity<Object> suspendSource(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody IngestService.Decision b,@AuthenticationPrincipal Jwt j){return out(ingest.suspend(actor(j),key(k),id,req(b)));}
 @PostMapping("/sources/{id}/resubmission") public ResponseEntity<Object> resubmitSource(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody IngestService.Resubmission b,@AuthenticationPrincipal Jwt j){return out(ingest.resubmit(actor(j),key(k),id,req(b)));}
 @GetMapping("/feed-sources") public ResponseEntity<Map<String,Object>> feedSources(@AuthenticationPrincipal Jwt j){return ok(ingest.feedSources(actor(j)));}
 @GetMapping("/feed-settings") public ResponseEntity<Map<String,Object>> feedSettings(@AuthenticationPrincipal Jwt j){return ok(ingest.feedSettings(actor(j)));}
 @PostMapping("/feed-settings") public ResponseEntity<Object> saveFeedSettings(@RequestHeader(value=K,required=false)String k,@RequestBody IngestService.FeedSettingsRequest b,@AuthenticationPrincipal Jwt j){return out(ingest.saveFeedSettings(actor(j),key(k),req(b)));}
 @PostMapping("/sources/{id}/credentials") public ResponseEntity<Object> issueSourceCredential(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){return out(ingest.issueCredential(actor(j),key(k),id));}
 @GetMapping("/freshness") public ResponseEntity<List<Map<String,Object>>> freshness(@AuthenticationPrincipal Jwt j){return ok(ingest.freshness(actor(j)));}
 @PostMapping("/sources/{id}/events") public ResponseEntity<Object> ingestEvents(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestHeader(value="X-Feed-Credential",required=false)String credential,@RequestBody IngestService.IngestRequest b,@AuthenticationPrincipal Jwt j){return out(ingest.ingest(actor(j),key(k),id,credential,req(b)));}
 @GetMapping("/quarantine") public ResponseEntity<Map<String,Object>> quarantine(@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(ingest.quarantine(actor(j),page,size));}
 @PostMapping("/quarantine/{id}/retry") public ResponseEntity<Object> retry(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){return out(ingest.retry(actor(j),key(k),id));}
 @PostMapping("/quarantine/{id}/discard") public ResponseEntity<Object> discard(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody IngestService.DiscardRequest b,@AuthenticationPrincipal Jwt j){return out(ingest.discard(actor(j),key(k),id,req(b)));}
 @PostMapping("/sources/{id}/rebuild") public ResponseEntity<Object> rebuild(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody IngestService.Transition b,@AuthenticationPrincipal Jwt j){return out(ingest.rebuild(actor(j),key(k),id,req(b)));}

 // ---- metrics, dashboard, analytics
 @GetMapping("/metrics") public ResponseEntity<Map<String,Object>> metricList(@RequestParam(required=false)String domain,@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(metrics.list(actor(j),domain,status,page,size));}
 @PostMapping("/metrics") public ResponseEntity<Object> metricCreate(@RequestHeader(value=K,required=false)String k,@RequestBody MetricService.MetricRequest b,@AuthenticationPrincipal Jwt j){return out(metrics.create(actor(j),key(k),req(b)));}
 @PostMapping("/metrics/{id}/decision") public ResponseEntity<Object> metricDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody MetricService.Decision b,@AuthenticationPrincipal Jwt j){return out(metrics.decide(actor(j),key(k),id,req(b)));}
 @GetMapping("/suppression-policies") public ResponseEntity<Map<String,Object>> policyList(@RequestParam(required=false)String domain,@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(metrics.listPolicies(actor(j),domain,status,page,size));}
 @PostMapping("/suppression-policies") public ResponseEntity<Object> policyCreate(@RequestHeader(value=K,required=false)String k,@RequestBody MetricService.PolicyRequest b,@AuthenticationPrincipal Jwt j){return out(metrics.createPolicy(actor(j),key(k),req(b)));}
 @PostMapping("/suppression-policies/{id}/decision") public ResponseEntity<Object> policyDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody MetricService.PolicyDecision b,@AuthenticationPrincipal Jwt j){return out(metrics.decidePolicy(actor(j),key(k),id,req(b)));}
 @PostMapping("/metrics/{id}/values") public ResponseEntity<Object> metricCompute(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody MetricService.ComputeRequest b,@AuthenticationPrincipal Jwt j){return out(metrics.compute(actor(j),key(k),id,req(b)));}
 @GetMapping("/metric-values") public ResponseEntity<Map<String,Object>> metricValues(@RequestParam String domain,@RequestParam(required=false)String metricKey,
   @RequestParam(required=false)@DateTimeFormat(iso=DateTimeFormat.ISO.DATE)LocalDate from,@RequestParam(required=false)@DateTimeFormat(iso=DateTimeFormat.ISO.DATE)LocalDate to,
   @RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="50")int size,@AuthenticationPrincipal Jwt j){return ok(metrics.read(actor(j),domain,metricKey,from,to,page,size));}
 @GetMapping("/dashboard") public ResponseEntity<Map<String,Object>> dashboard(@AuthenticationPrincipal Jwt j){return ok(metrics.dashboard(actor(j),ingest));}
 @GetMapping("/cell-aggregates") public ResponseEntity<Map<String,Object>> cellAggregates(@RequestParam String metricKey,@RequestParam @DateTimeFormat(iso=DateTimeFormat.ISO.DATE)LocalDate from,
   @RequestParam @DateTimeFormat(iso=DateTimeFormat.ISO.DATE)LocalDate to,@AuthenticationPrincipal Jwt j){return ok(metrics.cellAggregate(actor(j),metricKey,from,to));}

 // ---- reports, runs, schedules
 @GetMapping("/reports") public ResponseEntity<Map<String,Object>> reportList(@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(reports.listReports(actor(j),status,page,size));}
 @PostMapping("/reports") public ResponseEntity<Object> reportCreate(@RequestHeader(value=K,required=false)String k,@RequestBody ReportService.ReportRequest b,@AuthenticationPrincipal Jwt j){return out(reports.createReport(actor(j),key(k),req(b)));}
 @PostMapping("/reports/{id}/decision") public ResponseEntity<Object> reportDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody ReportService.Decision b,@AuthenticationPrincipal Jwt j){return out(reports.decideReport(actor(j),key(k),id,req(b)));}
 @PostMapping("/reports/{id}/runs") public ResponseEntity<Object> requestRun(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody ReportService.RunRequest b,@AuthenticationPrincipal Jwt j){return out(reports.requestRun(actor(j),key(k),id,req(b)));}
 @PostMapping("/reports/{id}/schedule") public ResponseEntity<Object> schedule(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody ReportService.ScheduleRequest b,@AuthenticationPrincipal Jwt j){return out(reports.schedule(actor(j),key(k),id,req(b)));}
 @GetMapping("/schedules") public ResponseEntity<Map<String,Object>> schedules(@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(reports.listSchedules(actor(j),page,size));}
 @PostMapping("/schedules/run-due") public ResponseEntity<Object> runDue(@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){return out(reports.runDue(actor(j),key(k)));}
 // ---- drawing 18: stop or start a schedule, stop offering a report, retire an indicator
 @PostMapping("/schedules/{id}/enabled") public ResponseEntity<Object> scheduleSwitch(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody ReportService.ScheduleSwitch b,@AuthenticationPrincipal Jwt j){return out(reports.switchSchedule(actor(j),key(k),id,req(b)));}
 @PostMapping("/reports/{id}/retirement") public ResponseEntity<Object> reportRetire(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody ReportService.Retirement b,@AuthenticationPrincipal Jwt j){return out(reports.retireReport(actor(j),key(k),id,req(b)));}
 @PostMapping("/metrics/{id}/retirement") public ResponseEntity<Object> metricRetire(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody MetricService.Retirement b,@AuthenticationPrincipal Jwt j){return out(metrics.retire(actor(j),key(k),id,req(b)));}
 @PostMapping("/runs/process") public ResponseEntity<Object> process(@RequestHeader(value=K,required=false)String k,@RequestParam(defaultValue="10")int limit,@AuthenticationPrincipal Jwt j){return out(reports.processQueued(actor(j),key(k),limit));}
 @GetMapping("/runs") public ResponseEntity<Map<String,Object>> runs(@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(reports.listRuns(actor(j),status,page,size));}
 @GetMapping("/runs/{id}") public ResponseEntity<Map<String,Object>> run(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(reports.getRun(actor(j),id));}

 // ---- exports
 @PostMapping("/runs/{id}/exports") public ResponseEntity<Object> exportRequest(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody ReportService.ExportRequest b,@AuthenticationPrincipal Jwt j){return out(reports.requestExport(actor(j),key(k),id,req(b)));}
 @GetMapping("/exports") public ResponseEntity<Map<String,Object>> exportList(@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(reports.listExports(actor(j),status,page,size));}
 @PostMapping("/exports/{id}/decision") public ResponseEntity<Object> exportDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody ReportService.ExportDecision b,@AuthenticationPrincipal Jwt j){return out(reports.decideExport(actor(j),key(k),id,req(b)));}
 @PostMapping("/exports/{id}/download") public ResponseEntity<Object> exportDownload(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){return out(reports.download(actor(j),key(k),id));}
 @PostMapping("/outputs") public ResponseEntity<Object> outputRecord(@RequestHeader(value=K,required=false)String k,@RequestBody ReportService.OutputRequest b,@AuthenticationPrincipal Jwt j){return out(reports.recordOutput(actor(j),key(k),req(b)));}
 @PostMapping("/exports/expire-due") public ResponseEntity<Object> exportExpire(@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){return out(reports.expireDue(actor(j),key(k)));}
 // ---- programme indicators (MAL-F-P01, UHC-F-P12, FIN-F-P13) from definitions approved in programmes-core
 @GetMapping("/programme-indicators") public ResponseEntity<Map<String,Object>> programmeIndicators(@RequestParam String pageId,
   @RequestParam(required=false)@DateTimeFormat(iso=DateTimeFormat.ISO.DATE)LocalDate from,@RequestParam(required=false)@DateTimeFormat(iso=DateTimeFormat.ISO.DATE)LocalDate to,
   @AuthenticationPrincipal Jwt j){return ok(programmes.read(actor(j),pageId,from,to));}
 @PostMapping("/programme-indicators/{id}/values") public ResponseEntity<Object> programmeIndicatorCompute(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,
   @RequestBody ProgrammeIndicatorService.ComputeRequest b,@AuthenticationPrincipal Jwt j){return out(programmes.compute(actor(j),key(k),id,req(b)));}
 // ---- hospital statistician: report types, signed report instances and their revisions, calendar, register totals, correction requests
 @GetMapping("/stat-report-types") public ResponseEntity<List<Map<String,Object>>> statTypes(@AuthenticationPrincipal Jwt j){return ok(stats.types(actor(j)));}
 @GetMapping("/stat-reports") public ResponseEntity<Map<String,Object>> statList(@RequestParam(required=false)String type,@RequestParam(required=false)String status,
   @RequestParam(required=false)@DateTimeFormat(iso=DateTimeFormat.ISO.DATE)LocalDate from,@RequestParam(required=false)@DateTimeFormat(iso=DateTimeFormat.ISO.DATE)LocalDate to,
   @RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(stats.list(actor(j),type,status,from,to,page,size));}
 @GetMapping("/stat-reports/{id}") public ResponseEntity<Map<String,Object>> statGet(@PathVariable UUID id,@RequestParam(defaultValue="true")boolean withContent,@AuthenticationPrincipal Jwt j){return ok(stats.get(actor(j),id,withContent));}
 @GetMapping("/stat-reports/{id}/content") public ResponseEntity<Map<String,Object>> statContentPage(@PathVariable UUID id,@RequestParam(required=false)Integer offset,@RequestParam(required=false)Integer limit,
   @AuthenticationPrincipal Jwt j){return ok(stats.content(actor(j),id,offset,limit));}
 // ---- assigned report forms: append-only versions, and which one is in force from which month
 @GetMapping("/stat-templates") public ResponseEntity<Map<String,Object>> statTemplates(@RequestParam(required=false)String reportType,@AuthenticationPrincipal Jwt j){return ok(stats.listTemplates(actor(j),reportType));}
 @GetMapping("/stat-templates/active") public ResponseEntity<Map<String,Object>> statTemplateActive(@RequestParam(required=false)String reportType,@RequestParam(required=false)String period,@AuthenticationPrincipal Jwt j){
  return ok(stats.activeTemplate(actor(j),reportType,period));}
 @GetMapping("/stat-templates/{id}") public ResponseEntity<Map<String,Object>> statTemplate(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(stats.getTemplate(actor(j),id));}
 @PostMapping("/stat-templates") public ResponseEntity<Object> statTemplateCreate(@RequestHeader(value=K,required=false)String k,@RequestBody StatReportService.TemplateRequest b,@AuthenticationPrincipal Jwt j){return out(stats.createTemplate(actor(j),key(k),req(b)));}
 @PostMapping("/stat-templates/{id}/activation") public ResponseEntity<Object> statTemplateActivate(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StatReportService.ActivationRequest b,@AuthenticationPrincipal Jwt j){return out(stats.activate(actor(j),key(k),id,req(b)));}
 // ---- DHIS2: the data value set of a signed report, and the record of each manual upload (nothing is sent from this service)
 @GetMapping("/stat-reports/{id}/dhis2") public ResponseEntity<Map<String,Object>> statDhis2(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(stats.dhis2(actor(j),id));}
 @PostMapping("/stat-reports/{id}/transmission") public ResponseEntity<Object> statTransmit(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StatReportService.TransmissionRequest b,@AuthenticationPrincipal Jwt j){return out(stats.transmit(actor(j),key(k),id,req(b)));}
 @PostMapping("/stat-reports/{id}/transmission/{tid}/outcome") public ResponseEntity<Object> statTransmissionOutcome(@PathVariable UUID id,@PathVariable UUID tid,@RequestHeader(value=K,required=false)String k,
   @RequestBody StatReportService.OutcomeRequest b,@AuthenticationPrincipal Jwt j){return out(stats.outcome(actor(j),key(k),id,tid,req(b)));}
 @GetMapping("/stat-reports/{id}/transmissions") public ResponseEntity<Map<String,Object>> statTransmissions(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(stats.listTransmissions(actor(j),id));}
 @PostMapping("/stat-reports") public ResponseEntity<Object> statCreate(@RequestHeader(value=K,required=false)String k,@RequestBody StatReportService.CreateRequest b,@AuthenticationPrincipal Jwt j){return out(stats.create(actor(j),key(k),req(b)));}
 @PostMapping("/stat-reports/{id}/content") public ResponseEntity<Object> statContent(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StatReportService.ContentRequest b,@AuthenticationPrincipal Jwt j){return out(stats.replaceContent(actor(j),key(k),id,req(b)));}
 @PostMapping("/stat-reports/{id}/ready") public ResponseEntity<Object> statReady(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StatReportService.ReadyRequest b,@AuthenticationPrincipal Jwt j){return out(stats.ready(actor(j),key(k),id,req(b)));}
 @PostMapping("/stat-reports/{id}/decision") public ResponseEntity<Object> statDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StatReportService.Decision b,@AuthenticationPrincipal Jwt j){return out(stats.decide(actor(j),key(k),id,req(b)));}
 @PostMapping("/stat-reports/{id}/submission") public ResponseEntity<Object> statSubmission(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StatReportService.Submission b,@AuthenticationPrincipal Jwt j){return out(stats.submit(actor(j),key(k),id,req(b)));}
 @PostMapping("/stat-reports/{id}/acknowledgement") public ResponseEntity<Object> statAcknowledgement(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StatReportService.Acknowledgement b,@AuthenticationPrincipal Jwt j){return out(stats.acknowledge(actor(j),key(k),id,req(b)));}
 @PostMapping("/stat-reports/{id}/revision") public ResponseEntity<Object> statRevision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StatReportService.RevisionRequest b,@AuthenticationPrincipal Jwt j){return out(stats.revise(actor(j),key(k),id,req(b)));}
 @GetMapping("/stat-calendar") public ResponseEntity<Map<String,Object>> statCalendar(@RequestParam @DateTimeFormat(iso=DateTimeFormat.ISO.DATE)LocalDate from,@RequestParam @DateTimeFormat(iso=DateTimeFormat.ISO.DATE)LocalDate to,@AuthenticationPrincipal Jwt j){return ok(stats.calendar(actor(j),from,to));}
 @GetMapping("/stat-manual-entries") public ResponseEntity<Map<String,Object>> statManualList(@RequestParam(required=false)String area,@RequestParam(required=false)@DateTimeFormat(iso=DateTimeFormat.ISO.DATE)LocalDate from,@RequestParam(required=false)@DateTimeFormat(iso=DateTimeFormat.ISO.DATE)LocalDate to,
   @RequestParam(required=false)String status,@AuthenticationPrincipal Jwt j){return ok(stats.listManual(actor(j),area,from,to,status));}
 @PostMapping("/stat-manual-entries") public ResponseEntity<Object> statManualEnter(@RequestHeader(value=K,required=false)String k,@RequestBody StatReportService.ManualEntryRequest b,@AuthenticationPrincipal Jwt j){return out(stats.enterManual(actor(j),key(k),req(b)));}
 @PostMapping("/stat-manual-entries/{id}/review") public ResponseEntity<Object> statManualReview(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StatReportService.Review b,@AuthenticationPrincipal Jwt j){return out(stats.reviewManual(actor(j),key(k),id,req(b)));}
 @GetMapping("/stat-corrections") public ResponseEntity<Map<String,Object>> statCorrectionList(@RequestParam(required=false)String status,@RequestParam(required=false)String area,@AuthenticationPrincipal Jwt j){return ok(stats.listCorrections(actor(j),status,area));}
 @PostMapping("/stat-corrections") public ResponseEntity<Object> statCorrectionRaise(@RequestHeader(value=K,required=false)String k,@RequestBody StatReportService.CorrectionRequest b,@AuthenticationPrincipal Jwt j){return out(stats.raiseCorrection(actor(j),key(k),req(b)));}
 @PostMapping("/stat-corrections/{id}/request") public ResponseEntity<Object> statCorrectionRequest(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StatReportService.CorrectionAsk b,@AuthenticationPrincipal Jwt j){return out(stats.requestCorrection(actor(j),key(k),id,req(b)));}
 @PostMapping("/stat-templates/{id}/retirement") public ResponseEntity<Object> statTemplateRetire(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StatReportService.Retirement b,@AuthenticationPrincipal Jwt j){return out(stats.retireTemplate(actor(j),key(k),id,req(b)));}
 @PostMapping("/stat-corrections/{id}/resolution") public ResponseEntity<Object> statCorrectionResolve(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StatReportService.Resolution b,@AuthenticationPrincipal Jwt j){return out(stats.resolveCorrection(actor(j),key(k),id,req(b)));}
}
