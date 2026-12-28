package org.medicuria.specialty;
import java.time.Clock;
import java.time.LocalDate;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.specialty.SpecialtyApplication.*;
import static org.medicuria.specialty.SpecialtyStore.*;

/**
 * Addresses of the specialty clinics service. Every change needs an idempotency key; rights and rules are in the store.
 */
@RestController @RequestMapping("/api/v1/specialty")
public class SpecialtyApi{
 private final SpecialtyStore store;private final SpecialtyPlannedSessions sessions;private final Clock clock;
 public SpecialtyApi(SpecialtyStore store,SpecialtyPlannedSessions sessions,Clock clock){this.store=store;this.sessions=sessions;this.clock=clock;}
 private Actor a(Jwt jwt){return actor(jwt,clock.instant());}
 private static UUID key(String text){
  try{return UUID.fromString(Objects.requireNonNull(text));}
  catch(IllegalArgumentException|NullPointerException e){throw new Problem("idempotency_key_required");}
 }
 private static ResponseEntity<Object> reply(Reply r){
  return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());
 }
 private static <T>ResponseEntity<T> ok(T body){return ResponseEntity.ok().header("Cache-Control","no-store").body(body);}

 @GetMapping("/episodes")
 public ResponseEntity<List<Map<String,Object>>> worklist(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(defaultValue="25")int limit,@RequestParam(required=false)String status,
   @RequestParam(name="package",required=false)String packageCode,@RequestParam(required=false)Boolean followupDue,@RequestParam(required=false)UUID patient){
  return ok(store.worklist(a(jwt),limit,status,packageCode,followupDue,patient));
 }
 @GetMapping("/episodes/{id}")
 public ResponseEntity<Map<String,Object>> detail(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id){
  return ok(store.detail(a(jwt),id));
 }
 @GetMapping("/episodes/{id}/history")
 public ResponseEntity<List<Map<String,Object>>> history(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
   @RequestParam(defaultValue="25")int limit){
  return ok(store.transitions(a(jwt),id,limit));
 }
 @PostMapping("/episodes")
 public ResponseEntity<Object> enrol(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody EnrolRequest req){
  return reply(store.enrol(a(jwt),key(key),req));
 }
 @PostMapping("/episodes/{id}/assessments")
 public ResponseEntity<Object> assess(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody AssessRequest req){
  return reply(store.assess(a(jwt),key(key),id,req));
 }
 /** The session the patient came for, where the hospital asks for the payment first (V111). */
 @GetMapping("/episodes/{id}/planned-session")
 public ResponseEntity<Map<String,Object>> plannedSession(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id){
  return ok(sessions.view(a(jwt),id));
 }
 @PostMapping("/episodes/{id}/planned-session")
 public ResponseEntity<Object> planSession(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
   @RequestHeader(value="Idempotency-Key",required=false)String key){
  return reply(sessions.plan(a(jwt),key(key),id));
 }
 @PostMapping("/episodes/{id}/planned-session/start")
 public ResponseEntity<Object> startSession(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody SpecialtyPlannedSessions.StartRequest req){
  return reply(sessions.start(a(jwt),key(key),id,req));
 }
 @PostMapping("/episodes/{id}/planned-session/cancel")
 public ResponseEntity<Object> cancelSession(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody SpecialtyPlannedSessions.EndRequest req){
  return reply(sessions.cancel(a(jwt),key(key),id,req));
 }
 @PostMapping("/episodes/{id}/start-treatment")
 public ResponseEntity<Object> start(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Action req){
  return reply(store.startTreatment(a(jwt),key(key),id,req));
 }
 @PostMapping("/episodes/{id}/followups")
 public ResponseEntity<Object> schedule(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody FollowupRequest req){
  return reply(store.scheduleFollowup(a(jwt),key(key),id,req));
 }
 @PostMapping("/followups/{followupId}/resolve")
 public ResponseEntity<Object> resolve(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID followupId,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ResolveRequest req){
  return reply(store.resolveFollowup(a(jwt),key(key),followupId,req));
 }
 @PostMapping("/episodes/{id}/order-links")
 public ResponseEntity<Object> link(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody LinkRequest req){
  return reply(store.linkOrder(a(jwt),key(key),id,req));
 }
 @PostMapping("/episodes/{id}/close")
 public ResponseEntity<Object> close(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody CloseRequest req){
  return reply(store.close(a(jwt),key(key),id,req));
 }
 @PostMapping("/episodes/{id}/cancel")
 public ResponseEntity<Object> cancel(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody CancelRequest req){
  return reply(store.cancel(a(jwt),key(key),id,req));
 }
 @GetMapping("/config")
 public ResponseEntity<Map<String,Object>> config(@AuthenticationPrincipal Jwt jwt){return ok(store.configuration(a(jwt)));}
 /** The hospital setting: one person may propose and switch on a programme or pathway (V112). */
 @PostMapping("/config/one-person")
 public ResponseEntity<Object> onePerson(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody OnePersonRequest req){
  return reply(store.changeOnePerson(a(jwt),key(key),req));
 }
 /** The hospital setting: the specialties kept apart (V113). 202: taking one off waits for another person. */
 @PostMapping("/config/confidential")
 public ResponseEntity<Object> confidential(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ConfidentialRequest req){
  return reply(store.changeConfidential(a(jwt),key(key),req));
 }
 @PostMapping("/config/packages")
 public ResponseEntity<Object> proposePackage(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ActivationRequest req){
  return reply(store.proposeActivation(a(jwt),key(key),req));
 }
 @PostMapping("/config/packages/{id}/{operation}")
 public ResponseEntity<Object> packageAction(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@PathVariable String operation,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Action req){
  return reply(store.actOnActivation(a(jwt),key(key),id,operation,req));
 }
 @PostMapping("/config/pathways")
 public ResponseEntity<Object> proposePathway(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody PathwayRequest req){
  return reply(store.proposePathway(a(jwt),key(key),req));
 }
 @PostMapping("/config/pathways/{id}/{operation}")
 public ResponseEntity<Object> pathwayAction(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@PathVariable String operation,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Action req){
  return reply(store.actOnPathway(a(jwt),key(key),id,operation,req));
 }
 @PostMapping("/config/closure-reasons")
 public ResponseEntity<Object> addReason(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ReasonRequest req){
  return reply(store.addClosureReason(a(jwt),key(key),req));
 }
 /** Takes a closing reason off the list or puts it back; it is never deleted. */
 @PostMapping("/config/closure-reasons/{code}")
 public ResponseEntity<Object> switchReason(@AuthenticationPrincipal Jwt jwt,@PathVariable String code,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ReasonSwitch req){
  return reply(store.switchClosureReason(a(jwt),key(key),code,req));
 }
}
