package org.medicuria.hr;

import static org.medicuria.hr.Db.m;

import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain.*;

/**
 * Visitor gate passes (shortest real path): reception issues a pass with a short code, the gate attendant looks it up, checks the
 * visitor in and out. A blocklist (name or phone) stops check-in. The gate staff on each step is the verified token subject; the
 * database binds it again (V502). Audit and outbox carry ids and states only, never the visitor's name or phone.
 */
@Service
public class VisitorService {
 private final Db db;
 public VisitorService(Db db){this.db=db;}

 public record IssueRequest(String visitorName,String phone,String patientRef,String wardLabel,Instant validFrom,Instant validUntil){}
 public record BlockRequest(String name,String phone,String reason){}
 public record RevokeRequest(String reason){}

 public enum PassStatus{VALID,NOT_YET_VALID,EXPIRED,CHECKED_IN,CHECKED_OUT,BLOCKED,REVOKED}

 /** No 0/O, 1/I/L: readable aloud and from a crumpled paper. */
 static final String ALPHABET="ABCDEFGHJKMNPQRSTUVWXYZ23456789";
 static final int CODE_LENGTH=8;
 static final Duration MAX_VALIDITY=Duration.ofHours(24);
 private static final Pattern CODE=Pattern.compile("["+ALPHABET+"]{"+CODE_LENGTH+"}");
 private static final Pattern PHONE=Pattern.compile("\\+?[0-9][0-9 ().-]{4,28}");
 private static final SecureRandom RANDOM=new SecureRandom();
 private static final String PASS_COLUMNS="id,code,visitor_name,phone,patient_ref,ward_label,valid_from,valid_until,status,issued_by,issued_at,"+
  "checked_in_by,checked_in_at,checked_out_by,checked_out_at,revoked_at,revoke_reason,version";

 // ---------------------------------------------------------------- pure rules (unit tested)
 static String newCode(Random r){
  StringBuilder b=new StringBuilder(CODE_LENGTH);
  for(int i=0;i<CODE_LENGTH;i++)b.append(ALPHABET.charAt(r.nextInt(ALPHABET.length())));
  return b.toString();
 }
 /** Upper-case, spaces and dashes removed; null when it cannot be a pass code. */
 static String normalizeCode(String raw){
  if(raw==null)return null;
  String s=raw.replaceAll("[\\s-]","").toUpperCase(Locale.ROOT);
  return CODE.matcher(s).matches()?s:null;
 }
 /** Lower-case, accents kept, inner whitespace collapsed. */
 static String nameKey(String name){
  if(name==null||name.isBlank())return null;
  return name.strip().replaceAll("\\s+"," ").toLowerCase(Locale.ROOT);
 }
 /** Digits only, last nine (a Cameroon subscriber number), so +237 6.. and 6.. match. */
 static String phoneKey(String phone){
  if(phone==null)return null;
  String d=phone.replaceAll("[^0-9]","");
  if(d.isEmpty())return null;
  return d.length()>9?d.substring(d.length()-9):d;
 }
 /** The validity window: until after from, at most the hospital's hours (setting visitor_pass_max_hours; 24 without a choice), and not already over. */
 static List<String> windowProblems(Instant from,Instant until,Instant now){return windowProblems(from,until,now,MAX_VALIDITY);}
 static List<String> windowProblems(Instant from,Instant until,Instant now,Duration longest){return windowProblems(from,until,now,longest,24,30);}
 /** hoursBack and daysAhead: how far from now a pass may start (settings visitor_pass_max_hours_back and visitor_pass_max_days_ahead). */
 static List<String> windowProblems(Instant from,Instant until,Instant now,Duration longest,int hoursBack,int daysAhead){
  List<String> out=new ArrayList<>();
  if(until==null){out.add("validUntil");return out;}
  if(!until.isAfter(from)||Duration.between(from,until).compareTo(longest)>0||!until.isAfter(now))out.add("validUntil");
  if(from.isBefore(now.minus(Duration.ofHours(hoursBack)))||from.isAfter(now.plus(Duration.ofDays(daysAhead))))out.add("validFrom");
  return out;
 }
 /** What the gate sees. A visitor already inside stays CHECKED_IN (they must still be let out) even if blocked or expired since. */
 static PassStatus status(String stored,Instant from,Instant until,Instant now,boolean blocked){
  return switch(stored){
   case "REVOKED"->PassStatus.REVOKED;
   case "CHECKED_OUT"->PassStatus.CHECKED_OUT;
   case "CHECKED_IN"->PassStatus.CHECKED_IN;
   default->blocked?PassStatus.BLOCKED:now.isBefore(from)?PassStatus.NOT_YET_VALID:!now.isBefore(until)?PassStatus.EXPIRED:PassStatus.VALID;
  };
 }
 static boolean canCheckIn(PassStatus s){return s==PassStatus.VALID;}
 static boolean canCheckOut(PassStatus s){return s==PassStatus.CHECKED_IN;}

 // ---------------------------------------------------------------- helpers
 private static void requireAny(Actor a,String...perms){
  for(String p:perms)if(a.has(p))return;
  throw new Violation("permission_denied");
 }
 private static String text(String v,int max,String field){
  if(v==null||v.isBlank())return null;
  String s=v.strip();
  if(s.length()>max||s.chars().anyMatch(Character::isISOControl))throw new Violation("invalid_visitor",List.of(field));
  return s;
 }
 private static String phone(String v){
  String s=text(v,30,"phone");
  if(s!=null&&!PHONE.matcher(s).matches())throw new Violation("invalid_visitor",List.of("phone"));
  return s;
 }
 /** Is this name or telephone on the blocklist? */
 private boolean blocked(Object nameKey,Object phoneKey){
  return !db.rows("SELECT 1 FROM medicuria_hr.visitor_blocks WHERE status='ACTIVE' AND (name_key=? OR (?::text IS NOT NULL AND phone_key=?)) LIMIT 1",
   nameKey,phoneKey,phoneKey).isEmpty();
 }
 /** The pass as the gate sees it, with its state worked out now. The search keys never leave the service. */
 private Map<String,Object> view(Map<String,Object> row,Instant now){
  Map<String,Object> out=new LinkedHashMap<>(row);
  boolean isBlocked="ISSUED".equals(row.get("status"))&&blocked(row.get("nameKey"),row.get("phoneKey"));
  out.remove("nameKey");out.remove("phoneKey");
  out.put("gateStatus",status((String)row.get("status"),Instant.parse((String)row.get("validFrom")),Instant.parse((String)row.get("validUntil")),now,isBlocked).name());
  return out;
 }
 private Map<String,Object> byCode(String code,boolean lock){
  String c=normalizeCode(code);
  if(c==null)throw new Violation("not_found");
  return db.one("SELECT "+PASS_COLUMNS+",name_key,phone_key FROM medicuria_hr.visitor_passes WHERE code=?"+(lock?" FOR UPDATE":""),c);
 }

 // ---------------------------------------------------------------- reception
 public Reply issuePass(Actor a,UUID cmd,IssueRequest r){
  a.require(Perm.VISITOR_ISSUE);
  return db.command(a,cmd,"VISITOR_PASS_ISSUE",r,()->{
   String name=text(r.visitorName(),120,"visitorName"),ph=phone(r.phone()),patient=text(r.patientRef(),64,"patientRef"),ward=text(r.wardLabel(),120,"wardLabel");
   if(name==null)throw new Violation("invalid_visitor",List.of("visitorName"));
   Instant now=db.clock.instant(),from=r.validFrom()==null?now:r.validFrom();
   List<String> bad=windowProblems(from,r.validUntil(),now,Duration.ofHours(FacilitySettings.number(FacilitySettings.current(db),"visitor_pass_max_hours")),HrLimits.number(db,"visitor_pass_max_hours_back"),HrLimits.number(db,"visitor_pass_max_days_ahead"));
   if(!bad.isEmpty())throw new Violation("invalid_visitor",bad);
   String nk=nameKey(name),pk=phoneKey(ph);
   if(blocked(nk,pk))throw new Violation("visitor_blocked");
   String code=null;
   for(int i=0;i<8&&code==null;i++){
    String c=newCode(RANDOM);
    if(db.rows("SELECT 1 FROM medicuria_hr.visitor_passes WHERE code=?",c).isEmpty())code=c;
   }
   if(code==null)throw new Violation("duplicate_record");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.visitor_passes(id,cell_id,facility_id,code,visitor_name,name_key,phone,phone_key,patient_ref,ward_label,valid_from,valid_until,"+
    "status,issued_by,version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'ISSUED',?,1)",id,a.cell(),a.facility(),code,name,nk,ph,pk,patient,ward,
    Timestamp.from(from),Timestamp.from(r.validUntil()),a.id());
   db.audit(a,cmd,"VISITORPASS",id,"ISSUE",null,"ISSUED",1,m());
   return new Reply(201,view(db.one("SELECT "+PASS_COLUMNS+",name_key,phone_key FROM medicuria_hr.visitor_passes WHERE id=?",id),now));
  });
 }
 /** Withdraws a pass that was not used yet. */
 public Reply revokePass(Actor a,UUID cmd,UUID id,RevokeRequest r){
  a.require(Perm.VISITOR_ISSUE);
  return db.command(a,cmd,"VISITOR_PASS_REVOKE|"+id,r,()->{
   String reason=text(r.reason(),300,"reason");
   List<Map<String,Object>> rows=db.rows("SELECT status,version FROM medicuria_hr.visitor_passes WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   String from=(String)rows.getFirst().get("status");
   long v=((Number)rows.getFirst().get("version")).longValue();
   if(!"ISSUED".equals(from))throw new Violation("invalid_transition",List.of(from));
   db.jdbc.update("UPDATE medicuria_hr.visitor_passes SET status='REVOKED',revoked_by=?,revoked_at=clock_timestamp(),revoke_reason=?,version=version+1 WHERE id=?",a.id(),reason,id);
   db.audit(a,cmd,"VISITORPASS",id,"REVOKE",from,"REVOKED",v+1,m());
   return new Reply(200,view(db.one("SELECT "+PASS_COLUMNS+",name_key,phone_key FROM medicuria_hr.visitor_passes WHERE id=?",id),db.clock.instant()));
  });
 }

 // ---------------------------------------------------------------- gate
 public Map<String,Object> findPass(Actor a,String code){
  requireAny(a,Perm.GATE_RECORD,Perm.VISITOR_READ);
  return db.scoped(a,()->view(byCode(code,false),db.clock.instant()));
 }
 /** Lets the visitor in. Refused for a pass that is blocked, expired, too early, revoked or already used. */
 public Reply checkIn(Actor a,UUID cmd,String code){
  a.require(Perm.GATE_RECORD);
  return db.command(a,cmd,"VISITOR_CHECK_IN",m("code",normalizeCode(code)),()->{
   Instant now=db.clock.instant();
   Map<String,Object> row=byCode(code,true);
   PassStatus s=PassStatus.valueOf((String)view(row,now).get("gateStatus"));
   if(!canCheckIn(s))throw new Violation("invalid_transition",List.of(s.name()));
   UUID id=(UUID)row.get("id");long v=((Number)row.get("version")).longValue();
   db.jdbc.update("UPDATE medicuria_hr.visitor_passes SET status='CHECKED_IN',checked_in_by=?,checked_in_at=clock_timestamp(),version=version+1 WHERE id=?",a.id(),id);
   db.audit(a,cmd,"VISITORPASS",id,"CHECK_IN","ISSUED","CHECKED_IN",v+1,m());
   return new Reply(200,view(byCode(code,false),now));
  });
 }
 /** Records that the visitor left. */
 public Reply checkOut(Actor a,UUID cmd,String code){
  a.require(Perm.GATE_RECORD);
  return db.command(a,cmd,"VISITOR_CHECK_OUT",m("code",normalizeCode(code)),()->{
   Instant now=db.clock.instant();
   Map<String,Object> row=byCode(code,true);
   PassStatus s=PassStatus.valueOf((String)view(row,now).get("gateStatus"));
   if(!canCheckOut(s))throw new Violation("invalid_transition",List.of(s.name()));
   UUID id=(UUID)row.get("id");long v=((Number)row.get("version")).longValue();
   db.jdbc.update("UPDATE medicuria_hr.visitor_passes SET status='CHECKED_OUT',checked_out_by=?,checked_out_at=clock_timestamp(),version=version+1 WHERE id=?",a.id(),id);
   db.audit(a,cmd,"VISITORPASS",id,"CHECK_OUT","CHECKED_IN","CHECKED_OUT",v+1,m());
   return new Reply(200,view(byCode(code,false),now));
  });
 }
 /** Visitors who are inside now, longest first. */
 public Map<String,Object> onSite(Actor a){
  requireAny(a,Perm.GATE_RECORD,Perm.VISITOR_READ);
  return db.scoped(a,()->m("items",db.rows("SELECT "+PASS_COLUMNS+" FROM medicuria_hr.visitor_passes WHERE status='CHECKED_IN' ORDER BY checked_in_at,id LIMIT 500")));
 }

 /** The visitor list (9-hr.html): passes still to use or in use, with their pass code, so the drawn In, Out and Revoke steps can be taken. */
 /** The hours of the setting travel with the list: the gate and the reception write passes but may not read the settings. */
 public Map<String,Object> openPasses(Actor a){
  requireAny(a,Perm.GATE_RECORD,Perm.VISITOR_READ);
  return db.scoped(a,()->m("items",db.rows("SELECT "+PASS_COLUMNS+" FROM medicuria_hr.visitor_passes WHERE status IN ('ISSUED','CHECKED_IN') AND valid_until>? ORDER BY valid_from,id LIMIT 500",java.sql.Timestamp.from(db.clock.instant())),
   "maxHours",FacilitySettings.number(FacilitySettings.current(db),"visitor_pass_max_hours"),"maxHoursBack",HrLimits.number(db,"visitor_pass_max_hours_back")));
 }
 // ---------------------------------------------------------------- blocklist
 public Map<String,Object> listBlocked(Actor a){
  requireAny(a,Perm.VISITOR_READ,Perm.GATE_RECORD,Perm.VISITOR_BLOCK);
  return db.scoped(a,()->m("items",db.rows("SELECT id,name,phone,reason,status,blocked_by,blocked_at,version FROM medicuria_hr.visitor_blocks "+
   "WHERE status='ACTIVE' ORDER BY blocked_at DESC,id LIMIT 500")));
 }
 /** Adds a name or a telephone to the blocklist, with a reason. */
 public Reply block(Actor a,UUID cmd,BlockRequest r){
  a.require(Perm.VISITOR_BLOCK);
  return db.command(a,cmd,"VISITOR_BLOCK",r,()->{
   String name=text(r.name(),120,"name"),ph=phone(r.phone()),reason=text(r.reason(),300,"reason");
   List<String> bad=new ArrayList<>();
   if(name==null&&ph==null)bad.add("name");
   if(reason==null)bad.add("reason");
   if(!bad.isEmpty())throw new Violation("invalid_visitor",bad);
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.visitor_blocks(id,cell_id,facility_id,name,name_key,phone,phone_key,reason,status,blocked_by,version) "+
    "VALUES (?,?,?,?,?,?,?,?,'ACTIVE',?,1)",id,a.cell(),a.facility(),name,nameKey(name),ph,phoneKey(ph),reason,a.id());
   db.audit(a,cmd,"VISITORBLOCK",id,"BLOCK",null,"ACTIVE",1,m());
   return new Reply(201,db.one("SELECT id,name,phone,reason,status,blocked_by,blocked_at,version FROM medicuria_hr.visitor_blocks WHERE id=?",id));
  });
 }
 /** Removes an entry from the blocklist. The row stays, marked REMOVED. */
 public Reply unblock(Actor a,UUID cmd,UUID id){
  a.require(Perm.VISITOR_BLOCK);
  return db.command(a,cmd,"VISITOR_UNBLOCK",m("id",id.toString()),()->{
   List<Map<String,Object>> rows=db.rows("SELECT status,version FROM medicuria_hr.visitor_blocks WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   String from=(String)rows.getFirst().get("status");
   long v=((Number)rows.getFirst().get("version")).longValue();
   if(!"ACTIVE".equals(from))throw new Violation("invalid_transition",List.of(from));
   db.jdbc.update("UPDATE medicuria_hr.visitor_blocks SET status='REMOVED',removed_by=?,removed_at=clock_timestamp(),version=version+1 WHERE id=?",a.id(),id);
   db.audit(a,cmd,"VISITORBLOCK",id,"REMOVE",from,"REMOVED",v+1,m());
   return new Reply(200,db.one("SELECT id,name,phone,reason,status,blocked_by,blocked_at,version FROM medicuria_hr.visitor_blocks WHERE id=?",id));
  });
 }
}
