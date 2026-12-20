package org.medicuria.operations;

import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.api.WorkforceGrantAdmission;

/** The document store (V1140; images and attachments on the hospital backup store). Contract: contracts/openapi/medicuria-operations-document-store-v1.yaml. */
@RestController
public final class DocumentStoreApi {
 private final WorkforceGrantAdmission admission;
 private final DocumentStore store;
 public DocumentStoreApi(WorkforceGrantAdmission admission,DocumentStore store){this.admission=admission;this.store=store;}

 @GetMapping("/api/v1/operations/documents")
 public ResponseEntity<DocumentStore.DocumentList> list(@RequestParam String owner,@RequestParam String subject,@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(store.list(admission.requireAuthoritativeGrant(jwt),owner,subject));
 }
 @PostMapping("/api/v1/operations/documents")
 public ResponseEntity<DocumentStore.DocumentView> store(@RequestBody DocumentStore.NewDocument body,@AuthenticationPrincipal Jwt jwt){
  var v=store.store(admission.requireAuthoritativeGrant(jwt),body);
  return ResponseEntity.status(v.replayed()?HttpStatus.OK:HttpStatus.CREATED).cacheControl(CacheControl.noStore()).body(v);
 }
 @GetMapping("/api/v1/operations/documents/{document}/file")
 public ResponseEntity<byte[]> file(@PathVariable UUID document,@AuthenticationPrincipal Jwt jwt){
  var f=store.file(admission.requireAuthoritativeGrant(jwt),document);
  return ResponseEntity.ok().cacheControl(CacheControl.noStore())
   .header(HttpHeaders.CONTENT_DISPOSITION,ContentDisposition.attachment().filename(f.fileName(),java.nio.charset.StandardCharsets.UTF_8).build().toString())
   .header("X-Content-Type-Options","nosniff")
   .contentType(MediaType.APPLICATION_OCTET_STREAM).body(f.content());
 }
}
