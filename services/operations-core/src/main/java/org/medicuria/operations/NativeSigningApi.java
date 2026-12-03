package org.medicuria.operations;

import java.util.*;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.NativeSigningService.*;

/** Keys of signers, native signatures, countersignatures, verification and revocation (M31-S05). Scope and permissions come from the verified grant only. */
@RestController
@RequestMapping("/api/v1/operations/M31")
public final class NativeSigningApi {
 private final WorkforceAdmission admission;
 private final NativeSigningService service;
 public NativeSigningApi(WorkforceAdmission admission,NativeSigningService service){this.admission=admission;this.service=service;}
 private static ResponseEntity<Map<String,Object>> noStore(Map<String,Object> body){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);}
 @GetMapping("/signing-settings")
 public ResponseEntity<Map<String,Object>> settings(@AuthenticationPrincipal Jwt jwt){
  return noStore(service.settings(admission.requireAuthoritativeGrant(jwt)));
 }
 @PostMapping("/signing-settings")
 public ResponseEntity<Map<String,Object>> saveSettings(@RequestBody SettingsRequest request,@AuthenticationPrincipal Jwt jwt){
  return noStore(service.saveSettings(admission.requireAuthoritativeGrant(jwt),request));
 }
 @PostMapping("/signing-settings/{version}/decision")
 public ResponseEntity<Map<String,Object>> decideSettings(@PathVariable long version,@RequestBody SettingsDecisionRequest request,@AuthenticationPrincipal Jwt jwt){
  return noStore(service.decideSettings(admission.requireAuthoritativeGrant(jwt),version,request));
 }
 @PostMapping("/print-settings")
 public ResponseEntity<Map<String,Object>> savePrintSettings(@RequestBody PrintSettingsRequest request,@AuthenticationPrincipal Jwt jwt){
  return noStore(service.savePrintSettings(admission.requireAuthoritativeGrant(jwt),request));
 }
 @GetMapping("/print-branding")
 public ResponseEntity<Map<String,Object>> branding(@AuthenticationPrincipal Jwt jwt){
  return noStore(service.branding(admission.requireAuthoritativeGrant(jwt)));
 }
 @GetMapping("/signer-credentials")
 public ResponseEntity<Map<String,Object>> credentials(@AuthenticationPrincipal Jwt jwt){
  return noStore(service.credentials(admission.requireAuthoritativeGrant(jwt)));
 }
 @PostMapping("/signer-credentials")
 public ResponseEntity<Map<String,Object>> request(@RequestBody CommandRequest request,@AuthenticationPrincipal Jwt jwt){
  return noStore(service.request(admission.requireAuthoritativeGrant(jwt),request));
 }
 @PostMapping("/signer-credentials/{credentialId}/decision")
 public ResponseEntity<Map<String,Object>> decide(@PathVariable UUID credentialId,@RequestBody DecisionRequest request,@AuthenticationPrincipal Jwt jwt){
  return noStore(service.decide(admission.requireAuthoritativeGrant(jwt),credentialId,request));
 }
 @PostMapping("/signer-credentials/{credentialId}/revocation")
 public ResponseEntity<Map<String,Object>> revokeKey(@PathVariable UUID credentialId,@RequestBody RevokeRequest request,@AuthenticationPrincipal Jwt jwt){
  return noStore(service.revokeKey(admission.requireAuthoritativeGrant(jwt),credentialId,request));
 }
 @GetMapping("/documents/{itemId}/signatures")
 public ResponseEntity<Map<String,Object>> signatures(@PathVariable UUID itemId,@AuthenticationPrincipal Jwt jwt){
  return noStore(service.documentSignatures(admission.requireAuthoritativeGrant(jwt),itemId));
 }
 @PostMapping("/documents/{itemId}/native-signatures")
 public ResponseEntity<Map<String,Object>> sign(@PathVariable UUID itemId,@RequestBody SignRequest request,@AuthenticationPrincipal Jwt jwt){
  return noStore(service.signDocument(admission.requireAuthoritativeGrant(jwt),itemId,request));
 }
 @PostMapping("/documents/{itemId}/countersigning-reviews")
 public ResponseEntity<Map<String,Object>> countersigningReview(@PathVariable UUID itemId,@RequestBody DocumentSigningService.ReviewRequest request,
   @AuthenticationPrincipal Jwt jwt){
  return noStore(service.reviewForCountersignature(admission.requireAuthoritativeGrant(jwt),itemId,request));
 }
 @PostMapping("/documents/{itemId}/countersignatures")
 public ResponseEntity<Map<String,Object>> countersign(@PathVariable UUID itemId,@RequestBody SignRequest request,@AuthenticationPrincipal Jwt jwt){
  return noStore(service.countersign(admission.requireAuthoritativeGrant(jwt),itemId,request));
 }
 @PostMapping("/signatures/{signatureId}/revocation")
 public ResponseEntity<Map<String,Object>> revoke(@PathVariable UUID signatureId,@RequestBody RevokeRequest request,@AuthenticationPrincipal Jwt jwt){
  return noStore(service.revokeSignature(admission.requireAuthoritativeGrant(jwt),signatureId,request));
 }
}
