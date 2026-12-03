package org.medicuria.operations;

import java.util.*;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** M31-S05 review, signature and amendment of stored documents. Scope and permissions come from the verified grant only. */
@RestController
@RequestMapping("/api/v1/operations/M31/documents")
public final class DocumentSigningApi {
 private final WorkforceAdmission admission;
 private final DocumentSigningService service;
 public DocumentSigningApi(WorkforceAdmission admission,DocumentSigningService service){
  this.admission=admission;this.service=service;
 }
 @PostMapping("/{itemId}/signing-reviews")
 public ResponseEntity<Map<String,Object>> review(@PathVariable UUID itemId,@RequestBody DocumentSigningService.ReviewRequest request,
   @AuthenticationPrincipal Jwt jwt){
  return noStore(service.review(admission.requireAuthoritativeGrant(jwt),itemId,request));
 }
 @PostMapping("/{itemId}/signatures")
 public ResponseEntity<Map<String,Object>> sign(@PathVariable UUID itemId,@RequestBody DocumentSigningService.SignRequest request,
   @AuthenticationPrincipal Jwt jwt){
  return noStore(service.sign(admission.requireAuthoritativeGrant(jwt),itemId,request));
 }
 @PostMapping("/{itemId}/amendments")
 public ResponseEntity<Map<String,Object>> amend(@PathVariable UUID itemId,@RequestBody DocumentSigningService.AmendRequest request,
   @AuthenticationPrincipal Jwt jwt){
  return noStore(service.amend(admission.requireAuthoritativeGrant(jwt),itemId,request));
 }
 private static ResponseEntity<Map<String,Object>> noStore(Map<String,Object> body){
  return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
 }
}
