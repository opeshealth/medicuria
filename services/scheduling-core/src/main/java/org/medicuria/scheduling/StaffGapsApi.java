package org.medicuria.scheduling;

import java.time.Clock;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.scheduling.SchedulingApplication.*;

/** Address of the list of booked appointments left without their doctor; rights and rules are in {@link StaffGaps}. */
@RestController
public class StaffGapsApi {
 private final StaffGaps gaps;private final Clock clock;
 public StaffGapsApi(StaffGaps gaps,Clock clock){this.gaps=gaps;this.clock=clock;}
 @GetMapping("/api/v1/scheduling/appointments/without-staff")
 public ResponseEntity<Map<String,Object>> withoutStaff(@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(gaps.list(actor(jwt,clock.instant())));
 }
}
