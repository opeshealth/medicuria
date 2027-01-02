package org.medicuria.hr;

import static org.medicuria.hr.Db.m;

import java.sql.Date;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain;
import org.medicuria.hr.domain.Domain.*;

/**
 * The staff profile. Everything under "me" resolves the staff record from the verified token subject (staff.user_ref) and takes no
 * staff id, so a person can only ever read or write their own record. Credentials entered here are PENDING until a second person
 * decides them, and never grant a clinical privilege. Salary is read-only here and changes only through the contract and payment
 * account maker-checker. The photo is kept by StaffPhotoService; no document file is stored.
 */
@Service
public class ProfileService {
 private final Db db;
 public ProfileService(Db db){this.db=db;}

 public record ProfileRequest(long expectedVersion,String preferredName,String workPhone,String personalPhone,String workEmail,String personalEmail,
   String addressLine,String city,String region,String country,String emergencyName,String emergencyRelationship,String emergencyPhone,
   List<String> languages,List<String> consultationPoints){}
 public record CredentialRequest(String kind,String title,String number,String issuer,LocalDate issuedOn,LocalDate expiresOn,String documentRef){}
 public record WithdrawRequest(long expectedVersion){}
 public record CredentialDecision(long expectedVersion,boolean approve,String note){}
 public record LinkRequest(String staffNumber){}
 public record LinkForRequest(UUID userRef){}
 public record LinkDecision(long expectedVersion,boolean approve,String note){}

 private static final Set<String> KINDS=Set.of("LICENCE","REGISTRATION","CERTIFICATE","QUALIFICATION","SPECIALITY");
 private static final Pattern PHONE=Pattern.compile("\\+?[0-9][0-9 ().-]{4,28}");
 private static final Pattern EMAIL=Pattern.compile("[^@\\s]{1,64}@[^@\\s]{1,90}\\.[^@\\s.]{2,24}");
 private static final String CREDENTIAL_COLUMNS="id,kind,title,number,issuer,issued_on,expires_on,document_ref,status,entered_at,decided_at,decision_note,version";

 /** Trimmed text, null when blank; control characters and over-long values are refused. */
 private static String text(String v,int max,String field){
  if(v==null||v.isBlank())return null;
  String s=v.strip();
  if(s.length()>max||s.chars().anyMatch(Character::isISOControl))throw new Violation("invalid_profile",List.of(field));
  return s;
 }
 private static String match(String v,Pattern p,int max,String field){
  String s=text(v,max,field);
  if(s!=null&&!p.matcher(s).matches())throw new Violation("invalid_profile",List.of(field));
  return s;
 }
 private static String[] list(List<String> v,int max,String field){
  if(v==null)return new String[0];
  if(v.size()>20)throw new Violation("invalid_profile",List.of(field));
  LinkedHashSet<String> out=new LinkedHashSet<>();
  for(String item:v){String s=text(item,max,field);if(s!=null)out.add(s);}
  if(out.size()>10)throw new Violation("invalid_profile",List.of(field));
  return out.toArray(String[]::new);
 }

 /** Inside a scoped transaction: the caller's own staff row, or null. Two matches mean the link is ambiguous and nothing is shown. */
 private Map<String,Object> own(){
  List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.self_staff()");
  if(rows.size()>1)throw new Violation("duplicate_record");
  return rows.isEmpty()?null:rows.getFirst();
 }
 private Map<String,Object> requireOwn(){
  Map<String,Object> s=own();
  if(s==null)throw new Violation("staff_record_not_linked");
  return s;
 }
 private Map<String,Object> employment(Map<String,Object> s){
  Map<String,Object> out=new LinkedHashMap<>(s);
  List<Map<String,Object>> place=db.rows("SELECT d.name AS department_name,d.name_fr AS department_name_fr,p.title AS position_title FROM medicuria_hr.departments d JOIN medicuria_hr.positions p ON p.id=? WHERE d.id=?",
   s.get("positionId"),s.get("departmentId"));
  if(!place.isEmpty())out.putAll(place.getFirst());
  out.remove("departmentId");out.remove("positionId");
  return out;
 }
 private Map<String,Object> contacts(Object staffId){
  List<Map<String,Object>> r=db.rows("SELECT preferred_name,work_phone,personal_phone,work_email,personal_email,address_line,city,region,country,emergency_name,"+
   "emergency_relationship,emergency_phone,languages,consultation_points,updated_at,version FROM medicuria_hr.staff_profiles WHERE staff_id=?",staffId);
  return r.isEmpty()?null:r.getFirst();
 }
 private Map<String,Object> identity(Object staffId){
  List<Map<String,Object>> r=db.rows("SELECT sex,birth_date,nationality,id_card,marital_status FROM medicuria_hr.staff_identity WHERE staff_id=?",staffId);
  return r.isEmpty()?null:r.getFirst();
 }
 private List<Map<String,Object>> credentials(Object staffId){
  return db.rows("SELECT "+CREDENTIAL_COLUMNS+" FROM medicuria_hr.staff_credentials WHERE staff_id=? ORDER BY kind,entered_at DESC,id LIMIT 200",staffId);
 }

 // ---------------------------------------------------------------- self
 public Map<String,Object> myProfile(Actor a){
  a.require(Perm.SELF_PROFILE);
  return db.scoped(a,()->{
   Map<String,Object> s=own();
   if(s==null){
    List<Map<String,Object>> request=db.rows("SELECT id,staff_number,status,requested_at,decision_note FROM medicuria_hr.account_link_requests WHERE user_ref=? ORDER BY requested_at DESC LIMIT 1",a.id());
    return m("linked",false,"linkRequest",request.isEmpty()?null:request.getFirst());
   }
   Object id=s.get("id");
   Date today=Date.valueOf(LocalDate.ofInstant(db.clock.instant(),db.zone()));
   List<Map<String,Object>> contract=db.rows("SELECT employer_code,currency,pay_basis,base_amount::text AS base_amount,effective_from,effective_to FROM medicuria_hr.contracts WHERE staff_id=?"+PayRegisterService.IN_FORCE,id,today,today,today);
   List<Map<String,Object>> account=db.rows("SELECT account_mask FROM medicuria_hr.payment_accounts WHERE staff_id=?",id);
   // V1542: the person is told when the date is not known yet, instead of reading the loading day as their own.
   Map<String,Object> job=employment(s);job.put("hireDateKnown",db.one("SELECT medicuria_hr.self_hire_date_known() AS known").get("known"));
   return m("linked",true,"employment",job,"profile",contacts(id),"credentials",credentials(id),"identity",identity(id),
    "pay",m("contract",contract.isEmpty()?null:contract.getFirst(),"accountMask",account.isEmpty()?null:account.getFirst().get("accountMask")));
  });
 }
 public Reply saveMyProfile(Actor a,UUID cmd,ProfileRequest r){
  a.require(Perm.SELF_PROFILE);
  return db.command(a,cmd,"SELF_PROFILE",r,()->writeProfile(a,cmd,requireOwn().get("id"),r,"PROFILE"));
 }
 /** HR edits another person's contact details (owner decision 2026-12-19: HR sees and keeps everything about staff). Versioned like
  *  the person's own edit; nobody uses it on their own record (they use /me/profile); the audit names no personal values. */
 public Reply saveStaffProfile(Actor a,UUID cmd,UUID staffId,ProfileRequest r){
  // Human Resources, the hospital director and the administrator who prepares staff records (owner, 28 December 2026).
  if(!a.has(Perm.STAFF_MANAGE))a.require(Perm.STAFF_APPROVE);
  if(r==null)throw new Violation("malformed_request");
  return db.command(a,cmd,"STAFF_PROFILE|"+staffId,r,()->{
   List<Map<String,Object>> s=db.rows("SELECT user_ref FROM medicuria_hr.staff WHERE id=?",staffId);
   if(s.isEmpty())throw new Violation("not_found");
   if(a.id().equals(s.getFirst().get("userRef")))throw new Violation("editor_must_be_independent");
   return writeProfile(a,cmd,staffId,r,"PROFILE_BY_HR");
  });
 }
 private Reply writeProfile(Actor a,UUID cmd,Object staffId,ProfileRequest r,String auditType){
  {
   String preferred=text(r.preferredName(),120,"preferredName");
   String workPhone=match(r.workPhone(),PHONE,30,"workPhone"),personalPhone=match(r.personalPhone(),PHONE,30,"personalPhone");
   String workEmail=match(r.workEmail(),EMAIL,160,"workEmail"),personalEmail=match(r.personalEmail(),EMAIL,160,"personalEmail");
   String address=text(r.addressLine(),200,"addressLine"),city=text(r.city(),80,"city"),region=text(r.region(),80,"region"),country=text(r.country(),80,"country");
   String emergencyName=text(r.emergencyName(),120,"emergencyName"),relationship=text(r.emergencyRelationship(),60,"emergencyRelationship");
   String emergencyPhone=match(r.emergencyPhone(),PHONE,30,"emergencyPhone");
   String[] languages=list(r.languages(),40,"languages"),points=list(r.consultationPoints(),120,"consultationPoints");
   db.jdbc.queryForObject("SELECT pg_advisory_xact_lock(hashtextextended(?::text,0))",Object.class,"profile|"+staffId);
   Map<String,Object> current=contacts(staffId);
   long version=current==null?0:((Number)current.get("version")).longValue();
   if(version!=r.expectedVersion())throw new Violation("stale_version");
   db.jdbc.update(c->{
    var p=c.prepareStatement("INSERT INTO medicuria_hr.staff_profiles(cell_id,facility_id,staff_id,preferred_name,work_phone,personal_phone,work_email,personal_email,address_line,city,region,country,"+
     "emergency_name,emergency_relationship,emergency_phone,languages,consultation_points,updated_by,version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1) "+
     "ON CONFLICT (cell_id,facility_id,staff_id) DO UPDATE SET preferred_name=EXCLUDED.preferred_name,work_phone=EXCLUDED.work_phone,personal_phone=EXCLUDED.personal_phone,"+
     "work_email=EXCLUDED.work_email,personal_email=EXCLUDED.personal_email,address_line=EXCLUDED.address_line,city=EXCLUDED.city,region=EXCLUDED.region,country=EXCLUDED.country,"+
     "emergency_name=EXCLUDED.emergency_name,emergency_relationship=EXCLUDED.emergency_relationship,emergency_phone=EXCLUDED.emergency_phone,languages=EXCLUDED.languages,"+
     "consultation_points=EXCLUDED.consultation_points,updated_by=EXCLUDED.updated_by,updated_at=clock_timestamp(),version=medicuria_hr.staff_profiles.version+1");
    Object[] values={a.cell(),a.facility(),staffId,preferred,workPhone,personalPhone,workEmail,personalEmail,address,city,region,country,emergencyName,relationship,emergencyPhone};
    for(int i=0;i<values.length;i++)p.setObject(i+1,values[i]);
    p.setArray(16,c.createArrayOf("text",languages));p.setArray(17,c.createArrayOf("text",points));p.setObject(18,a.id());
    return p;
   });
   db.audit(a,cmd,auditType,(UUID)staffId,current==null?"CREATE":"UPDATE",null,"SAVED",version+1,m());   // no personal values in audit or outbox
   return new Reply(200,contacts(staffId));
  }
 }
 public Reply addMyCredential(Actor a,UUID cmd,CredentialRequest r){
  a.require(Perm.SELF_PROFILE);
  return db.command(a,cmd,"SELF_CREDENTIAL",r,()->enterCredential(a,cmd,requireOwn().get("id"),r));
 }
 /** Whoever keeps or approves staff files enters a licence, registration or diploma for another person (owner, 28 December 2026): the paper was
  *  handed in at the office. It starts PENDING like the person's own entry and another person verifies it (decideCredential); what was entered is
  *  never changed afterwards, a wrong entry is rejected and entered again. Never on the caller's own file (they use POST /me/credentials). */
 public Reply addStaffCredential(Actor a,UUID cmd,UUID staffId,CredentialRequest r){
  if(!a.has(Perm.STAFF_MANAGE))a.require(Perm.STAFF_APPROVE);
  if(r==null)throw new Violation("malformed_request");
  return db.command(a,cmd,"STAFF_CREDENTIAL|"+staffId,r,()->{
   List<Map<String,Object>> s=db.rows("SELECT user_ref FROM medicuria_hr.staff WHERE id=?",staffId);
   if(s.isEmpty())throw new Violation("not_found");
   if(a.id().equals(s.getFirst().get("userRef")))throw new Violation("editor_must_be_independent");
   return enterCredential(a,cmd,staffId,r);
  });
 }
 /** Inside a command: the checks and the PENDING row of a credential, for the person's own entry and for the one made at the office. */
 private Reply enterCredential(Actor a,UUID cmd,Object staffId,CredentialRequest r){
  {
   if(r.kind()==null||!KINDS.contains(r.kind()))throw new Violation("invalid_credential",List.of("kind"));
   String title=text(r.title(),160,"title"),number=text(r.number(),80,"number"),issuer=text(r.issuer(),160,"issuer"),ref=text(r.documentRef(),120,"documentRef");
   List<String> missing=new ArrayList<>();
   if(title==null)missing.add("title");
   if(number==null&&Set.of("LICENCE","REGISTRATION").contains(r.kind()))missing.add("number");
   if(issuer==null&&!"SPECIALITY".equals(r.kind()))missing.add("issuer");
   LocalDate today=LocalDate.ofInstant(db.clock.instant(),ZoneOffset.UTC);
   if(r.issuedOn()!=null&&(r.issuedOn().isAfter(today.plusDays(1))||r.issuedOn().getYear()<1900))missing.add("issuedOn");
   if(r.expiresOn()!=null&&(r.expiresOn().getYear()>2200||r.issuedOn()!=null&&r.expiresOn().isBefore(r.issuedOn())))missing.add("expiresOn");
   if(!missing.isEmpty())throw new Violation("invalid_credential",missing);
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.staff_credentials(id,cell_id,facility_id,staff_id,kind,title,number,issuer,issued_on,expires_on,document_ref,status,entered_by,version) "+
    "VALUES (?,?,?,?,?,?,?,?,?,?,?,'PENDING',?,1)",id,a.cell(),a.facility(),staffId,r.kind(),title,number,issuer,
    r.issuedOn()==null?null:Date.valueOf(r.issuedOn()),r.expiresOn()==null?null:Date.valueOf(r.expiresOn()),ref,a.id());
   db.audit(a,cmd,"CREDENTIAL",id,"ENTER",null,"PENDING",1,m("kind",r.kind(),"staffId",staffId.toString()));
   return new Reply(201,db.one("SELECT "+CREDENTIAL_COLUMNS+" FROM medicuria_hr.staff_credentials WHERE id=?",id));
  }
 }
 public Reply withdrawMyCredential(Actor a,UUID cmd,UUID id,WithdrawRequest r){
  a.require(Perm.SELF_PROFILE);
  return db.command(a,cmd,"SELF_CREDENTIAL_WITHDRAW|"+id,r,()->{
   Object staffId=requireOwn().get("id");
   List<Map<String,Object>> rows=db.rows("SELECT status,version FROM medicuria_hr.staff_credentials WHERE id=? AND staff_id=? FOR UPDATE",id,staffId);
   if(rows.isEmpty())throw new Violation("not_found");          // somebody else's entry is indistinguishable from no entry
   String from=(String)rows.getFirst().get("status");
   if(((Number)rows.getFirst().get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   if("WITHDRAWN".equals(from))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE medicuria_hr.staff_credentials SET status='WITHDRAWN',withdrawn_at=clock_timestamp(),version=version+1 WHERE id=?",id);
   db.audit(a,cmd,"CREDENTIAL",id,"WITHDRAW",from,"WITHDRAWN",r.expectedVersion()+1,m());
   return new Reply(200,db.one("SELECT "+CREDENTIAL_COLUMNS+" FROM medicuria_hr.staff_credentials WHERE id=?",id));
  });
 }
 /** The answer is the same whether or not the staff number exists: the HR decision is where it is checked. */
 public Reply requestLink(Actor a,UUID cmd,LinkRequest r){
  a.require(Perm.SELF_PROFILE);
  return db.command(a,cmd,"LINK_REQUEST",r,()->{
   String number=r.staffNumber()==null?null:r.staffNumber().strip().toUpperCase(Locale.ROOT);
   if(!Domain.validCode(number))throw new Violation("invalid_staff");
   if(own()!=null||!db.rows("SELECT 1 FROM medicuria_hr.account_link_requests WHERE user_ref=? AND status='REQUESTED'",a.id()).isEmpty())throw new Violation("duplicate_record");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.account_link_requests(id,cell_id,facility_id,user_ref,staff_number,status,version) VALUES (?,?,?,?,?,'REQUESTED',1)",id,a.cell(),a.facility(),a.id(),number);
   db.audit(a,cmd,"ACCOUNTLINK",id,"REQUEST",null,"REQUESTED",1,m());
   return new Reply(201,db.one("SELECT id,staff_number,status,requested_at FROM medicuria_hr.account_link_requests WHERE id=?",id));
  });
 }

 /**
  * V1540: the administrator who prepared a sign-in account asks for its link to the person's staff record. The link takes effect only when a
  * second person of HR decides it (decideLink). The same account and record asked again answer the request that waits, so nothing doubles.
  */
 public Reply requestLinkFor(Actor a,UUID cmd,UUID staffId,LinkForRequest r){
  a.require(Perm.STAFF_MANAGE);
  if(r.userRef()==null)throw new Violation("invalid_staff");
  if(a.id().equals(r.userRef()))throw new Violation("approver_must_be_independent");
  return db.command(a,cmd,"LINK_REQUEST_FOR|"+staffId,r,()->{
   List<Map<String,Object>> s=db.rows("SELECT staff_number,user_ref,status FROM medicuria_hr.staff WHERE id=? FOR UPDATE",staffId);
   if(s.isEmpty())throw new Violation("not_found");
   String number=(String)s.getFirst().get("staffNumber");
   List<Map<String,Object>> open=db.rows("SELECT id,staff_number,status,requested_at,user_ref,version,requested_by FROM medicuria_hr.account_link_requests WHERE (staff_number=? OR user_ref=?) AND status='REQUESTED' FOR UPDATE",number,r.userRef());
   if(open.size()==1&&r.userRef().equals(open.getFirst().get("userRef"))&&number.equals(open.getFirst().get("staffNumber"))){
    var same=new LinkedHashMap<>(open.getFirst());same.remove("userRef");same.remove("requestedBy");return new Reply(200,same);}
   // Asked by an administrator for an account that was refused since, and prepared again: the waiting request now names the new account. Its
   // version moves, so whoever was looking at the old one is refused (stale_version). A request the person made themselves is never touched.
   boolean replace=open.size()==1&&open.getFirst().get("requestedBy")!=null&&number.equals(open.getFirst().get("staffNumber"));
   if(!open.isEmpty()&&!replace)throw new Violation("duplicate_record");
   if(s.getFirst().get("userRef")!=null||"TERMINATED".equals(s.getFirst().get("status"))
      ||!db.rows("SELECT 1 FROM medicuria_hr.staff WHERE user_ref=? AND status<>'TERMINATED'",r.userRef()).isEmpty())throw new Violation("invalid_transition");
   if(replace){
    UUID old=(UUID)open.getFirst().get("id");long next=((Number)open.getFirst().get("version")).longValue()+1;
    db.jdbc.update("UPDATE medicuria_hr.account_link_requests SET user_ref=?,requested_by=?,requested_at=clock_timestamp(),version=? WHERE id=?",r.userRef(),a.id(),next,old);
    db.audit(a,cmd,"ACCOUNTLINK",old,"REPLACE_ACCOUNT","REQUESTED","REQUESTED",next,m("staffId",staffId.toString()));
    return new Reply(200,db.one("SELECT id,staff_number,status,requested_at,version FROM medicuria_hr.account_link_requests WHERE id=?",old));
   }
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.account_link_requests(id,cell_id,facility_id,user_ref,staff_number,status,version,requested_by) VALUES (?,?,?,?,?,'REQUESTED',1,?)",id,a.cell(),a.facility(),r.userRef(),number,a.id());
   db.audit(a,cmd,"ACCOUNTLINK",id,"REQUEST",null,"REQUESTED",1,m("staffId",staffId.toString()));
   return new Reply(201,db.one("SELECT id,staff_number,status,requested_at,version FROM medicuria_hr.account_link_requests WHERE id=?",id));
  });
 }

 // ---------------------------------------------------------------- second person (HR)
 public Map<String,Object> pendingReviews(Actor a){
  if(!a.has(Perm.STAFF_PRIVATE_READ))a.require(Perm.STAFF_APPROVE);
  return db.scoped(a,()->m("canDecide",a.has(Perm.STAFF_APPROVE),
   "links",db.rows("SELECT l.id,l.staff_number,l.user_ref,l.requested_at,l.version,s.given_name,s.family_name,(s.user_ref IS NOT NULL) AS already_linked,(l.user_ref=? OR l.requested_by IS NOT DISTINCT FROM ?) AS own "+
    "FROM medicuria_hr.account_link_requests l LEFT JOIN medicuria_hr.staff s ON s.staff_number=l.staff_number WHERE l.status='REQUESTED' ORDER BY l.requested_at,l.id LIMIT 500",a.id(),a.id()),
   "credentials",db.rows("SELECT c.id,c.kind,c.title,c.number,c.issuer,c.issued_on,c.expires_on,c.document_ref,c.entered_at,c.version,s.staff_number,s.given_name,s.family_name,"+
    "(c.entered_by=? AND NOT (c.single_person_allowed AND medicuria_hr.one_person_may_decide(c.staff_id)) OR s.user_ref IS NOT DISTINCT FROM ?) AS own FROM medicuria_hr.staff_credentials c JOIN medicuria_hr.staff s ON s.id=c.staff_id "+
    "WHERE c.status='PENDING' ORDER BY c.entered_at,c.id LIMIT 200",a.id(),a.id())));
 }
 public Reply decideCredential(Actor a,UUID cmd,UUID id,CredentialDecision d){
  a.require(Perm.STAFF_APPROVE);
  return db.command(a,cmd,"CREDENTIAL_DECIDE|"+id,d,()->{
   List<Map<String,Object>> rows=db.rows("SELECT staff_id,status,version,entered_by,single_person_allowed FROM medicuria_hr.staff_credentials WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> c=rows.getFirst();
   // the staff join applies confidential row-level security: a reviewer without it cannot decide such a record
   List<Map<String,Object>> s=db.rows("SELECT user_ref FROM medicuria_hr.staff WHERE id=?",c.get("staffId"));
   if(s.isEmpty())throw new Violation("not_found");
   if(((Number)c.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"PENDING".equals(c.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(s.getFirst().get("userRef")))throw new Violation("approver_must_be_independent");
   boolean alone=a.id().equals(c.get("enteredBy"));
   if(alone)HrLimits.alone(db,HrLimits.oneIsEnough(c),c.get("staffId"));
   String note=d.note()==null||d.note().isBlank()?null:d.note().strip();
   if(note!=null&&note.length()>300||!d.approve()&&note==null)throw new Violation("reason_required");
   String to=d.approve()?"VERIFIED":"REJECTED";
   db.jdbc.update("UPDATE medicuria_hr.staff_credentials SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE id=?",to,a.id(),note,id);
   db.audit(a,cmd,"CREDENTIAL",id,d.approve()?"VERIFY":"REJECT","PENDING",to,d.expectedVersion()+1,m("staffId",c.get("staffId").toString(),"singlePerson",alone));
   return new Reply(200,db.one("SELECT "+CREDENTIAL_COLUMNS+" FROM medicuria_hr.staff_credentials WHERE id=?",id));
  });
 }
 public Reply decideLink(Actor a,UUID cmd,UUID id,LinkDecision d){
  a.require(Perm.STAFF_APPROVE);
  return db.command(a,cmd,"LINK_DECIDE|"+id,d,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.account_link_requests WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> l=rows.getFirst();
   if(((Number)l.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"REQUESTED".equals(l.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(l.get("userRef"))||a.id().equals(l.get("requestedBy")))throw new Violation("approver_must_be_independent");
   String note=d.note()==null||d.note().isBlank()?null:d.note().strip();
   if(note!=null&&note.length()>300||!d.approve()&&note==null)throw new Violation("reason_required");
   UUID staffId=null;
   if(d.approve()){
    List<Map<String,Object>> s=db.rows("SELECT id,user_ref,status,version FROM medicuria_hr.staff WHERE staff_number=? FOR UPDATE",l.get("staffNumber"));
    if(s.isEmpty())throw new Violation("not_found");
    if(s.getFirst().get("userRef")!=null||"TERMINATED".equals(s.getFirst().get("status"))
       ||!db.rows("SELECT 1 FROM medicuria_hr.staff WHERE user_ref=? AND status<>'TERMINATED'",l.get("userRef")).isEmpty())throw new Violation("invalid_transition");
    staffId=(UUID)s.getFirst().get("id");
    db.jdbc.update("UPDATE medicuria_hr.staff SET user_ref=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",l.get("userRef"),staffId);
    db.audit(a,cmd,"STAFF",staffId,"LINK_ACCOUNT",(String)s.getFirst().get("status"),(String)s.getFirst().get("status"),((Number)s.getFirst().get("version")).longValue()+1,m("requestId",id.toString()));
   }
   String to=d.approve()?"APPROVED":"REJECTED";
   db.jdbc.update("UPDATE medicuria_hr.account_link_requests SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE id=?",to,a.id(),note,id);
   db.audit(a,cmd,"ACCOUNTLINK",id,d.approve()?"APPROVE":"REJECT","REQUESTED",to,d.expectedVersion()+1,m());
   return new Reply(200,m("id",id,"status",to));
  });
 }
 /** An account a second person approved, as the sign-in service answers it (AccountLinkWorker). */
 record ApprovedAccount(UUID cell,UUID facility,UUID userRef,String staffId,UUID approvedBy){
  /** On behalf of the person who approved the account with this staff ID, as in LeavingService.Work; a confidential file is linked like any other. */
  Actor actor(){return new Actor(approvedBy,cell,facility,Set.of(Perm.STAFF_APPROVE,Perm.CONFIDENTIAL_READ));}
 }
 /**
  * Links every staff file that has no account to the approved account with exactly its staff ID; never by name. Left alone: a file that has an
  * account, a person who left, a staff ID two accounts claim, an account another file holds, and a link HR refused. Returns the files linked.
  */
 int linkApproved(List<ApprovedAccount> approved){
  record Place(UUID cell,UUID facility){}
  Map<Place,Map<String,List<ApprovedAccount>>> places=new LinkedHashMap<>();
  for(ApprovedAccount x:approved)if(!x.approvedBy().equals(x.userRef()))
   places.computeIfAbsent(new Place(x.cell(),x.facility()),p->new LinkedHashMap<>()).computeIfAbsent(x.staffId(),s->new ArrayList<>()).add(x);
  int linked=0;
  for(var place:places.values()){
   Actor reader=place.values().iterator().next().getFirst().actor();
   // One reading a minute when there is nothing to do.
   List<Map<String,Object>> waiting=db.scoped(reader,()->db.rows("SELECT staff_id FROM medicuria_hr.staff WHERE user_ref IS NULL AND status<>'TERMINATED' AND staff_id IS NOT NULL ORDER BY staff_id"));
   for(Map<String,Object> w:waiting){
    List<ApprovedAccount> claims=place.getOrDefault((String)w.get("staffId"),List.of());
    if(claims.stream().map(ApprovedAccount::userRef).distinct().count()!=1)continue;
    try{if(linkOne(claims.getFirst()))linked++;}
    // One person's fault never holds up the next; the next pass tries again.
    catch(Violation|org.springframework.dao.DataAccessException e){System.getLogger(ProfileService.class.getName()).log(System.Logger.Level.WARNING,"account link not made: "+(e instanceof Violation v?v.code():e.getClass().getSimpleName()));}
   }
  }
  return linked;
 }
 private boolean linkOne(ApprovedAccount x){
  Actor a=x.actor();
  UUID cmd=UUID.nameUUIDFromBytes(("m24-account-link|"+x.staffId()+"|"+x.userRef()).getBytes(java.nio.charset.StandardCharsets.UTF_8));
  return db.scoped(a,()->{
   // The request first, then the file: the same order as decideLink, so the two never wait for each other.
   List<Map<String,Object>> asked=db.rows("SELECT id,staff_number,status,requested_by,version FROM medicuria_hr.account_link_requests WHERE user_ref=? ORDER BY requested_at,id FOR UPDATE",x.userRef());
   List<Map<String,Object>> s=db.rows("SELECT id,staff_number,status,version FROM medicuria_hr.staff WHERE staff_id=? AND user_ref IS NULL AND status<>'TERMINATED' FOR UPDATE",x.staffId());
   if(s.size()!=1||!db.rows("SELECT 1 FROM medicuria_hr.staff WHERE user_ref=? AND status<>'TERMINATED'",x.userRef()).isEmpty())return false;
   Map<String,Object> file=s.getFirst();Object number=file.get("staffNumber");
   if(asked.stream().anyMatch(r->"REJECTED".equals(r.get("status"))&&number.equals(r.get("staffNumber"))))return false;
   UUID staffId=(UUID)file.get("id");String status=(String)file.get("status");
   db.jdbc.update("UPDATE medicuria_hr.staff SET user_ref=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",x.userRef(),staffId);
   db.audit(a,cmd,"STAFF",staffId,"LINK_ACCOUNT",status,status,((Number)file.get("version")).longValue()+1,m("source","ACCOUNT_APPROVED"));
   // The request that waited for this link is answered by it, unless its author is the one who approved: nobody decides their own request.
   for(Map<String,Object> r:asked)if("REQUESTED".equals(r.get("status"))&&number.equals(r.get("staffNumber"))&&!a.id().equals(r.get("requestedBy"))){
    db.jdbc.update("UPDATE medicuria_hr.account_link_requests SET status='APPROVED',decided_by=?,decided_at=clock_timestamp(),version=version+1 WHERE id=?",a.id(),r.get("id"));
    db.audit(a,cmd,"ACCOUNTLINK",(UUID)r.get("id"),"APPROVE","REQUESTED","APPROVED",((Number)r.get("version")).longValue()+1,m("source","ACCOUNT_APPROVED"));
   }
   return true;
  });
 }
 /** HR and hospital director (m24:staff_private_read) view of one person, each reading audited: employment, contacts and credentials. Never salary (that stays behind m24:comp_read on the employment record). */
 public Map<String,Object> staffProfile(Actor a,UUID staffId){
  if(!a.readsPrivate())throw new Violation("permission_denied");
  return db.scoped(a,()->{
   Map<String,Object> s=db.one("SELECT id,staff_id,staff_number,given_name,family_name,status,department_id,position_id,hire_date,hire_date_known,termination_date FROM medicuria_hr.staff WHERE id=?",staffId);
   if(!db.ownRecord(staffId))db.auditPrivateRead(a,staffId,"contacts");
   return m("employment",employment(s),"profile",contacts(staffId),"credentials",credentials(staffId));
  });
 }
 /** Names for screens that otherwise show a short reference: id, account reference, display name, position, department and whether the person has left. Nothing else. */
 public Map<String,Object> directory(Actor a){
  if(!a.has(Perm.STAFF_READ))a.require(Perm.SELF_PROFILE);
  // Setting staff_work_phone_in_directory (default 1): the WORK phone from the staff profile; never the personal phone.
  return db.scoped(a,()->{
   boolean phone=FacilitySettings.number(FacilitySettings.current(db),"staff_work_phone_in_directory")==1;
   return m("items",db.rows("SELECT s.id,s.user_ref,concat_ws(' ',s.given_name,s.family_name) AS display_name,p.title AS role,d.name AS department,"+
    // A person who left stays in the answer so that their name still stands on what they wrote; `left` keeps them out of lists for new work.
    "(s.status='TERMINATED') AS \"left\","+
    (phone?"sp.work_phone":"NULL::text")+" AS work_phone "+
    "FROM medicuria_hr.staff s JOIN medicuria_hr.departments d ON d.id=s.department_id JOIN medicuria_hr.positions p ON p.id=s.position_id "+
    "LEFT JOIN medicuria_hr.staff_profiles sp ON sp.cell_id=s.cell_id AND sp.facility_id=s.facility_id AND sp.staff_id=s.id "+
    "ORDER BY s.family_name,s.given_name,s.id LIMIT 2000"),"workPhoneShown",phone);
  });
 }

 /**
  * Who did something, by name: account reference, name and job title of everybody with an account, and nothing else of the staff file. Same permission
  * and row-level rule as {@link #directory}, so a confidential record stays hidden from whoever may not read it.
  */
 public Map<String,Object> names(Actor a){
  if(!a.has(Perm.STAFF_READ))a.require(Perm.SELF_PROFILE);
  return db.scoped(a,()->m("items",db.rows("SELECT s.user_ref,concat_ws(' ',s.given_name,s.family_name) AS display_name,p.title AS role "+
   "FROM medicuria_hr.staff s JOIN medicuria_hr.positions p ON p.id=s.position_id WHERE s.user_ref IS NOT NULL ORDER BY s.family_name,s.given_name,s.id LIMIT 5000")));
 }

 // ---------------------------------------------------------------- "Choose where you are working" (22-account-recovery-and-role.html, V738)
 public record WorkspaceChoice(UUID facilityId,UUID positionId,UUID shiftTemplateId){}
 /** What the signed-in person may choose: their own facility (from the token), their own job and this facility's shifts; and the last choice. */
 public Map<String,Object> myWorkspace(Actor a){
  a.require(Perm.SELF_PROFILE);
  return db.scoped(a,()->{
   Map<String,Object> s=requireOwn();
   List<Map<String,Object>> job=db.rows("SELECT p.id,p.title,d.name AS department_name FROM medicuria_hr.positions p JOIN medicuria_hr.departments d ON d.id=p.department_id WHERE p.id=?",s.get("positionId"));
   List<Map<String,Object>> shifts=db.rows("SELECT id,code,start_time::text AS start_time,(start_time+make_interval(mins=>duration_minutes))::time::text AS end_time,duration_minutes FROM medicuria_hr.shift_templates ORDER BY start_time,code LIMIT 50");
   List<Map<String,Object>> last=db.rows("SELECT position_id,shift_template_id,chosen_at FROM medicuria_hr.staff_workspace_choices WHERE staff_id=? ORDER BY chosen_at DESC,id LIMIT 1",s.get("id"));
   return m("facilities",List.of(m("id",a.facility())),"jobs",job,"shifts",shifts,"current",last.isEmpty()?null:last.getFirst());
  });
 }
 /** Records the choice. Only the person's own facility, own job and a shift of that facility are accepted; each choice is a new row. */
 public Reply chooseWorkspace(Actor a,UUID cmd,WorkspaceChoice r){
  a.require(Perm.SELF_PROFILE);
  if(r==null||r.facilityId()==null||r.positionId()==null||r.shiftTemplateId()==null)throw new Violation("invalid_field",List.of("facilityId","positionId","shiftTemplateId"));
  return db.command(a,cmd,"WORKSPACE_CHOICE",r,()->{
   Map<String,Object> s=requireOwn();
   if(!a.facility().equals(r.facilityId()))throw new Violation("invalid_field",List.of("facilityId"));
   if(!r.positionId().equals(s.get("positionId")))throw new Violation("invalid_field",List.of("positionId"));
   if(db.rows("SELECT 1 FROM medicuria_hr.shift_templates WHERE id=?",r.shiftTemplateId()).isEmpty())throw new Violation("invalid_field",List.of("shiftTemplateId"));
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.staff_workspace_choices(id,cell_id,facility_id,staff_id,position_id,shift_template_id,chosen_by) VALUES (?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),s.get("id"),r.positionId(),r.shiftTemplateId(),a.id());
   db.audit(a,cmd,"WORKSPACE_CHOICE",id,"CHOOSE",null,"RECORDED",1,m("shiftTemplateId",r.shiftTemplateId().toString()));
   return new Reply(201,m("id",id,"status","RECORDED"));
  });
 }

 // ---------------------------------------------------------------- V801 licence / registration renew (9-hr.html: EXPIRING/EXPIRED -> PENDING)
 public record RenewCredential(String number,LocalDate issuedOn,LocalDate expiresOn,String documentRef){}
 /** HR enters the renewed licence for the person as a new PENDING credential (the old one stays as history); another person verifies it. */
 public Reply renewCredential(Actor a,UUID cmd,UUID credentialId,RenewCredential r){
  a.require(Perm.STAFF_MANAGE);
  if(r==null||r.expiresOn()==null)throw new Violation("invalid_credential",List.of("expiresOn"));
  return db.command(a,cmd,"CREDENTIAL_RENEW|"+credentialId,r,()->{
   List<Map<String,Object>> rows=db.rows("SELECT c.*,s.user_ref FROM medicuria_hr.staff_credentials c JOIN medicuria_hr.staff s ON s.id=c.staff_id WHERE c.id=?",credentialId);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> c=rows.getFirst();
   if(!"VERIFIED".equals(c.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(c.get("userRef")))throw new Violation("editor_must_be_independent");
   if(c.get("expiresOn")!=null&&!r.expiresOn().isAfter(LocalDate.parse(String.valueOf(c.get("expiresOn")))))throw new Violation("invalid_credential",List.of("expiresOn"));
   String number=r.number()!=null&&!r.number().isBlank()?text(r.number(),80,"number"):(String)c.get("number");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.staff_credentials(id,cell_id,facility_id,staff_id,kind,title,number,issuer,issued_on,expires_on,document_ref,status,entered_by,version) VALUES (?,?,?,?,?,?,?,?,?,?,?,'PENDING',?,1)",
    id,a.cell(),a.facility(),c.get("staffId"),c.get("kind"),c.get("title"),number,c.get("issuer"),r.issuedOn()==null?null:java.sql.Date.valueOf(r.issuedOn()),
    java.sql.Date.valueOf(r.expiresOn()),text(r.documentRef(),120,"documentRef"),a.id());
   db.audit(a,cmd,"CREDENTIAL",id,"RENEW",null,"PENDING",1,m("renews",credentialId.toString()));
   return new Reply(201,db.one("SELECT "+CREDENTIAL_COLUMNS+" FROM medicuria_hr.staff_credentials WHERE id=?",id));
  });
 }
}
