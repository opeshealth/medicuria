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

/**
 * M24-S01/S02: organisation, workforce records, dated lifecycle changes (maker-checker) and employment contracts.
 * Called by the HR routes. Writes only the medicuria_hr schema, with audit and outbox in the same transaction.
 * Nobody approves their own change, contract or payment account, and no account number is kept: only a token and a mask.
 */
@Service
public class StaffService {
 private static final java.security.SecureRandom BADGE_RANDOM=new java.security.SecureRandom();
 private final Db db;
 private final DepartmentService departments;
 public StaffService(Db db){this.db=db;this.departments=new DepartmentService(db);}

 /** nameFr: the hospital's own French name; blank or missing: none. */
 public record DeptRequest(String code,String name,String nameFr){
  public DeptRequest(String code,String name){this(code,name,null);}
 }
 public record FrenchName(String nameFr){}
 private static String frenchName(String v){
  String t=v==null||v.isBlank()?null:v.strip();
  if(t!=null&&(t.length()>120||t.chars().anyMatch(c->c<32)))throw new Violation("invalid_department");
  return t;
 }
 public record PositionRequest(String code,String title,UUID departmentId){}
 public record OnboardRequest(String staffNumber,String givenName,String familyName,UUID departmentId,UUID positionId,LocalDate hireDate,String classification,UUID userRef){}
 public record ChangeRequest(long expectedVersion,String kind,LocalDate effectiveDate,String reason,UUID toDepartmentId,UUID toPositionId){}
 public record Decision(long expectedVersion,boolean approve,String note){}
 public record ContractRequest(String employerCode,String countryCode,String currency,String payBasis,String baseAmount,UUID positionId,LocalDate effectiveFrom,LocalDate effectiveTo){}
 public record AccountRequest(String accountToken,String accountMask){}
 /** HR "Edit details" of someone else's file (V536): names and the identity card. Blank means unchanged; sex is MALE or FEMALE only. */
 public record DetailsRequest(long expectedVersion,String givenName,String familyName,String sex,LocalDate birthDate,String nationality,String idCard,String maritalStatus,String idDocumentType){}

 /** The true hire date, or known=false when it is not known yet (V1542). */
 public record HireDateRequest(long expectedVersion,LocalDate hireDate,Boolean known){}

 LocalDate today(){return LocalDate.ofInstant(db.clock.instant(),db.zone());}

 /** Adds a department. The code is unique in the hospital. Needs m24:staff_manage. */
 public Reply createDepartment(Actor a,UUID cmd,DeptRequest r){
  a.require(Perm.STAFF_MANAGE);
  return db.command(a,cmd,"DEPT",r,()->{
   if(r==null||!Domain.validCode(r.code())||r.name()==null||r.name().isBlank()||r.name().length()>120)throw new Violation("invalid_department");
   if(!db.rows("SELECT 1 FROM medicuria_hr.departments WHERE code=?",r.code()).isEmpty())throw new Violation("duplicate_record");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.departments(id,cell_id,facility_id,code,name,name_fr) VALUES (?,?,?,?,?,?)",id,a.cell(),a.facility(),r.code(),r.name().strip(),frenchName(r.nameFr()));
   db.audit(a,cmd,"DEPARTMENT",id,"CREATE",null,"ACTIVE",1,m("code",r.code()));
   return new Reply(201,db.one("SELECT * FROM medicuria_hr.departments WHERE id=?",id));
  });
 }
 /** Adds a position to a department. The code is unique in the hospital. Needs m24:staff_manage. */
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
 // ---------------------------------------------------------------- establishment: planned headcount per position (V781, maker-checker)
 public record HeadcountProposal(UUID positionId,Integer plannedHeadcount,String reason){}
 /** Proposes a planned headcount for a position (m24:staff_manage); a different person decides it. */
 public Reply proposeHeadcount(Actor a,UUID cmd,HeadcountProposal r){
  a.require(Perm.STAFF_MANAGE);
  return db.command(a,cmd,"HEADCOUNT_PROPOSE",r,()->{
   if(r==null||r.positionId()==null||r.plannedHeadcount()==null||r.plannedHeadcount()<0||r.plannedHeadcount()>10000
      ||r.reason()!=null&&r.reason().length()>300)throw new Violation("invalid_headcount");
   if(db.rows("SELECT 1 FROM medicuria_hr.positions WHERE id=?",r.positionId()).isEmpty())throw new Violation("not_found");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.position_headcount_plans(id,cell_id,facility_id,position_id,planned_headcount,reason,proposed_by) VALUES (?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),r.positionId(),r.plannedHeadcount(),r.reason()==null||r.reason().isBlank()?null:r.reason().trim(),a.id());
   db.audit(a,cmd,"HEADCOUNT_PLAN",id,"PROPOSE",null,"PROPOSED",1,m("positionId",r.positionId().toString(),"plannedHeadcount",r.plannedHeadcount()));
   DecisionNotices.ask(db,a,cmd,DecisionNotices.HEADCOUNT,id,"/workforce/hr/work",DecisionRules.recruitmentJobs(db),DecisionNotices.RECRUITMENT);
   return new Reply(201,db.one("SELECT * FROM medicuria_hr.position_headcount_plans WHERE id=?",id));
  });
 }
 /** Approves or refuses a proposed headcount, by the person the hospital chose (DecisionRules); the proposer only where people_second_person_required is off (stamped, V1565). */
 public Reply decideHeadcount(Actor a,UUID cmd,UUID id,Decision d){
  if(!a.has(Perm.RECRUITMENT_DECIDE))a.require(Perm.STAFF_APPROVE);
  return db.command(a,cmd,"HEADCOUNT_DECIDE|"+id,d,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.position_headcount_plans WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   if(d==null||((Number)x.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"PROPOSED".equals(x.get("status")))throw new Violation("invalid_transition");
   boolean alone=HrLimits.alone(db,a,"position_headcount_plans",x,x.get("proposedBy"),"decider_must_be_independent");
   DecisionRules.requireRecruitment(db,a);
   if(!d.approve()&&(d.note()==null||d.note().isBlank()))throw new Violation("reason_required");
   String to=d.approve()?"APPROVED":"REFUSED";
   db.jdbc.update("UPDATE medicuria_hr.position_headcount_plans SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE id=?",
    to,a.id(),d.note()==null||d.note().isBlank()?null:d.note().trim(),id);
   db.audit(a,cmd,"HEADCOUNT_PLAN",id,d.approve()?"APPROVE":"REFUSE","PROPOSED",to,d.expectedVersion()+1,alone?m("singlePerson",true):m());
   DecisionNotices.tell(db,a,cmd,DecisionNotices.HEADCOUNT,d.approve(),"/workforce/hr/work",x.get("proposedBy"));
   return new Reply(200,db.one("SELECT * FROM medicuria_hr.position_headcount_plans WHERE id=?",id));
  });
 }
 /** Establishment per position: plan in force (latest approved), active staff, vacant; plus pending proposals and the vacant total. */
 public Map<String,Object> establishment(Actor a){
  a.require(Perm.STAFF_READ);
  return db.scoped(a,()->{
   List<Map<String,Object>> rows=db.rows("SELECT p.id AS position_id,p.code,p.title,d.name AS department,"+
    "(SELECT h.planned_headcount FROM medicuria_hr.position_headcount_plans h WHERE h.position_id=p.id AND h.status='APPROVED' ORDER BY h.decided_at DESC,h.id LIMIT 1) AS planned,"+
    "(SELECT count(*) FROM medicuria_hr.staff s WHERE s.position_id=p.id AND s.status='ACTIVE') AS active"+
    " FROM medicuria_hr.positions p JOIN medicuria_hr.departments d ON d.id=p.department_id ORDER BY d.name,p.code");
   long vacant=0;boolean planned=false;
   for(Map<String,Object> r:rows){
    Object pl=r.get("planned");long act=((Number)r.get("active")).longValue();
    if(pl==null){r.put("vacant",null);continue;}
    planned=true;long v=Math.max(((Number)pl).longValue()-act,0);r.put("vacant",v);vacant+=v;
   }
   List<Map<String,Object>> proposals=db.rows("SELECT id,position_id,planned_headcount,reason,status,proposed_by,proposed_at,version,single_person_allowed FROM medicuria_hr.position_headcount_plans WHERE status='PROPOSED' ORDER BY proposed_at");
   boolean decides=DecisionRules.decidesRecruitment(db,a);
   for(var p:proposals)p.put("canDecide",decides&&HrLimits.mayDecide(db,a,"position_headcount_plans",p,p.get("proposedBy")));   // the screen shows the buttons only to a person who can decide
   return m("positions",rows,"vacantTotal",planned?vacant:null,"proposals",proposals);
  });
 }

 /** Gives a department its French name, or takes it away (blank). The name itself and the code do not change. Needs m24:staff_manage. */
 public Reply nameInFrench(Actor a,UUID cmd,UUID id,FrenchName r){
  a.require(Perm.STAFF_MANAGE);
  String name=frenchName(r==null?null:r.nameFr());
  return db.command(a,cmd,"DEPT_NAME_FR|"+id,r,()->{
   if(db.jdbc.update("UPDATE medicuria_hr.departments SET name_fr=? WHERE id=? AND NOT closed",name,id)!=1)throw new Violation("not_found");
   db.audit(a,cmd,"DEPARTMENT",id,"NAME_FR","ACTIVE","ACTIVE",1,m("nameFr",name==null?"":name));
   return new Reply(200,db.one("SELECT * FROM medicuria_hr.departments WHERE id=?",id));
  });
 }
 /** Departments and positions, with the letters a new staff ID of each department starts with. */
 public Map<String,Object> organisation(Actor a){
  a.require(Perm.STAFF_READ);
  return db.scoped(a,()->{
   var settings=FacilitySettings.current(db);String map=FacilitySettings.text(settings,"staff_id_department_letters"),hospital=FacilitySettings.text(settings,"staff_id_prefix");
   List<Map<String,Object>> departments=db.rows("SELECT id,code,name,name_fr FROM medicuria_hr.departments ORDER BY code");
   // The letters a new staff ID of this department starts with: sign-in uses them for a person whose file has no staff ID yet.
   for(Map<String,Object> d:departments)d.put("staffIdLetters",StaffIds.lettersFor((String)d.get("code"),map,hospital));
   return m("departments",departments,
   "positions",db.rows("SELECT id,code,title,department_id FROM medicuria_hr.positions ORDER BY code"));});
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
   if(r.hireDate().isAfter(today().plusDays(HrLimits.number(db,"staff_date_max_days_ahead"))))throw new Violation("effective_date_conflict",List.of("TOO_FAR_AHEAD"));
   if(db.rows("SELECT 1 FROM medicuria_hr.positions WHERE id=? AND department_id=?",r.positionId(),r.departmentId()).isEmpty())throw new Violation("not_found");
   if(r.staffNumber()!=null&&!db.rows("SELECT 1 FROM medicuria_hr.staff WHERE staff_number=?",r.staffNumber()).isEmpty())throw new Violation("duplicate_record");
   String staffId=nextStaffId(a,r.departmentId());
   String staffNumber=r.staffNumber()==null?staffId:r.staffNumber();
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.staff(id,cell_id,facility_id,staff_id,staff_number,given_name,family_name,status,classification,department_id,position_id,user_ref,hire_date,last_effective_date,version,created_by) "+
    "VALUES (?,?,?,?,?,?,?,'ONBOARDING',?,?,?,?,?,?,1,?)",id,a.cell(),a.facility(),staffId,staffNumber,r.givenName().strip(),r.familyName().strip(),cls,r.departmentId(),r.positionId(),r.userRef(),
    Date.valueOf(r.hireDate()),Date.valueOf(r.hireDate()),a.id());
   db.audit(a,cmd,"STAFF",id,"ONBOARD",null,"ONBOARDING",1,m("staffId",staffId,"staffNumber",staffNumber,"classification",cls));
   return new Reply(201,staff(a,id));
  });
 }
 /** Next staff ID for this hospital: the letters of the person's department and the hospital-wide counter (row lock, so never repeated). */
 private String nextStaffId(Actor a,UUID department){
  var settings=FacilitySettings.current(db);
  String prefix=StaffIds.lettersFor((String)db.one("SELECT code FROM medicuria_hr.departments WHERE id=?",department).get("code"),
   FacilitySettings.text(settings,"staff_id_department_letters"),FacilitySettings.text(settings,"staff_id_prefix"));
  db.jdbc.update("INSERT INTO medicuria_hr.staff_id_counters(cell_id) VALUES (?) ON CONFLICT DO NOTHING",a.cell());
  Long next=db.jdbc.queryForObject("UPDATE medicuria_hr.staff_id_counters SET last_value=GREATEST(last_value+1,?) WHERE cell_id=? RETURNING last_value",Long.class,StaffIds.FIRST_NUMBER,a.cell());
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
 /** Stops the gate badge at once. The attendance lock comes first, so a scan in progress and this change cannot cross. */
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
 /** The badge a person reported lost stops working, as part of the decision on that report (SelfRequestService): that decision holds the right. */
 void revokeReportedBadge(Actor a,UUID cmd,UUID staffId){db.lockAttendance(staffId);disableBadge(a,cmd,staffId);}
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
   "s.hire_date,s.hire_date_known,s.termination_date,s.last_effective_date,s.version,s.updated_at FROM medicuria_hr.staff s JOIN medicuria_hr.departments d ON d.id=s.department_id "+
   "JOIN medicuria_hr.positions p ON p.id=s.position_id WHERE s.id=?",id);
 }
 public Map<String,Object> list(Actor a,String q,UUID department,String status,int page,int size){return list(a,q,department,status,page,size,false);}
 /** includeSex: the sex of each person, for those who read the private part of a staff file. */
 public Map<String,Object> list(Actor a,String q,UUID department,String status,int page,int size,boolean includeSex){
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
   // The sex belongs to the private part of the file (V536): same readers as get(), sent only when asked for and each reading audited.
   boolean sex=includeSex&&a.readsPrivate();
   Map<String,Object> out=db.pageOf(db.rows("SELECT s.id,s.staff_id,s.staff_number,s.given_name,s.family_name,s.status,s.classification,d.code AS department_code,p.title AS position_title,s.hire_date,s.hire_date_known,s.version,"+
    (sex?"(SELECT i.sex FROM medicuria_hr.staff_identity i WHERE i.cell_id=s.cell_id AND i.facility_id=s.facility_id AND i.staff_id=s.id)":"NULL::text")+" AS sex"+from+w+
    " ORDER BY s.family_name,s.given_name,s.id LIMIT ? OFFSET ?",args.toArray()),page,size,total);
   out.put("sexShown",sex);
   if(sex)db.auditPrivateRead(a,null,"sex");
   return out;
  });
 }
 private static final Set<String> ID_DOCUMENTS=Set.of("NATIONAL_ID_CARD","PASSPORT");   // as drawn (15-administration-it.html, onboarding); also a check of V1545
 private static final Set<String> SEXES=Set.of("MALE","FEMALE"),MARITAL=Set.of("SINGLE","MARRIED","DIVORCED","WIDOWED","SEPARATED");
 private static String opt(String v,int max,String field){
  if(v==null||v.isBlank())return null;String x=v.strip();if(x.length()>max)throw new Violation("invalid_field",List.of(field));return x;
 }
 /** Whoever keeps or approves staff files edits another person's names and identity card: Human Resources, the hospital director and the
  *  administrator who prepares staff records (owner, 28 December 2026). Versioned on the staff record, history kept in staff_detail_edits,
  *  audited in the same transaction. Nobody edits their own record this way (they use POST /me/profile). */
 public Reply editDetails(Actor a,UUID cmd,UUID staffId,DetailsRequest r){
  if(!a.has(Perm.STAFF_MANAGE))a.require(Perm.STAFF_APPROVE);
  if(r==null)throw new Violation("invalid_field",List.of("body"));
  String given=opt(r.givenName(),120,"givenName"),family=opt(r.familyName(),120,"familyName"),nat=opt(r.nationality(),80,"nationality"),card=opt(r.idCard(),40,"idCard");
  if(card!=null&&card.indexOf('•')>=0)throw new Violation("invalid_field",List.of("idCard"));   // a masked number sent back is not a number
  String sex=opt(r.sex(),6,"sex"),marital=opt(r.maritalStatus(),12,"maritalStatus");
  String document=opt(r.idDocumentType(),24,"idDocumentType");
  if(document!=null&&!ID_DOCUMENTS.contains(document))throw new Violation("invalid_field",List.of("idDocumentType"));
  if(sex!=null&&!SEXES.contains(sex))throw new Violation("invalid_field",List.of("sex"));
  if(marital!=null&&!MARITAL.contains(marital))throw new Violation("invalid_field",List.of("maritalStatus"));
  if(r.birthDate()!=null&&(r.birthDate().isAfter(LocalDate.ofInstant(db.clock.instant(),db.zone(a)))||r.birthDate().isBefore(LocalDate.of(1900,1,1))))throw new Violation("invalid_field",List.of("birthDate"));
  return db.command(a,cmd,"STAFF_DETAILS|"+staffId,r,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.staff WHERE id=? FOR UPDATE",staffId);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   if(a.id().equals(x.get("userRef")))throw new Violation("editor_must_be_independent");
   long v=((Number)x.get("version")).longValue();
   if(v!=r.expectedVersion())throw new Violation("stale_version");
   Map<String,Object> idn=identity(staffId);
   Map<String,Object> before=new TreeMap<>(),after=new TreeMap<>();
   Object[][] pairs={{"givenName",x.get("givenName"),given},{"familyName",x.get("familyName"),family},{"sex",idn==null?null:idn.get("sex"),sex},
    {"birthDate",idn==null?null:idn.get("birthDate"),r.birthDate()},{"nationality",idn==null?null:idn.get("nationality"),nat},
    {"idCard",idn==null?null:idn.get("idCard"),card},{"maritalStatus",idn==null?null:idn.get("maritalStatus"),marital},
    {"idDocumentType",idn==null?null:idn.get("idDocumentType"),document}};
   for(Object[] p:pairs){
    if(p[2]==null)continue;
    if(String.valueOf(p[2]).equals(String.valueOf(p[1])))continue;
    before.put((String)p[0],p[1]==null?"":String.valueOf(p[1]));after.put((String)p[0],String.valueOf(p[2]));
   }
   if(after.isEmpty())throw new Violation("invalid_field",List.of("nothing_changed"));
   db.jdbc.update("UPDATE medicuria_hr.staff SET given_name=COALESCE(?,given_name),family_name=COALESCE(?,family_name),version=version+1,updated_at=clock_timestamp() WHERE id=?",given,family,staffId);
   if(idn==null)
    db.jdbc.update("INSERT INTO medicuria_hr.staff_identity(cell_id,facility_id,staff_id,sex,birth_date,nationality,id_card,marital_status,id_document_type,updated_by,version) VALUES (?,?,?,?,?,?,?,?,?,?,1)",
     a.cell(),a.facility(),staffId,sex,r.birthDate(),nat,card,marital,document,a.id());
   else
    db.jdbc.update("UPDATE medicuria_hr.staff_identity SET sex=COALESCE(?,sex),birth_date=COALESCE(?,birth_date),nationality=COALESCE(?,nationality),id_card=COALESCE(?,id_card),"+
     "marital_status=COALESCE(?,marital_status),id_document_type=COALESCE(?,id_document_type),updated_by=?,updated_at=clock_timestamp(),version=version+1 WHERE staff_id=?",sex,r.birthDate(),nat,card,marital,document,a.id(),staffId);
   db.jdbc.update("INSERT INTO medicuria_hr.staff_detail_edits(id,cell_id,facility_id,staff_id,edited_by,before,after,staff_version) VALUES (?,?,?,?,?,?::jsonb,?::jsonb,?)",
    UUID.randomUUID(),a.cell(),a.facility(),staffId,a.id(),db.encode(before),db.encode(after),v+1);
   // the audit names the fields changed, never their values (identity card numbers stay out of the audit trail)
   db.audit(a,cmd,"STAFF",staffId,"EDIT_DETAILS",String.valueOf(x.get("status")),String.valueOf(x.get("status")),v+1,m("fields",String.join(",",after.keySet())));
   Map<String,Object> out=new LinkedHashMap<>(staff(a,staffId));out.put("identity",forReader(a,identity(staffId)));
   return new Reply(200,out);
  });
 }
 /** HR corrects another person's hire date, or says it is not known yet. A date given is a known date. Same rules as editDetails: versioned, kept in
  *  staff_detail_edits, audited in the same transaction, never the own file. Not later than the last employment change (also a database check). */
 public Reply setHireDate(Actor a,UUID cmd,UUID staffId,HireDateRequest r){
  if(!a.has(Perm.STAFF_MANAGE))a.require(Perm.STAFF_APPROVE);
  if(r==null||r.known()==null||r.known()!=(r.hireDate()!=null))throw new Violation("invalid_field",List.of("hireDate"));
  return db.command(a,cmd,"STAFF_HIRE_DATE|"+staffId,r,()->{
   Map<String,Object> x=lockStaff(staffId,r.expectedVersion());
   if(a.id().equals(x.get("userRef")))throw new Violation("editor_must_be_independent");
   String was=(String)x.get("hireDate"),now=r.known()?r.hireDate().toString():was;
   if(r.known()){
    if(r.hireDate().isBefore(LocalDate.of(1900,1,1)))throw new Violation("invalid_field",List.of("hireDate"));
    if(r.hireDate().isAfter(LocalDate.parse((String)x.get("lastEffectiveDate"))))throw new Violation("effective_date_conflict",List.of("AFTER_LAST_CHANGE"));
   }
   if(r.known().equals(x.get("hireDateKnown"))&&now.equals(was))throw new Violation("invalid_field",List.of("nothing_changed"));
   long v=r.expectedVersion()+1;String status=(String)x.get("status");
   db.jdbc.update("UPDATE medicuria_hr.staff SET hire_date=?,hire_date_known=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",Date.valueOf(now),r.known(),staffId);
   db.jdbc.update("INSERT INTO medicuria_hr.staff_detail_edits(id,cell_id,facility_id,staff_id,edited_by,before,after,staff_version) VALUES (?,?,?,?,?,?::jsonb,?::jsonb,?)",
    UUID.randomUUID(),a.cell(),a.facility(),staffId,a.id(),db.encode(m("hireDate",was,"hireDateKnown",x.get("hireDateKnown"))),db.encode(m("hireDate",now,"hireDateKnown",r.known())),v);
   db.audit(a,cmd,"STAFF",staffId,"HIRE_DATE",status,status,v,m("known",r.known()));
   return new Reply(200,staff(a,staffId));
  });
 }
 /** Shows only the end of the identity card number to a reader who may not see it in full. */
 private static Map<String,Object> forReader(Actor a,Map<String,Object> idn){
  if(idn!=null&&!a.readsIdentityCard())idn.computeIfPresent("idCard",(k,v)->masked((String)v));
  return idn;
 }
 /** Only the last three characters. */
 static String masked(String v){return v.length()<=3?"•".repeat(v.length()):"•".repeat(Math.min(v.length()-3,8))+v.substring(v.length()-3);}
 private Map<String,Object> identity(UUID staffId){
  List<Map<String,Object>> r=db.rows("SELECT sex,birth_date,nationality,id_card,id_document_type,marital_status,version,updated_at FROM medicuria_hr.staff_identity WHERE staff_id=?",staffId);
  return r.isEmpty()?null:r.getFirst();
 }

 /** One staff file. The private part is shown to the person, Human Resources and the director; reading it for somebody else is audited. */
 public Map<String,Object> get(Actor a,UUID id){
  a.require(Perm.STAFF_READ);
  return db.scoped(a,()->{
   Map<String,Object> s=new LinkedHashMap<>(staff(a,id));
   s.put("canManageBadge",a.has(Perm.STAFF_MANAGE));
   // V536 identity: the person, Human Resources and m24:staff_private_read; the identity card number in full only for the first two (not for an administrator who prepares staff records).
   boolean own=db.ownRecord(id),shown=own||a.readsPrivate();
   Map<String,Object> idn=shown?identity(id):null;
   s.put("privateShown",shown);s.put("identity",own?idn:forReader(a,idn));
   if(shown&&!own)db.auditPrivateRead(a,id,"identity");
   // current grade: the latest approved promotion in the staff records register (read-only here; changed only by a promotion)
   List<Map<String,Object>> g=db.rows("SELECT fields->>'grade' AS grade,last_at AS since FROM medicuria_hr.staff_records WHERE staff_id=? AND kind='promotions' AND status='APPROVED' ORDER BY last_at DESC NULLS LAST LIMIT 1",id);
   s.put("grade",g.isEmpty()?null:g.getFirst());
   // Whether a current badge exists; the badge value itself is never returned.
   s.put("badgeActive",!db.rows("SELECT 1 FROM medicuria_hr.staff_badges WHERE staff_id=? AND badge_hash IS NOT NULL",id).isEmpty());
   s.put("changes",db.rows("SELECT id,kind,effective_date,status,reason,requested_by,decided_by,applied_at FROM medicuria_hr.staff_changes WHERE staff_id=? ORDER BY created_at DESC LIMIT 50",id));
   if(!shown)for(Object c:(List<?>)s.get("changes")){@SuppressWarnings("unchecked") Map<String,Object> x=(Map<String,Object>)c;x.put("reason",null);}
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
  return db.command(a,cmd,"CHANGE|"+staffId,r,()->insertChange(a,cmd,staffId,r));
 }
 /**
  * The dated change that opens a leaving ({@link LeavingService#start}). Whoever writes or approves staff files may record it: the hospital
  * director holds only m24:staff_approve and must be able to start a departure. Only TERMINATE; every other check is the change's own, and the
  * approval still belongs to a person other than the one who recorded it.
  */
 Reply requestLeaving(Actor a,UUID cmd,UUID staffId,ChangeRequest r){
  if(!a.has(Perm.STAFF_MANAGE))a.require(Perm.STAFF_APPROVE);
  if(!"TERMINATE".equals(r.kind()))throw new Violation("invalid_field",List.of("kind"));
  return db.command(a,cmd,"CHANGE|"+staffId,r,()->insertChange(a,cmd,staffId,r));
 }
 /** Inside a command: the checks and the row of a dated change, shared with the onboarding choice of a department. */
 private Reply insertChange(Actor a,UUID cmd,UUID staffId,ChangeRequest r){return insertChange(a,cmd,staffId,r,null);}
 /** ownRequest: the person's own request that this change carries out (V1560); the database checks that it fits. Nobody is asked again then. */
 private Reply insertChange(Actor a,UUID cmd,UUID staffId,ChangeRequest r,UUID ownRequest){
   Map<String,Object> s=lockStaff(staffId,r.expectedVersion());
   ChangeKind kind=Domain.parse(ChangeKind.class,r.kind(),"kind");
   if(r.reason()==null||r.reason().isBlank()||r.reason().length()>300)throw new Violation("reason_required");
   StaffStatus st=StaffStatus.valueOf((String)s.get("status"));
   if(!st.canApply(kind))throw new Violation("invalid_transition");
   Domain.checkEffectiveDate(kind,r.effectiveDate(),LocalDate.parse((String)s.get("hireDate")),LocalDate.parse((String)s.get("lastEffectiveDate")),
    s.get("terminationDate")==null?null:LocalDate.parse((String)s.get("terminationDate")),today(),HrLimits.number(db,"staff_date_max_days_ahead"));
   if(kind==ChangeKind.TRANSFER&&(r.toDepartmentId()==null||r.toPositionId()==null||
      db.rows("SELECT 1 FROM medicuria_hr.positions WHERE id=? AND department_id=?",r.toPositionId(),r.toDepartmentId()).isEmpty()))throw new Violation("invalid_transfer");
   if(!db.rows("SELECT 1 FROM medicuria_hr.staff_changes WHERE staff_id=? AND status IN ('REQUESTED','SCHEDULED')",staffId).isEmpty())throw new Violation("duplicate_record");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.staff_changes(id,cell_id,facility_id,staff_id,kind,effective_date,to_department_id,to_position_id,reason,status,requested_by,version,self_request_id) VALUES (?,?,?,?,?,?,?,?,?,'REQUESTED',?,1,?)",
    id,a.cell(),a.facility(),staffId,kind.name(),Date.valueOf(r.effectiveDate()),r.toDepartmentId(),r.toPositionId(),r.reason().strip(),a.id(),ownRequest);
   db.audit(a,cmd,"STAFFCHANGE",id,"REQUEST",null,"REQUESTED",1,m("kind",kind.name(),"staffId",staffId.toString()));
   // The leaders the hospital picked are asked (setting staff_change_approvers). Where one person may end an employment, the director is not needed.
   if(ownRequest==null){
    boolean alone=kind==ChangeKind.TERMINATE&&!db.rows("SELECT 1 FROM medicuria_hr.staff_changes WHERE id=? AND single_person_allowed",id).isEmpty();
    if(alone)DecisionNotices.ask(db,a,cmd,DecisionNotices.CHANGE.get(kind),id,"/workforce/hr/work",List.of(DecisionNotices.Job.HR));
    else DecisionRules.askForStaffChange(db,a,cmd,DecisionNotices.CHANGE.get(kind),id,"/workforce/hr/work");
   }
   return new Reply(201,db.one("SELECT * FROM medicuria_hr.staff_changes WHERE id=?",id));
 }
 /**
  * Inside the approval of a person's own request (SelfRequestService): the dated change, with the usual checks. The person asked and the caller
  * approves, so there is no third person. The caller's right was checked by the approval. Returns the change, still REQUESTED.
  */
 UUID changeFromOwnRequest(Actor a,UUID cmd,ChangeKind kind,Map<String,Object> request){
  UUID staffId=(UUID)request.get("staffId");
  var s=db.rows("SELECT version FROM medicuria_hr.staff WHERE id=? FOR UPDATE",staffId);
  if(s.isEmpty())throw new Violation("not_found");
  Reply r=insertChange(a,cmd,staffId,new ChangeRequest(((Number)s.getFirst().get("version")).longValue(),kind.name(),LocalDate.parse((String)request.get("workDate")),(String)request.get("reason"),
   (UUID)request.get("toDepartmentId"),(UUID)request.get("toPositionId")),(UUID)request.get("id"));
  return (UUID)((Map<?,?>)r.body()).get("id");
 }
 /** The transfer a person asked for and the caller approves: applied now when its day has come, otherwise on that day. */
 void transferFromOwnRequest(Actor a,UUID cmd,Map<String,Object> request){
  UUID change=changeFromOwnRequest(a,cmd,ChangeKind.TRANSFER,request);
  db.jdbc.update("UPDATE medicuria_hr.staff_changes SET status='SCHEDULED',decided_at=clock_timestamp(),version=version+1 WHERE id=?",change);
  db.audit(a,cmd,"STAFFCHANGE",change,"APPROVE","REQUESTED","SCHEDULED",2,m("ownRequest",request.get("id").toString()));
  if(!LocalDate.parse((String)request.get("workDate")).isAfter(today()))apply(a,cmd,change);
 }
 /** Another person approves or refuses a dated change; the one who asked only where the hospital chose so (stamped on the change, V1563). Approved: applied now when its day has come, otherwise on that day (applyDue). */
 public Reply decideChange(Actor a,UUID cmd,UUID changeId,Decision d){
  return db.command(a,cmd,"CHANGE_DECIDE|"+changeId,d,()->{
   String as=DecisionRules.requireStaffChanges(db,a);
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.staff_changes WHERE id=? FOR UPDATE",changeId);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> c=rows.getFirst();
   if(((Number)c.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"REQUESTED".equals(c.get("status")))throw new Violation("invalid_transition");
   boolean alone=a.id().equals(c.get("requestedBy"));
   if(alone&&!HrLimits.askerMayDecide(c))throw new Violation("approver_must_be_independent");
   // Nobody decides a change of their own employment, also when somebody else asked for it.
   if(Boolean.TRUE.equals(db.jdbc.queryForObject("SELECT medicuria_hr.leaving_is_own(?)",Boolean.class,c.get("staffId"))))throw new Violation("decider_is_subject");
   if(alone)HrLimits.alone(db,true,c.get("staffId"));
   if(!d.approve()){
    if(d.note()==null||d.note().isBlank())throw new Violation("reason_required");
    db.jdbc.update("UPDATE medicuria_hr.staff_changes SET status='REJECTED',decided_by=?,decided_at=clock_timestamp(),version=version+1 WHERE id=?",a.id(),changeId);
    db.audit(a,cmd,"STAFFCHANGE",changeId,"REJECT","REQUESTED","REJECTED",d.expectedVersion()+1,m("note",d.note(),"singlePerson",alone,"decidedAs",as));
    return new Reply(200,db.one("SELECT * FROM medicuria_hr.staff_changes WHERE id=?",changeId));
   }
   boolean due=!LocalDate.parse((String)c.get("effectiveDate")).isAfter(today());
   db.jdbc.update("UPDATE medicuria_hr.staff_changes SET status='SCHEDULED',decided_by=?,decided_at=clock_timestamp(),version=version+1 WHERE id=?",a.id(),changeId);
   db.audit(a,cmd,"STAFFCHANGE",changeId,"APPROVE","REQUESTED","SCHEDULED",d.expectedVersion()+1,m("singlePerson",alone,"decidedAs",as));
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
   // A renewal approved ahead never begins when the person leaves before its first day; the contract still running then (superseded by it) ends on the last day.
   for(Map<String,Object> n:db.rows("SELECT id,version FROM medicuria_hr.contracts WHERE staff_id=? AND status='ACTIVE' AND effective_from>? FOR UPDATE",s.get("id"),Date.valueOf(eff))){
    db.jdbc.update("UPDATE medicuria_hr.contracts SET status='REJECTED',version=version+1 WHERE id=?",n.get("id"));
    db.audit(a,cmd,"CONTRACT",(UUID)n.get("id"),"NEVER_BEGAN","ACTIVE","REJECTED",((Number)n.get("version")).longValue()+1,m("changeId",changeId.toString()));
   }
   db.jdbc.update("UPDATE medicuria_hr.contracts SET status='ENDED',effective_to=?,version=version+1 WHERE staff_id=? AND (status='ACTIVE' OR status='SUPERSEDED' AND effective_from<=? AND effective_to>?)",
    Date.valueOf(eff),s.get("id"),Date.valueOf(eff),Date.valueOf(eff));
   // Without this a lost badge from the ended employment would work again after a REHIRE. The staff row lock above orders this against issueBadge.
   disableBadge(a,cmd,(UUID)s.get("id"));
  }
  db.jdbc.update("UPDATE medicuria_hr.staff_changes SET status='APPLIED',applied_at=clock_timestamp(),version=version+1 WHERE id=?",changeId);
  // A suspension, and its end, reach the sign-in through an order written in this same transaction.
  AccessOrders.follow(db,a,cmd,changeId,(UUID)s.get("id"),kind);
  if(kind==ChangeKind.TRANSFER&&s.get("userRef")!=null)DecisionNotices.checkJob(db,a,cmd,s.get("staffNumber"));
  db.audit(a,cmd,"STAFF",(UUID)s.get("id"),kind.name(),from.name(),to.name(),v,m("effectiveDate",eff.toString(),"changeId",changeId.toString()));
 }
 /** Applies every approved change whose day has come. Safe to run again: an applied change is no longer SCHEDULED. */
 public Reply applyDue(Actor a,UUID cmd){
  a.require(Perm.STAFF_APPROVE);
  return db.command(a,cmd,"APPLY_DUE",m("day",LocalDate.ofInstant(db.clock.instant(),db.zone(a)).toString()),()->{
   int n=0;
   // Somebody who leaves works through the last day: their employment ends at the hour of the leaving case (V1539), not on that morning.
   for(Map<String,Object> c:db.rows("SELECT id FROM medicuria_hr.staff_changes s WHERE status='SCHEDULED' AND effective_date<=? AND NOT EXISTS (SELECT 1 FROM medicuria_hr.leaving_cases l WHERE l.id=s.id AND l.employment_ends_at>?) "
     +"ORDER BY effective_date,id FOR UPDATE OF s",Date.valueOf(today()),java.sql.Timestamp.from(db.clock.instant()))){
    apply(a,cmd,(UUID)c.get("id"));n++;
   }
   return new Reply(200,m("applied",n));
  });
 }
 public Map<String,Object> listChanges(Actor a,String status,int page,int size){return listChanges(a,status,null,page,size);}
 /** Change requests, newest first; kind takes one kind or a comma list (TRANSFER,ACTIVATE). Rows carry the person's names and the
  *  target (or current) department and position, so drawn lists can show and count them by department. Why somebody leaves (leaving_reason)
  *  is private, as the reason is. */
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
   List<Map<String,Object>> rows=db.rows("SELECT c.id,c.staff_id,s.staff_number,s.staff_id AS sign_in_id,s.given_name,s.family_name,c.kind,c.effective_date,c.status,"+(a.readsPrivate()?"c.reason,(SELECT l.reason_kind FROM medicuria_hr.leaving_cases l WHERE l.change_id=c.id) AS leaving_reason":"NULL::text AS reason,NULL::text AS leaving_reason")+",c.requested_by,c.decided_by,c.single_person_allowed,c.version,s.version AS staff_version,"
    +"d.code AS department_code,p.title AS position_title,c.created_at"+from+w+" ORDER BY c.created_at DESC,c.id LIMIT ? OFFSET ?",args.toArray());
   // The same three rules as decideChange, so that a page offers the buttons only to somebody whose answer is taken.
   boolean leader=DecisionRules.decidesStaffChanges(db,a);
   for(var x:rows)x.put("canDecide","REQUESTED".equals(x.get("status"))&&leader&&(!a.id().equals(x.get("requestedBy"))||HrLimits.askerMayDecide(x)&&HrLimits.mayBeAlone(db,x.get("staffId")))&&!DepartmentService.isSelf(db,x.get("staffId")));
   return db.pageOf(rows,page,size,total);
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
   TypedPay.check(r.currency(),r.baseAmount());
   if(r.effectiveTo()!=null&&r.effectiveTo().isBefore(r.effectiveFrom()))throw new Violation("invalid_effective_window");
   if(db.rows("SELECT 1 FROM medicuria_hr.positions WHERE id=?",r.positionId()).isEmpty())throw new Violation("not_found");
   int next=db.jdbc.queryForObject("SELECT coalesce(max(contract_version),0)+1 FROM medicuria_hr.contracts WHERE staff_id=?",Integer.class,staffId);
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.contracts(id,cell_id,facility_id,staff_id,contract_version,employer_code,country_code,currency,pay_basis,base_amount,position_id,effective_from,effective_to,status,created_by,version) "+
    "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'DRAFT',?,1)",id,a.cell(),a.facility(),staffId,next,r.employerCode(),r.countryCode(),r.currency(),r.payBasis(),new BigDecimal(r.baseAmount()),r.positionId(),
    Date.valueOf(r.effectiveFrom()),r.effectiveTo()==null?null:Date.valueOf(r.effectiveTo()),a.id());
   db.audit(a,cmd,"CONTRACT",id,"DRAFT",null,"DRAFT",1,m("staffId",staffId.toString(),"contractVersion",next,"currency",r.currency()));  // amount deliberately not in audit/outbox
   DecisionNotices.ask(db,a,cmd,DecisionNotices.CONTRACT,id,"/workforce/hr/work",List.of(DecisionNotices.Job.HR));
   return new Reply(201,db.one("SELECT * FROM medicuria_hr.contracts WHERE id=?",id));
  });
 }
 /** Another person approves or refuses a contract, or the one who wrote it where the hospital chose so (V1563); never the person it is about. Approval ends the earlier contract the day before the new one starts. */
 public Reply decideContract(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.CONTRACT_APPROVE);
  return db.command(a,cmd,"CONTRACT_DECIDE|"+id,d,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.contracts WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> c=rows.getFirst();
   if(((Number)c.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"DRAFT".equals(c.get("status")))throw new Violation("invalid_transition");
   boolean alone=a.id().equals(c.get("createdBy"));
   if(alone&&!HrLimits.oneIsEnough(c))throw new Violation("approver_must_be_independent");
   // Nobody decides on their own contract, also when the file is hidden from them.
   if(Boolean.TRUE.equals(db.jdbc.queryForObject("SELECT medicuria_hr.leaving_is_own(?)",Boolean.class,c.get("staffId"))))throw new Violation("approver_must_be_independent");
   if(alone)HrLimits.alone(db,true,c.get("staffId"));
   if(!d.approve()){
    db.jdbc.update("UPDATE medicuria_hr.contracts SET status='REJECTED',version=version+1 WHERE id=?",id);
    db.audit(a,cmd,"CONTRACT",id,"REJECT","DRAFT","REJECTED",d.expectedVersion()+1,m("singlePerson",alone));
   }else{
    for(Map<String,Object> old:db.rows("SELECT id,version FROM medicuria_hr.contracts WHERE staff_id=? AND status='ACTIVE' FOR UPDATE",c.get("staffId"))){
     // SUPERSEDED at once, but in force until the day before the new one begins (payroll reads the dates). Its own earlier end is never moved later.
     db.jdbc.update("UPDATE medicuria_hr.contracts SET status='SUPERSEDED',effective_to=least(effective_to,?),version=version+1 WHERE id=?",
      Date.valueOf(LocalDate.parse((String)c.get("effectiveFrom")).minusDays(1)),old.get("id"));
     db.audit(a,cmd,"CONTRACT",(UUID)old.get("id"),"SUPERSEDE","ACTIVE","SUPERSEDED",((Number)old.get("version")).longValue()+1,m("by",id.toString()));
    }
    db.jdbc.update("UPDATE medicuria_hr.contracts SET status='ACTIVE',approved_by=?,approved_at=clock_timestamp(),version=version+1 WHERE id=?",a.id(),id);
    db.audit(a,cmd,"CONTRACT",id,"ACTIVATE","DRAFT","ACTIVE",d.expectedVersion()+1,m("singlePerson",alone));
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
  return db.command(a,cmd,"ACCOUNT|"+staffId,r,()->insertAccountChange(a,cmd,staffId,r));
 }
 /** "Change my account": a person asks for their own pay account to change. The staff member is the caller's linked record;
  *  the request waits for another person's decision (POST /payment-account-changes/{id}/decision, never the requester).
  *  Only the token from the payment vault and the mask are stored; the token is never audited or logged. */
 public Reply requestMyPaymentAccount(Actor a,UUID cmd,AccountRequest r){
  a.require(Perm.SELF_PROFILE);
  return db.command(a,cmd,"ACCOUNT_SELF",r,()->{
   List<Map<String,Object>> own=db.rows("SELECT id FROM medicuria_hr.self_staff()");
   if(own.isEmpty())throw new Violation("staff_record_not_linked");
   return insertAccountChange(a,cmd,UUID.fromString(String.valueOf(own.getFirst().get("id"))),r);
  });
 }
 /** Asks for a new payment account. Only a token and a masked number are kept, and one change can wait at a time. */
 private Reply insertAccountChange(Actor a,UUID cmd,UUID staffId,AccountRequest r){
   if(r==null||r.accountToken()==null||r.accountToken().length()<8||r.accountToken().length()>120||!r.accountToken().matches("[A-Za-z0-9._:/+=-]+")||
      r.accountMask()==null||!r.accountMask().matches("[*A-Za-z0-9 -]{4,20}"))throw new Violation("invalid_account");
   if(db.rows("SELECT 1 FROM medicuria_hr.staff WHERE id=?",staffId).isEmpty())throw new Violation("not_found");
   if(!db.rows("SELECT 1 FROM medicuria_hr.payment_account_changes WHERE staff_id=? AND status='REQUESTED'",staffId).isEmpty())throw new Violation("duplicate_record");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.payment_account_changes(id,cell_id,facility_id,staff_id,account_token,account_mask,status,requested_by,version) VALUES (?,?,?,?,?,?,'REQUESTED',?,1)",
    id,a.cell(),a.facility(),staffId,r.accountToken(),r.accountMask(),a.id());
   db.audit(a,cmd,"ACCOUNTCHANGE",id,"REQUEST",null,"REQUESTED",1,m("staffId",staffId.toString()));   // token never audited
   return new Reply(201,accountChange(id));
 }
 private Map<String,Object> accountChange(UUID id){
  return db.one("SELECT id,staff_id,account_mask,status,requested_by,decided_by,decided_at,decision_note,applied_at,version,created_at FROM medicuria_hr.payment_account_changes WHERE id=?",id);
 }
 /** Another person approves or refuses it; never the person who is paid on it. The account in use changes only here. */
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
   return db.pageOf(db.rows("SELECT c.id,c.staff_id,s.staff_number,s.staff_id AS sign_in_id,s.family_name,c.account_mask,c.status,c.requested_by,c.decided_by,c.decided_at,c.decision_note,c.applied_at,c.version,c.created_at"+f+w+" ORDER BY c.created_at DESC,c.id LIMIT ? OFFSET ?",args.toArray()),page,size,total);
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
   return db.pageOf(db.rows("SELECT c.id,c.staff_id,s.staff_number,s.staff_id AS sign_in_id,s.given_name,s.family_name,c.contract_version,c.employer_code,c.pay_basis,"+(pay?"c.currency,c.base_amount,":"")+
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
   // One line per person who has, or had, a gate badge or an identity card: in use while either of the two works.
   String live="(b.badge_hash IS NOT NULL OR COALESCE(c.status='ACTIVE',false))";
   String w=status==null?"":status.equals("ISSUED")?" AND "+live:" AND NOT "+live;
   String f=" FROM medicuria_hr.staff s LEFT JOIN medicuria_hr.staff_badges b ON b.staff_id=s.id LEFT JOIN medicuria_hr.staff_cards c ON c.staff_id=s.id WHERE (b.staff_id IS NOT NULL OR c.staff_id IS NOT NULL)";
   long total=db.jdbc.queryForObject("SELECT count(*)"+f+w,Long.class);
   return db.pageOf(db.rows("SELECT s.id,s.id AS staff_id,s.staff_number,s.given_name,s.family_name,(b.badge_hash IS NOT NULL) AS active,"+
    "CASE WHEN "+live+" THEN 'ISSUED' ELSE 'REVOKED' END AS status,b.revision,c.status AS card_status,c.issued_at AS card_issued_at,"+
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

 // ---------------------------------------------------------------- V800 drawn steps on records this service owns (9-hr.html)
 public record StepNote(String reason){}
 public record EndRequest(LocalDate effectiveDate,String reason){}
 public record StepDecision(long expectedVersion,boolean approve,String note){}
 private static String why(String s,boolean required){
  if(s==null||s.isBlank()){if(required)throw new Violation("reason_required");return null;}
  if(s.strip().length()>300)throw new Violation("reason_required");return s.strip();
 }
 /** Positions: freeze or unfreeze a post (a frozen post takes no new hire). Direct step as drawn, audited. */
 public Reply setPositionFrozen(Actor a,UUID cmd,UUID id,boolean frozen,StepNote r){
  a.require(Perm.STAFF_MANAGE);
  String reason=why(r==null?null:r.reason(),false);
  return db.command(a,cmd,(frozen?"POSITION_FREEZE|":"POSITION_UNFREEZE|")+id,r,()->{
   List<Map<String,Object>> p=db.rows("SELECT frozen FROM medicuria_hr.positions WHERE id=? FOR UPDATE",id);
   if(p.isEmpty())throw new Violation("not_found");
   if(Boolean.TRUE.equals(p.getFirst().get("frozen"))==frozen)throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE medicuria_hr.positions SET frozen=? WHERE id=?",frozen,id);
   db.audit(a,cmd,"POSITION",id,frozen?"FREEZE":"UNFREEZE",frozen?"OPEN":"FROZEN",frozen?"FROZEN":"OPEN",1,m("reason",reason==null?"":"given"));
   return new Reply(200,m("id",id,"frozen",frozen));
  });
 }
 /** Contract end and unit close are decisions in the drawing: proposed here, applied when a different person approves. */
 public Reply proposeContractEnd(Actor a,UUID cmd,UUID contractId,EndRequest r){
  a.require(Perm.CONTRACT_MANAGE);
  if(r==null)throw new Violation("malformed_request");
  LocalDate end=r.effectiveDate()!=null?r.effectiveDate():LocalDate.ofInstant(db.clock.instant(),db.zone(a));
  String reason=why(r.reason(),true);
  return db.command(a,cmd,"CONTRACT_END|"+contractId,r,()->{
   List<Map<String,Object>> c=db.rows("SELECT status FROM medicuria_hr.contracts WHERE id=? FOR UPDATE",contractId);
   if(c.isEmpty())throw new Violation("not_found");
   if(!"ACTIVE".equals(c.getFirst().get("status")))throw new Violation("invalid_transition");
   return proposeStep(a,cmd,"CONTRACT_END",contractId,end,reason);
  });
 }
 /** Proposes to close a department. Refused while anybody still works in it. */
 public Reply proposeUnitClose(Actor a,UUID cmd,UUID departmentId,StepNote r){
  a.require(Perm.STAFF_MANAGE);
  String reason=why(r==null?null:r.reason(),true);
  return db.command(a,cmd,"UNIT_CLOSE|"+departmentId,r,()->{
   List<Map<String,Object>> d=db.rows("SELECT closed FROM medicuria_hr.departments WHERE id=? FOR UPDATE",departmentId);
   if(d.isEmpty())throw new Violation("not_found");
   if(Boolean.TRUE.equals(d.getFirst().get("closed")))throw new Violation("invalid_transition");
   if(!db.rows("SELECT 1 FROM medicuria_hr.staff WHERE department_id=? AND status IN ('ONBOARDING','ACTIVE','SUSPENDED') LIMIT 1",departmentId).isEmpty())
    throw new Violation("invalid_transition",List.of("UNIT_HAS_STAFF"));
   return proposeStep(a,cmd,"UNIT_CLOSE",departmentId,null,reason);
  });
 }
 /** Writes a proposal for a second person. One proposal can wait per kind and target. */
 private Reply proposeStep(Actor a,UUID cmd,String kind,UUID target,LocalDate date,String reason){
  if(!db.rows("SELECT 1 FROM medicuria_hr.domain_step_requests WHERE kind=? AND target_id=? AND status='PROPOSED'",kind,target).isEmpty())throw new Violation("duplicate_record");
  UUID id=UUID.randomUUID();
  db.jdbc.update("INSERT INTO medicuria_hr.domain_step_requests(id,cell_id,facility_id,kind,target_id,effective_date,reason,status,requested_by,version) VALUES (?,?,?,?,?,?,?,'PROPOSED',?,1)",
   id,a.cell(),a.facility(),kind,target,date==null?null:Date.valueOf(date),reason,a.id());
  db.audit(a,cmd,"DOMAIN_STEP",id,"PROPOSE",null,"PROPOSED",1,m("kind",kind,"target",target.toString()));
  DecisionNotices.ask(db,a,cmd,kind.equals("UNIT_CLOSE")?DecisionNotices.UNIT_CLOSE:DecisionNotices.CONTRACT_END,id,"/workforce/hr/work",List.of(DecisionNotices.Job.HR));
  return new Reply(201,db.one("SELECT id,kind,target_id,effective_date,reason,status,requested_by,version,created_at FROM medicuria_hr.domain_step_requests WHERE id=?",id));
 }
 /** The step requests, newest first, at most 200. Needs m24:staff_read or m24:contract_manage. */
 public Map<String,Object> listSteps(Actor a,String status){
  if(!a.has(Perm.STAFF_READ))a.require(Perm.CONTRACT_MANAGE);
  return db.scoped(a,()->{
   List<Map<String,Object>> items=db.rows("SELECT id,kind,target_id,effective_date,reason,status,requested_by,decided_by,decided_at,decision_note,version,created_at,single_person_allowed "+
    "FROM medicuria_hr.domain_step_requests WHERE (?::text IS NULL OR status=?) ORDER BY created_at DESC,id LIMIT 200",status,status);
   for(var x:items)x.put("canDecide","PROPOSED".equals(x.get("status"))&&a.has("CONTRACT_END".equals(x.get("kind"))?Perm.CONTRACT_APPROVE:Perm.STAFF_APPROVE)&&HrLimits.mayDecide(db,a,"domain_step_requests",x,x.get("requestedBy")));
   return m("items",items);
  });
 }
 /** The second person's decision; approval applies the step to the record in the same transaction. */
 // ---------------------------------------------------------------- head of department (V1520, drawing 12-director "Change head")
 public record HeadChange(UUID headStaffId,String reason){}
 /** Open departments with the head and the assistant (latest APPLIED change of each post) and any change waiting for a second person.
  *  headCurrent / assistantCurrent are false when that person has left the department or is not active, so the post gives no right. */
 public Map<String,Object> departmentHeads(Actor a){
  if(!a.has(Perm.STAFF_READ))a.require(Perm.DEPARTMENT_HEAD_MANAGE);
  return db.scoped(a,()->{
   List<Map<String,Object>> items=db.rows("SELECT d.id,d.code,d.name,h.head_staff_id,"
   +"(SELECT s.given_name||' '||s.family_name FROM medicuria_hr.staff s WHERE s.id=h.head_staff_id) AS head_name,"
   +"EXISTS(SELECT 1 FROM medicuria_hr.staff s WHERE s.id=h.head_staff_id AND s.department_id=d.id AND s.status='ACTIVE') AS head_current,"
   +"p.id AS pending_id,p.head_staff_id AS pending_head_staff_id,(SELECT s.given_name||' '||s.family_name FROM medicuria_hr.staff s WHERE s.id=p.head_staff_id) AS pending_head_name,"
   +"p.proposed_by AS pending_proposed_by,p.version AS pending_version,p.requested_only AS pending_requested_only,"
   +"n.assistant_staff_id,(SELECT s.given_name||' '||s.family_name FROM medicuria_hr.staff s WHERE s.id=n.assistant_staff_id) AS assistant_name,"
   +"EXISTS(SELECT 1 FROM medicuria_hr.staff s WHERE s.id=n.assistant_staff_id AND s.department_id=d.id AND s.status='ACTIVE') AS assistant_current,"
   +"q.id AS assistant_pending_id,q.action AS assistant_pending_action,q.assistant_staff_id AS assistant_pending_staff_id,"
   +"(SELECT s.given_name||' '||s.family_name FROM medicuria_hr.staff s WHERE s.id=q.assistant_staff_id) AS assistant_pending_name,"
   +"q.proposed_by AS assistant_pending_proposed_by,q.version AS assistant_pending_version,q.requested_only AS assistant_pending_requested_only"
   +" FROM medicuria_hr.departments d"
   +" LEFT JOIN LATERAL (SELECT c.head_staff_id FROM medicuria_hr.department_head_changes c WHERE c.department_id=d.id AND c.status='APPLIED' ORDER BY c.applied_at DESC,c.id LIMIT 1) h ON true"
   +" LEFT JOIN medicuria_hr.department_head_changes p ON p.department_id=d.id AND p.status='PROPOSED'"
   +" LEFT JOIN LATERAL (SELECT c.assistant_staff_id,c.action FROM medicuria_hr.department_assistant_changes c WHERE c.department_id=d.id AND c.status='APPLIED' ORDER BY c.applied_at DESC,c.id LIMIT 1) l ON true"
   +" LEFT JOIN LATERAL (SELECT l.assistant_staff_id WHERE l.action='APPOINT') n ON true"
   +" LEFT JOIN medicuria_hr.department_assistant_changes q ON q.department_id=d.id AND q.status='PROPOSED'"
   +" WHERE NOT d.closed ORDER BY d.name");
   for(var x:items){
    x.put("pendingCanDecide",decidesPost(a,x.get("pendingId"),x.get("pendingRequestedOnly"),x.get("pendingProposedBy"),x.get("pendingHeadStaffId")));
    // the end of an assistant's post may be confirmed by the person concerned: it gives them nothing
    x.put("assistantPendingCanDecide",decidesPost(a,x.get("assistantPendingId"),x.get("assistantPendingRequestedOnly"),x.get("assistantPendingProposedBy"),
     "END".equals(x.get("assistantPendingAction"))?null:x.get("assistantPendingStaffId")));
   }
   return m("items",items,"twoPerson",FacilitySettings.number(FacilitySettings.current(db),"department_head_two_person")==1);
  });
 }
 /** Can the reader confirm this waiting change of head or assistant? The same rules as DepartmentService.decide, for the buttons. */
 private boolean decidesPost(Actor a,Object change,Object requestedOnly,Object proposedBy,Object appointed){
  return change!=null&&a.has(Boolean.TRUE.equals(requestedOnly)?Perm.DEPARTMENT_HEAD_MANAGE:Perm.STAFF_APPROVE)&&!a.id().equals(proposedBy)&&!DepartmentService.isSelf(db,appointed);
 }
 /** Names a new head (m24:department_head_manage); the rules live in DepartmentService, shared with the assistant (V1538). */
 public Reply proposeDepartmentHead(Actor a,UUID cmd,UUID departmentId,HeadChange r){return departments.nameHead(a,cmd,departmentId,r);}
 /** Applies or refuses a proposed head; never the proposer and never the person proposed. */
 public Reply decideDepartmentHead(Actor a,UUID cmd,UUID id,StepDecision d){return departments.decideHead(a,cmd,id,d);}

 /** role: HEAD, ASSISTANT or empty (an ordinary member; it never ends a post somebody already holds). */
 public record DepartmentRole(UUID departmentId,UUID positionId,String role,Boolean replaceExisting,Long expectedVersion,String reason){}
 /**
  * The onboarding step "which department, and is this person its head or assistant?" in one command: all of it or nothing.
  * Department: free to correct while the person is ONBOARDING (activation still needs a second person); for active staff it becomes the usual
  * TRANSFER waiting for m24:staff_approve. Post: applied by a holder of m24:department_head_manage, otherwise only asked for (WAITING_APPROVAL).
  * It touches no account and no permission.
  */
 public Reply setDepartmentRole(Actor a,UUID cmd,UUID staffId,DepartmentRole r){
  if(!a.has(Perm.STAFF_MANAGE))a.require(Perm.DEPARTMENT_HEAD_MANAGE);
  if(r==null||r.departmentId()==null)throw new Violation("invalid_department");
  if(r.role()!=null&&!List.of("HEAD","ASSISTANT").contains(r.role()))throw new Violation("invalid_department_role");
  return db.command(a,cmd,"DEPT_ROLE|"+staffId,r,()->{
   List<Map<String,Object>> rows=db.rows("SELECT department_id,status,version FROM medicuria_hr.staff WHERE id=? FOR UPDATE",staffId);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> s=rows.getFirst();
   long version=((Number)s.get("version")).longValue();
   if(r.expectedVersion()!=null&&r.expectedVersion()!=version)throw new Violation("stale_version");
   boolean onboarding="ONBOARDING".equals(s.get("status"));
   if("TERMINATED".equals(s.get("status")))throw new Violation("invalid_transition");
   Map<String,Object> department=m("id",r.departmentId(),"status","UNCHANGED","changeId",null);
   if(!r.departmentId().equals(s.get("departmentId"))){
    a.require(Perm.STAFF_MANAGE);
    // the post belongs to staff of the department, so an active person is transferred first
    if(r.role()!=null&&!onboarding)throw new Violation("invalid_transition",List.of("TRANSFER_FIRST"));
    if(r.positionId()==null)throw new Violation("invalid_transfer",List.of("POSITION_REQUIRED"));
    if(db.rows("SELECT 1 AS x FROM medicuria_hr.departments WHERE id=? AND NOT closed",r.departmentId()).isEmpty()
     ||db.rows("SELECT 1 AS x FROM medicuria_hr.positions WHERE id=? AND department_id=?",r.positionId(),r.departmentId()).isEmpty())throw new Violation("invalid_transfer");
    if(onboarding){
     db.jdbc.update("UPDATE medicuria_hr.staff SET department_id=?,position_id=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",r.departmentId(),r.positionId(),staffId);
     db.audit(a,cmd,"STAFF",staffId,"SET_DEPARTMENT","ONBOARDING","ONBOARDING",++version,m("from",String.valueOf(s.get("departmentId")),"to",r.departmentId().toString()));
     department.put("status","CHANGED");
    }else{
     var open=db.rows("SELECT id FROM medicuria_hr.staff_changes WHERE staff_id=? AND kind='TRANSFER' AND to_department_id=? AND status IN ('REQUESTED','SCHEDULED')",staffId,r.departmentId());
     Object change=!open.isEmpty()?open.getFirst().get("id"):((Map<?,?>)insertChange(a,cmd,staffId,new ChangeRequest(version,"TRANSFER",today(),
      r.reason()==null||r.reason().isBlank()?"Change of department":r.reason(),r.departmentId(),r.positionId())).body()).get("id");
     department.put("status","WAITING_APPROVAL");department.put("changeId",change);
    }
   }
   Map<String,Object> role=r.role()==null?null:departments.choose(a,cmd,DepartmentService.Post.valueOf(r.role()),r.departmentId(),staffId,onboarding,Boolean.TRUE.equals(r.replaceExisting()),r.reason());
   boolean waits="WAITING_APPROVAL".equals(department.get("status"))||role!=null&&"WAITING_APPROVAL".equals(role.get("status"));
   return new Reply(waits?202:200,m("staffId",staffId,"version",version,"department",department,"role",role));
  });
 }
 /** Another person (or the one who asked, where the hospital chose so: V1565) decides a proposed contract end or department closing, and an approval carries it out. The right needed depends on the kind. */
 public Reply decideStep(Actor a,UUID cmd,UUID id,StepDecision d){
  if(d==null)throw new Violation("malformed_request");
  return db.command(a,cmd,"DOMAIN_STEP_DECIDE|"+id,d,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.domain_step_requests WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> s=rows.getFirst();String kind=(String)s.get("kind");
   a.require("CONTRACT_END".equals(kind)?Perm.CONTRACT_APPROVE:Perm.STAFF_APPROVE);
   if(((Number)s.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"PROPOSED".equals(s.get("status")))throw new Violation("invalid_transition");
   boolean alone=HrLimits.alone(db,a,"domain_step_requests",s,s.get("requestedBy"),"approver_must_be_independent");
   String note=why(d.note(),!d.approve());
   UUID target=(UUID)s.get("targetId");
   if(d.approve()){
    if("CONTRACT_END".equals(kind)){
     List<Map<String,Object>> c=db.rows("SELECT c.status,s.user_ref FROM medicuria_hr.contracts c JOIN medicuria_hr.staff s ON s.id=c.staff_id WHERE c.id=? FOR UPDATE OF c",target);
     if(c.isEmpty()||!"ACTIVE".equals(c.getFirst().get("status")))throw new Violation("invalid_transition");
     if(a.id().equals(c.getFirst().get("userRef")))throw new Violation("approver_must_be_independent");
     db.jdbc.update("UPDATE medicuria_hr.contracts SET status='ENDED',effective_to=?::date,version=version+1 WHERE id=?",s.get("effectiveDate"),target);
     db.audit(a,cmd,"CONTRACT",target,"END","ACTIVE","ENDED",1,m("step",id.toString()));
    }else{
     db.jdbc.update("UPDATE medicuria_hr.departments SET closed=true WHERE id=? AND NOT closed",target);
     db.audit(a,cmd,"DEPARTMENT",target,"CLOSE","ACTIVE","CLOSED",1,m("step",id.toString()));
    }
   }
   String to=d.approve()?"APPROVED":"REJECTED";
   db.jdbc.update("UPDATE medicuria_hr.domain_step_requests SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE id=?",to,a.id(),note,id);
   db.audit(a,cmd,"DOMAIN_STEP",id,d.approve()?"APPROVE":"REJECT","PROPOSED",to,d.expectedVersion()+1,alone?m("kind",kind,"singlePerson",true):m("kind",kind));
   return new Reply(200,m("id",id,"status",to,"kind",kind));
  });
 }

 // ---------------------------------------------------------------- V801 remaining drawn steps (9-hr.html)
 public record RenewRequest(LocalDate effectiveTo,String baseAmount){}
 /** Contract renew (drawn ENDING -> SUBMITTED): a new DRAFT with the current terms from the day after the current end, decided as every contract. */
 public Reply renewContract(Actor a,UUID cmd,UUID contractId,RenewRequest r){
  a.require(Perm.CONTRACT_MANAGE);
  if(r==null||r.effectiveTo()==null)throw new Violation("invalid_field",List.of("effectiveTo"));
  Map<String,Object> c=db.scoped(a,()->{
   List<Map<String,Object>> x=db.rows("SELECT * FROM medicuria_hr.contracts WHERE id=?",contractId);
   if(x.isEmpty())throw new Violation("not_found");return x.getFirst();});
  if(!"ACTIVE".equals(c.get("status")))throw new Violation("invalid_transition");
  LocalDate from=c.get("effectiveTo")!=null?LocalDate.ofEpochDay(LocalDate.parse(String.valueOf(c.get("effectiveTo"))).toEpochDay()+1) /* the next calendar day, not a hospital choice */:LocalDate.ofInstant(db.clock.instant(),db.zone(a));
  String base=r.baseAmount()!=null&&!r.baseAmount().isBlank()?r.baseAmount().strip():((BigDecimal)c.get("baseAmount")).stripTrailingZeros().toPlainString();
  return draftContract(a,cmd,(UUID)c.get("staffId"),new ContractRequest((String)c.get("employerCode"),String.valueOf(c.get("countryCode")).strip(),String.valueOf(c.get("currency")).strip(),
   (String)c.get("payBasis"),base,(UUID)c.get("positionId"),from,r.effectiveTo()));
 }
 /** Transfers "apply" (drawn SCHEDULED -> APPLIED) for one transfer whose date has come, instead of the whole due batch. */
 public Reply applyChange(Actor a,UUID cmd,UUID changeId){
  a.require(Perm.STAFF_APPROVE);
  return db.command(a,cmd,"APPLY_CHANGE|"+changeId,m("id",changeId.toString()),()->{
   List<Map<String,Object>> c=db.rows("SELECT status,effective_date FROM medicuria_hr.staff_changes WHERE id=? FOR UPDATE",changeId);
   if(c.isEmpty())throw new Violation("not_found");
   if(!"SCHEDULED".equals(c.getFirst().get("status")))throw new Violation("invalid_transition");
   if(LocalDate.parse(String.valueOf(c.getFirst().get("effectiveDate"))).isAfter(LocalDate.ofInstant(db.clock.instant(),db.zone(a))))throw new Violation("invalid_transition",List.of("NOT_YET_DUE"));
   apply(a,cmd,changeId);
   return new Reply(200,db.one("SELECT id,kind,status,effective_date,version FROM medicuria_hr.staff_changes WHERE id=?",changeId));
  });
 }
 /** The drawn onboarding checklist. HR records it; "ready" needs every item; another person confirms it done. */
 public record ChecklistRequest(LocalDate startDate,UUID mentorStaffId,boolean identityCard,boolean diploma,boolean medical,boolean badge,boolean induction){}
 public record ChecklistStep(long expectedVersion,String action){}
 /** Saves the starter's checklist while the papers are being collected. A person cannot be their own mentor. */
 public Reply saveChecklist(Actor a,UUID cmd,UUID staffId,ChecklistRequest r){
  a.require(Perm.STAFF_MANAGE);
  if(r==null||r.startDate()==null)throw new Violation("invalid_field",List.of("startDate"));
  return db.command(a,cmd,"CHECKLIST|"+staffId,r,()->{
   if(db.rows("SELECT 1 FROM medicuria_hr.staff WHERE id=?",staffId).isEmpty())throw new Violation("not_found");
   if(r.mentorStaffId()!=null&&(r.mentorStaffId().equals(staffId)||db.rows("SELECT 1 FROM medicuria_hr.staff WHERE id=? AND status='ACTIVE'",r.mentorStaffId()).isEmpty()))throw new Violation("invalid_field",List.of("mentorStaffId"));
   List<Map<String,Object>> cur=db.rows("SELECT id,status,version FROM medicuria_hr.onboarding_checklists WHERE staff_id=? FOR UPDATE",staffId);
   UUID id;long v;
   if(cur.isEmpty()){
    id=UUID.randomUUID();v=1;
    db.jdbc.update("INSERT INTO medicuria_hr.onboarding_checklists(id,cell_id,facility_id,staff_id,start_date,mentor_staff_id,identity_card,diploma,medical,badge,induction,status,prepared_by,version) VALUES (?,?,?,?,?,?,?,?,?,?,?,'DOCS',?,1)",
     id,a.cell(),a.facility(),staffId,Date.valueOf(r.startDate()),r.mentorStaffId(),r.identityCard(),r.diploma(),r.medical(),r.badge(),r.induction(),a.id());
   }else{
    if(!"DOCS".equals(cur.getFirst().get("status")))throw new Violation("invalid_transition");
    id=(UUID)cur.getFirst().get("id");v=((Number)cur.getFirst().get("version")).longValue()+1;
    db.jdbc.update("UPDATE medicuria_hr.onboarding_checklists SET start_date=?,mentor_staff_id=?,identity_card=?,diploma=?,medical=?,badge=?,induction=?,prepared_by=?,version=version+1 WHERE id=?",
     Date.valueOf(r.startDate()),r.mentorStaffId(),r.identityCard(),r.diploma(),r.medical(),r.badge(),r.induction(),a.id(),id);
   }
   db.audit(a,cmd,"ONBOARDING",id,"SAVE",null,"DOCS",v,m("staffId",staffId.toString()));
   return new Reply(200,db.one("SELECT * FROM medicuria_hr.onboarding_checklists WHERE id=?",id));
  });
 }
 /** ready (DOCS -> READY), back (READY -> DOCS) by HR; activate (READY -> DONE) by a leader the hospital picked (staff_change_approvers), never for the own file, and by a different person unless people_second_person_required is off (V1565). */
 public Reply checklistStep(Actor a,UUID cmd,UUID staffId,ChecklistStep r){
  if(r==null||r.action()==null)throw new Violation("malformed_request");
  boolean activate="activate".equals(r.action());
  if(!activate)a.require(Perm.STAFF_MANAGE);
  return db.command(a,cmd,"CHECKLIST_STEP|"+staffId,r,()->{
   String as=activate?DecisionRules.requireStaffChanges(db,a):null;
   List<Map<String,Object>> cur=db.rows("SELECT * FROM medicuria_hr.onboarding_checklists WHERE staff_id=? FOR UPDATE",staffId);
   if(cur.isEmpty())throw new Violation("not_found");
   Map<String,Object> c=cur.getFirst();UUID id=(UUID)c.get("id");String from=(String)c.get("status");
   if(((Number)c.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   if(activate&&Boolean.TRUE.equals(db.jdbc.queryForObject("SELECT medicuria_hr.leaving_is_own(?)",Boolean.class,staffId)))throw new Violation("decider_is_subject");
   boolean alone=activate&&"READY".equals(from)&&HrLimits.alone(db,a,"onboarding_checklists",c,c.get("preparedBy"),"approver_must_be_independent");
   String to=switch(r.action()){
    case "ready"->{if(!"DOCS".equals(from))throw new Violation("invalid_transition");
     if(!(Boolean.TRUE.equals(c.get("identityCard"))&&Boolean.TRUE.equals(c.get("diploma"))&&Boolean.TRUE.equals(c.get("medical"))&&Boolean.TRUE.equals(c.get("badge"))&&Boolean.TRUE.equals(c.get("induction"))))
      throw new Violation("invalid_transition",List.of("CHECKLIST_INCOMPLETE"));yield "READY";}
    case "back"->{if(!"READY".equals(from))throw new Violation("invalid_transition");yield "DOCS";}
    case "activate"->{if(!"READY".equals(from))throw new Violation("invalid_transition");yield "DONE";}
    default->throw new Violation("invalid_field",List.of("action"));
   };
   if("DONE".equals(to))db.jdbc.update("UPDATE medicuria_hr.onboarding_checklists SET status='DONE',confirmed_by=?,confirmed_at=clock_timestamp(),version=version+1 WHERE id=?",a.id(),id);
   else db.jdbc.update("UPDATE medicuria_hr.onboarding_checklists SET status=?,version=version+1 WHERE id=?",to,id);
   db.audit(a,cmd,"ONBOARDING",id,r.action().toUpperCase(Locale.ROOT),from,to,r.expectedVersion()+1,activate?m("singlePerson",alone,"decidedAs",as):m());
   return new Reply(200,db.one("SELECT * FROM medicuria_hr.onboarding_checklists WHERE id=?",id));
  });
 }
 public Map<String,Object> checklist(Actor a,UUID staffId){
  a.require(Perm.STAFF_READ);
  return db.scoped(a,()->{List<Map<String,Object>> r=db.rows("SELECT * FROM medicuria_hr.onboarding_checklists WHERE staff_id=?",staffId);return r.isEmpty()?m("status","NONE"):r.getFirst();});
 }
}
