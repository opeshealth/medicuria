package org.medicuria.programmes;

import java.time.Clock;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** Hospital statistician reads: GET /api/v1/programmes/statistics and /statistics/{area}. Aggregates only, own facility only. */
@RestController
@RequestMapping("/api/v1/programmes/statistics")
public class StatisticsApi {
 private final Clock clock;private final ProgrammeStatistics statistics;
 public StatisticsApi(Clock clock,ProgrammeStatistics statistics){this.clock=clock;this.statistics=statistics;}
 private static <T> ResponseEntity<T> ok(T b){return ResponseEntity.ok().header("Cache-Control","no-store").body(b);}

 @GetMapping public ResponseEntity<Map<String,Object>> areas(@AuthenticationPrincipal Jwt j){return ok(statistics.areas(Platform.actorFrom(j,clock.instant())));}
 @GetMapping("/{area}") public ResponseEntity<Map<String,Object>> area(@PathVariable String area,@RequestParam(required=false)String from,@RequestParam(required=false)String to,
  @RequestParam(required=false)String zone,@AuthenticationPrincipal Jwt j){return ok(statistics.area(Platform.actorFrom(j,clock.instant()),area,from,to,zone));}

 /** The contract's own statuses: 400 invalid_period, 400 invalid_zone, 404 unknown_area. Same body shape as every other refusal of this service. */
 @ExceptionHandler(StatisticsReport.Refused.class)
 ResponseEntity<Map<String,Object>> refused(StatisticsReport.Refused e){
  return ResponseEntity.status(e.status).header("Cache-Control","no-store").body(Map.of("error",e.code,"details",List.of()));
 }
}
