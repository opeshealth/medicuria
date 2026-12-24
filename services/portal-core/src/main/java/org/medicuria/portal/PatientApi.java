package org.medicuria.portal;

import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.portal.PatientPorts.*;
import org.medicuria.portal.PatientStore.*;
import static org.medicuria.portal.Rules.*;

/** Patient self-service (/me/**) and the staff counterparts for appointments and messages.
 * The patient session comes ONLY from the injected PatientSessionResolver; the default refuses with
 * patient_identity_unverified because patient authentication belongs to P03. */
@RestController
@RequestMapping("/api/v1/portal")
public class PatientApi {
 private final PatientStore patient;private final PatientSessionResolver sessions;
 private final PortalStore store;private final Clock clock;private final RecordCopyRequests copies;
 public PatientApi(PatientStore patient,PatientSessionResolver sessions,PortalStore store,Clock clock,RecordCopyRequests copies){
  this.patient=patient;this.sessions=sessions;this.store=store;this.clock=clock;this.copies=copies;
 }
 /** Resolves the signed-in patient for every call. Any failure counts as "not identified"; there is no guest access. */
 private PatientSession session(Jwt jwt){
  PatientSession s;
  try{s=sessions.resolve(jwt);}
  catch(Problem p){throw p;}
  catch(RuntimeException e){throw new Problem("patient_identity_unverified");}
  if(s==null)throw new Problem("patient_identity_unverified");
  // Drawing 20 Open sessions (V331): every served session is recorded, and one the patient signed out is refused.
  patient.touchSession(s,PatientStore.sessionHash(jwt),PatientStore.deviceOf(userAgent()));
  return s;
 }
 private Actor staff(Jwt jwt){return PortalPlatform.actor(jwt,clock.instant());}
 private static UUID key(String header){
  try{return UUID.fromString(Objects.requireNonNull(header));}
  catch(IllegalArgumentException|NullPointerException e){throw new Problem("idempotency_key_required");}
 }
 private static <T> ResponseEntity<T> ok(T body){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(body);
 }
 private static ResponseEntity<Object> reply(PortalStore.Reply r){
  return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());
 }

 @GetMapping("/me/home") public ResponseEntity<Map<String,Object>> home(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(required=false)UUID subject){return ok(patient.home(session(jwt),subject));}
 @GetMapping("/me/record") public ResponseEntity<Map<String,Object>> record(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(required=false)UUID subject){return ok(patient.record(session(jwt),subject));}
 @GetMapping("/me/record/open") public ResponseEntity<Map<String,Object>> open(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(required=false)UUID subject,@RequestParam String resource){
  return ok(patient.openRecord(session(jwt),subject,resource));}

 @GetMapping("/me/appointments/slots") public ResponseEntity<List<Map<String,Object>>> slots(
   @AuthenticationPrincipal Jwt jwt,@RequestParam(required=false)UUID subject,@RequestParam String service,
   @RequestParam Instant from,@RequestParam Instant to){
  return ok(patient.freeSlots(session(jwt),subject,service,from,to));}
 @GetMapping("/me/appointments/services") public ResponseEntity<List<String>> services(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(required=false)UUID subject){return ok(patient.services(session(jwt),subject));}
 @GetMapping("/me/threads/teams") public ResponseEntity<List<String>> teams(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(required=false)UUID subject){return ok(patient.teams(session(jwt),subject));}
 @GetMapping("/me/appointments") public ResponseEntity<List<Object>> appointments(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(required=false)UUID subject){return ok(patient.appointments(session(jwt),subject));}
 @GetMapping("/me/appointments/{id}") public ResponseEntity<Map<String,Object>> appointment(
   @AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@RequestParam(required=false)UUID subject){
  return ok(patient.appointment(session(jwt),subject,id));}
 @PostMapping("/me/appointments") public ResponseEntity<Object> requestAppointment(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Appointment body){
  return reply(patient.requestAppointment(session(jwt),key(key),body));}
 @PostMapping("/me/appointments/{id}/cancel") public ResponseEntity<Object> cancel(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestParam(required=false)UUID subject,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Cancel body){
  return reply(patient.cancelAppointment(session(jwt),key(key),subject,id,body));}
 @PostMapping("/me/appointments/{id}/check-in") public ResponseEntity<Object> checkIn(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestParam(required=false)UUID subject,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Version body){
  return reply(patient.checkIn(session(jwt),key(key),subject,id,body));}

 @GetMapping("/me/threads") public ResponseEntity<List<Object>> threads(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(required=false)UUID subject){return ok(patient.threads(session(jwt),subject));}
 @GetMapping("/me/threads/{id}") public ResponseEntity<Map<String,Object>> thread(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestParam(required=false)UUID subject){return ok(patient.thread(session(jwt),subject,id));}
 @PostMapping("/me/threads") public ResponseEntity<Object> openThread(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody NewThread body){
  return reply(patient.openThread(session(jwt),key(key),body));}
 @PostMapping("/me/threads/{id}/messages") public ResponseEntity<Object> post(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestParam(required=false)UUID subject,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody PatientPost body){
  return reply(patient.post(session(jwt),key(key),subject,id,body));}
 // Files of the patient's own thread, kept in the operations document store (V1140) through the portal's service client (V350).
 @GetMapping("/me/threads/{id}/files") public ResponseEntity<Map<String,Object>> threadFiles(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestParam(required=false)UUID subject){return ok(patient.threadFiles(session(jwt),subject,id));}
 @PostMapping("/me/threads/{id}/files") public ResponseEntity<Object> attachFile(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestParam(required=false)UUID subject,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody PatientStore.ThreadFile body){
  return reply(patient.attachToThread(session(jwt),key(key),subject,id,body));}
 /** Always sent as a download with type sniffing off, so an uploaded file is never run by the browser. */
 @GetMapping("/me/threads/{id}/files/{document}") public ResponseEntity<byte[]> threadFile(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@PathVariable UUID document,@RequestParam(required=false)UUID subject){
  var f=patient.threadFile(session(jwt),subject,id,document);
  return ResponseEntity.ok().header("Cache-Control","no-store").header("X-Content-Type-Options","nosniff")
   .header("Content-Disposition",f.contentDisposition()).contentType(org.springframework.http.MediaType.APPLICATION_OCTET_STREAM).body(f.content());}
 @PostMapping("/me/threads/{id}/read") public ResponseEntity<Object> read(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestParam(required=false)UUID subject,
   @RequestHeader(value="Idempotency-Key",required=false)String key){
  return reply(patient.markRead(session(jwt),key(key),subject,id));}
 /** Drawing 20 "Close" on a conversation: the patient closes their own thread; messages are kept. */
 @PostMapping("/me/threads/{id}/close") public ResponseEntity<Object> closeThread(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestParam(required=false)UUID subject,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Version body){
  return reply(patient.closeThread(session(jwt),key(key),subject,id,body.expectedVersion()));}

 @GetMapping("/me/queue-status") public ResponseEntity<Map<String,Object>> queueStatus(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(required=false)UUID subject){return ok(patient.queueStatus(session(jwt),subject));}
 @GetMapping("/me/bills/currency-names") public ResponseEntity<Map<String,Object>> currencyNames(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(required=false)UUID subject){return ok(patient.currencyDisplayNames(session(jwt),subject));}
 @GetMapping("/me/bills") public ResponseEntity<Map<String,Object>> bills(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(required=false)UUID subject){return ok(patient.bills(session(jwt),subject));}
 @PostMapping("/me/bills/pay") public ResponseEntity<Map<String,Object>> pay(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(required=false)UUID subject,@RequestParam String invoice,
   @RequestHeader(value="Idempotency-Key",required=false)String key){
  return ok(patient.startPayment(session(jwt),key(key),subject,invoice));}

 @GetMapping("/me/preferences") public ResponseEntity<Map<String,Object>> preferences(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(required=false)UUID subject){return ok(patient.preferences(session(jwt),subject));}
 @PostMapping("/me/preferences") public ResponseEntity<Object> savePreferences(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Preferences body){
  return reply(patient.savePreferences(session(jwt),key(key),body));}
 /** Whose record a copy is asked of: null is the signed-in patient. */
 public record CopyOf(UUID subject){}
 @GetMapping("/me/record-copies") public ResponseEntity<Map<String,Object>> recordCopies(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(required=false)UUID subject){return ok(copies.list(session(jwt),subject));}
 @PostMapping("/me/record-copies") public ResponseEntity<Object> recordCopy(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody CopyOf body){
  return reply(copies.request(session(jwt),key(key),body.subject()));}
 @GetMapping("/me/corrections") public ResponseEntity<List<Object>> corrections(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(required=false)UUID subject){return ok(patient.corrections(session(jwt),subject));}
 @PostMapping("/me/corrections") public ResponseEntity<Object> correction(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Correction body){
  return reply(patient.requestCorrection(session(jwt),key(key),body));}

 @GetMapping("/me/notices") public ResponseEntity<List<Object>> notices(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(required=false)UUID subject){return ok(patient.notices(session(jwt),subject));}
 @GetMapping("/me/care") public ResponseEntity<List<Object>> care(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(required=false)UUID subject){return ok(patient.care(session(jwt),subject));}
 @GetMapping("/me/family") public ResponseEntity<List<Object>> family(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(required=false)UUID subject){return ok(patient.family(session(jwt),subject));}

 @PostMapping("/me/care/seen") public ResponseEntity<Object> careSeen(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody CareSeen body){
  return reply(patient.markSeen(session(jwt),key(key),body));}
 @GetMapping("/me/family/requests") public ResponseEntity<List<Object>> proxyRequests(@AuthenticationPrincipal Jwt jwt){
  return ok(patient.proxyRequests(session(jwt)));}
 @PostMapping("/me/family/requests") public ResponseEntity<Object> requestProxy(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ProxyRequest body){
  return reply(patient.requestProxy(session(jwt),key(key),body));}
 @PostMapping("/me/family/requests/{id}/withdraw") public ResponseEntity<Object> withdrawProxy(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Version body){
  return reply(patient.withdrawProxy(session(jwt),key(key),id,body.expectedVersion()));}
 @GetMapping("/me/appointments/history") public ResponseEntity<List<Object>> appointmentHistory(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(required=false)UUID subject){return ok(patient.appointmentHistory(session(jwt),subject));}

 @PostMapping("/me/family/{id}/remove") public ResponseEntity<Object> removeAccess(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Reasoned body){
  return reply(patient.removeAccess(session(jwt),key(key),id,body));}

 @GetMapping("/me/profile") public ResponseEntity<Map<String,Object>> profile(@AuthenticationPrincipal Jwt jwt){
  return ok(patient.profile(session(jwt)));}
 @GetMapping("/me/sessions") public ResponseEntity<List<Object>> sessions(@AuthenticationPrincipal Jwt jwt){
  return ok(patient.sessions(session(jwt),PatientStore.sessionHash(jwt)));}
 @PostMapping("/me/sessions/{id}/end") public ResponseEntity<Object> endSession(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key){
  return reply(patient.endSession(session(jwt),key(key),id,PatientStore.sessionHash(jwt)));}
 private static String userAgent(){
  var r=org.springframework.web.context.request.RequestContextHolder.getRequestAttributes();
  return r instanceof org.springframework.web.context.request.ServletRequestAttributes sra?sra.getRequest().getHeader("User-Agent"):null;
 }
 @GetMapping("/me/consents") public ResponseEntity<List<Object>> consents(@AuthenticationPrincipal Jwt jwt){
  return ok(patient.consents(session(jwt)));}
 @PostMapping("/me/consents") public ResponseEntity<Object> consentChoice(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody PatientStore.ConsentChoice body){
  return reply(patient.chooseConsent(session(jwt),key(key),body));}
 @GetMapping("/me/profile/requests") public ResponseEntity<List<Object>> profileRequests(@AuthenticationPrincipal Jwt jwt){
  return ok(patient.profileRequests(session(jwt)));}
 @PostMapping("/me/profile/requests") public ResponseEntity<Object> profileChange(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ProfileChange body){
  return reply(patient.requestProfileChange(session(jwt),key(key),body));}
 @PostMapping("/me/profile/requests/{id}/cancel") public ResponseEntity<Object> profileCancel(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Version body){
  return reply(patient.cancelProfileChange(session(jwt),key(key),id,body.expectedVersion()));}

 // ---- staff counterparts
 @GetMapping("/profile-requests") public ResponseEntity<List<Object>> staffProfileRequests(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(defaultValue="25")int limit){return ok(store.listing(staff(jwt),"profile_requests",limit));}
 @PostMapping("/profile-requests/{id}/decide") public ResponseEntity<Object> decideProfile(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ProxyDecision body){
  return reply(patient.decideProfileChange(staff(jwt),key(key),id,body));}
 @GetMapping("/proxy-requests") public ResponseEntity<List<Object>> staffProxyRequests(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(defaultValue="25")int limit){return ok(store.listing(staff(jwt),"proxy_requests",limit));}
 @PostMapping("/proxy-requests/{id}/decide") public ResponseEntity<Object> decideProxy(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ProxyDecision body){
  return reply(patient.decideProxy(staff(jwt),key(key),id,body));}
 @GetMapping("/appointments") public ResponseEntity<List<Object>> staffAppointments(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(defaultValue="25")int limit){return ok(store.listing(staff(jwt),"appointment_requests",limit));}
 @GetMapping("/threads") public ResponseEntity<List<Object>> staffThreads(@AuthenticationPrincipal Jwt jwt,
   @RequestParam(defaultValue="25")int limit){return ok(store.listing(staff(jwt),"message_threads",limit));}
 @GetMapping("/threads/{id}") public ResponseEntity<Map<String,Object>> staffThread(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id){return ok(patient.staffThread(staff(jwt),id));}
 @PostMapping("/appointments/{id}/decide") public ResponseEntity<Object> decide(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Decision body){
  return reply(patient.decide(staff(jwt),key(key),id,body));}
 @PostMapping("/threads/{id}/reply") public ResponseEntity<Object> reply(@AuthenticationPrincipal Jwt jwt,
   @PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Post body){
  return reply(patient.reply(staff(jwt),key(key),id,body));}
}
