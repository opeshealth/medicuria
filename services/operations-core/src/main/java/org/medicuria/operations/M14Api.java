package org.medicuria.operations;

import java.time.Instant;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M14 surgery / theatre / anaesthesia / recovery API. Built at the product owner's direction; M14 source is unknown (Issue #71).
 * Same admission as every operations route: validated JWT AND a current revocable workforce grant, then per-endpoint m14:* permission in the service.
 */
@RestController
@RequestMapping("/api/v1/operations/M14")
public final class M14Api {
 private final WorkforceAdmission admission;private final M14Service service;
 public M14Api(WorkforceAdmission admission,M14Service service){this.admission=admission;this.service=service;}
 private Actor actor(Jwt jwt){return admission.requireAuthoritativeGrant(jwt);}

 @GetMapping("/config") public List<Map<String,Object>> config(@RequestParam(required=false)String kind,@AuthenticationPrincipal Jwt jwt){return service.listConfig(actor(jwt),kind);}
 @GetMapping("/config/status") public Map<String,Object> configStatus(@AuthenticationPrincipal Jwt jwt){return service.configStatus(actor(jwt));}
 @PostMapping("/config") public Map<String,Object> propose(@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return service.proposeConfig(actor(jwt),body);}
 @PostMapping("/config/decision") public Map<String,Object> decide(@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){
  if(!(body.get("activate") instanceof Boolean act))throw new WorkflowViolation("invalid_decision");
  return service.decideConfig(actor(jwt),body,act);
 }

 @PostMapping("/cases") public Map<String,Object> book(@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return service.submitBooking(actor(jwt),body);}
 @GetMapping("/cases") public List<Map<String,Object>> cases(@RequestParam(required=false)String state,@RequestParam(required=false)String from,@RequestParam(required=false)String to,
   @RequestParam(defaultValue="100")int limit,@RequestParam(defaultValue="0")int offset,@AuthenticationPrincipal Jwt jwt){
  Instant f,t;
  try{f=from==null?null:Instant.parse(from);t=to==null?null:Instant.parse(to);}catch(RuntimeException e){throw new WorkflowViolation("invalid_range");}
  return service.listCases(actor(jwt),state,f,t,limit,offset);
 }
 /** Hospital time zone for the summary's days (M02 when connected, else the deployment zone); never guessed. Set by Spring after construction. */
 private FacilityZones zones=FacilityZones.fixed(null);
 @org.springframework.beans.factory.annotation.Autowired
 void installZone(@org.springframework.beans.factory.annotation.Value("${medicuria.ops.facility-zone:}") String facilityZone){zones=FacilityZones.operations(facilityZone);}
 /** Counts for the drawn theatre home and schedule (exact-theatre 19), read by the database. Dates arrive percent-encoded: decoded before parsing. */
 @GetMapping("/cases/summary") public Map<String,Object> summary(@RequestParam String from,@RequestParam String to,@AuthenticationPrincipal Jwt jwt){
  Instant f,t;
  try{f=Instant.parse(decoded(from));t=Instant.parse(decoded(to));}
  catch(RuntimeException e){throw new WorkflowViolation("invalid_range");}
  Actor a=actor(jwt);
  // The zone is read outside the database transaction (FacilityZones contract); no zone means the summary is refused, not guessed.
  java.time.ZoneId zone=zones.read(a.cell(),a.facility()).orElseThrow(()->new WorkflowViolation("facility_zone_not_configured"));
  return service.caseSummary(a,f,t,zone);
 }
 /** A date still percent-encoded by a proxy (%3A) is decoded once; a plain one is left alone so a '+' offset is not turned into a space. */
 private static String decoded(String v){return v.indexOf('%')<0?v:java.net.URLDecoder.decode(v.replace("+","%2B"),java.nio.charset.StandardCharsets.UTF_8);}
 @GetMapping("/cases/{id}") public Map<String,Object> details(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){return service.details(actor(jwt),id);}
 @PostMapping("/cases/{id}/schedule") public Map<String,Object> schedule(@PathVariable UUID id,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return service.schedule(actor(jwt),id,body);}
 @PostMapping("/cases/{id}/consent") public Map<String,Object> consent(@PathVariable UUID id,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return service.recordConsent(actor(jwt),id,body);}
 @PostMapping("/cases/{id}/cancel") public Map<String,Object> cancel(@PathVariable UUID id,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return service.cancel(actor(jwt),id,body);}
 @PostMapping("/cases/{id}/checklist") public Map<String,Object> checklist(@PathVariable UUID id,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return service.recordChecklist(actor(jwt),id,body);}
 @PostMapping("/cases/{id}/exceptions") public Map<String,Object> exception(@PathVariable UUID id,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return service.recordException(actor(jwt),id,body);}
 @PostMapping("/cases/{id}/exception-approvals") public Map<String,Object> approve(@PathVariable UUID id,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){
  Object x=body.get("exceptionId");
  try{return service.approveException(actor(jwt),id,UUID.fromString(String.valueOf(x)),body);}catch(IllegalArgumentException e){throw new WorkflowViolation("invalid_exception");}
 }
 @PostMapping("/cases/{id}/readiness") public Map<String,Object> readiness(@PathVariable UUID id,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return service.confirmReadiness(actor(jwt),id,body);}
 @PostMapping("/cases/{id}/start") public Map<String,Object> start(@PathVariable UUID id,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return service.startProcedure(actor(jwt),id,body);}
 @PostMapping("/cases/{id}/anaesthesia") public Map<String,Object> anaesthesia(@PathVariable UUID id,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return service.recordAnaesthesia(actor(jwt),id,body);}
 @PostMapping("/cases/{id}/intraop") public Map<String,Object> intraop(@PathVariable UUID id,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return service.recordIntraop(actor(jwt),id,body);}
 /** Closes a case the usual handover cannot close: died, intensive care, other hospital, operation abandoned (V1331). */
 @PostMapping("/cases/{id}/closure") public Map<String,Object> closure(@PathVariable UUID id,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return service.closeCase(actor(jwt),id,body);}
 @PostMapping("/cases/{id}/outcome") public Map<String,Object> outcome(@PathVariable UUID id,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return service.recordOutcome(actor(jwt),id,body);}
 @PostMapping("/cases/{id}/recovery") public Map<String,Object> recovery(@PathVariable UUID id,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return service.assessRecovery(actor(jwt),id,body);}
 @PostMapping("/cases/{id}/handover") public Map<String,Object> handover(@PathVariable UUID id,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return service.requestHandover(actor(jwt),id,body);}
 @PostMapping("/cases/{id}/handover/acknowledge") public Map<String,Object> acknowledgeHandover(@PathVariable UUID id,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return service.acknowledgeHandover(actor(jwt),id,body);}

 @GetMapping("/handovers/incoming") public List<Map<String,Object>> incoming(@AuthenticationPrincipal Jwt jwt){return service.incomingHandovers(actor(jwt));}
 @GetMapping("/handovers/receivers") public List<Map<String,Object>> receivers(@AuthenticationPrincipal Jwt jwt){return service.handoverReceivers(actor(jwt));}

 /** Controller-local mapping (takes precedence over the shared advice) so gate refusals are 409/422 rather than a generic 403. */
 @ExceptionHandler(WorkflowViolation.class)
 public ResponseEntity<Map<String,String>> violation(WorkflowViolation ex){
  return ResponseEntity.status(status(ex.getMessage())).body(Map.of("error",ex.getMessage()));
 }
 static HttpStatus status(String c){
  if(c.equals("not_found"))return HttpStatus.NOT_FOUND;
  if(Set.of("workforce_grant_source_not_integrated","database_role_denied").contains(c))return HttpStatus.SERVICE_UNAVAILABLE;
  if(Set.of("stale_version","idempotency_collision","invalid_case_state","decision_already_made","stale_handover_request","m14_stale_handover_request","invalid_config_state","m14_room_conflict","m14_room_turnover_conflict","m14_invalid_case_transition","m14_displace_not_allowed","m14_case_waits_for_a_new_time","m14_anaesthesia_chart_already_signed","payment_required","payment_price_missing").contains(c))return HttpStatus.CONFLICT; // a chart is signed once
  if(c.endsWith("_not_configured")||c.endsWith("_not_complete")||c.endsWith("_not_met")||c.endsWith("_missing")||c.endsWith("_incomplete")||c.endsWith("_wrong_case_state")
     ||c.startsWith("m14_consent_")||c.startsWith("m14_gate_")||c.equals("m14_site_mismatch")||c.equals("m14_readiness_check_required")||c.equals("consent_basis_required")||c.equals("identity_confirmation_required")
     ||c.equals("m14_receiver_not_on_shift")||c.equals("m14_laterality_required")||c.startsWith("m14_exception_")||c.equals("m14_sign_in_not_complete")||c.equals("m14_counts_incomplete")||c.startsWith("m14_recovery_")||c.equals("m14_scrub_and_circulating_differ"))return HttpStatus.UNPROCESSABLE_ENTITY;
  if(c.startsWith("invalid_")||c.equals("note_required")||c.equals("count_discrepancy_note_required")||c.equals("idempotency_key_required"))return HttpStatus.BAD_REQUEST;
  return HttpStatus.FORBIDDEN;
 }
}
