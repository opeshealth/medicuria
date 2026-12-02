package org.medicuria.operations;

import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** M31 retention catalogue and review-due read models (read-only; same admission as every operations route). */
@RestController
@RequestMapping("/api/v1/operations/M31/retention")
public final class DocumentRetentionApi {
 private final WorkforceAdmission admission;
 private final DocumentRetentionService service;
 public DocumentRetentionApi(WorkforceAdmission admission,DocumentRetentionService service){
  this.admission=admission;this.service=service;
 }
 @GetMapping("/review-due")
 public List<Map<String,Object>> reviewDue(@RequestParam(defaultValue="100")int limit,@AuthenticationPrincipal Jwt jwt){
  return service.reviewDue(admission.requireAuthoritativeGrant(jwt),limit);
 }
 @GetMapping("/catalogue")
 public List<Map<String,Object>> catalogue(@RequestParam(defaultValue="100")int limit,@AuthenticationPrincipal Jwt jwt){
  return service.catalogue(admission.requireAuthoritativeGrant(jwt),limit);
 }
}
