package org.medicuria.insurance;

import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.insurance.InsuranceApplication.*;

/**
 * What insurance still holds under one patient record, for the person who decides whether that record is closed by a merge: how many covers are in
 * force and how many claims are not finished. No insurer, no policy number, no amount.
 */
@RestController
public class MergeCheckApi {
 static final String RIGHT="m20:merge_check";
 private final InsuranceStore store;private final JdbcTemplate jdbc;private final Clock clock;
 public MergeCheckApi(InsuranceStore store,JdbcTemplate jdbc,Clock clock){this.store=store;this.jdbc=jdbc;this.clock=clock;}

 @GetMapping("/api/v1/insurance/merge-check/{patientRef}")
 public ResponseEntity<Map<String,Object>> check(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID patientRef){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(counts(actor(jwt,clock.instant()),patientRef));
 }
 Map<String,Object> counts(Actor a,UUID patient){
  a.require(RIGHT);
  return store.scoped(a,()->Map.of("COVER",count(a,patient,"coverages","status='ACTIVE'"),"CLAIM",count(a,patient,"claims","status NOT IN('SETTLED','CANCELLED')")));
 }
 private Long count(Actor a,UUID patient,String table,String open){
  return jdbc.queryForObject("SELECT count(*) FROM medicuria_insurance."+table+" WHERE cell_id=? AND facility_id=? AND patient_ref=? AND "+open,Long.class,a.cell(),a.facility(),patient);
 }
}
