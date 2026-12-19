package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** Payment and cover of a pharmacy prescription (contract medicuria-operations-m19-pharmacy-cover-v1). Admitted like every M19 route. */
@RestController
@RequestMapping("/api/v1/operations/M19/billing/pharmacy-cover")
public final class PharmacyCoverApi {
 private final BillingAdmission admission;
 private final PharmacyCoverService service;
 public PharmacyCoverApi(BillingAdmission admission,PharmacyCoverService service){this.admission=admission;this.service=service;}
 private static UUID id(String s){try{return UUID.fromString(s);}catch(IllegalArgumentException|NullPointerException e){throw BillingException.bad("invalid_id");}}
 @GetMapping
 public Map<String,Object> read(@RequestParam("patient") String patient,@RequestParam(value="dispense",required=false) List<String> dispense,@AuthenticationPrincipal Jwt jwt){
  List<UUID> ids=new ArrayList<>();if(dispense!=null)for(String d:dispense)ids.add(id(d));
  return service.read(admission.requireAuthoritativeGrant(jwt),id(patient),ids);
 }
}
