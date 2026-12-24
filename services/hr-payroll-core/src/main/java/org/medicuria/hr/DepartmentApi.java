package org.medicuria.hr;

import java.time.Clock;
import java.util.*;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain.Actor;
import org.medicuria.hr.domain.Domain.Violation;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** Department heads, assistants and what they see. Contract: tools/gen_m24_openapi_extra.yaml (contracts/openapi/medicuria-m24-hr-v1.yaml). */
@RestController
@RequestMapping("/api/v1/hr")
public class DepartmentApi {
 private static final String K="Idempotency-Key";
 private final DepartmentService departments;private final StaffService staff;private final Clock clock;
 public DepartmentApi(DepartmentService departments,StaffService staff,Clock clock){this.departments=departments;this.staff=staff;this.clock=clock;}
 private Actor actor(Jwt j){return Platform.actorFrom(j,clock.instant());}
 private static UUID key(String h){
  try{return UUID.fromString(h);}catch(IllegalArgumentException|NullPointerException e){throw new Violation("idempotency_key_required");}
 }
 private static ResponseEntity<Object> out(Reply r){return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}
 private static ResponseEntity<Map<String,Object>> ok(Map<String,Object> b){return ResponseEntity.ok().header("Cache-Control","no-store").body(b);}

 @PostMapping("/departments/{id}/assistant") public ResponseEntity<Object> assistant(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody DepartmentService.AssistantChange b,@AuthenticationPrincipal Jwt j){return out(departments.nameAssistant(actor(j),key(k),id,b));}
 @PostMapping("/departments/{id}/assistant/end") public ResponseEntity<Object> assistantEnd(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody DepartmentService.AssistantEnd b,@AuthenticationPrincipal Jwt j){return out(departments.endAssistant(actor(j),key(k),id,b));}
 @PostMapping("/department-assistant-changes/{id}/decision") public ResponseEntity<Object> assistantDecide(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.StepDecision b,@AuthenticationPrincipal Jwt j){return out(departments.decideAssistant(actor(j),key(k),id,b));}
 /** The onboarding choice: the person's department and, if chosen, head or assistant. */
 @PostMapping("/staff/{id}/department-role") public ResponseEntity<Object> departmentRole(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.DepartmentRole b,@AuthenticationPrincipal Jwt j){return out(staff.setDepartmentRole(actor(j),key(k),id,b));}
 @GetMapping("/me/departments") public ResponseEntity<Map<String,Object>> mine(@AuthenticationPrincipal Jwt j){return ok(departments.mine(actor(j)));}
 @GetMapping("/departments/{id}/staff") public ResponseEntity<Map<String,Object>> staffOf(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(departments.staffOf(actor(j),id));}
 @GetMapping("/departments/{id}/lead-history") public ResponseEntity<Map<String,Object>> history(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(departments.history(actor(j),id));}
 @GetMapping("/departments/gaps") public ResponseEntity<Map<String,Object>> gaps(@AuthenticationPrincipal Jwt j){return ok(departments.gaps(actor(j)));}
 @GetMapping("/rosters/awaiting-approval") public ResponseEntity<Map<String,Object>> awaiting(@AuthenticationPrincipal Jwt j){return ok(departments.awaitingApproval(actor(j)));}
 @GetMapping("/department-leads") public ResponseEntity<Map<String,Object>> leads(@RequestParam(required=false) UUID actorId,@RequestParam(required=false) UUID staffId,@RequestParam(required=false) String departmentCode,@AuthenticationPrincipal Jwt j){return ok(departments.leadsOf(actor(j),actorId,staffId,departmentCode));}
}
