package org.medicuria.scheduling;

import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.scheduling.SchedulingApplication.*;
import static org.medicuria.scheduling.SchedulingStore.*;

/**
 * Addresses of the appointments service. It only reads the request; rights and rules are in the store.
 */
@RestController
@RequestMapping("/api/v1/scheduling")
public class SchedulingApi {
 private final SchedulingStore store;private final Clock clock;private final IdentityProofVerifier proofs;
 public SchedulingApi(SchedulingStore store,Clock clock,IdentityProofVerifier proofs){this.store=store;this.clock=clock;this.proofs=proofs;}
 public record ProofToken(String token){}
 private Actor a(Jwt jwt){return actor(jwt,clock.instant());}
 private UUID key(String value){
  try{return UUID.fromString(Objects.requireNonNull(value));}
  catch(IllegalArgumentException|NullPointerException e){throw new Denied("idempotency_key_required");}
 }
 private static ResponseEntity<Object> reply(Reply r){
  return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());
 }
 @PostMapping("/patient-selection")
 public ResponseEntity<Map<String,UUID>> selectPatient(@AuthenticationPrincipal Jwt jwt,@RequestBody PatientSelection request){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.selectPatient(a(jwt),request));
 }
 /** Takes the signed proof that a patient was identified; each proof is accepted once. */
 @PostMapping("/patient-proofs")
 public ResponseEntity<Object> redeemProof(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false) String key,@RequestBody ProofToken request){
  Actor actor=a(jwt);
  return reply(store.redeem(actor,key(key),proofs.verify(actor,request.token(),clock.instant())));
 }
 @GetMapping("/resources/{id}/availability")
 public ResponseEntity<Map<String,Object>> availability(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
   @RequestParam java.time.Instant from,@RequestParam java.time.Instant to,@RequestParam(defaultValue="50") int limit){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.availability(a(jwt),id,from,to,limit));
 }
 /** One patient's appointments in this facility, newest first (read only; m02:read_patient). */
 @GetMapping("/patients/{patientRef}/appointments")
 public ResponseEntity<Map<String,Object>> patientAppointments(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID patientRef,
   @RequestParam(defaultValue="50") int limit){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.patientAppointments(a(jwt),patientRef,limit));
 }
 /** The bookings moved or cancelled in the last days, for the patient portal (read only; m02:read_patient). */
 @GetMapping("/appointments/changes")
 public ResponseEntity<Map<String,Object>> changes(@AuthenticationPrincipal Jwt jwt,@RequestParam(required=false) UUID after,@RequestParam(defaultValue="200") int limit){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.appointmentChanges(a(jwt),after,limit));
 }
 /** Day list for reception and the clinician home: appointments whose slot starts in [from,to), earliest first (read only). */
 @GetMapping("/appointments/day")
 public ResponseEntity<Map<String,Object>> day(@AuthenticationPrincipal Jwt jwt,
   @RequestParam java.time.Instant from,@RequestParam java.time.Instant to,@RequestParam(defaultValue="50") int limit){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.day(a(jwt),from,to,limit));
 }
 /** The doctor's clinic diary: appointments and free slots of the caller's own clinic, or of the resource asked for, in at most 8 days (read only). */
 @GetMapping("/appointments/diary")
 public ResponseEntity<Map<String,Object>> diary(@AuthenticationPrincipal Jwt jwt,
   @RequestParam java.time.Instant from,@RequestParam java.time.Instant to,@RequestParam(required=false) UUID resourceId){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.diary(a(jwt),from,to,resourceId));
 }
 @GetMapping("/appointments/{id:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}}")
 public ResponseEntity<Map<String,Object>> appointment(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.appointment(a(jwt),id));
 }
 @PostMapping("/appointments/{id}/links")
 public ResponseEntity<Object> link(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
   @RequestHeader(value="Idempotency-Key",required=false) String key,@RequestBody LinkRequest req){
  return reply(store.link(a(jwt),key(key),id,req));
 }
 @GetMapping("/appointments/{id}/links")
 public ResponseEntity<Map<String,Object>> links(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.links(a(jwt),id));
 }
 @GetMapping("/facility/settings")
 public ResponseEntity<Map<String,Object>> facility(@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.facility(a(jwt)));
 }
 @PostMapping("/facility/settings")
 public ResponseEntity<Object> setFacility(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false) String key,@RequestBody FacilitySettings request){
  return reply(store.setFacility(a(jwt),key(key),request));
 }
 /** Hospital setting m02.reception.mayPublishSlots (default ON) and whether the viewer may publish, and block or reopen, slots now. */
 @GetMapping("/reception-publish-settings")
 public ResponseEntity<Map<String,Object>> receptionPublish(@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.receptionPublish(a(jwt)));
 }
 @PostMapping("/reception-publish-settings")
 public ResponseEntity<Object> setReceptionPublish(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false) String key,@RequestBody ReceptionPublishSettings request){
  return reply(store.setReceptionPublish(a(jwt),key(key),request));
 }
 /** Hospital setting m02.doctor.mayManageAppointments (default ON) and whether the viewer may confirm, cancel, mark not come and complete now. */
 @GetMapping("/doctor-appointment-settings")
 public ResponseEntity<Map<String,Object>> doctorAppointments(@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.doctorAppointments(a(jwt)));
 }
 @PostMapping("/doctor-appointment-settings")
 public ResponseEntity<Object> setDoctorAppointments(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false) String key,@RequestBody ReceptionPublishSettings request){
  return reply(store.setDoctorAppointments(a(jwt),key(key),request));
 }
 @PostMapping("/recurrence-rules")
 public ResponseEntity<Object> recurrence(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false) String key,@RequestBody Recurrence request){
  return reply(store.recurrence(a(jwt),key(key),request));
 }
 @PostMapping("/roster/shifts")
 public ResponseEntity<Object> ingestShift(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false) String key,@RequestBody RosterShift request){
  return reply(store.ingestShift(a(jwt),key(key),request));
 }
 @PostMapping("/patient-proofs/revocations")
 public ResponseEntity<Object> revokePatientProofs(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false) String key,@RequestBody ProofRevocation request){
  return reply(store.revokePatientProofs(a(jwt),key(key),request));
 }
 @GetMapping("/staff-resources")
 public ResponseEntity<Map<String,Object>> staffResources(@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(Map.of("items",store.staffResources(a(jwt))));
 }
 @PostMapping("/staff-resources")
 public ResponseEntity<Object> setStaffResource(@AuthenticationPrincipal Jwt jwt,
   @RequestHeader(value="Idempotency-Key",required=false) String key,@RequestBody StaffResource request){
  return reply(store.setStaffResource(a(jwt),key(key),request));
 }
 @PostMapping("/roster/shifts/{id}/revoke")
 public ResponseEntity<Object> revokeShift(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
   @RequestHeader(value="Idempotency-Key",required=false) String key){
  return reply(store.revokeShift(a(jwt),key(key),id));
 }
 @GetMapping("/roster/shifts")
 public ResponseEntity<Map<String,Object>> shifts(@AuthenticationPrincipal Jwt jwt,@RequestParam UUID resourceId,
   @RequestParam java.time.Instant from,@RequestParam java.time.Instant to,@RequestParam(defaultValue="50") int limit){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.shifts(a(jwt),resourceId,from,to,limit));
 }
 @PostMapping("/appointments/{id}/override")
 public ResponseEntity<Object> override(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
   @RequestHeader(value="Idempotency-Key",required=false) String key,@RequestBody OverrideRequest request){
  return reply(store.override(a(jwt),key(key),id,request));
 }
 @PostMapping("/appointments/{id}/reminders")
 public ResponseEntity<Object> reminder(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
   @RequestHeader(value="Idempotency-Key",required=false) String key,@RequestBody(required=false) Reminder request){
  return reply(store.reminder(a(jwt),key(key),id,request));
 }
 @GetMapping("/{collection}")
 public ResponseEntity<List<Map<String,Object>>> list(@AuthenticationPrincipal Jwt jwt,
   @PathVariable String collection,@RequestParam(defaultValue="25") int limit){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.list(a(jwt),collection,limit));
 }
 @GetMapping("/{collection}/page")
 public ResponseEntity<Map<String,Object>> page(@AuthenticationPrincipal Jwt jwt,@PathVariable String collection,
   @RequestParam(defaultValue="25") int limit,@RequestParam(required=false) String after,
   @RequestParam(required=false) java.time.Instant from,@RequestParam(required=false) java.time.Instant to,
   @RequestParam(required=false) UUID patient){
  // patient (appointments only, m02:read_patient): one patient's appointments, past and future; combines with from/to.
  var body=from==null&&to==null?store.page(a(jwt),collection,limit,after,patient):"slots".equals(collection)&&patient==null?store.slotRange(a(jwt),from,to,limit,after)
   :store.appointmentRange(a(jwt),collection,from,to,limit,after,patient);
  return ResponseEntity.ok().header("Cache-Control","no-store").body(body);
 }
 @PostMapping("/resources")
 public ResponseEntity<Object> resource(@AuthenticationPrincipal Jwt jwt,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Resource request){
  return reply(store.resource(a(jwt),key(key),request));
 }
 @PostMapping("/resources/{id}/names")
 public ResponseEntity<Object> resourceNames(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody ResourceNames request){
  return reply(store.nameResource(a(jwt),key(key),id,request));
 }
 @PostMapping("/slots")
 public ResponseEntity<Object> slot(@AuthenticationPrincipal Jwt jwt,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Slot request){
  return reply(store.slot(a(jwt),key(key),request));
 }
 @PostMapping("/appointments")
 public ResponseEntity<Object> book(@AuthenticationPrincipal Jwt jwt,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Booking request){
  return reply(store.book(a(jwt),key(key),request));
 }
 @PostMapping("/appointments/{id}/{action}")
 public ResponseEntity<Object> transition(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
  @PathVariable String action,@RequestHeader(value="Idempotency-Key",required=false)String key,
  @RequestBody Closure request){
  return reply(store.appointmentAction(a(jwt),key(key),id,action,request));
 }
 /** "With doctor": stamps the start of the consultation on an arrived appointment. */
 @PostMapping("/appointments/{id}/start")
 public ResponseEntity<Object> startConsultation(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Version request){
  return reply(store.startConsultation(a(jwt),key(key),id,request));
 }
 @PostMapping("/appointments/{id}/reschedule")
 public ResponseEntity<Object> move(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Move request){
  return reply(store.reschedule(a(jwt),key(key),id,request));
 }
 @PostMapping("/waitlist")
 public ResponseEntity<Object> waitlist(@AuthenticationPrincipal Jwt jwt,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Wait request){
  return reply(store.waitlist(a(jwt),key(key),request));
 }
 @PostMapping("/waitlist/{id}/offer")
 public ResponseEntity<Object> offer(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Offer request){
  return reply(store.offer(a(jwt),key(key),id,request));
 }
 @GetMapping("/slots/{id:[0-9a-fA-F-]+}")
 public ResponseEntity<Map<String,Object>> slotOne(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.record(a(jwt),"slots",id));
 }
 @GetMapping("/waitlist/{id:[0-9a-fA-F-]+}")
 public ResponseEntity<Map<String,Object>> waitlistOne(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.record(a(jwt),"waitlist",id));
 }
 @GetMapping("/resources/{id:[0-9a-fA-F-]+}")
 public ResponseEntity<Map<String,Object>> resourceOne(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.record(a(jwt),"resources",id));
 }
 @PostMapping("/waitlist/{id}/cancel")
 public ResponseEntity<Object> cancelWaitlist(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Closure request){
  return reply(store.cancelWaitlist(a(jwt),key(key),id,request));
 }
 @PostMapping("/waitlist/{id}/expire")
 public ResponseEntity<Object> expire(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Version request){
  return reply(store.expireOffer(a(jwt),key(key),id,request));
 }
 @PostMapping("/slots/{id}/block")
 public ResponseEntity<Object> block(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Block request){
  return reply(store.blockSlot(a(jwt),key(key),id,request));
 }
 @PostMapping("/slots/{id}/unblock")
 public ResponseEntity<Object> unblock(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Version request){
  return reply(store.unblockSlot(a(jwt),key(key),id,request));
 }
 @GetMapping("/appointments/{id}/history")
 public ResponseEntity<Map<String,Object>> history(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
   @RequestParam(defaultValue="50") int limit){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(store.history(a(jwt),id,limit));
 }
 @PostMapping("/waitlist/{id}/accept")
 public ResponseEntity<Object> accept(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,
  @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Version request){
  return reply(store.accept(a(jwt),key(key),id,request));
 }
}
