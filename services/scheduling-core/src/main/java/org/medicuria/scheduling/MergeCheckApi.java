package org.medicuria.scheduling;

import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.scheduling.SchedulingApplication.*;

/**
 * How many appointments and waiting-list places are still open under one patient record, for the person who decides whether that record is closed
 * by a merge. Numbers only, no date and no service.
 */
@RestController
public class MergeCheckApi {
 static final String RIGHT="m02:merge_check";
 private final SchedulingStore store;private final JdbcTemplate jdbc;private final Clock clock;
 public MergeCheckApi(SchedulingStore store,JdbcTemplate jdbc,Clock clock){this.store=store;this.jdbc=jdbc;this.clock=clock;}

 @GetMapping("/api/v1/scheduling/merge-check/{patientRef}")
 public ResponseEntity<Map<String,Object>> check(@PathVariable UUID patientRef,@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(counts(actor(jwt,clock.instant()),patientRef));
 }
 Map<String,Object> counts(Actor a,UUID patient){
  a.require(RIGHT);
  return store.scoped(a,()->Map.of("APPOINTMENT",count(a,patient,"appointments","'REQUESTED','CONFIRMED','ARRIVED'"),"WAITING_PLACE",count(a,patient,"waitlist","'WAITING','OFFERED'")));
 }
 private Long count(Actor a,UUID patient,String table,String open){
  return jdbc.queryForObject("SELECT count(*) FROM medicuria_schedule."+table+" WHERE cell_id=? AND facility_id=? AND patient_ref=? AND status IN("+open+")",Long.class,a.cell(),a.facility(),patient);
 }
}
