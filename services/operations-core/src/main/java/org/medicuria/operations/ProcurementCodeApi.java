package org.medicuria.operations;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** M21 governed code sets (urgency, department, delivery need, payment terms). Scope comes only from the verified grant. */
@RestController
@RequestMapping("/api/v1/operations/M21/procurement")
public final class ProcurementCodeApi {
 private final WorkforceAdmission admission;
 private final ProcurementCodeService service;
 public ProcurementCodeApi(WorkforceAdmission admission,ProcurementCodeService service){
  this.admission=admission;this.service=service;
 }
 @GetMapping("/code-sets")
 public Map<String,Object> codeSets(@AuthenticationPrincipal Jwt jwt){
  return service.view(admission.requireAuthoritativeGrant(jwt));
 }
 @PostMapping("/code-sets/{codeSet}/codes")
 @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> propose(@PathVariable String codeSet,@RequestBody ProcurementCodeService.ProposalRequest request,
   @AuthenticationPrincipal Jwt jwt){
  return service.propose(admission.requireAuthoritativeGrant(jwt),codeSet,request);
 }
 @PostMapping("/code-sets/{codeSet}/codes/{code}/versions/{version}/activate")
 @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> activate(@PathVariable String codeSet,@PathVariable String code,@PathVariable int version,
   @RequestBody ProcurementCodeService.ActivationRequest request,@AuthenticationPrincipal Jwt jwt){
  return service.activate(admission.requireAuthoritativeGrant(jwt),codeSet,code,version,request);
 }
}
