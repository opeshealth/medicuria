package org.medicuria.operations;

import java.util.Map;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/**
 * M29 mass-casualty board (CasualtyBoard, V504). Cell and facility come from the verified token, never from the request.
 *   GET  /api/v1/operations/M29/casualties?incident=          casualties of a declaration (default: active), m29:casualty_read|casualty_record|emergency_declare
 *   POST /api/v1/operations/M29/casualties                    {triageTag,sex,estimatedAge,description,commandId}, m29:casualty_record
 *        sex is MALE or FEMALE, or absent/null while not yet recorded (quick entry); anything else is invalid_casualty.
 *   POST /api/v1/operations/M29/casualties/{id}/commands      {action,expectedVersion,triageTag|patientId|disposition,dispositionDetail|description,commandId}, m29:casualty_record
 */
@RestController
@RequestMapping("/api/v1/operations/M29/casualties")
public final class CasualtyBoardApi {
 private final WorkforceAdmission admission;private final CasualtyBoard board;
 public CasualtyBoardApi(WorkforceAdmission admission,CasualtyBoard board){this.admission=admission;this.board=board;}
 @GetMapping
 public ResponseEntity<Map<String,Object>> list(@RequestParam(name="incident",required=false) Long incident,@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(board.list(admission.requireAuthoritativeGrant(jwt),incident));
 }
 @PostMapping
 public Map<String,Object> register(@RequestBody CasualtyBoard.Register body,@AuthenticationPrincipal Jwt jwt){
  return board.register(admission.requireAuthoritativeGrant(jwt),body);
 }
 @PostMapping("/{casualtyId}/commands")
 public Map<String,Object> command(@PathVariable UUID casualtyId,@RequestBody CasualtyBoard.Command body,@AuthenticationPrincipal Jwt jwt){
  return board.command(admission.requireAuthoritativeGrant(jwt),casualtyId,body);
 }
}
