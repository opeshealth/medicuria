package org.medicuria.operations.statistics;

import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/**
 * Hospital statistician reads for this service (statistics contract v1). Authenticated by the operations SecurityFilterChain,
 * admitted through {@link StatisticsAdmission} (current workforce grant) and authorised by ops:statistics_read in the service.
 * GET only; the answer is facility aggregates and never a patient, visit, invoice or staff identifier.
 */
@RestController
@RequestMapping("/api/v1/operations/statistics")
public final class OperationsStatisticsApi {
 private final StatisticsAdmission admission;
 private final OperationsStatisticsService service;
 public OperationsStatisticsApi(StatisticsAdmission admission,OperationsStatisticsService service){this.admission=admission;this.service=service;}

 @GetMapping
 public Map<String,Object> areas(@AuthenticationPrincipal Jwt jwt){return service.areas(admission.requireAuthoritativeGrant(jwt));}

 @GetMapping("/{area}")
 public ResponseEntity<Map<String,Object>> area(@PathVariable String area,@RequestParam(required=false) String from,@RequestParam(required=false) String to,
   @RequestParam(required=false) String zone,@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(service.report(admission.requireAuthoritativeGrant(jwt),area,from,to,zone));
 }

 /** Controller-local mapping: 400 invalid_period / invalid_zone, 404 unknown_area. Admission refusals keep the shared operations mapping. */
 @ExceptionHandler(StatisticsException.class)
 public ResponseEntity<Map<String,String>> refused(StatisticsException ex){
  return ResponseEntity.status(ex.status()).body(Map.of("error",ex.getMessage()));
 }
}
