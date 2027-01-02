package org.medicuria.auditcore;

import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.auditcore.Rules.*;

/**
 * Addresses of the audit service: read and verify events, exports with a review, record openings and retention holds. No address changes or deletes an
 * event.
 */
@RestController
@RequestMapping("/api/v1/audit")
public class AuditApi{
 private final AuditStore store;private final ActivityStore activity;private final ReviewJobs reviews;private final Clock clock;
 public AuditApi(AuditStore store,ActivityStore activity,ReviewJobs reviews,Clock clock){this.store=store;this.activity=activity;this.reviews=reviews;this.clock=clock;}
 private Actor actor(Jwt jwt){return AuditPlatform.actor(jwt,clock.instant());}
 private static UUID key(String value){
  try{return UUID.fromString(Objects.requireNonNull(value));}
  catch(IllegalArgumentException|NullPointerException e){throw new Problem("idempotency_key_required");}
 }
 private static ResponseEntity<Object> reply(AuditStore.Reply r){
  return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());
 }
 private static <T>ResponseEntity<T> ok(T value){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(value);
 }
 @GetMapping("/events")
 public ResponseEntity<List<Map<String,Object>>> events(@AuthenticationPrincipal Jwt jwt,
    @RequestParam(defaultValue="25")int limit,@RequestParam(defaultValue="0")int offset){
  return ok(store.list(actor(jwt),"evidence_events",limit,offset));
 }
 @GetMapping("/events/{id}")
 public ResponseEntity<Map<String,Object>> event(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id){
  return ok(store.detail(actor(jwt),id));
 }
 @GetMapping("/streams/{id}/timeline")
 public ResponseEntity<List<Map<String,Object>>> timeline(@AuthenticationPrincipal Jwt jwt,
    @PathVariable UUID id,@RequestParam(defaultValue="25")int limit){
  return ok(store.timeline(actor(jwt),id,limit));
 }
 @GetMapping("/streams/{id}/verify")
 public ResponseEntity<Map<String,Object>> verify(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id){
  return ok(store.verify(actor(jwt),id));
 }
 @PostMapping("/ingest")
 public ResponseEntity<Object> ingest(@AuthenticationPrincipal Jwt jwt,
    @RequestHeader(value="Idempotency-Key",required=false)String key,
    @RequestBody Ingest body){
  return reply(store.ingest(actor(jwt),key(key),body));
 }
 @GetMapping("/exports")
 public ResponseEntity<List<Map<String,Object>>> exports(@AuthenticationPrincipal Jwt jwt,
    @RequestParam(defaultValue="25")int limit,@RequestParam(defaultValue="0")int offset){
  return ok(store.list(actor(jwt),"export_requests",limit,offset));
 }
 @PostMapping("/exports")
 public ResponseEntity<Object> requestExport(@AuthenticationPrincipal Jwt jwt,
    @RequestHeader(value="Idempotency-Key",required=false)String key,
    @RequestBody ExportRequest request){
  return reply(store.requestExport(actor(jwt),key(key),request));
 }
 @PostMapping("/exports/{id}/review")
 public ResponseEntity<Object> reviewExport(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
    @RequestHeader(value="Idempotency-Key",required=false)String key,
    @RequestBody Decision decision){
  return reply(store.reviewExport(actor(jwt),key(key),id,decision));
 }
 @GetMapping("/exports/{id}/manifest")
 public ResponseEntity<Map<String,Object>> manifest(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id){
  return ok(store.manifest(actor(jwt),id));
 }
 @GetMapping("/provenance")
 public ResponseEntity<List<Map<String,Object>>> provenanceSubjects(@AuthenticationPrincipal Jwt jwt,
    @RequestParam(defaultValue="25")int limit,@RequestParam(defaultValue="0")int offset){
  return ok(store.provenanceSubjects(actor(jwt),limit,offset));
 }
 @GetMapping("/subjects/{id}/provenance")
 public ResponseEntity<List<Map<String,Object>>> provenance(@AuthenticationPrincipal Jwt jwt,
    @PathVariable UUID id,@RequestParam(defaultValue="25")int limit,
    @RequestParam(defaultValue="0")int offset){
  return ok(store.provenance(actor(jwt),id,limit,offset));
 }
 @GetMapping("/record-openings")
 public ResponseEntity<List<Map<String,Object>>> openings(@AuthenticationPrincipal Jwt jwt,
    @RequestParam(required=false)UUID patient,@RequestParam(required=false)UUID staff,
    @RequestParam(defaultValue="25")int limit,@RequestParam(defaultValue="0")int offset){
  return ok(store.openings(actor(jwt),patient,staff,limit,offset));
 }
 public record RescindBody(String reason){}
 @PostMapping("/retention/holds")
 public ResponseEntity<Object> placeHold(@AuthenticationPrincipal Jwt jwt,
    @RequestHeader(value="Idempotency-Key",required=false)String key,
    @RequestBody PlaceHold body){
  return reply(store.placeHold(actor(jwt),key(key),body));
 }
 @PostMapping("/retention/holds/{id}/rescind")
 public ResponseEntity<Object> rescindHold(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
    @RequestHeader(value="Idempotency-Key",required=false)String key,
    @RequestBody RescindBody body){
  return reply(store.rescindHold(actor(jwt),key(key),id,body==null?null:body.reason()));
 }
 @GetMapping("/retention/holds")
 public ResponseEntity<List<Map<String,Object>>> holds(@AuthenticationPrincipal Jwt jwt,
    @RequestParam(defaultValue="25")int limit,@RequestParam(defaultValue="0")int offset){
  return ok(store.list(actor(jwt),"retention_holds",limit,offset));
 }
 @GetMapping("/retention/reviews")
 public ResponseEntity<List<Map<String,Object>>> retention(@AuthenticationPrincipal Jwt jwt,
    @RequestParam(defaultValue="25")int limit,@RequestParam(defaultValue="0")int offset){
  return ok(store.list(actor(jwt),"retention_reviews",limit,offset));
 }
 @PostMapping("/retention/reviews")
 public ResponseEntity<Object> requestRetention(@AuthenticationPrincipal Jwt jwt,
    @RequestHeader(value="Idempotency-Key",required=false)String key,
    @RequestBody RetentionReview request){
  return reply(store.requestRetention(actor(jwt),key(key),request));
 }
 @PostMapping("/retention/reviews/{id}/review")
 public ResponseEntity<Object> reviewRetention(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
    @RequestHeader(value="Idempotency-Key",required=false)String key,
    @RequestBody Decision decision){
  return reply(store.reviewRetention(actor(jwt),key(key),id,decision));
 }
 private static ActivityStore.Query query(java.time.Instant from,java.time.Instant to,UUID staff,UUID patient,String department,String action,String outcome,String source,Boolean settings){
  return new ActivityStore.Query(from,to,staff,patient,department,action,outcome,source,Boolean.TRUE.equals(settings));
 }
 @GetMapping("/activity")
 public ResponseEntity<Map<String,Object>> activity(@AuthenticationPrincipal Jwt jwt,
    @RequestParam(required=false)java.time.Instant from,@RequestParam(required=false)java.time.Instant to,
    @RequestParam(required=false)UUID staff,@RequestParam(required=false)UUID patient,
    @RequestParam(required=false)String department,@RequestParam(required=false)String action,
    @RequestParam(required=false)String outcome,@RequestParam(required=false)String source,
    @RequestParam(required=false)Boolean settings,@RequestParam(required=false)String cursor,@RequestParam(defaultValue="25")int limit){
  return ok(activity.activity(actor(jwt),query(from,to,staff,patient,department,action,outcome,source,settings),cursor,limit));
 }
 @GetMapping("/activity/export")
 public ResponseEntity<Map<String,Object>> activityExport(@AuthenticationPrincipal Jwt jwt,
    @RequestParam(required=false)java.time.Instant from,@RequestParam(required=false)java.time.Instant to,
    @RequestParam(required=false)UUID staff,@RequestParam(required=false)UUID patient,
    @RequestParam(required=false)String department,@RequestParam(required=false)String action,
    @RequestParam(required=false)String outcome,@RequestParam(required=false)String source,
    @RequestParam(required=false)Boolean settings){
  return ok(activity.export(actor(jwt),query(from,to,staff,patient,department,action,outcome,source,settings)));
 }
 @PostMapping("/activity/people")
 public ResponseEntity<Map<String,Object>> activityPeople(@AuthenticationPrincipal Jwt jwt,
    @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ActivityStore.PeopleAsked body){
  key(key); // Every POST of this service carries one; this one changes nothing, so there is nothing to replay.
  return ok(activity.people(actor(jwt),body));
 }
 /** The setting of the log (m34.audit.departmentMaxAgeHours), for the settings page. */
 @GetMapping("/settings")
 public ResponseEntity<Map<String,Object>> settings(@AuthenticationPrincipal Jwt jwt){
  return ok(activity.settings(actor(jwt)));
 }
 @PostMapping("/settings")
 public ResponseEntity<Object> changeSettings(@AuthenticationPrincipal Jwt jwt,
    @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ActivityStore.SettingsChange body){
  return reply(activity.changeSettings(actor(jwt),key(key),body));
 }
 /** Which jobs review exports, holds and retention (m34.audit.reviewJobs), for the settings page. */
 @GetMapping("/review-settings")
 public ResponseEntity<Map<String,Object>> reviewSettings(@AuthenticationPrincipal Jwt jwt){
  return ok(reviews.settings(actor(jwt)));
 }
 @PostMapping("/review-settings")
 public ResponseEntity<Object> changeReviewSettings(@AuthenticationPrincipal Jwt jwt,
    @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ReviewJobs.Change body){
  return reply(reviews.change(actor(jwt),key(key),body));
 }
 @GetMapping("/health/sources")
 public ResponseEntity<List<Map<String,Object>>> sourceHealth(@AuthenticationPrincipal Jwt jwt){
  return ok(activity.health(actor(jwt)));
 }
 /** Written by the relay only (m34:ingest), like /ingest: never reached from a browser. */
 @PostMapping("/relay/departments")
 public ResponseEntity<Map<String,Object>> relayDepartments(@AuthenticationPrincipal Jwt jwt,
    @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ActivityStore.Departments body){
  return ok(activity.departments(actor(jwt),key(key),body));
 }
 @PostMapping("/relay/sources")
 public ResponseEntity<Map<String,Object>> relaySources(@AuthenticationPrincipal Jwt jwt,
    @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ActivityStore.SourceReport body){
  return ok(activity.sources(actor(jwt),key(key),body));
 }
}
