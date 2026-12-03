package org.medicuria.operations.devices;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.WorkforceAdmission;
import static org.medicuria.operations.devices.M36Models.*;

/** M36 HTTP surface. Every call is re-authorised against the current workforce roster; scope comes only from the verified JWT. */
@RestController
@RequestMapping("/api/v1/operations/M36")
public class M36Api {
 private final WorkforceAdmission admission;
 private final M36Service svc;
 public M36Api(WorkforceAdmission admission,M36Service svc){this.admission=admission;this.svc=svc;}
 // models + policy
 @GetMapping("/models") public List<Map<String,Object>> models(@RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt jwt){
  return svc.models(admission.requireAuthoritativeGrant(jwt),limit);}
 @PostMapping("/models") @ResponseStatus(HttpStatus.CREATED) public Map<String,Object> proposeModel(@RequestBody ModelReq r,@AuthenticationPrincipal Jwt jwt){
  return svc.proposeModel(admission.requireAuthoritativeGrant(jwt),r);}
 @PostMapping("/models/{id}/decision") public Map<String,Object> decideModel(@PathVariable UUID id,@RequestBody DecisionReq r,@AuthenticationPrincipal Jwt jwt){
  return svc.decideModel(admission.requireAuthoritativeGrant(jwt),id,r);}
 @GetMapping("/policy") public List<Map<String,Object>> policies(@AuthenticationPrincipal Jwt jwt){
  return svc.policies(admission.requireAuthoritativeGrant(jwt));}
 @PostMapping("/policy") @ResponseStatus(HttpStatus.CREATED) public Map<String,Object> proposePolicy(@RequestBody PolicyReq r,@AuthenticationPrincipal Jwt jwt){
  return svc.proposePolicy(admission.requireAuthoritativeGrant(jwt),r);}
 @PostMapping("/policy/{id}/decision") public Map<String,Object> decidePolicy(@PathVariable UUID id,@RequestBody DecisionReq r,@AuthenticationPrincipal Jwt jwt){
  return svc.decidePolicy(admission.requireAuthoritativeGrant(jwt),id,r);}
 // devices + mappings
 @GetMapping("/devices") public List<Map<String,Object>> devices(@RequestParam(required=false)String state,
   @RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt jwt){
  return svc.devices(admission.requireAuthoritativeGrant(jwt),state,limit);}
 @GetMapping("/devices/{id}") public Map<String,Object> device(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){
  return svc.device(admission.requireAuthoritativeGrant(jwt),id);}
 @PostMapping("/devices") @ResponseStatus(HttpStatus.CREATED) public Map<String,Object> enrol(@RequestBody EnrolReq r,@AuthenticationPrincipal Jwt jwt){
  return svc.enrol(admission.requireAuthoritativeGrant(jwt),r);}
 @PostMapping("/devices/{id}/actions") public Map<String,Object> deviceAction(@PathVariable UUID id,@RequestBody DeviceActionReq r,@AuthenticationPrincipal Jwt jwt){
  return svc.deviceAction(admission.requireAuthoritativeGrant(jwt),id,r);}
 @GetMapping("/devices/{id}/mappings") public List<Map<String,Object>> mappings(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){
  return svc.mappings(admission.requireAuthoritativeGrant(jwt),id);}
 @PostMapping("/devices/{id}/mappings") @ResponseStatus(HttpStatus.CREATED) public Map<String,Object> proposeMapping(@PathVariable UUID id,
   @RequestBody MappingReq r,@AuthenticationPrincipal Jwt jwt){
  return svc.proposeMapping(admission.requireAuthoritativeGrant(jwt),id,r);}
 @PostMapping("/mappings/{id}/decision") public Map<String,Object> decideMapping(@PathVariable UUID id,@RequestBody DecisionReq r,@AuthenticationPrincipal Jwt jwt){
  return svc.decideMapping(admission.requireAuthoritativeGrant(jwt),id,r);}
 // associations
 @GetMapping("/associations") public List<Map<String,Object>> associations(@RequestParam(required=false)UUID deviceId,
   @RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt jwt){
  return svc.associations(admission.requireAuthoritativeGrant(jwt),deviceId,limit);}
 @PostMapping("/associations") @ResponseStatus(HttpStatus.CREATED) public Map<String,Object> associate(@RequestBody AssociationReq r,@AuthenticationPrincipal Jwt jwt){
  return svc.associate(admission.requireAuthoritativeGrant(jwt),r);}
 @PostMapping("/associations/{id}/actions") public Map<String,Object> associationAction(@PathVariable UUID id,
   @RequestBody AssociationActionReq r,@AuthenticationPrincipal Jwt jwt){
  return svc.associationAction(admission.requireAuthoritativeGrant(jwt),id,r);}
 // readings
 @PostMapping("/readings") @ResponseStatus(HttpStatus.CREATED) public Map<String,Object> ingest(@RequestBody IngestReq r,@AuthenticationPrincipal Jwt jwt){
  return svc.ingest(admission.requireAuthoritativeGrant(jwt),r);}
 @GetMapping("/readings") public List<Map<String,Object>> readings(@RequestParam(required=false)String status,
   @RequestParam(required=false)UUID deviceId,@RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt jwt){
  return svc.readings(admission.requireAuthoritativeGrant(jwt),status,deviceId,limit);}
 @PostMapping("/readings/{id}/review") public Map<String,Object> review(@PathVariable UUID id,@RequestBody ReviewReq r,@AuthenticationPrincipal Jwt jwt){
  return svc.review(admission.requireAuthoritativeGrant(jwt),id,r);}
 // gateways
 @GetMapping("/gateways") public List<Map<String,Object>> gateways(@RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt jwt){
  return svc.gateways(admission.requireAuthoritativeGrant(jwt),limit);}
 @PostMapping("/gateways") @ResponseStatus(HttpStatus.CREATED) public Map<String,Object> createGateway(@RequestBody GatewayReq r,@AuthenticationPrincipal Jwt jwt){
  return svc.createGateway(admission.requireAuthoritativeGrant(jwt),r);}
 @GetMapping("/gateways/{id}/reports") public List<Map<String,Object>> reports(@PathVariable UUID id,
   @RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt jwt){
  return svc.gatewayReports(admission.requireAuthoritativeGrant(jwt),id,limit);}
 @PostMapping("/gateways/{id}/reports") @ResponseStatus(HttpStatus.CREATED) public Map<String,Object> report(@PathVariable UUID id,
   @RequestBody GatewayReportReq r,@AuthenticationPrincipal Jwt jwt){
  return svc.reportGateway(admission.requireAuthoritativeGrant(jwt),id,r);}
 // gateway signing keys + operator-requested diagnostics (M36-S05)
 @GetMapping("/gateways/{id}/keys") public List<Map<String,Object>> gatewayKeys(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){
  return svc.gatewayKeys(admission.requireAuthoritativeGrant(jwt),id);}
 @PostMapping("/gateways/{id}/keys") @ResponseStatus(HttpStatus.CREATED) public Map<String,Object> proposeGatewayKey(@PathVariable UUID id,
   @RequestBody GatewayKeyReq r,@AuthenticationPrincipal Jwt jwt){
  return svc.proposeGatewayKey(admission.requireAuthoritativeGrant(jwt),id,r);}
 @PostMapping("/gateway-keys/{id}/decision") public Map<String,Object> decideGatewayKey(@PathVariable UUID id,@RequestBody DecisionReq r,
   @AuthenticationPrincipal Jwt jwt){
  return svc.decideGatewayKey(admission.requireAuthoritativeGrant(jwt),id,r);}
 @GetMapping("/gateways/{id}/diagnostics") public List<Map<String,Object>> diagnostics(@PathVariable UUID id,
   @RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt jwt){
  return svc.diagnostics(admission.requireAuthoritativeGrant(jwt),id,limit);}
 @PostMapping("/gateways/{id}/diagnostics") @ResponseStatus(HttpStatus.CREATED) public Map<String,Object> requestDiagnostic(@PathVariable UUID id,
   @RequestBody DiagnosticReq r,@AuthenticationPrincipal Jwt jwt){
  return svc.requestDiagnostic(admission.requireAuthoritativeGrant(jwt),id,r);}
 /** Gateway only (m36:gateway, never in the browser allowlist): pick up the open request. An empty object means nothing is waiting. */
 @PostMapping("/gateways/{id}/diagnostics/claim") public Map<String,Object> claimDiagnostic(@PathVariable UUID id,
   @RequestBody DiagnosticReq r,@AuthenticationPrincipal Jwt jwt){
  return svc.claimDiagnostic(admission.requireAuthoritativeGrant(jwt),id,r);}
 @GetMapping("/entities/{id}/audit") public List<Map<String,Object>> audit(@PathVariable UUID id,
   @RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt jwt){
  return svc.audit(admission.requireAuthoritativeGrant(jwt),id,limit);}
}
