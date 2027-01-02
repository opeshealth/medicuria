package org.medicuria.insurance;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.insurance.InsuranceApplication.*;
import static org.medicuria.insurance.InsuranceStore.*;

/** M20 HTTP surface. Scope and grants come ONLY from the verified JWT claims; every write needs an Idempotency-Key (UUID). */
@RestController @RequestMapping("/api/v1/insurance")
public class InsuranceApi{
 private final InsuranceStore store;private final Clock clock;private final InsuranceRegisterStore register;
 public InsuranceApi(InsuranceStore store,Clock clock,InsuranceRegisterStore register){this.store=store;this.clock=clock;this.register=register;}
 private Actor a(Jwt jwt){return actor(jwt,clock.instant());}
 private static UUID key(String text){
  try{return UUID.fromString(Objects.requireNonNull(text));}
  catch(IllegalArgumentException|NullPointerException e){throw new Problem("idempotency_key_required");}
 }
 private static ResponseEntity<Object> reply(Reply r){return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}
 private static <T> ResponseEntity<T> ok(T body){return ResponseEntity.ok().header("Cache-Control","no-store").body(body);}

 public record NameRequest(String name,String code,String plan,String covers,java.math.BigDecimal patientSharePercent,Integer claimDays,String exclusions){}
 public record RefuseRequest(long expectedVersion,String reason){}
 public record StatusRequest(long expectedVersion,String target,String reason){}
 public record RuleReviewRequest(String decision,String reason){}
 public record TermsRequest(java.math.BigDecimal patientSharePercent,Integer claimDays,String needsAuthorization,String reason){}
 public record RuleRequest(String ruleKind,String codeSystem,String code,String description,Boolean requiresAuthorization){}
 public record CoverageRequest(UUID patientRef,UUID payerId,String policyRef,String memberRef,String holderRef,LocalDate coverageFrom,LocalDate coverageTo,String cardRef){}
 public record EndCoverageRequest(long expectedVersion,LocalDate endDate,String reason){}
 public record CancelRequest(long expectedVersion,String reason){}
 public record EligibilityRequest(UUID coverageId,String sourceResponseRef,String sourceResponseSha256,String decision,
   LocalDate confirmedFrom,LocalDate confirmedTo,String exclusions,Instant validUntil){}
 public record AuthorizationRequest(UUID eligibilityId,UUID encounterRef,LocalDate requestedFrom,LocalDate requestedTo,List<ServiceLine> services,
   String clinicalSupportRef,String clinicalSupportSha256,Instant responseDueAt){}
 public record VersionRequest(long expectedVersion){}
 public record AuthorizationDecision(long expectedVersion,String outcome,String decisionRef,String decisionSha256,Long approvedMinor,
   Integer limitUnits,String denialReasonCode,Instant validUntil){}
 public record ClaimRequest(UUID encounterRef,UUID coverageId,List<UUID> authorizationIds,List<Evidence> evidence,java.time.LocalDate serviceDate){}
 public record ReviseRequest(long expectedVersion,List<UUID> authorizationIds,List<Evidence> evidence){}
 public record AdjudicationRequest(long expectedVersion,String outcome,Long approvedMinor,List<Map<String,Object>> deniedLines,String remittanceRef,String responseSha256){}
 public record ConfirmRequest(long expectedVersion,UUID claimId){}
 public record AnswerRefusal(long expectedVersion,UUID claimId,String reason){}
 public record AppealRequest(long expectedVersion,UUID adjudicationId,String groundCode,List<Evidence> evidence){}
 public record AppealDecision(long expectedVersion,UUID claimId,String outcome,Long approvedMinor,String decisionRef,String decisionSha256){}
 public record SettleRequest(long expectedVersion,String paymentRef,Long amountMinor){}
 public record WriteOffRequest(long expectedVersion,String reason){}
 public record WriteOffDecision(long expectedVersion,String decision,String note){}

 // configuration
 @GetMapping("/payers") public ResponseEntity<List<Map<String,Object>>> payers(@AuthenticationPrincipal Jwt jwt,@RequestParam(defaultValue="25")int limit){return ok(store.payers(a(jwt),limit));}
 @PostMapping("/payers") public ResponseEntity<Object> createPayer(@AuthenticationPrincipal Jwt jwt,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody NameRequest r){
  return reply(store.createPayer(a(jwt),key(key),r.name(),new InsuranceStore.PayerTerms(r.code(),r.plan(),r.covers(),r.patientSharePercent(),r.claimDays(),r.exclusions())));
 }
 @PostMapping("/payers/{id}/refuse") public ResponseEntity<Object> refusePayer(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody RefuseRequest r){
  return reply(store.refusePayer(a(jwt),key(key),id,r.expectedVersion(),r.reason()));
 }
 @PostMapping("/payers/{id}/status") public ResponseEntity<Object> payerStatus(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody StatusRequest r){
  return reply(store.setPayerStatus(a(jwt),key(key),id,r.expectedVersion(),r.target(),r.reason()));
 }
 @GetMapping("/payers/{id}/rules") public ResponseEntity<List<Map<String,Object>>> rules(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id){return ok(store.rules(a(jwt),id));}
 @PostMapping("/payers/{id}/rules") public ResponseEntity<Object> addRule(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody RuleRequest r){
  return reply(store.addRule(a(jwt),key(key),id,r.ruleKind(),r.codeSystem(),r.code(),r.description(),r.requiresAuthorization()));
 }
 @GetMapping("/payers/{id}/terms") public ResponseEntity<List<Map<String,Object>>> terms(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id){return ok(store.termProposals(a(jwt),id));}
 @PostMapping("/payers/{id}/terms") public ResponseEntity<Object> proposeTerms(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody TermsRequest r){
  return reply(store.proposeTerms(a(jwt),key(key),id,r.patientSharePercent(),r.claimDays(),r.needsAuthorization(),r.reason()));
 }
 @PostMapping("/term-proposals/{proposalId}/decision") public ResponseEntity<Object> decideTerms(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID proposalId,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody RuleReviewRequest r){
  return reply(store.decideTerms(a(jwt),key(key),proposalId,r.decision(),r.reason()));
 }
 @PostMapping("/rules/{ruleId}/review") public ResponseEntity<Object> reviewRule(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID ruleId,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody RuleReviewRequest r){
  return reply(store.reviewRule(a(jwt),key(key),ruleId,r.decision(),r.reason()));
 }
 @PostMapping("/rules/{ruleId}/retire") public ResponseEntity<Object> retire(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID ruleId,@RequestHeader(value="Idempotency-Key",required=false)String key){
  return reply(store.retireRule(a(jwt),key(key),ruleId));
 }
 // coverage and eligibility (M20-S01)
 @GetMapping("/coverages") public ResponseEntity<List<Map<String,Object>>> coverages(@AuthenticationPrincipal Jwt jwt,@RequestParam(required=false)UUID patientRef,@RequestParam(defaultValue="25")int limit){return ok(store.coverages(a(jwt),patientRef,limit));}
 /** The registration desk: may it record a cover (setting reception_records_cover), and the insurers in use by id and name. */
 @GetMapping("/coverages/desk") public ResponseEntity<Map<String,Object>> deskInsurers(@AuthenticationPrincipal Jwt jwt){return ok(store.deskInsurers(a(jwt)));}
 @PostMapping("/coverages") public ResponseEntity<Object> createCoverage(@AuthenticationPrincipal Jwt jwt,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody CoverageRequest r){
  return reply(store.createCoverage(a(jwt),key(key),r.patientRef(),r.payerId(),r.policyRef(),r.memberRef(),r.holderRef(),r.coverageFrom(),r.coverageTo(),r.cardRef()));
 }
 @PostMapping("/coverages/{id}/end") public ResponseEntity<Object> endCoverage(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody EndCoverageRequest r){
  return reply(store.endCoverage(a(jwt),key(key),id,r.expectedVersion(),r.endDate(),r.reason()));
 }
 @GetMapping("/coverages/{id}/eligibility") public ResponseEntity<List<Map<String,Object>>> eligibility(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestParam(defaultValue="25")int limit){return ok(store.eligibility(a(jwt),id,limit));}
 @GetMapping("/eligibility") public ResponseEntity<List<Map<String,Object>>> eligibilityAll(@AuthenticationPrincipal Jwt jwt,@RequestParam(defaultValue="25")int limit){return ok(store.eligibilityAll(a(jwt),limit));}
 @PostMapping("/eligibility") public ResponseEntity<Object> recordEligibility(@AuthenticationPrincipal Jwt jwt,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody EligibilityRequest r){
  return reply(store.recordEligibility(a(jwt),key(key),r.coverageId(),r.sourceResponseRef(),r.sourceResponseSha256(),r.decision(),r.confirmedFrom(),r.confirmedTo(),r.exclusions(),r.validUntil()));
 }
 // authorization (M20-S02, S03)
 /** The payer authorizations, then the drawn pre-authorisation requests (source REGISTER), together never more than the limit. */
 @GetMapping("/authorizations") public ResponseEntity<List<Map<String,Object>>> authorizations(@AuthenticationPrincipal Jwt jwt,@RequestParam(required=false)String status,@RequestParam(defaultValue="25")int limit){
  Actor actor=a(jwt);
  List<Map<String,Object>> out=new ArrayList<>(store.authorizations(actor,status,limit));
  int room=Math.max(0,Math.max(1,Math.min(limit,100))-out.size());
  if(room>0)for(var r:register.preauthorisations(actor,room))if(status==null||status.equals(r.get("status")))out.add(r);
  return ok(out);
 }
 @GetMapping("/authorizations/{id}") public ResponseEntity<Map<String,Object>> authorization(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id){return ok(store.authorization(a(jwt),id));}
 @GetMapping("/authorizations/{id}/history") public ResponseEntity<List<Map<String,Object>>> authHistory(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestParam(defaultValue="25")int limit){return ok(store.history(a(jwt),"AUTHORIZATION",id,limit));}
 @PostMapping("/authorizations") public ResponseEntity<Object> createAuth(@AuthenticationPrincipal Jwt jwt,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody AuthorizationRequest r){
  return reply(store.createAuthorization(a(jwt),key(key),r.eligibilityId(),r.encounterRef(),r.requestedFrom(),r.requestedTo(),r.services(),r.clinicalSupportRef(),r.clinicalSupportSha256(),r.responseDueAt()));
 }
 @PostMapping("/authorizations/{id}/submit") public ResponseEntity<Object> submitAuth(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody VersionRequest r){
  return reply(store.submitAuthorization(a(jwt),key(key),id,r.expectedVersion()));
 }
 @PostMapping("/authorizations/{id}/decision") public ResponseEntity<Object> decideAuth(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody AuthorizationDecision r){
  return reply(store.recordAuthorizationDecision(a(jwt),key(key),id,r.expectedVersion(),r.outcome(),r.decisionRef(),r.decisionSha256(),r.approvedMinor(),r.limitUnits(),r.denialReasonCode(),r.validUntil()));
 }
 @PostMapping("/authorizations/{id}/{action:cancel|expire}") public ResponseEntity<Object> closeAuth(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@PathVariable String action,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody VersionRequest r){
  return reply(store.closeAuthorization(a(jwt),key(key),id,r.expectedVersion(),action));
 }
 // claims (M20-S04, S05, S06)
 @GetMapping("/claims") public ResponseEntity<List<Map<String,Object>>> claims(@AuthenticationPrincipal Jwt jwt,@RequestParam(required=false)UUID patientRef,@RequestParam(required=false)String status,@RequestParam(defaultValue="25")int limit,@RequestParam(defaultValue="0")int offset){return ok(store.claims(a(jwt),patientRef,status,limit,offset));}
 @GetMapping("/claims/{id}") public ResponseEntity<Map<String,Object>> claim(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id){return ok(store.claim(a(jwt),id));}
 @GetMapping("/claims/{id}/history") public ResponseEntity<List<Map<String,Object>>> claimHistory(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestParam(defaultValue="25")int limit){return ok(store.history(a(jwt),"CLAIM",id,limit));}
 @PostMapping("/claims") public ResponseEntity<Object> prepare(@AuthenticationPrincipal Jwt jwt,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ClaimRequest r){
  return reply(store.prepareClaim(a(jwt),key(key),r.encounterRef(),r.coverageId(),r.authorizationIds(),r.evidence(),r.serviceDate()));
 }
 @PostMapping("/claims/{id}/revise") public ResponseEntity<Object> revise(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ReviseRequest r){
  return reply(store.reviseClaim(a(jwt),key(key),id,r.expectedVersion(),r.authorizationIds(),r.evidence()));
 }
 @PostMapping("/claims/{id}/validate") public ResponseEntity<Object> validate(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody VersionRequest r){
  return reply(store.validateClaim(a(jwt),key(key),id,r.expectedVersion()));
 }
 @PostMapping("/claims/{id}/submit") public ResponseEntity<Object> submit(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody VersionRequest r){
  return reply(store.submitClaim(a(jwt),key(key),id,r.expectedVersion()));
 }
 @PostMapping("/claims/{id}/cancel") public ResponseEntity<Object> cancel(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody CancelRequest r){
  return reply(store.cancelClaim(a(jwt),key(key),id,r.expectedVersion(),r.reason()));
 }
 @PostMapping("/claims/{id}/adjudications") public ResponseEntity<Object> adjudicate(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody AdjudicationRequest r){
  return reply(store.recordAdjudication(a(jwt),key(key),id,r.expectedVersion(),r.outcome(),r.approvedMinor(),r.deniedLines(),r.remittanceRef(),r.responseSha256()));
 }
 @PostMapping("/adjudications/{adjId}/confirm") public ResponseEntity<Object> confirm(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID adjId,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ConfirmRequest r){
  return reply(store.confirmAdjudication(a(jwt),key(key),adjId,r.claimId(),r.expectedVersion()));
 }
 /** An answer recorded wrongly is refused with a reason and kept; the claim then waits for the correct one. */
 @PostMapping("/adjudications/{adjId}/refuse") public ResponseEntity<Object> refuseAnswer(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID adjId,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody AnswerRefusal r){
  return reply(store.refuseAdjudication(a(jwt),key(key),adjId,r.claimId(),r.expectedVersion(),r.reason()));
 }
 @PostMapping("/claims/{id}/appeals") public ResponseEntity<Object> appeal(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody AppealRequest r){
  return reply(store.submitAppeal(a(jwt),key(key),id,r.expectedVersion(),r.adjudicationId(),r.groundCode(),r.evidence()));
 }
 @PostMapping("/appeals/{appealId}/decision") public ResponseEntity<Object> appealDecision(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID appealId,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody AppealDecision r){
  return reply(store.recordAppealDecision(a(jwt),key(key),appealId,r.claimId(),r.expectedVersion(),r.outcome(),r.approvedMinor(),r.decisionRef(),r.decisionSha256()));
 }
 @PostMapping("/claims/{id}/settlement") public ResponseEntity<Object> settle(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody SettleRequest r){
  return reply(store.settleClaim(a(jwt),key(key),id,r.expectedVersion(),r.paymentRef(),r.amountMinor()));
 }
 @PostMapping("/claims/{id}/write-off") public ResponseEntity<Object> writeOff(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody WriteOffRequest r){
  return reply(store.writeOffClaim(a(jwt),key(key),id,r.expectedVersion(),r.reason()));
 }
 /** The write-offs asked for, and the decision on one: always by another person than the one who asked. */
 @GetMapping("/claim-write-offs") public ResponseEntity<List<Map<String,Object>>> writeOffs(@AuthenticationPrincipal Jwt jwt,@RequestParam(defaultValue="25")int limit){return ok(store.writeOffs(a(jwt),limit));}
 @PostMapping("/claim-write-offs/{requestId}/decision") public ResponseEntity<Object> decideWriteOff(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID requestId,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody WriteOffDecision r){
  return reply(store.decideWriteOff(a(jwt),key(key),requestId,r.expectedVersion(),r.decision(),r.note()));
 }
}
