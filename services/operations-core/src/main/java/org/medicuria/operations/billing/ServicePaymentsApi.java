package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** Payment state of ordered services, for the department that gives them. Admitted like every M19 route. */
@RestController
@RequestMapping("/api/v1/operations/M19/billing/payment-states")
public final class ServicePaymentsApi {
 private final BillingAdmission admission;
 private final ServicePayments service;
 public ServicePaymentsApi(BillingAdmission admission,ServicePayments service){this.admission=admission;this.service=service;}
 private static List<UUID> ids(List<String> raw){
  if(raw==null)return List.of();
  if(raw.size()>ServicePayments.MOST)throw BillingException.bad("invalid_request");
  try{return raw.stream().map(UUID::fromString).toList();}catch(IllegalArgumentException|NullPointerException e){throw BillingException.bad("invalid_id");}
 }
 @GetMapping
 public Map<String,Object> read(@RequestParam String kind,@RequestParam("ref") List<String> ref,@RequestParam(value="patient",required=false) List<String> patient,@AuthenticationPrincipal Jwt jwt){
  return service.states(admission.requireAuthoritativeGrant(jwt),kind,ids(ref),ids(patient));
 }
}
