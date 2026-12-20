package org.medicuria.operations;

import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** Stock office "Linked records" (read only). Contract: contracts/openapi/medicuria-operations-m22-stores-v1.json, /linked-records. */
@RestController
@RequestMapping("/api/v1/operations/M22/stores/office")
public final class StockLinkedRecordsApi {
 private final WorkforceAdmission admission;
 private final StockLinkedRecordsService service;
 public StockLinkedRecordsApi(WorkforceAdmission admission,StockLinkedRecordsService service){this.admission=admission;this.service=service;}
 @GetMapping("/linked-records")
 public Map<String,Object> linked(@RequestParam String kind,@RequestParam String ref,@AuthenticationPrincipal Jwt jwt){
  return service.linked(admission.requireAuthoritativeGrant(jwt),kind,ref);
 }
}
