package org.medicuria.hr;

import java.time.Clock;
import java.util.*;
import org.medicuria.hr.domain.Domain.Actor;
import org.medicuria.hr.domain.Domain.Perm;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * GET /api/v1/hr/pending-decisions (contracts/openapi/medicuria-m24-hr-v1.yaml): the HR items waiting for a decision the caller may make,
 * read by the operations approvals inbox ("Waiting for you") with the caller's own HR token. Read-only, no state change.
 * Filtered by the caller's own permissions (m24:leave_decide for leave, m24:payroll_approve for payroll runs) and never an item the
 * caller asked for, prepared or submitted (the same independence rules as TimeService.decideLeave and PayrollService.decide).
 * The pay of an approver, held out of the run that person approved (V1546), waits here for every other approver, never for its owner.
 * A caller with neither permission gets an empty list, not an error, so the combined inbox still answers.
 */
@RestController
public class PendingDecisionsApi {
 static final int LIMIT=100;
 private final Db db;private final Clock clock;
 public PendingDecisionsApi(Db db,Clock clock){this.db=db;this.clock=clock;}

 @GetMapping("/api/v1/hr/pending-decisions")
 public ResponseEntity<Map<String,Object>> pending(@AuthenticationPrincipal Jwt j){
  Actor a=Platform.actorFrom(j,clock.instant());
  return ResponseEntity.ok().header("Cache-Control","no-store").body(Map.of("items",items(a)));
 }

 /** Collects the waiting items the caller may decide, oldest first and at most LIMIT of each kind. The services check every rule again at the decision. */
 List<Map<String,Object>> items(Actor a){
  if(!a.has(Perm.LEAVE_DECIDE)&&!a.has(Perm.PAYROLL_APPROVE))return List.of();
  return db.scoped(a,()->{
   List<Map<String,Object>> out=new ArrayList<>();
   if(a.has(Perm.LEAVE_DECIDE)){
    for(var r:db.jdbc.queryForList(
     "SELECT l.id,l.requested_by,s.family_name AS who,t.code AS leave_type,l.from_date,l.to_date,l.days,l.created_at,l.version FROM medicuria_hr.leave_requests l "+
     "JOIN medicuria_hr.staff s ON s.id=l.staff_id JOIN medicuria_hr.leave_types t ON t.id=l.leave_type_id "+
     "WHERE l.status='SUBMITTED' AND l.requested_by<>? ORDER BY l.created_at,l.id LIMIT ?",a.id(),LIMIT)){
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("source","M24");m.put("kind","LEAVE");m.put("id",String.valueOf(r.get("id")));
     m.put("title",r.get("leave_type")+" "+r.get("from_date")+" – "+r.get("to_date"));
     m.put("who",r.get("who"));m.put("requestedBy",String.valueOf(r.get("requested_by")));m.put("days",r.get("days"));m.put("since",r.get("created_at"));m.put("version",r.get("version"));
     m.put("decidePermission",Perm.LEAVE_DECIDE);
     out.add(m);
    }
   }
   if(a.has(Perm.PAYROLL_APPROVE)){
    for(var r:db.jdbc.queryForList(
     "SELECT r.id,r.run_no,r.period_id,r.submitted_at,r.version,r.prepared_by FROM medicuria_hr.payroll_runs r "+
     "WHERE r.status='SUBMITTED' AND r.prepared_by<>? AND (r.submitted_by IS NULL OR r.submitted_by<>?) ORDER BY r.submitted_at NULLS LAST,r.id LIMIT ?",
     a.id(),a.id(),LIMIT)){
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("source","M24");m.put("kind","PAYROLL_RUN");m.put("id",String.valueOf(r.get("id")));
     m.put("title","Payroll run "+r.get("run_no"));m.put("requestedBy",String.valueOf(r.get("prepared_by")));m.put("periodId",String.valueOf(r.get("period_id")));
     m.put("since",r.get("submitted_at"));m.put("version",r.get("version"));
     m.put("decidePermission",Perm.PAYROLL_APPROVE);
     out.add(m);
    }
    // Same people as PayrollService.approveHeldPay. The title names the run, not the person: the file may be confidential.
    for(var r:db.jdbc.queryForList(
     "SELECT r.id,r.run_no,r.period_id,r.approved_by,r.approved_at,r.version FROM medicuria_hr.payroll_runs r "+
     "WHERE r.status='APPROVED' AND r.held_staff_id IS NOT NULL AND r.held_approved_by IS NULL AND r.approved_by<>? AND r.prepared_by<>? "+
     "AND (r.submitted_by IS NULL OR r.submitted_by<>?) AND NOT medicuria_hr.leaving_is_own(r.held_staff_id) ORDER BY r.approved_at,r.id LIMIT ?",
     a.id(),a.id(),a.id(),LIMIT)){
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("source","M24");m.put("kind","PAYROLL_HELD_PAY");m.put("id",String.valueOf(r.get("id")));
     m.put("title","Held pay "+r.get("run_no"));m.put("requestedBy",String.valueOf(r.get("approved_by")));m.put("periodId",String.valueOf(r.get("period_id")));
     m.put("since",r.get("approved_at"));m.put("version",r.get("version"));
     m.put("decidePermission",Perm.PAYROLL_APPROVE);
     out.add(m);
    }
   }
   return out;
  });
 }

 /**
  * GET /api/v1/hr/decisions/mine?from&to: the HR decisions the caller made in [from,to) (leave decided, payroll runs approved or
  * rejected), for the director's register of decisions. Read-only; only the caller's own decisions, so no extra permission is needed.
  */
 @GetMapping("/api/v1/hr/decisions/mine")
 public ResponseEntity<Map<String,Object>> mine(@RequestParam java.time.Instant from,@RequestParam java.time.Instant to,@AuthenticationPrincipal Jwt j){
  Actor a=Platform.actorFrom(j,clock.instant());
  if(!to.isAfter(from))return ResponseEntity.badRequest().body(Map.of("error","invalid_range"));
  java.sql.Timestamp f=java.sql.Timestamp.from(from),t=java.sql.Timestamp.from(to);
  List<Map<String,Object>> out=db.scoped(a,()->{
   List<Map<String,Object>> l=new ArrayList<>();
   for(var r:db.jdbc.queryForList("SELECT l.id,t.code AS leave_type,l.from_date,l.to_date,l.status,l.decided_at FROM medicuria_hr.leave_requests l JOIN medicuria_hr.leave_types t ON t.id=l.leave_type_id "+
     "WHERE l.decided_by=? AND l.decided_at>=? AND l.decided_at<? ORDER BY l.decided_at LIMIT 500",a.id(),f,t))
    l.add(row("LEAVE",r.get("id"),r.get("leave_type")+" "+r.get("from_date")+" – "+r.get("to_date"),r.get("status"),r.get("decided_at")));
   for(var r:db.jdbc.queryForList("SELECT r.id,r.run_no,r.status,r.approved_at FROM medicuria_hr.payroll_runs r WHERE r.approved_by=? AND r.approved_at>=? AND r.approved_at<? ORDER BY r.approved_at LIMIT 500",a.id(),f,t))
    l.add(row("PAYROLL_RUN",r.get("id"),"Payroll run "+r.get("run_no"),"REJECTED".equals(r.get("status"))?"REJECTED":"APPROVED",r.get("approved_at")));
   for(var r:db.jdbc.queryForList("SELECT r.id,r.run_no,r.held_approved_at FROM medicuria_hr.payroll_runs r WHERE r.held_approved_by=? AND r.held_approved_at>=? AND r.held_approved_at<? ORDER BY r.held_approved_at LIMIT 500",a.id(),f,t))
    l.add(row("PAYROLL_HELD_PAY",r.get("id"),"Held pay "+r.get("run_no"),"APPROVED",r.get("held_approved_at")));
   return l;
  });
  return ResponseEntity.ok().header("Cache-Control","no-store").body(Map.of("items",out));
 }
 private static Map<String,Object> row(String kind,Object id,String title,Object decision,Object at){
  Map<String,Object> m=new LinkedHashMap<>();m.put("source","M24");m.put("kind",kind);m.put("id",String.valueOf(id));m.put("title",title);
  m.put("decision",String.valueOf(decision));m.put("decidedAt",String.valueOf(at));return m;
 }
}
