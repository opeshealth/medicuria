package org.medicuria.operations;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/**
 * M21 requisition lines, goods receipt, supplier invoice, three-way read model and printable
 * PO/GRN data models. Each method re-validates the signed JWT against the independently
 * provisioned workforce grant; cell/facility are never read from the request.
 */
@RestController
@RequestMapping("/api/v1/operations/M21/procurement")
public final class ProcurementApi {
 private final WorkforceAdmission admission;
 private final ProcurementService service;
 public ProcurementApi(WorkforceAdmission admission,ProcurementService service){
  this.admission=admission;this.service=service;
 }
 @GetMapping("/{itemId}")
 public Map<String,Object> summary(@PathVariable UUID itemId,@AuthenticationPrincipal Jwt jwt){
  return service.read(admission.requireAuthoritativeGrant(jwt),itemId);
 }
 @PostMapping("/{itemId}/lines")
 @ResponseStatus(HttpStatus.CREATED)
 public List<ProcurementService.LineInput> lines(@PathVariable UUID itemId,
   @RequestBody ProcurementService.LinesRequest request,@AuthenticationPrincipal Jwt jwt){
  return service.recordLines(admission.requireAuthoritativeGrant(jwt),itemId,request);
 }
 @PostMapping("/{itemId}/receipts")
 @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> receipt(@PathVariable UUID itemId,
   @RequestBody ProcurementService.ReceiptRequest request,@AuthenticationPrincipal Jwt jwt){
  return service.recordReceipt(admission.requireAuthoritativeGrant(jwt),itemId,request);
 }
 @PostMapping("/{itemId}/invoice")
 @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> invoice(@PathVariable UUID itemId,
   @RequestBody ProcurementService.InvoiceRequest request,@AuthenticationPrincipal Jwt jwt){
  return service.recordInvoice(admission.requireAuthoritativeGrant(jwt),itemId,request);
 }
 @GetMapping("/{itemId}/documents/purchase-order")
 public Map<String,Object> purchaseOrder(@PathVariable UUID itemId,@AuthenticationPrincipal Jwt jwt){
  return service.document(admission.requireAuthoritativeGrant(jwt),itemId,"PO",null);
 }
 @GetMapping("/{itemId}/goods-receipt-document/{receiptRef}")
 public Map<String,Object> goodsReceipt(@PathVariable UUID itemId,@PathVariable String receiptRef,
   @AuthenticationPrincipal Jwt jwt){
  return service.document(admission.requireAuthoritativeGrant(jwt),itemId,"GRN",receiptRef);
 }
}
