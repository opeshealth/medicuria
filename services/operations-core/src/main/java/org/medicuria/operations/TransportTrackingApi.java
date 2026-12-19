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
 * M25 telemetry endpoints. The staff read needs the validated JWT AND a current workforce grant (like every operations API). The provider callback is
 * accepted only with a valid HMAC over the raw body bound to the cell/facility in the path; every rejection is identical (401).
 */
@RestController
public final class TransportTrackingApi {
 private final WorkforceAdmission admission;private final TransportTrackingService service;private final ProviderSignatures signature;private final FacilitySettings settings;
 public TransportTrackingApi(WorkforceAdmission admission,TransportTrackingService service,ProviderSignatures signature,FacilitySettings settings){
  this.settings=settings;this.admission=admission;this.service=service;this.signature=signature;
 }
 @GetMapping("/api/v1/operations/connectors/M25/vehicles/positions")
 public List<Map<String,Object>> positions(@RequestParam(required=false)Integer staleAfterMinutes,@RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt jwt){
  OperationWorkflow.Actor a=admission.requireAuthoritativeGrant(jwt);
  return service.latestPositions(a,staleAfterMinutes==null?settings.number(a,"M25","position_stale_minutes"):staleAfterMinutes,limit);
 }
 /** V921 manual availability of a board vehicle (Mark busy / Back and free), with a reason; m25:dispatch. Contract: medicuria-operations-m25-registers-v1. */
 @PostMapping("/api/v1/operations/M25/transport/vehicles/{vehicleId}/availability")
 public Map<String,Object> availability(@PathVariable UUID vehicleId,@RequestBody TransportTrackingService.AvailabilityRequest r,@AuthenticationPrincipal Jwt jwt){
  return service.setAvailability(admission.requireAuthoritativeGrant(jwt),vehicleId,r);
 }
 @PostMapping("/api/v1/operations/provider-callbacks/M25/{provider}/{cell}/{facility}")
 public ResponseEntity<Map<String,String>> callback(@PathVariable String provider,@PathVariable UUID cell,@PathVariable UUID facility,
  @RequestHeader(value="X-Medicuria-Key-Id",required=false)String keyId,@RequestHeader(value="X-Medicuria-Timestamp",required=false)String timestamp,
  @RequestHeader(value="X-Medicuria-Signature",required=false)String sig,jakarta.servlet.http.HttpServletRequest request){
  try{
   if(request.getContentLengthLong()>ProviderSignature.MAX_BODY)throw new WorkflowViolation("callback_rejected");
   byte[] body;
   try{body=request.getInputStream().readNBytes(ProviderSignature.MAX_BODY+1);}catch(java.io.IOException e){throw new WorkflowViolation("callback_rejected");}
   if(signature.value().isEmpty()||!provider.matches("[a-z0-9_-]{1,40}"))throw new WorkflowViolation("callback_rejected");
   signature.value().get().verify(provider,cell,facility,keyId,timestamp,sig,body,Instant.now());
   var status=service.applyPosition(cell,facility,provider,keyId,body);
   return ResponseEntity.ok(Map.of("status",status.name()));
  }catch(WorkflowViolation e){
   if("position_conflict".equals(e.getMessage()))return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error","conflict"));
   return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error","rejected"));
  }
 }
}
