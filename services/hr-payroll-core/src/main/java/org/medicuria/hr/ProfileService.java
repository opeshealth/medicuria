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
 * account maker-checker. No photo or document file is stored.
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
  List<Map<String,Object>> place=db.rows("SELECT d.name AS department_name,p.title AS position_title FROM medicuria_hr.departments d JOIN medicuria_hr.positions p ON p.id=? WHERE d.id=?",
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
   List<Map<String,Object>> contract=db.rows("SELECT employer_code,currency,pay_basis,base_amount::text AS base_amount,effective_from,effective_to FROM medicuria_hr.contracts WHERE staff_id=? AND status='ACTIVE'",id);
   List<Map<String,Object>> account=db.rows("SELECT account_mask FROM medicuria_hr.payment_accounts WHERE staff_id=?",id);
   return m("linked",true,"employment",employment(s),"profile",contacts(id),"credentials",credentials(id),
    "pay",m("contract",contract.isEmpty()?null:contract.getFirst(),"accountMask",account.isEmpty()?null:account.getFirst().get("accountMask")));
  });
 }
 public Reply saveMyProfile(Actor a,UUID cmd,ProfileRequest r){
  a.require(Perm.SELF_PROFILE);
  return db.command(a,cmd,"SELF_PROFILE",r,()->{
   String preferred=text(r.preferredName(),120,"preferredName");
   String workPhone=match(r.workPhone(),PHONE,30,"workPhone"),personalPhone=match(r.personalPhone(),PHONE,30,"personalPhone");
   String workEmail=match(r.workEmail(),EMAIL,160,"workEmail"),personalEmail=match(r.personalEmail(),EMAIL,160,"personalEmail");
   String address=text(r.addressLine(),200,"addressLine"),city=text(r.city(),80,"city"),region=text(r.region(),80,"region"),country=text(r.country(),80,"country");
   String emergencyName=text(r.emergencyName(),120,"emergencyName"),relationship=text(r.emergencyRelationship(),60,"emergencyRelationship");
   String emergencyPhone=match(r.emergencyPhone(),PHONE,30,"emergencyPhone");
   String[] languages=list(r.languages(),40,"languages"),points=list(r.consultationPoints(),120,"consultationPoints");
   Map<String,Object> s=requireOwn();
   Object staffId=s.get("id");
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
   db.audit(a,cmd,"PROFILE",(UUID)staffId,current==null?"CREATE":"UPDATE",null,"SAVED",version+1,m());   // no personal values in audit or outbox
   return new Reply(200,contacts(staffId));
  });
 }
 public Reply addMyCredential(Actor a,UUID cmd,CredentialRequest r){
  a.require(Perm.SELF_PROFILE);
  return db.command(a,cmd,"SELF_CREDENTIAL",r,()->{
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
   Object staffId=requireOwn().get("id");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.staff_credentials(id,cell_id,facility_id,staff_id,kind,title,number,issuer,issued_on,expires_on,document_ref,status,entered_by,version) "+
    "VALUES (?,?,?,?,?,?,?,?,?,?,?,'PENDING',?,1)",id,a.cell(),a.facility(),staffId,r.kind(),title,number,issuer,
    r.issuedOn()==null?null:Date.valueOf(r.issuedOn()),r.expiresOn()==null?null:Date.valueOf(r.expiresOn()),ref,a.id());
   db.audit(a,cmd,"CREDENTIAL",id,"ENTER",null,"PENDING",1,m("kind",r.kind(),"staffId",staffId.toString()));
   return new Reply(201,db.one("SELECT "+CREDENTIAL_COLUMNS+" FROM medicuria_hr.staff_credentials WHERE id=?",id));
  });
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

 // ---------------------------------------------------------------- second person (HR)
 public Map<String,Object> pendingReviews(Actor a){
  a.require(Perm.STAFF_APPROVE);
  return db.scoped(a,()->m(
   "links",db.rows("SELECT l.id,l.staff_number,l.requested_at,l.version,s.given_name,s.family_name,(s.user_ref IS NOT NULL) AS already_linked,(l.user_ref=?) AS own "+
    "FROM medicuria_hr.account_link_requests l LEFT JOIN medicuria_hr.staff s ON s.staff_number=l.staff_number WHERE l.status='REQUESTED' ORDER BY l.requested_at,l.id LIMIT 100",a.id()),
   "credentials",db.rows("SELECT c.id,c.kind,c.title,c.number,c.issuer,c.issued_on,c.expires_on,c.document_ref,c.entered_at,c.version,s.staff_number,s.given_name,s.family_name,"+
    "(c.entered_by=? OR s.user_ref IS NOT DISTINCT FROM ?) AS own FROM medicuria_hr.staff_credentials c JOIN medicuria_hr.staff s ON s.id=c.staff_id "+
    "WHERE c.status='PENDING' ORDER BY c.entered_at,c.id LIMIT 200",a.id(),a.id())));
 }
 public Reply decideCredential(Actor a,UUID cmd,UUID id,CredentialDecision d){
  a.require(Perm.STAFF_APPROVE);
  return db.command(a,cmd,"CREDENTIAL_DECIDE|"+id,d,()->{
   List<Map<String,Object>> rows=db.rows("SELECT staff_id,status,version,entered_by FROM medicuria_hr.staff_credentials WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> c=rows.getFirst();
   // the staff join applies confidential row-level security: a reviewer without it cannot decide such a record
   List<Map<String,Object>> s=db.rows("SELECT user_ref FROM medicuria_hr.staff WHERE id=?",c.get("staffId"));
   if(s.isEmpty())throw new Violation("not_found");
   if(((Number)c.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"PENDING".equals(c.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(c.get("enteredBy"))||a.id().equals(s.getFirst().get("userRef")))throw new Violation("approver_must_be_independent");
   String note=d.note()==null||d.note().isBlank()?null:d.note().strip();
   if(note!=null&&note.length()>300||!d.approve()&&note==null)throw new Violation("reason_required");
   String to=d.approve()?"VERIFIED":"REJECTED";
   db.jdbc.update("UPDATE medicuria_hr.staff_credentials SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE id=?",to,a.id(),note,id);
   db.audit(a,cmd,"CREDENTIAL",id,d.approve()?"VERIFY":"REJECT","PENDING",to,d.expectedVersion()+1,m("staffId",c.get("staffId").toString()));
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
   if(a.id().equals(l.get("userRef")))throw new Violation("approver_must_be_independent");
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
 /** HR view of one person: employment, contacts and credentials. Never salary (that stays behind m24:comp_read on the employment record). */
 public Map<String,Object> staffProfile(Actor a,UUID staffId){
  if(!a.has(Perm.STAFF_MANAGE))a.require(Perm.STAFF_APPROVE);
  return db.scoped(a,()->{
   Map<String,Object> s=db.one("SELECT id,staff_number,given_name,family_name,status,department_id,position_id,hire_date,termination_date FROM medicuria_hr.staff WHERE id=?",staffId);
   return m("employment",employment(s),"profile",contacts(staffId),"credentials",credentials(staffId));
  });
 }
 /** Names for screens that otherwise show a short reference: id, account reference, display name, position and department. Nothing else. */
 public Map<String,Object> directory(Actor a){
  if(!a.has(Perm.STAFF_READ))a.require(Perm.SELF_PROFILE);
  // Only the WORK phone is read from the profile; personal phone, e-mail, address and emergency contact never leave the profile screens.
  return db.scoped(a,()->m("items",db.rows("SELECT s.id,s.user_ref,concat_ws(' ',s.given_name,s.family_name) AS display_name,p.title AS role,d.name AS department,sp.work_phone "+
   "FROM medicuria_hr.staff s JOIN medicuria_hr.departments d ON d.id=s.department_id JOIN medicuria_hr.positions p ON p.id=s.position_id "+
   "LEFT JOIN medicuria_hr.staff_profiles sp ON sp.staff_id=s.id "+
   "ORDER BY s.family_name,s.given_name,s.id LIMIT 2000")));
 }
 /**
  * Drivers for transport dispatch: ACTIVE staff whose position code is DRIVER or starts with DRIVER_ / DRIVER- (the structured position code,
  * never the free-text title). onShiftNow is true while a shift of a PUBLISHED roster covers this instant. Work phone only.
  */
 public static final String DRIVER_POSITION_CODE="^DRIVER([_-][A-Z0-9_-]*)?$";
 public Map<String,Object> drivers(Actor a){
  a.require(Perm.STAFF_READ);
  java.sql.Timestamp now=java.sql.Timestamp.from(db.clock.instant());
  return db.scoped(a,()->m("items",db.rows("SELECT s.id AS staff_id,concat_ws(' ',s.given_name,s.family_name) AS display_name,p.code AS position_code,p.title AS role,sp.work_phone,"+
   "EXISTS(SELECT 1 FROM medicuria_hr.roster_shifts sh JOIN medicuria_hr.rosters r ON r.id=sh.roster_id WHERE sh.staff_id=s.id AND r.status='PUBLISHED' AND sh.starts_at<=? AND sh.ends_at>?) AS on_shift_now "+
   "FROM medicuria_hr.staff s JOIN medicuria_hr.positions p ON p.id=s.position_id LEFT JOIN medicuria_hr.staff_profiles sp ON sp.staff_id=s.id "+
   "WHERE s.status='ACTIVE' AND p.code ~ ? ORDER BY on_shift_now DESC,s.family_name,s.given_name,s.id LIMIT 500",now,now,DRIVER_POSITION_CODE)));
 }
}
