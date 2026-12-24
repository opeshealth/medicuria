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
 *   GET  /api/v1/operations/M29/emergency-status/history   last 20 changes, m29:emergency_declare, emergency_start, read, casualty_read or casualty_record (workforce grant)
 *        A change of level is told to the staff (setting emergency_status_audience); the answer's "told" is how many people have the message.
 *   POST /api/v1/operations/M29/emergency-status           {level,kind,incident,expectedCasualties,location,expectedVersion,reason,commandId}, m29:emergency_declare (or m29:emergency_start, to start or raise only)
 */
@RestController
@RequestMapping("/api/v1/operations/M29/emergency-status")
public final class EmergencyStatusApi {
 private final WorkforceAdmission admission;private final EmergencyStatus status;
 public EmergencyStatusApi(WorkforceAdmission admission,EmergencyStatus status){this.admission=admission;this.status=status;}
 @GetMapping
 public ResponseEntity<Map<String,Object>> current(@AuthenticationPrincipal Jwt jwt){
  boolean full=false,start=false;
  try{var held=admission.requireAuthoritativeGrant(jwt).permissions();full=held.contains(EmergencyStatus.DECLARE);start=held.contains(EmergencyStatus.START);}catch(WorkflowViolation e){/* no grant: the status is read only */}
  var body=new java.util.LinkedHashMap<>(status.current(FacilityMembership.fromVerifiedJwt(jwt),full||start));
  body.put("canStandDown",full);
  return ResponseEntity.ok().header("Cache-Control","no-store").body(body);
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
