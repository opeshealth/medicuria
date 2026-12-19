package org.medicuria.operations;

import java.util.*;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.api.WorkforceGrantAdmission;

/** General print releases and their public verification (M31, V960). Contract: contracts/openapi/medicuria-operations-m31-print-releases-v1.yaml. */
@RestController
public final class PrintReleaseApi {
 private final WorkforceGrantAdmission admission;
 private final PrintReleaseStore store;
 public PrintReleaseApi(WorkforceGrantAdmission admission,PrintReleaseStore store){this.admission=admission;this.store=store;}

 @PostMapping("/api/v1/operations/M31/print-releases")
 public ResponseEntity<PrintReleaseStore.ReleaseView> release(@RequestBody PrintReleaseStore.NewRelease r,@AuthenticationPrincipal Jwt jwt){
  var v=store.release(admission.requireAuthoritativeGrant(jwt),r);
  return ResponseEntity.status(v.replayed()?HttpStatus.OK:HttpStatus.CREATED).cacheControl(CacheControl.noStore()).body(v);
 }
 @GetMapping("/api/v1/operations/M31/print-releases")
 public ResponseEntity<List<PrintReleaseStore.ReleaseView>> history(@RequestParam String documentKind,@RequestParam String documentRef,
   @AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(store.history(admission.requireAuthoritativeGrant(jwt),documentKind,documentRef));
 }
 /** Public (no sign-in): the QR on a printed paper points here. */
 @GetMapping("/api/v1/operations/public/print-verification/{cell}/{facility}/{code}")
 public ResponseEntity<PrintReleaseStore.Verification> verify(@PathVariable String cell,@PathVariable String facility,@PathVariable String code){
  UUID c,f;
  try{c=UUID.fromString(cell);f=UUID.fromString(facility);}
  catch(IllegalArgumentException e){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(store.verify(null,null,null));}
  return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(store.verify(c,f,code));
 }
}
