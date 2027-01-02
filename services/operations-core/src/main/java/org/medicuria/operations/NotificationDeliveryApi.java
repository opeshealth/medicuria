package org.medicuria.operations;

import java.time.Instant;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M37 delivery reliability endpoints. Staff routes require the validated JWT AND a current workforce grant
 * (same admission as every other operations API). The provider callback is NOT JWT based: it is accepted only
 * with a valid HMAC over the raw body bound to the cell/facility in the path (see OperationsSecurity).
 */
@RestController
public final class NotificationDeliveryApi {
 private final WorkforceAdmission admission;
 private final NotificationDeliveryService service;
 private final ProviderSignatures signature;
 public NotificationDeliveryApi(WorkforceAdmission admission,NotificationDeliveryService service,
  ProviderSignatures signature){
  this.admission=admission;this.service=service;this.signature=signature;
 }
 /** The setting the other services read too (MEDICURIA_HAND_OFF_LATE_MINUTES). */
 private java.time.Duration lateAfter=NotificationDeliveryService.late(null);
 @org.springframework.beans.factory.annotation.Autowired void lateAfter(@org.springframework.beans.factory.annotation.Value("${MEDICURIA_HAND_OFF_LATE_MINUTES:}")String minutes){lateAfter=NotificationDeliveryService.late(minutes);}
 private OperationWorkflow.Actor actor(Jwt jwt){return admission.requireAuthoritativeGrant(jwt);}
 public record PreferenceRequest(String recipientRef,String channel,boolean optedIn,boolean allowRestricted,
  String consentScope,String locale){}
 /**
  * One internal staff message (reception Messages: New message and Reply). The service requires m37:create and keeps one item per commandId.
  * link (optional): the staff page the message is about, for example /workforce/hr/accounts/{id}; the inbox returns it as deep_link.
  * raisedBy (optional): the person whose call a service passes on; they never receive it themselves and are told when nobody does.
  */
 public record ComposeRequest(String recipientRef,String title,String body,String severity,String locale,UUID commandId,String link,UUID raisedBy){}
 @PostMapping("/api/v1/operations/connectors/M37/compose")
 public ResponseEntity<OperationWorkflow.Item> compose(@RequestBody ComposeRequest r,@AuthenticationPrincipal Jwt jwt){
  if(r==null||r.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  var item=service.compose(actor(jwt),r.commandId(),r.recipientRef(),r.title(),r.body(),r.severity(),r.locale(),r.link(),r.raisedBy());
  return ResponseEntity.status(HttpStatus.CREATED).body(item);}
 public record TypePreferenceRequest(String type,boolean enabled){}
 public record TypePreferencesRequest(List<TypePreferenceRequest> preferences){}
 @GetMapping("/api/v1/operations/connectors/M37/notification-preferences")
 public Map<String,Object> notificationPreferences(@AuthenticationPrincipal Jwt jwt){return service.typePreferences(actor(jwt));}
 @PutMapping("/api/v1/operations/connectors/M37/notification-preferences")
 public Map<String,Object> putNotificationPreferences(@RequestBody TypePreferencesRequest r,@AuthenticationPrincipal Jwt jwt){
  if(r==null||r.preferences()==null)throw new WorkflowViolation("invalid_preference");
  return service.setTypePreferences(actor(jwt),r.preferences());}
 public record TemplateRequest(String templateRef,String locale,String body){}
 public record ActivateRequest(String templateRef,String locale,int version){}

 @PostMapping("/api/v1/operations/connectors/M37/dispatch")
 public NotificationDeliveryService.BatchResult dispatch(@RequestParam(defaultValue="10")int limit,
  @AuthenticationPrincipal Jwt jwt){return service.dispatchBatch(actor(jwt),limit);}
 @GetMapping("/api/v1/operations/connectors/M37/queue")
 public List<Map<String,Object>> queue(@RequestParam(required=false)String state,
  @RequestParam(required=false)String afterAt,@RequestParam(required=false)UUID afterId,
  @RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt jwt){
  return service.queue(actor(jwt),state,afterAt,afterId,limit);}
 /** For the line on every administrator page: a warning about messages cannot be sent as a message. */
 @GetMapping("/api/v1/operations/connectors/M37/delivery-state")
 public NotificationDeliveryService.DeliveryState deliveryState(@AuthenticationPrincipal Jwt jwt){return service.deliveryState(actor(jwt),lateAfter);}
 @GetMapping("/api/v1/operations/connectors/M37/inbox")
 public List<Map<String,Object>> inbox(@RequestParam(required=false)String beforeAt,@RequestParam(required=false)UUID beforeId,
  @RequestParam(defaultValue="50")int limit,@RequestParam(required=false)UUID itemId,@AuthenticationPrincipal Jwt jwt){
  return service.inbox(actor(jwt),beforeAt,beforeId,limit,itemId);}
 /** Messages the signed-in staff member sent, newest first; same cursor and item shape as the inbox (plus recipient_ref). */
 @GetMapping("/api/v1/operations/connectors/M37/sent")
 public List<Map<String,Object>> sent(@RequestParam(required=false)String beforeAt,@RequestParam(required=false)UUID beforeId,
  @RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt jwt){
  return service.sent(actor(jwt),beforeAt,beforeId,limit);}
 @GetMapping("/api/v1/operations/connectors/M37/{itemId}/attempts")
 public List<Map<String,Object>> attempts(@PathVariable UUID itemId,@RequestParam(defaultValue="50")int limit,
  @AuthenticationPrincipal Jwt jwt){return service.attempts(actor(jwt),itemId,limit);}
 @GetMapping("/api/v1/operations/connectors/M37/{itemId}/receipts")
 public List<Map<String,Object>> receipts(@PathVariable UUID itemId,@RequestParam(defaultValue="50")int limit,
  @AuthenticationPrincipal Jwt jwt){return service.receipts(actor(jwt),itemId,limit);}
 @PostMapping("/api/v1/operations/connectors/M37/{itemId}/acknowledge")
 public ResponseEntity<Void> acknowledge(@PathVariable UUID itemId,@RequestBody(required=false) AcknowledgeRequest r,@AuthenticationPrincipal Jwt jwt){
  service.acknowledge(actor(jwt),itemId,r==null?null:r.note());return ResponseEntity.noContent().build();}
 /** note null: the screen has no note field; a blank note: a form offered the field and it was left empty (see the service). */
 public record AcknowledgeRequest(String note){}
 public record ReadRequest(List<UUID> itemIds){}
 /** "Mark read" and "Mark all read": the signed-in person's own read marks. Never acknowledges. */
 @PostMapping("/api/v1/operations/connectors/M37/inbox/read")
 public Map<String,Object> markRead(@RequestBody ReadRequest r,@AuthenticationPrincipal Jwt jwt){
  return Map.of("read",service.markRead(actor(jwt),r==null?null:r.itemIds()));}
 /** Whether the message the caller sent with this command is in somebody's inbox yet: {itemId, state, reached}. */
 @GetMapping("/api/v1/operations/connectors/M37/reached/{commandId}")
 public Map<String,Object> reached(@PathVariable UUID commandId,@AuthenticationPrincipal Jwt jwt){return service.reached(actor(jwt),commandId);}
 /** Raised, delivered, read, forwarded, escalated and acknowledged, each with its time and person, for a message in the caller's inbox. */
 @GetMapping("/api/v1/operations/connectors/M37/{itemId}/history")
 public List<Map<String,Object>> history(@PathVariable UUID itemId,@AuthenticationPrincipal Jwt jwt){return service.history(actor(jwt),itemId);}
 /** Drawing 20 "Not my patient: forward" {commandId, toStaffId, reason}. */
 @PostMapping("/api/v1/operations/connectors/M37/{itemId}/forward")
 public Map<String,Object> forward(@PathVariable UUID itemId,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){
  UUID cmd,to;
  try{cmd=UUID.fromString(String.valueOf(body.get("commandId")));to=UUID.fromString(String.valueOf(body.get("toStaffId")));}
  catch(RuntimeException e){throw new WorkflowViolation("invalid_forward");}
  Object r=body.get("reason");
  return service.forward(actor(jwt),itemId,cmd,to,r instanceof String s?s:null);}
 @PostMapping("/api/v1/operations/connectors/M37/escalations/sweep")
 public Map<String,Integer> escalate(@RequestParam(defaultValue="25")int limit,@AuthenticationPrincipal Jwt jwt){
  return Map.of("escalated",service.escalateOverdue(actor(jwt),limit));}
 @PostMapping("/api/v1/operations/connectors/M37/unconfirmed/sweep")
 public Map<String,Integer> unconfirmed(@RequestParam(defaultValue="25")int limit,@AuthenticationPrincipal Jwt jwt){
  return Map.of("retried",service.expireUnconfirmed(actor(jwt),limit));}
 @PutMapping("/api/v1/operations/connectors/M37/preferences")
 public ResponseEntity<Void> preference(@RequestBody PreferenceRequest r,@AuthenticationPrincipal Jwt jwt){
  service.setPreference(actor(jwt),r.recipientRef(),r.channel(),r.optedIn(),r.allowRestricted(),r.consentScope(),r.locale());
  return ResponseEntity.noContent().build();}
 /** The message texts with their versions and state, for the people who write them or put them in use. */
 @GetMapping("/api/v1/operations/connectors/M37/templates")
 public List<NotificationDeliveryService.TemplateRow> templates(@AuthenticationPrincipal Jwt jwt){return service.listTemplates(actor(jwt));}
 @PostMapping("/api/v1/operations/connectors/M37/templates")
 public Map<String,Integer> template(@RequestBody TemplateRequest r,@AuthenticationPrincipal Jwt jwt){
  return Map.of("version",service.registerTemplate(actor(jwt),r.templateRef(),r.locale(),r.body()));}
 @PostMapping("/api/v1/operations/connectors/M37/templates/activate")
 public ResponseEntity<Void> activate(@RequestBody ActivateRequest r,@AuthenticationPrincipal Jwt jwt){
  service.activateTemplate(actor(jwt),r.templateRef(),r.locale(),r.version());return ResponseEntity.noContent().build();}
 /** Role recipients (role:KEY): which M02 resources form the role and its escalation target. Two people: m37:approve proposes, another m37:activate activates. */
 public record RoleRouteRequest(String roleKey,List<UUID> resourceIds,String escalationRef,String reason){}
 public record RoleRouteActivateRequest(String roleKey,int version){}
 @GetMapping("/api/v1/operations/connectors/M37/role-routes")
 public List<NotificationDeliveryService.RoleRoute> roleRoutes(@AuthenticationPrincipal Jwt jwt){return service.listRoleRoutes(actor(jwt));}
 @PostMapping("/api/v1/operations/connectors/M37/role-routes")
 public Map<String,Integer> proposeRoleRoute(@RequestBody RoleRouteRequest r,@AuthenticationPrincipal Jwt jwt){
  return Map.of("version",service.proposeRoleRoute(actor(jwt),r.roleKey(),r.resourceIds(),r.escalationRef(),r.reason()));}
 @PostMapping("/api/v1/operations/connectors/M37/role-routes/activate")
 public ResponseEntity<Void> activateRoleRoute(@RequestBody RoleRouteActivateRequest r,@AuthenticationPrincipal Jwt jwt){
  service.activateRoleRoute(actor(jwt),r.roleKey(),r.version());return ResponseEntity.noContent().build();}
 public record RoleRouteDecisionRequest(String roleKey,int version,String reason,UUID commandId){}
 /** Second person refuses a proposed route (never the proposer). */
 @PostMapping("/api/v1/operations/connectors/M37/role-routes/reject")
 public ResponseEntity<Void> rejectRoleRoute(@RequestBody RoleRouteDecisionRequest r,@AuthenticationPrincipal Jwt jwt){
  service.decideRoleRoute(actor(jwt),r.roleKey(),r.version(),"REJECT",r.reason(),r.commandId());return ResponseEntity.noContent().build();}
 /** Stops an active route (status only, never deleted). */
 @PostMapping("/api/v1/operations/connectors/M37/role-routes/retire")
 public ResponseEntity<Void> retireRoleRoute(@RequestBody RoleRouteDecisionRequest r,@AuthenticationPrincipal Jwt jwt){
  service.decideRoleRoute(actor(jwt),r.roleKey(),r.version(),"RETIRE",r.reason(),r.commandId());return ResponseEntity.noContent().build();}
 public record ToldAnotherWayRequest(String how,UUID commandId){}
 @PostMapping("/api/v1/operations/connectors/M37/{itemId}/told-another-way")
 public ResponseEntity<Void> toldAnotherWay(@PathVariable UUID itemId,@RequestBody ToldAnotherWayRequest r,@AuthenticationPrincipal Jwt jwt){
  service.toldAnotherWay(actor(jwt),itemId,r.how(),r.commandId());return ResponseEntity.noContent().build();}
 @GetMapping("/api/v1/operations/connectors/M37/told-another-way")
 public List<Map<String,Object>> toldAnotherWayList(@AuthenticationPrincipal Jwt jwt){return service.toldAnotherWayList(actor(jwt));}


 public record RedriveRequest(String reason){}
 public record ScheduleRequest(String at){}
 public record SettingsRequest(boolean internalEnabled,boolean emailEnabled,boolean smsEnabled,boolean pushEnabled,
  String defaultLocale,int ackWindowMinutes,int receiptWaitMinutes,long expectedRevision){}
 @PostMapping("/api/v1/operations/connectors/M37/{itemId}/redrive")
 public ResponseEntity<Void> redrive(@PathVariable UUID itemId,@RequestBody RedriveRequest r,@AuthenticationPrincipal Jwt jwt){
  service.redrive(actor(jwt),itemId,r.reason());return ResponseEntity.noContent().build();}
 @PostMapping("/api/v1/operations/connectors/M37/{itemId}/schedule")
 public ResponseEntity<Void> schedule(@PathVariable UUID itemId,@RequestBody ScheduleRequest r,@AuthenticationPrincipal Jwt jwt){
  Instant at;try{at=Instant.parse(r.at());}catch(RuntimeException e){throw new WorkflowViolation("invalid_schedule");}
  service.schedule(actor(jwt),itemId,at);return ResponseEntity.noContent().build();}
 /** Receipt (callback) keys live in the secret store; the administrator sees only whether they are set (M37-S03). */
 @GetMapping("/api/v1/operations/connectors/M37/receipt-keys")
 public Map<String,Object> receiptKeys(@AuthenticationPrincipal Jwt jwt){var a=actor(jwt);a.requireAny("m37:approve",NotificationDeliveryService.SETTINGS);return signature.status();}
 public record EmergencyAlertRoleRequest(String roleKey,long expectedRevision){}
 @GetMapping("/api/v1/operations/connectors/M37/settings/emergency-alert-role")
 public NotificationDeliveryService.EmergencyAlertRole emergencyAlertRole(@AuthenticationPrincipal Jwt jwt){return service.getEmergencyAlertRole(actor(jwt));}
 @PutMapping("/api/v1/operations/connectors/M37/settings/emergency-alert-role")
 public Map<String,Long> putEmergencyAlertRole(@RequestBody EmergencyAlertRoleRequest r,@AuthenticationPrincipal Jwt jwt){
  return Map.of("revision",service.putEmergencyAlertRole(actor(jwt),r.roleKey(),r.expectedRevision()));}
 /** V641: the role "alert:doctor-on-duty" reaches (a ward nurse's Escalate); DOCTOR until the hospital sets another. */
 @GetMapping("/api/v1/operations/connectors/M37/settings/doctor-on-duty-role")
 public NotificationDeliveryService.EmergencyAlertRole doctorOnDutyRole(@AuthenticationPrincipal Jwt jwt){return service.getDoctorOnDutyRole(actor(jwt));}
 @PutMapping("/api/v1/operations/connectors/M37/settings/doctor-on-duty-role")
 public Map<String,Long> putDoctorOnDutyRole(@RequestBody EmergencyAlertRoleRequest r,@AuthenticationPrincipal Jwt jwt){
  return Map.of("revision",service.putDoctorOnDutyRole(actor(jwt),r.roleKey(),r.expectedRevision()));}
 /** V1645: minutes between two calls of a critical alert nobody acknowledged, 5 to 60. */
 public record CriticalRepeatRequest(int minutes,long expectedRevision){}
 @GetMapping("/api/v1/operations/connectors/M37/settings/critical-repeat")
 public NotificationDeliveryService.CriticalRepeat criticalRepeat(@AuthenticationPrincipal Jwt jwt){return service.getCriticalRepeat(actor(jwt));}
 @PutMapping("/api/v1/operations/connectors/M37/settings/critical-repeat")
 public Map<String,Long> putCriticalRepeat(@RequestBody CriticalRepeatRequest r,@AuthenticationPrincipal Jwt jwt){
  return Map.of("revision",service.putCriticalRepeat(actor(jwt),r.minutes(),r.expectedRevision()));}
 /** V1278: FORM (default) a form that offers the note must carry it for a critical message; ALWAYS every screen must; OFF never. */
 public record CriticalNoteRequest(String rule,long expectedRevision){}
 @GetMapping("/api/v1/operations/connectors/M37/settings/critical-acknowledgement-note")
 public NotificationDeliveryService.CriticalNote criticalNote(@AuthenticationPrincipal Jwt jwt){return service.getCriticalNote(actor(jwt));}
 @PutMapping("/api/v1/operations/connectors/M37/settings/critical-acknowledgement-note")
 public Map<String,Long> putCriticalNote(@RequestBody CriticalNoteRequest r,@AuthenticationPrincipal Jwt jwt){
  return Map.of("revision",service.putCriticalNote(actor(jwt),r.rule(),r.expectedRevision()));}
 public record UrgentAlertReceiversRequest(List<String> jobs,long expectedRevision){}
 @GetMapping("/api/v1/operations/connectors/M37/settings/urgent-alert-receivers")
 public NotificationDeliveryService.UrgentAlertReceivers urgentAlertReceivers(@AuthenticationPrincipal Jwt jwt){return service.getUrgentAlertReceivers(actor(jwt));}
 @PutMapping("/api/v1/operations/connectors/M37/settings/urgent-alert-receivers")
 public Map<String,Long> putUrgentAlertReceivers(@RequestBody UrgentAlertReceiversRequest r,@AuthenticationPrincipal Jwt jwt){
  return Map.of("revision",service.putUrgentAlertReceivers(actor(jwt),r.jobs(),r.expectedRevision()));}
 /** V1333: the jobs that answer each alert role, the jobs of the second call, and whether HR's published rota covers the next 24 hours. */
 public record AlertCoverRequest(Map<String,List<String>> roles,List<String> escalationJobs,long expectedRevision){}
 @GetMapping("/api/v1/operations/connectors/M37/settings/alert-cover")
 public NotificationDeliveryService.AlertCover alertCover(@AuthenticationPrincipal Jwt jwt){return service.getAlertCover(actor(jwt));}
 @PutMapping("/api/v1/operations/connectors/M37/settings/alert-cover")
 public Map<String,Long> putAlertCover(@RequestBody AlertCoverRequest r,@AuthenticationPrincipal Jwt jwt){
  return Map.of("revision",service.putAlertCover(actor(jwt),r.roles(),r.escalationJobs(),r.expectedRevision()));}
 @GetMapping("/api/v1/operations/connectors/M37/settings")
 public NotificationDeliveryService.Settings settings(@AuthenticationPrincipal Jwt jwt){return service.getSettings(actor(jwt));}
 @PutMapping("/api/v1/operations/connectors/M37/settings")
 public Map<String,Long> putSettings(@RequestBody SettingsRequest r,@AuthenticationPrincipal Jwt jwt){
  return Map.of("revision",service.putSettings(actor(jwt),r.internalEnabled(),r.emailEnabled(),r.smsEnabled(),r.pushEnabled(),
   r.defaultLocale(),r.ackWindowMinutes(),r.receiptWaitMinutes(),r.expectedRevision()));}

 public record AllocationRequest(int perMinute,long expectedRevision){}
 @GetMapping("/api/v1/operations/connectors/M37/allocation")
 public NotificationDeliveryService.ProviderAllocation allocation(@AuthenticationPrincipal Jwt jwt){return service.getAllocation(actor(jwt));}
 @PutMapping("/api/v1/operations/connectors/M37/allocation")
 public Map<String,Long> putAllocation(@RequestBody AllocationRequest r,@AuthenticationPrincipal Jwt jwt){
  return Map.of("revision",service.putAllocation(actor(jwt),r.perMinute(),r.expectedRevision()));}

 public record LimitsRequest(int facilityPerMinute,int recipientPerMinute,int reservePercent,List<String> routineSeverities,long expectedRevision){}
 @GetMapping("/api/v1/operations/connectors/M37/limits")
 public NotificationRateLimiter.Limits limits(@AuthenticationPrincipal Jwt jwt){return service.getLimits(actor(jwt));}
 @PutMapping("/api/v1/operations/connectors/M37/limits")
 public Map<String,Long> putLimits(@RequestBody LimitsRequest r,@AuthenticationPrincipal Jwt jwt){
  return Map.of("revision",service.putLimits(actor(jwt),r.facilityPerMinute(),r.recipientPerMinute(),r.reservePercent(),r.routineSeverities(),r.expectedRevision()));}

 /** Authenticated by HMAC only. Every rejection looks identical (401) so nothing is revealed to forgers. */
 @PostMapping("/api/v1/operations/provider-callbacks/M37/{provider}/{cell}/{facility}")
 public ResponseEntity<Map<String,String>> callback(@PathVariable String provider,@PathVariable UUID cell,
  @PathVariable UUID facility,@RequestHeader(value="X-Medicuria-Key-Id",required=false)String keyId,
  @RequestHeader(value="X-Medicuria-Timestamp",required=false)String timestamp,
  @RequestHeader(value="X-Medicuria-Signature",required=false)String sig,jakarta.servlet.http.HttpServletRequest request){
  try{
   if(request.getContentLengthLong()>ProviderSignature.MAX_BODY)throw new WorkflowViolation("callback_rejected");
   byte[] body;
   try{body=request.getInputStream().readNBytes(ProviderSignature.MAX_BODY+1);}
   catch(java.io.IOException e){throw new WorkflowViolation("callback_rejected");}
   if(signature.value().isEmpty()||!provider.matches("[a-z0-9_-]{1,40}"))throw new WorkflowViolation("callback_rejected");
   signature.value().get().verify(provider,cell,facility,keyId,timestamp,sig,body,Instant.now());
   var status=service.applyReceipt(cell,facility,provider,keyId,body);
   return ResponseEntity.ok(Map.of("status",status.name()));
  }catch(WorkflowViolation e){
   if("receipt_conflict".equals(e.getMessage()))return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error","conflict"));
   return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error","rejected"));
  }
 }
}
