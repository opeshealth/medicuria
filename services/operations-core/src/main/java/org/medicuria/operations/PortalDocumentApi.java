package org.medicuria.operations;

import java.util.*;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/**
 * Signed documents of one patient, read by the patient portal's service client (contracts/openapi/medicuria-m31-portal-documents-v1.yaml). The portal
 * decides who may open what and records each opening; here the patient, the hospital and the signature are checked once more.
 */
@RestController
@RequestMapping("/api/v1/operations/M31/portal-documents")
public final class PortalDocumentApi {
 private final WorkforceAdmission admission;
 private final DocumentPrintService service;
 public PortalDocumentApi(WorkforceAdmission admission,DocumentPrintService service){this.admission=admission;this.service=service;}
 @GetMapping
 public ResponseEntity<Map<String,Object>> list(@RequestParam UUID patient,@AuthenticationPrincipal Jwt jwt){
  return noStore(Map.of("documents",service.portalDocuments(admission.requireAuthoritativeGrant(jwt),patient)));
 }
 @GetMapping("/{itemId}")
 public ResponseEntity<Map<String,Object>> document(@PathVariable UUID itemId,@RequestParam UUID patient,@AuthenticationPrincipal Jwt jwt){
  return noStore(service.portalDocument(admission.requireAuthoritativeGrant(jwt),patient,itemId));
 }
 private static ResponseEntity<Map<String,Object>> noStore(Map<String,Object> body){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);}
}
