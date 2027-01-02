package org.medicuria.hr;

import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.*;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain.*;
import static org.medicuria.hr.Db.m;

/**
 * Staff self-service requests HR acts on (V1161, drawing 20 staff phone): "Report the card lost" and "Ask a correction" of a clock-in.
 * V1560 adds a resignation, a transfer, overtime and a new badge; a shift swap has its own address (POST /roster-swaps).
 * The member of staff files their own request (staff:self_profile); another person decides it: CARD_LOST and BADGE_NEW need m24:staff_manage,
 * ATTENDANCE_CORRECTION and OVERTIME m24:attendance_review, PAY_QUERY m24:payroll_prepare, RESIGNATION and TRANSFER m24:staff_approve;
 * m24:self_request_decide (hospital director) decides all. Payroll or the attendance office may enter overtime for somebody (enterOvertime). Nobody decides their own request (Java and the database CHECK). Every change runs in
 * Db.command: idempotency record, state change, audit event and outbox event in one transaction.
 */
@Component
public class SelfRequestService {
 private static final Set<String> KINDS=Set.of("CARD_LOST","ATTENDANCE_CORRECTION","PAY_QUERY","RESIGNATION","TRANSFER","OVERTIME","BADGE_NEW");
 /** One open request of these for each person (index of V1560). */
 private static final Set<String> ONE_OPEN=Set.of("RESIGNATION","TRANSFER","BADGE_NEW");
 private static final String COLS="id,staff_id,kind,work_date,clock_in,clock_out,reason,status,requested_at,decided_at,decision_note,version,pay_period,to_department_id,to_position_id";
 private final Db db;private final TimeService time;private final StaffService staff;private final LeavingService leaving;
 public SelfRequestService(Db db,TimeService time,StaffService staff,LeavingService leaving){this.db=db;this.time=time;this.staff=staff;this.leaving=leaving;}

 public record SelfRequestIn(String kind,String reason,LocalDate workDate,LocalTime clockIn,LocalTime clockOut,String payPeriod,UUID toDepartmentId,UUID toPositionId){}
 public record OvertimeIn(UUID staffId,LocalDate workDate,LocalTime clockIn,LocalTime clockOut,String reason){}
 public record SelfRequestDecision(long expectedVersion,boolean approve,String note){}

 /** V1461: a PAY_QUERY ("Ask HR about my pay") is answered by payroll staff. */
 private static String permFor(String kind){
  return switch(kind){case "CARD_LOST","BADGE_NEW"->Perm.STAFF_MANAGE;case "PAY_QUERY"->Perm.PAYROLL_PREPARE;default->Perm.ATTENDANCE_REVIEW;};
 }

 /** These two become a change of the staff file: the leaders the hospital picked decide them (setting staff_change_approvers), nobody else by another right. */
 private static final Set<String> STAFF_CHANGES=Set.of("RESIGNATION","TRANSFER");
 /** Inside the scope: the setting is read there. */
 private boolean decides(Actor a,String kind){
  return STAFF_CHANGES.contains(kind)?DecisionRules.decidesStaffChanges(db,a):a.has(Perm.SELF_REQUEST_DECIDE)||a.has(permFor(kind));
 }

 /** The person files a request about themselves. The staff record comes from the account, never from the request. */
 public Reply file(Actor a,UUID cmd,SelfRequestIn r){
  a.require(Perm.SELF_PROFILE);
  return db.command(a,cmd,"SELF_REQUEST",r,()->{
   if(r==null||r.kind()==null||!KINDS.contains(r.kind()))throw new Violation("invalid_kind");
   String reason=r.reason()==null?"":r.reason().strip();
   if(reason.length()<3||reason.length()>300)throw new Violation("reason_required");
   if("ATTENDANCE_CORRECTION".equals(r.kind())&&r.workDate()==null)throw new Violation("work_date_required");
   String period=r.payPeriod()==null||r.payPeriod().isBlank()?null:r.payPeriod().strip();
   if(period!=null&&(!"PAY_QUERY".equals(r.kind())||!period.matches("[0-9]{4}-(0[1-9]|1[0-2])")))throw new Violation("invalid_field",List.of("payPeriod"));
   if("PAY_QUERY".equals(r.kind())&&(r.workDate()!=null||r.clockIn()!=null||r.clockOut()!=null))throw new Violation("invalid_field",List.of("workDate"));
   if(!"TRANSFER".equals(r.kind())&&(r.toDepartmentId()!=null||r.toPositionId()!=null))throw new Violation("invalid_field",List.of("toPositionId"));
   UUID person=self().orElseThrow(()->new Violation("staff_record_not_linked"));
   check(r,person);
   return insert(a,cmd,person,r,reason,period);
  });
 }
 private Optional<UUID> self(){return db.rows("SELECT id FROM medicuria_hr.self_staff()").stream().findFirst().map(x->UUID.fromString(String.valueOf(x.get("id"))));}
 /** What the four kinds of V1560 need. The older kinds are checked by file(). */
 private void check(SelfRequestIn r,UUID person){
  if(!Set.of("RESIGNATION","TRANSFER","OVERTIME","BADGE_NEW").contains(r.kind()))return;
  if("BADGE_NEW".equals(r.kind())){if(r.workDate()!=null||r.clockIn()!=null||r.clockOut()!=null)throw new Violation("invalid_field",List.of("workDate"));}
  else if(r.workDate()==null)throw new Violation("work_date_required");
  LocalDate today=LocalDate.ofInstant(db.clock.instant(),db.zone());
  boolean overtime="OVERTIME".equals(r.kind());
  if(overtime){
   if(r.clockIn()==null||r.clockOut()==null||r.clockIn().equals(r.clockOut()))throw new Violation("invalid_field",List.of("clockOut"));
   if(r.workDate().isAfter(today))throw new Violation("invalid_field",List.of("workDate"));   // hours that were worked, never hours to come
  }else if(r.clockIn()!=null||r.clockOut()!=null)throw new Violation("invalid_field",List.of("clockIn"));
  if(!overtime&&r.workDate()!=null&&r.workDate().isBefore(today))throw new Violation("invalid_field",List.of("workDate"));
  // A confidential file is not visible here; its owner may still ask, and the approval checks the state again.
  var s=db.rows("SELECT status,position_id FROM medicuria_hr.staff WHERE id=?",person);
  if(!s.isEmpty()&&!"ACTIVE".equals(s.getFirst().get("status")))throw new Violation("invalid_transition");
  if("TRANSFER".equals(r.kind())){
   if(r.toDepartmentId()==null||r.toPositionId()==null||db.rows("SELECT 1 FROM medicuria_hr.positions p JOIN medicuria_hr.departments d ON d.id=p.department_id WHERE p.id=? AND d.id=? AND NOT d.closed",r.toPositionId(),r.toDepartmentId()).isEmpty()
    ||!s.isEmpty()&&r.toPositionId().equals(s.getFirst().get("positionId")))throw new Violation("invalid_transfer");
  }
  if(ONE_OPEN.contains(r.kind())&&!db.rows("SELECT 1 FROM medicuria_hr.staff_self_requests WHERE staff_id=? AND kind=? AND status='SUBMITTED'",person,r.kind()).isEmpty())throw new Violation("duplicate_record");
 }
 private Reply insert(Actor a,UUID cmd,UUID person,SelfRequestIn r,String reason,String period){
  UUID id=UUID.randomUUID();
  db.jdbc.update("INSERT INTO medicuria_hr.staff_self_requests(id,cell_id,facility_id,staff_id,kind,work_date,clock_in,clock_out,reason,requested_by,pay_period,to_department_id,to_position_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
   id,a.cell(),a.facility(),person,r.kind(),r.workDate(),r.clockIn(),r.clockOut(),reason,a.id(),period,r.toDepartmentId(),r.toPositionId());
  db.audit(a,cmd,"SELF_REQUEST",id,"FILE",null,"SUBMITTED",1,m("kind",r.kind()));
  // The director decides the other kinds too, so a request of the only person in Human Resources does not wait for nobody.
  if(STAFF_CHANGES.contains(r.kind()))DecisionRules.askForStaffChange(db,a,cmd,DecisionNotices.OWN.get(r.kind()),null,"/workforce/hr/work");
  else DecisionNotices.ask(db,a,cmd,DecisionNotices.OWN.get(r.kind()),null,"/workforce/hr/work",List.of("PAY_QUERY".equals(r.kind())?DecisionNotices.Job.PAYROLL:DecisionNotices.Job.HR));
  return new Reply(201,db.one("SELECT "+COLS+" FROM medicuria_hr.staff_self_requests WHERE id=?",id));
 }
 /** Payroll or the attendance office enters overtime a member of staff worked. Somebody else approves it, never the person who worked it. */
 public Reply enterOvertime(Actor a,UUID cmd,OvertimeIn r){
  if(!a.has(Perm.PAYROLL_PREPARE))a.require(Perm.ATTENDANCE_CAPTURE);
  return db.command(a,cmd,"OVERTIME_ENTER",r,()->{
   String reason=r.reason()==null?"":r.reason().strip();
   if(reason.length()<3||reason.length()>300)throw new Violation("reason_required");
   if(r.staffId()==null||db.rows("SELECT 1 FROM medicuria_hr.staff WHERE id=?",r.staffId()).isEmpty())throw new Violation("not_found");
   var in=new SelfRequestIn("OVERTIME",reason,r.workDate(),r.clockIn(),r.clockOut(),null,null,null);
   check(in,r.staffId());
   return insert(a,cmd,r.staffId(),in,reason,null);
  });
 }
 /** Overtime asked for or entered, newest first, with its answer: the overtime page of payroll. Same right as the overtime shifts of the roster. */
 public Map<String,Object> overtime(Actor a){
  a.require(Perm.ROSTER_READ);
  return db.scoped(a,()->m("items",db.rows("SELECT r.id,r.staff_id,s.staff_number,s.given_name,s.family_name,r.work_date,r.clock_in,r.clock_out,r.reason,r.status,r.decision_note,r.requested_at,r.version "+
   "FROM medicuria_hr.staff_self_requests r JOIN medicuria_hr.staff s ON s.id=r.staff_id WHERE r.kind='OVERTIME' ORDER BY r.work_date DESC,r.id LIMIT 200")));
 }
 /**
  * The lists the person picks from: departments with their posts, their own coming shifts, and the colleagues of their own department (names only)
  * who could take one. Nothing else about anybody.
  */
 public Map<String,Object> choices(Actor a){
  a.require(Perm.SELF_PROFILE);
  return db.scoped(a,()->{
   UUID person=self().orElse(null);
   if(person==null)return m("linked",false);
   return m("linked",true,"staffId",person,
    "departments",db.rows("SELECT id,name FROM medicuria_hr.departments WHERE NOT closed ORDER BY name"),
    "positions",db.rows("SELECT p.id,p.title,p.department_id FROM medicuria_hr.positions p JOIN medicuria_hr.departments d ON d.id=p.department_id WHERE NOT d.closed ORDER BY p.title,p.id"),
    "shifts",db.rows("SELECT s.id,s.starts_at,s.ends_at,t.code AS template_code FROM medicuria_hr.roster_shifts s JOIN medicuria_hr.rosters r ON r.id=s.roster_id JOIN medicuria_hr.shift_templates t ON t.id=s.template_id "+
     "WHERE s.staff_id=? AND r.status='PUBLISHED' AND s.starts_at>? ORDER BY s.starts_at LIMIT 100",person,java.sql.Timestamp.from(db.clock.instant())),
    "colleagues",db.rows("SELECT c.id,c.given_name,c.family_name FROM medicuria_hr.staff c JOIN medicuria_hr.staff me ON me.department_id=c.department_id WHERE me.id=? AND c.id<>me.id AND c.status='ACTIVE' ORDER BY c.family_name,c.given_name",person));
  });
 }
 /** The caller's own latest 50 requests. */
 public Map<String,Object> mine(Actor a){
  a.require(Perm.SELF_PROFILE);
  return db.scoped(a,()->{
   List<Map<String,Object>> own=db.rows("SELECT id FROM medicuria_hr.self_staff()");
   if(own.isEmpty())return m("linked",false,"items",List.of());
   return m("linked",true,"items",db.rows("SELECT "+COLS+" FROM medicuria_hr.staff_self_requests WHERE staff_id=? ORDER BY requested_at DESC LIMIT 50",
    UUID.fromString(String.valueOf(own.getFirst().get("id")))));
  });
 }
 /** HR worklist: open requests of the kinds the caller may decide. */
 public Map<String,Object> open(Actor a){
  return db.scoped(a,()->{
   List<String> kinds=KINDS.stream().filter(k->decides(a,k)).sorted().toList();
   if(kinds.isEmpty())throw new Violation("permission_denied");
   return m("items",db.rows("SELECT r.id,r.staff_id,s.staff_number,s.given_name,s.family_name,r.kind,r.work_date,r.clock_in,r.clock_out,r.reason,r.status,r.requested_at,r.version,r.pay_period,d.name AS to_department,p.title AS to_position,"+
   // the buttons appear only for somebody who may press them: never the asker, never the person it is about
   "(r.requested_by<>? AND s.user_ref IS DISTINCT FROM ?) AS can_decide "+
   "FROM medicuria_hr.staff_self_requests r JOIN medicuria_hr.staff s ON s.id=r.staff_id LEFT JOIN medicuria_hr.departments d ON d.id=r.to_department_id LEFT JOIN medicuria_hr.positions p ON p.id=r.to_position_id "+
   "WHERE r.status='SUBMITTED' AND r.kind=ANY(?::text[]) ORDER BY r.requested_at LIMIT 200",
   a.id(),a.id(),"{"+String.join(",",kinds)+"}"));
  });
 }
 /** Another person approves or refuses it. The right that is needed depends on the kind of request. A refusal needs a reason. */
 public Reply decide(Actor a,UUID cmd,UUID id,SelfRequestDecision d){
  return db.command(a,cmd,"SELF_REQUEST_DECIDE|"+id,d,()->{
   if(d==null)throw new Violation("malformed_request");
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.staff_self_requests WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   if(!decides(a,String.valueOf(x.get("kind"))))throw new Violation("permission_denied");
   if(((Number)x.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"SUBMITTED".equals(x.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(x.get("requestedBy")))throw new Violation("decider_must_be_independent");
   if(DepartmentService.isSelf(db,x.get("staffId")))throw new Violation("decider_is_subject");   // overtime somebody else entered for them
   if(!d.approve()&&(d.note()==null||d.note().isBlank()))throw new Violation("reason_required");
   if(d.approve())carryOut(a,cmd,x);
   String to=d.approve()?"APPROVED":"REJECTED";
   db.jdbc.update("UPDATE medicuria_hr.staff_self_requests SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE id=?",
    to,a.id(),d.note()==null?null:d.note().strip(),id);
   db.audit(a,cmd,"SELF_REQUEST",id,d.approve()?"APPROVE":"REJECT","SUBMITTED",to,d.expectedVersion()+1,m("kind",x.get("kind")));
   var file=db.rows("SELECT user_ref FROM medicuria_hr.staff WHERE id=?",x.get("staffId"));
   DecisionNotices.tell(db,a,cmd,DecisionNotices.OWN.get((String)x.get("kind")),d.approve(),"/workforce/my-profile",x.get("requestedBy"),file.isEmpty()?null:file.getFirst().get("userRef"));
   return new Reply(200,db.one("SELECT "+COLS+" FROM medicuria_hr.staff_self_requests WHERE id=?",id));
  });
 }
 /**
  * What an approval does, in the same transaction. A card reported lost stops working at once. Corrected times become an attendance record that
  * a second reviewer still approves before they are paid. Overtime becomes a record of its own that is
  * reviewed in the same way. A resignation opens the approved leaving case, a transfer the dated change. A pay question has nothing to carry out, and
  * a new badge is made at the staff file, because its code is shown only once, to whoever prints it.
  */
 private void carryOut(Actor a,UUID cmd,Map<String,Object> x){
  UUID person=(UUID)x.get("staffId");
  if("ATTENDANCE_CORRECTION".equals(x.get("kind")))time.captureOwnRequest(a,cmd,person,LocalDate.parse(String.valueOf(x.get("workDate"))),at(x.get("clockIn")),at(x.get("clockOut")),(String)x.get("reason"));
  if("OVERTIME".equals(x.get("kind")))time.captureOvertime(a,cmd,person,LocalDate.parse(String.valueOf(x.get("workDate"))),at(x.get("clockIn")),at(x.get("clockOut")),(String)x.get("reason"));
  if("RESIGNATION".equals(x.get("kind")))leaving.resign(a,cmd,x);
  if("TRANSFER".equals(x.get("kind")))staff.transferFromOwnRequest(a,cmd,x);
  if(!"CARD_LOST".equals(x.get("kind")))return;
  staff.revokeReportedBadge(a,cmd,person);
  for(Map<String,Object> c:db.rows("UPDATE medicuria_hr.staff_cards SET status='REVOKED',revoked_at=clock_timestamp(),revoked_by=? WHERE staff_id=? AND status='ACTIVE' RETURNING revision",a.id(),person))
   db.audit(a,cmd,"STAFF_CARD",person,"REVOKE","ACTIVE","REVOKED",((Number)c.get("revision")).longValue(),m("reportedLost",true));
 }
 private static LocalTime at(Object v){return v==null?null:LocalTime.parse(String.valueOf(v));}

 /** Routes, /api/v1/hr. Contract: contracts/openapi/medicuria-m24-hr-v1.yaml (me/requests, me/request-choices, self-requests, overtime/requests). */
 @RestController
 @RequestMapping("/api/v1/hr")
 public static class Routes {
  private final SelfRequestService svc;private final Clock clock;
  public Routes(SelfRequestService svc,Clock clock){this.svc=svc;this.clock=clock;}
  private Actor actor(Jwt j){return Platform.actorFrom(j,clock.instant());}
  private static UUID key(String h){
   if(h==null)throw new Violation("idempotency_key_required");
   try{return UUID.fromString(h);}catch(IllegalArgumentException e){throw new Violation("idempotency_key_required");}
  }
  private static ResponseEntity<Object> out(Reply r){return ResponseEntity.status(r.status()).header("Cache-Control","no-store").body(r.body());}
  private static <T> ResponseEntity<T> ok(T b){return ResponseEntity.ok().header("Cache-Control","no-store").body(b);}
  private static <T> T req(T b){if(b==null)throw new Violation("malformed_request");return b;}
  @PostMapping("/me/requests") public ResponseEntity<Object> file(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody SelfRequestIn b,@AuthenticationPrincipal Jwt j){return out(svc.file(actor(j),key(k),req(b)));}
  @GetMapping("/me/requests") public ResponseEntity<Map<String,Object>> mine(@AuthenticationPrincipal Jwt j){return ok(svc.mine(actor(j)));}
  @GetMapping("/me/request-choices") public ResponseEntity<Map<String,Object>> choices(@AuthenticationPrincipal Jwt j){return ok(svc.choices(actor(j)));}
  @GetMapping("/overtime/requests") public ResponseEntity<Map<String,Object>> overtime(@AuthenticationPrincipal Jwt j){return ok(svc.overtime(actor(j)));}
  @PostMapping("/overtime/requests") public ResponseEntity<Object> enterOvertime(@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody OvertimeIn b,@AuthenticationPrincipal Jwt j){return out(svc.enterOvertime(actor(j),key(k),req(b)));}
  @GetMapping("/self-requests") public ResponseEntity<Map<String,Object>> open(@AuthenticationPrincipal Jwt j){return ok(svc.open(actor(j)));}
  @PostMapping("/self-requests/{id}/decision") public ResponseEntity<Object> decide(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody SelfRequestDecision b,@AuthenticationPrincipal Jwt j){return out(svc.decide(actor(j),key(k),id,req(b)));}
 }
}
