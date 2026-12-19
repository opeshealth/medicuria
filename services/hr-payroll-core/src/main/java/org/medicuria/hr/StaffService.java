package org.medicuria.hr;

import org.medicuria.hr.domain.StaffIds;
import org.medicuria.hr.domain.ReadQueries;

import static org.medicuria.hr.Db.m;

import java.math.BigDecimal;
import java.sql.Date;
import java.time.LocalDate;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain;
import org.medicuria.hr.domain.Domain.*;

/** M24-S01/S02: organisation, workforce records, dated lifecycle changes (maker-checker) and employment contracts. */
@Service
public class StaffService {
 private static final java.security.SecureRandom BADGE_RANDOM=new java.security.SecureRandom();
 private final Db db;
 public StaffService(Db db){this.db=db;}

 public record DeptRequest(String code,String name){}
 public record PositionRequest(String code,String title,UUID departmentId){}
 public record OnboardRequest(String staffNumber,String givenName,String familyName,UUID departmentId,UUID positionId,LocalDate hireDate,String classification,UUID userRef){}
 public record ChangeRequest(long expectedVersion,String kind,LocalDate effectiveDate,String reason,UUID toDepartmentId,UUID toPositionId){}
 public record Decision(long expectedVersion,boolean approve,String note){}
 public record ContractRequest(String employerCode,String countryCode,String currency,String payBasis,String baseAmount,UUID positionId,LocalDate effectiveFrom,LocalDate effectiveTo){}
 public record AccountRequest(String accountToken,String accountMask){}

 LocalDate today(){return LocalDate.ofInstant(db.clock.instant(),db.zone());}

 public Reply createDepartment(Actor a,UUID cmd,DeptRequest r){
  a.require(Perm.STAFF_MANAGE);
  return db.command(a,cmd,"DEPT",r,()->{
   if(r==null||!Domain.validCode(r.code())||r.name()==null||r.name().isBlank()||r.name().length()>120)throw new Violation("invalid_department");
   if(!db.rows("SELECT 1 FROM medicuria_hr.departments WHERE code=?",r.code()).isEmpty())throw new Violation("duplicate_record");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.departments(id,cell_id,facility_id,code,name) VALUES (?,?,?,?,?)",id,a.cell(),a.facility(),r.code(),r.name().strip());
   db.audit(a,cmd,"DEPARTMENT",id,"CREATE",null,"ACTIVE",1,m("code",r.code()));
   return new Reply(201,db.one("SELECT * FROM medicuria_hr.departments WHERE id=?",id));
  });
 }
 public Reply createPosition(Actor a,UUID cmd,PositionRequest r){
  a.require(Perm.STAFF_MANAGE);
  return db.command(a,cmd,"POSITION",r,()->{
   if(r==null||!Domain.validCode(r.code())||r.title()==null||r.title().isBlank()||r.title().length()>120||r.departmentId()==null)throw new Violation("invalid_position");
   if(db.rows("SELECT 1 FROM medicuria_hr.departments WHERE id=?",r.departmentId()).isEmpty())throw new Violation("not_found");
   if(!db.rows("SELECT 1 FROM medicuria_hr.positions WHERE code=?",r.code()).isEmpty())throw new Violation("duplicate_record");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.positions(id,cell_id,facility_id,department_id,code,title) VALUES (?,?,?,?,?,?)",id,a.cell(),a.facility(),r.departmentId(),r.code(),r.title().strip());
   db.audit(a,cmd,"POSITION",id,"CREATE",null,"ACTIVE",1,m("code",r.code()));
   return new Reply(201,db.one("SELECT * FROM medicuria_hr.positions WHERE id=?",id));
  });
 }
 public Map<String,Object> organisation(Actor a){
  a.require(Perm.STAFF_READ);
  return db.scoped(a,()->m("departments",db.rows("SELECT id,code,name FROM medicuria_hr.departments ORDER BY code"),
   "positions",db.rows("SELECT id,code,title,department_id FROM medicuria_hr.positions ORDER BY code")));
 }

 // ---------------------------------------------------------------- workforce records
 public Reply onboard(Actor a,UUID cmd,OnboardRequest r){
  a.require(Perm.STAFF_MANAGE);
  return db.command(a,cmd,"ONBOARD",r,()->{
   if(r==null||r.staffNumber()!=null&&(!Domain.validCode(r.staffNumber())||StaffIds.GENERATED.matcher(r.staffNumber()).matches())||r.givenName()==null||r.givenName().isBlank()||r.givenName().length()>120||r.familyName()==null||r.familyName().isBlank()||
      r.familyName().length()>120||r.departmentId()==null||r.positionId()==null||r.hireDate()==null)throw new Violation("invalid_staff");
   String cls=r.classification()==null?"STANDARD":r.classification();
   if(!List.of("STANDARD","CONFIDENTIAL").contains(cls))throw new Violation("invalid_classification");
   if(cls.equals("CONFIDENTIAL"))a.require(Perm.CONFIDENTIAL_READ);
   if(r.hireDate().isAfter(today().plusDays(366)))throw new Violation("effective_date_conflict",List.of("TOO_FAR_AHEAD"));
   if(db.rows("SELECT 1 FROM medicuria_hr.positions WHERE id=? AND department_id=?",r.positionId(),r.departmentId()).isEmpty())throw new Violation("not_found");
   if(r.staffNumber()!=null&&!db.rows("SELECT 1 FROM medicuria_hr.staff WHERE staff_number=?",r.staffNumber()).isEmpty())throw new Violation("duplicate_record");
   String staffId=nextStaffId(a);
   String staffNumber=r.staffNumber()==null?staffId:r.staffNumber();
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.staff(id,cell_id,facility_id,staff_id,staff_number,given_name,family_name,status,classification,department_id,position_id,user_ref,hire_date,last_effective_date,version,created_by) "+
    "VALUES (?,?,?,?,?,?,?,'ONBOARDING',?,?,?,?,?,?,1,?)",id,a.cell(),a.facility(),staffId,staffNumber,r.givenName().strip(),r.familyName().strip(),cls,r.departmentId(),r.positionId(),r.userRef(),
    Date.valueOf(r.hireDate()),Date.valueOf(r.hireDate()),a.id());
   db.audit(a,cmd,"STAFF",id,"ONBOARD",null,"ONBOARDING",1,m("staffId",staffId,"staffNumber",staffNumber,"classification",cls));
   return new Reply(201,staff(a,id));
  });
 }
 /** Next staff ID for this hospital: the facility's prefix setting and the hospital-wide counter (row lock, so never repeated). */
 private String nextStaffId(Actor a){
  String prefix=FacilitySettings.text(FacilitySettings.current(db),"staff_id_prefix");
  db.jdbc.update("INSERT INTO medicuria_hr.staff_id_counters(cell_id) VALUES (?) ON CONFLICT DO NOTHING",a.cell());
  Long next=db.jdbc.queryForObject("UPDATE medicuria_hr.staff_id_counters SET last_value=last_value+1 WHERE cell_id=? RETURNING last_value",Long.class,a.cell());
  return StaffIds.format(prefix,next);
 }
 /** The code is returned once and stored only as a hash; a replay of the same command confirms the issue with a null code. */
 public Reply issueBadge(Actor a,UUID cmd,UUID staffId){
  a.require(Perm.STAFF_MANAGE);
  return db.command(a,cmd,"BADGE_ISSUE",staffId,()->{
   db.lockAttendance(staffId);
   var person=db.one("SELECT staff_number,status FROM medicuria_hr.staff WHERE id=? FOR UPDATE",staffId);
   if(!"ACTIVE".equals(person.get("status")))throw new Violation("invalid_transition");
   // All 128 bits are random (ASVS 5.0 11.5.1); UUID.randomUUID fixes six of them.
   String scan="Medicuria:BADGE:1:"+new UUID(BADGE_RANDOM.nextLong(),BADGE_RANDOM.nextLong());
   long revision=db.jdbc.queryForObject("""
    INSERT INTO medicuria_hr.staff_badges(cell_id,facility_id,staff_id,badge_hash,revision) VALUES (?,?,?,?,1)
    ON CONFLICT (cell_id,facility_id,staff_id) DO UPDATE SET badge_hash=EXCLUDED.badge_hash,
    revision=medicuria_hr.staff_badges.revision+1 RETURNING revision
    """,Long.class,a.cell(),a.facility(),staffId,Db.sha(scan));
   db.audit(a,cmd,"STAFF_BADGE",staffId,"ISSUE",null,"ISSUED",revision,Map.of());
   return new Reply(200,m("staffNumber",person.get("staffNumber"),"scan",scan,"revision",revision));
  },issued->{
   var stored=(Map<?,?>)issued.body();
   return new Reply(issued.status(),m("staffNumber",stored.get("staffNumber"),"scan",null,"revision",stored.get("revision")));
  });
 }
 public Reply revokeBadge(Actor a,UUID cmd,UUID staffId){
  a.require(Perm.STAFF_MANAGE);
  return db.command(a,cmd,"BADGE_REVOKE",staffId,()->{
   db.lockAttendance(staffId);
   db.one("SELECT id FROM medicuria_hr.staff WHERE id=? FOR UPDATE",staffId);
   Object revision=disableBadge(a,cmd,staffId);
   if(revision==null)throw new Violation("not_found");
   return new Reply(200,m("status","REVOKED","revision",revision));
  });
 }
 /** Returns the new revision, or null when the employee holds no current badge. */
 private Object disableBadge(Actor a,UUID cmd,UUID staffId){
  var rows=db.rows("UPDATE medicuria_hr.staff_badges SET badge_hash=NULL,revision=revision+1 WHERE staff_id=? AND badge_hash IS NOT NULL RETURNING revision",staffId);
  if(rows.isEmpty())return null;
  Object revision=rows.getFirst().get("revision");
  db.audit(a,cmd,"STAFF_BADGE",staffId,"REVOKE","ISSUED","REVOKED",((Number)revision).longValue(),Map.of());
  return revision;
 }
 /** Minimised projection: never includes compensation. Confidential rows are filtered by row-level security. */
 private Map<String,Object> staff(Actor a,UUID id){
  return db.one("SELECT s.id,s.staff_id,s.staff_number,s.given_name,s.family_name,s.status,s.classification,s.department_id,d.code AS department_code,s.position_id,p.title AS position_title,"+
   "s.hire_date,s.termination_date,s.last_effective_date,s.version,s.updated_at FROM medicuria_hr.staff s JOIN medicuria_hr.departments d ON d.id=s.department_id "+
   "JOIN medicuria_hr.positions p ON p.id=s.position_id WHERE s.id=?",id);
 }
 public Map<String,Object> list(Actor a,String q,UUID department,String status,int page,int size){
  a.require(Perm.STAFF_READ);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  if(status!=null)Domain.parse(StaffStatus.class,status,"status");
  if(q!=null&&q.length()>80)throw new Violation("invalid_query");
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();StringBuilder w=new StringBuilder(" WHERE true");
   if(q!=null&&!q.isBlank()){String like="%"+q.strip().toLowerCase().replace("\\","\\\\").replace("%","\\%").replace("_","\\_")+"%";
    w.append(" AND (lower(s.family_name) LIKE ? OR lower(s.given_name) LIKE ? OR lower(s.staff_number) LIKE ? OR lower(s.staff_id) LIKE ?)");args.add(like);args.add(like);args.add(like);args.add(like);}
   if(department!=null){w.append(" AND s.department_id=?");args.add(department);}
   if(status!=null){w.append(" AND s.status=?");args.add(status);}
   String from=" FROM medicuria_hr.staff s JOIN medicuria_hr.departments d ON d.id=s.department_id JOIN medicuria_hr.positions p ON p.id=s.position_id";
   long total=db.jdbc.queryForObject("SELECT count(*)"+from+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   return db.pageOf(db.rows("SELECT s.id,s.staff_id,s.staff_number,s.given_name,s.family_name,s.status,s.classification,d.code AS department_code,p.title AS position_title,s.hire_date,s.version"+from+w+
    " ORDER BY s.family_name,s.given_name,s.id LIMIT ? OFFSET ?",args.toArray()),page,size,total);
  });
 }
 public Map<String,Object> get(Actor a,UUID id){
  a.require(Perm.STAFF_READ);
  return db.scoped(a,()->{
   Map<String,Object> s=new LinkedHashMap<>(staff(a,id));
   s.put("canManageBadge",a.has(Perm.STAFF_MANAGE));
   // Whether a current badge exists; the badge value itself is never returned.
   s.put("badgeActive",!db.rows("SELECT 1 FROM medicuria_hr.staff_badges WHERE staff_id=? AND badge_hash IS NOT NULL",id).isEmpty());
   s.put("changes",db.rows("SELECT id,kind,effective_date,status,reason,requested_by,decided_by,applied_at FROM medicuria_hr.staff_changes WHERE staff_id=? ORDER BY created_at DESC LIMIT 50",id));
   s.put("history",db.rows("SELECT event_id,action,from_status,to_status,aggregate_version,actor_id,occurred_at FROM medicuria_hr.audit_events WHERE aggregate_type='STAFF' AND aggregate_id=? ORDER BY occurred_at,event_id",id));
   if(a.has(Perm.COMP_READ))
    s.put("contracts",db.rows("SELECT id,contract_version,employer_code,country_code,currency,pay_basis,base_amount,effective_from,effective_to,status,created_by,approved_by,version FROM medicuria_hr.contracts WHERE staff_id=? ORDER BY contract_version DESC",id));
   return s;
  });
 }

 // ---------------------------------------------------------------- lifecycle
 private Map<String,Object> lockStaff(UUID id,long expected){
  List<Map<String,Object>> r=db.rows("SELECT * FROM medicuria_hr.staff WHERE id=? FOR UPDATE",id);
  if(r.isEmpty())throw new Violation("not_found");
  if(((Number)r.getFirst().get("version")).longValue()!=expected)throw new Violation("stale_version");
  return r.getFirst();
 }
 public Reply requestChange(Actor a,UUID cmd,UUID staffId,ChangeRequest r){
  a.require(Perm.STAFF_MANAGE);
  return db.command(a,cmd,"CHANGE|"+staffId,r,()->{
   Map<String,Object> s=lockStaff(staffId,r.expectedVersion());
   ChangeKind kind=Domain.parse(ChangeKind.class,r.kind(),"kind");
   if(r.reason()==null||r.reason().isBlank()||r.reason().length()>300)throw new Violation("reason_required");
   StaffStatus st=StaffStatus.valueOf((String)s.get("status"));
   if(!st.canApply(kind))throw new Violation("invalid_transition");
   Domain.checkEffectiveDate(kind,r.effectiveDate(),LocalDate.parse((String)s.get("hireDate")),LocalDate.parse((String)s.get("lastEffectiveDate")),
    s.get("terminationDate")==null?null:LocalDate.parse((String)s.get("terminationDate")),today());
   if(kind==ChangeKind.TRANSFER&&(r.toDepartmentId()==null||r.toPositionId()==null||
      db.rows("SELECT 1 FROM medicuria_hr.positions WHERE id=? AND department_id=?",r.toPositionId(),r.toDepartmentId()).isEmpty()))throw new Violation("invalid_transfer");
   if(!db.rows("SELECT 1 FROM medicuria_hr.staff_changes WHERE staff_id=? AND status IN ('REQUESTED','SCHEDULED')",staffId).isEmpty())throw new Violation("duplicate_record");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.staff_changes(id,cell_id,facility_id,staff_id,kind,effective_date,to_department_id,to_position_id,reason,status,requested_by,version) VALUES (?,?,?,?,?,?,?,?,?,'REQUESTED',?,1)",
    id,a.cell(),a.facility(),staffId,kind.name(),Date.valueOf(r.effectiveDate()),r.toDepartmentId(),r.toPositionId(),r.reason().strip(),a.id());
   db.audit(a,cmd,"STAFFCHANGE",id,"REQUEST",null,"REQUESTED",1,m("kind",kind.name(),"staffId",staffId.toString()));
   return new Reply(201,db.one("SELECT * FROM medicuria_hr.staff_changes WHERE id=?",id));
  });
 }
 public Reply decideChange(Actor a,UUID cmd,UUID changeId,Decision d){
  a.require(Perm.STAFF_APPROVE);
  return db.command(a,cmd,"CHANGE_DECIDE|"+changeId,d,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.staff_changes WHERE id=? FOR UPDATE",changeId);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> c=rows.getFirst();
   if(((Number)c.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"REQUESTED".equals(c.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(c.get("requestedBy")))throw new Violation("approver_must_be_independent");
   if(!d.approve()){
    if(d.note()==null||d.note().isBlank())throw new Violation("reason_required");
    db.jdbc.update("UPDATE medicuria_hr.staff_changes SET status='REJECTED',decided_by=?,decided_at=clock_timestamp(),version=version+1 WHERE id=?",a.id(),changeId);
    db.audit(a,cmd,"STAFFCHANGE",changeId,"REJECT","REQUESTED","REJECTED",d.expectedVersion()+1,m("note",d.note()));
    return new Reply(200,db.one("SELECT * FROM medicuria_hr.staff_changes WHERE id=?",changeId));
   }
   boolean due=!LocalDate.parse((String)c.get("effectiveDate")).isAfter(today());
   db.jdbc.update("UPDATE medicuria_hr.staff_changes SET status='SCHEDULED',decided_by=?,decided_at=clock_timestamp(),version=version+1 WHERE id=?",a.id(),changeId);
   db.audit(a,cmd,"STAFFCHANGE",changeId,"APPROVE","REQUESTED","SCHEDULED",d.expectedVersion()+1,m());
   if(due)apply(a,cmd,changeId);
   return new Reply(200,db.one("SELECT * FROM medicuria_hr.staff_changes WHERE id=?",changeId));
  });
 }
 /** Applies one SCHEDULED change that has reached its effective date, atomically with the workforce record update. */
 private void apply(Actor a,UUID cmd,UUID changeId){
  Map<String,Object> c=db.one("SELECT * FROM medicuria_hr.staff_changes WHERE id=?",changeId);
  Map<String,Object> s=db.one("SELECT * FROM medicuria_hr.staff WHERE id=? FOR UPDATE",c.get("staffId"));
  ChangeKind kind=ChangeKind.valueOf((String)c.get("kind"));
  StaffStatus from=StaffStatus.valueOf((String)s.get("status"));
  if(!from.canApply(kind))throw new Violation("invalid_transition");
  StaffStatus to=from.after(kind);
  LocalDate eff=LocalDate.parse((String)c.get("effectiveDate"));
  UUID dep=kind==ChangeKind.TRANSFER?(UUID)c.get("toDepartmentId"):(UUID)s.get("departmentId");
  UUID pos=kind==ChangeKind.TRANSFER?(UUID)c.get("toPositionId"):(UUID)s.get("positionId");
  Date term=kind==ChangeKind.TERMINATE?Date.valueOf(eff):(kind==ChangeKind.REHIRE?null:(s.get("terminationDate")==null?null:Date.valueOf((String)s.get("terminationDate"))));
  long v=((Number)s.get("version")).longValue()+1;
  db.jdbc.update("UPDATE medicuria_hr.staff SET status=?,department_id=?,position_id=?,termination_date=?,last_effective_date=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",
   to.name(),dep,pos,term,Date.valueOf(eff),s.get("id"));
  if(kind==ChangeKind.TERMINATE){
   db.jdbc.update("UPDATE medicuria_hr.contracts SET status='ENDED',effective_to=?,version=version+1 WHERE staff_id=? AND status='ACTIVE'",Date.valueOf(eff),s.get("id"));
   // Without this a lost badge from the ended employment would work again after a REHIRE. The staff row lock above orders this against issueBadge.
   disableBadge(a,cmd,(UUID)s.get("id"));
  }
  db.jdbc.update("UPDATE medicuria_hr.staff_changes SET status='APPLIED',applied_at=clock_timestamp(),version=version+1 WHERE id=?",changeId);
  db.audit(a,cmd,"STAFF",(UUID)s.get("id"),kind.name(),from.name(),to.name(),v,m("effectiveDate",eff.toString(),"changeId",changeId.toString()));
 }
 public Reply applyDue(Actor a,UUID cmd){
  a.require(Perm.STAFF_APPROVE);
  return db.command(a,cmd,"APPLY_DUE",m("day",LocalDate.ofInstant(db.clock.instant(),db.zone(a)).toString()),()->{
   int n=0;
   for(Map<String,Object> c:db.rows("SELECT id FROM medicuria_hr.staff_changes WHERE status='SCHEDULED' AND effective_date<=? ORDER BY effective_date,id FOR UPDATE",Date.valueOf(today()))){
    apply(a,cmd,(UUID)c.get("id"));n++;
   }
   return new Reply(200,m("applied",n));
  });
 }
 public Map<String,Object> listChanges(Actor a,String status,int page,int size){return listChanges(a,status,null,page,size);}
 /** Change requests, newest first; kind takes one kind or a comma list (TRANSFER,ACTIVATE). Rows carry the person's names and the
  *  target (or current) department and position, so drawn lists can show and count them by department. */
 public Map<String,Object> listChanges(Actor a,String status,String kind,int page,int size){
  a.require(Perm.STAFF_READ);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  List<String> kinds=kind==null||kind.isBlank()?List.of():Arrays.stream(kind.split(",")).map(String::trim).filter(x->!x.isEmpty()).toList();
  for(String k:kinds)if(!CHANGE_KINDS.contains(k))throw new Violation("invalid_kind");
  return db.scoped(a,()->{
   List<Object> base=new ArrayList<>();StringBuilder w=new StringBuilder(" WHERE true");
   if(status!=null){w.append(" AND c.status=?");base.add(status);}
   if(!kinds.isEmpty()){w.append(" AND c.kind = ANY(?)");base.add(kinds.toArray(new String[0]));}
   String from=" FROM medicuria_hr.staff_changes c JOIN medicuria_hr.staff s ON s.id=c.staff_id"
    +" LEFT JOIN medicuria_hr.departments d ON d.id=coalesce(c.to_department_id,s.department_id)"
    +" LEFT JOIN medicuria_hr.positions p ON p.id=coalesce(c.to_position_id,s.position_id)";
   long total=db.jdbc.queryForObject("SELECT count(*)"+from+w,Long.class,base.toArray());
   List<Object> args=new ArrayList<>(base);args.add(size);args.add((long)page*size);
   return db.pageOf(db.rows("SELECT c.id,c.staff_id,s.staff_number,s.given_name,s.family_name,c.kind,c.effective_date,c.status,c.reason,c.requested_by,c.decided_by,c.version,"
    +"d.code AS department_code,p.title AS position_title,c.created_at"+from+w+" ORDER BY c.created_at DESC,c.id LIMIT ? OFFSET ?",args.toArray()),page,size,total);
  });
 }
 private static final Set<String> CHANGE_KINDS=Set.of("ACTIVATE","SUSPEND","REINSTATE","TRANSFER","TERMINATE","REHIRE");

 // ---------------------------------------------------------------- contracts (compensation: COMP_READ / CONTRACT_*)
 public Reply draftContract(Actor a,UUID cmd,UUID staffId,ContractRequest r){
  a.require(Perm.CONTRACT_MANAGE);
  return db.command(a,cmd,"CONTRACT|"+staffId,r,()->{
   List<Map<String,Object>> s=db.rows("SELECT status FROM medicuria_hr.staff WHERE id=? FOR SHARE",staffId);
   if(s.isEmpty())throw new Violation("not_found");
   if("TERMINATED".equals(s.getFirst().get("status")))throw new Violation("invalid_transition");
   if(r==null||!Domain.validCode(r.employerCode())||r.countryCode()==null||!r.countryCode().matches("[A-Z]{2}")||r.currency()==null||!r.currency().matches("[A-Z]{3}")||
      !List.of("MONTHLY","HOURLY").contains(r.payBasis())||r.effectiveFrom()==null||r.positionId()==null||r.baseAmount()==null||!r.baseAmount().matches("\\d{1,14}(\\.\\d{1,4})?"))throw new Violation("invalid_contract");
   if(r.effectiveTo()!=null&&r.effectiveTo().isBefore(r.effectiveFrom()))throw new Violation("invalid_effective_window");
   if(db.rows("SELECT 1 FROM medicuria_hr.positions WHERE id=?",r.positionId()).isEmpty())throw new Violation("not_found");
   int next=db.jdbc.queryForObject("SELECT coalesce(max(contract_version),0)+1 FROM medicuria_hr.contracts WHERE staff_id=?",Integer.class,staffId);
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.contracts(id,cell_id,facility_id,staff_id,contract_version,employer_code,country_code,currency,pay_basis,base_amount,position_id,effective_from,effective_to,status,created_by,version) "+
    "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'DRAFT',?,1)",id,a.cell(),a.facility(),staffId,next,r.employerCode(),r.countryCode(),r.currency(),r.payBasis(),new BigDecimal(r.baseAmount()),r.positionId(),
    Date.valueOf(r.effectiveFrom()),r.effectiveTo()==null?null:Date.valueOf(r.effectiveTo()),a.id());
   db.audit(a,cmd,"CONTRACT",id,"DRAFT",null,"DRAFT",1,m("staffId",staffId.toString(),"contractVersion",next,"currency",r.currency()));  // amount deliberately not in audit/outbox
   return new Reply(201,db.one("SELECT * FROM medicuria_hr.contracts WHERE id=?",id));
  });
 }
 public Reply decideContract(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.CONTRACT_APPROVE);
  return db.command(a,cmd,"CONTRACT_DECIDE|"+id,d,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.contracts WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> c=rows.getFirst();
   if(((Number)c.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"DRAFT".equals(c.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(c.get("createdBy")))throw new Violation("approver_must_be_independent");
   // Nobody decides on their own contract or pay account.
   if(!db.rows("SELECT 1 FROM medicuria_hr.staff WHERE id=? AND user_ref=?",c.get("staffId"),a.id()).isEmpty())throw new Violation("approver_must_be_independent");
   if(!d.approve()){
    db.jdbc.update("UPDATE medicuria_hr.contracts SET status='REJECTED',version=version+1 WHERE id=?",id);
    db.audit(a,cmd,"CONTRACT",id,"REJECT","DRAFT","REJECTED",d.expectedVersion()+1,m());
   }else{
    for(Map<String,Object> old:db.rows("SELECT id,version FROM medicuria_hr.contracts WHERE staff_id=? AND status='ACTIVE' FOR UPDATE",c.get("staffId"))){
     db.jdbc.update("UPDATE medicuria_hr.contracts SET status='SUPERSEDED',effective_to=?,version=version+1 WHERE id=?",
      Date.valueOf(LocalDate.parse((String)c.get("effectiveFrom")).minusDays(1)),old.get("id"));
     db.audit(a,cmd,"CONTRACT",(UUID)old.get("id"),"SUPERSEDE","ACTIVE","SUPERSEDED",((Number)old.get("version")).longValue()+1,m("by",id.toString()));
    }
    db.jdbc.update("UPDATE medicuria_hr.contracts SET status='ACTIVE',approved_by=?,approved_at=clock_timestamp(),version=version+1 WHERE id=?",a.id(),id);
    db.audit(a,cmd,"CONTRACT",id,"ACTIVATE","DRAFT","ACTIVE",d.expectedVersion()+1,m());
   }
   return new Reply(200,db.one("SELECT * FROM medicuria_hr.contracts WHERE id=?",id));
  });
 }
 /**
  * Requests a change of the salary payment account. The endpoint shape is unchanged but it no longer takes effect: a different authenticated person
  * must approve (decideAccountChange). The current account stays in force until then, and every request is kept as append-only history.
  */
 public Reply setPaymentAccount(Actor a,UUID cmd,UUID staffId,AccountRequest r){
  a.require(Perm.CONTRACT_MANAGE);
  return db.command(a,cmd,"ACCOUNT|"+staffId,r,()->{
   if(r==null||r.accountToken()==null||r.accountToken().length()<8||r.accountToken().length()>120||!r.accountToken().matches("[A-Za-z0-9._:/+=-]+")||
      r.accountMask()==null||!r.accountMask().matches("[*A-Za-z0-9 -]{4,20}"))throw new Violation("invalid_account");
   if(db.rows("SELECT 1 FROM medicuria_hr.staff WHERE id=?",staffId).isEmpty())throw new Violation("not_found");
   if(!db.rows("SELECT 1 FROM medicuria_hr.payment_account_changes WHERE staff_id=? AND status='REQUESTED'",staffId).isEmpty())throw new Violation("duplicate_record");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.payment_account_changes(id,cell_id,facility_id,staff_id,account_token,account_mask,status,requested_by,version) VALUES (?,?,?,?,?,?,'REQUESTED',?,1)",
    id,a.cell(),a.facility(),staffId,r.accountToken(),r.accountMask(),a.id());
   db.audit(a,cmd,"ACCOUNTCHANGE",id,"REQUEST",null,"REQUESTED",1,m("staffId",staffId.toString()));   // token never audited
   return new Reply(201,accountChange(id));
  });
 }
 private Map<String,Object> accountChange(UUID id){
  return db.one("SELECT id,staff_id,account_mask,status,requested_by,decided_by,decided_at,decision_note,applied_at,version,created_at FROM medicuria_hr.payment_account_changes WHERE id=?",id);
 }
 public Reply decideAccountChange(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.CONTRACT_APPROVE);
  return db.command(a,cmd,"ACCOUNT_DECIDE|"+id,d,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.payment_account_changes WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> c=rows.getFirst();
   if(((Number)c.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"REQUESTED".equals(c.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(c.get("requestedBy")))throw new Violation("approver_must_be_independent");
   // Nobody decides on their own contract or pay account.
   if(!db.rows("SELECT 1 FROM medicuria_hr.staff WHERE id=? AND user_ref=?",c.get("staffId"),a.id()).isEmpty())throw new Violation("approver_must_be_independent");
   if(!d.approve()&&(d.note()==null||d.note().isBlank()||d.note().length()>300))throw new Violation("reason_required");
   String to=d.approve()?"APPROVED":"REJECTED";
   db.jdbc.update("UPDATE medicuria_hr.payment_account_changes SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE id=?",to,a.id(),d.note()==null?null:d.note().strip(),id);
   if(d.approve())
    db.jdbc.update("INSERT INTO medicuria_hr.payment_accounts(cell_id,facility_id,staff_id,account_token,account_mask,set_by) VALUES (?,?,?,?,?,?) "+
     "ON CONFLICT (cell_id,facility_id,staff_id) DO UPDATE SET account_token=EXCLUDED.account_token,account_mask=EXCLUDED.account_mask,set_by=EXCLUDED.set_by,set_at=clock_timestamp()",
     a.cell(),a.facility(),c.get("staffId"),c.get("accountToken"),c.get("accountMask"),c.get("requestedBy"));
   db.audit(a,cmd,"ACCOUNTCHANGE",id,d.approve()?"APPROVE":"REJECT","REQUESTED",to,d.expectedVersion()+1,m("staffId",c.get("staffId").toString()));
   return new Reply(200,accountChange(id));
  });
 }
 /** Masks and decisions only; the vault token is never returned. */
 public Map<String,Object> listAccountChanges(Actor a,UUID staffId,String status,int page,int size){
  a.require(Perm.COMP_READ);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();StringBuilder w=new StringBuilder(" WHERE true");
   if(staffId!=null){w.append(" AND c.staff_id=?");args.add(staffId);}
   if(status!=null){w.append(" AND c.status=?");args.add(status);}
   String f=" FROM medicuria_hr.payment_account_changes c JOIN medicuria_hr.staff s ON s.id=c.staff_id";
   long total=db.jdbc.queryForObject("SELECT count(*)"+f+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   return db.pageOf(db.rows("SELECT c.id,c.staff_id,s.staff_number,s.family_name,c.account_mask,c.status,c.requested_by,c.decided_by,c.decided_at,c.decision_note,c.applied_at,c.version,c.created_at"+f+w+" ORDER BY c.created_at DESC,c.id LIMIT ? OFFSET ?",args.toArray()),page,size,total);
  });
 }

 // ---------------------------------------------------------------- read-only lists (no writes, facility scoped by RLS)
 private static final Set<String> CONTRACT_STATUSES=Set.of("DRAFT","ACTIVE","SUPERSEDED","ENDED","REJECTED");
 /**
  * Contracts with their end dates. {@code expiringWithinDays} keeps ACTIVE contracts whose end date falls between today and today+N
  * (hospital calendar). The base amount and currency are returned only to holders of COMP_READ.
  */
 public Map<String,Object> listContracts(Actor a,UUID staffId,String status,Integer expiringWithinDays,int page,int size){
  a.require(Perm.STAFF_READ);
  ReadQueries.page(page,size);
  ReadQueries.status(status,CONTRACT_STATUSES);
  Integer within=ReadQueries.withinDays(expiringWithinDays);
  boolean pay=a.has(Perm.COMP_READ);
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();StringBuilder w=new StringBuilder(" WHERE true");
   if(staffId!=null){w.append(" AND c.staff_id=?");args.add(staffId);}
   if(status!=null){w.append(" AND c.status=?");args.add(status);}
   if(within!=null){LocalDate t=today();w.append(" AND c.status='ACTIVE' AND c.effective_to IS NOT NULL AND c.effective_to BETWEEN ? AND ?");args.add(Date.valueOf(t));args.add(Date.valueOf(t.plusDays(within)));}
   String f=" FROM medicuria_hr.contracts c JOIN medicuria_hr.staff s ON s.id=c.staff_id";
   long total=db.jdbc.queryForObject("SELECT count(*)"+f+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   return db.pageOf(db.rows("SELECT c.id,c.staff_id,s.staff_number,s.given_name,s.family_name,c.contract_version,c.employer_code,c.pay_basis,"+(pay?"c.currency,c.base_amount,":"")+
    "c.effective_from,c.effective_to,c.status,c.approved_at,c.version,c.created_at"+f+w+" ORDER BY c.effective_to NULLS LAST,c.created_at DESC,c.id LIMIT ? OFFSET ?",args.toArray()),page,size,total);
  });
 }
 private static final Set<String> BADGE_STATUSES=Set.of("ISSUED","REVOKED");
 /** Badge state per person: never the badge code or its hash. Times come from the badge audit trail. */
 public Map<String,Object> listBadges(Actor a,String status,int page,int size){
  a.require(Perm.STAFF_READ);
  ReadQueries.page(page,size);
  ReadQueries.status(status,BADGE_STATUSES);
  return db.scoped(a,()->{
   String w=status==null?"":status.equals("ISSUED")?" WHERE b.badge_hash IS NOT NULL":" WHERE b.badge_hash IS NULL";
   String f=" FROM medicuria_hr.staff_badges b JOIN medicuria_hr.staff s ON s.id=b.staff_id";
   long total=db.jdbc.queryForObject("SELECT count(*)"+f+w,Long.class);
   return db.pageOf(db.rows("SELECT s.id,s.id AS staff_id,s.staff_number,s.given_name,s.family_name,(b.badge_hash IS NOT NULL) AS active,"+
    "CASE WHEN b.badge_hash IS NOT NULL THEN 'ISSUED' ELSE 'REVOKED' END AS status,b.revision,"+
    "(SELECT max(e.occurred_at) FROM medicuria_hr.audit_events e WHERE e.aggregate_type='STAFF_BADGE' AND e.aggregate_id=b.staff_id AND e.action='ISSUE') AS issued_at,"+
    "(SELECT max(e.occurred_at) FROM medicuria_hr.audit_events e WHERE e.aggregate_type='STAFF_BADGE' AND e.aggregate_id=b.staff_id AND e.action='REVOKE') AS revoked_at"+
    f+w+" ORDER BY s.family_name,s.given_name,s.id LIMIT ? OFFSET ?",size,(long)page*size),page,size,total);
  });
 }
 /** Whether a staff record is linked to a sign-in account, and the latest link request for its staff number. The account id is never returned. */
 public Map<String,Object> accountLink(Actor a,UUID staffId){
  a.require(Perm.STAFF_READ);
  return db.scoped(a,()->{
   Map<String,Object> s=db.one("SELECT id,staff_number,(user_ref IS NOT NULL) AS linked FROM medicuria_hr.staff WHERE id=?",staffId);
   List<Map<String,Object>> r=db.rows("SELECT id,staff_number,status,requested_at,decided_at,decision_note,version FROM medicuria_hr.account_link_requests "+
    "WHERE staff_number=? ORDER BY requested_at DESC,id LIMIT 1",s.get("staffNumber"));
   return m("staffId",s.get("id"),"staffNumber",s.get("staffNumber"),"linked",s.get("linked"),"request",r.isEmpty()?null:r.getFirst());
  });
 }
 private static final Set<String> CREDENTIAL_STATUSES=Set.of("PENDING","VERIFIED","REJECTED","WITHDRAWN");
 /**
  * Credentials (licences, registrations, certificates, qualifications, specialities) with their expiry. {@code expiringWithinDays} keeps
  * VERIFIED credentials whose expiry is on or before today+N, already-expired ones included, so the watch list shows both.
  */
 public Map<String,Object> listCredentials(Actor a,UUID staffId,String kindCsv,String status,Integer expiringWithinDays,int page,int size){
  a.require(Perm.STAFF_READ);
  ReadQueries.page(page,size);
  ReadQueries.status(status,CREDENTIAL_STATUSES);
  List<String> kinds=ReadQueries.kinds(kindCsv);
  Integer within=ReadQueries.withinDays(expiringWithinDays);
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();StringBuilder w=new StringBuilder(" WHERE true");
   if(staffId!=null){w.append(" AND c.staff_id=?");args.add(staffId);}
   if(status!=null){w.append(" AND c.status=?");args.add(status);}
   if(!kinds.isEmpty()){w.append(" AND c.kind IN (").append(String.join(",",Collections.nCopies(kinds.size(),"?"))).append(")");args.addAll(kinds);}
   if(within!=null){w.append(" AND c.status='VERIFIED' AND c.expires_on IS NOT NULL AND c.expires_on<=?");args.add(Date.valueOf(today().plusDays(within)));}
   String f=" FROM medicuria_hr.staff_credentials c JOIN medicuria_hr.staff s ON s.id=c.staff_id";
   long total=db.jdbc.queryForObject("SELECT count(*)"+f+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   return db.pageOf(db.rows("SELECT c.id,c.staff_id,s.staff_number,s.given_name,s.family_name,c.kind,c.title,c.number,c.issuer,c.issued_on,c.expires_on,c.document_ref,"+
    "c.status,c.entered_at,c.decided_at,c.version"+f+w+" ORDER BY c.expires_on NULLS LAST,c.entered_at DESC,c.id LIMIT ? OFFSET ?",args.toArray()),page,size,total);
  });
 }
}
