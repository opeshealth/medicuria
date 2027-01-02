package org.medicuria.pharmacy;

import static org.medicuria.pharmacy.Db.S;
import static org.medicuria.pharmacy.Db.m;

import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.stereotype.Service;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/**
 * Whether the pharmacy needs a second person: five settings of the hospital, each YES until it is changed (V1582). A hospital with one pharmacist says "one
 * person is enough" and can finish its own stock work, rules and problems. The database stamps the rule in force on the row and checks it again.
 * Never one person, whatever the setting: a medicine that is controlled or was controlled at any time here, a change to such a medicine's control rule, and
 * switching one of the five settings off (one person asks with a reason, another one agrees).
 *
 * Who the second person may be is the hospital's pick of jobs for each rule (V1585, settings SECOND_PERSON_JOBS_*, any job of its catalogue). Without a
 * pick it is whoever holds the approving right of the step, as before. With one, only a picked job decides what somebody else began, also a person whose own rights do not
 * include the approval; the job gives that decision and nothing else. The database reads the pick again and stamps it on the decided row.
 */
@Service
public class SecondPersonService {
 public record Change(Boolean required,Long expectedVersion,String reason){}
 /** The answer of another person to a wish to switch a rule off; the person who asked may only refuse it, which takes it back. */
 public record Answer(Boolean approve){}
 /** STOCK: movements, moves, counts, a batch out of quarantine. SETTINGS: rules and lists. PROBLEMS: outcome of a problem, closing a supply. SUPPLIER: claims and answers. REFERENCE: facts, interactions and substitutes of a medicine. */
 public static final String STOCK="STOCK",SETTINGS="SETTINGS",PROBLEMS="PROBLEMS",SUPPLIER="SUPPLIER",REFERENCE="REFERENCE";
 private static final List<String> RULES=List.of(STOCK,SETTINGS,PROBLEMS,SUPPLIER,REFERENCE);
 /** Settings of kind DISPENSING: the jobs that may be the second person of a rule, for example SECOND_PERSON_JOBS_STOCK. */
 static final String JOBS_KEY="SECOND_PERSON_JOBS_";
 static boolean jobsKey(String key){return key!=null&&key.startsWith(JOBS_KEY)&&RULES.contains(key.substring(JOBS_KEY.length()));}
 private static final Set<String> READERS=Set.of(Perm.READ,Perm.STOCK_PROPOSE,Perm.STOCK_APPROVE,Perm.CONFIG_PROPOSE,Perm.CONFIG_REVIEW,Perm.EXCEPTION_RESOLVE,Perm.SUPPLIER_FOLLOW_UP);
 private final Db db;private final MedicineList medicines;
 public SecondPersonService(Db db,org.springframework.beans.factory.ObjectProvider<MedicineList> medicines){this.db=db;this.medicines=medicines.getIfAvailable(()->MedicineList.NONE);}

 /** What was read before the transaction opened: the medicines list is another service, and it is needed only where one person is enough. */
 record Ask(String rule,boolean alone,List<MedicineCodes.Entry> list){}
 Ask ask(Actor a,String rule){
  boolean alone=!db.scoped(a,()->required(a,rule));
  return new Ask(rule,alone,alone&&!SUPPLIER.equals(rule)&&!REFERENCE.equals(rule)?medicines.entries(a):null);
 }
 /** The jobs the hospital picked for this rule, as the database reads them; empty while it picked none. */
 private List<String> picked(Actor a,String rule){
  String jobs=db.jdbc.queryForObject("SELECT "+S+"second_person_jobs(?,?,?)",String.class,a.cell(),a.facility(),rule);
  return jobs==null||jobs.isEmpty()?List.of():List.of(jobs.split(","));
 }
 private boolean holdsPick(Actor a,String rule){return !Collections.disjoint(a.jobCodes(),picked(a,rule));}
 /** Opens a decision: the right of the step, or a job the hospital picked as the second person of this rule. Whether that is enough is said by {@link #check}. */
 void mayDecide(Actor a,String rule,String right){
  if(!a.grants().contains(right)&&!db.scoped(a,()->holdsPick(a,rule)))throw new Violation("permission_denied");
 }
 /** True for a reader of the pharmacy; false for a person who reads only what waits for them, by a picked job. Anybody else is refused. */
 boolean readsAll(Actor a,String rule,String... rights){
  for(String right:rights)if(a.grants().contains(right))return true;
  if(!db.scoped(a,()->holdsPick(a,rule)))throw new Violation("permission_denied");
  return false;
 }
 /** Inside the transaction, for a step somebody else began: where the hospital picked jobs, only a person in one of them decides. */
 private void pickHolds(Actor a,String rule){
  if(!picked(a,rule).isEmpty()&&!holdsPick(a,rule))throw new Violation("job_not_picked");
 }
 private boolean required(Actor a,String rule){
  return !Boolean.FALSE.equals(db.jdbc.queryForObject("SELECT "+S+"second_person_required(?,?,?)",Boolean.class,a.cell(),a.facility(),rule));
 }
 /**
  * Inside the transaction: refuses the person who did the first step, unless the hospital says one person is enough and none of these batches is a controlled
  * medicine. Answers true when this person did both steps, for the audit line ({@link #alone}).
  */
 boolean check(Actor a,Ask ask,Object first,String refusal,Supplier<List<UUID>> batches){return check(a,ask,first,refusal,batches,true);}
 private boolean check(Actor a,Ask ask,Object first,String refusal,Supplier<List<UUID>> batches,boolean byPick){
  if(first==null||!a.id().equals(Db.uuid(first))){if(byPick)pickHolds(a,ask.rule());return false;}
  if(!ask.alone()||required(a,ask.rule()))throw new Violation(refusal);
  Set<String> products=new TreeSet<>();
  for(UUID id:batches.get())products.add((String)db.one("SELECT product_code FROM "+S+"batches WHERE batch_id=?",id).get("productCode"));
  neverControlled(a,ask,products);
  return true;
 }
 /**
  * The same for medicines named by their saved codes, before their batches exist: an opening-stock file ({@link MedicineOpeningService}) is applied
  * by the person who sent it only where one person is enough and no medicine of the file is, or ever was, controlled.
  */
 boolean checkProducts(Actor a,Ask ask,Object first,String refusal,Set<String> products){
  if(first==null||!a.id().equals(Db.uuid(first)))return false;
  if(!ask.alone()||required(a,ask.rule()))throw new Violation(refusal);
  neverControlled(a,ask,new TreeSet<>(products));
  return true;
 }
 /**
  * Refuses a medicine with a name on the fixed controlled list, or that has or ever had a "controlled" rule under any of its codes: taking the rule out of use
  * does not make it an ordinary medicine. A code of two medicines, and a list that cannot be read, are refused too: nobody acts alone on a medicine that is
  * not known. The codes are written down, because the database looks at the same ones and allows one person only with that line.
  */
 private void neverControlled(Actor a,Ask ask,Set<String> products){neverControlled(a,ask.list(),products,"controlled_needs_two_people");}
 /** The same check for a sale without a prescription ({@link CounterSaleService}): the refusal names the medicine. */
 void neverControlled(Actor a,List<MedicineCodes.Entry> list,Set<String> products,String refusal){
  if(products.isEmpty())return;
  if(list==null)throw new Violation("medicines_list_unavailable");
  Set<String> byName=MedicineCodes.controlledByName(list);
  for(String product:products){
   MedicineCodes.Match match=MedicineCodes.match(list,product);
   String[] codes=match.codes().toArray(new String[0]);
   if(match.ambiguous()||match.codes().stream().anyMatch(byName::contains)
     ||Boolean.TRUE.equals(db.jdbc.queryForObject("SELECT "+S+"ever_controlled(?,?,string_to_array(?,','))",Boolean.class,a.cell(),a.facility(),String.join(",",codes))))throw new Violation(refusal,List.of(product));
   db.jdbc.update("INSERT INTO "+S+"medicine_code_checks(check_id,cell_id,facility_id,product_code,codes,checked_by) VALUES (?,?,?,?,string_to_array(?,','),?)",
    UUID.randomUUID(),a.cell(),a.facility(),product,String.join(",",codes),a.id());
  }
 }
 /** The medicines list, read before the transaction for a step that has to know whether a medicine is controlled. Null when it could not be read. */
 List<MedicineCodes.Entry> medicinesList(Actor a){return medicines.entries(a);}
 /**
  * Inside the transaction: whether the medicine of this batch is or ever was controlled, by a rule under any of its codes or by its name. A list that should be
  * there and cannot be read, and a code of two medicines, count as controlled: then the destruction of it asks for a witness instead of being let through.
  */
 boolean everControlled(Actor a,List<MedicineCodes.Entry> list,UUID batch){
  if(list==null&&medicines.connected())return true;
  if(!Boolean.FALSE.equals(db.jdbc.queryForObject("SELECT "+S+"batch_ever_controlled(?,?,?)",Boolean.class,a.cell(),a.facility(),batch)))return true;
  MedicineCodes.Match match=MedicineCodes.match(list,(String)db.one("SELECT product_code FROM "+S+"batches WHERE batch_id=?",batch).get("productCode"));
  return match.ambiguous()||!Collections.disjoint(match.codes(),MedicineCodes.controlledByName(list))
    ||!Boolean.FALSE.equals(db.jdbc.queryForObject("SELECT "+S+"ever_controlled(?,?,string_to_array(?,','))",Boolean.class,a.cell(),a.facility(),String.join(",",match.codes())));
 }
 /** The supplier's answer, written by procurement: the person who proposed keeps out of it as above; the pick of jobs is about the approval of the claim, not about this record. */
 boolean checkRecorder(Actor a,Ask ask,Object first,String refusal){return check(a,ask,first,refusal,()->List.of(),false);}
 /** Any new version of the control rule of a medicine that is or was controlled here needs two people, whatever the setting says. */
 boolean checkRule(Actor a,Ask ask,Object first,String kind,String key){
  // The pick of jobs itself is decided by the right to review rules, whatever was picked: a pick of a job nobody holds could never be put right otherwise.
  if(jobsKey(key)&&"DISPENSING".equals(kind))a.require(Perm.CONFIG_REVIEW);
  boolean both=check(a,ask,first,"reviewer_must_be_independent",()->List.of(),!(jobsKey(key)&&"DISPENSING".equals(kind)));
  if(both&&"PRODUCT_CONTROL".equals(kind))neverControlled(a,ask,Set.of(key));
  return both;
 }
 /** Another person takes a controlled rule out of use: the same pick of jobs as for the rules. */
 void checkRetirement(Actor a){
  if(picked(a,SETTINGS).isEmpty())a.require(Perm.CONFIG_REVIEW);else pickHolds(a,SETTINGS);
 }
 /** The details of an audit line, with singlePerson when one person did both steps. */
 static Map<String,Object> alone(boolean both,Map<String,Object> details){if(both)details.put("singlePerson",true);return details;}

 /** The five rules in force, for every job that works with them: a screen says who may approve before the button is pressed. */
 public Map<String,Object> read(Actor a){
  return db.scoped(a,()->{
   if(Collections.disjoint(a.grants(),READERS)&&RULES.stream().noneMatch(r->holdsPick(a,r)))throw new Violation("permission_denied");
   Map<String,Object> out=new LinkedHashMap<>();
   for(String rule:RULES){
    Map<String,Object> now=new LinkedHashMap<>(state(rule));
    // A wish to switch the rule off that still waits for another person.
    var waits=db.rows("SELECT request_id,reason,requested_by,requested_at FROM "+S+"second_person_requests WHERE rule=? AND approved IS NULL",rule);
    now.put("request",waits.isEmpty()?null:waits.getFirst());
    // The jobs picked as the second person (empty: whoever holds the approving right), and whether this reader works in one of them.
    now.put("jobs",picked(a,rule));now.put("jobHeld",holdsPick(a,rule));
    out.put(rule.toLowerCase(Locale.ROOT),now);
   }
   out.put("mayChange",a.grants().contains(Perm.CONFIG_REVIEW));
   return out;
  });
 }
 private Map<String,Object> state(String rule){
  var rows=db.rows("SELECT required,version,reason,changed_at FROM "+S+"second_person_rules WHERE rule=? ORDER BY version DESC LIMIT 1",rule);
  return rows.isEmpty()?m("required",true,"version",0,"reason",null,"changedAt",null):rows.getFirst();
 }
 /**
  * Switches one rule, with its reason. On again: at once. Off: a request, which another person with the same right agrees to ({@link #answer}); at a hospital
  * with one pharmacist that is the director, the administrator or the IT administrator. A screen that shows an older version is refused.
  */
 public Reply change(Actor a,UUID key,String name,Change b){
  a.require(Perm.CONFIG_REVIEW);
  String rule=name.toUpperCase(Locale.ROOT);
  if(!RULES.contains(rule))throw new Violation("not_found");
  if(b.required()==null||b.expectedVersion()==null||b.expectedVersion()<0)throw new Violation("malformed_request");
  String reason=Domain.text(b.reason(),5,300,"invalid_text").strip();
  return db.command(a,key,"second_person.change",List.of(rule,b),()->{
   // One change at a time, so that two people cannot both write the same version.
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,13))::text","m13|second-person|"+a.cell()+"|"+a.facility()+"|"+rule);
   Map<String,Object> now=state(rule);
   if(((Number)now.get("version")).longValue()!=b.expectedVersion())throw new Violation("stale_version");
   var waits=db.rows("SELECT request_id FROM "+S+"second_person_requests WHERE rule=? AND approved IS NULL FOR UPDATE",rule);
   if(!b.required()){
    if(!waits.isEmpty())throw new Violation("second_person_request_waiting");
    if(!Boolean.TRUE.equals(now.get("required")))throw new Violation("invalid_transition");
    UUID request=UUID.randomUUID();
    db.jdbc.update("INSERT INTO "+S+"second_person_requests(request_id,cell_id,facility_id,rule,base_version,reason,requested_by,command_id) VALUES (?,?,?,?,?,?,?,?)",
     request,a.cell(),a.facility(),rule,b.expectedVersion(),reason,a.id(),key);
    db.audit(a,key,"SECOND_PERSON_RULE",ref(a,rule),"PHARMACY_SECOND_PERSON_OFF_ASKED","TWO_PEOPLE","TWO_PEOPLE",m("rule",rule,"requestId",request.toString(),"reason",reason));
    return new Reply(202,m("rule",rule,"required",true,"version",b.expectedVersion(),"requestId",request,"status","WAITING"));
   }
   // Two people again: a wish to switch it off that was still open falls with it.
   for(var w:waits)answered(a,Db.uuid(w.get("requestId")),false);
   return new Reply(200,save(a,key,rule,b.expectedVersion()+1,true,reason,now,null));
  });
 }
 /** Another person agrees that one person is enough, or refuses. The person who asked may only take the request back. */
 public Reply answer(Actor a,UUID key,UUID id,Answer b){
  a.require(Perm.CONFIG_REVIEW);
  if(b.approve()==null)throw new Violation("malformed_request");
  return db.command(a,key,"second_person.answer",List.of(id,b),()->{
   String rule=(String)db.one("SELECT rule FROM "+S+"second_person_requests WHERE request_id=?",id).get("rule");
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,13))::text","m13|second-person|"+a.cell()+"|"+a.facility()+"|"+rule);
   Map<String,Object> q=db.one("SELECT base_version,reason,requested_by,approved FROM "+S+"second_person_requests WHERE request_id=? FOR UPDATE",id);
   if(q.get("approved")!=null)throw new Violation("invalid_transition");
   if(b.approve()&&a.id().equals(Db.uuid(q.get("requestedBy"))))throw new Violation("approver_must_be_independent");
   answered(a,id,b.approve());
   if(!b.approve()){
    db.audit(a,key,"SECOND_PERSON_RULE",ref(a,rule),"PHARMACY_SECOND_PERSON_OFF_REFUSED","TWO_PEOPLE","TWO_PEOPLE",m("rule",rule,"requestId",id.toString()));
    return new Reply(200,m("rule",rule,"required",true,"requestId",id,"status","REFUSED"));
   }
   Map<String,Object> now=state(rule);
   long base=((Number)q.get("baseVersion")).longValue();
   if(((Number)now.get("version")).longValue()!=base)throw new Violation("stale_version");
   return new Reply(200,save(a,key,rule,base+1,false,(String)q.get("reason"),now,id));
  });
 }
 private void answered(Actor a,UUID request,boolean approve){
  db.jdbc.update("UPDATE "+S+"second_person_requests SET approved=?,decided_by=?,decided_at=? WHERE request_id=?",approve,a.id(),db.ts(db.now()),request);
 }
 private Map<String,Object> save(Actor a,UUID key,String rule,long next,boolean required,String reason,Map<String,Object> before,UUID request){
  db.jdbc.update("INSERT INTO "+S+"second_person_rules(cell_id,facility_id,rule,version,required,reason,changed_by,command_id,request_id) VALUES (?,?,?,?,?,?,?,?,?)",
   a.cell(),a.facility(),rule,next,required,reason,a.id(),key,request);
  Map<String,Object> details=m("rule",rule,"version",next,"reason",reason);
  if(request!=null)details.put("requestId",request.toString());
  db.audit(a,key,"SECOND_PERSON_RULE",ref(a,rule),"PHARMACY_SECOND_PERSON_CHANGED",Boolean.TRUE.equals(before.get("required"))?"TWO_PEOPLE":"ONE_PERSON",required?"TWO_PEOPLE":"ONE_PERSON",details);
  return m("rule",rule,"required",required,"version",next,"status","SAVED");
 }
 private static UUID ref(Actor a,String rule){return UUID.nameUUIDFromBytes((a.cell()+"|"+a.facility()+"|"+rule).getBytes(StandardCharsets.UTF_8));}
}
