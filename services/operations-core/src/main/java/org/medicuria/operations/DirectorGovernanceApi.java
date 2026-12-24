package org.medicuria.operations;

import java.time.LocalDate;
import java.util.*;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.OperationWorkflow.Actor;

/** Director governance routes, contract contracts/openapi/medicuria-director-governance-v1.yaml. Validated JWT plus a current workforce grant. */
@RestController
@RequestMapping("/api/v1/operations/governance")
public final class DirectorGovernanceApi {
 private final WorkforceAdmission admission;private final DirectorGovernance service;private final AdminRecordStore records;private final org.medicuria.operations.api.MoneyFigures money;
 public DirectorGovernanceApi(WorkforceAdmission admission,DirectorGovernance service,AdminRecordStore records,org.medicuria.operations.api.MoneyFigures money){this.admission=admission;this.service=service;this.records=records;this.money=money;}
 /** The director's record pages that carry Attachments (drawing 12): stored in the V1240 attachment store under these register codes only. */
 private static final Set<String> REGISTERS=Set.of("director-approvals","director-supplies","director-incidents","director-reports","director-account");
 private static String register(String r){if(!REGISTERS.contains(r))throw new org.medicuria.operations.domain.WorkflowViolation("not_found");return r;}
 /** The papers of the director's own account are read by whoever may read the account, not by every reader of the hospital's figures. */
 private static String reader(Actor a,String register){return "director-account".equals(register)?DirectorGovernance.accountRight(a):"gov:read";}
 private Actor actor(Jwt jwt){return admission.requireAuthoritativeGrant(jwt);}
 private static <T> ResponseEntity<T> ok(T body){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);}

 @GetMapping("/complaints") public ResponseEntity<Map<String,Object>> complaints(@RequestParam(required=false)String state,@RequestParam(required=false)Integer limit,@AuthenticationPrincipal Jwt jwt){return ok(service.complaints(actor(jwt),state,limit));}
 @PostMapping("/complaints") public ResponseEntity<Map<String,Object>> register(@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.registerComplaint(actor(jwt),body));}
 @PostMapping("/complaints/{id}/{step:assign|answer|close}") public ResponseEntity<Map<String,Object>> step(@PathVariable UUID id,@PathVariable String step,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.complaintStep(actor(jwt),id,step,body));}

 @GetMapping("/actions") public ResponseEntity<Map<String,Object>> actions(@RequestParam(required=false)String state,@RequestParam(required=false)Integer limit,@AuthenticationPrincipal Jwt jwt){return ok(service.actions(actor(jwt),state,limit));}
 @GetMapping("/actions/mine") public ResponseEntity<Map<String,Object>> mine(@RequestParam(required=false)String state,@RequestParam(required=false)Integer limit,@AuthenticationPrincipal Jwt jwt){return ok(service.myActions(actor(jwt),state,limit));}
 @PostMapping("/actions") public ResponseEntity<Map<String,Object>> give(@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.giveAction(actor(jwt),body));}
 @PostMapping("/actions/{id}/done") public ResponseEntity<Map<String,Object>> done(@PathVariable UUID id,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.markDone(actor(jwt),id,body));}

 @GetMapping("/budgets") public ResponseEntity<Map<String,Object>> budgets(@RequestParam(required=false)LocalDate from,@RequestParam(required=false)LocalDate to,@AuthenticationPrincipal Jwt jwt){return ok(service.budgets(actor(jwt),from,to));}
 @PostMapping("/budgets") public ResponseEntity<Map<String,Object>> setBudget(@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.setBudget(actor(jwt),body));}

 @GetMapping("/announcements") public ResponseEntity<Map<String,Object>> announcements(@RequestParam(required=false)Integer limit,@AuthenticationPrincipal Jwt jwt){return ok(service.announcements(actor(jwt),limit));}
 @PostMapping("/announcements") public ResponseEntity<Map<String,Object>> announce(@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.announce(actor(jwt),body));}

 @GetMapping("/announcement-audiences") public ResponseEntity<Map<String,Object>> audiences(@AuthenticationPrincipal Jwt jwt){return ok(service.audiences(actor(jwt)));}

 @GetMapping("/delegations") public ResponseEntity<Map<String,Object>> delegations(@RequestParam(required=false)Integer limit,@AuthenticationPrincipal Jwt jwt){return ok(service.delegations(actor(jwt),limit));}
 @PostMapping("/delegations") public ResponseEntity<Map<String,Object>> delegate(@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.delegate(actor(jwt),body));}
 @PostMapping("/delegations/{id}/end") public ResponseEntity<Map<String,Object>> endDelegation(@PathVariable UUID id,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.endDelegation(actor(jwt),id,body));}

 @GetMapping("/account-entries") public ResponseEntity<Map<String,Object>> entries(@RequestParam(required=false)Integer limit,@RequestParam(required=false)Integer offset,@AuthenticationPrincipal Jwt jwt){return ok(service.accountEntries(actor(jwt),limit,offset));}
 @GetMapping("/account-entries/{id}") public ResponseEntity<Map<String,Object>> entry(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){return ok(service.accountEntry(actor(jwt),id));}
 @GetMapping("/account-statement") public ResponseEntity<Map<String,Object>> statement(@RequestParam LocalDate from,@RequestParam LocalDate to,@AuthenticationPrincipal Jwt jwt){return ok(service.accountStatement(actor(jwt),from,to));}
 @PostMapping("/account-entries") public ResponseEntity<Map<String,Object>> record(@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.recordEntry(actor(jwt),body));}
 @PostMapping("/account-entries/{id}/confirm") public ResponseEntity<Map<String,Object>> confirm(@PathVariable UUID id,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.confirmEntry(actor(jwt),id,body));}
 @PostMapping("/account-entries/{id}/refuse") public ResponseEntity<Map<String,Object>> refuse(@PathVariable UUID id,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.refuseEntry(actor(jwt),id,body));}

 @GetMapping("/records/{register}/{ref}") public ResponseEntity<AdminRecordStore.Trail> trail(@PathVariable String register,@PathVariable String ref,@AuthenticationPrincipal Jwt jwt){var a=actor(jwt);return ok(records.trail(a,register(register),ref,reader(a,register)));}
 @PostMapping("/records/{register}/{ref}/attachments") public ResponseEntity<AdminRecordStore.AttachmentView> attach(@PathVariable String register,@PathVariable String ref,@RequestBody AdminRecordStore.NewAttachment body,@AuthenticationPrincipal Jwt jwt){return ok(records.attach(actor(jwt),register(register),ref,body,"gov:actions_manage"));}
 @GetMapping("/records/{register}/{ref}/attachments/{attachment}") public ResponseEntity<byte[]> file(@PathVariable String register,@PathVariable String ref,@PathVariable UUID attachment,@AuthenticationPrincipal Jwt jwt){
  var a=actor(jwt);var f=records.file(a,register(register),ref,attachment,reader(a,register));
  return ResponseEntity.ok().cacheControl(CacheControl.noStore())
   .header(org.springframework.http.HttpHeaders.CONTENT_DISPOSITION,org.springframework.http.ContentDisposition.attachment().filename(f.fileName()).build().toString())
   .header("X-Content-Type-Options","nosniff").contentType(org.springframework.http.MediaType.APPLICATION_OCTET_STREAM).body(f.content());
 }
 @GetMapping("/money-summary") public ResponseEntity<Map<String,Object>> money(@RequestParam java.time.Instant from,@RequestParam java.time.Instant to,@AuthenticationPrincipal Jwt jwt){return ok(Map.of("items",money.summary(actor(jwt),from,to)));}
 @GetMapping("/money-by-method") public ResponseEntity<Map<String,Object>> moneyByMethod(@RequestParam java.time.Instant from,@RequestParam java.time.Instant to,@AuthenticationPrincipal Jwt jwt){return ok(money.byMethod(actor(jwt),from,to));}

 @GetMapping("/reports") public ResponseEntity<Map<String,Object>> reports(@RequestParam(required=false)String state,@RequestParam(required=false)Integer limit,@AuthenticationPrincipal Jwt jwt){return ok(service.reports(actor(jwt),state,limit));}
 @PostMapping("/reports") public ResponseEntity<Map<String,Object>> recordReport(@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.recordReport(actor(jwt),body));}
 @PostMapping("/reports/{id}/{step:approve|refuse|sent}") public ResponseEntity<Map<String,Object>> reportStep(@PathVariable UUID id,@PathVariable String step,@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.reportStep(actor(jwt),id,step,body));}

 @PostMapping("/info-requests") public ResponseEntity<Map<String,Object>> askInfo(@RequestBody Map<String,Object> body,@AuthenticationPrincipal Jwt jwt){return ok(service.requestInfo(actor(jwt),body));}
 @GetMapping("/actions/for") public ResponseEntity<Map<String,Object>> actionsFor(@RequestParam String subjectRef,@AuthenticationPrincipal Jwt jwt){return ok(service.actionsFor(actor(jwt),subjectRef));}
}
