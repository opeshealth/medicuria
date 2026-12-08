package org.medicuria.pharmacy;

import java.time.Clock;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.pharmacy.StatisticsReport.Refusal;

/**
 * Hospital statistician read API (docs/statistics/STATISTICS_CONTRACT.md v1). Under /api/v1/pharmacy, so the build-dark gate filter refuses it with 503 like every
 * other route, and the service re-checks the gate. Scope comes only from the verified bearer; pharmacy.statistics_read never implies a patient-level read.
 */
@RestController
@RequestMapping("/api/v1/pharmacy/statistics")
public class StatisticsApi {
 private final Clock clock;
 private final StatisticsService statistics;
 public StatisticsApi(Clock clock,StatisticsService statistics){this.clock=clock;this.statistics=statistics;}
 private static <T> ResponseEntity<T> ok(T body){return ResponseEntity.ok().header("Cache-Control","no-store").body(body);}

 @GetMapping
 public ResponseEntity<Map<String,Object>> areas(@AuthenticationPrincipal Jwt jwt){
  return ok(Map.of("areas",statistics.areas(Platform.actorFrom(jwt,clock.instant()))));
 }
 @GetMapping("/{area}")
 public ResponseEntity<Map<String,Object>> report(@PathVariable String area,@RequestParam(required=false)String from,@RequestParam(required=false)String to,
   @RequestParam(required=false)String zone,@AuthenticationPrincipal Jwt jwt){
  return ok(statistics.report(Platform.actorFrom(jwt,clock.instant()),area,from,to,zone));
 }
 /** invalid_period and invalid_zone are 400, unknown_area is 404; every other failure keeps the service-wide mapping in Platform.Errors. */
 @ExceptionHandler(Refusal.class)
 public ResponseEntity<Map<String,Object>> refused(Refusal e){
  return ResponseEntity.status(e.status()).header("Cache-Control","no-store").body(Map.of("error",e.code(),"details",List.of()));
 }
}
