package org.medicuria.hr;

import static org.medicuria.hr.Db.m;

import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain.*;

/**
 * Staff self-service (own record only): cancel my own pending leave request, my published roster shifts, my payslips.
 * The staff record is ALWAYS resolved from the token subject through medicuria_hr.self_staff(); no staff id is ever accepted,
 * so nobody can read or change another person's leave, shifts or pay. Payslips come only from APPROVED or RECONCILED runs.
 */
@Service
public class SelfService {
 /** Longest roster window one request may cover. */
 public static final int MAX_ROSTER_DAYS=31;
 /** Payroll run states in which a payslip is final and may be shown to the employee. */
 public static final List<String> FINAL_RUNS=List.of("APPROVED","RECONCILED");
 private final Db db;
 public SelfService(Db db){this.db=db;}

 public record CancelIn(long expectedVersion,String reason){}

 // ---------------------------------------------------------------- pure rules (unit tested without a database)
 /** Null when the window is acceptable, otherwise the problem code. */
 public static String rosterWindowProblem(LocalDate from,LocalDate to){
  if(from==null||to==null)return "invalid_window";
  if(to.isBefore(from))return "invalid_window";
  if(to.toEpochDay()-from.toEpochDay()+1>MAX_ROSTER_DAYS)return "window_too_long";
  return null;
 }
 /** Null when the person may cancel the request, otherwise the violation code. */
 public static String cancelProblem(UUID actor,Object requestedBy,Object status,long version,long expectedVersion){
  if(actor==null||!actor.toString().equals(String.valueOf(requestedBy)))return "permission_denied";
  if(version!=expectedVersion)return "stale_version";
  if(!"SUBMITTED".equals(status))return "invalid_transition";
  return null;
 }
 static String cleanReason(String reason){
  if(reason==null)return null;
  String r=reason.strip();
  if(r.isEmpty())return null;
  if(r.length()>300||r.chars().anyMatch(c->c<0x20))throw new Violation("invalid_reason");
  return r;
 }

 private UUID ownStaff(){
  List<Map<String,Object>> own=db.rows("SELECT id FROM medicuria_hr.self_staff()");
  if(own.size()!=1)throw new Violation("staff_record_not_linked");
  return UUID.fromString(String.valueOf(own.getFirst().get("id")));
 }

 // ---------------------------------------------------------------- (a) cancel my pending leave
 public Reply cancelMyLeave(Actor a,UUID cmd,UUID id,CancelIn r){
  a.require(Perm.SELF_PROFILE);
  if(r==null)throw new Violation("malformed_request");
  String reason=cleanReason(r.reason());
  return db.command(a,cmd,"LEAVE_CANCEL_SELF|"+id,r,()->{
   UUID staff=ownStaff();
   List<Map<String,Object>> rows=db.rows("SELECT id,staff_id,requested_by,status,version FROM medicuria_hr.leave_requests WHERE id=? AND staff_id=? FOR UPDATE",id,staff);
   if(rows.isEmpty())throw new Violation("not_found");   // another person's request is indistinguishable from a missing one
   Map<String,Object> x=rows.getFirst();
   String problem=cancelProblem(a.id(),x.get("requestedBy"),x.get("status"),((Number)x.get("version")).longValue(),r.expectedVersion());
   if(problem!=null)throw new Violation(problem);
   db.jdbc.update("UPDATE medicuria_hr.leave_requests SET status='CANCELLED',decision_note=?,version=version+1 WHERE id=?",reason,id);
   db.audit(a,cmd,"LEAVE",id,"CANCEL","SUBMITTED","CANCELLED",r.expectedVersion()+1,m("bySelf",true));
   return new Reply(200,db.one("SELECT id,from_date,to_date,days,status,version FROM medicuria_hr.leave_requests WHERE id=?",id));
  });
 }

 // ---------------------------------------------------------------- (b) my published roster
 public Map<String,Object> myRoster(Actor a,LocalDate from,LocalDate to){
  a.require(Perm.SELF_PROFILE);
  return db.scoped(a,()->{
   ZoneId zone=db.zone();
   LocalDate start=from==null?LocalDate.ofInstant(db.clock.instant(),zone):from;
   LocalDate end=to==null?start.plusDays(13):to;
   String problem=rosterWindowProblem(start,end);
   if(problem!=null)throw new Violation(problem);
   UUID staff=ownStaff();
   Instant s=start.atStartOfDay(zone).toInstant(),e=end.plusDays(1).atStartOfDay(zone).toInstant();
   var shifts=db.rows("SELECT sh.id,sh.starts_at,sh.ends_at,sh.overtime,t.code AS shift_code,d.name AS department "+
    "FROM medicuria_hr.roster_shifts sh JOIN medicuria_hr.rosters r ON r.id=sh.roster_id "+
    "JOIN medicuria_hr.shift_templates t ON t.id=sh.template_id JOIN medicuria_hr.departments d ON d.id=r.department_id "+
    "WHERE sh.staff_id=? AND r.status='PUBLISHED' AND sh.starts_at<? AND sh.ends_at>? ORDER BY sh.starts_at,sh.id LIMIT 200",
    staff,Timestamp.from(e),Timestamp.from(s));
   return m("from",start.toString(),"to",end.toString(),"timeZone",zone.getId(),"items",shifts);
  });
 }

 // ---------------------------------------------------------------- (c) my payslips
 private static final String SLIP_FROM=" FROM medicuria_hr.payroll_lines l JOIN medicuria_hr.payroll_runs r ON r.id=l.run_id "+
  "JOIN medicuria_hr.pay_periods p ON p.id=r.period_id WHERE l.staff_id=? AND r.status IN ('APPROVED','RECONCILED')";
 public Map<String,Object> myPayslips(Actor a){
  a.require(Perm.SELF_PROFILE);
  return db.scoped(a,()->{
   UUID staff=ownStaff();
   return m("items",db.rows("SELECT l.id,p.period_start,p.period_end,r.run_no,r.status AS run_status,r.approved_at,l.currency,l.gross,l.total_deductions,l.net"+
    SLIP_FROM+" ORDER BY p.period_end DESC,r.run_no DESC LIMIT 36",staff));
  });
 }
 public Map<String,Object> myPayslip(Actor a,UUID id){
  a.require(Perm.SELF_PROFILE);
  return db.scoped(a,()->{
   UUID staff=ownStaff();
   List<Map<String,Object>> rows=db.rows("SELECT l.id,p.period_start,p.period_end,p.employer_code,r.run_no,r.status AS run_status,r.approved_at,"+
    "l.currency,l.gross,l.total_deductions,l.net,l.breakdown::text AS breakdown"+SLIP_FROM+" AND l.id=?",staff,id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> slip=new LinkedHashMap<>(rows.getFirst());
   slip.put("breakdown",db.decode((String)slip.get("breakdown")));
   Map<String,Object> me=db.one("SELECT staff_number,given_name,family_name FROM medicuria_hr.self_staff()");
   slip.put("staffNumber",me.get("staffNumber"));
   slip.put("name",String.join(" ",Objects.toString(me.get("givenName"),""),Objects.toString(me.get("familyName"),"")).strip());
   return slip;
  });
 }
}
