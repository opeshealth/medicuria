package org.medicuria.operations.archive;

import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/**
 * Former system records: the hospital's lists from the system it used before, for reading only. Cell, facility and rights come from the
 * verified token, never from the request. Contract: contracts/openapi/medicuria-operations-former-records-v1.json.
 */
@RestController
@RequestMapping("/api/v1/operations/former-records")
public final class ArchiveApi {
 private final ArchiveAdmission admission;
 private final ArchiveService service;
 public ArchiveApi(ArchiveAdmission admission,ArchiveService service){this.admission=admission;this.service=service;}

 @GetMapping("/sets")
 public ResponseEntity<Map<String,Object>> sets(@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(service.sets(admission.requireAuthoritativeGrant(jwt)));
 }

 @GetMapping("/sets/{setKey}/rows")
 public ResponseEntity<Map<String,Object>> rows(@PathVariable String setKey,@RequestParam(required=false) String q,
   @RequestParam(required=false) String from,@RequestParam(required=false) String to,@RequestParam(required=false) String sort,
   @RequestParam(defaultValue="desc") String dir,@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="50") int size,
   @RequestParam(defaultValue="VIEW") String purpose,@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store")
   .body(service.rows(admission.requireAuthoritativeGrant(jwt),setKey,new ArchiveService.Ask(q,from,to,sort,dir,page,size,purpose)));
 }
}
