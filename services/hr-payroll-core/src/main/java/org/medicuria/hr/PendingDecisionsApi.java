package org.medicuria.hr;

import java.time.Clock;
import java.util.*;
import org.medicuria.hr.domain.Domain.Actor;
import org.medicuria.hr.domain.Domain.Perm;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * GET /api/v1/hr/pending-decisions (contracts/openapi/medicuria-m24-hr-v1.yaml): the HR items waiting for a decision the caller may make,
 * read by the operations approvals inbox ("Waiting for you") with the caller's own HR token. Read-only, no state change.
 * Filtered by the caller's own permissions (m24:leave_decide for leave, m24:payroll_approve for payroll runs) and never an item the
 * caller asked for, prepared or submitted (the same independence rules as TimeService.decideLeave and PayrollService.decide).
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

 List<Map<String,Object>> items(Actor a){
  if(!a.has(Perm.LEAVE_DECIDE)&&!a.has(Perm.PAYROLL_APPROVE))return List.of();
  return db.scoped(a,()->{
   List<Map<String,Object>> out=new ArrayList<>();
   if(a.has(Perm.LEAVE_DECIDE)){
    for(var r:db.jdbc.queryForList(
     "SELECT l.id,s.family_name AS who,t.code AS leave_type,l.from_date,l.to_date,l.days,l.created_at,l.version FROM medicuria_hr.leave_requests l "+
     "JOIN medicuria_hr.staff s ON s.id=l.staff_id JOIN medicuria_hr.leave_types t ON t.id=l.leave_type_id "+
     "WHERE l.status='SUBMITTED' AND l.requested_by<>? ORDER BY l.created_at,l.id LIMIT ?",a.id(),LIMIT)){
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("source","M24");m.put("kind","LEAVE");m.put("id",String.valueOf(r.get("id")));
     m.put("title",r.get("leave_type")+" "+r.get("from_date")+" – "+r.get("to_date"));
     m.put("who",r.get("who"));m.put("days",r.get("days"));m.put("since",r.get("created_at"));m.put("version",r.get("version"));
     m.put("decidePermission",Perm.LEAVE_DECIDE);
     out.add(m);
    }
   }
   if(a.has(Perm.PAYROLL_APPROVE)){
    for(var r:db.jdbc.queryForList(
     "SELECT r.id,r.run_no,r.period_id,r.submitted_at,r.version FROM medicuria_hr.payroll_runs r "+
     "WHERE r.status='SUBMITTED' AND r.prepared_by<>? AND (r.submitted_by IS NULL OR r.submitted_by<>?) ORDER BY r.submitted_at NULLS LAST,r.id LIMIT ?",
     a.id(),a.id(),LIMIT)){
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("source","M24");m.put("kind","PAYROLL_RUN");m.put("id",String.valueOf(r.get("id")));
     m.put("title","Payroll run "+r.get("run_no"));m.put("periodId",String.valueOf(r.get("period_id")));
     m.put("since",r.get("submitted_at"));m.put("version",r.get("version"));
     m.put("decidePermission",Perm.PAYROLL_APPROVE);
     out.add(m);
    }
   }
   return out;
  });
 }
}
