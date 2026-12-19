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

/** Attachments and corrections of administration record pages (drawing 15, V1240). Contract: contracts/openapi/medicuria-operations-admin-records-v1.yaml. */
@RestController
public final class AdminRecordApi {
 private static final String BASE="/api/v1/operations/admin-records/{register}/{ref}";
 private final WorkforceGrantAdmission admission;
 private final AdminRecordStore store;
 private final AdminStepStore steps;
 public AdminRecordApi(WorkforceGrantAdmission admission,AdminRecordStore store,AdminStepStore steps){this.admission=admission;this.store=store;this.steps=steps;}

 /** Drawn steps no module service records (V1241): every step of a register, and one new step on a record. */
 @GetMapping("/api/v1/operations/admin-registers/{register}/steps")
 public ResponseEntity<java.util.List<AdminStepStore.StepView>> steps(@PathVariable String register,@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(steps.steps(admission.requireAuthoritativeGrant(jwt),register));
 }
 @PostMapping("/api/v1/operations/admin-registers/{register}/{ref}/steps")
 public ResponseEntity<AdminStepStore.StepView> step(@PathVariable String register,@PathVariable String ref,@RequestBody AdminStepStore.NewStep body,
   @AuthenticationPrincipal Jwt jwt){
  var v=steps.record(admission.requireAuthoritativeGrant(jwt),register,ref,body);
  return ResponseEntity.status(v.replayed()?HttpStatus.OK:HttpStatus.CREATED).cacheControl(CacheControl.noStore()).body(v);
 }

 @GetMapping(BASE)
 public ResponseEntity<AdminRecordStore.Trail> trail(@PathVariable String register,@PathVariable String ref,@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(store.trail(admission.requireAuthoritativeGrant(jwt),register,ref));
 }
 @PostMapping(BASE+"/attachments")
 public ResponseEntity<AdminRecordStore.AttachmentView> attach(@PathVariable String register,@PathVariable String ref,
   @RequestBody AdminRecordStore.NewAttachment body,@AuthenticationPrincipal Jwt jwt){
  var v=store.attach(admission.requireAuthoritativeGrant(jwt),register,ref,body);
  return ResponseEntity.status(v.replayed()?HttpStatus.OK:HttpStatus.CREATED).cacheControl(CacheControl.noStore()).body(v);
 }
 @GetMapping(BASE+"/attachments/{attachment}")
 public ResponseEntity<byte[]> file(@PathVariable String register,@PathVariable String ref,@PathVariable UUID attachment,@AuthenticationPrincipal Jwt jwt){
  var f=store.file(admission.requireAuthoritativeGrant(jwt),register,ref,attachment);
  return ResponseEntity.ok().cacheControl(CacheControl.noStore())
   .header(HttpHeaders.CONTENT_DISPOSITION,ContentDisposition.attachment().filename(f.fileName()).build().toString())
   .header("X-Content-Type-Options","nosniff")
   .contentType(MediaType.APPLICATION_OCTET_STREAM).body(f.content());
 }
 @PostMapping(BASE+"/corrections")
 public ResponseEntity<AdminRecordStore.CorrectionView> correct(@PathVariable String register,@PathVariable String ref,
   @RequestBody AdminRecordStore.NewCorrection body,@AuthenticationPrincipal Jwt jwt){
  var v=store.correct(admission.requireAuthoritativeGrant(jwt),register,ref,body);
  return ResponseEntity.status(v.replayed()?HttpStatus.OK:HttpStatus.CREATED).cacheControl(CacheControl.noStore()).body(v);
 }
}
