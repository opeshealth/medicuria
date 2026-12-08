package org.medicuria.referrals;

import java.time.Clock;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.referrals.ReferralApplication.*;

/**
 * Hospital statistician reads: GET /api/v1/referrals/statistics and /statistics/{area}. Aggregates only, own facility only.
 * The hospital's statistics settings: GET and PUT /statistics/settings/referral-reason-groups (read: m16:evidence_configure or
 * m16:statistics_read; change: m16:evidence_configure, with a reason, the version it replaces and a command id).
 */
@RestController @RequestMapping("/api/v1/referrals/statistics")
public class ReferralStatisticsApi{
 private final ReferralStatistics statistics;private final ReferralStatisticsSettings settings;private final Clock clock;
 public ReferralStatisticsApi(ReferralStatistics statistics,ReferralStatisticsSettings settings,Clock clock){this.statistics=statistics;this.settings=settings;this.clock=clock;}
 @GetMapping("/settings/referral-reason-groups")
 public ResponseEntity<Map<String,Object>> reasonGroups(@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(settings.view(actor(jwt,clock.instant()),ReferralStatisticsSettings.REASON_GROUPS));
 }
 @PutMapping("/settings/referral-reason-groups")
 public ResponseEntity<Map<String,Object>> changeReasonGroups(@AuthenticationPrincipal Jwt jwt,@RequestBody ReferralStatisticsSettings.Change body){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(settings.change(actor(jwt,clock.instant()),ReferralStatisticsSettings.REASON_GROUPS,body));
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
