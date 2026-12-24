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
 * The member of staff files their own request (staff:self_profile); another person decides it: CARD_LOST needs m24:staff_manage,
 * ATTENDANCE_CORRECTION needs m24:attendance_review. Nobody decides their own request (Java and the database CHECK). Every change runs in
 * Db.command: idempotency record, state change, audit event and outbox event in one transaction.
 */
@Component
public class SelfRequestService {
 private static final Set<String> KINDS=Set.of("CARD_LOST","ATTENDANCE_CORRECTION","PAY_QUERY");
 private static final String COLS="id,staff_id,kind,work_date,clock_in,clock_out,reason,status,requested_at,decided_at,decision_note,version,pay_period";
 private final Db db;private final TimeService time;private final StaffService staff;
 public SelfRequestService(Db db,TimeService time,StaffService staff){this.db=db;this.time=time;this.staff=staff;}

 public record SelfRequestIn(String kind,String reason,LocalDate workDate,LocalTime clockIn,LocalTime clockOut,String payPeriod){}
 public record SelfRequestDecision(long expectedVersion,boolean approve,String note){}

 /** V1461: a PAY_QUERY ("Ask HR about my pay") is answered by payroll staff. */
 private static String permFor(String kind){return "CARD_LOST".equals(kind)?Perm.STAFF_MANAGE:"PAY_QUERY".equals(kind)?Perm.PAYROLL_PREPARE:Perm.ATTENDANCE_REVIEW;}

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
   List<Map<String,Object>> own=db.rows("SELECT id FROM medicuria_hr.self_staff()");
   if(own.isEmpty())throw new Violation("staff_record_not_linked");
   UUID staff=UUID.fromString(String.valueOf(own.getFirst().get("id")));
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.staff_self_requests(id,cell_id,facility_id,staff_id,kind,work_date,clock_in,clock_out,reason,requested_by,pay_period) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),staff,r.kind(),r.workDate(),r.clockIn(),r.clockOut(),reason,a.id(),period);
   db.audit(a,cmd,"SELF_REQUEST",id,"FILE",null,"SUBMITTED",1,m("kind",r.kind()));
   return new Reply(201,db.one("SELECT "+COLS+" FROM medicuria_hr.staff_self_requests WHERE id=?",id));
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
  List<String> kinds=KINDS.stream().filter(k->a.grants().contains(permFor(k))).sorted().toList();
  if(kinds.isEmpty())throw new Violation("permission_denied");
  return db.scoped(a,()->m("items",db.rows("SELECT r.id,r.staff_id,s.staff_number,s.given_name,s.family_name,r.kind,r.work_date,r.clock_in,r.clock_out,r.reason,r.status,r.requested_at,r.version,r.pay_period "+
   "FROM medicuria_hr.staff_self_requests r JOIN medicuria_hr.staff s ON s.id=r.staff_id WHERE r.status='SUBMITTED' AND r.kind=ANY(?::text[]) ORDER BY r.requested_at LIMIT 200",
   "{"+String.join(",",kinds)+"}")));
 }
 /** Another person approves or refuses it. The right that is needed depends on the kind of request. A refusal needs a reason. */
 public Reply decide(Actor a,UUID cmd,UUID id,SelfRequestDecision d){
  return db.command(a,cmd,"SELF_REQUEST_DECIDE|"+id,d,()->{
   if(d==null)throw new Violation("malformed_request");
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.staff_self_requests WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   a.require(permFor(String.valueOf(x.get("kind"))));
   if(((Number)x.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"SUBMITTED".equals(x.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(x.get("requestedBy")))throw new Violation("decider_must_be_independent");
   if(!d.approve()&&(d.note()==null||d.note().isBlank()))throw new Violation("reason_required");
   if(d.approve())carryOut(a,cmd,x);
   String to=d.approve()?"APPROVED":"REJECTED";
   db.jdbc.update("UPDATE medicuria_hr.staff_self_requests SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE id=?",
    to,a.id(),d.note()==null?null:d.note().strip(),id);
   db.audit(a,cmd,"SELF_REQUEST",id,d.approve()?"APPROVE":"REJECT","SUBMITTED",to,d.expectedVersion()+1,m("kind",x.get("kind")));
   return new Reply(200,db.one("SELECT "+COLS+" FROM medicuria_hr.staff_self_requests WHERE id=?",id));
  });
 }
 /**
  * What an approval does, in the same transaction. A card reported lost stops working at once. Corrected times become an attendance record that
  * a second reviewer still approves before they are paid. A pay question has nothing to carry out.
  */
 private void carryOut(Actor a,UUID cmd,Map<String,Object> x){
  UUID person=(UUID)x.get("staffId");
  if("ATTENDANCE_CORRECTION".equals(x.get("kind")))time.captureOwnRequest(a,cmd,person,LocalDate.parse(String.valueOf(x.get("workDate"))),at(x.get("clockIn")),at(x.get("clockOut")),(String)x.get("reason"));
  if(!"CARD_LOST".equals(x.get("kind")))return;
  if(!db.rows("SELECT 1 FROM medicuria_hr.staff_badges WHERE staff_id=? AND badge_hash IS NOT NULL",person).isEmpty())staff.revokeBadge(a,part(cmd,"badge"),person);
  for(Map<String,Object> c:db.rows("UPDATE medicuria_hr.staff_cards SET status='REVOKED',revoked_at=clock_timestamp(),revoked_by=? WHERE staff_id=? AND status='ACTIVE' RETURNING revision",a.id(),person))
   db.audit(a,cmd,"STAFF_CARD",person,"REVOKE","ACTIVE","REVOKED",((Number)c.get("revision")).longValue(),m("reportedLost",true));
 }
 private static LocalTime at(Object v){return v==null?null:LocalTime.parse(String.valueOf(v));}
 private static UUID part(UUID cmd,String name){return UUID.nameUUIDFromBytes((cmd+"|"+name).getBytes(java.nio.charset.StandardCharsets.UTF_8));}

 /** Routes, /api/v1/hr. Contract: contracts/openapi/medicuria-m24-hr-v1.yaml (me/requests, self-requests). */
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
  @GetMapping("/self-requests") public ResponseEntity<Map<String,Object>> open(@AuthenticationPrincipal Jwt j){return ok(svc.open(actor(j)));}
  @PostMapping("/self-requests/{id}/decision") public ResponseEntity<Object> decide(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@RequestBody SelfRequestDecision b,@AuthenticationPrincipal Jwt j){return out(svc.decide(actor(j),key(k),id,req(b)));}
 }
}
