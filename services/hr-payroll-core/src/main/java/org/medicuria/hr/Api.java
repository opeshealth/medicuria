package org.medicuria.hr;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain.*;

/** Versioned API /api/v1/hr. Contract: contracts/openapi/medicuria-m24-hr-v1.yaml. */
@RestController
@RequestMapping("/api/v1/hr")
public class Api {
 private final Clock clock;
 private final FacilitySettings settings;
 private final StaffService staff;
 private final TimeService time;
 private final PayrollService payroll;
 private final ProfileService profile;
 private final VisitorService visitors;
 private final CardService cards;
 public Api(Clock clock,StaffService staff,TimeService time,PayrollService payroll,FacilitySettings settings,ProfileService profile,VisitorService visitors,CardService cards){this.cards=cards;this.visitors=visitors;this.profile=profile;this.settings=settings;this.clock=clock;this.staff=staff;this.time=time;this.payroll=payroll;}
 private Actor actor(Jwt j){return Platform.actorFrom(j,clock.instant());}
 private static UUID key(String h){
  if(h==null)throw new Violation("idempotency_key_required");
  try{return UUID.fromString(h);}catch(IllegalArgumentException e){throw new Violation("idempotency_key_required");}
 }
 private static ResponseEntity<Object> out(Reply r){return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}
 private static <T> ResponseEntity<T> ok(T b){return ResponseEntity.ok().header("Cache-Control","no-store").body(b);}
 private static <T> T req(T b){if(b==null)throw new Violation("malformed_request");return b;}

 // ---- hospital settings
 @GetMapping("/facility-settings") public ResponseEntity<Map<String,Object>> settingsView(@AuthenticationPrincipal Jwt j){return ok(settings.view(actor(j)));}
 @org.springframework.beans.factory.annotation.Autowired private SettingHistory settingHistory;
 /** Who changed which setting, from which value to which, and why; newest first. */
 @GetMapping("/facility-settings/history") public ResponseEntity<Map<String,Object>> settingsHistory(@RequestParam(required=false)Instant from,@RequestParam(required=false)Instant to,@RequestParam(required=false)UUID staff,@RequestParam(defaultValue="0")int offset,@RequestParam(defaultValue="50")int limit,@AuthenticationPrincipal Jwt j){return ok(settingHistory.list(actor(j),from,to,staff,offset,limit));}
 @PostMapping("/facility-settings/{settingKey}") public ResponseEntity<Object> settingsChange(@PathVariable String settingKey,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody FacilitySettings.Change b,@AuthenticationPrincipal Jwt j){return out(settings.change(actor(j),key(k),settingKey,req(b)));}
 /** Second-person decision on a governed setting proposal: APPROVE puts it in force, REJECT closes it. */
 @PostMapping("/facility-settings/{settingKey}/decision") public ResponseEntity<Object> settingsDecide(@PathVariable String settingKey,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody FacilitySettings.Decision b,@AuthenticationPrincipal Jwt j){return out(settings.decide(actor(j),key(k),settingKey,req(b)));}
 private static final String K="Idempotency-Key";

 // ---- staff profile: "me" routes take no staff id, the record comes from the verified subject
 @GetMapping("/me/profile") public ResponseEntity<Map<String,Object>> myProfile(@AuthenticationPrincipal Jwt j){return ok(profile.myProfile(actor(j)));}
 @PostMapping("/me/profile") public ResponseEntity<Object> saveMyProfile(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody ProfileService.ProfileRequest b,@AuthenticationPrincipal Jwt j){return out(profile.saveMyProfile(actor(j),key(k),req(b)));}
 @PostMapping("/me/credentials") public ResponseEntity<Object> addMyCredential(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody ProfileService.CredentialRequest b,@AuthenticationPrincipal Jwt j){return out(profile.addMyCredential(actor(j),key(k),req(b)));}
 @PostMapping("/me/credentials/{id}/withdraw") public ResponseEntity<Object> withdrawMyCredential(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody ProfileService.WithdrawRequest b,@AuthenticationPrincipal Jwt j){return out(profile.withdrawMyCredential(actor(j),key(k),id,req(b)));}
 @PostMapping("/me/payment-account") public ResponseEntity<Object> myPaymentAccount(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody StaffService.AccountRequest b,@AuthenticationPrincipal Jwt j){return out(staff.requestMyPaymentAccount(actor(j),key(k),req(b)));}
 /** 2-X028: the caller's own signed documents (read only, audited). */
 @org.springframework.beans.factory.annotation.Autowired private MyDocumentsService myDocuments;
 @GetMapping("/me/documents") public ResponseEntity<Map<String,Object>> myDocuments(@AuthenticationPrincipal Jwt j){return ok(myDocuments.listMine(actor(j)));}
 @GetMapping("/me/staff-records") public ResponseEntity<Map<String,Object>> myStaffRecords(@AuthenticationPrincipal Jwt j){return ok(records.listMine(actor(j)));}
 @PostMapping("/me/staff-records") public ResponseEntity<Object> myStaffRecordCreate(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody StaffRecordService.RecordRequest b,@AuthenticationPrincipal Jwt j){return out(records.createMine(actor(j),key(k),req(b)));}
 @PostMapping("/me/account-link") public ResponseEntity<Object> requestLink(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody ProfileService.LinkRequest b,@AuthenticationPrincipal Jwt j){return out(profile.requestLink(actor(j),key(k),req(b)));}
 @GetMapping("/profile-reviews") public ResponseEntity<Map<String,Object>> pendingReviews(@AuthenticationPrincipal Jwt j){return ok(profile.pendingReviews(actor(j)));}
 @PostMapping("/credentials/{id}/decision") public ResponseEntity<Object> decideCredential(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody ProfileService.CredentialDecision b,@AuthenticationPrincipal Jwt j){return out(profile.decideCredential(actor(j),key(k),id,req(b)));}
 @PostMapping("/account-links/{id}/decision") public ResponseEntity<Object> decideLink(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody ProfileService.LinkDecision b,@AuthenticationPrincipal Jwt j){return out(profile.decideLink(actor(j),key(k),id,req(b)));}
 @GetMapping("/staff/{id}/profile") public ResponseEntity<Map<String,Object>> staffProfile(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(profile.staffProfile(actor(j),id));}
 /** HR edits another person's contact details (never their own: they use /me/profile). */
 @GetMapping("/staff/{id}/work") public ResponseEntity<Map<String,Object>> staffWork(@PathVariable UUID id,@RequestParam(required=false)@DateTimeFormat(iso=DateTimeFormat.ISO.DATE)LocalDate from,
   @RequestParam(required=false)@DateTimeFormat(iso=DateTimeFormat.ISO.DATE)LocalDate to,@AuthenticationPrincipal Jwt j){return ok(time.staffWork(actor(j),id,from,to));}
 @PostMapping("/staff/{id}/credentials") public ResponseEntity<Object> staffCredentialAdd(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody ProfileService.CredentialRequest b,@AuthenticationPrincipal Jwt j){return out(profile.addStaffCredential(actor(j),key(k),id,req(b)));}
 @PostMapping("/staff/{id}/profile") public ResponseEntity<Object> staffProfileSave(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody ProfileService.ProfileRequest b,@AuthenticationPrincipal Jwt j){return out(profile.saveStaffProfile(actor(j),key(k),id,req(b)));}
 @GetMapping("/staff-directory") public ResponseEntity<Map<String,Object>> directory(@AuthenticationPrincipal Jwt j){return ok(profile.directory(actor(j)));}
 /** Name and job of the staff, nothing else of the staff file: for every signed-in member of staff. */
 @GetMapping("/staff-names") public ResponseEntity<Map<String,Object>> staffNames(@AuthenticationPrincipal Jwt j){return ok(profile.names(actor(j)));}

 // ---- S01 staff directory / S02 employment record
 @GetMapping("/establishment") public ResponseEntity<Map<String,Object>> establishment(@AuthenticationPrincipal Jwt j){return ok(staff.establishment(actor(j)));}
 @PostMapping("/establishment/proposals") public ResponseEntity<Object> headcountPropose(@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.HeadcountProposal b,@AuthenticationPrincipal Jwt j){return out(staff.proposeHeadcount(actor(j),key(k),req(b)));}
 @PostMapping("/establishment/proposals/{id}/decision") public ResponseEntity<Object> headcountDecide(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.Decision b,@AuthenticationPrincipal Jwt j){return out(staff.decideHeadcount(actor(j),key(k),id,req(b)));}
 @GetMapping("/organisation") public ResponseEntity<Map<String,Object>> organisation(@AuthenticationPrincipal Jwt j){return ok(staff.organisation(actor(j)));}
 @PostMapping("/departments") public ResponseEntity<Object> dept(@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.DeptRequest b,@AuthenticationPrincipal Jwt j){return out(staff.createDepartment(actor(j),key(k),req(b)));}
 @PostMapping("/departments/{id}/french-name") public ResponseEntity<Object> deptNameFr(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.FrenchName b,@AuthenticationPrincipal Jwt j){return out(staff.nameInFrench(actor(j),key(k),id,req(b)));}
 @PostMapping("/positions") public ResponseEntity<Object> position(@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.PositionRequest b,@AuthenticationPrincipal Jwt j){return out(staff.createPosition(actor(j),key(k),req(b)));}
 @GetMapping("/staff") public ResponseEntity<Map<String,Object>> staffList(@RequestParam(required=false)String q,@RequestParam(required=false)UUID departmentId,@RequestParam(required=false)String status,
   @RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@RequestParam(required=false)Boolean includeSex,@AuthenticationPrincipal Jwt j){return ok(staff.list(actor(j),q,departmentId,status,page,size,Boolean.TRUE.equals(includeSex)));}
 @PostMapping("/staff") public ResponseEntity<Object> onboard(@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.OnboardRequest b,@AuthenticationPrincipal Jwt j){return out(staff.onboard(actor(j),key(k),req(b)));}
 @GetMapping("/staff/{id}") public ResponseEntity<Map<String,Object>> staffGet(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(staff.get(actor(j),id));}
 @PostMapping("/staff/{id}/changes") public ResponseEntity<Object> change(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.ChangeRequest b,@AuthenticationPrincipal Jwt j){return out(staff.requestChange(actor(j),key(k),id,req(b)));}
 @GetMapping("/changes") public ResponseEntity<Map<String,Object>> changes(@RequestParam(required=false)String status,@RequestParam(required=false)String kind,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(staff.listChanges(actor(j),status,kind,page,size));}
 @PostMapping("/changes/{id}/decision") public ResponseEntity<Object> changeDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.Decision b,@AuthenticationPrincipal Jwt j){return out(staff.decideChange(actor(j),key(k),id,req(b)));}
 @PostMapping("/changes/apply-due") public ResponseEntity<Object> applyDue(@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){return out(staff.applyDue(actor(j),key(k)));}
 @PostMapping("/staff/{id}/contracts") public ResponseEntity<Object> contract(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.ContractRequest b,@AuthenticationPrincipal Jwt j){return out(staff.draftContract(actor(j),key(k),id,req(b)));}
 @PostMapping("/contracts/{id}/decision") public ResponseEntity<Object> contractDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.Decision b,@AuthenticationPrincipal Jwt j){return out(staff.decideContract(actor(j),key(k),id,req(b)));}
 // ---- V800 drawn steps on records the service owns (positions, units, contracts, shift templates, pay periods)
 @PostMapping("/positions/{id}/freeze") public ResponseEntity<Object> positionFreeze(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.StepNote b,@AuthenticationPrincipal Jwt j){return out(staff.setPositionFrozen(actor(j),key(k),id,true,b));}
 @PostMapping("/positions/{id}/unfreeze") public ResponseEntity<Object> positionUnfreeze(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.StepNote b,@AuthenticationPrincipal Jwt j){return out(staff.setPositionFrozen(actor(j),key(k),id,false,b));}
 @PostMapping("/contracts/{id}/end") public ResponseEntity<Object> contractEnd(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.EndRequest b,@AuthenticationPrincipal Jwt j){return out(staff.proposeContractEnd(actor(j),key(k),id,req(b)));}
 @GetMapping("/departments/heads") public ResponseEntity<Map<String,Object>> departmentHeads(@AuthenticationPrincipal Jwt j){return ok(staff.departmentHeads(actor(j)));}
 @PostMapping("/departments/{id}/head") public ResponseEntity<Object> departmentHead(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.HeadChange b,@AuthenticationPrincipal Jwt j){return out(staff.proposeDepartmentHead(actor(j),key(k),id,req(b)));}
 @PostMapping("/department-head-changes/{id}/decision") public ResponseEntity<Object> departmentHeadDecide(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.StepDecision b,@AuthenticationPrincipal Jwt j){return out(staff.decideDepartmentHead(actor(j),key(k),id,req(b)));}
 @PostMapping("/departments/{id}/close") public ResponseEntity<Object> departmentClose(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.StepNote b,@AuthenticationPrincipal Jwt j){return out(staff.proposeUnitClose(actor(j),key(k),id,req(b)));}
 @GetMapping("/domain-steps") public ResponseEntity<Map<String,Object>> domainSteps(@RequestParam(required=false)String status,@AuthenticationPrincipal Jwt j){return ok(staff.listSteps(actor(j),status));}
 @PostMapping("/domain-steps/{id}/decision") public ResponseEntity<Object> domainStepDecide(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.StepDecision b,@AuthenticationPrincipal Jwt j){return out(staff.decideStep(actor(j),key(k),id,req(b)));}
 @PostMapping("/shift-templates/{id}/retire") public ResponseEntity<Object> templateRetire(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.TemplateStep b,@AuthenticationPrincipal Jwt j){return out(time.setTemplateRetired(actor(j),key(k),id,true,b));}
 @PostMapping("/shift-templates/{id}/activate") public ResponseEntity<Object> templateActivate(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.TemplateStep b,@AuthenticationPrincipal Jwt j){return out(time.setTemplateRetired(actor(j),key(k),id,false,b));}
 @PostMapping("/periods/{id}/lock") public ResponseEntity<Object> periodLock(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayrollService.LockRequest b,@AuthenticationPrincipal Jwt j){return out(payroll.lockPeriod(actor(j),key(k),id,req(b)));}
 // ---- V801 remaining drawn steps (9-hr.html)
 @PostMapping("/contracts/{id}/renew") public ResponseEntity<Object> contractRenew(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.RenewRequest b,@AuthenticationPrincipal Jwt j){return out(staff.renewContract(actor(j),key(k),id,req(b)));}
 @PostMapping("/changes/{id}/apply") public ResponseEntity<Object> changeApply(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){return out(staff.applyChange(actor(j),key(k),id));}
 @GetMapping("/staff/{id}/onboarding") public ResponseEntity<Map<String,Object>> onboardingChecklist(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(staff.checklist(actor(j),id));}
 @PostMapping("/staff/{id}/onboarding") public ResponseEntity<Object> onboardingSave(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.ChecklistRequest b,@AuthenticationPrincipal Jwt j){return out(staff.saveChecklist(actor(j),key(k),id,req(b)));}
 @PostMapping("/staff/{id}/onboarding/steps") public ResponseEntity<Object> onboardingStep(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.ChecklistStep b,@AuthenticationPrincipal Jwt j){return out(staff.checklistStep(actor(j),key(k),id,req(b)));}
 @PostMapping("/roster-swaps/{id}/accept") public ResponseEntity<Object> swapAccept(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.SwapAccept b,@AuthenticationPrincipal Jwt j){return out(time.acceptSwap(actor(j),key(k),id,req(b)));}
 @PostMapping("/shifts/{id}/overtime-worked") public ResponseEntity<Object> overtimeWorked(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){return out(time.overtimeWorked(actor(j),key(k),id));}
 @PostMapping("/shifts/{id}/overtime-paid") public ResponseEntity<Object> overtimePaid(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){return out(time.overtimePaid(actor(j),key(k),id));}
 @PostMapping("/payments/{id}/resend") public ResponseEntity<Object> paymentResend(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayrollService.Transition b,@AuthenticationPrincipal Jwt j){return out(payroll.resendPayment(actor(j),key(k),id,req(b)));}
 @PostMapping("/credentials/{id}/renew") public ResponseEntity<Object> credentialRenew(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody ProfileService.RenewCredential b,@AuthenticationPrincipal Jwt j){return out(profile.renewCredential(actor(j),key(k),id,req(b)));}
 @GetMapping("/payment-account-changes") public ResponseEntity<Map<String,Object>> accountChanges(@RequestParam(required=false)UUID staffId,@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(staff.listAccountChanges(actor(j),staffId,status,page,size));}
 @PostMapping("/payment-account-changes/{id}/decision") public ResponseEntity<Object> accountDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.Decision b,@AuthenticationPrincipal Jwt j){return out(staff.decideAccountChange(actor(j),key(k),id,req(b)));}
 @PostMapping("/staff/{id}/details") public ResponseEntity<Object> staffDetails(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.DetailsRequest b,@AuthenticationPrincipal Jwt j){return out(staff.editDetails(actor(j),key(k),id,req(b)));}
 @PostMapping("/staff/{id}/hire-date") public ResponseEntity<Object> staffHireDate(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.HireDateRequest b,@AuthenticationPrincipal Jwt j){return out(staff.setHireDate(actor(j),key(k),id,req(b)));}
 @PostMapping("/staff/{id}/payment-account") public ResponseEntity<Object> account(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffService.AccountRequest b,@AuthenticationPrincipal Jwt j){return out(staff.setPaymentAccount(actor(j),key(k),id,req(b)));}

 @PostMapping("/staff/{id}/badge")
 public ResponseEntity<Object> issueBadge(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){
  return out(staff.issueBadge(actor(j),key(k),id));
 }
 @PostMapping("/staff/{id}/badge/revoke")
 public ResponseEntity<Object> revokeBadge(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){
  return out(staff.revokeBadge(actor(j),key(k),id));
 }

 // ---- staff identity card verification (V736)
 @PostMapping("/staff/{id}/card")
 public ResponseEntity<Object> issueCard(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){return out(cards.issue(actor(j),key(k),id));}
 @GetMapping("/staff/{id}/card") public ResponseEntity<Map<String,Object>> cardOf(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(cards.of(actor(j),id));}
 @PostMapping("/staff/{id}/card/revoke")
 public ResponseEntity<Object> revokeCard(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){return out(cards.revoke(actor(j),key(k),id));}
 @GetMapping("/me/card") public ResponseEntity<Map<String,Object>> myCard(@AuthenticationPrincipal Jwt j){return ok(cards.mine(actor(j)));}
 // ---- V738 "Choose where you are working" (drawing 22): own facility, own job, this facility's shifts; each choice recorded
 @GetMapping("/me/workspace") public ResponseEntity<Map<String,Object>> myWorkspace(@AuthenticationPrincipal Jwt j){return ok(profile.myWorkspace(actor(j)));}
 @PostMapping("/me/workspace") public ResponseEntity<Object> chooseWorkspace(@RequestHeader(value=K,required=false)String k,@RequestBody ProfileService.WorkspaceChoice b,@AuthenticationPrincipal Jwt j){return out(profile.chooseWorkspace(actor(j),key(k),req(b)));}
 /** Public (no sign-in): what a printed card's QR code is checked against. */
 @GetMapping("/public/card-verification") public ResponseEntity<Map<String,Object>> verifyCard(@RequestParam String token){return ok(cards.verify(token));}

 // ---- S03 roster
 @GetMapping("/gate/access")
 public ResponseEntity<Map<String,Object>> gateAccess(@AuthenticationPrincipal Jwt j){return ok(time.gateAccess(actor(j)));}
 @PostMapping("/gate/intent")
 public ResponseEntity<Map<String,Object>> gateIntent(@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.GateRequest request,@AuthenticationPrincipal Jwt j){
  return ok(time.gateIntent(actor(j),key(k),req(request)));
 }
 @PostMapping("/gate/punch")
 public ResponseEntity<Object> gatePunch(@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.GatePunch request,@AuthenticationPrincipal Jwt j){
  return out(time.gatePunch(actor(j),key(k),req(request)));
 }
 @GetMapping("/me/workday")
 public ResponseEntity<Map<String,Object>> myWorkday(@RequestParam(required=false) LocalDate date,@AuthenticationPrincipal Jwt j){
  return ok(time.myWorkday(actor(j),date));
 }
 @GetMapping("/me/leave") public ResponseEntity<Map<String,Object>> myLeave(@AuthenticationPrincipal Jwt j){return ok(time.myLeave(actor(j)));}
 @PostMapping("/me/leave-requests") public ResponseEntity<Object> myLeaveRequest(@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.SelfLeaveIn b,@AuthenticationPrincipal Jwt j){return out(time.requestMyLeave(actor(j),key(k),req(b)));}
 @PostMapping("/me/leave-requests/{id}/withdraw") public ResponseEntity<Object> withdrawMyLeave(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.SelfLeaveWithdrawIn b,@AuthenticationPrincipal Jwt j){return out(time.withdrawMyLeave(actor(j),key(k),id,req(b)));}
 @GetMapping("/shift-templates") public ResponseEntity<List<Map<String,Object>>> templates(@AuthenticationPrincipal Jwt j){return ok(time.templates(actor(j)));}
 @PostMapping("/shift-templates") public ResponseEntity<Object> template(@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.TemplateRequest b,@AuthenticationPrincipal Jwt j){return out(time.createTemplate(actor(j),key(k),req(b)));}
 @PostMapping("/coverage") public ResponseEntity<Object> coverage(@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.CoverageRequest b,@AuthenticationPrincipal Jwt j){return out(time.setCoverage(actor(j),key(k),req(b)));}
 @GetMapping("/rosters") public ResponseEntity<Map<String,Object>> rosters(@RequestParam(required=false)UUID departmentId,@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(time.listRosters(actor(j),departmentId,status,page,size));}
 @PostMapping("/rosters") public ResponseEntity<Object> roster(@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.RosterRequest b,@AuthenticationPrincipal Jwt j){return out(time.createRoster(actor(j),key(k),req(b)));}
 /** Reception "Team & roster": who is rostered in one unit (department code) on a date; own unit for any staff, any unit with m24:roster_read. */
 @GetMapping("/rosters/shifts") public ResponseEntity<Map<String,Object>> unitShifts(@RequestParam(required=false)String date,@RequestParam(required=false)String unit,@AuthenticationPrincipal Jwt j){return ok(time.unitShifts(actor(j),date,unit));}
 @GetMapping("/rosters/{id}") public ResponseEntity<Map<String,Object>> rosterGet(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(time.getRoster(actor(j),id));}
 @GetMapping("/rosters/{id}/check") public ResponseEntity<Map<String,Object>> rosterCheck(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(time.check(actor(j),id));}
 @PostMapping("/rosters/{id}/shifts") public ResponseEntity<Object> shift(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.ShiftRequest b,@AuthenticationPrincipal Jwt j){return out(time.addShift(actor(j),key(k),id,req(b)));}
 // Drawing 9 "Copy last week" on a draft roster.
 @PostMapping("/rosters/{id}/copy-last-week") public ResponseEntity<Object> rosterCopyWeek(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.Transition b,@AuthenticationPrincipal Jwt j){return out(time.copyLastWeek(actor(j),key(k),id,req(b).expectedVersion()));}
 @PostMapping("/shifts/{id}/remove") public ResponseEntity<Object> shiftRemove(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){return out(time.removeShift(actor(j),key(k),id));}
 @PostMapping("/shifts/{id}/overtime-authorization") public ResponseEntity<Object> overtime(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){return out(time.authorizeOvertime(actor(j),key(k),id));}
 @PostMapping("/rosters/{id}/submit") public ResponseEntity<Object> rosterSubmit(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.Transition b,@AuthenticationPrincipal Jwt j){return out(time.submit(actor(j),key(k),id,req(b)));}
 @PostMapping("/rosters/{id}/review") public ResponseEntity<Object> rosterReview(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.Decision b,@AuthenticationPrincipal Jwt j){return out(time.review(actor(j),key(k),id,req(b)));}
 /** Read-only shift-authority feed for downstream fail-closed consumers (e.g. operations-core WorkforceAdmission). Server clock only. */
 @GetMapping("/shift-authority") public ResponseEntity<Map<String,Object>> shiftAuthority(@RequestParam(defaultValue="60")int horizonMinutes,@AuthenticationPrincipal Jwt j){return ok(time.shiftAuthority(actor(j),horizonMinutes));}
 @PostMapping("/rosters/{id}/revise") public ResponseEntity<Object> rosterRevise(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.Transition b,@AuthenticationPrincipal Jwt j){return out(time.revise(actor(j),key(k),id,req(b)));}
 @GetMapping("/roster-swaps") public ResponseEntity<Map<String,Object>> swaps(@RequestParam(required=false)UUID staffId,@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(time.listSwaps(actor(j),staffId,status,page,size));}
 @PostMapping("/roster-swaps") public ResponseEntity<Object> swapRequest(@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.SwapRequest b,@AuthenticationPrincipal Jwt j){return out(time.requestSwap(actor(j),key(k),req(b)));}
 @PostMapping("/roster-swaps/{id}/decision") public ResponseEntity<Object> swapDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.Decision b,@AuthenticationPrincipal Jwt j){return out(time.decideSwap(actor(j),key(k),id,req(b)));}

 // ---- S04 attendance and leave
 @GetMapping("/attendance") public ResponseEntity<Map<String,Object>> attendance(@RequestParam(required=false)UUID staffId,@RequestParam(required=false)String status,
   @RequestParam(required=false)@DateTimeFormat(iso=DateTimeFormat.ISO.DATE)LocalDate from,@RequestParam(required=false)@DateTimeFormat(iso=DateTimeFormat.ISO.DATE)LocalDate to,
   @RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(time.listAttendance(actor(j),staffId,status,from,to,page,size));}
 @GetMapping("/staff-figures") public ResponseEntity<Map<String,Object>> staffFigures(@RequestParam(name="expiringWithinDays",required=false) Integer withinDays,@AuthenticationPrincipal Jwt j){return ok(time.staffFigures(actor(j),withinDays));}
 @GetMapping("/on-duty/now") public ResponseEntity<Map<String,Object>> onDutyNow(@AuthenticationPrincipal Jwt j){return ok(time.onDutyNow(actor(j)));}
 @GetMapping("/attendance/overlaps") public ResponseEntity<Map<String,Object>> attendanceOverlaps(@AuthenticationPrincipal Jwt j){return ok(time.attendanceOverlaps(actor(j)));}
 @PostMapping("/attendance") public ResponseEntity<Object> capture(@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.AttendanceRequest b,@AuthenticationPrincipal Jwt j){return out(time.capture(actor(j),key(k),req(b)));}
 @PostMapping("/attendance/import") public ResponseEntity<Object> attImport(@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.ImportRequest b,@AuthenticationPrincipal Jwt j){return out(time.importBatch(actor(j),key(k),req(b)));}
 @PostMapping("/attendance/{id}/dispute") public ResponseEntity<Object> dispute(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.DisputeRequest b,@AuthenticationPrincipal Jwt j){return out(time.dispute(actor(j),key(k),id,req(b)));}
 @PostMapping("/attendance/{id}/correction") public ResponseEntity<Object> correct(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.CorrectionRequest b,@AuthenticationPrincipal Jwt j){return out(time.correct(actor(j),key(k),id,req(b)));}
 @PostMapping("/attendance/{id}/decision") public ResponseEntity<Object> attDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.Decision b,@AuthenticationPrincipal Jwt j){return out(time.decideAttendance(actor(j),key(k),id,req(b)));}
 @GetMapping("/leave-requests") public ResponseEntity<Map<String,Object>> leaves(@RequestParam(required=false)UUID staffId,@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(time.listLeave(actor(j),staffId,status,page,size));}
 @PostMapping("/leave-requests") public ResponseEntity<Object> leave(@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.LeaveRequestIn b,@AuthenticationPrincipal Jwt j){return out(time.requestLeave(actor(j),key(k),req(b)));}
 @PostMapping("/leave-requests/{id}/end") public ResponseEntity<Object> leaveEnd(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.LeaveEndIn b,@AuthenticationPrincipal Jwt j){return out(time.endLeave(actor(j),key(k),id,req(b)));}
 @PostMapping("/leave-requests/{id}/decision") public ResponseEntity<Object> leaveDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.Decision b,@AuthenticationPrincipal Jwt j){return out(time.decideLeave(actor(j),key(k),id,req(b)));}
 @GetMapping("/leave-balances/{staffId}") public ResponseEntity<List<Map<String,Object>>> balances(@PathVariable UUID staffId,@AuthenticationPrincipal Jwt j){return ok(time.balances(actor(j),staffId));}
 @GetMapping("/leave-policy") public ResponseEntity<Map<String,Object>> policy(@AuthenticationPrincipal Jwt j){return ok(time.leaveTypesAndHolidays(actor(j)));}
 @PostMapping("/leave-types") public ResponseEntity<Object> leaveType(@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.LeaveTypeRequest b,@AuthenticationPrincipal Jwt j){return out(time.createLeaveType(actor(j),key(k),req(b)));}
 @PostMapping("/holidays") public ResponseEntity<Object> holiday(@RequestHeader(value=K,required=false)String k,@RequestBody TimeService.HolidayRequest b,@AuthenticationPrincipal Jwt j){return out(time.addHoliday(actor(j),key(k),req(b)));}

 // ---- S05 payroll preparation / S06 approval and payment reconciliation
 @GetMapping("/rule-sets") public ResponseEntity<List<Map<String,Object>>> ruleSets(@AuthenticationPrincipal Jwt j){return ok(payroll.listRuleSets(actor(j)));}
 @PostMapping("/rule-sets") public ResponseEntity<Object> ruleSet(@RequestHeader(value=K,required=false)String k,@RequestBody PayrollService.RuleSetRequest b,@AuthenticationPrincipal Jwt j){return out(payroll.createRuleSet(actor(j),key(k),req(b)));}
 @PostMapping("/rule-sets/{id}/decision") public ResponseEntity<Object> ruleDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayrollService.Decision b,@AuthenticationPrincipal Jwt j){return out(payroll.decideRuleSet(actor(j),key(k),id,req(b)));}
 @GetMapping("/periods") public ResponseEntity<Map<String,Object>> periods(@AuthenticationPrincipal Jwt j){return ok(payroll.listPeriods(actor(j)));}
 @PostMapping("/periods") public ResponseEntity<Object> period(@RequestHeader(value=K,required=false)String k,@RequestBody PayrollService.PeriodRequest b,@AuthenticationPrincipal Jwt j){return out(payroll.createPeriod(actor(j),key(k),req(b)));}
 @PostMapping("/periods/{id}/runs") public ResponseEntity<Object> calculate(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){return out(payroll.calculate(actor(j),key(k),id));}
 @GetMapping("/periods/{id}/adjustments") public ResponseEntity<Map<String,Object>> adjustments(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(payroll.listAdjustments(actor(j),id));}
 @PostMapping("/adjustments") public ResponseEntity<Object> adjustment(@RequestHeader(value=K,required=false)String k,@RequestBody PayrollService.AdjustmentRequest b,@AuthenticationPrincipal Jwt j){return out(payroll.requestAdjustment(actor(j),key(k),req(b)));}
 @PostMapping("/adjustments/{id}/decision") public ResponseEntity<Object> adjDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayrollService.Decision b,@AuthenticationPrincipal Jwt j){return out(payroll.decideAdjustment(actor(j),key(k),id,req(b)));}
 /** Ends an approved repeating allowance before its last month (V1592). */
 @PostMapping("/adjustments/{id}/stop") public ResponseEntity<Object> allowanceStop(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayrollService.StopRequest b,@AuthenticationPrincipal Jwt j){return out(payroll.stopAllowance(actor(j),key(k),id,req(b)));}
 /** The figures of a month without keeping them. */
 @GetMapping("/periods/{id}/preview") public ResponseEntity<Map<String,Object>> payPreview(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(payroll.preview(actor(j),id));}
 @GetMapping("/runs") public ResponseEntity<Map<String,Object>> runs(@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(payroll.listRuns(actor(j),status,page,size));}
 @GetMapping("/runs/{id}") public ResponseEntity<Map<String,Object>> run(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(payroll.getRun(actor(j),id));}
 @PostMapping("/runs/{id}/submit") public ResponseEntity<Object> runSubmit(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayrollService.Transition b,@AuthenticationPrincipal Jwt j){return out(payroll.submit(actor(j),key(k),id,req(b)));}
 @PostMapping("/runs/{id}/check") public ResponseEntity<Object> runCheck(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayrollService.Transition b,@AuthenticationPrincipal Jwt j){return out(payroll.check(actor(j),key(k),id,req(b)));}
 @PostMapping("/runs/{id}/decision") public ResponseEntity<Object> runDecision(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayrollService.Decision b,@AuthenticationPrincipal Jwt j){return out(payroll.decide(actor(j),key(k),id,req(b)));}
 @PostMapping("/runs/{id}/held-pay/approval") public ResponseEntity<Object> heldPayApproval(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayrollService.Transition b,@AuthenticationPrincipal Jwt j){return out(payroll.approveHeldPay(actor(j),key(k),id,req(b)));}
 @PostMapping("/runs/{id}/reversal") public ResponseEntity<Object> reversal(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayrollService.ReverseRequest b,@AuthenticationPrincipal Jwt j){return out(payroll.reverse(actor(j),key(k),id,req(b)));}
 @PostMapping("/runs/{id}/export") public ResponseEntity<Object> export(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@AuthenticationPrincipal Jwt j){return out(payroll.exportRun(actor(j),key(k),id));}
 @PostMapping("/runs/{id}/payments") public ResponseEntity<Object> instruct(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayrollService.Transition b,@AuthenticationPrincipal Jwt j){return out(payroll.instruct(actor(j),key(k),id,req(b)));}
 @GetMapping("/payments") public ResponseEntity<Map<String,Object>> paymentList(@RequestParam(required=false)String status,@AuthenticationPrincipal Jwt j){return ok(payroll.listPayments(actor(j),status));}
 @GetMapping("/runs/{id}/payments") public ResponseEntity<Map<String,Object>> payments(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(payroll.listInstructions(actor(j),id));}
 @PostMapping("/payments/{id}/confirmation") public ResponseEntity<Object> confirm(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayrollService.Confirmation b,@AuthenticationPrincipal Jwt j){return out(payroll.confirm(actor(j),key(k),id,req(b)));}
 @GetMapping("/runs/{id}/reconciliation") public ResponseEntity<Map<String,Object>> reconciliation(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(payroll.getReconciliation(actor(j),id));}
 @PostMapping("/runs/{id}/reconcile") public ResponseEntity<Object> reconcile(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayrollService.Transition b,@AuthenticationPrincipal Jwt j){return out(payroll.reconcile(actor(j),key(k),id,req(b)));}

 // ---- read-only lists for the HR screens: permission-checked, facility scoped by RLS, no writes
 @GetMapping("/contracts") public ResponseEntity<Map<String,Object>> contracts(@RequestParam(required=false)UUID staffId,@RequestParam(required=false)String status,@RequestParam(required=false)Integer expiringWithinDays,
   @RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(staff.listContracts(actor(j),staffId,status,expiringWithinDays,page,size));}
 @GetMapping("/credentials") public ResponseEntity<Map<String,Object>> credentials(@RequestParam(required=false)UUID staffId,@RequestParam(required=false)String kind,@RequestParam(required=false)String status,
   @RequestParam(required=false)Integer expiringWithinDays,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(staff.listCredentials(actor(j),staffId,kind,status,expiringWithinDays,page,size));}
 @GetMapping("/badges") public ResponseEntity<Map<String,Object>> badges(@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(staff.listBadges(actor(j),status,page,size));}
 @PostMapping("/staff/{id}/account-link") public ResponseEntity<Object> requestLinkFor(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody ProfileService.LinkForRequest b,@AuthenticationPrincipal Jwt j){return out(profile.requestLinkFor(actor(j),key(k),id,req(b)));}
 @GetMapping("/staff/{id}/account-link") public ResponseEntity<Map<String,Object>> accountLink(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(staff.accountLink(actor(j),id));}
 @GetMapping("/roster-revisions") public ResponseEntity<Map<String,Object>> rosterRevisions(@RequestParam(required=false)UUID departmentId,@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(time.listRosterRevisions(actor(j),departmentId,status,page,size));}
 @GetMapping("/attendance/imports") public ResponseEntity<Map<String,Object>> attendanceImports(@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(time.listAttendanceImports(actor(j),page,size));}
 @GetMapping("/overtime") public ResponseEntity<Map<String,Object>> overtimeList(@RequestParam(required=false)UUID staffId,@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(time.listOvertime(actor(j),staffId,status,page,size));}

 // ---- visitor gate passes: reception issues, the gate attendant looks up and checks in/out by the pass code
 @PostMapping("/visitors/passes") public ResponseEntity<Object> issueVisitorPass(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody VisitorService.IssueRequest b,@AuthenticationPrincipal Jwt j){return out(visitors.issuePass(actor(j),key(k),req(b)));}
 @GetMapping("/visitors/passes/{code}") public ResponseEntity<Map<String,Object>> findVisitorPass(@PathVariable String code,@AuthenticationPrincipal Jwt j){return ok(visitors.findPass(actor(j),code));}
 @PostMapping("/visitors/passes/{code}/check-in") public ResponseEntity<Object> checkInVisitor(@PathVariable String code,@RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt j){return out(visitors.checkIn(actor(j),key(k),code));}
 @PostMapping("/visitors/passes/{code}/check-out") public ResponseEntity<Object> checkOutVisitor(@PathVariable String code,@RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt j){return out(visitors.checkOut(actor(j),key(k),code));}
 @PostMapping("/visitors/passes/{id}/revoke") public ResponseEntity<Object> revokeVisitorPass(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody VisitorService.RevokeRequest b,@AuthenticationPrincipal Jwt j){return out(visitors.revokePass(actor(j),key(k),id,req(b)));}
 @GetMapping("/visitors/passes") public ResponseEntity<Map<String,Object>> visitorPasses(@AuthenticationPrincipal Jwt j){return ok(visitors.openPasses(actor(j)));}
 @GetMapping("/visitors/on-site") public ResponseEntity<Map<String,Object>> visitorsOnSite(@AuthenticationPrincipal Jwt j){return ok(visitors.onSite(actor(j)));}
 @GetMapping("/visitors/blocked") public ResponseEntity<Map<String,Object>> blockedVisitors(@AuthenticationPrincipal Jwt j){return ok(visitors.listBlocked(actor(j)));}
 @PostMapping("/visitors/blocked") public ResponseEntity<Object> blockVisitor(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody VisitorService.BlockRequest b,@AuthenticationPrincipal Jwt j){return out(visitors.block(actor(j),key(k),req(b)));}
 @PostMapping("/visitors/blocked/{id}/remove") public ResponseEntity<Object> unblockVisitor(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt j){return out(visitors.unblock(actor(j),key(k),id));}
 // ---- the employee's own approved payslips (11-payroll "My payslips")
 @GetMapping("/me/payslips") public ResponseEntity<Map<String,Object>> myPayslips(@AuthenticationPrincipal Jwt j){return ok(payroll.myPayslips(actor(j)));}
 // ---- V510 staff records register: drawn lists without a table of their own, and staff-file entries
 @org.springframework.beans.factory.annotation.Autowired private StaffRecordService records;
 @GetMapping("/staff-records") public ResponseEntity<Map<String,Object>> staffRecords(@RequestParam(required=false)String kind,@RequestParam(required=false)UUID staffId,@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(records.list(actor(j),kind,staffId,status,page,size));}
 @PostMapping("/staff-records") public ResponseEntity<Object> staffRecordCreate(@RequestHeader(value=K,required=false)String k,@RequestBody StaffRecordService.RecordRequest b,@AuthenticationPrincipal Jwt j){return out(records.create(actor(j),key(k),req(b)));}
 @PostMapping("/staff-records/{id}/steps") public ResponseEntity<Object> staffRecordStep(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffRecordService.StepRequest b,@AuthenticationPrincipal Jwt j){return out(records.step(actor(j),key(k),id,req(b)));}
 @PostMapping("/me/staff-records/{id}/steps") public ResponseEntity<Object> myStaffRecordStep(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody StaffRecordService.StepRequest b,@AuthenticationPrincipal Jwt j){return out(records.stepMine(actor(j),key(k),id,req(b)));}
 @GetMapping("/staff-records/{id}") public ResponseEntity<Map<String,Object>> staffRecordGet(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(records.get(actor(j),id));}
 @GetMapping("/staff-records/fitness") public ResponseEntity<Map<String,Object>> staffFitness(@RequestParam(required=false)UUID staffId,@AuthenticationPrincipal Jwt j){return ok(records.fitness(actor(j),staffId));}
 // ---- V520-V522 payroll registers: bank file layouts, payment method per person and per instruction, salary grades and steps
 @org.springframework.beans.factory.annotation.Autowired private PayRegisters registers;
 @GetMapping("/bank-layouts") public ResponseEntity<Map<String,Object>> bankLayouts(@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(registers.listLayouts(actor(j),status,page,size));}
 @GetMapping("/bank-layouts/{id}") public ResponseEntity<Map<String,Object>> bankLayout(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(registers.getLayout(actor(j),id));}
 @PostMapping("/bank-layouts") public ResponseEntity<Object> bankLayoutPropose(@RequestHeader(value=K,required=false)String k,@RequestBody PayRegisters.LayoutRequest b,@AuthenticationPrincipal Jwt j){return out(registers.proposeLayout(actor(j),key(k),req(b)));}
 @PostMapping("/bank-layouts/{id}/decision") public ResponseEntity<Object> bankLayoutDecide(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayRegisters.Decision b,@AuthenticationPrincipal Jwt j){return out(registers.decideLayout(actor(j),key(k),id,req(b)));}
 @PostMapping("/bank-layouts/{id}/retire") public ResponseEntity<Object> bankLayoutRetire(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayRegisters.RetireRequest b,@AuthenticationPrincipal Jwt j){return out(registers.retireLayout(actor(j),key(k),id,req(b)));}
 @PostMapping("/staff/{id}/payment-method") public ResponseEntity<Object> paymentMethod(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayRegisters.MethodRequest b,@AuthenticationPrincipal Jwt j){return out(registers.requestMethod(actor(j),key(k),id,req(b)));}
 @GetMapping("/payment-methods") public ResponseEntity<Map<String,Object>> paymentMethods(@AuthenticationPrincipal Jwt j){return ok(registers.listMethods(actor(j)));}
 @GetMapping("/runs/{id}/payment-methods") public ResponseEntity<Map<String,Object>> runPaymentMethods(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(registers.runMethods(actor(j),id));}
 @GetMapping("/pay-grades") public ResponseEntity<Map<String,Object>> payGrades(@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(registers.listGrades(actor(j),status,page,size));}
 @GetMapping("/pay-grades/{id}") public ResponseEntity<Map<String,Object>> payGrade(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(registers.getGrade(actor(j),id));}
 @PostMapping("/pay-grades") public ResponseEntity<Object> payGradePropose(@RequestHeader(value=K,required=false)String k,@RequestBody PayRegisters.GradeRequest b,@AuthenticationPrincipal Jwt j){return out(registers.proposeGrade(actor(j),key(k),req(b)));}
 @PostMapping("/pay-grades/{id}/changes") public ResponseEntity<Object> payGradeChange(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayRegisters.GradeChange b,@AuthenticationPrincipal Jwt j){return out(registers.proposeGradeChange(actor(j),key(k),id,req(b)));}
 @PostMapping("/pay-grades/{id}/decision") public ResponseEntity<Object> payGradeDecide(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayRegisters.Decision b,@AuthenticationPrincipal Jwt j){return out(registers.decideGrade(actor(j),key(k),id,req(b)));}
// ---- V737 a person's grade and step (maker-checker; nobody proposes or approves their own)
 @GetMapping("/staff/{id}/grade-assignments") public ResponseEntity<Map<String,Object>> gradeAssignments(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(registers.gradeAssignments(actor(j),id));}
 @PostMapping("/staff/{id}/grade-assignments") public ResponseEntity<Object> gradeAssignmentPropose(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayRegisters.GradeAssignmentRequest b,@AuthenticationPrincipal Jwt j){return out(registers.proposeGradeAssignment(actor(j),key(k),id,req(b)));}
 @PostMapping("/grade-assignments/{id}/decision") public ResponseEntity<Object> gradeAssignmentDecide(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayRegisters.Decision b,@AuthenticationPrincipal Jwt j){return out(registers.decideGradeAssignment(actor(j),key(k),id,req(b)));}
 // ---- payroll registers (V525-V529): advances and court deductions, part-month pay, final settlement, pay questions
 @org.springframework.beans.factory.annotation.Autowired private PayRegisterService payRegisters;
 @GetMapping("/advances") public ResponseEntity<Map<String,Object>> advances(@RequestParam(required=false)UUID staffId,@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(payRegisters.listAdvances(actor(j),staffId,status,page,size));}
 @GetMapping("/advances/{id}") public ResponseEntity<Map<String,Object>> advanceGet(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(payRegisters.getAdvance(actor(j),id));}
 @PostMapping("/advances") public ResponseEntity<Object> advanceRequest(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody PayRegisterService.AdvanceRequest b,@AuthenticationPrincipal Jwt j){return out(payRegisters.requestAdvance(actor(j),key(k),req(b)));}
 @PostMapping("/me/advances") public ResponseEntity<Object> myAdvanceRequest(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody PayRegisterService.MyAdvanceRequest b,@AuthenticationPrincipal Jwt j){return out(payRegisters.requestMyAdvance(actor(j),key(k),req(b)));}
 @PostMapping("/advances/{id}/decision") public ResponseEntity<Object> advanceDecision(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody PayRegisterService.RegisterDecision b,@AuthenticationPrincipal Jwt j){return out(payRegisters.decideAdvance(actor(j),key(k),id,req(b)));}
 @PostMapping("/advances/{id}/stop") public ResponseEntity<Object> advanceStop(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody PayRegisterService.StopRequest b,@AuthenticationPrincipal Jwt j){return out(payRegisters.stopAdvance(actor(j),key(k),id,req(b)));}
 @PostMapping("/advances/{id}/pay-out") public ResponseEntity<Object> advancePayOut(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayRegisterService.PayOutRequest b,@AuthenticationPrincipal Jwt j){return out(payRegisters.payOutAdvance(actor(j),key(k),id,req(b)));}
 @PostMapping("/advances/{id}/repayments") public ResponseEntity<Object> advanceRepayment(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody PayRegisterService.RepaymentRequest b,@AuthenticationPrincipal Jwt j){return out(payRegisters.recordRepayment(actor(j),key(k),id,req(b)));}
 @GetMapping("/part-month-pay") public ResponseEntity<Map<String,Object>> partMonthList(@RequestParam(required=false)UUID staffId,@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(payRegisters.listPartMonth(actor(j),staffId,status,page,size));}
 @GetMapping("/part-month-pay/{id}") public ResponseEntity<Map<String,Object>> partMonthGet(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(payRegisters.getPartMonth(actor(j),id));}
 @PostMapping("/part-month-pay") public ResponseEntity<Object> partMonthEnter(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody PayRegisterService.PartMonthRequest b,@AuthenticationPrincipal Jwt j){return out(payRegisters.enterPartMonth(actor(j),key(k),req(b)));}
 @PostMapping("/part-month-pay/{id}/check") public ResponseEntity<Object> partMonthCheck(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody PayRegisterService.RegisterDecision b,@AuthenticationPrincipal Jwt j){return out(payRegisters.checkPartMonth(actor(j),key(k),id,req(b)));}
 @GetMapping("/final-settlements") public ResponseEntity<Map<String,Object>> settlements(@RequestParam(required=false)UUID staffId,@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(payRegisters.listSettlements(actor(j),staffId,status,page,size));}
 @GetMapping("/final-settlements/{id}") public ResponseEntity<Map<String,Object>> settlementGet(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(payRegisters.getSettlement(actor(j),id));}
 @PostMapping("/final-settlements") public ResponseEntity<Object> settlementEnter(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody PayRegisterService.SettlementRequest b,@AuthenticationPrincipal Jwt j){return out(payRegisters.enterSettlement(actor(j),key(k),req(b)));}
 @PostMapping("/final-settlements/{id}/check") public ResponseEntity<Object> settlementCheck(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody PayRegisterService.RegisterDecision b,@AuthenticationPrincipal Jwt j){return out(payRegisters.checkSettlement(actor(j),key(k),id,req(b)));}
 @PostMapping("/final-settlements/{id}/payment") public ResponseEntity<Object> settlementPaid(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody PayRegisterService.SettlementPaidRequest b,@AuthenticationPrincipal Jwt j){return out(payRegisters.paySettlement(actor(j),key(k),id,req(b)));}
 @PostMapping("/final-settlements/{id}/decision") public ResponseEntity<Object> settlementDecision(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody PayRegisterService.RegisterDecision b,@AuthenticationPrincipal Jwt j){return out(payRegisters.approveSettlement(actor(j),key(k),id,req(b)));}
 @GetMapping("/pay-questions") public ResponseEntity<Map<String,Object>> payQuestions(@RequestParam(required=false)UUID staffId,@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="25")int size,@AuthenticationPrincipal Jwt j){return ok(payRegisters.listQuestions(actor(j),staffId,status,page,size));}
 @GetMapping("/pay-questions/{id}") public ResponseEntity<Map<String,Object>> payQuestionGet(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(payRegisters.getQuestion(actor(j),id));}
 @PostMapping("/pay-questions") public ResponseEntity<Object> payQuestionAsk(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody PayRegisterService.QuestionRequest b,@AuthenticationPrincipal Jwt j){return out(payRegisters.askQuestion(actor(j),key(k),req(b)));}
 @PostMapping("/pay-questions/{id}/answer") public ResponseEntity<Object> payQuestionAnswer(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody PayRegisterService.AnswerRequest b,@AuthenticationPrincipal Jwt j){return out(payRegisters.answerQuestion(actor(j),key(k),id,req(b)));}
 // ---- drawing 11-payroll registers of V761: allowance types, overtime rates, statutory declarations, report figures
 @org.springframework.beans.factory.annotation.Autowired private PayCatalogService payCatalog;
 @GetMapping("/allowance-types") public ResponseEntity<Map<String,Object>> allowanceTypes(@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="50")int size,@AuthenticationPrincipal Jwt j){return ok(payCatalog.listAllowanceTypes(actor(j),status,page,size));}
 @GetMapping("/allowance-types/{id}") public ResponseEntity<Map<String,Object>> allowanceType(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(payCatalog.getAllowanceType(actor(j),id));}
 @PostMapping("/allowance-types") public ResponseEntity<Object> allowanceTypePropose(@RequestHeader(value=K,required=false)String k,@RequestBody PayCatalogService.AllowanceTypeRequest b,@AuthenticationPrincipal Jwt j){return out(payCatalog.proposeAllowanceType(actor(j),key(k),req(b)));}
 @PostMapping("/allowance-types/{id}/decision") public ResponseEntity<Object> allowanceTypeDecide(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayCatalogService.CatalogueDecision b,@AuthenticationPrincipal Jwt j){return out(payCatalog.decideAllowanceType(actor(j),key(k),id,req(b)));}
 @GetMapping("/overtime-rates") public ResponseEntity<Map<String,Object>> overtimeRates(@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="50")int size,@AuthenticationPrincipal Jwt j){return ok(payCatalog.listOvertimeRates(actor(j),status,page,size));}
 @GetMapping("/overtime-rates/{id}") public ResponseEntity<Map<String,Object>> overtimeRate(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(payCatalog.getOvertimeRate(actor(j),id));}
 @PostMapping("/overtime-rates") public ResponseEntity<Object> overtimeRatePropose(@RequestHeader(value=K,required=false)String k,@RequestBody PayCatalogService.OvertimeRateRequest b,@AuthenticationPrincipal Jwt j){return out(payCatalog.proposeOvertimeRate(actor(j),key(k),req(b)));}
 @PostMapping("/overtime-rates/{id}/decision") public ResponseEntity<Object> overtimeRateDecide(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayCatalogService.CatalogueDecision b,@AuthenticationPrincipal Jwt j){return out(payCatalog.decideOvertimeRate(actor(j),key(k),id,req(b)));}
 @GetMapping("/declarations") public ResponseEntity<Map<String,Object>> declarations(@RequestParam(required=false)String status,@RequestParam(defaultValue="0")int page,@RequestParam(defaultValue="50")int size,@AuthenticationPrincipal Jwt j){return ok(payCatalog.listDeclarations(actor(j),status,page,size));}
 @GetMapping("/declarations/{id}") public ResponseEntity<Map<String,Object>> declaration(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(payCatalog.getDeclaration(actor(j),id));}
 @PostMapping("/declarations") public ResponseEntity<Object> declarationPrepare(@RequestHeader(value=K,required=false)String k,@RequestBody PayCatalogService.DeclarationRequest b,@AuthenticationPrincipal Jwt j){return out(payCatalog.prepareDeclaration(actor(j),key(k),req(b)));}
 @PostMapping("/declarations/{id}/filing") public ResponseEntity<Object> declarationFile(@PathVariable UUID id,@RequestHeader(value=K,required=false)String k,@RequestBody PayCatalogService.FilingRequest b,@AuthenticationPrincipal Jwt j){return out(payCatalog.fileDeclaration(actor(j),key(k),id,req(b)));}
 @GetMapping("/runs/{id}/declaration-return") public ResponseEntity<Map<String,Object>> declarationReturn(@PathVariable UUID id,@RequestParam String kind,@AuthenticationPrincipal Jwt j){return ok(payCatalog.declarationReturn(actor(j),id,kind));}
 @GetMapping("/runs/{id}/journal") public ResponseEntity<Map<String,Object>> payJournal(@PathVariable UUID id,@AuthenticationPrincipal Jwt j){return ok(payCatalog.journal(actor(j),id));}
 @GetMapping("/payroll-reports/summary") public ResponseEntity<Map<String,Object>> payrollReportSummary(@RequestParam(defaultValue="6")int months,@AuthenticationPrincipal Jwt j){return ok(payCatalog.reportSummary(actor(j),months));}
}
