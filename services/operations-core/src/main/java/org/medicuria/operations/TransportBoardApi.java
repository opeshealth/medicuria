package org.medicuria.operations;

import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.OperationWorkflow;

/** M25 dispatch board and trip timeline reads. Verified JWT + current workforce grant + m25:read; scope comes from the verified identity only. */
@RestController
@RequestMapping("/api/v1/operations/M25/transport")
public final class TransportBoardApi {
 private final WorkforceAdmission admission;private final TransportBoardService board;private final TransportTrackingService tracking;private final FacilitySettings settings;
 public TransportBoardApi(WorkforceAdmission admission,TransportBoardService board,TransportTrackingService tracking,FacilitySettings settings){
  this.settings=settings;this.admission=admission;this.board=board;this.tracking=tracking;
 }
 @GetMapping("/board")
 public Map<String,Object> board(@RequestParam(required=false)Integer staleAfterMinutes,@RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt jwt){
  OperationWorkflow.Actor a=admission.requireAuthoritativeGrant(jwt);
  return Map.of("gpsProvider",board.gpsProviderStatus(),"trips",board.activeTrips(a,limit),"registerTrips",board.registerTrips(a,limit),"vehicles",tracking.latestPositions(a,staleAfterMinutes==null?settings.number(a,"M25","position_stale_minutes"):staleAfterMinutes,limit));
 }
 @GetMapping("/trips/{tripId}/timeline")
 public List<Map<String,Object>> timeline(@PathVariable UUID tripId,@RequestParam(defaultValue="200")int limit,@AuthenticationPrincipal Jwt jwt){
  return board.timeline(admission.requireAuthoritativeGrant(jwt),tripId,limit);
 }
}
