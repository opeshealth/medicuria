package org.medicuria.hr;

import static org.medicuria.hr.Db.m;

import java.math.BigDecimal;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain;
import org.medicuria.hr.domain.ReadQueries;
import org.medicuria.hr.domain.Domain.*;
import org.medicuria.hr.gate.GateProof;

/**
 * M24-S03/S04: shift templates, rosters (revisions, coverage, rest, overtime, independent review), attendance and leave.
 * Called by the HR routes; payroll reads the approved attendance, overtime and leave from here.
 * All days and shift hours are days and hours of the hospital's time zone. Nobody decides their own hours or leave.
 */
@Service
public class TimeService {
 private final Db db;
 /**
  * The minimum rest is the governed facility setting min_rest_hours (a change needs two people; 11 hours as shipped). MEDICURIA_HR_MIN_REST_HOURS is optional: when set it
  * is a seed used instead of the shipped value until a value is approved.
  */
 @org.springframework.beans.factory.annotation.Autowired
 public TimeService(Db db,@org.springframework.beans.factory.annotation.Value("${medicuria.hr.min-rest-hours:#{null}}")Long restHours){
  if(restHours!=null&&(restHours<0||restHours>24))throw new IllegalStateException("hr_min_rest_hours_out_of_range");
  this.db=db;
  if(db!=null)db.seed("min_rest_hours",restHours);
 }
 public TimeService(Db db,long restHours){this(db,Long.valueOf(restHours));}

 public record TemplateRequest(String code,String startTime,int durationMinutes){}
 public record CoverageRequest(UUID departmentId,UUID templateId,int minStaff){}
 public record RosterRequest(UUID departmentId,LocalDate periodStart,LocalDate periodEnd){}
 public record ShiftRequest(UUID templateId,UUID staffId,LocalDate date,boolean overtime){}
 public record Transition(long expectedVersion){}
 public record Decision(long expectedVersion,boolean approve,String note){}
 public record AttendanceRequest(UUID staffId,LocalDate workDate,Instant clockIn,Instant clockOut,String source,String importRef){}
 public record GateRequest(String scan,String direction){}
 public record GatePunch(String scan,String direction,String proof){}
 public record ImportRequest(List<AttendanceRequest> records){}
 public record CorrectionRequest(long expectedVersion,Instant clockIn,Instant clockOut,String note){}
 public record DisputeRequest(long expectedVersion,String note){}
 public record LeaveTypeRequest(String code,boolean paid,String accrualPerMonth,String maxBalance){}
 public record HolidayRequest(LocalDate date,String name){}
 /** reason and coverStaffId are optional: they are for the person who decides. */
 public record LeaveRequestIn(UUID staffId,UUID leaveTypeId,LocalDate fromDate,LocalDate toDate,String reason,UUID coverStaffId){
  public LeaveRequestIn(UUID staffId,UUID leaveTypeId,LocalDate fromDate,LocalDate toDate){this(staffId,leaveTypeId,fromDate,toDate,null,null);}
 }

 LocalDate today(){return LocalDate.ofInstant(db.clock.instant(),db.zone());}

 /** The gate device of this hospital with its public key. Refused unless exactly one is set up with a plain https address. */
 private Map<String,Object> gateAuthority(){
  var rows=db.rows("SELECT witness_origin,signing_public_key FROM medicuria_hr.gate_authorities");
  if(rows.size()!=1)throw new Violation("gate_not_configured");
  var authority=rows.getFirst();
  try{
   var uri=java.net.URI.create((String)authority.get("witnessOrigin"));
   if(!"https".equals(uri.getScheme())||uri.getHost()==null||uri.getRawUserInfo()!=null||
      uri.getRawQuery()!=null||uri.getRawFragment()!=null||!uri.getPath().isEmpty())throw new IllegalArgumentException();
  }catch(RuntimeException invalid){throw new Violation("gate_not_configured");}
  return authority;
 }
 private record GateScan(boolean self,String payload,String identifier){
  /** Reads a gate or badge code. Anything that is not exactly in the printed form is refused. */
  static GateScan parse(String scan){
   if(scan==null || scan.length()>60)throw new Violation("invalid_attendance");
   String[] parts=scan.split(":",-1);
   if(parts.length!=4||!"Medicuria".equals(parts[0])||!"1".equals(parts[2])||
      !(parts[1].equals("GATE")||parts[1].equals("BADGE")))throw new Violation("invalid_attendance");
   try{
    if(!UUID.fromString(parts[3]).toString().equals(parts[3]))throw new IllegalArgumentException();
   }catch(IllegalArgumentException invalid){throw new Violation("invalid_attendance");}
   return new GateScan(parts[1].equals("GATE"),scan,parts[3]);
  }
  String method(){return self?"SELF":"BADGE";}
 }
 /** A person scans the gate poster for themselves, or the attendant scans somebody's badge; each needs its own right. */
 private GateScan authorizedScan(Actor a,GateRequest request){
  if(request==null||!("IN".equals(request.direction())||"OUT".equals(request.direction())))throw new Violation("invalid_attendance");
  GateScan scan=GateScan.parse(request.scan());
  a.require(scan.self()?Perm.SELF_GATE_SCAN:Perm.GATE_RECORD);
  return scan;
 }
 /** Ties the gate's proof to this person, this command, this scan and this direction, so it is of no use for another one. */
 private String challenge(Actor a,UUID cmd,GateRequest request){
  return GateProof.digest(String.join("\n","gate-command-v2",a.cell().toString(),a.facility().toString(),
   a.id().toString(),cmd.toString(),request.scan(),request.direction()));
 }
 public Map<String,Object> gateAccess(Actor a){
  return m("self",a.has(Perm.SELF_GATE_SCAN),"attendant",a.has(Perm.GATE_RECORD),"workday",a.has(Perm.SELF_WORKDAY_READ));
 }
 /** First step of a scan: where to fetch the proof of presence and the challenge to have signed. Writes nothing. */
 public Map<String,Object> gateIntent(Actor a,UUID cmd,GateRequest request){
  authorizedScan(a,request);
  return db.scoped(a,()->m("origin",gateAuthority().get("witnessOrigin"),"challenge",challenge(a,cmd,request)));
 }
 /** The one person this scan is about. An attendant cannot scan their own badge. */
 private Map<String,Object> gateEmployee(GateScan scan){
  String hash=scan.self()?null:Db.sha(scan.payload());
  var people=db.rows("SELECT * FROM medicuria_hr.gate_employee(?::text)",hash);
  if(people.size()!=1||(!scan.self()&&Boolean.TRUE.equals(people.getFirst().get("isSelf"))))
   throw new Violation("permission_denied");
  return people.getFirst();
 }
 /** Second step: checks the gate's signature, then opens or closes the visit. Refuses IN while inside and OUT while outside. */
 public Reply gatePunch(Actor a,UUID cmd,GatePunch punch){
  if(punch==null)throw new Violation("invalid_attendance");
  var request=new GateRequest(punch.scan(),punch.direction());
  GateScan scan=authorizedScan(a,request);
  String binding=challenge(a,cmd,request);
  return db.command(a,cmd,"GATE_PUNCH",request,()->{
   var authority=gateAuthority();
   String gate;
   try{gate=GateProof.verify((String)authority.get("signingPublicKey"),binding,punch.proof(),db.clock.instant());}
   catch(java.security.GeneralSecurityException|IllegalArgumentException invalid){throw new Violation("gate_proof_denied");}
   if(scan.self()?!gate.equals(scan.identifier()):!gate.startsWith("T_"))throw new Violation("gate_proof_denied");
   if(!scan.self())gate=gate.substring(2);
   var person=gateEmployee(scan);
   UUID employee=(UUID)person.get("id");
   db.lockAttendance(employee);
   // The badge may have been replaced or the employee link changed while this command was waiting.
   if(!employee.equals(gateEmployee(scan).get("id")))throw new Violation("permission_denied");
   var visits=db.rows("SELECT id,entered_at FROM medicuria_hr.gate_visits WHERE staff_id=? AND exited_at IS NULL FOR UPDATE",employee);
   Instant now=db.clock.instant().truncatedTo(java.time.temporal.ChronoUnit.MICROS);
   UUID visit;
   if(request.direction().equals("IN")){
    if(!visits.isEmpty())throw new Violation("invalid_transition");
    visit=UUID.randomUUID();
    db.jdbc.update("INSERT INTO medicuria_hr.gate_visits(id,cell_id,facility_id,staff_id,entered_at,entry_gate,entry_witness,entry_method) VALUES (?,?,?,?,?,?,?,?)",
     visit,a.cell(),a.facility(),employee,Timestamp.from(now),gate,a.id(),scan.method());
   }else{
    if(visits.size()!=1)throw new Violation("invalid_transition");
    visit=(UUID)visits.getFirst().get("id");
    Instant entered=Instant.parse((String)visits.getFirst().get("enteredAt"));
    if(!now.isAfter(entered))throw new Violation("invalid_transition");
    UUID att=persistAttendance(a,cmd,new AttendanceRequest(employee,entered.atZone(db.zone()).toLocalDate(),entered,now,"DEVICE",null),null,"DEVICE");
    db.jdbc.update("UPDATE medicuria_hr.gate_visits SET exited_at=?,exit_gate=?,exit_witness=?,exit_method=?,attendance_id=? WHERE id=?",
     Timestamp.from(now),gate,a.id(),scan.method(),att,visit);
   }
   boolean entry=request.direction().equals("IN");
   db.audit(a,cmd,"GATE_VISIT",visit,entry?"ENTER":"EXIT",entry?null:"ON_SITE",entry?"ON_SITE":"EXITED",entry?1:2,m("gate",gate,"method",scan.method()));
   Map<String,Object> answer=m("commandId",cmd,"staffNumber",person.get("staffNumber"),"visitId",visit,"direction",request.direction(),"at",now.toString(),"gate",gate);
   // Somebody who scans for themselves reads the staff ID they sign in with; at a badge scan the answer stays as it was.
   if(scan.self())for(Map<String,Object> own:db.rows("SELECT staff_id AS sign_in_id FROM medicuria_hr.self_staff() WHERE id=? AND staff_id IS NOT NULL",employee))answer.put("signInId",own.get("signInId"));
   return new Reply(200,answer);
  });
 }

 /** The caller's own published shifts and attendance of one hospital day. */
 public Map<String,Object> myWorkday(Actor a,LocalDate date){
  a.require(Perm.SELF_WORKDAY_READ);
  java.time.ZoneId zone=db.zone(a);
  LocalDate day=date==null?LocalDate.ofInstant(db.clock.instant(),zone):date;
  if(day.getYear()<1||day.getYear()>9999)throw new Violation("invalid_attendance");
  Instant start=day.atStartOfDay(zone).toInstant();
  Instant end=day.plusDays(1).atStartOfDay(zone).toInstant();
  return db.scoped(a,()->{
   // One statement gives the identity binding, published roster and attendance the same database snapshot.
   var rows=db.rows("""
       WITH linked AS (
         SELECT g.id,g.staff_number,self.staff_id AS sign_in_id FROM medicuria_hr.gate_employee(NULL) g LEFT JOIN medicuria_hr.self_staff() self ON self.id=g.id
       ), binding AS (
         SELECT count(*) AS matches,min(staff_number) AS staff_number,min(sign_in_id) AS sign_in_id FROM linked
       ), entries AS (
         SELECT 'shift' AS kind, s.id, s.starts_at, s.ends_at, r.status
         FROM linked JOIN medicuria_hr.roster_shifts s ON s.staff_id=linked.id
         JOIN medicuria_hr.rosters r ON r.id=s.roster_id
         WHERE r.status='PUBLISHED' AND s.starts_at<? AND s.ends_at>?
         UNION ALL
         SELECT 'attendance', t.id, t.clock_in, t.clock_out, t.status
         FROM linked JOIN medicuria_hr.attendance_records t ON t.staff_id=linked.id
         WHERE t.work_date=?
         UNION ALL
         SELECT 'attendance', v.id, v.entered_at, v.exited_at, 'ON_SITE'
         FROM linked JOIN medicuria_hr.gate_visits v ON v.staff_id=linked.id
         WHERE v.exited_at IS NULL AND v.entered_at<? AND v.entered_at>=?
       ), last_gate AS (
         SELECT v.entered_at,v.exited_at FROM linked JOIN medicuria_hr.gate_visits v ON v.staff_id=linked.id
         ORDER BY v.entered_at DESC,v.id DESC LIMIT 1
       )
       SELECT binding.matches,binding.staff_number,binding.sign_in_id,e.kind,e.starts_at,e.ends_at,e.status,g.entered_at,g.exited_at,
         (SELECT witness_origin FROM medicuria_hr.gate_authorities) AS witness_origin
       FROM binding LEFT JOIN entries e ON binding.matches=1 LEFT JOIN last_gate g ON binding.matches=1
       ORDER BY e.starts_at,e.id
       """,Timestamp.from(end),Timestamp.from(start),Date.valueOf(day),Timestamp.from(end),Timestamp.from(start));
   if(((Number)rows.getFirst().get("matches")).intValue()!=1)throw new Violation("permission_denied");
   List<Map<String,Object>> shifts=new ArrayList<>(),attendance=new ArrayList<>();
   for(var row:rows){
    if(row.get("kind")==null)continue;
    var entry=m("startsAt",row.get("startsAt"),"endsAt",row.get("endsAt"),"status",row.get("status"));
    if("shift".equals(row.get("kind")))shifts.add(entry);else attendance.add(entry);
   }
   // Who answers outside hours that day ("My workday"): on-call duties a second person confirmed, the reader's own department first.
   // Name, department and hours only; the telephone number stays with human resources and the switchboard.
   var onCall=db.rows("""
       SELECT s.given_name,s.family_name,r.fields->>'dept' AS department,r.fields->>'hours' AS hours
       FROM medicuria_hr.staff_records r JOIN medicuria_hr.staff s ON s.id=r.staff_id
       WHERE r.kind='oncall' AND s.status<>'TERMINATED' AND r.status='CONFIRMED' AND r.fields->>'date'=?
       ORDER BY (s.department_id IS NOT DISTINCT FROM (SELECT min(self.department_id::text)::uuid FROM medicuria_hr.self_staff() self)) DESC,
         r.fields->>'dept',s.family_name,s.given_name,r.id
       """,day.toString());
   var summary=rows.getFirst();
   return m("staffNumber",summary.get("staffNumber"),"signInId",summary.get("signInId"),"date",day.toString(),"onCall",onCall,"timeZone",zone.getId(),"shifts",shifts,"attendance",attendance,
    "lastGate",summary.get("enteredAt")==null?null:m("enteredAt",summary.get("enteredAt"),"exitedAt",summary.get("exitedAt")),
    "witnessOrigin",summary.get("witnessOrigin"));
  });
 }

 // ---------------------------------------------------------------- templates, coverage
 /** The shift templates are a hospital setting: the roster planner, or whoever may change the staff settings. That right opens no roster and no leave. */
 private static void templateManager(Actor a){if(!a.has(Perm.SETTINGS_MANAGE))a.require(Perm.ROSTER_MANAGE);}
 public Reply createTemplate(Actor a,UUID cmd,TemplateRequest r){
  templateManager(a);
  return db.command(a,cmd,"TEMPLATE",r,()->{
   LocalTime t;
   try{t=LocalTime.parse(r.startTime());}catch(RuntimeException e){throw new Violation("invalid_template");}
   if(r==null||!Domain.validCode(r.code())||r.durationMinutes()<HrLimits.number(db,"shift_min_minutes")||r.durationMinutes()>HrLimits.number(db,"shift_max_minutes"))throw new Violation("invalid_template");
   if(!db.rows("SELECT 1 FROM medicuria_hr.shift_templates WHERE code=?",r.code()).isEmpty())throw new Violation("duplicate_record");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.shift_templates(id,cell_id,facility_id,code,start_time,duration_minutes) VALUES (?,?,?,?,?,?)",id,a.cell(),a.facility(),r.code(),java.sql.Time.valueOf(t),r.durationMinutes());
   db.audit(a,cmd,"TEMPLATE",id,"CREATE",null,"ACTIVE",1,m("code",r.code()));
   return new Reply(201,m("id",id.toString(),"code",r.code(),"startTime",t.toString(),"durationMinutes",r.durationMinutes()));
  });
 }
 /** Sets how many people a shift of a department needs. A roster below it cannot be submitted or published. */
 public Reply setCoverage(Actor a,UUID cmd,CoverageRequest r){
  a.require(Perm.ROSTER_MANAGE);
  return db.command(a,cmd,"COVERAGE",r,()->{
   if(r==null||r.departmentId()==null||r.templateId()==null||r.minStaff()<0||r.minStaff()>500)throw new Violation("invalid_coverage");
   db.jdbc.update("INSERT INTO medicuria_hr.coverage_requirements(cell_id,facility_id,department_id,template_id,min_staff) VALUES (?,?,?,?,?) "+
    "ON CONFLICT (cell_id,facility_id,department_id,template_id) DO UPDATE SET min_staff=EXCLUDED.min_staff",a.cell(),a.facility(),r.departmentId(),r.templateId(),r.minStaff());
   db.audit(a,cmd,"COVERAGE",r.templateId(),"SET","SET","SET",1,m("departmentId",r.departmentId().toString(),"min",r.minStaff()));
   return new Reply(200,m("departmentId",r.departmentId().toString(),"templateId",r.templateId().toString(),"minStaff",r.minStaff()));
  });
 }
 /** The shift templates, retired ones included and marked (retired). For people who read rosters or change the staff settings, and heads or assistants of a department. */
 public List<Map<String,Object>> templates(Actor a){
  return db.scoped(a,()->{
   if(!a.has(Perm.ROSTER_READ)&&!a.has(Perm.SETTINGS_MANAGE)&&DepartmentService.led(db,a).isEmpty())throw new Violation("permission_denied");
   return db.rows("SELECT id,code,start_time,duration_minutes,retired FROM medicuria_hr.shift_templates ORDER BY code");
  });
 }

 // ---------------------------------------------------------------- rosters
 private Map<String,Object> lockRoster(UUID id,long expected){
  List<Map<String,Object>> r=db.rows("SELECT * FROM medicuria_hr.rosters WHERE id=? FOR UPDATE",id);
  if(r.isEmpty())throw new Violation("not_found");
  if(((Number)r.getFirst().get("version")).longValue()!=expected)throw new Violation("stale_version");
  return r.getFirst();
 }
 private Map<String,Object> roster(UUID id){return db.one("SELECT * FROM medicuria_hr.rosters WHERE id=?",id);}
 /**
  * Opens a draft roster, no longer than the hospital allows (setting roster_max_days, 63 by default). Human Resources or whoever leads the department may; one draft or submitted roster per department and
  * start day.
  */
 public Reply createRoster(Actor a,UUID cmd,RosterRequest r){
  return db.command(a,cmd,"ROSTER",r,()->{
   if(r==null||r.departmentId()==null||r.periodStart()==null||r.periodEnd()==null||r.periodEnd().isBefore(r.periodStart())||r.periodEnd().toEpochDay()-r.periodStart().toEpochDay()>=HrLimits.number(db,"roster_max_days"))throw new Violation("invalid_roster");
   String as=DepartmentService.requirePreparer(db,a,r.departmentId());
   if(db.rows("SELECT 1 FROM medicuria_hr.departments WHERE id=?",r.departmentId()).isEmpty())throw new Violation("not_found");
   if(!db.rows("SELECT 1 FROM medicuria_hr.rosters WHERE department_id=? AND period_start=? AND status IN ('DRAFT','SUBMITTED')",r.departmentId(),Date.valueOf(r.periodStart())).isEmpty())throw new Violation("duplicate_record");
   int rev=db.jdbc.queryForObject("SELECT coalesce(max(revision),0)+1 FROM medicuria_hr.rosters WHERE department_id=? AND period_start=?",Integer.class,r.departmentId(),Date.valueOf(r.periodStart()));
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.rosters(id,cell_id,facility_id,department_id,period_start,period_end,revision,status,created_by,created_as,version) VALUES (?,?,?,?,?,?,?,'DRAFT',?,?,1)",
    id,a.cell(),a.facility(),r.departmentId(),Date.valueOf(r.periodStart()),Date.valueOf(r.periodEnd()),rev,a.id(),as);
   db.audit(a,cmd,"ROSTER",id,"CREATE",null,"DRAFT",1,m("revision",rev,"as",as));
   return new Reply(201,roster(id));
  });
 }
 /** New DRAFT revision pre-filled from the published roster, or from one that was returned (REJECTED) so its author corrects it instead of starting again. */
 public Reply revise(Actor a,UUID cmd,UUID id,Transition t){
  return db.command(a,cmd,"ROSTER_REVISE|"+id,t,()->{
   Map<String,Object> p=lockRoster(id,t.expectedVersion());
   String as=DepartmentService.requirePreparer(db,a,p.get("departmentId"));
   String was=(String)p.get("status");
   if(!List.of("PUBLISHED","REJECTED").contains(was))throw new Violation("invalid_transition");
   if(!db.rows("SELECT 1 FROM medicuria_hr.rosters WHERE department_id=? AND period_start=? AND status IN ('DRAFT','SUBMITTED')",p.get("departmentId"),Date.valueOf((String)p.get("periodStart"))).isEmpty())throw new Violation("duplicate_record");
   UUID nid=UUID.randomUUID();
   // the next free number: a returned revision keeps its own
   int rev=db.jdbc.queryForObject("SELECT max(revision)+1 FROM medicuria_hr.rosters WHERE department_id=? AND period_start=?",Integer.class,p.get("departmentId"),Date.valueOf((String)p.get("periodStart")));
   db.jdbc.update("INSERT INTO medicuria_hr.rosters(id,cell_id,facility_id,department_id,period_start,period_end,revision,status,created_by,created_as,version) VALUES (?,?,?,?,?,?,?,'DRAFT',?,?,1)",
    nid,a.cell(),a.facility(),p.get("departmentId"),Date.valueOf((String)p.get("periodStart")),Date.valueOf((String)p.get("periodEnd")),rev,a.id(),as);
   db.jdbc.update("INSERT INTO medicuria_hr.roster_shifts(id,cell_id,facility_id,roster_id,template_id,staff_id,starts_at,ends_at,overtime) "+
    "SELECT gen_random_uuid(),cell_id,facility_id,?,template_id,staff_id,starts_at,ends_at,overtime FROM medicuria_hr.roster_shifts WHERE roster_id=?",nid,id);
   db.audit(a,cmd,"ROSTER",nid,"REVISE",was,"DRAFT",1,m("fromRoster",id.toString(),"revision",rev,"as",as));
   return new Reply(201,roster(nid));
  });
 }
 /**
  * Adds a shift to a draft, with a person or as a vacancy. Times are worked out in the hospital's time zone. A head of department plans only their
  * own staff.
  */
 public Reply addShift(Actor a,UUID cmd,UUID rosterId,ShiftRequest r){
  return db.command(a,cmd,"SHIFT_ADD|"+rosterId,r,()->{
   List<Map<String,Object>> rr=db.rows("SELECT * FROM medicuria_hr.rosters WHERE id=? FOR UPDATE",rosterId);
   if(rr.isEmpty())throw new Violation("not_found");
   Map<String,Object> ro=rr.getFirst();
   boolean own=!"HR".equals(DepartmentService.requirePreparer(db,a,ro.get("departmentId")));   // a head plans only the staff of the own department
   if(!"DRAFT".equals(ro.get("status")))throw new Violation("invalid_transition");
   if(r==null||r.templateId()==null||r.date()==null)throw new Violation("invalid_shift");
   if(r.date().isBefore(LocalDate.parse((String)ro.get("periodStart")))||r.date().isAfter(LocalDate.parse((String)ro.get("periodEnd"))))throw new Violation("roster_conflict",List.of("OUTSIDE_PERIOD"));
   List<Map<String,Object>> tp=db.rows("SELECT start_time,duration_minutes,retired FROM medicuria_hr.shift_templates WHERE id=? FOR SHARE",r.templateId());
   if(tp.isEmpty())throw new Violation("not_found");
   if(Boolean.TRUE.equals(tp.getFirst().get("retired")))throw new Violation("roster_conflict",List.of("SHIFT_RETIRED"));   // lines already planned keep it
   Instant start=LocalDateTime.of(r.date(),LocalTime.parse(String.valueOf(tp.getFirst().get("startTime")))).atZone(db.zone()).toInstant();
   Instant end=start.plus(Duration.ofMinutes(((Number)tp.getFirst().get("durationMinutes")).longValue()));
   if(r.staffId()!=null){
    List<Map<String,Object>> st=db.rows("SELECT status FROM medicuria_hr.staff WHERE id=?",r.staffId());
    if(st.isEmpty())throw new Violation("not_found");
    if(!"ACTIVE".equals(st.getFirst().get("status")))throw new Violation("roster_conflict",List.of("STAFF_NOT_ACTIVE"));
    if(own&&!DepartmentService.inDepartment(db,r.staffId(),ro.get("departmentId")))throw new Violation("roster_conflict",List.of("STAFF_NOT_IN_DEPARTMENT"));
    if(!db.rows("SELECT 1 FROM medicuria_hr.leave_requests WHERE staff_id=? AND status='APPROVED' AND from_date<=? AND to_date>=?",r.staffId(),Date.valueOf(r.date()),Date.valueOf(r.date())).isEmpty())
     throw new Violation("roster_conflict",List.of("ON_APPROVED_LEAVE"));
   }
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.roster_shifts(id,cell_id,facility_id,roster_id,template_id,staff_id,starts_at,ends_at,overtime) VALUES (?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),rosterId,r.templateId(),r.staffId(),Timestamp.from(start),Timestamp.from(end),r.overtime());
   db.audit(a,cmd,"ROSTER",rosterId,"ADD_SHIFT","DRAFT","DRAFT",((Number)ro.get("version")).longValue(),m("shiftId",id.toString(),"vacancy",r.staffId()==null));
   return new Reply(201,db.one("SELECT * FROM medicuria_hr.roster_shifts WHERE id=?",id));
  });
 }
 /** Drawing 9 "Copy last week" on a DRAFT roster: the department's published shifts of the seven days before each roster day are
  *  copied seven days later. A person who is no longer active, or is on approved leave that day, becomes a vacancy (same rules as addShift).
  *  A shift retired since is not copied: a new line never uses it. Overtime is never copied as authorised: copied shifts are ordinary shifts. A shift already in the roster (same shift, day and person) is not doubled.
  *  One audit row in the same transaction; the idempotency key makes a retried click a no-op. */
 public Reply copyLastWeek(Actor a,UUID cmd,UUID rosterId,long expectedVersion){
  return db.command(a,cmd,"SHIFT_COPY_WEEK|"+rosterId,m("id",rosterId.toString(),"expectedVersion",expectedVersion),()->{
   List<Map<String,Object>> rr=db.rows("SELECT * FROM medicuria_hr.rosters WHERE id=? FOR UPDATE",rosterId);
   if(rr.isEmpty())throw new Violation("not_found");
   Map<String,Object> ro=rr.getFirst();
   boolean own=!"HR".equals(DepartmentService.requirePreparer(db,a,ro.get("departmentId")));   // a head plans only the staff of the own department
   if(!"DRAFT".equals(ro.get("status")))throw new Violation("invalid_transition");
   if(((Number)ro.get("version")).longValue()!=expectedVersion)throw new Violation("stale_version");
   LocalDate from=LocalDate.parse((String)ro.get("periodStart")),to=LocalDate.parse((String)ro.get("periodEnd"));
   List<Map<String,Object>> src=db.rows("SELECT s.template_id,s.staff_id,s.starts_at,s.ends_at FROM medicuria_hr.roster_shifts s JOIN medicuria_hr.rosters r ON r.id=s.roster_id "+
    "JOIN medicuria_hr.shift_templates t ON t.id=s.template_id AND NOT t.retired WHERE r.department_id=? AND r.status='PUBLISHED' AND s.starts_at>=? AND s.starts_at<? ORDER BY s.starts_at",
    ro.get("departmentId"),Timestamp.from(from.minusDays(7).atStartOfDay(db.zone()).toInstant()),Timestamp.from(to.minusDays(6).atStartOfDay(db.zone()).toInstant()));
   int copied=0;
   for(Map<String,Object> s:src){
    Instant start=Instant.parse((String)s.get("startsAt")).atZone(db.zone()).plusDays(7).toInstant();
    Instant end=Instant.parse((String)s.get("endsAt")).atZone(db.zone()).plusDays(7).toInstant();
    LocalDate day=start.atZone(db.zone()).toLocalDate();
    if(day.isBefore(from)||day.isAfter(to))continue;
    UUID staff=(UUID)s.get("staffId");
    if(staff!=null&&(db.rows("SELECT 1 FROM medicuria_hr.staff WHERE id=? AND status='ACTIVE'",staff).isEmpty()
     ||!db.rows("SELECT 1 FROM medicuria_hr.leave_requests WHERE staff_id=? AND status='APPROVED' AND from_date<=? AND to_date>=?",staff,Date.valueOf(day),Date.valueOf(day)).isEmpty()
     ||own&&!DepartmentService.inDepartment(db,staff,ro.get("departmentId"))))staff=null;
    if(!db.rows("SELECT 1 FROM medicuria_hr.roster_shifts WHERE roster_id=? AND template_id=? AND starts_at=? AND staff_id IS NOT DISTINCT FROM ?",rosterId,s.get("templateId"),Timestamp.from(start),staff).isEmpty())continue;
    db.jdbc.update("INSERT INTO medicuria_hr.roster_shifts(id,cell_id,facility_id,roster_id,template_id,staff_id,starts_at,ends_at,overtime) VALUES (?,?,?,?,?,?,?,?,false)",
     UUID.randomUUID(),a.cell(),a.facility(),rosterId,s.get("templateId"),staff,Timestamp.from(start),Timestamp.from(end));
    copied++;
   }
   db.audit(a,cmd,"ROSTER",rosterId,"COPY_LAST_WEEK","DRAFT","DRAFT",((Number)ro.get("version")).longValue(),m("copied",copied));
   return new Reply(200,m("rosterId",rosterId.toString(),"copied",copied));
  });
 }
 /** Takes a shift out of a draft. A submitted or published roster is not changed this way. */
 public Reply removeShift(Actor a,UUID cmd,UUID shiftId){
  return db.command(a,cmd,"SHIFT_REMOVE|"+shiftId,m("id",shiftId.toString()),()->{
   List<Map<String,Object>> s=db.rows("SELECT s.roster_id,r.status,r.version,r.department_id FROM medicuria_hr.roster_shifts s JOIN medicuria_hr.rosters r ON r.id=s.roster_id WHERE s.id=? FOR UPDATE OF r",shiftId);
   if(s.isEmpty())throw new Violation("not_found");
   DepartmentService.requirePreparer(db,a,s.getFirst().get("departmentId"));
   if(!"DRAFT".equals(s.getFirst().get("status")))throw new Violation("invalid_transition");
   // a request to swap keeps the shift it names, and requests are never deleted
   if(!db.rows("SELECT 1 FROM medicuria_hr.roster_swap_requests WHERE shift_id=?",shiftId).isEmpty())throw new Violation("roster_conflict",List.of("SWAP_ASKED"));
   db.jdbc.update("DELETE FROM medicuria_hr.roster_shifts WHERE id=?",shiftId);
   db.audit(a,cmd,"ROSTER",(UUID)s.getFirst().get("rosterId"),"REMOVE_SHIFT","DRAFT","DRAFT",((Number)s.getFirst().get("version")).longValue(),m("shiftId",shiftId.toString()));
   return new Reply(200,m("removed",shiftId.toString()));
  });
 }
 /** Overtime must be authorised by someone other than the person who built the roster. */
 public Reply authorizeOvertime(Actor a,UUID cmd,UUID shiftId){
  a.require(Perm.OVERTIME_AUTHORIZE);
  return db.command(a,cmd,"OT_AUTH|"+shiftId,m("id",shiftId.toString()),()->{
   List<Map<String,Object>> s=db.rows("SELECT s.staff_id,s.overtime,s.overtime_authorized_by,r.created_by,r.status,r.id AS rid FROM medicuria_hr.roster_shifts s JOIN medicuria_hr.rosters r ON r.id=s.roster_id WHERE s.id=? FOR UPDATE OF s",shiftId);
   if(s.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=s.getFirst();
   if(!Boolean.TRUE.equals(x.get("overtime"))||x.get("overtimeAuthorizedBy")!=null||!List.of("DRAFT","SUBMITTED").contains(x.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(x.get("createdBy")))throw new Violation("approver_must_be_independent");
   if(DepartmentService.isSelf(db,x.get("staffId")))throw new Violation("decider_is_subject");   // overtime is paid: nobody authorises their own (V1543)
   db.jdbc.update("UPDATE medicuria_hr.roster_shifts SET overtime_authorized_by=?,overtime_authorized_at=clock_timestamp() WHERE id=?",a.id(),shiftId);
   db.audit(a,cmd,"ROSTER",(UUID)x.get("rid"),"AUTHORIZE_OVERTIME",(String)x.get("status"),(String)x.get("status"),1,m("shiftId",shiftId.toString()));
   return new Reply(200,m("shiftId",shiftId.toString(),"authorized",true));
  });
 }
 /** All blocking problems for a roster; used by submit and by the read-only check. */
 List<String> problems(UUID rosterId,Map<String,Object> ro){
  List<Domain.Shift> shifts=new ArrayList<>();
  UUID dep=(UUID)ro.get("departmentId");
  LocalDate from=LocalDate.parse((String)ro.get("periodStart")),to=LocalDate.parse((String)ro.get("periodEnd"));
  // rest and overlap are evaluated against ALL of the staff member's shifts around the period, including other rosters
  for(Map<String,Object> s:db.rows("SELECT s.staff_id,s.starts_at,s.ends_at FROM medicuria_hr.roster_shifts s JOIN medicuria_hr.rosters r ON r.id=s.roster_id "+
    "WHERE s.staff_id IN (SELECT staff_id FROM medicuria_hr.roster_shifts WHERE roster_id=? AND staff_id IS NOT NULL) AND (s.roster_id=? OR (r.status='PUBLISHED' AND NOT (r.department_id=? AND r.period_start=?))) "+
    "AND s.starts_at>=?::timestamptz-interval '2 days' AND s.starts_at<=?::timestamptz+interval '3 days'",rosterId,rosterId,dep,Date.valueOf(from),
    Timestamp.from(from.atStartOfDay(db.zone()).toInstant()),Timestamp.from(to.atStartOfDay(db.zone()).toInstant())))
   shifts.add(new Domain.Shift((UUID)s.get("staffId"),Instant.parse((String)s.get("startsAt")),Instant.parse((String)s.get("endsAt"))));
  List<String> out=new ArrayList<>(Domain.rosterProblems(shifts,Duration.ofHours(FacilitySettings.governed(db,"min_rest_hours"))));
  for(Map<String,Object> s:db.rows("SELECT id FROM medicuria_hr.roster_shifts WHERE roster_id=? AND overtime AND overtime_authorized_by IS NULL",rosterId))out.add("OVERTIME_NOT_AUTHORIZED:"+s.get("id"));
  Map<UUID,Integer> req=new HashMap<>();
  for(Map<String,Object> c:db.rows("SELECT c.template_id,c.min_staff FROM medicuria_hr.coverage_requirements c JOIN medicuria_hr.shift_templates t ON t.id=c.template_id WHERE c.department_id=? AND NOT t.retired",dep))req.put((UUID)c.get("templateId"),((Number)c.get("minStaff")).intValue());
  List<Object[]> assigned=new ArrayList<>();
  for(Map<String,Object> s:db.rows("SELECT template_id,starts_at FROM medicuria_hr.roster_shifts WHERE roster_id=? AND staff_id IS NOT NULL",rosterId))
   assigned.add(new Object[]{s.get("templateId"),Instant.parse((String)s.get("startsAt")).atZone(db.zone()).toLocalDate()});
  out.addAll(Domain.coverageGaps(req,assigned,from,to));
  Collections.sort(out);
  return out;
 }
 /** People on the roster who cannot work the shift by now: on approved leave that day, or no longer active. The rule of addShift, asked again when the roster is sent and published. */
 private List<String> absent(UUID rosterId){
  return db.rows("SELECT DISTINCT CASE WHEN st.status<>'ACTIVE' THEN 'STAFF_NOT_ACTIVE:' ELSE 'ON_APPROVED_LEAVE:' END||st.id AS problem FROM medicuria_hr.roster_shifts s JOIN medicuria_hr.staff st ON st.id=s.staff_id "+
   "WHERE s.roster_id=? AND (st.status<>'ACTIVE' OR EXISTS(SELECT 1 FROM medicuria_hr.leave_requests l WHERE l.staff_id=st.id AND l.status='APPROVED' "+
   "AND (s.starts_at AT TIME ZONE ?)::date BETWEEN l.from_date AND l.to_date)) ORDER BY 1",rosterId,db.zone().getId()).stream().map(x->(String)x.get("problem")).toList();
 }
 /** Everything that stops a roster from being sent or published. */
 private List<String> blocking(UUID rosterId,Map<String,Object> ro){
  List<String> out=new ArrayList<>(problems(rosterId,ro));out.addAll(absent(rosterId));
  return out;
 }
 /** The problems that would stop the roster from being submitted, without changing it. */
 public Map<String,Object> check(Actor a,UUID id){
  return db.scoped(a,()->{
   Map<String,Object> ro=roster(id);
   DepartmentService.requireRosterReader(db,a,ro.get("departmentId"));
   List<String> p=blocking(id,ro);
   return m("rosterId",id.toString(),"ok",p.isEmpty(),"problems",p,"vacancies",db.jdbc.queryForObject("SELECT count(*) FROM medicuria_hr.roster_shifts WHERE roster_id=? AND staff_id IS NULL",Long.class,id),
    "cover",coverShort(id,ro));
  });
 }
 /** Drawing 9 "Cover warning": every day and shift where fewer people are on duty than the department minimum.
  *  Same rule as Domain.coverageGaps, but with the counts the screen shows (day, shift code, on duty, minimum). Not capped: one row per short day and shift.
  *  A shift for which the department set no minimum is held against the hospital's (setting leave_min_on_duty_per_shift) on the days it is planned. That
  *  is a warning only: it is not among the problems, so it refuses no roster. */
 List<Map<String,Object>> coverShort(UUID rosterId,Map<String,Object> ro){
  UUID dep=(UUID)ro.get("departmentId");
  LocalDate from=LocalDate.parse((String)ro.get("periodStart")),to=LocalDate.parse((String)ro.get("periodEnd"));
  Map<String,Integer> count=new HashMap<>();
  for(Map<String,Object> s:db.rows("SELECT template_id,starts_at FROM medicuria_hr.roster_shifts WHERE roster_id=? AND staff_id IS NOT NULL",rosterId))
   count.merge(s.get("templateId")+"@"+Instant.parse((String)s.get("startsAt")).atZone(db.zone()).toLocalDate(),1,Integer::sum);
  int floor=(int)FacilitySettings.number(FacilitySettings.current(db),"leave_min_on_duty_per_shift");
  Map<String,Set<LocalDate>> planned=new TreeMap<>();Map<String,Object> templates=new HashMap<>();
  for(Map<String,Object> s:db.rows("SELECT s.template_id,s.starts_at,t.code FROM medicuria_hr.roster_shifts s JOIN medicuria_hr.shift_templates t ON t.id=s.template_id WHERE s.roster_id=? "+
    "AND NOT EXISTS(SELECT 1 FROM medicuria_hr.coverage_requirements c WHERE c.department_id=? AND c.template_id=s.template_id)",rosterId,dep)){
   planned.computeIfAbsent((String)s.get("code"),k->new HashSet<>()).add(Instant.parse((String)s.get("startsAt")).atZone(db.zone()).toLocalDate());
   templates.put((String)s.get("code"),s.get("templateId"));
  }
  List<Map<String,Object>> req=db.rows("SELECT c.template_id,c.min_staff,t.code FROM medicuria_hr.coverage_requirements c JOIN medicuria_hr.shift_templates t ON t.id=c.template_id WHERE c.department_id=? AND NOT t.retired ORDER BY t.code",dep);
  List<Map<String,Object>> out=new ArrayList<>();
  for(LocalDate d=from;!d.isAfter(to);d=d.plusDays(1))
   for(Map<String,Object> c:req){
    int min=((Number)c.get("minStaff")).intValue(),on=count.getOrDefault(c.get("templateId")+"@"+d,0);
    if(on<min)out.add(m("day",d.toString(),"templateCode",(String)c.get("code"),"onDuty",on,"minimum",min));
   }
  for(var shift:planned.entrySet())for(LocalDate d:new TreeSet<>(shift.getValue())){
   int on=count.getOrDefault(templates.get(shift.getKey())+"@"+d,0);
   if(on<floor)out.add(m("day",d.toString(),"templateCode",shift.getKey(),"onDuty",on,"minimum",floor));
  }
  out.sort(Comparator.comparing((Map<String,Object> x)->(String)x.get("day")).thenComparing(x->(String)x.get("templateCode")));
  return out;
 }
 /** Most serious problem decides the error code: rest > overlap/overtime/other > coverage gap. */
 static String codeFor(List<String> p){
  if(p.stream().anyMatch(x->x.startsWith("REST")))return "rest_violation";
  if(p.stream().anyMatch(x->!x.startsWith("GAP")))return "roster_conflict";
  return "coverage_gap";
 }
 /** Sends a draft for review. Refused with the list of problems when cover, rest or overlaps are not right. */
 public Reply submit(Actor a,UUID cmd,UUID id,Transition t){
  return db.command(a,cmd,"ROSTER_SUBMIT|"+id,t,()->{
   Map<String,Object> ro=lockRoster(id,t.expectedVersion());
   String as=DepartmentService.requirePreparer(db,a,ro.get("departmentId"));
   if(!"DRAFT".equals(ro.get("status")))throw new Violation("invalid_transition");
   DepartmentService.requireAssistantIfAsked(db,a,ro.get("departmentId"));
   List<String> p=blocking(id,ro);
   if(!p.isEmpty()){
    throw new Violation(codeFor(p),p);
   }
   db.jdbc.update("UPDATE medicuria_hr.rosters SET status='SUBMITTED',submitted_by=?,submitted_at=clock_timestamp(),submitted_as=?,version=version+1 WHERE id=?",a.id(),as,id);
   db.audit(a,cmd,"ROSTER",id,"SUBMIT","DRAFT","SUBMITTED",t.expectedVersion()+1,m("as",as));
   return new Reply(200,roster(id));
  });
 }
 /** Publishes the roster or returns it with a reason. Who approves is the setting department_roster_approver (the hospital director by default); nobody who prepared or submitted it, unless roster_second_person_required was off (V1565). */
 public Reply review(Actor a,UUID cmd,UUID id,Decision d){
  return db.command(a,cmd,"ROSTER_REVIEW|"+id,d,()->{
   DepartmentService.requireApprover(db,a);
   Map<String,Object> ro=lockRoster(id,d.expectedVersion());
   if(!"SUBMITTED".equals(ro.get("status")))throw new Violation("invalid_transition");
   boolean alone=DepartmentService.prepared(db,a,id);
   if(alone&&!HrLimits.oneIsEnough(ro))throw new Violation("reviewer_must_be_independent");
   if(!d.approve()&&(d.note()==null||d.note().isBlank()))throw new Violation("reason_required");
   if(d.approve()){
    List<String> p=blocking(id,ro);                        // re-checked at the moment of publication
    if(!p.isEmpty())throw new Violation(codeFor(p),p);
    for(Map<String,Object> old:db.rows("SELECT id,version FROM medicuria_hr.rosters WHERE department_id=? AND period_start=? AND status='PUBLISHED' FOR UPDATE",ro.get("departmentId"),Date.valueOf((String)ro.get("periodStart")))){
     db.jdbc.update("UPDATE medicuria_hr.rosters SET status='SUPERSEDED',version=version+1 WHERE id=?",old.get("id"));
     db.audit(a,cmd,"ROSTER",(UUID)old.get("id"),"SUPERSEDE","PUBLISHED","SUPERSEDED",((Number)old.get("version")).longValue()+1,m("by",id.toString()));
    }
   }
   String to=d.approve()?"PUBLISHED":"REJECTED";
   db.jdbc.update("UPDATE medicuria_hr.rosters SET status=?,reviewed_by=?,reviewed_at=clock_timestamp(),review_note=?,version=version+1 WHERE id=?",to,a.id(),d.note(),id);
   db.audit(a,cmd,"ROSTER",id,d.approve()?"PUBLISH":"REJECT","SUBMITTED",to,d.expectedVersion()+1,alone?m("singlePerson",true):m());
   return new Reply(200,roster(id));
  });
 }
 // ---------------------------------------------------------------- shift swaps (V504)
 /** One colleague is asked to take one named shift from the staff member it is rostered to. No colleague consent is recorded here: the roster reviewer decides, and the colleague's own roster is re-checked before a published shift moves. */
 public record SwapRequest(UUID staffId,UUID shiftId,UUID colleagueStaffId,String reason){}
 /** Asks that a colleague takes a shift. A member of staff can only offer their own shift. */
 public Reply requestSwap(Actor a,UUID cmd,SwapRequest r){
  a.require(Perm.SELF_PROFILE);
  return db.command(a,cmd,"ROSTER_SWAP",r,()->{
   if(r==null||r.staffId()==null||r.shiftId()==null||r.colleagueStaffId()==null||r.colleagueStaffId().equals(r.staffId())
    ||r.reason()==null||r.reason().strip().length()<5||r.reason().strip().length()>300)throw new Violation("invalid_swap");
   if(!a.has(Perm.LEAVE_REQUEST)&&!a.has(Perm.ROSTER_MANAGE)){   // self-service: only for the caller's own linked staff record
    List<Map<String,Object>> own=db.rows("SELECT id FROM medicuria_hr.self_staff()");
    if(own.isEmpty()||!r.staffId().toString().equals(own.getFirst().get("id").toString()))throw new Violation("permission_denied");
   }
   List<Map<String,Object>> sh=db.rows("SELECT s.roster_id,s.staff_id,s.starts_at,r.status FROM medicuria_hr.roster_shifts s JOIN medicuria_hr.rosters r ON r.id=s.roster_id WHERE s.id=? FOR SHARE OF s",r.shiftId());
   if(sh.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=sh.getFirst();
   if(!r.staffId().toString().equals(String.valueOf(x.get("staffId"))))throw new Violation("invalid_swap",List.of("NOT_YOUR_SHIFT"));
   if(!List.of("DRAFT","SUBMITTED","PUBLISHED").contains(x.get("status")))throw new Violation("invalid_transition");
   List<Map<String,Object>> col=db.rows("SELECT status FROM medicuria_hr.staff WHERE id=?",r.colleagueStaffId());
   if(col.isEmpty())throw new Violation("not_found");
   if(!"ACTIVE".equals(col.getFirst().get("status")))throw new Violation("roster_conflict",List.of("STAFF_NOT_ACTIVE"));
   LocalDate day=Instant.parse((String)x.get("startsAt")).atZone(db.zone()).toLocalDate();
   if(!db.rows("SELECT 1 FROM medicuria_hr.leave_requests WHERE staff_id=? AND status='APPROVED' AND from_date<=? AND to_date>=?",r.colleagueStaffId(),Date.valueOf(day),Date.valueOf(day)).isEmpty())
    throw new Violation("roster_conflict",List.of("ON_APPROVED_LEAVE"));
   if(!db.rows("SELECT 1 FROM medicuria_hr.roster_swap_requests WHERE shift_id=? AND status='REQUESTED'",r.shiftId()).isEmpty())throw new Violation("duplicate_record");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.roster_swap_requests(id,cell_id,facility_id,roster_id,shift_id,staff_id,colleague_staff_id,reason,status,requested_by,version) VALUES (?,?,?,?,?,?,?,?,'REQUESTED',?,1)",
    id,a.cell(),a.facility(),x.get("rosterId"),r.shiftId(),r.staffId(),r.colleagueStaffId(),r.reason().strip(),a.id());
   db.audit(a,cmd,"ROSTERSWAP",id,"REQUEST",null,"REQUESTED",1,m("shiftId",r.shiftId().toString(),"staffId",r.staffId().toString()));
   return new Reply(201,db.one("SELECT * FROM medicuria_hr.roster_swap_requests WHERE id=?",id));
  });
 }
 /** An independent roster reviewer, the roster approver, or the head of the department once the roster is published (setting) decides. Approval re-points the shift; on a PUBLISHED roster the whole roster is re-checked (rest, overlap, overtime, coverage) and the approval is refused when it would break it. */
 public Reply decideSwap(Actor a,UUID cmd,UUID id,Decision d){
  return db.command(a,cmd,"ROSTER_SWAP_DECIDE|"+id,d,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.roster_swap_requests WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   UUID rosterId=(UUID)x.get("rosterId");
   Map<String,Object> ro=roster(rosterId);
   boolean byHead=DepartmentService.requireSwapDecider(db,a,ro);
   if(((Number)x.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"REQUESTED".equals(x.get("status")))throw new Violation("invalid_transition");
   HrLimits.alone(db,a,"roster_swap_requests",x,x.get("requestedBy"),"decider_must_be_independent");   // the roster rule, stamped on the request (V1580)
   if(DepartmentService.isSelf(db,x.get("staffId"),x.get("colleagueStaffId")))throw new Violation("decider_is_subject");   // never one's own swap, whoever asked for it
   if(!d.approve()&&(d.note()==null||d.note().isBlank()))throw new Violation("reason_required");
   UUID shift=(UUID)x.get("shiftId");
   if(d.approve()){
    if(!List.of("DRAFT","SUBMITTED","PUBLISHED").contains(ro.get("status")))throw new Violation("roster_conflict",List.of("ROSTER_REPLACED"));   // nobody works by a roster that was replaced or returned
    if(byHead&&!DepartmentService.inDepartment(db,x.get("colleagueStaffId"),ro.get("departmentId")))throw new Violation("roster_conflict",List.of("STAFF_NOT_IN_DEPARTMENT"));
    List<Map<String,Object>> sh=db.rows("SELECT staff_id,starts_at FROM medicuria_hr.roster_shifts WHERE id=? FOR UPDATE",shift);
    if(sh.isEmpty()||!String.valueOf(x.get("staffId")).equals(String.valueOf(sh.getFirst().get("staffId"))))throw new Violation("invalid_transition");
    if(!db.rows("SELECT 1 FROM medicuria_hr.roster_shifts WHERE roster_id=? AND staff_id=? AND starts_at=(SELECT starts_at FROM medicuria_hr.roster_shifts WHERE id=?) AND id<>?",rosterId,x.get("colleagueStaffId"),shift,shift).isEmpty())
     throw new Violation("roster_conflict",List.of("OVERLAP:"+x.get("colleagueStaffId")));
    // the colleague may have left or gone on leave since the request
    if(db.rows("SELECT 1 FROM medicuria_hr.staff WHERE id=? AND status='ACTIVE'",x.get("colleagueStaffId")).isEmpty())throw new Violation("roster_conflict",List.of("STAFF_NOT_ACTIVE"));
    Date day=Date.valueOf(Instant.parse((String)sh.getFirst().get("startsAt")).atZone(db.zone()).toLocalDate());
    if(!db.rows("SELECT 1 FROM medicuria_hr.leave_requests WHERE staff_id=? AND status='APPROVED' AND from_date<=? AND to_date>=?",x.get("colleagueStaffId"),day,day).isEmpty())
     throw new Violation("roster_conflict",List.of("ON_APPROVED_LEAVE"));
    db.jdbc.update("UPDATE medicuria_hr.roster_shifts SET staff_id=? WHERE id=?",x.get("colleagueStaffId"),shift);
    if("PUBLISHED".equals(ro.get("status"))){
     List<String> p=problems(rosterId,ro);
     if(!p.isEmpty())throw new Violation(codeFor(p),p);
    }
   }
   String to=d.approve()?"APPROVED":"REJECTED";
   db.jdbc.update("UPDATE medicuria_hr.roster_swap_requests SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE id=?",to,a.id(),d.note(),id);
   db.audit(a,cmd,"ROSTERSWAP",id,d.approve()?"APPROVE":"REJECT","REQUESTED",to,d.expectedVersion()+1,m("shiftId",shift.toString()));
   if(d.approve())db.audit(a,cmd,"ROSTER",rosterId,"SWAP_SHIFT",(String)ro.get("status"),(String)ro.get("status"),((Number)ro.get("version")).longValue(),m("shiftId",shift.toString(),"swapId",id.toString()));
   return new Reply(200,db.one("SELECT * FROM medicuria_hr.roster_swap_requests WHERE id=?",id));
  });
 }
 /** Swap requests, newest first. A staffId filter matches requests made by that person and requests asking them to cover. Everybody may read the ones of their own staff file. */
 public Map<String,Object> listSwaps(Actor a,UUID staff,String status,int page,int size){
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();StringBuilder w=new StringBuilder(" WHERE true");
   if(staff==null||!a.has(Perm.SELF_PROFILE)||!db.ownRecord(staff))ownDepartmentsOnly(a,w,args,"ro.department_id");
   if(staff!=null){w.append(" AND (w.staff_id=? OR w.colleague_staff_id=?)");args.add(staff);args.add(staff);}
   if(status!=null){w.append(" AND w.status=?");args.add(status);}
   String f=" FROM medicuria_hr.roster_swap_requests w JOIN medicuria_hr.staff s1 ON s1.id=w.staff_id JOIN medicuria_hr.staff s2 ON s2.id=w.colleague_staff_id JOIN medicuria_hr.roster_shifts sh ON sh.id=w.shift_id JOIN medicuria_hr.rosters ro ON ro.id=w.roster_id";
   long total=db.jdbc.queryForObject("SELECT count(*)"+f+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   return db.pageOf(db.rows("SELECT w.id,w.roster_id,ro.department_id,ro.status AS roster_status,w.shift_id,w.staff_id,w.colleague_staff_id,w.reason,w.status,w.requested_by,w.decided_by,w.decision_note,w.version,s1.staff_number,s1.family_name,s1.given_name,s2.staff_number AS colleague_staff_number,s2.family_name AS colleague_family_name,s2.given_name AS colleague_given_name,w.colleague_accepted_at,sh.starts_at,sh.ends_at"+f+w+
    " ORDER BY w.created_at DESC,w.id LIMIT ? OFFSET ?",args.toArray()),page,size,total);
  });
 }
 /**
  * Shift-authority feed. A person has shift authority ONLY while: the roster is PUBLISHED (independently reviewed), the staff record is
  * ACTIVE with an opaque P03 user_ref, an approved leave does not cover the shift day, and any overtime shift is independently authorised, and the roster reviewer is not the staff member themself (SELF_REVIEWED is withheld).
  * It carries NO permissions: privileges stay with P03 and the consumer intersects them. Time is the server clock, never a request field.
  * CONFIDENTIAL staff are invisible without the confidential grant (fail closed: absence means no authority).
  */
 public Map<String,Object> shiftAuthority(Actor a,int horizonMinutes){
  a.require(Perm.SHIFT_AUTHORITY_READ);
  if(horizonMinutes<1||horizonMinutes>44640)throw new Violation("invalid_pagination");
  java.time.Instant now=db.clock.instant();
  return db.scoped(a,()->{
   String leave="EXISTS(SELECT 1 FROM medicuria_hr.leave_requests l WHERE l.staff_id=st.id AND l.status='APPROVED' "+
    "AND l.from_date<=(s.starts_at AT TIME ZONE ?)::date AND l.to_date>=(s.starts_at AT TIME ZONE ?)::date)";
   String from="FROM medicuria_hr.roster_shifts s JOIN medicuria_hr.rosters r ON r.id=s.roster_id JOIN medicuria_hr.staff st ON st.id=s.staff_id "+
    "WHERE r.status='PUBLISHED' AND st.user_ref IS NOT NULL AND s.ends_at>? AND s.starts_at<? ";
   Timestamp lo=Timestamp.from(now),hi=Timestamp.from(now.plusSeconds(horizonMinutes*60L));
   // approved_by/approved_at = the independent roster reviewer (never the roster creator): the issuer needs a maker-checker identity and must refuse approved_by = actor_id
   List<Map<String,Object>> rows=db.rows("SELECT st.user_ref AS actor_id,s.id AS shift_id,r.id AS roster_id,r.revision,r.period_start,s.starts_at,s.ends_at,r.reviewed_by AS approved_by,r.reviewed_at AS approved_at "+
    from+"AND st.status='ACTIVE' AND (NOT s.overtime OR s.overtime_authorized_by IS NOT NULL) AND NOT "+leave+" AND r.reviewed_by IS DISTINCT FROM st.user_ref ORDER BY st.user_ref,s.starts_at",
    lo,hi,db.zone().getId(),db.zone().getId());
   // shifts on a PUBLISHED roster that are deliberately NOT authorised, with a closed reason code, so an issuer can revoke an existing grant and explain why
   List<Map<String,Object>> withheld=db.rows("SELECT st.user_ref AS actor_id,s.id AS shift_id,r.id AS roster_id,r.revision,s.starts_at,s.ends_at,"+
    "CASE WHEN st.status<>'ACTIVE' THEN 'STAFF_NOT_ACTIVE' WHEN "+leave+" THEN 'ON_APPROVED_LEAVE' WHEN r.reviewed_by IS NOT DISTINCT FROM st.user_ref THEN 'SELF_REVIEWED' ELSE 'OVERTIME_NOT_AUTHORIZED' END AS reason "+
    from+"AND (st.status<>'ACTIVE' OR "+leave+" OR r.reviewed_by IS NOT DISTINCT FROM st.user_ref OR (s.overtime AND s.overtime_authorized_by IS NULL)) ORDER BY st.user_ref,s.starts_at",
    db.zone().getId(),db.zone().getId(),lo,hi,db.zone().getId(),db.zone().getId());
   // People whom HR has stopped, whether or not a shift names them: suspended, left, or the last verified licence ran out and no renewal is waiting.
   // Somebody whose licence HR never recorded, or who is still being taken on, is not in this list; nor is a person with another active file here.
   List<Map<String,Object>> stopped=db.rows("SELECT st.user_ref AS actor_id,min(CASE st.status WHEN 'SUSPENDED' THEN 'SUSPENDED' WHEN 'TERMINATED' THEN 'LEFT' ELSE 'LICENCE_EXPIRED' END) AS reason "+
    "FROM medicuria_hr.staff st WHERE st.user_ref IS NOT NULL AND ((st.status IN ('SUSPENDED','TERMINATED') "+
    "AND NOT EXISTS(SELECT 1 FROM medicuria_hr.staff o WHERE o.user_ref=st.user_ref AND o.status='ACTIVE')) OR (st.status='ACTIVE' "+
    "AND EXISTS(SELECT 1 FROM medicuria_hr.staff_credentials c WHERE c.staff_id=st.id AND c.kind IN ('LICENCE','REGISTRATION') AND c.status='VERIFIED' AND c.expires_on<(?::timestamptz AT TIME ZONE ?)::date) "+
    "AND NOT EXISTS(SELECT 1 FROM medicuria_hr.staff_credentials c WHERE c.staff_id=st.id AND c.kind IN ('LICENCE','REGISTRATION') AND c.status IN ('VERIFIED','PENDING') "+
    "AND (c.expires_on IS NULL OR c.expires_on>=(?::timestamptz AT TIME ZONE ?)::date)))) GROUP BY st.user_ref ORDER BY st.user_ref",lo,db.zone().getId(),lo,db.zone().getId());
   // Approved leave that is not over, whatever time was asked for: a booking weeks ahead must know who is away. No kind of leave, reason or name.
   List<Map<String,Object>> absences=snake(db.rows("SELECT l.id AS leave_id,st.user_ref AS actor_id,l.from_date,l.to_date FROM medicuria_hr.leave_requests l JOIN medicuria_hr.staff st ON st.id=l.staff_id "+
    "WHERE l.status='APPROVED' AND st.user_ref IS NOT NULL AND l.to_date>=(?::timestamptz AT TIME ZONE ?)::date ORDER BY st.user_ref,l.from_date,l.id",lo,db.zone().getId()));
   rows=snake(rows);withheld=snake(withheld);stopped=snake(stopped);   // the published contract (and the M25 ShiftAuthorityFeed parser) is snake_case
   return m("generatedAt",now.toString(),"horizonMinutes",horizonMinutes,"validForSeconds",300,"source","M24_PUBLISHED_ROSTER","carriesPermissions",false,
    "snapshotDigest",digest(rows,withheld,stopped,absences),"shifts",rows,"withheld",withheld,"notAllowedToWork",stopped,"absences",absences);
  });
 }
 private static List<Map<String,Object>> snake(List<Map<String,Object>> in){
  List<Map<String,Object>> out=new ArrayList<>();
  for(Map<String,Object> r:in){
   Map<String,Object> o=new LinkedHashMap<>();
   for(var e:r.entrySet())o.put(e.getKey().replaceAll("([A-Z])","_$1").toLowerCase(Locale.ROOT),e.getValue());
   out.add(o);
  }
  return out;
 }
 /** Deterministic SHA-256 over the grant-relevant content, so a consumer can detect an unchanged snapshot without diffing rows. */
 private static String digest(List<Map<String,Object>> rows,List<Map<String,Object>> withheld,List<Map<String,Object>> stopped,List<Map<String,Object>> absences){
  try{
   java.security.MessageDigest md=java.security.MessageDigest.getInstance("SHA-256");
   md.update(("S"+rows+"W"+withheld+"N"+stopped+"A"+absences).getBytes(java.nio.charset.StandardCharsets.UTF_8));
   return HexFormat.of().formatHex(md.digest());
  }catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 /** One roster with its shifts, and whether this reader may approve it. A head or assistant reads the own department only. */
 public Map<String,Object> getRoster(Actor a,UUID id){
  return db.scoped(a,()->{
   Map<String,Object> r=new LinkedHashMap<>(roster(id));
   DepartmentService.requireRosterReader(db,a,r.get("departmentId"));
   // Tells the screen that the reader made this roster, so Approve and publish can show why it is refused (the review itself still refuses it).
   r.put("createdByMe",a.id().equals(r.get("createdBy")));
   r.put("preparedByMe",DepartmentService.prepared(db,a,id));
   r.put("canApprove","SUBMITTED".equals(r.get("status"))&&DepartmentService.approves(db,a)&&(!Boolean.TRUE.equals(r.get("preparedByMe"))||HrLimits.oneIsEnough(r)));
   r.put("shifts",db.rows("SELECT s.id,s.template_id,t.code AS template_code,s.staff_id,st.staff_number,st.staff_id AS sign_in_id,st.given_name,st.family_name,s.starts_at,s.ends_at,s.overtime,s.overtime_authorized_by,"+
    // Leave approved after the roster was published. Only the fact: the kind of leave and its reason stay with the leave request.
    "EXISTS(SELECT 1 FROM medicuria_hr.leave_requests l WHERE l.staff_id=s.staff_id AND l.status='APPROVED' AND l.from_date<=(s.starts_at AT TIME ZONE ?)::date AND l.to_date>=(s.starts_at AT TIME ZONE ?)::date) AS on_leave "+
    "FROM medicuria_hr.roster_shifts s JOIN medicuria_hr.shift_templates t ON t.id=s.template_id LEFT JOIN medicuria_hr.staff st ON st.id=s.staff_id WHERE s.roster_id=? ORDER BY s.starts_at,st.family_name NULLS LAST",db.zone().getId(),db.zone().getId(),id));
   return r;
  });
 }
 /** Without hospital-wide roster reading, a head or assistant sees the own department only, and everybody else is refused. */
 private void ownDepartmentsOnly(Actor a,StringBuilder where,List<Object> args,String column){
  if(!a.has(Perm.ROSTER_READ))ledDepartmentsOnly(a,where,args,column);
 }
 /** Limits a list to the departments the caller leads; refused when they lead none. */
 private void ledDepartmentsOnly(Actor a,StringBuilder where,List<Object> args,String column){
  List<UUID> own=DepartmentService.led(db,a);
  if(own.isEmpty())throw new Violation("permission_denied");
  where.append(" AND ").append(column).append(" IN (").append(String.join(",",Collections.nCopies(own.size(),"?"))).append(")");
  args.addAll(own);
 }
 /** The rosters. Without hospital-wide roster reading, only those of the departments the caller leads. */
 public Map<String,Object> listRosters(Actor a,UUID department,String status,int page,int size){
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();StringBuilder w=new StringBuilder(" WHERE true");
   ownDepartmentsOnly(a,w,args,"r.department_id");
   if(department!=null){w.append(" AND r.department_id=?");args.add(department);}
   if(status!=null){w.append(" AND r.status=?");args.add(status);}
   String from=" FROM medicuria_hr.rosters r JOIN medicuria_hr.departments d ON d.id=r.department_id";
   long total=db.jdbc.queryForObject("SELECT count(*)"+from+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   return db.pageOf(db.rows("SELECT r.id,r.department_id,d.code AS department_code,d.name AS department_name,r.period_start,r.period_end,r.revision,r.status,r.created_by,r.submitted_by,r.submitted_as,r.reviewed_by,r.review_note,r.version"+from+w+" ORDER BY r.period_start DESC,d.code,r.revision DESC LIMIT ? OFFSET ?",args.toArray()),page,size,total);
  });
 }

 // ---------------------------------------------------------------- attendance
 private UUID insertAttendance(Actor a,UUID cmd,AttendanceRequest r,UUID corrects){
  if(r==null||r.staffId()==null||r.workDate()==null||r.clockIn()==null||(r.clockOut()!=null&&!r.clockOut().isAfter(r.clockIn())))throw new Violation("invalid_attendance");
  String src=r.source()==null?"MANUAL":r.source();
  if(!List.of("DEVICE","IMPORT","MANUAL").contains(src))throw new Violation("invalid_attendance");
  if(r.importRef()!=null&&r.importRef().length()>80)throw new Violation("invalid_attendance");
  if(db.rows("SELECT 1 FROM medicuria_hr.staff WHERE id=?",r.staffId()).isEmpty())throw new Violation("not_found");
  return persistAttendance(a,cmd,r,corrects,src);
 }
 /** Writes a new record and its audit row. A correction is a new record that names the old one. */
 private UUID persistAttendance(Actor a,UUID cmd,AttendanceRequest r,UUID corrects,String src){
  UUID id=UUID.randomUUID();
  db.jdbc.update("INSERT INTO medicuria_hr.attendance_records(id,cell_id,facility_id,staff_id,work_date,clock_in,clock_out,source,import_ref,status,corrects_id,captured_by,version) VALUES (?,?,?,?,?,?,?,?,?,'CAPTURED',?,?,1)",
   id,a.cell(),a.facility(),r.staffId(),Date.valueOf(r.workDate()),Timestamp.from(r.clockIn()),r.clockOut()==null?null:Timestamp.from(r.clockOut()),src,r.importRef(),corrects,a.id());
  db.audit(a,cmd,"ATTENDANCE",id,corrects==null?"CAPTURE":"CORRECT",null,"CAPTURED",1,m("source",src));
  return id;
 }
 /**
  * The times of a person's own approved correction request (SelfRequestService) become a record that waits for review like any other. An entry
  * of that day that is not approved yet is corrected and kept; approved hours are never touched here. A time not given stays as it was.
  */
 void captureOwnRequest(Actor a,UUID cmd,UUID staffId,LocalDate day,LocalTime in,LocalTime out,String note){
  List<Map<String,Object>> old=db.rows("SELECT * FROM medicuria_hr.attendance_records WHERE staff_id=? AND work_date=? AND status IN ('CAPTURED','DISPUTED') ORDER BY clock_in DESC,id LIMIT 1 FOR UPDATE",staffId,Date.valueOf(day));
  Map<String,Object> x=old.isEmpty()?null:old.getFirst();ZoneId z=db.zone(a);
  Instant from=in!=null?day.atTime(in).atZone(z).toInstant():x==null?null:Instant.parse((String)x.get("clockIn"));
  if(from==null)throw new Violation("invalid_attendance",List.of("TIME_IN_REQUIRED"));
  Instant to=out==null?(x==null||x.get("clockOut")==null?null:Instant.parse((String)x.get("clockOut"))):outAfter(day,from,out,z);
  UUID id=insertAttendance(a,cmd,new AttendanceRequest(staffId,day,from,to,"MANUAL",null),x==null?null:(UUID)x.get("id"));
  db.jdbc.update("UPDATE medicuria_hr.attendance_records SET note=? WHERE id=?",note,id);
  if(x==null)return;
  long v=((Number)x.get("version")).longValue()+1;
  db.jdbc.update("UPDATE medicuria_hr.attendance_records SET status='CORRECTED',version=version+1 WHERE id=?",x.get("id"));
  db.audit(a,cmd,"ATTENDANCE",(UUID)x.get("id"),"CORRECTED",(String)x.get("status"),"CORRECTED",v,m("replacedBy",id.toString()));
 }
 /**
  * Approved overtime becomes an attendance record of its own that waits for review; the entry of the ordinary shift stays. Nothing is written when
  * the recorded hours of that person already hold the whole time.
  */
 void captureOvertime(Actor a,UUID cmd,UUID staffId,LocalDate day,LocalTime in,LocalTime out,String note){
  ZoneId z=db.zone(a);
  Instant from=day.atTime(in).atZone(z).toInstant(),to=outAfter(day,from,out,z);
  if(!db.rows("SELECT 1 FROM medicuria_hr.attendance_records WHERE staff_id=? AND status IN ('CAPTURED','APPROVED') AND clock_in<=? AND clock_out>=?",staffId,Timestamp.from(from),Timestamp.from(to)).isEmpty())return;
  UUID id=insertAttendance(a,cmd,new AttendanceRequest(staffId,day,from,to,"MANUAL",null),null);
  db.jdbc.update("UPDATE medicuria_hr.attendance_records SET note=? WHERE id=?",note,id);
 }
 /** The time out after the time in: a night shift, or work past midnight, ends on the next day. */
 private static Instant outAfter(LocalDate day,Instant from,LocalTime out,ZoneId z){
  Instant same=day.atTime(out).atZone(z).toInstant();
  return same.isAfter(from)?same:day.plusDays(1).atTime(out).atZone(z).toInstant();
 }
 public Reply capture(Actor a,UUID cmd,AttendanceRequest r){
  a.require(Perm.ATTENDANCE_CAPTURE);
  return db.command(a,cmd,"ATT_CAPTURE",r,()->new Reply(201,db.one("SELECT * FROM medicuria_hr.attendance_records WHERE id=?",insertAttendance(a,cmd,r,null))));
 }
 /** Idempotent bulk import: a repeated importRef is skipped, never duplicated. */
 public Reply importBatch(Actor a,UUID cmd,ImportRequest r){
  a.require(Perm.ATTENDANCE_CAPTURE);
  return db.command(a,cmd,"ATT_IMPORT",r,()->{
   if(r==null||r.records()==null||r.records().isEmpty()||r.records().size()>1000)throw new Violation("invalid_import");
   int inserted=0,skipped=0;
   for(AttendanceRequest x:r.records()){
    if(x==null||x.importRef()==null||x.importRef().isBlank())throw new Violation("invalid_import",List.of("IMPORT_REF_REQUIRED"));
    if(!db.rows("SELECT 1 FROM medicuria_hr.attendance_records WHERE source='IMPORT' AND import_ref=?",x.importRef()).isEmpty()){skipped++;continue;}
    insertAttendance(a,cmd,new AttendanceRequest(x.staffId(),x.workDate(),x.clockIn(),x.clockOut(),"IMPORT",x.importRef()),null);inserted++;
   }
   return new Reply(200,m("inserted",inserted,"skipped",skipped));
  });
 }
 private Map<String,Object> lockAtt(UUID id,long expected){
  List<Map<String,Object>> r=db.rows("SELECT * FROM medicuria_hr.attendance_records WHERE id=? FOR UPDATE",id);
  if(r.isEmpty())throw new Violation("not_found");
  if(((Number)r.getFirst().get("version")).longValue()!=expected)throw new Violation("stale_version");
  return r.getFirst();
 }
 /** Marks a captured record as disputed, with a reason. It cannot be approved then; it is corrected by a new record. */
 public Reply dispute(Actor a,UUID cmd,UUID id,DisputeRequest d){
  a.require(Perm.ATTENDANCE_CAPTURE);
  return db.command(a,cmd,"ATT_DISPUTE|"+id,d,()->{
   Map<String,Object> x=lockAtt(id,d.expectedVersion());
   if(!"CAPTURED".equals(x.get("status")))throw new Violation("invalid_transition");
   if(d.note()==null||d.note().isBlank()||d.note().length()>300)throw new Violation("reason_required");
   db.jdbc.update("UPDATE medicuria_hr.attendance_records SET status='DISPUTED',note=?,version=version+1 WHERE id=?",d.note().strip(),id);
   db.audit(a,cmd,"ATTENDANCE",id,"DISPUTE","CAPTURED","DISPUTED",d.expectedVersion()+1,m());
   return new Reply(200,db.one("SELECT * FROM medicuria_hr.attendance_records WHERE id=?",id));
  });
 }
 /** A correction is a NEW record linked to the original; the original is marked CORRECTED and kept. */
 public Reply correct(Actor a,UUID cmd,UUID id,CorrectionRequest c){
  a.require(Perm.ATTENDANCE_CAPTURE);
  return db.command(a,cmd,"ATT_CORRECT|"+id,c,()->{
   Map<String,Object> x=lockAtt(id,c.expectedVersion());
   if(!List.of("CAPTURED","DISPUTED").contains(x.get("status")))throw new Violation("invalid_transition");
   if(c.note()==null||c.note().isBlank()||c.note().length()>300)throw new Violation("reason_required");
   UUID nid=insertAttendance(a,cmd,new AttendanceRequest((UUID)x.get("staffId"),LocalDate.parse((String)x.get("workDate")),c.clockIn(),c.clockOut(),"MANUAL",null),id);
   db.jdbc.update("UPDATE medicuria_hr.attendance_records SET status='CORRECTED',version=version+1 WHERE id=?",id);
   db.jdbc.update("UPDATE medicuria_hr.attendance_records SET note=? WHERE id=?",c.note().strip(),nid);
   db.audit(a,cmd,"ATTENDANCE",id,"CORRECTED",(String)x.get("status"),"CORRECTED",c.expectedVersion()+1,m("replacedBy",nid.toString()));
   return new Reply(201,db.one("SELECT * FROM medicuria_hr.attendance_records WHERE id=?",nid));
  });
 }
 /**
  * Another person approves or returns the hours; never the person themselves, and the one who entered them only where roster_second_person_required
  * was off (V1565). Refused while a live pay run
  * already covers that day.
  */
 public Reply decideAttendance(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.ATTENDANCE_REVIEW);
  return db.command(a,cmd,"ATT_DECIDE|"+id,d,()->{
   Map<String,Object> x=lockAtt(id,d.expectedVersion());
   if(!"CAPTURED".equals(x.get("status")))throw new Violation("invalid_transition");
   boolean alone=HrLimits.alone(db,a,"attendance_records",x,x.get("capturedBy"),"reviewer_must_be_independent");
   if(DepartmentService.isSelf(db,x.get("staffId")))throw new Violation("decider_is_subject");   // nor one's own hours, whoever entered them (V1543)
   if(x.get("clockOut")==null)throw new Violation("invalid_attendance",List.of("OPEN_RECORD"));
   if(!d.approve()){
    if(d.note()==null||d.note().isBlank())throw new Violation("reason_required");
    db.jdbc.update("UPDATE medicuria_hr.attendance_records SET status='DISPUTED',note=?,decided_by=?,decided_at=clock_timestamp(),version=version+1 WHERE id=?",d.note().strip(),a.id(),id);
    db.audit(a,cmd,"ATTENDANCE",id,"RETURN","CAPTURED","DISPUTED",d.expectedVersion()+1,alone?m("singlePerson",true):m());
   }else{
    // same rule as a pay adjustment: approved hours must reach a run, so refuse while a live run covers this day for this employee's employer and country
    LocalDate day=LocalDate.parse((String)x.get("workDate"));
    for(Map<String,Object> p:db.rows("SELECT p.id FROM medicuria_hr.pay_periods p WHERE ? BETWEEN p.period_start AND p.period_end AND EXISTS(SELECT 1 FROM medicuria_hr.contracts c "+
      "WHERE c.staff_id=? AND c.status IN ('ACTIVE','SUPERSEDED','ENDED') AND c.effective_from<=p.period_end AND (c.effective_to IS NULL OR c.effective_to>=p.period_start) AND c.employer_code=p.employer_code AND c.country_code=p.country_code) FOR SHARE OF p",Date.valueOf(day),x.get("staffId")))
     if(!db.rows("SELECT 1 FROM medicuria_hr.payroll_runs WHERE period_id=? AND status IN ('CALCULATED','SUBMITTED','APPROVED','RECONCILED')",p.get("id")).isEmpty())throw new Violation("run_already_live");
    // one worked minute is approved once; V005 repeats this check for writes that bypass the service
    db.lockAttendance((UUID)x.get("staffId"));
    Timestamp in=Timestamp.from(Instant.parse((String)x.get("clockIn"))),out=Timestamp.from(Instant.parse((String)x.get("clockOut")));
    List<Map<String,Object>> clash=db.rows("SELECT id FROM medicuria_hr.attendance_records WHERE staff_id=? AND status='APPROVED' AND clock_in<? AND clock_out>? ORDER BY clock_in,id LIMIT 10",x.get("staffId"),out,in);
    if(!clash.isEmpty())throw new Violation("attendance_overlap",clash.stream().map(o->"RECORD:"+o.get("id")).toList());
    db.jdbc.update("UPDATE medicuria_hr.attendance_records SET status='APPROVED',decided_by=?,decided_at=clock_timestamp(),version=version+1 WHERE id=?",a.id(),id);
    db.audit(a,cmd,"ATTENDANCE",id,"APPROVE","CAPTURED","APPROVED",d.expectedVersion()+1,alone?m("singlePerson",true):m());
   }
   return new Reply(200,db.one("SELECT * FROM medicuria_hr.attendance_records WHERE id=?",id));
  });
 }
 /** Approved records that overlap, which can only predate V005. They are never rewritten: payroll counts the shared time once and a reviewer checks periods already paid. */
 /** Distinct staff with a clock-in, or an entry at the gate, in the last hours (setting on_duty_window_hours, 24 by default) and no exit: a count only (m24:on_duty_read), never names or times. */
 public Map<String,Object> onDutyNow(Actor a){
  a.require(Perm.ON_DUTY_READ);
  return db.scoped(a,()->{
   Long n=db.jdbc.queryForObject("SELECT count(DISTINCT p.staff_id) FROM (SELECT r.staff_id,r.clock_in AS came FROM medicuria_hr.attendance_records r WHERE r.clock_out IS NULL"+
    " AND NOT EXISTS(SELECT 1 FROM medicuria_hr.attendance_records c WHERE c.corrects_id=r.id)"+
    // an open gate visit has no attendance record yet: that is written at the exit
    " UNION ALL SELECT v.staff_id,v.entered_at FROM medicuria_hr.gate_visits v WHERE v.exited_at IS NULL) p"+
    " WHERE p.came<=clock_timestamp() AND p.came>clock_timestamp()-make_interval(hours=>?)",Long.class,HrLimits.number(db,"on_duty_window_hours"));
   Map<String,Object> m=new java.util.LinkedHashMap<>();m.put("onDuty",n==null?0L:n);m.put("asOf",java.time.Instant.now().toString());
   return m;
  });
 }
 /**
  * Unit roster for one day (Reception "Team & roster", drawing 4-reception.html): who is rostered on a PUBLISHED roster of one
  * department (unit = department code) on a hospital-local date. The date is read in the facility time zone (db.zone()).
  * Permission: m24:roster_read may read any unit of the facility; any other linked staff member (staff:self_profile) may read
  * ONLY their own department, and may leave unit empty to mean "my unit". Facility isolation and CONFIDENTIAL staff are enforced
  * by row-level security (hr_confidential_staff), so a hidden person simply does not appear. Read only: no state change, no audit row.
  * state, worked out at read time on the server clock: ON_LEAVE (approved leave covers the hospital day on which the shift starts), CLOCKED_IN (inside the gate, or an open, uncorrected
  * clock-in overlapping the shift), FINISHED (shift ended), UPCOMING (not started), DUE (started, no clock-in yet).
  */
 public Map<String,Object> unitShifts(Actor a,String date,String unit){
  if(!a.has(Perm.ROSTER_READ))a.require(Perm.SELF_PROFILE);
  final LocalDate day;
  try{day=date==null||date.isBlank()?LocalDate.now(db.clock.withZone(db.zone(a))):LocalDate.parse(date);}
  catch(java.time.format.DateTimeParseException bad){throw new Violation("invalid_field",List.of("date"));}
  if(unit!=null&&!unit.isBlank()&&!unit.matches("^[A-Z0-9_-]{1,32}$"))throw new Violation("invalid_field",List.of("unit"));
  return db.scoped(a,()->{
   // resolve the department: an explicit code, or the caller's own department
   List<Map<String,Object>> self=db.rows("SELECT * FROM medicuria_hr.self_staff()");
   UUID ownDept=self.size()==1?(UUID)self.getFirst().get("departmentId"):null;
   List<Map<String,Object>> dept=unit==null||unit.isBlank()
    ?(ownDept==null?List.of():db.rows("SELECT id,code,name FROM medicuria_hr.departments WHERE id=?",ownDept))
    :db.rows("SELECT id,code,name FROM medicuria_hr.departments WHERE code=?",unit);
   if(dept.isEmpty())throw new Violation(unit==null||unit.isBlank()?"staff_record_not_linked":"not_found");
   UUID deptId=(UUID)dept.getFirst().get("id");
   // without roster_read a person sees only their own unit
   if(!a.has(Perm.ROSTER_READ)&&!deptId.equals(ownDept))throw new Violation("permission_denied");
   Timestamp lo=Timestamp.from(day.atStartOfDay(db.zone()).toInstant()),hi=Timestamp.from(day.plusDays(1).atStartOfDay(db.zone()).toInstant());
   Timestamp now=Timestamp.from(db.clock.instant());
   List<Map<String,Object>> rows=db.rows(
    "SELECT st.id AS staff_id,st.staff_number,st.staff_id AS sign_in_id,st.given_name||' '||st.family_name AS display_name,p.title AS role,s.id AS shift_id,t.code AS shift_code,s.starts_at,s.ends_at,"+
    "CASE WHEN EXISTS(SELECT 1 FROM medicuria_hr.leave_requests l WHERE l.staff_id=st.id AND l.status='APPROVED' AND l.from_date<=(s.starts_at AT TIME ZONE ?)::date AND l.to_date>=(s.starts_at AT TIME ZONE ?)::date) THEN 'ON_LEAVE' "+
    " WHEN EXISTS(SELECT 1 FROM (SELECT ar.clock_in AS came FROM medicuria_hr.attendance_records ar WHERE ar.staff_id=st.id AND ar.clock_out IS NULL "+
    "  AND NOT EXISTS(SELECT 1 FROM medicuria_hr.attendance_records c WHERE c.corrects_id=ar.id) "+
    "  UNION ALL SELECT v.entered_at FROM medicuria_hr.gate_visits v WHERE v.staff_id=st.id AND v.exited_at IS NULL) i WHERE i.came<s.ends_at AND i.came>s.starts_at-make_interval(hours=>?)) THEN 'CLOCKED_IN' "+
    " WHEN s.ends_at<=? THEN 'FINISHED' WHEN s.starts_at>? THEN 'UPCOMING' ELSE 'DUE' END AS state "+
    "FROM medicuria_hr.roster_shifts s JOIN medicuria_hr.rosters r ON r.id=s.roster_id JOIN medicuria_hr.staff st ON st.id=s.staff_id "+
    "JOIN medicuria_hr.positions p ON p.id=st.position_id JOIN medicuria_hr.shift_templates t ON t.id=s.template_id "+
    "WHERE r.status='PUBLISHED' AND r.department_id=? AND s.starts_at<? AND s.ends_at>? AND st.status='ACTIVE' "+
    "ORDER BY s.starts_at,st.family_name,st.id",
    db.zone().getId(),db.zone().getId(),HrLimits.number(db,"shift_clock_in_window_hours"),now,now,deptId,hi,lo);
   return m("date",day.toString(),"timeZone",db.zone().getId(),"unit",m("code",dept.getFirst().get("code"),"name",dept.getFirst().get("name")),"items",rows);
  });
 }
 /**
  * Staff figures for the director overview (drawing 12): active staff by department, verified credentials expiring within withinDays
  * (1 to 365; without it the hospital's own setting hr_expiry_warning_days), and approved leave overlapping the current month. Counts only, no names; m24:on_duty_read.
  * The read itself is audited (STAFF_FIGURES / READ) in the same transaction.
  */
 public Map<String,Object> staffFigures(Actor a,Integer withinDays){
  a.require(Perm.ON_DUTY_READ);
  if(withinDays!=null&&(withinDays<1||withinDays>365))throw new Violation("invalid_range");
  return db.scoped(a,()->{
   int days=withinDays!=null?withinDays:(int)FacilitySettings.number(FacilitySettings.current(db),"hr_expiry_warning_days");
   Map<String,Object> m=new java.util.LinkedHashMap<>();
   // The database runs in UTC: its current_date is yesterday in the first hour of the hospital's day, and last month in the first hour of a month.
   String zone=db.zoneIdOrUtc(),today="CROSS JOIN (SELECT (now() AT TIME ZONE ?)::date AS day) t ";
   m.put("byDepartment",db.jdbc.queryForList("SELECT d.code,d.name,count(s.id) AS active FROM medicuria_hr.departments d LEFT JOIN medicuria_hr.staff s ON s.department_id=d.id AND s.status='ACTIVE' "+
    "GROUP BY d.code,d.name ORDER BY d.code"));
   m.put("withinDays",days);
   m.put("expiring",db.jdbc.queryForList("SELECT c.kind,count(*) AS count,min(c.expires_on) AS \"firstOn\" FROM medicuria_hr.staff_credentials c JOIN medicuria_hr.staff s ON s.id=c.staff_id AND s.status='ACTIVE' "+today+
    "WHERE c.status='VERIFIED' AND c.expires_on IS NOT NULL AND c.expires_on>=t.day AND c.expires_on<t.day+? GROUP BY c.kind ORDER BY c.kind",zone,days));
   m.put("absenceThisMonth",db.jdbc.queryForMap("SELECT count(DISTINCT l.staff_id) AS staff,COALESCE(sum((LEAST(l.to_date,(date_trunc('month',t.day)+interval '1 month -1 day')::date)-GREATEST(l.from_date,date_trunc('month',t.day)::date))+1),0) AS days "+
    "FROM medicuria_hr.leave_requests l "+today+"WHERE l.status='APPROVED' AND l.from_date<=(date_trunc('month',t.day)+interval '1 month -1 day')::date AND l.to_date>=date_trunc('month',t.day)::date",zone));
   m.put("onLeaveToday",db.jdbc.queryForObject("SELECT count(DISTINCT l.staff_id) FROM medicuria_hr.leave_requests l JOIN medicuria_hr.staff s ON s.id=l.staff_id AND s.status='ACTIVE' "+today+
    "WHERE l.status='APPROVED' AND t.day BETWEEN l.from_date AND l.to_date",Long.class,zone));
   m.put("attendanceThisMonth",attendanceThisMonth(ZoneId.of(zone)));
   m.put("asOf",java.time.Instant.now().toString());
   db.audit(a,UUID.randomUUID(),"STAFF_FIGURES",a.facility(),"READ",null,"READ",1,Map.of("withinDays",days));
   return m;
  });
 }
 /**
  * This month so far, for everybody, by the rules of {@link #staffWork}: arrivals after the planned start and ended shifts without a clock record.
  * While nobody clocked in this month both are null and recorded is false: an empty register does not mean that everybody came on time. A shift without a
  * clock record is never called an absence; an unjustified absence is one that Human Resources decided so on the absence register.
  */
 private Map<String,Object> attendanceThisMonth(ZoneId zone){
  // Late from the first whole minute after the hospital's tolerance (setting attendance_late_tolerance_minutes, 0 by default).
  int lateFrom=HrLimits.number(db,"attendance_late_tolerance_minutes")+1;
  Instant now=db.clock.instant();LocalDate first=LocalDate.ofInstant(now,zone).withDayOfMonth(1);Timestamp from=Timestamp.from(first.atStartOfDay(zone).toInstant()),at=Timestamp.from(now);
  Map<String,Object> x=db.jdbc.queryForMap("WITH clocked AS (SELECT r.staff_id,r.work_date,r.clock_in,r.clock_out FROM medicuria_hr.attendance_records r WHERE r.work_date>=? "+
    "AND NOT EXISTS(SELECT 1 FROM medicuria_hr.attendance_records c WHERE c.corrects_id=r.id) "+
    "UNION ALL SELECT v.staff_id,(v.entered_at AT TIME ZONE ?)::date,v.entered_at,NULL FROM medicuria_hr.gate_visits v WHERE v.exited_at IS NULL AND v.entered_at>=?),"+
   "due AS (SELECT s.staff_id,s.starts_at,s.ends_at,(s.starts_at AT TIME ZONE ?)::date AS day FROM medicuria_hr.roster_shifts s JOIN medicuria_hr.rosters r ON r.id=s.roster_id "+
    "WHERE r.status='PUBLISHED' AND s.staff_id IS NOT NULL AND s.starts_at>=? AND s.starts_at<=?),"+
   "came AS (SELECT d.*,(SELECT min(c.clock_in) FROM clocked c WHERE c.staff_id=d.staff_id AND c.clock_in<d.ends_at AND CASE WHEN c.clock_out IS NULL THEN c.work_date=d.day ELSE c.clock_out>d.starts_at END) AS arrived,"+
    "EXISTS(SELECT 1 FROM medicuria_hr.leave_requests l WHERE l.staff_id=d.staff_id AND l.status='APPROVED' AND d.day BETWEEN l.from_date AND l.to_date) AS away,"+
    "EXISTS(SELECT 1 FROM medicuria_hr.staff_records f WHERE f.staff_id=d.staff_id AND f.kind='absences' AND f.fields->>'date'=d.day::text) AS filed FROM due d) "+
   "SELECT (SELECT count(*) FROM clocked) AS clocks,count(*) FILTER(WHERE arrived>=starts_at+make_interval(mins=>?)) AS late,count(DISTINCT staff_id) FILTER(WHERE arrived>=starts_at+make_interval(mins=>?)) AS late_staff,"+
    "count(*) FILTER(WHERE arrived IS NULL AND ends_at<=? AND NOT away AND NOT filed) AS unclocked FROM came",
   Date.valueOf(first),zone.getId(),from,zone.getId(),from,at,lateFrom,lateFrom,at);
  Map<String,Object> filed=db.jdbc.queryForMap("SELECT count(*) FILTER(WHERE status IN ('UNJUSTIFIED','DEDUCTED','DISCIPLINE')) AS unjustified,count(*) FILTER(WHERE status IN ('FLAGGED','EXPLAINED')) AS undecided "+
   "FROM medicuria_hr.staff_records WHERE kind='absences' AND fields->>'kind' IN ('ABS','ABANDON') AND fields->>'date'>=? AND fields->>'date'<?",first.toString(),first.plusMonths(1).toString());
  boolean recorded=((Number)x.get("clocks")).longValue()>0;
  return m("recorded",recorded,"lateArrivals",recorded?x.get("late"):null,"lateStaff",recorded?x.get("late_staff"):null,"shiftsWithoutClockRecord",recorded?x.get("unclocked"):null,
   "unjustifiedAbsences",filed.get("unjustified"),"absencesToDecide",filed.get("undecided"));
 }
 /** Approved records of one person that share time. Payroll counts such time once; this list shows them so they can be corrected. */
 public Map<String,Object> attendanceOverlaps(Actor a){
  if(!a.has(Perm.ATTENDANCE_READ))a.require(Perm.ATTENDANCE_REVIEW);
  return db.scoped(a,()->{
   String f=" FROM medicuria_hr.attendance_records x JOIN medicuria_hr.attendance_records y ON y.staff_id=x.staff_id AND y.status='APPROVED' "+
    "AND (y.clock_in,y.id)>(x.clock_in,x.id) AND y.clock_in<x.clock_out JOIN medicuria_hr.staff s ON s.id=x.staff_id WHERE x.status='APPROVED'";
   long total=db.jdbc.queryForObject("SELECT count(*)"+f,Long.class);
   return db.pageOf(db.rows("SELECT s.id AS staff_id,s.staff_number,s.family_name,x.id AS first_id,x.work_date AS first_work_date,x.clock_in AS first_in,x.clock_out AS first_out,"+
    "y.id AS second_id,y.work_date AS second_work_date,y.clock_in AS second_in,y.clock_out AS second_out,"+
    "round(extract(epoch from least(x.clock_out,y.clock_out)-y.clock_in)/60)::int AS shared_minutes"+f+" ORDER BY x.clock_in DESC,x.id,y.id LIMIT 100"),0,100,total);
  });
 }
 /** The attendance records in a range of work dates. Needs m24:attendance_read or m24:attendance_review. */
 public Map<String,Object> listAttendance(Actor a,UUID staff,String status,LocalDate from,LocalDate to,int page,int size){
  if(!a.has(Perm.ATTENDANCE_READ))a.require(Perm.ATTENDANCE_REVIEW);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();StringBuilder w=new StringBuilder(" WHERE true");
   if(staff!=null){w.append(" AND r.staff_id=?");args.add(staff);}
   if(status!=null){w.append(" AND r.status=?");args.add(status);}
   if(from!=null){w.append(" AND r.work_date>=?");args.add(Date.valueOf(from));}
   if(to!=null){w.append(" AND r.work_date<=?");args.add(Date.valueOf(to));}
   String f=" FROM medicuria_hr.attendance_records r JOIN medicuria_hr.staff s ON s.id=r.staff_id";
   long total=db.jdbc.queryForObject("SELECT count(*)"+f+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   return db.pageOf(db.rows("SELECT r.id,r.staff_id,s.staff_number,s.family_name,r.work_date,r.clock_in,r.clock_out,r.source,r.status,r.note,r.corrects_id,r.captured_by,r.decided_by,r.decided_at,r.version"+f+w+
    " ORDER BY r.work_date DESC,s.family_name,r.id LIMIT ? OFFSET ?",args.toArray()),page,size,total);
  });
 }

 /** The longest period one reading of a person's work may cover: a month shown with its whole weeks. */
 private static final int MAX_WORK_DAYS=45;
 /**
  * One person's work in a period, for the staff file and its weekly summary: published shifts with the arrival, clock records, absences on file and
  * leave, and the totals of exactly those rows. Whoever reads the private part of a staff file reads all of it; the head or assistant of the
  * person's department reads shifts and leave only (attendance null). It needs no sign-in account: rosters name the staff file. Another person's is audited.
  */
 public Map<String,Object> staffWork(Actor a,UUID staffId,LocalDate from,LocalDate to){
  if(from==null||to==null||to.isBefore(from)||java.time.temporal.ChronoUnit.DAYS.between(from,to)>=MAX_WORK_DAYS)throw new Violation("invalid_range",List.of("from","to"));
  return db.scoped(a,()->{
   boolean own=db.ownRecord(staffId),full=own||a.readsPrivate();
   List<Map<String,Object>> found=db.rows("SELECT id,user_ref,department_id FROM medicuria_hr.staff WHERE id=?",staffId);
   // For anybody who may not read this person, a file that does not exist answers like one that does.
   if(!full&&(found.isEmpty()||!DepartmentService.led(db,a).contains((UUID)found.getFirst().get("departmentId"))))throw new Violation("permission_denied");
   if(found.isEmpty())throw new Violation("not_found");
   ZoneId zone=db.zone();Instant now=db.clock.instant();
   Timestamp lo=Timestamp.from(from.atStartOfDay(zone).toInstant()),hi=Timestamp.from(to.plusDays(1).atStartOfDay(zone).toInstant());
   List<Map<String,Object>> shifts=db.rows("SELECT s.id,s.starts_at,s.ends_at,s.overtime,t.code AS shift_code,d.name AS department_name FROM medicuria_hr.roster_shifts s "+
    "JOIN medicuria_hr.rosters r ON r.id=s.roster_id JOIN medicuria_hr.shift_templates t ON t.id=s.template_id JOIN medicuria_hr.departments d ON d.id=r.department_id "+
    "WHERE r.status='PUBLISHED' AND s.staff_id=? AND s.starts_at>=? AND s.starts_at<? ORDER BY s.starts_at,s.id",staffId,lo,hi);
   List<Map<String,Object>> leave=db.rows("SELECT l.id,t.code AS leave_type,t.paid,l.from_date,l.to_date,l.days,l.status FROM medicuria_hr.leave_requests l JOIN medicuria_hr.leave_types t ON t.id=l.leave_type_id "+
    "WHERE l.staff_id=? AND l.status IN ('SUBMITTED','APPROVED') AND l.from_date<=? AND l.to_date>=? ORDER BY l.from_date,l.id",staffId,Date.valueOf(to),Date.valueOf(from));
   long planned=0,leaveDays=0;
   for(var s:shifts)planned+=minutes(s,"startsAt","endsAt");
   for(LocalDate day=from;!day.isAfter(to);day=day.plusDays(1)){
    LocalDate d=day;
    if(leave.stream().anyMatch(l->"APPROVED".equals(l.get("status"))&&!LocalDate.parse((String)l.get("fromDate")).isAfter(d)&&!LocalDate.parse((String)l.get("toDate")).isBefore(d)))leaveDays++;
   }
   Map<String,Object> totals=m("shiftsPlanned",shifts.size(),"minutesPlanned",planned,"leaveDays",leaveDays);
   List<Map<String,Object>> attendance=null,absences=null;
   if(full){
    // A record that was corrected is replaced by its correction. One day more is read: a night shift may be clocked after midnight.
    List<Map<String,Object>> clocked=db.rows("SELECT r.id,r.work_date,r.clock_in,r.clock_out,r.source,r.status FROM medicuria_hr.attendance_records r WHERE r.staff_id=? AND r.work_date>=? AND r.work_date<=? "+
     "AND NOT EXISTS(SELECT 1 FROM medicuria_hr.attendance_records c WHERE c.corrects_id=r.id) "+
     "UNION ALL SELECT v.id,(v.entered_at AT TIME ZONE ?)::date,v.entered_at,NULL,'DEVICE','ON_SITE' FROM medicuria_hr.gate_visits v WHERE v.staff_id=? AND v.exited_at IS NULL AND v.entered_at>=? AND v.entered_at<? "+
     "ORDER BY 3,1",staffId,Date.valueOf(from),Date.valueOf(to.plusDays(1)),zone.getId(),staffId,lo,hi);
    long worked=0,open=0,late=0,missing=0,tolerance=HrLimits.number(db,"attendance_late_tolerance_minutes");
    for(var s:shifts){
     Instant start=Instant.parse((String)s.get("startsAt")),end=Instant.parse((String)s.get("endsAt"));
     String day=LocalDate.ofInstant(start,zone).toString();
     Instant arrived=clocked.stream().filter(c->{
      Instant in=Instant.parse((String)c.get("clockIn"));
      return in.isBefore(end)&&(c.get("clockOut")==null?day.equals(c.get("workDate")):Instant.parse((String)c.get("clockOut")).isAfter(start));
     }).map(c->Instant.parse((String)c.get("clockIn"))).findFirst().orElse(null);
     long after=arrived==null?0:Math.max(0,Duration.between(start,arrived).toMinutes());
     if(after<=tolerance)after=0;   // within the hospital's tolerance: not late; arrivedAt still gives the real time
     s.put("arrivedAt",arrived==null?null:arrived.toString());s.put("minutesLate",arrived==null?null:after);
     // Ended without any clock record: said as such, never called an absence. Human Resources decides what it was.
     boolean none=arrived==null&&!end.isAfter(now);
     s.put("withoutClockRecord",none);
     if(after>0)late++;
     if(none)missing++;
    }
    attendance=clocked.stream().filter(c->((String)c.get("workDate")).compareTo(to.toString())<=0).toList();
    for(var c:attendance)if(c.get("clockOut")==null)open++;else worked+=minutes(c,"clockIn","clockOut");
    absences=db.rows("SELECT id,fields->>'date' AS date,fields->>'kind' AS kind,status FROM medicuria_hr.staff_records WHERE staff_id=? AND kind='absences' AND fields->>'date'>=? AND fields->>'date'<=? ORDER BY fields->>'date',id",
     staffId,from.toString(),to.toString());
    totals.putAll(m("minutesWorked",worked,"clockRecordsOpen",open,"lateArrivals",late,"shiftsWithoutClockRecord",missing,"absencesRecorded",absences.size()));
   }
   if(!own)db.auditPrivateRead(a,staffId,full?"work":"roster,leave");
   Object account=found.getFirst().get("userRef");
   return m("staffId",staffId,"from",from.toString(),"to",to.toString(),"timeZone",zone.getId(),"asOf",now.toString(),"accountLinked",account!=null,"accountRef",full?account:null,
    "shifts",shifts,"leave",leave,"attendance",attendance,"absences",absences,"totals",totals);
  });
 }
 private static long minutes(Map<String,Object> row,String from,String to){return Duration.between(Instant.parse((String)row.get(from)),Instant.parse((String)row.get(to))).toMinutes();}

 // ---------------------------------------------------------------- leave
 public Reply createLeaveType(Actor a,UUID cmd,LeaveTypeRequest r){
  a.require(Perm.LEAVE_DECIDE);
  return db.command(a,cmd,"LEAVE_TYPE",r,()->{
   // A paid type without its own rate earns the hospital's days a year (setting leave_days_earned_per_year), one twelfth each month.
   String accrual=r!=null&&r.paid()&&(r.accrualPerMonth()==null||r.accrualPerMonth().isBlank())?BigDecimal.valueOf(FacilitySettings.number(FacilitySettings.current(db),"leave_days_earned_per_year"))
    .divide(BigDecimal.valueOf(12),4,java.math.RoundingMode.HALF_UP).toPlainString():r==null?null:r.accrualPerMonth();
   if(r==null||!Domain.validCode(r.code())||accrual==null||!accrual.matches("\\d{1,4}(\\.\\d{1,4})?")||r.maxBalance()==null||!r.maxBalance().matches("\\d{1,6}(\\.\\d{1,2})?"))throw new Violation("invalid_leave_type");
   if(!db.rows("SELECT 1 FROM medicuria_hr.leave_types WHERE code=?",r.code()).isEmpty())throw new Violation("duplicate_record");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.leave_types(id,cell_id,facility_id,code,paid,accrual_per_month,max_balance) VALUES (?,?,?,?,?,?,?)",id,a.cell(),a.facility(),r.code(),r.paid(),new BigDecimal(accrual),new BigDecimal(r.maxBalance()));
   db.audit(a,cmd,"LEAVETYPE",id,"CREATE",null,"ACTIVE",1,m("code",r.code()));
   return new Reply(201,db.one("SELECT * FROM medicuria_hr.leave_types WHERE id=?",id));
  });
 }
 /** Adds a public holiday, with its audit record. Needs m24:leave_decide. A date that is already a holiday is left as it is. */
 public Reply addHoliday(Actor a,UUID cmd,HolidayRequest r){
  a.require(Perm.LEAVE_DECIDE);
  return db.command(a,cmd,"HOLIDAY",r,()->{
   if(r==null||r.date()==null||r.name()==null||r.name().isBlank()||r.name().length()>120)throw new Violation("invalid_holiday");
   db.jdbc.update("INSERT INTO medicuria_hr.holidays(cell_id,facility_id,holiday_date,name) VALUES (?,?,?,?) ON CONFLICT DO NOTHING",a.cell(),a.facility(),Date.valueOf(r.date()),r.name().strip());
   db.audit(a,cmd,"HOLIDAY",UUID.nameUUIDFromBytes(r.date().toString().getBytes()),"ADD",null,"ACTIVE",1,m("date",r.date().toString()));
   return new Reply(201,m("date",r.date().toString(),"name",r.name().strip()));
  });
 }
 /** The hospital's public holidays between two days, both included. */
 Set<LocalDate> holidays(LocalDate from,LocalDate to){
  Set<LocalDate> s=new HashSet<>();
  for(Map<String,Object> h:db.rows("SELECT holiday_date FROM medicuria_hr.holidays WHERE holiday_date BETWEEN ? AND ?",Date.valueOf(from),Date.valueOf(to)))s.add(LocalDate.parse((String)h.get("holidayDate")));
  return s;
 }
 /** accrued (whole months since hire x rate, capped) minus approved paid days; unpaid types have no balance limit. */
 /** Null when the hire date is not known yet (V1542): nothing is counted from a date nobody confirmed. */
 BigDecimal balance(UUID staff,Map<String,Object> type,LocalDate asOf){
  Map<String,Object> s=db.one("SELECT hire_date,hire_date_known FROM medicuria_hr.staff WHERE id=?",staff);
  if(!Boolean.TRUE.equals(s.get("hireDateKnown")))return null;
  BigDecimal acc=Domain.accrued(LocalDate.parse((String)s.get("hireDate")),asOf,(BigDecimal)type.get("accrualPerMonth"),(BigDecimal)type.get("maxBalance"));
  BigDecimal used=db.jdbc.queryForObject("SELECT coalesce(sum(days),0) FROM medicuria_hr.leave_requests WHERE staff_id=? AND leave_type_id=? AND status IN ('APPROVED','SUBMITTED')",BigDecimal.class,staff,type.get("id"));
  return acc.subtract(used);
 }
 private static String plain(BigDecimal v){return v==null?null:v.toPlainString();}
 public Reply requestLeave(Actor a,UUID cmd,LeaveRequestIn r){
  a.require(Perm.LEAVE_REQUEST);
  return db.command(a,cmd,"LEAVE_REQUEST",r,()->insertLeave(a,cmd,r));
 }
 /** Own leave: the staff record is resolved from the token subject (staff.user_ref); no staff id is accepted, so nobody can request for another person. */
 public record SelfLeaveIn(UUID leaveTypeId,LocalDate fromDate,LocalDate toDate,String reason,UUID coverStaffId){
  public SelfLeaveIn(UUID leaveTypeId,LocalDate fromDate,LocalDate toDate){this(leaveTypeId,fromDate,toDate,null,null);}
 }
 /** The person asks for their own leave. The staff record comes from the account. */
 public Reply requestMyLeave(Actor a,UUID cmd,SelfLeaveIn r){
  a.require(Perm.SELF_PROFILE);
  return db.command(a,cmd,"LEAVE_REQUEST_SELF",r,()->{
   if(r==null)throw new Violation("invalid_leave");
   List<Map<String,Object>> own=db.rows("SELECT id FROM medicuria_hr.self_staff()");
   if(own.isEmpty())throw new Violation("staff_record_not_linked");
   return insertLeave(a,cmd,new LeaveRequestIn(UUID.fromString(String.valueOf(own.getFirst().get("id"))),r.leaveTypeId(),r.fromDate(),r.toDate(),r.reason(),r.coverStaffId()));
  });
 }
 public record SelfLeaveWithdrawIn(long expectedVersion,String reason){}
 /** The caller withdraws their own SUBMITTED leave request (phone "My leave", drawing 20). Never someone else's; never once decided. */
 public Reply withdrawMyLeave(Actor a,UUID cmd,UUID id,SelfLeaveWithdrawIn w){
  a.require(Perm.SELF_PROFILE);
  return db.command(a,cmd,"LEAVE_WITHDRAW_SELF|"+id,w,()->{
   if(w==null||w.reason()==null||w.reason().isBlank()||w.reason().strip().length()>300)throw new Violation("reason_required");
   List<Map<String,Object>> own=db.rows("SELECT id FROM medicuria_hr.self_staff()");
   if(own.isEmpty())throw new Violation("staff_record_not_linked");
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.leave_requests WHERE id=? AND staff_id=? FOR UPDATE",id,UUID.fromString(String.valueOf(own.getFirst().get("id"))));
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   if(((Number)x.get("version")).longValue()!=w.expectedVersion())throw new Violation("stale_version");
   if(!"SUBMITTED".equals(x.get("status")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE medicuria_hr.leave_requests SET status='CANCELLED',decision_note=?,version=version+1 WHERE id=?",w.reason().strip(),id);
   db.audit(a,cmd,"LEAVE",id,"WITHDRAW","SUBMITTED","CANCELLED",w.expectedVersion()+1,m());
   return new Reply(200,db.one("SELECT * FROM medicuria_hr.leave_requests WHERE id=?",id));
  });
 }
 /** The caller's own balances and latest 50 requests. */
 public Map<String,Object> myLeave(Actor a){
  a.require(Perm.SELF_PROFILE);
  return db.scoped(a,()->{
   List<Map<String,Object>> own=db.rows("SELECT id FROM medicuria_hr.self_staff()");
   if(own.isEmpty())return m("linked",false);
   Object sid=own.getFirst().get("id");
   UUID staff=UUID.fromString(String.valueOf(sid));
   List<Map<String,Object>> bal=new ArrayList<>();
   for(Map<String,Object> t:db.rows("SELECT * FROM medicuria_hr.leave_types ORDER BY code"))
    bal.add(m("leaveType",t.get("code"),"paid",t.get("paid"),"balance",plain(balance(staff,t,today()))));
   return m("linked",true,"noticeDays",FacilitySettings.number(FacilitySettings.current(db),"leave_notice_days"),
    "leaveTypes",db.rows("SELECT id,code,paid FROM medicuria_hr.leave_types ORDER BY code"),
    "balances",bal,
    "requests",db.rows("SELECT l.id,t.code AS leave_type,l.from_date,l.to_date,l.days,l.status,l.decision_note,"+END_REASON+",l.version FROM medicuria_hr.leave_requests l JOIN medicuria_hr.leave_types t ON t.id=l.leave_type_id WHERE l.staff_id=? ORDER BY l.from_date DESC LIMIT 50",staff));
  });
 }
 /** Counts working days without public holidays. Refuses an overlap with other leave and, for paid leave, more days than the balance on the first day. */
 private Reply insertLeave(Actor a,UUID cmd,LeaveRequestIn r){
  {
   if(r==null||r.staffId()==null||r.leaveTypeId()==null||r.fromDate()==null||r.toDate()==null||r.toDate().isBefore(r.fromDate())||r.toDate().toEpochDay()-r.fromDate().toEpochDay()>365)throw new Violation("invalid_leave");
   List<Map<String,Object>> st=db.rows("SELECT status,department_id FROM medicuria_hr.staff WHERE id=? FOR SHARE",r.staffId());
   if(st.isEmpty())throw new Violation("not_found");
   if(!"ACTIVE".equals(st.getFirst().get("status")))throw new Violation("invalid_transition");
   List<Map<String,Object>> lt=db.rows("SELECT * FROM medicuria_hr.leave_types WHERE id=?",r.leaveTypeId());
   if(lt.isEmpty())throw new Violation("not_found");
   if(!db.rows("SELECT 1 FROM medicuria_hr.leave_requests WHERE staff_id=? AND status IN ('SUBMITTED','APPROVED') AND from_date<=? AND to_date>=?",r.staffId(),Date.valueOf(r.toDate()),Date.valueOf(r.fromDate())).isEmpty())throw new Violation("duplicate_record");
   int days=Domain.workingDays(r.fromDate(),r.toDate(),holidays(r.fromDate(),r.toDate()));
   if(days<1)throw new Violation("invalid_leave",List.of("NO_WORKING_DAYS"));
   if(Boolean.TRUE.equals(lt.getFirst().get("paid"))){
    BigDecimal left=balance(r.staffId(),lt.getFirst(),r.fromDate());
    if(left==null)throw new Violation("hire_date_to_confirm");
    if(left.compareTo(BigDecimal.valueOf(days))<0)throw new Violation("insufficient_leave");
   }
   String reason=r.reason()==null||r.reason().isBlank()?null:r.reason().strip();
   if(reason!=null&&reason.length()>300)throw new Violation("invalid_field",List.of("reason"));
   if(r.coverStaffId()!=null&&(r.coverStaffId().equals(r.staffId())||db.rows("SELECT 1 FROM medicuria_hr.staff WHERE id=? AND status='ACTIVE'",r.coverStaffId()).isEmpty()))throw new Violation("invalid_field",List.of("coverStaffId"));
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.leave_requests(id,cell_id,facility_id,staff_id,leave_type_id,from_date,to_date,days,status,requested_by,version,reason,cover_staff_id) VALUES (?,?,?,?,?,?,?,?,'SUBMITTED',?,1,?,?)",
    id,a.cell(),a.facility(),r.staffId(),r.leaveTypeId(),Date.valueOf(r.fromDate()),Date.valueOf(r.toDate()),BigDecimal.valueOf(days),a.id(),reason,r.coverStaffId());
   db.audit(a,cmd,"LEAVE",id,"REQUEST",null,"SUBMITTED",1,m("days",days));
   DecisionRules.askForLeave(db,a,cmd,DecisionNotices.leave(r.fromDate(),r.toDate()),id,r.staffId(),st.getFirst().get("departmentId"));
   return new Reply(201,db.one("SELECT * FROM medicuria_hr.leave_requests WHERE id=?",id));
  }
 }
 /**
  * Another person approves or refuses; never the one who asked and never the person who goes on leave. A refusal needs a reason.
  * The leave of a head or assistant is decided by whom the hospital chose (setting head_leave_approver), all other leave by the head of the
  * department, the director where there is no head, or Human Resources (setting staff_leave_approver).
  */
 public Reply decideLeave(Actor a,UUID cmd,UUID id,Decision d){
  return db.command(a,cmd,"LEAVE_DECIDE|"+id,d,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.leave_requests WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   DecisionRules.requireLeave(db,a,x.get("staffId"));
   if(((Number)x.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"SUBMITTED".equals(x.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(x.get("requestedBy")))throw new Violation("decider_must_be_independent");
   if(DepartmentService.isSelf(db,x.get("staffId")))throw new Violation("decider_is_subject");   // nor one's own leave, whoever asked for it (V1543)
   if(!d.approve()&&(d.note()==null||d.note().isBlank()))throw new Violation("reason_required");
   String to=d.approve()?"APPROVED":"REJECTED";
   db.jdbc.update("UPDATE medicuria_hr.leave_requests SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE id=?",to,a.id(),d.note(),id);
   db.audit(a,cmd,"LEAVE",id,d.approve()?"APPROVE":"REJECT","SUBMITTED",to,d.expectedVersion()+1,m());
   // the person reads the answer on their own page; whoever asked for them, in the leave list
   var file=db.rows("SELECT user_ref FROM medicuria_hr.staff WHERE id=?",x.get("staffId"));   // a confidential file is not visible here
   Object person=file.isEmpty()?null:file.getFirst().get("userRef");
   DecisionNotices.Matter leave=DecisionNotices.leave(x.get("fromDate"),x.get("toDate"));
   DecisionNotices.tell(db,a,cmd,leave,d.approve(),"/workforce/my-profile",person);
   if(!Objects.equals(person,x.get("requestedBy")))DecisionNotices.tell(db,a,cmd,leave,d.approve(),"/workforce/hr/list/leave/"+id,x.get("requestedBy"));
   return new Reply(200,db.one("SELECT * FROM medicuria_hr.leave_requests WHERE id=?",id));
  });
 }
 /** lastDay: the last day really taken; empty, or before the first day, when no day was taken. */
 public record LeaveEndIn(long expectedVersion,LocalDate lastDay,String reason){}
 /**
  * Ends approved leave early or cancels it, by whoever may decide that leave and never by the person on leave. The dates as they were stay in
  * leave_endings (V1549). The days not taken are free again and the roster accepts the person from the next day.
  */
 public Reply endLeave(Actor a,UUID cmd,UUID id,LeaveEndIn r){
  return db.command(a,cmd,"LEAVE_END|"+id,r,()->{
   if(r==null||r.reason()==null||r.reason().isBlank()||r.reason().strip().length()>300)throw new Violation("reason_required");
   List<Map<String,Object>> rows=db.rows("SELECT l.*,t.paid FROM medicuria_hr.leave_requests l JOIN medicuria_hr.leave_types t ON t.id=l.leave_type_id WHERE l.id=? FOR UPDATE OF l",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   DecisionRules.requireLeave(db,a,x.get("staffId"));
   if(DepartmentService.isSelf(db,x.get("staffId")))throw new Violation("decider_is_subject");
   if(((Number)x.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   LocalDate from=LocalDate.parse((String)x.get("fromDate")),to=LocalDate.parse((String)x.get("toDate"));
   // leave that is over is history
   if(!"APPROVED".equals(x.get("status"))||to.isBefore(today()))throw new Violation("invalid_transition");
   if(r.lastDay()!=null&&!r.lastDay().isBefore(to))throw new Violation("invalid_leave",List.of("LAST_DAY_NOT_EARLIER"));
   int taken=r.lastDay()==null||r.lastDay().isBefore(from)?0:Domain.workingDays(from,r.lastDay(),holidays(from,r.lastDay()));
   LocalDate last=taken==0?null:r.lastDay();   // only a weekend or holiday was used: no leave was taken
   // a payroll run that already leaves out unpaid days would underpay the person; it is refused or reversed first
   if(!Boolean.TRUE.equals(x.get("paid"))&&!db.rows("SELECT 1 FROM medicuria_hr.payroll_runs r JOIN medicuria_hr.pay_periods p ON p.id=r.period_id WHERE r.status IN ('CALCULATED','SUBMITTED','APPROVED','RECONCILED') "+
     "AND p.period_start<=? AND p.period_end>=?",Date.valueOf(to),Date.valueOf(last==null?from:last.plusDays(1))).isEmpty())throw new Violation("run_already_live");
   db.jdbc.update("INSERT INTO medicuria_hr.leave_endings(id,cell_id,facility_id,leave_request_id,staff_id,to_date_before,days_before,last_day,days_after,reason,ended_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),id,x.get("staffId"),Date.valueOf(to),x.get("days"),last==null?null:Date.valueOf(last),BigDecimal.valueOf(taken),r.reason().strip(),a.id());
   if(last==null)db.jdbc.update("UPDATE medicuria_hr.leave_requests SET status='CANCELLED',version=version+1 WHERE id=?",id);
   else db.jdbc.update("UPDATE medicuria_hr.leave_requests SET to_date=?,days=?,version=version+1 WHERE id=?",Date.valueOf(last),BigDecimal.valueOf(taken),id);
   db.audit(a,cmd,"LEAVE",id,last==null?"CANCEL_APPROVED":"END_EARLY","APPROVED",last==null?"CANCELLED":"APPROVED",r.expectedVersion()+1,m("toDateBefore",to.toString(),"lastDay",last==null?null:last.toString()));
   var file=db.rows("SELECT user_ref FROM medicuria_hr.staff WHERE id=?",x.get("staffId"));
   DecisionNotices.leaveEnded(db,a,cmd,from,to,last,file.isEmpty()?null:file.getFirst().get("userRef"));
   return new Reply(200,db.one("SELECT * FROM medicuria_hr.leave_requests WHERE id=?",id));
  });
 }
 /** Why an approved leave was ended early, from the newest ending; empty for every other leave. */
 private static final String END_REASON="(SELECT e.reason FROM medicuria_hr.leave_endings e WHERE e.leave_request_id=l.id ORDER BY e.ended_at DESC LIMIT 1) AS end_reason";
 /** The leave requests. Without m24:leave_read a head or assistant sees the departments they lead; whoever reads private files may read one person's leave. */
 public Map<String,Object> listLeave(Actor a,UUID staff,String status,int page,int size){
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();StringBuilder w=new StringBuilder(" WHERE true");
   // V1538: the head and the assistant see the leave of the own department, to plan the roster and to decide it (setting staff_leave_approver).
   // 22 December 2026: whoever may read the private part of a staff file also reads the leave of that one person (administrator).
   if(!a.has(Perm.LEAVE_READ)&&!(staff!=null&&a.readsPrivate()))ledDepartmentsOnly(a,w,args,"s.department_id");
   if(staff!=null){w.append(" AND l.staff_id=?");args.add(staff);}
   if(status!=null){w.append(" AND l.status=?");args.add(status);}
   String f=" FROM medicuria_hr.leave_requests l JOIN medicuria_hr.staff s ON s.id=l.staff_id JOIN medicuria_hr.leave_types t ON t.id=l.leave_type_id";
   long total=db.jdbc.queryForObject("SELECT count(*)"+f+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   // short_notice: asked later than the hospital's notice before leave (setting leave_notice_days). It informs the person who decides and refuses nothing.
   long notice=FacilitySettings.number(FacilitySettings.current(db),"leave_notice_days");
   args.addAll(0,List.of(db.zone().getId(),notice));
   List<Map<String,Object>> rows=db.rows("SELECT l.id,l.staff_id,s.staff_number,s.given_name,s.family_name,s.department_id,t.code AS leave_type,t.paid,l.from_date,l.to_date,l.days,l.status,l.requested_by,l.decided_by,l.decision_note,l.reason,l.cover_staff_id,"+
    "(SELECT c.given_name||' '||c.family_name FROM medicuria_hr.staff c WHERE c.id=l.cover_staff_id) AS cover_name,"+END_REASON+",l.version,"+
    "(l.from_date-(l.created_at AT TIME ZONE ?)::date)<? AS short_notice"+f+w+
    " ORDER BY l.from_date DESC,l.id LIMIT ? OFFSET ?",args.toArray());
   var right=DecisionRules.leaveRight(db,a);
   for(var x:rows){
    x.put("post",right.posts().get(x.get("staffId").toString()));
    boolean decides=right.over(x.get("staffId"),x.get("departmentId"))&&!DepartmentService.isSelf(db,x.get("staffId"));
    // Why somebody is away can be private: only who decides it, or asked for it, reads the reason. Who covers is for everybody who plans.
    if(!decides&&!a.id().equals(x.get("requestedBy")))x.put("reason",null);
    x.put("canDecide","SUBMITTED".equals(x.get("status"))&&decides&&!a.id().equals(x.get("requestedBy")));
    x.put("canEnd","APPROVED".equals(x.get("status"))&&decides&&!LocalDate.parse((String)x.get("toDate")).isBefore(today()));
   }
   return db.pageOf(rows,page,size,total);
  });
 }
 /** The leave balances of one person as of today. While the hire date is not known, no earned days are given. */
 public List<Map<String,Object>> balances(Actor a,UUID staff){
  if(!a.readsPrivate())a.require(Perm.LEAVE_READ);
  return db.scoped(a,()->{
   db.one("SELECT id FROM medicuria_hr.staff WHERE id=?",staff);
   List<Map<String,Object>> out=new ArrayList<>();
   LocalDate asOf=today();
   Map<String,Object> st=db.one("SELECT hire_date,hire_date_known FROM medicuria_hr.staff WHERE id=?",staff);
   boolean known=Boolean.TRUE.equals(st.get("hireDateKnown"));
   for(Map<String,Object> t:db.rows("SELECT * FROM medicuria_hr.leave_types ORDER BY code")){
    // Drawn leave balance (9-hr.html): Earned, Taken or approved, Waiting, Available. Same arithmetic as balance(): earned since hire
    // less approved and waiting days; the parts are sent so the screen never adds them up itself.
    BigDecimal earned=!known?null:Domain.accrued(LocalDate.parse((String)st.get("hireDate")),asOf,(BigDecimal)t.get("accrualPerMonth"),(BigDecimal)t.get("maxBalance"));
    BigDecimal taken=db.jdbc.queryForObject("SELECT coalesce(sum(days),0) FROM medicuria_hr.leave_requests WHERE staff_id=? AND leave_type_id=? AND status='APPROVED'",BigDecimal.class,staff,t.get("id"));
    BigDecimal waiting=db.jdbc.queryForObject("SELECT coalesce(sum(days),0) FROM medicuria_hr.leave_requests WHERE staff_id=? AND leave_type_id=? AND status='SUBMITTED'",BigDecimal.class,staff,t.get("id"));
    out.add(m("leaveType",t.get("code"),"paid",t.get("paid"),"hireDateKnown",known,"balance",plain(balance(staff,t,asOf)),
     "earned",plain(earned),"takenOrApproved",taken.toPlainString(),"waiting",waiting.toPlainString()));
   }
   return out;
  });
 }
 /** The leave types with their rules, and the public holidays. */
 public Map<String,Object> leaveTypesAndHolidays(Actor a){
  a.require(Perm.LEAVE_READ);
  return db.scoped(a,()->m("leaveTypes",db.rows("SELECT id,code,paid,accrual_per_month,max_balance FROM medicuria_hr.leave_types ORDER BY code"),
   "holidays",db.rows("SELECT holiday_date,name FROM medicuria_hr.holidays ORDER BY holiday_date")));
 }

 // ---------------------------------------------------------------- read-only lists (no writes, facility scoped by RLS)
 private static final Set<String> ROSTER_STATUSES=Set.of("DRAFT","SUBMITTED","PUBLISHED","SUPERSEDED","REJECTED");
 /** Roster revisions: every roster after its first revision, with who reviewed it and the note. Cover between colleagues is GET roster-swaps. */
 public Map<String,Object> listRosterRevisions(Actor a,UUID department,String status,int page,int size){
  a.require(Perm.ROSTER_READ);
  ReadQueries.page(page,size);
  ReadQueries.status(status,ROSTER_STATUSES);
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();StringBuilder w=new StringBuilder(" WHERE r.revision>1");
   if(department!=null){w.append(" AND r.department_id=?");args.add(department);}
   if(status!=null){w.append(" AND r.status=?");args.add(status);}
   String f=" FROM medicuria_hr.rosters r JOIN medicuria_hr.departments d ON d.id=r.department_id";
   long total=db.jdbc.queryForObject("SELECT count(*)"+f+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   return db.pageOf(db.rows("SELECT r.id,r.department_id,d.code AS department_code,d.name AS department_name,r.period_start,r.period_end,r.revision,r.status,"+
    "r.created_by,r.reviewed_by,r.reviewed_at,r.review_note,r.version,r.created_at,"+
    "(SELECT count(*) FROM medicuria_hr.roster_shifts sh WHERE sh.roster_id=r.id) AS shift_count"+f+w+
    " ORDER BY r.created_at DESC,r.id LIMIT ? OFFSET ?",args.toArray()),page,size,total);
  });
 }
 /**
  * Attendance device imports, one row per import command: when, by whom, how many records it added, how many it skipped as already
  * imported, and how far review has gone. Derived from the capture audit trail; nothing is stored for this read.
  */
 public Map<String,Object> listAttendanceImports(Actor a,int page,int size){
  if(!a.has(Perm.ATTENDANCE_REVIEW)&&!a.has(Perm.ATTENDANCE_READ))a.require(Perm.ATTENDANCE_CAPTURE);
  ReadQueries.page(page,size);
  return db.scoped(a,()->{
   String f=" FROM medicuria_hr.audit_events e JOIN medicuria_hr.attendance_records r ON r.id=e.aggregate_id "+
    "WHERE e.aggregate_type='ATTENDANCE' AND e.action='CAPTURE' AND r.source='IMPORT'";
   long total=db.jdbc.queryForObject("SELECT count(DISTINCT e.command_id)"+f,Long.class);
   return db.pageOf(db.rows("SELECT e.command_id AS id,e.actor_id AS imported_by,min(e.occurred_at) AS imported_at,count(*) AS records,"+
    "count(*) FILTER (WHERE r.status='APPROVED') AS approved,count(*) FILTER (WHERE r.status='DISPUTED') AS disputed,"+
    "min(r.work_date) AS from_date,max(r.work_date) AS to_date,"+
    "(SELECT (ci.response->>'skipped')::int FROM medicuria_hr.command_idempotency ci WHERE ci.actor_id=e.actor_id AND ci.command_id=e.command_id) AS skipped"+
    f+" GROUP BY e.command_id,e.actor_id ORDER BY min(e.occurred_at) DESC,e.command_id LIMIT ? OFFSET ?",size,(long)page*size),page,size,total);
  });
 }
 /** The same hours of the same person were already marked paid on an earlier version of the roster (shift s). The database refuses it too (V1593). */
 private static final String OVERTIME_PAID_BEFORE="EXISTS(SELECT 1 FROM medicuria_hr.roster_shifts o WHERE o.staff_id=s.staff_id AND o.id<>s.id AND o.overtime_paid_at IS NOT NULL AND o.starts_at<s.ends_at AND o.ends_at>s.starts_at)";
 private static final Set<String> OVERTIME_STATUSES=Set.of("REQUESTED","AUTHORIZED");
 /**
  * Overtime: rostered shifts carrying the overtime flag. REQUESTED until a second person authorises it; {@code worked} is true once an
  * APPROVED attendance record overlaps the shift. {@code overtimeWorkedAt} and {@code overtimePaidAt} are the two steps below; mayMarkWorked and
  * mayMarkPaid say whether the caller may take them now, by the same rules as the steps.
  */
 public Map<String,Object> listOvertime(Actor a,UUID staff,String status,int page,int size){
  a.require(Perm.ROSTER_READ);
  ReadQueries.page(page,size);
  ReadQueries.status(status,OVERTIME_STATUSES);
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();StringBuilder w=new StringBuilder(" WHERE sh.overtime");
   if(staff!=null){w.append(" AND sh.staff_id=?");args.add(staff);}
   if(status!=null)w.append(status.equals("AUTHORIZED")?" AND sh.overtime_authorized_by IS NOT NULL":" AND sh.overtime_authorized_by IS NULL");
   String f=" FROM medicuria_hr.roster_shifts sh JOIN medicuria_hr.rosters r ON r.id=sh.roster_id JOIN medicuria_hr.shift_templates t ON t.id=sh.template_id "+
    "JOIN medicuria_hr.staff s ON s.id=sh.staff_id";
   long total=db.jdbc.queryForObject("SELECT count(*)"+f+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   args.addAll(0,List.of(a.has(Perm.ATTENDANCE_CAPTURE),Timestamp.from(db.clock.instant()),a.has(Perm.PAYROLL_PREPARE),a.id()));
   String notMine="sh.staff_id NOT IN (SELECT me.id FROM medicuria_hr.self_staff() me)";
   return db.pageOf(db.rows("SELECT sh.id,sh.roster_id,r.status AS roster_status,sh.staff_id,s.staff_number,s.given_name,s.family_name,t.code AS template_code,sh.starts_at,sh.ends_at,"+
    "sh.overtime_worked_at,sh.overtime_paid_at,"+
    "(?::boolean AND sh.overtime_authorized_at IS NOT NULL AND sh.overtime_worked_at IS NULL AND sh.ends_at<=? AND r.status='PUBLISHED' AND "+notMine+") AS may_mark_worked,"+
    "(?::boolean AND sh.overtime_worked_at IS NOT NULL AND sh.overtime_paid_at IS NULL AND sh.overtime_authorized_by IS DISTINCT FROM ?::uuid AND r.status='PUBLISHED' AND NOT "+OVERTIME_PAID_BEFORE.replace("s.","sh.")+" AND "+notMine+") AS may_mark_paid,"+
    "CASE WHEN sh.overtime_authorized_by IS NULL THEN 'REQUESTED' ELSE 'AUTHORIZED' END AS status,sh.overtime_authorized_by,sh.overtime_authorized_at,"+
    "EXISTS(SELECT 1 FROM medicuria_hr.attendance_records ar WHERE ar.staff_id=sh.staff_id AND ar.status='APPROVED' AND ar.clock_in<sh.ends_at "+
    "AND coalesce(ar.clock_out,ar.clock_in)>sh.starts_at) AS worked"+f+w+" ORDER BY sh.starts_at DESC,sh.id LIMIT ? OFFSET ?",args.toArray()),page,size,total);
  });
 }

 // ---------------------------------------------------------------- V800 drawn shift-template steps (9-hr.html): activate / retire
 public record TemplateStep(String reason){}
 /** A retired template is offered for no new shift; shifts already planned keep it. Direct step as drawn, audited. */
 public Reply setTemplateRetired(Actor a,UUID cmd,UUID id,boolean retired,TemplateStep r){
  templateManager(a);
  return db.command(a,cmd,(retired?"TEMPLATE_RETIRE|":"TEMPLATE_ACTIVATE|")+id,r,()->{
   List<Map<String,Object>> t=db.rows("SELECT retired FROM medicuria_hr.shift_templates WHERE id=? FOR UPDATE",id);
   if(t.isEmpty())throw new Violation("not_found");
   if(Boolean.TRUE.equals(t.getFirst().get("retired"))==retired)throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE medicuria_hr.shift_templates SET retired=? WHERE id=?",retired,id);
   db.audit(a,cmd,"SHIFT_TEMPLATE",id,retired?"RETIRE":"ACTIVATE",retired?"ACTIVE":"RETIRED",retired?"RETIRED":"ACTIVE",1,m());
   return new Reply(200,m("id",id,"status",retired?"RETIRED":"ACTIVE"));
  });
 }

 // ---------------------------------------------------------------- V801 swap acceptance and overtime worked / paid (9-hr.html)
 public record SwapAccept(long expectedVersion){}
 /** The colleague accepts the swap themselves (the drawn COLLEAGUE step); the roster reviewer still decides it. */
 public Reply acceptSwap(Actor a,UUID cmd,UUID id,SwapAccept r){
  a.require(Perm.SELF_PROFILE);
  if(r==null)throw new Violation("malformed_request");
  return db.command(a,cmd,"ROSTER_SWAP_ACCEPT|"+id,r,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.roster_swap_requests WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   if(((Number)x.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   if(!"REQUESTED".equals(x.get("status"))||x.get("colleagueAcceptedAt")!=null)throw new Violation("invalid_transition");
   List<Map<String,Object>> own=db.rows("SELECT id FROM medicuria_hr.self_staff()");
   if(own.isEmpty()||!String.valueOf(own.getFirst().get("id")).equals(String.valueOf(x.get("colleagueStaffId"))))throw new Violation("permission_denied");
   db.jdbc.update("UPDATE medicuria_hr.roster_swap_requests SET colleague_accepted_at=clock_timestamp(),colleague_accepted_by=?,version=version+1 WHERE id=?",a.id(),id);
   db.audit(a,cmd,"ROSTERSWAP",id,"COLLEAGUE_ACCEPT","REQUESTED","REQUESTED",r.expectedVersion()+1,m());
   return new Reply(200,db.one("SELECT * FROM medicuria_hr.roster_swap_requests WHERE id=?",id));
  });
 }
 /** Authorised overtime marked worked (attendance capture), then marked paid by someone other than the authoriser (payroll). Never by the person who worked it. */
 public Reply overtimeWorked(Actor a,UUID cmd,UUID shiftId){
  a.require(Perm.ATTENDANCE_CAPTURE);
  return db.command(a,cmd,"OVERTIME_WORKED|"+shiftId,m("id",shiftId.toString()),()->{
   List<Map<String,Object>> s=db.rows("SELECT s.staff_id,s.overtime,s.overtime_authorized_at,s.overtime_worked_at,s.ends_at,r.status AS roster_status FROM medicuria_hr.roster_shifts s JOIN medicuria_hr.rosters r ON r.id=s.roster_id WHERE s.id=? FOR UPDATE OF s FOR SHARE OF r",shiftId);
   if(s.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=s.getFirst();
   if(!Boolean.TRUE.equals(x.get("overtime"))||x.get("overtimeAuthorizedAt")==null||x.get("overtimeWorkedAt")!=null)throw new Violation("invalid_transition");
   if(DepartmentService.isSelf(db,x.get("staffId")))throw new Violation("decider_is_subject");   // nobody says that their own overtime was worked
   if(!"PUBLISHED".equals(x.get("rosterStatus")))throw new Violation("invalid_transition",List.of("ROSTER_NOT_IN_FORCE"));
   if(Instant.parse((String)x.get("endsAt")).isAfter(db.clock.instant()))throw new Violation("invalid_transition",List.of("SHIFT_NOT_ENDED"));
   db.jdbc.update("UPDATE medicuria_hr.roster_shifts SET overtime_worked_at=clock_timestamp(),overtime_worked_by=? WHERE id=?",a.id(),shiftId);
   db.audit(a,cmd,"SHIFT",shiftId,"OVERTIME_WORKED","AUTHORISED","WORKED",1,m());
   return new Reply(200,m("id",shiftId,"status","WORKED"));
  });
 }
 /** Marks worked overtime as paid, once. Not by the person who authorised it, nor by the one who worked it. */
 public Reply overtimePaid(Actor a,UUID cmd,UUID shiftId){
  a.require(Perm.PAYROLL_PREPARE);
  return db.command(a,cmd,"OVERTIME_PAID|"+shiftId,m("id",shiftId.toString()),()->{
   List<Map<String,Object>> s=db.rows("SELECT s.staff_id,s.overtime_authorized_by,s.overtime_worked_at,s.overtime_paid_at,r.status AS roster_status,"+OVERTIME_PAID_BEFORE+" AS paid_before FROM medicuria_hr.roster_shifts s JOIN medicuria_hr.rosters r ON r.id=s.roster_id WHERE s.id=? FOR UPDATE OF s FOR SHARE OF r",shiftId);
   if(s.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=s.getFirst();
   if(x.get("overtimeWorkedAt")==null||x.get("overtimePaidAt")!=null)throw new Violation("invalid_transition");
   if(a.id().equals(x.get("overtimeAuthorizedBy")))throw new Violation("approver_must_be_independent");
   if(DepartmentService.isSelf(db,x.get("staffId")))throw new Violation("decider_is_subject");   // nor that it was paid
   if(!"PUBLISHED".equals(x.get("rosterStatus")))throw new Violation("invalid_transition",List.of("ROSTER_NOT_IN_FORCE"));
   if(Boolean.TRUE.equals(x.get("paidBefore")))throw new Violation("invalid_transition",List.of("OVERTIME_ALREADY_PAID"));
   db.jdbc.update("UPDATE medicuria_hr.roster_shifts SET overtime_paid_at=clock_timestamp(),overtime_paid_by=? WHERE id=?",a.id(),shiftId);
   db.audit(a,cmd,"SHIFT",shiftId,"OVERTIME_PAID","WORKED","PAID",1,m());
   return new Reply(200,m("id",shiftId,"status","PAID"));
  });
 }
}
