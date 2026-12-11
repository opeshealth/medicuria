package org.medicuria.operations;

import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M29 emergency status (mass casualty). Cell and facility come from the verified token, never from the request.
 *   GET  /api/v1/operations/M29/emergency-status           current status, for any signed-in member of the facility (FacilityMembership)
 *   GET  /api/v1/operations/M29/emergency-status/history   last 20 changes, m29:emergency_declare or m29:read (workforce grant)
 *   POST /api/v1/operations/M29/emergency-status           {level,kind,incident,expectedCasualties,location,expectedVersion,reason,commandId}, m29:emergency_declare
 */
@RestController
@RequestMapping("/api/v1/operations/M29/emergency-status")
public final class EmergencyStatusApi {
 private final WorkforceAdmission admission;private final EmergencyStatus status;
 public EmergencyStatusApi(WorkforceAdmission admission,EmergencyStatus status){this.admission=admission;this.status=status;}
 @GetMapping
 public ResponseEntity<Map<String,Object>> current(@AuthenticationPrincipal Jwt jwt){
  boolean canDeclare;
  try{canDeclare=admission.requireAuthoritativeGrant(jwt).permissions().contains("m29:emergency_declare");}catch(WorkflowViolation e){canDeclare=false;}
  return ResponseEntity.ok().header("Cache-Control","no-store").body(status.current(FacilityMembership.fromVerifiedJwt(jwt),canDeclare));
 }
 @GetMapping("/history")
 public ResponseEntity<Map<String,Object>> history(@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(status.history(admission.requireAuthoritativeGrant(jwt)));
 }
 @PostMapping
 public Map<String,Object> change(@RequestBody EmergencyStatus.Change body,@AuthenticationPrincipal Jwt jwt){
  return status.change(admission.requireAuthoritativeGrant(jwt),body);
 }
}
