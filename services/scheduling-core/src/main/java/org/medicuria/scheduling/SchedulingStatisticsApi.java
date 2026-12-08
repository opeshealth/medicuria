package org.medicuria.scheduling;

import java.time.Clock;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.scheduling.SchedulingStatisticsReport.Refusal;
import static org.medicuria.scheduling.SchedulingApplication.*;

/** Hospital statistician read API (docs/statistics/STATISTICS_CONTRACT.md v1). Scope comes only from the verified bearer; aggregates only. */
@RestController
@RequestMapping("/api/v1/scheduling/statistics")
public class SchedulingStatisticsApi {
 private final SchedulingStatistics statistics;private final Clock clock;
 public SchedulingStatisticsApi(SchedulingStatistics statistics,Clock clock){this.statistics=statistics;this.clock=clock;}

 @GetMapping
 public ResponseEntity<Map<String,List<String>>> areas(@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(Map.of("areas",statistics.areas(actor(jwt,clock.instant()))));
 }
 @GetMapping("/{area}")
 public ResponseEntity<Map<String,Object>> report(@AuthenticationPrincipal Jwt jwt,@PathVariable String area,
   @RequestParam(required=false) String from,@RequestParam(required=false) String to,@RequestParam(required=false) String zone){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(statistics.report(actor(jwt,clock.instant()),area,from,to,zone));
 }
 /** invalid_period and invalid_zone are 400, unknown_area is 404; every other refusal keeps the service-wide mapping in SchedulingApplication.Errors. */
 @ExceptionHandler(Refusal.class)
 public ResponseEntity<Map<String,String>> refused(Refusal e){
  return ResponseEntity.status(e.status()).header("Cache-Control","no-store").body(Map.of("error",e.code()));
 }
}
