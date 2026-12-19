package org.medicuria.hr;

import static org.medicuria.hr.Db.m;

import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain.*;

/**
 * Staff records register (V510): the drawn HR lists that had no table of their own (leave plan, short permissions, time off
 * in lieu, absence follow-up, on-call, callbacks, renewals, probation, promotions, secondments, acting, documents, permits,
 * privileges, temporary privileges, competencies, civil-status changes, dependants, premiums) and the staff-file entries
 * (notes, attachment references, family, education, skills, previous jobs, courses).
 * Each kind's fields and its steps are the drawing's own (9-hr.html collections). Every step is taken by someone other than
 * the person who recorded it (also enforced in PostgreSQL), and every write is audited in the same transaction.
 */
@Service
public class StaffRecordService {
 public record RecordRequest(String kind,UUID staffId,Map<String,String> fields){}
 public record StepRequest(long expectedVersion,String action,String note,Map<String,String> fields){}
 record Step(String action,Set<String> from,String to,Set<String> inputs){}
 record Spec(String kind,String start,Set<String> fields,Set<String> required,List<Step> steps){}
 static final Map<String,Spec> SPECS=new LinkedHashMap<>();
 private static void spec(String k,String start,Set<String> f,Set<String> r,List<Step> s){SPECS.put(k,new Spec(k,start,f,r,s));}
 static {
  spec("leave-plan","PLANNED",Set.of("from","to"),Set.of("from","to"),List.of(new Step("approve",Set.of("PLANNED"),"CONFIRMED",Set.of()),new Step("reject",Set.of("PLANNED"),"REJECTED",Set.of())));
  spec("permissions","SUBMITTED",Set.of("date","from","back","why"),Set.of("date","from","back","why"),List.of(new Step("approve",Set.of("SUBMITTED"),"APPROVED",Set.of()),new Step("reject",Set.of("SUBMITTED"),"REJECTED",Set.of()),new Step("back",Set.of("APPROVED"),"RETURNED",Set.of())));
  spec("time-off","SUBMITTED",Set.of("hours","date","why"),Set.of("hours","date","why"),List.of(new Step("approve",Set.of("SUBMITTED"),"APPROVED",Set.of()),new Step("reject",Set.of("SUBMITTED"),"REJECTED",Set.of()),new Step("taken",Set.of("APPROVED"),"TAKEN",Set.of())));
  spec("absences","FLAGGED",Set.of("date","kind","explanation"),Set.of("date","kind"),List.of(new Step("explain",Set.of("FLAGGED"),"EXPLAINED",Set.of("explanation")),new Step("ok",Set.of("EXPLAINED"),"JUSTIFIED",Set.of()),new Step("no",Set.of("EXPLAINED"),"UNJUSTIFIED",Set.of()),new Step("deduct",Set.of("UNJUSTIFIED"),"DEDUCTED",Set.of()),new Step("refer",Set.of("UNJUSTIFIED"),"DISCIPLINE",Set.of())));
  spec("oncall","PLANNED",Set.of("date","dept","hours","phone"),Set.of("date","dept","phone"),List.of(new Step("confirm",Set.of("PLANNED"),"CONFIRMED",Set.of()),new Step("done",Set.of("CONFIRMED"),"DONE",Set.of()),new Step("cancel",Set.of("PLANNED","CONFIRMED"),"CANCELLED",Set.of())));
  spec("callbacks","SUBMITTED",Set.of("date","called","hours","allowance","why"),Set.of("date","called","hours","why"),List.of(new Step("approve",Set.of("SUBMITTED"),"APPROVED",Set.of()),new Step("reject",Set.of("SUBMITTED"),"REJECTED",Set.of()),new Step("pay",Set.of("APPROVED"),"PAID",Set.of())));
  spec("renewals","SUBMITTED",Set.of("ends","proposal","until","why"),Set.of("ends","proposal","why"),List.of(new Step("approve",Set.of("SUBMITTED"),"APPROVED",Set.of()),new Step("reject",Set.of("SUBMITTED"),"REJECTED",Set.of())));
  spec("probation","ONGOING",Set.of("due","evaluation","outcome"),Set.of("due"),List.of(new Step("evaluate",Set.of("ONGOING"),"EVALUATED",Set.of("evaluation")),new Step("decide",Set.of("EVALUATED"),"DECIDED",Set.of("outcome"))));
  spec("promotions","SUBMITTED",Set.of("grade","base","from","why"),Set.of("grade","base","from","why"),List.of(new Step("check",Set.of("SUBMITTED"),"CHECKED",Set.of()),new Step("approve",Set.of("CHECKED"),"APPROVED",Set.of()),new Step("reject",Set.of("CHECKED"),"REJECTED",Set.of())));
  spec("secondments","REQUESTED",Set.of("kind","place","from","to"),Set.of("kind","place","from","to"),List.of(new Step("approve",Set.of("REQUESTED"),"ACTIVE",Set.of()),new Step("reject",Set.of("REQUESTED"),"REJECTED",Set.of()),new Step("return",Set.of("ACTIVE"),"RETURNED",Set.of())));
  spec("acting","APPOINTED",Set.of("role","from","to","approvals"),Set.of("role","from","to","approvals"),List.of(new Step("sign",Set.of("APPOINTED"),"ACTIVE",Set.of()),new Step("expire",Set.of("ACTIVE"),"EXPIRED",Set.of())));
  spec("documents","FILED",Set.of("class","title","ref","keep"),Set.of("class","title","ref"),List.of(new Step("verify",Set.of("FILED"),"VERIFIED",Set.of()),new Step("archive",Set.of("VERIFIED"),"ARCHIVED",Set.of())));
  spec("permits","PENDING",Set.of("number","expires"),Set.of("number","expires"),List.of(new Step("verify",Set.of("PENDING"),"VALID",Set.of()),new Step("warn",Set.of("VALID"),"EXPIRING",Set.of()),new Step("expire",Set.of("EXPIRING"),"EXPIRED",Set.of()),new Step("renew",Set.of("EXPIRING","EXPIRED"),"PENDING",Set.of("expires"))));
  spec("privileges","PENDING",Set.of("privilege","limit","until"),Set.of("privilege","until"),List.of(new Step("committee",Set.of("PENDING"),"COMMITTEE",Set.of()),new Step("approve",Set.of("COMMITTEE"),"APPROVED",Set.of()),new Step("reject",Set.of("COMMITTEE"),"REJECTED",Set.of()),new Step("suspend",Set.of("APPROVED"),"SUSPENDED",Set.of()),new Step("restore",Set.of("SUSPENDED"),"APPROVED",Set.of()),new Step("renew",Set.of("APPROVED","EXPIRED"),"PENDING",Set.of("until"))));
  spec("temporary-privileges","GRANTED",Set.of("privilege","until","why","review"),Set.of("privilege","until","why"),List.of(new Step("expire",Set.of("GRANTED"),"EXPIRED",Set.of()),new Step("review",Set.of("EXPIRED"),"REVIEWED",Set.of("review"))));
  spec("competencies","DUE",Set.of("skill","due","finding"),Set.of("skill","due"),List.of(new Step("pass",Set.of("DUE","RETRAIN"),"COMPETENT",Set.of("finding")),new Step("retrain",Set.of("DUE"),"RETRAIN",Set.of("finding"))));
  spec("civil-changes","SUBMITTED",Set.of("field","value","proof"),Set.of("field","value","proof"),List.of(new Step("approve",Set.of("SUBMITTED"),"APPROVED",Set.of()),new Step("reject",Set.of("SUBMITTED"),"REJECTED",Set.of())));
  spec("dependants","DECLARED",Set.of("name","relation","born","proof"),Set.of("name","relation","born","proof"),List.of(new Step("approve",Set.of("DECLARED"),"VERIFIED",Set.of()),new Step("reject",Set.of("DECLARED"),"REJECTED",Set.of())));
  spec("premiums","PROPOSED",Set.of("kind","amount","from"),Set.of("kind","amount","from"),List.of(new Step("approve",Set.of("PROPOSED"),"ACTIVE",Set.of()),new Step("reject",Set.of("PROPOSED"),"REJECTED",Set.of())));
  spec("note","RECORDED",Set.of("note"),Set.of("note"),List.of());
  spec("attachment","RECORDED",Set.of("file","name"),Set.of("file"),List.of());
  spec("fam","RECORDED",Set.of("a","b","c"),Set.of("a","b"),List.of());
  spec("edu","RECORDED",Set.of("a","b","c"),Set.of("a","b","c"),List.of());
  spec("skill","RECORDED",Set.of("a","b"),Set.of("a"),List.of());
  spec("past","RECORDED",Set.of("a","b","c"),Set.of("a","b"),List.of());
  spec("course","RECORDED",Set.of("a","b","c"),Set.of("a","c"),List.of());
 }
 private static final Set<String> NO_STAFF=Set.of("premiums","note","attachment");
 private static final int MAX_VALUE=2000;
 private final Db db;
 public StaffRecordService(Db db){this.db=db;}

 private static Spec spec(String kind){Spec s=kind==null?null:SPECS.get(kind);if(s==null)throw new Violation("invalid_kind");return s;}
 private static Map<String,String> clean(Spec s,Map<String,String> in,Set<String> allowed){
  Map<String,String> out=new TreeMap<>();
  if(in!=null)for(var e:in.entrySet()){
   if(e.getValue()==null||e.getValue().isBlank())continue;
   if(!allowed.contains(e.getKey()))throw new Violation("invalid_field",List.of(e.getKey()));
   String v=e.getValue().strip();if(v.length()>MAX_VALUE)throw new Violation("invalid_field",List.of(e.getKey()));
   out.put(e.getKey(),v);
  }
  return out;
 }

 public Reply create(Actor a,UUID cmd,RecordRequest r){
  a.require(Perm.STAFF_MANAGE);
  Spec s=spec(r.kind());
  if(r.staffId()==null&&!NO_STAFF.contains(s.kind()))throw new Violation("invalid_field",List.of("staffId"));
  Set<String> allowed=new HashSet<>(s.fields());if(s.kind().equals("note")||s.kind().equals("attachment"))allowed.add("on");
  Map<String,String> f=clean(s,r.fields(),allowed);
  List<String> missing=s.required().stream().filter(k->!f.containsKey(k)).sorted().toList();
  if(!missing.isEmpty())throw new Violation("invalid_field",missing);
  return db.command(a,cmd,"STAFF_RECORD|"+s.kind(),r,()->{
   if(r.staffId()!=null&&db.rows("SELECT 1 FROM medicuria_hr.staff WHERE id=?",r.staffId()).isEmpty())throw new Violation("not_found");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.staff_records(id,cell_id,facility_id,kind,staff_id,status,fields,requested_by,version) VALUES (?,?,?,?,?,?,?::jsonb,?,1)",
    id,a.cell(),a.facility(),s.kind(),r.staffId(),s.start(),db.encode(f),a.id());
   db.audit(a,cmd,"STAFFRECORD",id,"CREATE",null,s.start(),1,m("kind",s.kind()));
   return new Reply(201,one(id));
  });
 }

 /** One drawn step (approve, reject, confirm, evaluate...). The person who recorded the entry never takes a step on it. */
 public Reply step(Actor a,UUID cmd,UUID id,StepRequest r){
  a.require(Perm.STAFF_APPROVE);
  return db.command(a,cmd,"STAFF_RECORD_STEP|"+id,r,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.staff_records WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   if(((Number)x.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   if(a.id().equals(x.get("requestedBy")))throw new Violation("decider_must_be_independent");
   Spec s=spec((String)x.get("kind"));
   String from=(String)x.get("status");
   Step st=s.steps().stream().filter(p->p.action().equals(r.action())&&p.from().contains(from)).findFirst().orElseThrow(()->new Violation("invalid_transition"));
   Map<String,String> add=clean(s,r.fields(),st.inputs());
   List<String> missing=st.inputs().stream().filter(k->!add.containsKey(k)).sorted().toList();
   if(!missing.isEmpty())throw new Violation("invalid_field",missing);
   @SuppressWarnings("unchecked") Map<String,Object> old=(Map<String,Object>)x.get("fields");
   Map<String,Object> merged=new TreeMap<>(old);
   for(var e:add.entrySet()){
    // a value already recorded is never changed: a renewal or later step adds a dated key instead
    String k=merged.containsKey(e.getKey())?e.getKey()+"@"+(((Number)x.get("version")).longValue()+1):e.getKey();
    merged.put(k,e.getValue());
   }
   String note=r.note()==null||r.note().isBlank()?null:r.note().strip();
   if(note!=null&&note.length()>300)throw new Violation("invalid_field",List.of("note"));
   db.jdbc.update("UPDATE medicuria_hr.staff_records SET status=?,fields=?::jsonb,last_actor=?,last_action=?,last_note=?,last_at=clock_timestamp(),version=version+1 WHERE id=?",
    st.to(),db.encode(merged),a.id(),st.action(),note,id);
   db.audit(a,cmd,"STAFFRECORD",id,st.action().toUpperCase(Locale.ROOT),from,st.to(),r.expectedVersion()+1,m("kind",s.kind()));
   return new Reply(200,one(id));
  });
 }

 public Map<String,Object> list(Actor a,String kind,UUID staff,String status,int page,int size){
  a.require(Perm.STAFF_READ);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  List<String> kinds=kind==null||kind.isBlank()?List.of():Arrays.stream(kind.split(",")).map(String::trim).filter(k->!k.isEmpty()).toList();
  for(String k:kinds)spec(k);
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();StringBuilder w=new StringBuilder(" WHERE true");
   if(!kinds.isEmpty()){w.append(" AND r.kind = ANY(?)");args.add(kinds.toArray(new String[0]));}
   if(staff!=null){w.append(" AND r.staff_id=?");args.add(staff);}
   if(status!=null){w.append(" AND r.status=?");args.add(status);}
   String f=" FROM medicuria_hr.staff_records r LEFT JOIN medicuria_hr.staff s ON s.id=r.staff_id LEFT JOIN medicuria_hr.departments d ON d.id=s.department_id";
   long total=db.jdbc.queryForObject("SELECT count(*)"+f+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   return db.pageOf(db.rows(SELECT+f+w+" ORDER BY r.created_at DESC,r.id LIMIT ? OFFSET ?",args.toArray()),page,size,total);
  });
 }
 private static final String SELECT="SELECT r.id,r.kind,r.staff_id,r.status,r.fields,r.requested_by,r.last_actor,r.last_action,r.last_note,r.last_at,r.version,r.created_at,"+
  "s.staff_number,s.given_name,s.family_name,d.code AS department_code";
 private Map<String,Object> one(UUID id){
  return db.one(SELECT+" FROM medicuria_hr.staff_records r LEFT JOIN medicuria_hr.staff s ON s.id=r.staff_id LEFT JOIN medicuria_hr.departments d ON d.id=s.department_id WHERE r.id=?",id);
 }
}
