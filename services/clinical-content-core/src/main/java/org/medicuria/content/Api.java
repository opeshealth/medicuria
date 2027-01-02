package org.medicuria.content;

import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.content.Db.Reply;
import org.medicuria.content.domain.Domain.*;

/** Versioned API /api/v1/content. Contract: contracts/openapi/medicuria-m30-content-v1.yaml. */
@RestController
@RequestMapping("/api/v1/content")
public class Api {
 private final Clock clock;
 private final TerminologyService terms;
 private final FormularyService formulary;
 private final PackageService packages;
 private final ActivationService activations;
 private final GovernanceService governance;
 @org.springframework.beans.factory.annotation.Autowired private StockListService stock;

 public Api(Clock clock,TerminologyService terms,FormularyService formulary,PackageService packages,ActivationService activations,GovernanceService governance){
  this.clock=clock;this.terms=terms;this.formulary=formulary;this.packages=packages;this.activations=activations;this.governance=governance;
 }
 private Actor actor(Jwt jwt){return Platform.actorFrom(jwt,clock.instant());}
 private static UUID key(String h){
  if(h==null)throw new Violation("idempotency_key_required");
  try{return UUID.fromString(h);}catch(IllegalArgumentException e){throw new Violation("idempotency_key_required");}
 }
 private static ResponseEntity<Object> out(Reply r){return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}
 private static <T> ResponseEntity<T> ok(T b){return ResponseEntity.ok().header("Cache-Control","no-store").body(b);}
 private static <T> T req(T b){if(b==null)throw new Violation("malformed_request");return b;}
 private static final String K="Idempotency-Key";

 // ---------------------------------------------------------------- M30-S01 terminology
 @GetMapping("/code-systems")
 public ResponseEntity<Map<String,Object>> systems(@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){
  return ok(terms.systems(actor(j),page,size));
 }
 @PostMapping("/code-systems")
 public ResponseEntity<Object> createSystem(@RequestHeader(value=K,required=false)String k,@RequestBody TerminologyService.SystemRequest b,@AuthenticationPrincipal Jwt j){
  return out(terms.createSystem(actor(j),key(k),req(b)));
 }
 @GetMapping("/code-systems/{id}/versions")
 public ResponseEntity<List<Map<String,Object>>> versions(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(terms.versions(actor(j),id));}
 @PostMapping("/code-systems/{id}/imports")
 public ResponseEntity<Object> importVersion(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody TerminologyService.ImportRequest b,@AuthenticationPrincipal Jwt j){
  return out(terms.importVersion(actor(j),key(k),id,req(b)));
 }
 /** Drawing 15: one local term added through a new checked version (Idempotency-Key replays). */
 @PostMapping("/code-systems/{id}/terms")
 public ResponseEntity<Object> addTerm(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody TerminologyService.TermAdd b,@AuthenticationPrincipal Jwt j){
  return out(terms.addTerm(actor(j),key(k),id,req(b)));
 }
 /** Drawing 15: one term set DEPRECATED (never removed) through a new checked version. */
 @PostMapping("/code-systems/{id}/terms/{code}/retirement")
 public ResponseEntity<Object> retireTerm(@PathVariable UUID id,@PathVariable String code,@RequestHeader(value=K,required=false)String k,@RequestBody TerminologyService.TermRetire b,@AuthenticationPrincipal Jwt j){
  return out(terms.retireTerm(actor(j),key(k),id,code,req(b)));
 }
 @GetMapping("/concepts")
 public ResponseEntity<Map<String,Object>> search(@RequestParam(required=false)UUID systemId,@RequestParam(required=false)UUID versionId,@RequestParam(required=false)String q,
   @RequestParam(required=false)String status,@RequestParam(defaultValue="false")boolean includeInactive,@RequestParam(defaultValue="0")int page,
   @RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){
  return ok(terms.search(actor(j),systemId,versionId,q,status,includeInactive,page,size));
 }
 @GetMapping("/code-system-versions/{versionId}/roots")
 public ResponseEntity<Map<String,Object>> roots(@PathVariable UUID versionId,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="50")int size,@AuthenticationPrincipal Jwt j){
  return ok(terms.roots(actor(j),versionId,page,size));
 }
 @GetMapping("/code-system-versions/{versionId}/concepts/{code}")
 public ResponseEntity<Map<String,Object>> concept(@PathVariable UUID versionId,@PathVariable String code,@AuthenticationPrincipal Jwt j){
  return ok(terms.concept(actor(j),versionId,code));
 }
 @GetMapping("/mappings")
 public ResponseEntity<Map<String,Object>> mappings(@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){
  return ok(terms.listMappings(actor(j),status,page,size));
 }
 @PostMapping("/mappings")
 public ResponseEntity<Object> propose(@RequestHeader(value=K,required=false)String k,@RequestBody TerminologyService.MappingRequest b,@AuthenticationPrincipal Jwt j){
  return out(terms.propose(actor(j),key(k),req(b)));
 }
 @PostMapping("/mappings/{id}/decision")
 public ResponseEntity<Object> decideMapping(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody TerminologyService.MappingDecision b,@AuthenticationPrincipal Jwt j){
  return out(terms.decide(actor(j),key(k),id,req(b)));
 }

 // ---------------------------------------------------------------- M30-S02 hospital stock list (national reference)
 @GetMapping("/stock-list/reference")
 public ResponseEntity<Map<String,Object>> stockReference(@RequestParam(required=false)String q,@RequestParam(required=false)String kind,@RequestParam(required=false)String tier,
   @RequestParam(required=false)String selected,@RequestParam(required=false)String category,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){
  return ok(stock.browse(actor(j),q,kind,tier,selected,category,page,size));
 }
 @PostMapping("/stock-list/match")
 public ResponseEntity<Map<String,Object>> stockMatch(@RequestBody StockListService.MatchRequest b,@AuthenticationPrincipal Jwt j){return ok(stock.match(actor(j),req(b)));}
 @PostMapping("/stock-list/selections")
 public ResponseEntity<Object> stockSelect(@RequestHeader(value=K,required=false)String k,@RequestBody StockListService.SelectionRequest b,@AuthenticationPrincipal Jwt j){
  return out(stock.select(actor(j),key(k),req(b)));
 }
 @PostMapping("/stock-list/formulary-drafts")
 public ResponseEntity<Object> stockDrafts(@RequestHeader(value=K,required=false)String k,@RequestBody StockListService.DraftRequest b,@AuthenticationPrincipal Jwt j){
  return out(stock.prepareDrafts(actor(j),key(k),req(b)));
 }

 @GetMapping("/stock-list/imaging")
 public ResponseEntity<Map<String,Object>> imagingReference(@RequestParam(required=false)String q,@RequestParam(required=false)String modality,
   @RequestParam(required=false)String selected,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){
  return ok(stock.imaging(actor(j),q,modality,selected,page,size));
 }
 @GetMapping("/stock-list/imaging/offered")
 public ResponseEntity<Map<String,Object>> imagingOffered(@AuthenticationPrincipal Jwt j){return ok(Map.of("items",stock.offeredImaging(actor(j))));}
 @PostMapping("/stock-list/imaging-selections")
 public ResponseEntity<Object> imagingSelect(@RequestHeader(value=K,required=false)String k,@RequestBody StockListService.ImagingSelection b,@AuthenticationPrincipal Jwt j){
  return out(stock.selectImaging(actor(j),key(k),req(b)));
 }

 @GetMapping("/stock-list/lab")
 public ResponseEntity<Map<String,Object>> labReference(@RequestParam(required=false)String q,@RequestParam(required=false)String discipline,
   @RequestParam(required=false)String selected,@RequestParam(required=false)String category,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){
  return ok(stock.lab(actor(j),q,discipline,selected,category,page,size));
 }
 @GetMapping("/stock-list/lab/offered")
 public ResponseEntity<Map<String,Object>> labOffered(@AuthenticationPrincipal Jwt j){return ok(Map.of("items",stock.offeredLab(actor(j))));}
 @PostMapping("/stock-list/lab-selections")
 public ResponseEntity<Object> labSelect(@RequestHeader(value=K,required=false)String k,@RequestBody StockListService.ImagingSelection b,@AuthenticationPrincipal Jwt j){
  return out(stock.selectLab(actor(j),key(k),req(b)));
 }

 @GetMapping("/stock-list/operations")
 public ResponseEntity<Map<String,Object>> operationsReference(@RequestParam(required=false)String kind,@RequestParam(required=false)String q,@RequestParam(required=false)String category,
   @RequestParam(required=false)String selected,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){
  return ok(stock.operations(actor(j),kind,q,category,selected,page,size));
 }
 @GetMapping("/stock-list/operations/offered")
 public ResponseEntity<Map<String,Object>> operationsOffered(@RequestParam(required=false)String kind,@AuthenticationPrincipal Jwt j){return ok(Map.of("items",stock.offeredOperations(actor(j),kind)));}
 @PostMapping("/stock-list/operations-selections")
 public ResponseEntity<Object> operationsSelect(@RequestHeader(value=K,required=false)String k,@RequestBody StockListService.ImagingSelection b,@AuthenticationPrincipal Jwt j){
  return out(stock.selectOperations(actor(j),key(k),req(b)));
 }

 // ---------------------------------------------------------------- M30-S02 formulary
 @GetMapping("/formulary")
 public ResponseEntity<Map<String,Object>> formularies(@RequestParam(required=false)String status,@RequestParam(required=false)String q,@RequestParam(defaultValue="0")int page,
   @RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(formulary.list(actor(j),status,q,page,size));}
 @PostMapping("/formulary")
 public ResponseEntity<Object> createEntry(@RequestHeader(value=K,required=false)String k,@RequestBody FormularyService.EntryRequest b,@AuthenticationPrincipal Jwt j){
  return out(formulary.create(actor(j),key(k),req(b)));
 }
 @GetMapping("/formulary/{id}")
 public ResponseEntity<Map<String,Object>> entry(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(formulary.get(actor(j),id));}
 @PostMapping("/formulary/{id}/update")
 public ResponseEntity<Object> updateEntry(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody FormularyService.UpdateRequest b,@AuthenticationPrincipal Jwt j){
  return out(formulary.update(actor(j),key(k),id,req(b)));
 }
 @PostMapping("/formulary/{id}/submit")
 public ResponseEntity<Object> submitEntry(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody FormularyService.Transition b,@AuthenticationPrincipal Jwt j){
  return out(formulary.submit(actor(j),key(k),id,req(b)));
 }
 @PostMapping("/formulary/{id}/withdraw")
 public ResponseEntity<Object> withdrawEntry(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody FormularyService.Transition b,@AuthenticationPrincipal Jwt j){
  return out(formulary.withdraw(actor(j),key(k),id,req(b)));
 }
 @PostMapping("/formulary/{id}/decision")
 public ResponseEntity<Object> decideEntry(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody FormularyService.Decision b,@AuthenticationPrincipal Jwt j){
  return out(formulary.decide(actor(j),key(k),id,req(b)));
 }

 // ---------------------------------------------------------------- M30-S03 / S04 packages and approval
 @GetMapping("/packages")
 public ResponseEntity<Map<String,Object>> packageList(@RequestParam(required=false)String status,@RequestParam(required=false)String key,@RequestParam(defaultValue="0")int page,
   @RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(packages.list(actor(j),status,key,page,size));}
 @PostMapping("/packages")
 public ResponseEntity<Object> createPackage(@RequestHeader(value=K,required=false)String k,@RequestBody PackageService.PackageRequest b,@AuthenticationPrincipal Jwt j){
  return out(packages.create(actor(j),key(k),req(b)));
 }
 /** The hospital's choice of who writes and approves the rule package, and the steps the caller may take. */
 @GetMapping("/packages/approval-rule")
 public ResponseEntity<Map<String,Object>> packageApprovalRule(@AuthenticationPrincipal Jwt j){return ok(packages.approvalRule(actor(j)));}
 @GetMapping("/packages/{id}")
 public ResponseEntity<Map<String,Object>> packageDetail(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(packages.get(actor(j),id));}
 @PostMapping("/packages/{id}/validate")
 public ResponseEntity<Object> validatePackage(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PackageService.Transition b,@AuthenticationPrincipal Jwt j){
  return out(packages.validate(actor(j),key(k),id,req(b)));
 }
 @PostMapping("/packages/{id}/submit")
 public ResponseEntity<Object> submitPackage(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PackageService.Transition b,@AuthenticationPrincipal Jwt j){
  return out(packages.submit(actor(j),key(k),id,req(b)));
 }
 @PostMapping("/packages/{id}/review")
 public ResponseEntity<Object> reviewPackage(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PackageService.ReviewRequest b,@AuthenticationPrincipal Jwt j){
  return out(packages.review(actor(j),key(k),id,req(b)));
 }
 @PostMapping("/packages/{id}/evaluate")
 public ResponseEntity<Map<String,Object>> evaluate(@PathVariable UUID id,@RequestBody PackageService.EvaluateRequest b,@AuthenticationPrincipal Jwt j){
  return ok(packages.evaluate(actor(j),id,req(b)));
 }
 @PostMapping("/packages/{id}/retire")
 public ResponseEntity<Object> retirePackage(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PackageService.RetireRequest b,@AuthenticationPrincipal Jwt j){
  return out(packages.retire(actor(j),key(k),id,req(b)));
 }
 @PostMapping("/approvals/{id}/revoke")
 public ResponseEntity<Object> revokeApproval(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PackageService.RevokeRequest b,@AuthenticationPrincipal Jwt j){
  return out(packages.revoke(actor(j),key(k),id,req(b)));
 }

 // ---------------------------------------------------------------- M30-S04 clinical governance of the gated modules
 @GetMapping("/governance/modules")
 public ResponseEntity<Map<String,Object>> governedModules(@AuthenticationPrincipal Jwt j){return ok(governance.modules(actor(j)));}
 @GetMapping("/governance/settings")
 public ResponseEntity<Map<String,Object>> governanceSettings(@AuthenticationPrincipal Jwt j){return ok(governance.settings(actor(j)));}
 @org.springframework.beans.factory.annotation.Autowired private SettingHistory settingHistory;
 /** Who changed which setting, from which value to which, and why; newest first. */
 @org.springframework.beans.factory.annotation.Autowired private SecondJobs secondJobs;
 /** Which jobs may be the second person. BY_RIGHT: everybody who holds the right. */
 @GetMapping("/governance/second-jobs") public ResponseEntity<Map<String,Object>> secondJobsView(@AuthenticationPrincipal Jwt j){return ok(secondJobs.settings(actor(j)));}
 @PostMapping("/governance/second-jobs") public ResponseEntity<Object> secondJobsChoose(@RequestHeader(value=K,required=false)String k,@RequestBody SecondJobs.SecondJobsChange b,@AuthenticationPrincipal Jwt j){return out(secondJobs.choose(actor(j),key(k),b));}
 @GetMapping("/governance/settings/history") public ResponseEntity<Map<String,Object>> settingsHistory(@RequestParam(required=false)Instant from,@RequestParam(required=false)Instant to,@RequestParam(required=false)UUID staff,@RequestParam(defaultValue="0")int offset,@RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt j){return ok(settingHistory.list(actor(j),from,to,staff,offset,limit));}
 @PostMapping("/governance/settings")
 public ResponseEntity<Object> putGovernanceSettings(@RequestHeader(value=K,required=false)String k,@RequestBody GovernanceService.SettingsRequest b,@AuthenticationPrincipal Jwt j){
  return out(governance.putSettings(actor(j),key(k),req(b)));
 }
 @GetMapping("/governance/submissions")
 public ResponseEntity<Map<String,Object>> governanceSubmissions(@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(governance.submissions(actor(j),page,size));}
 @PostMapping("/governance/submissions")
 public ResponseEntity<Object> submitGovernance(@RequestHeader(value=K,required=false)String k,@RequestBody GovernanceService.SubmissionRequest b,@AuthenticationPrincipal Jwt j){
  return out(governance.submit(actor(j),key(k),req(b)));
 }
 @GetMapping("/governance/submissions/{id}")
 public ResponseEntity<Map<String,Object>> governanceSubmission(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(governance.get(actor(j),id));}
 @PostMapping("/governance/submissions/{id}/decision")
 public ResponseEntity<Object> decideGovernance(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody GovernanceService.DecisionRequest b,@AuthenticationPrincipal Jwt j){
  return out(governance.decide(actor(j),key(k),id,req(b)));
 }
 @PostMapping("/governance/decisions/{id}/revoke")
 public ResponseEntity<Object> revokeGovernance(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody GovernanceService.RevokeRequest b,@AuthenticationPrincipal Jwt j){
  return out(governance.revokeDecision(actor(j),key(k),id,req(b)));
 }
 @GetMapping("/governance/competencies")
 public ResponseEntity<Map<String,Object>> competencies(@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(governance.competencies(actor(j),page,size));}
 @PostMapping("/governance/competencies")
 public ResponseEntity<Object> confirmCompetency(@RequestHeader(value=K,required=false)String k,@RequestBody GovernanceService.CompetencyRequest b,@AuthenticationPrincipal Jwt j){
  return out(governance.confirmCompetency(actor(j),key(k),req(b)));
 }
 @PostMapping("/governance/competencies/{id}/revoke")
 public ResponseEntity<Object> revokeCompetency(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody GovernanceService.RevokeRequest b,@AuthenticationPrincipal Jwt j){
  return out(governance.revokeCompetency(actor(j),key(k),id,req(b)));
 }

 // ---------------------------------------------------------------- M30-S05 activation
 @GetMapping("/activations/active")
 public ResponseEntity<Map<String,Object>> active(@AuthenticationPrincipal Jwt j){return ok(activations.active(actor(j)));}
 @GetMapping("/activations")
 public ResponseEntity<Map<String,Object>> history(@RequestParam(required=false)String subjectKey,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){
  return ok(activations.history(actor(j),subjectKey,page,size));
 }
 @GetMapping("/activations/impact")
 public ResponseEntity<Map<String,Object>> impact(@RequestParam String subjectType,@RequestParam UUID subjectId,@AuthenticationPrincipal Jwt j){
  return ok(activations.impact(actor(j),subjectType,subjectId));
 }
 @PostMapping("/activations")
 public ResponseEntity<Object> activate(@RequestHeader(value=K,required=false)String k,@RequestBody ActivationService.ActivateRequest b,@AuthenticationPrincipal Jwt j){
  return out(activations.activate(actor(j),key(k),req(b)));
 }
 @PostMapping("/activations/expiry-sweep")
 public ResponseEntity<Object> expirySweep(@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){
  return out(activations.expirySweep(actor(j),key(k)));
 }
 @PostMapping("/activations/{id}/rollback")
 public ResponseEntity<Object> rollback(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody ActivationService.RollbackRequest b,@AuthenticationPrincipal Jwt j){
  return out(activations.rollback(actor(j),key(k),id,req(b)));
 }
}
