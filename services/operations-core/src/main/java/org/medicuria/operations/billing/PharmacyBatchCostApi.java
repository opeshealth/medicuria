package org.medicuria.operations.billing;

import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** Batch cost and margin for the pharmacy (contract medicuria-operations-m19-batch-cost-v1). Admitted like every M19 route. */
@RestController
@RequestMapping("/api/v1/operations/M19/billing/batch-cost")
public final class PharmacyBatchCostApi {
 private final BillingAdmission admission;
 private final PharmacyBatchCostService service;
 public PharmacyBatchCostApi(BillingAdmission admission,PharmacyBatchCostService service){this.admission=admission;this.service=service;}
 @GetMapping
 public Map<String,Object> read(@RequestParam("batch") String batch,@RequestParam(value="product",required=false) String product,@AuthenticationPrincipal Jwt jwt){
  return service.read(admission.requireAuthoritativeGrant(jwt),batch,product);
 }
}
