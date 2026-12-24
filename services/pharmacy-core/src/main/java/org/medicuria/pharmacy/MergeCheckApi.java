package org.medicuria.pharmacy;

import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.pharmacy.Domain.*;

/**
 * How many medicine supplies the pharmacy holds under one patient record, for the person who decides whether that record is closed by a merge.
 * A number only, never the medicines. A reservation that was let go is not a supply.
 */
@RestController
public class MergeCheckApi {
 private final Db db;private final Clock clock;
 public MergeCheckApi(Db db,Clock clock){this.db=db;this.clock=clock;}

 @GetMapping("/api/v1/pharmacy/merge-check/{patientRef}")
 public ResponseEntity<Map<String,Object>> check(@PathVariable UUID patientRef,@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(counts(Platform.actorFrom(jwt,clock.instant()),patientRef));
 }
 Map<String,Object> counts(Actor a,UUID patient){
  a.require(Perm.MERGE_CHECK);
  return db.scoped(a,()->Map.of("MEDICINE_SUPPLY",db.jdbc.queryForObject("SELECT count(*) FROM "+Db.S+"dispenses WHERE cell_id=? AND facility_id=? AND patient_ref=? AND status NOT IN('DENIED','RESERVATION_RELEASED')",
   Long.class,a.cell(),a.facility(),patient)));
 }
}
