package org.medicuria.operations;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** M21 quotations, conflict declarations, returns, supplier documents and reports. Scope comes only from the verified grant. */
@RestController
@RequestMapping("/api/v1/operations/M21/procurement")
public final class ProcurementExtApi {
 private final WorkforceAdmission admission;
 private final ProcurementExtService service;
 public ProcurementExtApi(WorkforceAdmission admission,ProcurementExtService service){
  this.admission=admission;this.service=service;
 }
 @GetMapping("/{itemId}/quotations")
 public List<Map<String,Object>> quotations(@PathVariable UUID itemId,@AuthenticationPrincipal Jwt jwt){
  return service.listQuotations(admission.requireAuthoritativeGrant(jwt),itemId);
 }
 @PostMapping("/{itemId}/quotations")
 @ResponseStatus(HttpStatus.CREATED)
 public List<Map<String,Object>> quotation(@PathVariable UUID itemId,
   @RequestBody ProcurementExtService.QuotationRequest request,@AuthenticationPrincipal Jwt jwt){
  return service.recordQuotation(admission.requireAuthoritativeGrant(jwt),itemId,request);
 }
 @GetMapping("/{itemId}/conflict-declarations")
 public List<Map<String,Object>> declarations(@PathVariable UUID itemId,@AuthenticationPrincipal Jwt jwt){
  return service.listDeclarations(admission.requireAuthoritativeGrant(jwt),itemId);
 }
 @PostMapping("/{itemId}/conflict-declarations")
 @ResponseStatus(HttpStatus.CREATED)
 public List<Map<String,Object>> declare(@PathVariable UUID itemId,
   @RequestBody ProcurementExtService.ConflictRequest request,@AuthenticationPrincipal Jwt jwt){
  return service.declareConflict(admission.requireAuthoritativeGrant(jwt),itemId,request);
 }
 @GetMapping("/{itemId}/returns")
 public Map<String,Object> returns(@PathVariable UUID itemId,@AuthenticationPrincipal Jwt jwt){
  return service.listReturns(admission.requireAuthoritativeGrant(jwt),itemId);
 }
 @PostMapping("/{itemId}/returns")
 @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> recordReturn(@PathVariable UUID itemId,
   @RequestBody ProcurementExtService.ReturnRequest request,@AuthenticationPrincipal Jwt jwt){
  return service.recordReturn(admission.requireAuthoritativeGrant(jwt),itemId,request);
 }
 @GetMapping("/suppliers/{supplierId}/documents")
 public List<Map<String,Object>> supplierDocuments(@PathVariable UUID supplierId,@AuthenticationPrincipal Jwt jwt){
  return service.listSupplierDocuments(admission.requireAuthoritativeGrant(jwt),supplierId);
 }
 @PostMapping("/suppliers/{supplierId}/documents")
 @ResponseStatus(HttpStatus.CREATED)
 public List<Map<String,Object>> recordSupplierDocument(@PathVariable UUID supplierId,
   @RequestBody ProcurementExtService.SupplierDocRequest request,@AuthenticationPrincipal Jwt jwt){
  return service.recordSupplierDocument(admission.requireAuthoritativeGrant(jwt),supplierId,request);
 }
 @GetMapping("/reports/summary")
 public Map<String,Object> report(@AuthenticationPrincipal Jwt jwt){
  return service.report(admission.requireAuthoritativeGrant(jwt));
 }
}
