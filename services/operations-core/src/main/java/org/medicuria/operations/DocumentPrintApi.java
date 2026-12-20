package org.medicuria.operations;

import java.util.*;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** M31-S04 document content and M31-S06 archive/print release. Scope and permissions come from the verified grant only. */
@RestController
@RequestMapping("/api/v1/operations/M31/documents")
public final class DocumentPrintApi {
 private final WorkforceAdmission admission;
 private final DocumentPrintService service;
 public DocumentPrintApi(WorkforceAdmission admission,DocumentPrintService service){
  this.admission=admission;this.service=service;
 }
 @GetMapping
 public List<Map<String,Object>> archive(@RequestParam(required=false) String status,@RequestParam(defaultValue="50") int limit,
   @RequestParam(defaultValue="0") int offset,@AuthenticationPrincipal Jwt jwt){
  return service.archive(admission.requireAuthoritativeGrant(jwt),status,limit,offset);
 }
 /** Prints in the caller's day window, counts only (V640 band: no table needed; reads the V040 print audit). */
 @GetMapping("/prints/summary")
 public ResponseEntity<Map<String,Object>> printSummary(@RequestParam String from,@RequestParam String to,@AuthenticationPrincipal Jwt jwt){
  java.time.Instant f,t;
  try{f=java.time.Instant.parse(from);t=java.time.Instant.parse(to);}catch(RuntimeException e){throw new org.medicuria.operations.domain.WorkflowViolation("invalid_window");}
  return noStore(service.printSummary(admission.requireAuthoritativeGrant(jwt),f,t));
 }
 @GetMapping("/{itemId}")
 public Map<String,Object> document(@PathVariable UUID itemId,@AuthenticationPrincipal Jwt jwt){
  return service.document(admission.requireAuthoritativeGrant(jwt),itemId);
 }
 @GetMapping("/{itemId}/content")
 public ResponseEntity<Map<String,Object>> content(@PathVariable UUID itemId,@AuthenticationPrincipal Jwt jwt){
  return noStore(service.content(admission.requireAuthoritativeGrant(jwt),itemId));
 }
 @PostMapping("/{itemId}/content")
 public ResponseEntity<Map<String,Object>> save(@PathVariable UUID itemId,@RequestBody DocumentPrintService.SaveContent request,
   @AuthenticationPrincipal Jwt jwt){
  return noStore(service.saveContent(admission.requireAuthoritativeGrant(jwt),itemId,request));
 }
 @GetMapping("/{itemId}/renditions/{contentDigest}")
 public ResponseEntity<Map<String,Object>> rendition(@PathVariable UUID itemId,@PathVariable String contentDigest,@AuthenticationPrincipal Jwt jwt){
  return noStore(service.rendition(admission.requireAuthoritativeGrant(jwt),itemId,contentDigest));
 }
 @GetMapping("/{itemId}/print-releases/{printId}")
 public ResponseEntity<Map<String,Object>> printed(@PathVariable UUID itemId,@PathVariable UUID printId,@AuthenticationPrincipal Jwt jwt){
  return noStore(service.printed(admission.requireAuthoritativeGrant(jwt),itemId,printId));
 }
 @PostMapping("/{itemId}/print-releases")
 public ResponseEntity<Map<String,Object>> print(@PathVariable UUID itemId,@RequestBody DocumentPrintService.PrintRequest request,
   @AuthenticationPrincipal Jwt jwt){
  return noStore(service.release(admission.requireAuthoritativeGrant(jwt),itemId,request));
 }
 private static ResponseEntity<Map<String,Object>> noStore(Map<String,Object> body){
  return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
 }
}
