package org.medicuria.hr;

import static org.medicuria.hr.Db.m;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

/**
 * Removes a staff record that was made by mistake: a duplicate, the wrong person, a trial entry (V1570, owner 28 December 2026).
 *
 * <p>A person with any recorded work is never removed: they leave through the leaving case ({@link LeavingService}) and every record stays. The
 * groups of recorded work this service keeps are counted by the database (staff_recorded_work); whether the person ever signed in is asked of
 * the sign-in service before anything is written, because this service cannot see it. No answer is not "never": the removal is then refused.
 *
 * <p>The record is not erased. Its row stays with who, when and why (status REMOVED), no reading shows it any more, its staff number and staff ID
 * are never given again, its gate badge stops and its sign-in is closed by the same order as for a person who leaves.
 *
 * <p>Who: whoever keeps or approves staff files (m24:staff_manage or m24:staff_approve: Human Resources, the hospital director, the
 * administrator who prepares staff records). Never one's own record. Where the hospital asks for a second person
 * (staff_removal_second_person_required), the first person proposes and a leader the hospital picked (staff_change_approvers) approves; the database
 * checks both.
 */
@Service
public class StaffRemovalService {
 static final SettingSpec SECOND_PERSON=SettingSpec.governedNo("staff_removal_second_person_required","A second person must approve the removal of a staff record made by mistake",
  "Une seconde personne doit approuver le retrait d’une fiche du personnel créée par erreur");
 static final List<SettingSpec> SPECS=List.of(SECOND_PERSON);

 public record RemovalRequest(long expectedVersion,String reason){}
 public record RemovalDecision(long expectedVersion,boolean approve,String note){}

 /** What the sign-in service knows about the use of an account. */
 interface SignInUse{
  /** True when somebody ever signed in with this staff ID or account. Throws when the service gives no answer. */
  boolean everSignedIn(UUID cell,String staffId,UUID userRef)throws Exception;
 }

 private final Db db;private final SignInUse signIn;
 @Autowired
 public StaffRemovalService(Db db,JsonMapper json,@Value("${MEDICURIA_HR_SIGNIN_ORIGIN:}")String origin,@Value("${MEDICURIA_HR_SIGNIN_LEAVING_SECRET:}")String secret){
  this(db,origin.isBlank()||secret.isBlank()?null:over(origin,secret,json));
 }
 /** signIn null: not configured; a record that could have a sign-in is then not removed. */
 StaffRemovalService(Db db,SignInUse signIn){this.db=db;this.signIn=signIn;}

 /** Asks the sign-in service over HTTP, with the secret of the leaving orders. Anything but the agreed answer is no answer. */
 static SignInUse over(String origin,String secret,JsonMapper json){
  HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
  String base=(origin.endsWith("/")?origin.substring(0,origin.length()-1):origin)+"/internal/workforce/sign-in-use";
  return (cell,staffId,userRef)->{
   StringJoiner q=new StringJoiner("&");
   q.add("cell_id="+cell);
   if(staffId!=null)q.add("staff_id="+URLEncoder.encode(staffId,StandardCharsets.UTF_8));
   if(userRef!=null)q.add("user_ref="+userRef);
   HttpResponse<String> r=http.send(HttpRequest.newBuilder(URI.create(base+"?"+q)).timeout(Duration.ofSeconds(10)).header("Authorization","Bearer "+secret).GET().build(),HttpResponse.BodyHandlers.ofString());
   if(r.statusCode()!=200)throw new IllegalStateException("sign_in_answer_"+r.statusCode());
   return read(json,r.body());
  };
 }
 static boolean read(JsonMapper json,String body){
  if(json.readValue(body,Object.class) instanceof Map<?,?> x&&x.get("ever_signed_in") instanceof Boolean ever)return ever;
  throw new IllegalStateException("sign_in_answer_unknown");
 }

 private static void keeper(Actor a){if(!a.has(Perm.STAFF_MANAGE))a.require(Perm.STAFF_APPROVE);}
 private static String reason(String v){
  String t=v==null?"":v.strip();
  if(t.length()<5||t.length()>500||t.chars().anyMatch(c->c<32&&c!='\n'))throw new Violation("invalid_field",List.of("reason"));
  return t;
 }
 /**
  * SIGN_IN: somebody signed in with it. SIGN_IN_UNKNOWN: the sign-in service did not say. Read outside any transaction: it is a network call.
  * A record that is not there (unknown, or already removed and so hidden) has nothing to ask: the command that follows answers, with the stored
  * first answer when the same request is sent again, and with not_found otherwise. Refusing here would refuse the repeat of a removal that worked.
  */
 private List<String> signInGroups(Actor a,UUID staffId){
  List<Map<String,Object>> found=db.scoped(a,()->db.rows("SELECT staff_id AS sign_in_id,user_ref FROM medicuria_hr.staff WHERE id=?",staffId));
  if(found.isEmpty())return List.of();
  Map<String,Object> s=found.getFirst();
  String id=(String)s.get("signInId");UUID ref=(UUID)s.get("userRef");
  if(id==null&&ref==null)return List.of();
  if(signIn==null)return List.of("SIGN_IN_UNKNOWN");
  try{return signIn.everSignedIn(a.cell(),id,ref)?List.of("SIGN_IN"):List.of();}
  catch(InterruptedException e){Thread.currentThread().interrupt();return List.of("SIGN_IN_UNKNOWN");}
  catch(Exception e){return List.of("SIGN_IN_UNKNOWN");}
 }
 /** Inside the scope: the groups the database counts, then what the sign-in service said. */
 private List<String> work(UUID staffId,List<String> signInGroups){
  String counted=db.jdbc.queryForObject("SELECT array_to_string(medicuria_hr.staff_recorded_work(?),',')",String.class,staffId);
  List<String> out=new ArrayList<>();
  if(counted!=null&&!counted.isBlank())out.addAll(Arrays.asList(counted.split(",")));
  out.addAll(signInGroups);
  return out;
 }
 private boolean secondPerson(){
  List<Map<String,Object>> r=db.rows("SELECT value::text AS value FROM medicuria_hr.facility_settings WHERE setting_key=?",SECOND_PERSON.key());
  Object v=r.isEmpty()?SECOND_PERSON.fallback():SECOND_PERSON.check(db.decode((String)r.getFirst().get("value")));
  return ((Number)v).longValue()!=0;
 }
 private Map<String,Object> pending(UUID staffId){
  List<Map<String,Object>> r=db.rows("SELECT id,reason,status,requested_by,requested_at,version FROM medicuria_hr.staff_removal_requests WHERE staff_id=? AND status='PROPOSED'",staffId);
  return r.isEmpty()?null:r.getFirst();
 }

 /** What the page needs before it asks: may this record be removed, what stands against it, and whether a proposal waits. */
 public Map<String,Object> preview(Actor a,UUID staffId){
  keeper(a);
  List<String> signInGroups=signInGroups(a,staffId);
  return db.scoped(a,()->{
   Map<String,Object> s=db.one("SELECT user_ref,version FROM medicuria_hr.staff WHERE id=?",staffId);
   boolean own=a.id().equals(s.get("userRef"));
   List<String> groups=work(staffId,signInGroups);
   Map<String,Object> request=pending(staffId);
   boolean two=secondPerson(),leader=DecisionRules.decidesStaffChanges(db,a);
   return m("removable",!own&&groups.isEmpty(),"own",own,"groups",groups,"secondPersonRequired",two,"request",request,
    "canDecide",request!=null&&leader&&!own&&!a.id().equals(request.get("requestedBy")),"staffVersion",s.get("version"));
  });
 }

 /** Removes the record, or proposes it where the hospital asks for a second person (202, status PROPOSED). */
 public Reply remove(Actor a,UUID cmd,UUID staffId,RemovalRequest r){
  keeper(a);
  if(r==null)throw new Violation("malformed_request");
  String reason=reason(r.reason());
  List<String> signInGroups=signInGroups(a,staffId);
  return db.command(a,cmd,"STAFF_REMOVE|"+staffId,r,()->{
   Map<String,Object> s=lock(a,staffId);
   if(((Number)s.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   List<String> groups=work(staffId,signInGroups);
   if(!groups.isEmpty())throw new Violation("staff_has_recorded_work",groups);
   if(!secondPerson())return new Reply(200,apply(a,cmd,s,reason,null));
   if(pending(staffId)!=null)throw new Violation("duplicate_record");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.staff_removal_requests(id,cell_id,facility_id,staff_id,reason,status,requested_by) VALUES (?,?,?,?,?,'PROPOSED',?)",id,a.cell(),a.facility(),staffId,reason,a.id());
   db.audit(a,cmd,"STAFFREMOVAL",id,"PROPOSE",null,"PROPOSED",1,m("staffId",staffId.toString(),"reason",reason));
   DecisionRules.askForStaffChange(db,a,cmd,DecisionNotices.REMOVAL,null,"/workforce/hr/work");
   return new Reply(202,m("status","PROPOSED","requestId",id,"staffId",staffId));
  });
 }

 /**
  * The proposals that wait, oldest first, for the leaders who decide them. {@code canDecide} is false for the caller's own proposal and the caller's own
  * record. A confidential file the caller may not read is left out, as in every list.
  */
 public Map<String,Object> proposals(Actor a,String status,int page,int size){
  if(status!=null&&!"PROPOSED".equals(status))throw new Violation("invalid_field",List.of("status"));
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  return db.scoped(a,()->{
   DecisionRules.requireStaffChanges(db,a);
   String from=" FROM medicuria_hr.staff_removal_requests r JOIN medicuria_hr.staff s ON s.id=r.staff_id WHERE r.status='PROPOSED'";
   long total=db.jdbc.queryForObject("SELECT count(*)"+from,Long.class);
   List<Map<String,Object>> rows=db.rows("SELECT r.id,r.staff_id,s.staff_number,s.given_name,s.family_name,r.reason,r.status,r.requested_by,"+
    "(SELECT p.given_name||' '||p.family_name FROM medicuria_hr.staff p WHERE p.user_ref=r.requested_by LIMIT 1) AS requested_by_name,r.requested_at,r.version,"+
    "(r.requested_by<>? AND s.user_ref IS DISTINCT FROM ?) AS can_decide"+from+" ORDER BY r.requested_at,r.id LIMIT ? OFFSET ?",a.id(),a.id(),size,(long)page*size);
   return db.pageOf(rows,page,size,total);
  });
 }

 /** The second person's answer. Approval removes the record in the same transaction; the checks are made again, because days may have passed. */
 public Reply decide(Actor a,UUID cmd,UUID requestId,RemovalDecision d){
  if(d==null)throw new Violation("malformed_request");
  UUID staffId=db.scoped(a,()->{
   DecisionRules.requireStaffChanges(db,a);
   return (UUID)db.one("SELECT staff_id FROM medicuria_hr.staff_removal_requests WHERE id=?",requestId).get("staffId");
  });
  List<String> signInGroups=d.approve()?signInGroups(a,staffId):List.of();
  return db.command(a,cmd,"STAFF_REMOVE_DECIDE|"+requestId,d,()->{
   String as=DecisionRules.requireStaffChanges(db,a);
   Map<String,Object> q=db.one("SELECT * FROM medicuria_hr.staff_removal_requests WHERE id=? FOR UPDATE",requestId);
   if(((Number)q.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"PROPOSED".equals(q.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(q.get("requestedBy")))throw new Violation("approver_must_be_independent");
   Map<String,Object> s=lock(a,staffId);
   String note=d.note()==null||d.note().isBlank()?null:d.note().strip();
   if(note!=null&&note.length()>300||!d.approve()&&(note==null||note.length()<5))throw new Violation("invalid_field",List.of("note"));
   if(d.approve()){
    List<String> groups=work(staffId,signInGroups);
    if(!groups.isEmpty())throw new Violation("staff_has_recorded_work",groups);
   }
   db.jdbc.update("UPDATE medicuria_hr.staff_removal_requests SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE id=?",d.approve()?"APPROVED":"REFUSED",a.id(),note,requestId);
   db.audit(a,cmd,"STAFFREMOVAL",requestId,d.approve()?"APPROVE":"REFUSE","PROPOSED",d.approve()?"APPROVED":"REFUSED",d.expectedVersion()+1,m("staffId",staffId.toString(),"decidedAs",as));
   if(!d.approve())return new Reply(200,m("status","REFUSED","requestId",requestId,"staffId",staffId));
   return new Reply(200,apply(a,cmd,s,(String)q.get("reason"),(UUID)q.get("requestedBy")));
  });
 }

 /** The record under a row lock. Never the caller's own; a record already removed is not found. */
 private Map<String,Object> lock(Actor a,UUID staffId){
  List<Map<String,Object>> r=db.rows("SELECT id,staff_id AS sign_in_id,staff_number,status,user_ref,version FROM medicuria_hr.staff WHERE id=? FOR UPDATE",staffId);
  if(r.isEmpty())throw new Violation("not_found");
  if(a.id().equals(r.getFirst().get("userRef")))throw new Violation("decider_is_subject");
  return r.getFirst();
 }
 /** Inside the command: the status, the badge, the order that closes the sign-in, and the audit record with the reason. */
 private Map<String,Object> apply(Actor a,UUID cmd,Map<String,Object> s,String reason,UUID proposedBy){
  UUID staffId=(UUID)s.get("id");long version=((Number)s.get("version")).longValue()+1;
  db.seeRemoved();
  db.jdbc.update("UPDATE medicuria_hr.staff SET status='REMOVED',removed_at=clock_timestamp(),removed_by=?,removal_reason=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",a.id(),reason,staffId);
  db.lockAttendance(staffId);
  db.jdbc.update("UPDATE medicuria_hr.staff_badges SET badge_hash=NULL,revision=revision+1 WHERE staff_id=? AND badge_hash IS NOT NULL",staffId);
  boolean signInClosed=s.get("signInId")!=null||s.get("userRef")!=null;
  if(signInClosed){
   UUID order=UUID.nameUUIDFromBytes((cmd+"|remove-access|"+staffId).getBytes(StandardCharsets.UTF_8));
   db.jdbc.update("INSERT INTO medicuria_hr.staff_access_orders(id,cell_id,facility_id,change_id,staff_id,action,authorised_by) VALUES (?,?,?,NULL,?,'CLOSE',?)",order,a.cell(),a.facility(),staffId,a.id());
   db.audit(a,cmd,"STAFFACCESS",order,"ACCESS_CLOSE",null,"WAITING",1,m("staffId",staffId.toString(),"why","REMOVED"));
  }
  Map<String,Object> details=m("reason",reason,"staffNumber",s.get("staffNumber"),"signInOrdered",signInClosed);
  if(s.get("signInId")!=null)details.put("signInId",s.get("signInId"));
  if(proposedBy!=null)details.put("proposedBy",proposedBy.toString());
  db.audit(a,cmd,"STAFF",staffId,"REMOVE",(String)s.get("status"),"REMOVED",version,details);
  return m("status","REMOVED","staffId",staffId,"version",version);
 }
}
