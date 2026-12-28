package org.medicuria.referrals;

import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.referrals.ReferralApplication.*;

/** How many referrals of one patient record are not finished, before a merge closes it. A number only. Contract: medicuria-merge-check-v1.yaml. */
@RestController
public class MergeCheckApi{
 private final ReferralStore store;private final JdbcTemplate jdbc;private final Clock clock;
 public MergeCheckApi(ReferralStore store,JdbcTemplate jdbc,Clock clock){this.store=store;this.jdbc=jdbc;this.clock=clock;}
 @GetMapping("/api/v1/referrals/merge-check/{patientRef}") public ResponseEntity<Map<String,Object>> check(@PathVariable UUID patientRef,@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(counts(actor(jwt,clock.instant()),patientRef));
 }
 Map<String,Object> counts(Actor a,UUID patient){
  a.require("m16:merge_check");
  return store.scoped(a,()->Map.<String,Object>of("REFERRAL",jdbc.queryForObject(
   "SELECT (SELECT count(*) FROM medicuria_referral.referrals WHERE cell_id=? AND facility_id=? AND patient_ref=? AND status NOT IN('REJECTED','CLOSED','CANCELLED','WITHDRAWN'))"+
   "+(SELECT count(*) FROM medicuria_referral.register_cases c WHERE c.cell_id=? AND c.facility_id=? AND c.patient_ref=? AND EXISTS(SELECT 1 FROM medicuria_referral.register_transitions t WHERE t.screen=c.screen AND t.from_status=c.status))",
   Long.class,a.cell(),a.facility(),patient,a.cell(),a.facility(),patient)));
 }
}
