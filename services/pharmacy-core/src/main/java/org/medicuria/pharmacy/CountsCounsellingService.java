package org.medicuria.pharmacy;

import static org.medicuria.pharmacy.Db.S;
import static org.medicuria.pharmacy.Db.m;

import java.math.BigDecimal;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/**
 * Pharmacy stock counts (drawn page "Stock count") and counselling records (drawn page "Counselling").
 * A count snapshots expected on-hand per batch/location at start; counting is blind (expected and counted values are
 * not returned while COUNTING). The server computes variance = counted - expected. A difference needs a reason;
 * approval by a different person applies each variance only through an approved maker-checker movement and the
 * immutable ledger (reason COUNT_VARIANCE, or COUNT_GAIN / COUNT_LOSS, in the hospital's MOVEMENT_REASONS lists, never assumed).
 * Counselling is a waiting/done record; it records that advice was given and never feeds a dispensing decision.
 */
@Service
public class CountsCounsellingService {
 /** Scope: one medicine, one shelf (location), one medicine group (class of the approved reference), any mix of them, or all stock when all are empty. */
 public record StartCount(String productCode,String locationCode,String medicineClass){
  public StartCount(String productCode){this(productCode,null,null);}
  public StartCount(String productCode,String locationCode){this(productCode,locationCode,null);}
 }
 private static final int MAX_COUNT_LINES=2000;
 public record CountLineInput(UUID batchId,String locationCode,String countedQuantity,String reasonCode,String reasonNote){}
 public record SubmitCount(List<CountLineInput> lines){}
 public record CountReasons(List<CountLineInput> lines){}
 public record DecideCount(boolean approve,String note){}
 public record NewCounselling(UUID patientRef,UUID dispenseId,String topic,String note){}
 public record DoneCounselling(String note,boolean explainedBack){}

 private static final Pattern QTY_OR_ZERO=Pattern.compile("^[0-9]{1,14}([.][0-9]{1,4})?$");
 private static final String COUNT_REASON="COUNT_VARIANCE";
 /** The reason of a count difference in the lists a hospital starts with (first-day setup); used when its list does not name COUNT_VARIANCE. */
 private static final Map<String,String> COUNT_REASON_BY_TYPE=Map.of("ADJUST_IN","COUNT_GAIN","ADJUST_OUT","COUNT_LOSS");
 private final Db db;
 private final SecondPersonService people;
 private final MedicineList medicines;
 public CountsCounsellingService(Db db,SecondPersonService people,org.springframework.beans.factory.ObjectProvider<MedicineList> medicines){this.db=db;this.people=people;this.medicines=medicines.getIfAvailable(()->MedicineList.NONE);}

 private static BigDecimal countedQty(String v){
  if(v==null||!QTY_OR_ZERO.matcher(v).matches())throw new Violation("invalid_quantity");
  return new BigDecimal(v);
 }
 /** A count reason code, checked against the hospital's COUNT_REASONS list when one is in use; with no list set, any well-formed code is recorded (the drawn list stays the screen's choice list). */
 private void validateCountReason(String reason){
  if(reason==null)return;
  var cfg=db.rows("SELECT body FROM "+S+"governed_config_versions WHERE kind='COUNT_REASONS' AND config_key='DEFAULT' AND status='ACTIVE'");
  if(cfg.size()==1){
   Object codes=db.map(cfg.getFirst().get("body")).get("codes");
   if(!(codes instanceof List<?> l)||!l.contains(reason))throw new Violation("reason_not_configured");
  }
 }
 private static String optReasonNote(String v){
  if(v==null||v.isBlank())return null;
  return Domain.text(v.strip(),5,500,"invalid_text");
 }
 private static String optReason(String v){
  if(v==null||v.isBlank())return null;
  return Domain.code(v.trim(),"invalid_code");
 }

 // ------------------------------------------------------------------ stock counts
 public Reply startCount(Actor a,UUID key,StartCount b){
  a.require(Perm.STOCK_PROPOSE);
  String product=b.productCode()==null||b.productCode().isBlank()?null:Domain.code(b.productCode(),"invalid_code");
  String location=b.locationCode()==null||b.locationCode().isBlank()?null:Domain.code(b.locationCode(),"invalid_code");
  String group=b.medicineClass()==null||b.medicineClass().isBlank()?null:Domain.text(b.medicineClass().strip(),2,80,"invalid_text");
  List<MedicineCodes.Entry> list=product==null&&group==null?null:medicines.entries(a); // read with no transaction open
  return db.command(a,key,"count.start",b,()->{
   // One query whatever the scope: each part of the scope that is given narrows it.
   StringBuilder sql=new StringBuilder("SELECT s.batch_id,s.location_code,b.product_code,b.batch_no,b.expiry_date,b.unit,s.on_hand FROM "+S+"stock_balances s JOIN "+S+"batches b ON b.cell_id=s.cell_id AND b.facility_id=s.facility_id AND b.batch_id=s.batch_id WHERE true");
   List<Object> args=new ArrayList<>();
   if(location!=null){sql.append(" AND s.location_code=?");args.add(location);}
   if(product!=null){sql.append(" AND b.product_code IN (SELECT jsonb_array_elements_text(?::jsonb))");args.add(db.encode(MedicineCodes.match(list,product).codes()));}
   if(group!=null){
    List<String> codes=new ArrayList<>();
    MedicineReferenceService.inForceByCode(db,list).forEach((code,r)->{if(group.equalsIgnoreCase((String)r.get("medicineClass")))codes.add(code);});
    sql.append(" AND b.product_code IN (SELECT jsonb_array_elements_text(?::jsonb))");args.add(db.encode(codes));
   }
   List<Map<String,Object>> snap=db.rows(sql+" ORDER BY b.product_code,b.expiry_date,s.location_code LIMIT "+(MAX_COUNT_LINES+1),args.toArray());
   // A count is sent back whole, so a scope that is too large is refused; lines are never left out without a word.
   if(snap.size()>MAX_COUNT_LINES)throw new Violation("count_scope_too_large");
   if(snap.isEmpty())throw new Violation("no_stock_to_count");
   UUID id=UUID.randomUUID();
   String full=String.join(" · ",java.util.stream.Stream.of(location==null?null:"Shelf: "+location,group==null?null:"Group: "+group,product).filter(Objects::nonNull).toList());
   String label=full.isEmpty()?"All stock":full.length()>120?full.substring(0,120):full;
   db.jdbc.update("INSERT INTO "+S+"stock_counts(count_id,cell_id,facility_id,product_code,scope_label,status,started_by) VALUES (?,?,?,?,?, 'COUNTING',?)",
    id,a.cell(),a.facility(),product,label,a.id());
   for(Map<String,Object> r:snap)
    db.jdbc.update("INSERT INTO "+S+"stock_count_lines(count_id,cell_id,facility_id,batch_id,location_code,product_code,batch_no,expiry_date,unit,expected_on_hand) VALUES (?,?,?,?,?,?,?,?,?,?)",
     id,a.cell(),a.facility(),Db.uuid(r.get("batchId")),r.get("locationCode"),r.get("productCode"),r.get("batchNo"),
     java.time.LocalDate.parse(r.get("expiryDate").toString()),r.get("unit"),new BigDecimal(r.get("onHand").toString())); // rows() gives dates and numbers as text; the columns do not take text
   db.audit(a,key,"COUNT",id,"STARTED",null,"COUNTING",m("scope",label,"lines",snap.size()));
   return new Reply(201,m("countId",id,"status","COUNTING","lines",snap.size()));
  });
 }

 public List<Map<String,Object>> counts(Actor a){
  people.readsAll(a,SecondPersonService.STOCK,Perm.READ);
  return db.scoped(a,()->{
   List<Map<String,Object>> out=db.rows("SELECT c.count_id,c.product_code,c.scope_label,c.status,c.started_by,c.started_at,c.submitted_by,c.submitted_at,c.decided_by,c.decided_at,"+
    "(SELECT count(*) FROM "+S+"stock_count_lines l WHERE l.cell_id=c.cell_id AND l.facility_id=c.facility_id AND l.count_id=c.count_id) AS line_count,"+
    "CASE WHEN c.status='COUNTING' THEN NULL ELSE (SELECT count(*) FROM "+S+"stock_count_lines l WHERE l.cell_id=c.cell_id AND l.facility_id=c.facility_id AND l.count_id=c.count_id AND l.variance<>0) END AS difference_count "+
    "FROM "+S+"stock_counts c ORDER BY c.started_at DESC LIMIT 100");
   return out;
  });
 }

 public Map<String,Object> count(Actor a,UUID id){
  people.readsAll(a,SecondPersonService.STOCK,Perm.READ);
  return db.scoped(a,()->{
   Map<String,Object> head=db.one("SELECT count_id,product_code,scope_label,status,started_by,started_at,submitted_by,submitted_at,decided_by,decided_at,decision_note FROM "+S+"stock_counts WHERE count_id=?",id);
   boolean counting="COUNTING".equals(head.get("status"));
   // Blind counting: while COUNTING no expected, counted or variance value leaves the service.
   // "moved" says only that the place changed since the count began (given, received, moved): count that line again before sending. Never how much.
   String cols=counting
    ?"batch_id,location_code,product_code,batch_no,expiry_date,unit,EXISTS(SELECT 1 FROM "+S+"stock_balances s WHERE s.cell_id=l.cell_id AND s.facility_id=l.facility_id AND s.batch_id=l.batch_id AND s.location_code=l.location_code AND s.on_hand<>l.expected_on_hand) AS moved"
    :"batch_id,location_code,product_code,batch_no,expiry_date,unit,(expected_on_hand+moved_since_start) AS expected_on_hand,moved_since_start,counted_on_hand,variance,reason_code,reason_note";
   head.put("lines",db.rows("SELECT "+cols+" FROM "+S+"stock_count_lines l WHERE l.count_id=? ORDER BY l.product_code,l.expiry_date,l.location_code",id));
   return head;
  });
 }

 public Reply submitCount(Actor a,UUID key,UUID id,SubmitCount b){
  a.require(Perm.STOCK_PROPOSE);
  if(b.lines()==null||b.lines().isEmpty()||b.lines().size()>2000)throw new Violation("malformed_request");
  return db.command(a,key,"count.submit",List.of(id,b),()->{
   Map<String,Object> head=db.one("SELECT status,started_by FROM "+S+"stock_counts WHERE count_id=? FOR UPDATE",id);
   if(!"COUNTING".equals(head.get("status")))throw new Violation("invalid_transition");
   if(!a.id().equals(Db.uuid(head.get("startedBy"))))throw new Violation("counter_must_be_starter");
   List<Map<String,Object>> expected=db.rows("SELECT batch_id,location_code,expected_on_hand FROM "+S+"stock_count_lines WHERE count_id=?",id);
   Map<String,Map<String,Object>> want=new LinkedHashMap<>();
   for(Map<String,Object> r:expected)want.put(Db.uuid(r.get("batchId"))+"|"+r.get("locationCode"),r);
   if(b.lines().size()!=want.size())throw new Violation("count_lines_incomplete");
   boolean needsReasons=false;
   // What was given, received or moved since the count started is not a difference. The balances of the counted places are held while it is read,
   // so a box given at this moment is either in both figures or in neither.
   db.rows("SELECT s.batch_id FROM "+S+"stock_balances s JOIN "+S+"stock_count_lines l ON l.cell_id=s.cell_id AND l.facility_id=s.facility_id AND l.batch_id=s.batch_id AND l.location_code=s.location_code WHERE l.count_id=? ORDER BY s.batch_id,s.location_code FOR UPDATE OF s",id);
   Map<String,BigDecimal> moved=new HashMap<>();
   for(Map<String,Object> r:db.rows("SELECT l.batch_id,l.location_code,s.on_hand-l.expected_on_hand AS moved FROM "+S+"stock_count_lines l JOIN "+S+"stock_balances s ON s.cell_id=l.cell_id AND s.facility_id=l.facility_id AND s.batch_id=l.batch_id AND s.location_code=l.location_code WHERE l.count_id=?",id))
    moved.put(Db.uuid(r.get("batchId"))+"|"+r.get("locationCode"),new BigDecimal(r.get("moved").toString()));
   int movedLines=(int)moved.values().stream().filter(v->v.signum()!=0).count();
   Set<String> seen=new HashSet<>();
   for(CountLineInput in:b.lines()){
    if(in.batchId()==null)throw new Violation("malformed_request");
    String loc=Domain.code(in.locationCode(),"invalid_code");
    String k=in.batchId()+"|"+loc;
    Map<String,Object> line=want.get(k);
    if(line==null||!seen.add(k))throw new Violation("count_lines_incomplete");
    BigDecimal counted=countedQty(in.countedQuantity());
    BigDecimal since=moved.getOrDefault(k,BigDecimal.ZERO);
    BigDecimal variance=counted.subtract(new BigDecimal(line.get("expectedOnHand").toString())).subtract(since);
    String reason=optReason(in.reasonCode());validateCountReason(reason);
    if(variance.signum()!=0&&reason==null)needsReasons=true;
    db.jdbc.update("UPDATE "+S+"stock_count_lines SET counted_on_hand=?,moved_since_start=?,variance=?,reason_code=?,reason_note=? WHERE count_id=? AND batch_id=? AND location_code=?",
     counted,since,variance,reason,optReasonNote(in.reasonNote()),id,in.batchId(),loc);
   }
   String to=needsReasons?"NEEDS_REASONS":"WAITING_APPROVAL";
   db.jdbc.update("UPDATE "+S+"stock_counts SET status=?,submitted_by=?,submitted_at=?,row_version=row_version+1 WHERE count_id=?",to,a.id(),db.ts(db.now()),id);
   db.audit(a,key,"COUNT",id,"SUBMITTED","COUNTING",to,m("movedLines",movedLines));
   return new Reply(200,m("countId",id,"status",to,"movedLines",movedLines));
  });
 }

 public Reply countReasons(Actor a,UUID key,UUID id,CountReasons b){
  a.require(Perm.STOCK_PROPOSE);
  if(b.lines()==null||b.lines().isEmpty()||b.lines().size()>2000)throw new Violation("malformed_request");
  return db.command(a,key,"count.reasons",List.of(id,b),()->{
   Map<String,Object> head=db.one("SELECT status,started_by FROM "+S+"stock_counts WHERE count_id=? FOR UPDATE",id);
   if(!"NEEDS_REASONS".equals(head.get("status")))throw new Violation("invalid_transition");
   if(!a.id().equals(Db.uuid(head.get("startedBy"))))throw new Violation("counter_must_be_starter");
   for(CountLineInput in:b.lines()){
    String reason=optReason(in.reasonCode());validateCountReason(reason);
    String note=optReasonNote(in.reasonNote());
     if(reason==null&&in.batchId()==null)continue;
    if(in.batchId()==null)throw new Violation("malformed_request");
    String loc=Domain.code(in.locationCode(),"invalid_code");
    Map<String,Object> line=db.one("SELECT variance FROM "+S+"stock_count_lines WHERE count_id=? AND batch_id=? AND location_code=?",id,in.batchId(),loc);
    if(line.get("variance")!=null&&new BigDecimal(line.get("variance").toString()).signum()!=0){
     if(reason==null)throw new Violation("count_reason_required");
     if(note==null)throw new Violation("invalid_text");
     db.jdbc.update("UPDATE "+S+"stock_count_lines SET reason_code=?,reason_note=? WHERE count_id=? AND batch_id=? AND location_code=?",reason,note,id,in.batchId(),loc);}
   }
   long missing=db.jdbc.queryForObject("SELECT count(*) FROM "+S+"stock_count_lines WHERE count_id=? AND variance<>0 AND reason_code IS NULL",Long.class,id);
   String to=missing==0?"WAITING_APPROVAL":"NEEDS_REASONS";
   if(!to.equals(head.get("status")))db.jdbc.update("UPDATE "+S+"stock_counts SET status=?,row_version=row_version+1 WHERE count_id=?",to,id);
   db.audit(a,key,"COUNT",id,"REASONS_RECORDED","NEEDS_REASONS",to,m());
   return new Reply(200,m("countId",id,"status",to));
  });
 }

 public Reply decideCount(Actor a,UUID key,UUID id,DecideCount b){
  people.mayDecide(a,SecondPersonService.STOCK,Perm.STOCK_APPROVE);
  if(b.note()!=null&&b.note().length()>400)throw new Violation("invalid_text");
  var ask=people.ask(a,SecondPersonService.STOCK);
  String gone="SELECT DISTINCT batch_id FROM "+S+"stock_count_lines WHERE count_id=? AND variance<0 AND "+S+"reason_names_destruction(reason_code)";
  var list=b.approve()&&!db.scoped(a,()->db.rows(gone,id)).isEmpty()?people.medicinesList(a):null;
  return db.command(a,key,"count.decide",List.of(id,b),()->{
   Map<String,Object> head=db.one("SELECT status,started_by,scope_label FROM "+S+"stock_counts WHERE count_id=? FOR UPDATE",id);
   if(!"WAITING_APPROVAL".equals(head.get("status")))throw new Violation("invalid_transition");
   UUID starter=Db.uuid(head.get("startedBy"));
   // Any controlled medicine in the count, with or without a difference, keeps the second person.
   boolean both=people.check(a,ask,starter,"approver_must_be_independent",()->db.rows("SELECT DISTINCT batch_id FROM "+S+"stock_count_lines WHERE count_id=?",id).stream().map(l->Db.uuid(l.get("batchId"))).toList());
   String to=b.approve()?"APPROVED":"REJECTED";
   // A count is no way around the witness of a destruction: damaged or expired controlled medicines leave by a stock movement (V1589).
   if(b.approve())for(Map<String,Object> l:db.rows(gone,id))if(people.everControlled(a,list,Db.uuid(l.get("batchId"))))throw new Violation("count_destroys_controlled");
   List<Map<String,Object>> diffs=db.rows("SELECT batch_id,location_code,unit,variance FROM "+S+"stock_count_lines WHERE count_id=? AND variance<>0 ORDER BY batch_id,location_code",id);
   Map<String,UUID> movementConfigs=new HashMap<>();
   Map<String,String> movementReasons=new HashMap<>();
   if(b.approve()){
    // Validate every correction BEFORE any state change: configured reason, and enough unreserved stock for a downward variance.
    for(Map<String,Object> d:diffs){
     String type=new BigDecimal(d.get("variance").toString()).signum()>0?"ADJUST_IN":"ADJUST_OUT";
     UUID cfg=movementConfigs.computeIfAbsent(type,t->Db.uuid(db.activeConfig("MOVEMENT_REASONS",t,"movement_reasons_not_configured").get("configId")));
     Object codes=db.map(db.rows("SELECT body FROM "+S+"governed_config_versions WHERE config_id=?",cfg).getFirst().get("body")).get("codes");
     if(!(codes instanceof List<?> l))throw new Violation("reason_not_configured");
     String reason=l.contains(COUNT_REASON)?COUNT_REASON:COUNT_REASON_BY_TYPE.get(type);
     if(!l.contains(reason))throw new Violation("reason_not_configured"); // always a reason of the hospital's own list, never an assumed one
     movementReasons.put(type,reason);
     BigDecimal v=new BigDecimal(d.get("variance").toString());
     if(v.signum()<0){
      Map<String,Object> bal=db.one("SELECT on_hand,reserved FROM "+S+"stock_balances WHERE batch_id=? AND location_code=? FOR UPDATE",Db.uuid(d.get("batchId")),d.get("locationCode"));
      BigDecimal available=new BigDecimal(bal.get("onHand").toString()).subtract(new BigDecimal(bal.get("reserved").toString()));
      if(available.compareTo(v.abs())<0)throw new Violation("insufficient_unreserved_stock");
     }
    }
   }
   db.jdbc.update("UPDATE "+S+"stock_counts SET status=?,decided_by=?,decided_at=?,decision_note=?,row_version=row_version+1 WHERE count_id=?",to,a.id(),db.ts(db.now()),b.note(),id);
   int applied=0;
   if(b.approve())for(Map<String,Object> d:diffs){
    BigDecimal v=new BigDecimal(d.get("variance").toString());
    String type=v.signum()>0?"ADJUST_IN":"ADJUST_OUT";
    UUID batch=Db.uuid(d.get("batchId"));String loc=(String)d.get("locationCode");
    UUID mv=UUID.randomUUID();
    db.jdbc.update("INSERT INTO "+S+"movement_requests(movement_id,cell_id,facility_id,movement_type,batch_id,location_code,quantity,source_ref,reason_code,reason_config_id,status,proposed_by) VALUES (?,?,?,?,?,?,?,?,?,?,'PROPOSED',?)",
     mv,a.cell(),a.facility(),type,batch,loc,v.abs(),"COUNT "+id.toString().substring(0,8).toUpperCase(Locale.ROOT),movementReasons.get(type),movementConfigs.get(type),starter);
    db.jdbc.update("UPDATE "+S+"movement_requests SET status='APPROVED',decided_by=?,decided_at=?,row_version=row_version+1 WHERE movement_id=?",a.id(),db.ts(db.now()),mv);
    db.jdbc.update("INSERT INTO "+S+"stock_ledger(entry_id,cell_id,facility_id,batch_id,location_code,entry_type,on_hand_delta,reserved_delta,movement_id,actor_id) VALUES (?,?,?,?,?,?,?,0,?,?)",
     UUID.randomUUID(),a.cell(),a.facility(),batch,loc,type,type.equals("ADJUST_OUT")?v:v,mv,a.id());
    applied++;
   }
   db.audit(a,key,"COUNT",id,to,"WAITING_APPROVAL",to,SecondPersonService.alone(both,m("differences",diffs.size(),"applied",applied)));
   return new Reply(200,m("countId",id,"status",to,"applied",applied));
  });
 }

 // ------------------------------------------------------------------ counselling
 public Reply createCounselling(Actor a,UUID key,NewCounselling b){
  a.require(Perm.DISPENSE);
  if(b.patientRef()==null)throw new Violation("malformed_request");
  Domain.text(b.topic(),3,200,"invalid_text");
  if(b.note()!=null&&b.note().length()>1000)throw new Violation("invalid_text");
  return db.command(a,key,"counselling.create",b,()->{
   if(b.dispenseId()!=null){
    Map<String,Object> d=db.one("SELECT patient_ref FROM "+S+"dispenses WHERE dispense_id=?",b.dispenseId());
    if(!b.patientRef().equals(Db.uuid(d.get("patientRef"))))throw new Violation("dispense_patient_mismatch");
   }
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"counselling_records(record_id,cell_id,facility_id,patient_ref,dispense_id,topic,note,status,recorded_by) VALUES (?,?,?,?,?,?,?,'WAITING',?)",
    id,a.cell(),a.facility(),b.patientRef(),b.dispenseId(),b.topic().strip(),b.note(),a.id());
   db.audit(a,key,"COUNSELLING",id,"RECORDED",null,"WAITING",m("patientRef",b.patientRef().toString()));
   return new Reply(201,m("recordId",id,"status","WAITING"));
  });
 }

 public List<Map<String,Object>> counselling(Actor a){
  a.require(Perm.READ);
  return db.scoped(a,()->db.rows("SELECT c.record_id,c.patient_ref,c.dispense_id,d.order_ref,d.product_code,c.topic,c.note,c.status,c.recorded_by,c.recorded_at,c.done_by,c.done_at,c.done_note,c.explained_back FROM "+S+"counselling_records c "+
   "LEFT JOIN "+S+"dispenses d ON d.cell_id=c.cell_id AND d.facility_id=c.facility_id AND d.dispense_id=c.dispense_id LEFT JOIN "+S+"order_feed o ON o.cell_id=d.cell_id AND o.facility_id=d.facility_id AND o.order_ref=d.order_ref "+
   // A record still waiting for an order the doctor closed before anything was given is not work any more: the patient never receives that medicine.
   "WHERE NOT (c.status='WAITING' AND o.status='CANCELLED' AND NOT EXISTS(SELECT 1 FROM "+S+"dispenses g WHERE g.cell_id=o.cell_id AND g.facility_id=o.facility_id AND g.order_ref=o.order_ref AND g.status IN ('HANDED_OVER','RECONCILED'))) "+
   "ORDER BY (c.status='DONE'),c.recorded_at DESC LIMIT 200"));
 }

 public Reply doneCounselling(Actor a,UUID key,UUID id,DoneCounselling b){
  a.require(Perm.DISPENSE);DispenseService.pharmacistOnly(a); // counselling is asked for by anyone at the counter and given by a pharmacist
  if(b.note()!=null&&b.note().length()>1000)throw new Violation("invalid_text");
  if(!b.explainedBack())throw new Violation("counselling_explained_back_required");
   return db.command(a,key,"counselling.done",List.of(id,b),()->{
   Map<String,Object> r=db.one("SELECT status FROM "+S+"counselling_records WHERE record_id=? FOR UPDATE",id);
   if(!"WAITING".equals(r.get("status")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE "+S+"counselling_records SET status='DONE',done_by=?,done_at=?,done_note=?,explained_back=true,row_version=row_version+1 WHERE record_id=?",a.id(),db.ts(db.now()),b.note(),id);
   db.audit(a,key,"COUNSELLING",id,"DONE","WAITING","DONE",m());
   return new Reply(200,m("recordId",id,"status","DONE"));
  });
 }
}
