package org.medicuria.operations;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * New stock item, and taking items, stores and bins out of use and back (drawn "New item", "Deactivate", "Reactivate").
 * Contract: contracts/openapi/medicuria-operations-m22-stores-v1.json (office section).
 */
@RestController
@RequestMapping("/api/v1/operations/M22/stores/office")
public final class StockLifecycleApi {
 private final WorkforceAdmission admission;
 private final StockLifecycleService service;
 private final StockOfficeService office;
 public StockLifecycleApi(WorkforceAdmission admission, StockLifecycleService service, StockOfficeService office) {
  this.admission = admission; this.service = service; this.office = office;
 }
 private OperationWorkflow.Actor actor(Jwt jwt) { return admission.requireAuthoritativeGrant(jwt); }
 /** The address says "items", "stores" or "bins"; the service works with one word for each. */
 private static String kind(String path) {
  return switch (path) { case "items" -> "ITEM"; case "stores" -> "STORE"; case "bins" -> "BIN"; default -> ""; };
 }

 @PostMapping("/items") @ResponseStatus(HttpStatus.CREATED)
 public Map<String, Object> createItem(@RequestBody StockOfficeService.NewItemRequest r, @AuthenticationPrincipal Jwt jwt) {
  return office.createItem(actor(jwt), r);
 }
 @GetMapping("/stores")
 public List<Map<String, Object>> stores(@AuthenticationPrincipal Jwt jwt) { return service.stores(actor(jwt)); }
 @GetMapping("/lifecycle/{kind}/{ref}")
 public Map<String, Object> position(@PathVariable String kind, @PathVariable String ref, @AuthenticationPrincipal Jwt jwt) {
  return service.position(actor(jwt), kind(kind), ref);
 }
 @PostMapping("/lifecycle/{kind}/{ref}/retire")
 public Map<String, Object> retire(@PathVariable String kind, @PathVariable String ref, @RequestBody StockLifecycleService.RetireRequest r,
   @AuthenticationPrincipal Jwt jwt) {
  return service.retire(actor(jwt), kind(kind), ref, r);
 }
 @PostMapping("/lifecycle/{kind}/{ref}/bring-back")
 public Map<String, Object> bringBack(@PathVariable String kind, @PathVariable String ref, @RequestBody StockLifecycleService.RestoreRequest r,
   @AuthenticationPrincipal Jwt jwt) {
  return service.bringBack(actor(jwt), kind(kind), ref, r);
 }
}
