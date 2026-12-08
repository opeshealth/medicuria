package org.medicuria.specialty;

import java.time.Clock;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.specialty.SpecialtyApplication.*;

/**
 * Hospital statistician reads: GET /api/v1/specialty/statistics and /statistics/{area}. Aggregates only, own facility only.
 * The hospital's statistics settings: GET and PUT /statistics/settings/antenatal-contact-purpose-codes (read: m17:configure or m17:statistics_read;
 * change: m17:configure, with a reason, the version it replaces and a command id).
 * The path is under /api/v1/specialty, so {@link Issue71ModuleGateFilter} answers 503 module_not_authorized here exactly as for every other M17 route.
 */
@RestController @RequestMapping("/api/v1/specialty/statistics")
public class SpecialtyStatisticsApi{
 private final SpecialtyStatistics statistics;private final SpecialtyStatisticsSettings settings;private final Clock clock;
 public SpecialtyStatisticsApi(SpecialtyStatistics statistics,SpecialtyStatisticsSettings settings,Clock clock){this.statistics=statistics;this.settings=settings;this.clock=clock;}
 @GetMapping("/settings/antenatal-contact-purpose-codes")
 public ResponseEntity<Map<String,Object>> antenatalPurposes(@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(settings.view(actor(jwt,clock.instant()),SpecialtyStatisticsSettings.ANTENATAL_PURPOSES));
 }
 @PutMapping("/settings/antenatal-contact-purpose-codes")
 public ResponseEntity<Map<String,Object>> changeAntenatalPurposes(@AuthenticationPrincipal Jwt jwt,@RequestBody SpecialtyStatisticsSettings.Change body){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(settings.change(actor(jwt,clock.instant()),SpecialtyStatisticsSettings.ANTENATAL_PURPOSES,body));
 }
 @GetMapping
 public ResponseEntity<Map<String,Object>> areas(@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(statistics.areas(actor(jwt,clock.instant())));
 }
 @GetMapping("/{area}")
 public ResponseEntity<Map<String,Object>> area(@AuthenticationPrincipal Jwt jwt,@PathVariable String area,
   @RequestParam(required=false)String from,@RequestParam(required=false)String to,@RequestParam(required=false)String zone){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(statistics.area(actor(jwt,clock.instant()),area,from,to,zone));
 }
 /** The contract's own statuses: 400 invalid_period, 400 invalid_zone, 404 unknown_area. */
 @ExceptionHandler(StatisticsReport.Refused.class)
 ResponseEntity<Map<String,String>> refused(StatisticsReport.Refused e){
  return ResponseEntity.status(e.status).header("Cache-Control","no-store").body(Map.of("error",e.code));
 }
}
