package org.medicuria.pharmacy;

import static org.medicuria.pharmacy.Db.S;
import static org.medicuria.pharmacy.Db.m;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/**
 * The medicines departments received and sent back (V1588). operations-core tells each receipt and each return once (its MedicineSupplyRelay); the stock of
 * the pharmacy goes down or up by the same quantity, once. Where the medicine, its unit and enough stock are certain this happens at once, from the batch
 * that expires first. Otherwise the line waits for a pharmacist, who names the batches, and for a second person: a receipt is never lost and never refused.
 * A medicine that is or ever was controlled always waits for two people; the register names the second one as the person who approved.
 */
@Service
public class DepartmentSupplyService {
 /** What operations-core says. eventId is its outbox event. kind SUPPLY or RETURN; returnTo QUARANTINE or COUNT, for a return only. */
 public record Told(UUID eventId,String kind,String unitCode,String medicineCode,String medicineName,String unit,String quantity,String reference,String returnTo,UUID toldBy,String occurredAt){}
 public record Line(UUID batchId,String locationCode,String quantity){}
 /** The batches the medicine left, or came back to. Less than the department said, or none, needs a note. */
 public record Proposal(List<Line> lines,String note){}
 public record Decision(Boolean approve,String note){}
 static final String SUPPLY="SUPPLY",RETURN="RETURN",TO_SETTLE="TO_SETTLE",PROPOSED="PROPOSED",SETTLED="SETTLED",LIST_UNREAD="LIST_UNREAD";
 private static final Pattern UNIT=Pattern.compile("^[A-Z0-9_]{2,32}$");
 private static final Pattern PRODUCT=Pattern.compile("^[A-Z0-9_.-]{1,80}$");
 private static final int MOST_LINES=50;
 private final Db db;private final MedicineList medicines;private final SecondPersonService people;
 public DepartmentSupplyService(Db db,org.springframework.beans.factory.ObjectProvider<MedicineList> medicines,SecondPersonService people){this.db=db;this.people=people;this.medicines=medicines.getIfAvailable(()->MedicineList.NONE);}

 /** Settles itself: whole quantity from or to these places. Waits: why. */
 private record Found(String waits,List<Place> places){}
 private record Place(UUID batch,String product,String location,BigDecimal quantity){}
 private static Found waits(String why){return new Found(why,List.of());}

 private static String cut(String v,int max){
  if(v==null||v.isBlank())return null;
  String t=v.strip();return t.length()>max?t.substring(0,max):t;
 }
 /** One supply or return at a time in a hospital, so that two returns never count the same supply. */
 private void oneAtATime(Actor a){db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,13))::text","m13|department-supply|"+a.cell()+"|"+a.facility());}
 private static String marks(int n){return String.join(",",Collections.nCopies(n,"?"));}

 /**
  * One receipt or return, from operations-core alone. The same event again answers what is recorded; only a line that waits because the medicines list could
  * not be read is tried again (askAgain true says so). The same event with other contents is refused.
  */
 public Map<String,Object> told(Actor a,Told t){
  a.require(Perm.DEPARTMENT_SUPPLY);
  if(t==null||t.eventId()==null||!(SUPPLY.equals(t.kind())||RETURN.equals(t.kind()))||t.unitCode()==null||!UNIT.matcher(t.unitCode()).matches())throw new Violation("malformed_request");
  boolean back=RETURN.equals(t.kind());
  if(back!=(t.returnTo()!=null)||back&&!Set.of("QUARANTINE","COUNT").contains(t.returnTo()))throw new Violation("malformed_request");
  BigDecimal q=Domain.qty(t.quantity());
  String name=Domain.text(cut(t.medicineName(),240),1,240,"invalid_text"),code=cut(t.medicineCode(),160),unit=cut(t.unit(),40);
  String product=code==null?null:code.toUpperCase(Locale.ROOT);
  Instant at;
  try{at=Instant.parse(t.occurredAt());}catch(RuntimeException e){throw new Violation("malformed_request");}
  String hash=Db.sha(db.encode(t));
  List<MedicineCodes.Entry> list=medicines.entries(a); // read with no transaction open
  return db.scoped(a,()->{
   oneAtATime(a);
   boolean first=db.jdbc.update("INSERT INTO "+S+"department_supplies(supply_id,cell_id,facility_id,kind,unit_code,product_code,medicine_name,unit,quantity,reference,return_to,told_by,occurred_at,request_hash,state,wait_reason) "+
    "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'TO_SETTLE','NEW') ON CONFLICT DO NOTHING",t.eventId(),a.cell(),a.facility(),t.kind(),t.unitCode(),product,name,unit,q,cut(t.reference(),40),t.returnTo(),t.toldBy(),db.ts(at),hash)==1;
   Map<String,Object> row=db.one("SELECT state,wait_reason,request_hash FROM "+S+"department_supplies WHERE supply_id=? FOR UPDATE",t.eventId());
   if(!hash.equals(row.get("requestHash")))throw new Violation("idempotency_collision");
   if(!TO_SETTLE.equals(row.get("state"))||!first&&!LIST_UNREAD.equals(row.get("waitReason")))return answer(t.eventId(),(String)row.get("state"),(String)row.get("waitReason"));
   Found found=find(a,list,t,product,unit,q);
   if(found.waits()!=null){
    db.jdbc.update("UPDATE "+S+"department_supplies SET wait_reason=?,row_version=row_version+1 WHERE supply_id=?",found.waits(),t.eventId());
    if(first)db.audit(a,t.eventId(),"DEPARTMENT_SUPPLY",t.eventId(),"WAITS",null,TO_SETTLE,m("kind",t.kind(),"unitCode",t.unitCode(),"quantity",q.toPlainString(),"reason",found.waits()));
    return answer(t.eventId(),TO_SETTLE,found.waits());
   }
   db.jdbc.update("UPDATE "+S+"department_supplies SET state='SETTLED',wait_reason=NULL,settled_by=?,settled_at=?,settled_quantity=?,row_version=row_version+1 WHERE supply_id=?",a.id(),db.ts(db.now()),q,t.eventId());
   move(a,t.eventId(),back,found.places());
   db.audit(a,t.eventId(),"DEPARTMENT_SUPPLY",t.eventId(),"SETTLED",first?null:TO_SETTLE,SETTLED,m("kind",t.kind(),"unitCode",t.unitCode(),"quantity",q.toPlainString(),"automatic",true));
   return answer(t.eventId(),SETTLED,null);
  });
 }
 private static Map<String,Object> answer(UUID id,String state,String waits){return m("supplyId",id,"state",state,"waitReason",waits,"askAgain",TO_SETTLE.equals(state)&&LIST_UNREAD.equals(waits));}
 private void move(Actor a,UUID supply,boolean back,List<Place> places){
  for(Place p:places)db.jdbc.update("INSERT INTO "+S+"stock_ledger(entry_id,cell_id,facility_id,batch_id,location_code,entry_type,on_hand_delta,reserved_delta,department_supply_id,actor_id) VALUES (?,?,?,?,?,?,?,0,?,?)",
   UUID.randomUUID(),a.cell(),a.facility(),p.batch(),p.location(),back?"DEPT_RETURN":"DEPT_SUPPLY",back?p.quantity():p.quantity().negate(),supply,a.id());
 }

 /** The batches the line settles itself with, or why a pharmacist has to. */
 private Found find(Actor a,List<MedicineCodes.Entry> list,Told t,String product,String unit,BigDecimal q){
  boolean back=RETURN.equals(t.kind());
  if(product==null||!PRODUCT.matcher(product).matches())return waits("MEDICINE_UNKNOWN");
  // Without the list a controlled name cannot be recognised, so nothing settles itself.
  if(list==null)return waits(medicines.connected()?LIST_UNREAD:"MEDICINE_UNKNOWN");
  MedicineCodes.Match match=MedicineCodes.match(list,product);
  if(match.ambiguous())return waits("MEDICINE_UNKNOWN");
  if(back&&"COUNT".equals(t.returnTo()))return waits("TO_COUNT");
  List<Map<String,Object>> rows=back?outAtUnit(t.unitCode(),match.codes()):usable(t.unitCode(),match.codes());
  Set<String> units=new TreeSet<>();
  rows.forEach(r->units.add(((String)r.get("unit")).toLowerCase(Locale.ROOT)));
  // The unit the department counted in must be the unit of the batch: nothing is converted or guessed.
  String counted=unit!=null?unit.toLowerCase(Locale.ROOT):units.size()==1?units.iterator().next():null;
  if(!rows.isEmpty()&&(counted==null||!units.contains(counted)))return waits(controlled(a,list,Set.of(product))?"CONTROLLED":"UNIT_UNCLEAR");
  List<Place> places=new ArrayList<>();BigDecimal left=q;
  for(Map<String,Object> r:rows){
   if(left.signum()<=0)break;
   if(!((String)r.get("unit")).toLowerCase(Locale.ROOT).equals(counted))continue;
   BigDecimal take=left.min(new BigDecimal(r.get("available").toString()));
   places.add(new Place(Db.uuid(r.get("batchId")),(String)r.get("productCode"),back?quarantine():(String)r.get("locationCode"),take));
   left=left.subtract(take);
  }
  Set<String> products=new TreeSet<>(Set.of(product));
  places.forEach(p->products.add(p.product()));
  // Writes the codes down in this transaction: the database settles nothing by itself without them.
  if(controlled(a,list,products))return waits("CONTROLLED");
  return left.signum()>0?waits(back?"BATCH_NOT_KNOWN":"NOT_ENOUGH"):new Found(null,places);
 }
 private boolean controlled(Actor a,List<MedicineCodes.Entry> list,Set<String> products){
  try{people.neverControlled(a,list,products,"controlled");return false;}catch(Violation v){return true;}
 }
 /** What may be given now: in use, in date, free, in no quarantine place. The place named after the department first (its own cupboard), then as the counter takes it. */
 private List<Map<String,Object>> usable(String unitCode,List<String> codes){
  List<Object> args=new ArrayList<>(codes);args.add(db.today());args.add(unitCode);
  return db.rows("SELECT s.batch_id,s.location_code,b.product_code,b.unit,(s.on_hand-s.reserved) AS available FROM "+S+"stock_balances s JOIN "+S+"batches b ON b.cell_id=s.cell_id AND b.facility_id=s.facility_id AND b.batch_id=s.batch_id "+
   "WHERE b.product_code IN ("+marks(codes.size())+") AND b.status='ACTIVE' AND b.expiry_date>? AND s.on_hand>s.reserved AND NOT "+S+"is_quarantine_place(s.cell_id,s.facility_id,s.location_code) "+
   "ORDER BY (s.location_code=?) DESC,b.use_first DESC,b.expiry_date,b.batch_id,s.location_code FOR UPDATE OF s",args.toArray());
 }
 /** What this department still has of each batch: supplied to it, less what came back. The latest supply first, because that is what is left on a shelf. */
 private List<Map<String,Object>> outAtUnit(String unitCode,List<String> codes){
  List<Object> args=new ArrayList<>();args.add(unitCode);args.addAll(codes);
  return db.rows("SELECT l.batch_id,b.product_code,b.unit,-sum(l.on_hand_delta) AS available FROM "+S+"stock_ledger l JOIN "+S+"department_supplies d ON d.cell_id=l.cell_id AND d.facility_id=l.facility_id AND d.supply_id=l.department_supply_id "+
   "JOIN "+S+"batches b ON b.cell_id=l.cell_id AND b.facility_id=l.facility_id AND b.batch_id=l.batch_id WHERE d.unit_code=? AND b.product_code IN ("+marks(codes.size())+") "+
   "GROUP BY l.batch_id,b.product_code,b.unit HAVING sum(l.on_hand_delta)<0 ORDER BY max(l.created_at) FILTER (WHERE l.entry_type='DEPT_SUPPLY') DESC,l.batch_id",args.toArray());
 }
 /** The hospital's first quarantine place (setting QUARANTINE_PLACES), as for a medicine a patient brings back. */
 private String quarantine(){return places().getFirst();}
 private List<String> places(){
  var found=db.rows("SELECT body FROM "+S+"governed_config_versions WHERE kind=? AND config_key=? AND status='ACTIVE'",DispenseService.DISPENSING_KIND,StockService.QUARANTINE_PLACES);
  return found.size()==1&&db.map(found.getFirst().get("body")).get("codes") instanceof List<?> l&&!l.isEmpty()?l.stream().map(String::valueOf).toList():List.of("QUARANTINE");
 }

 private static final String COLS="SELECT supply_id,kind,unit_code,product_code,medicine_name,unit,quantity,reference,return_to,occurred_at,state,wait_reason,proposal,note,proposed_by,proposed_at,settled_by,settled_at,settled_quantity,(state='SETTLED' AND proposed_by IS NULL) AS automatic FROM "+S+"department_supplies ";
 /** Every line that waits, the oldest first, then the 200 latest settled ones with their batches. */
 public Map<String,Object> list(Actor a){
  boolean all=people.readsAll(a,SecondPersonService.STOCK,Perm.READ);
  return db.scoped(a,()->{
   Map<String,Object> out=m("waiting",db.whole(COLS+"WHERE state<>'SETTLED' ORDER BY occurred_at,supply_id"),"quarantinePlaces",places());
   if(!all)return out;
   out.put("settled",db.rows(COLS+"WHERE state='SETTLED' ORDER BY settled_at DESC,supply_id LIMIT 200"));
   return out;
  });
 }

 /** The pharmacist names the batches and places. Nothing moves before the second step. */
 public Reply propose(Actor a,UUID key,UUID id,Proposal b){
  a.require(Perm.STOCK_PROPOSE);
  if(b.lines()==null||b.lines().size()>MOST_LINES)throw new Violation("malformed_request");
  String note=b.note()==null||b.note().isBlank()?null:Domain.text(b.note().strip(),5,400,"invalid_text");
  // The same batch and place written twice is one line.
  Map<List<Object>,BigDecimal> sum=new LinkedHashMap<>();
  for(Line l:b.lines()){
   if(l==null||l.batchId()==null)throw new Violation("malformed_request");
   sum.merge(List.of(l.batchId(),Domain.code(l.locationCode(),"invalid_code")),Domain.qty(l.quantity()),BigDecimal::add);
  }
  List<MedicineCodes.Entry> list=medicines.entries(a); // read with no transaction open
  return db.command(a,key,"department_supply.propose",List.of(id,b),()->{
   Map<String,Object> d=db.one("SELECT kind,return_to,quantity,state,product_code FROM "+S+"department_supplies WHERE supply_id=? FOR UPDATE",id);
   if(!TO_SETTLE.equals(d.get("state")))throw new Violation("invalid_transition");
   BigDecimal said=new BigDecimal(d.get("quantity").toString()),total=sum.values().stream().reduce(BigDecimal.ZERO,BigDecimal::add);
   if(total.compareTo(said)>0)throw new Violation("more_than_department_said",List.of(said.toPlainString()));
   if(total.compareTo(said)<0&&note==null)throw new Violation("reason_required");
   ownMedicine(list,(String)d.get("productCode"),sum.keySet().stream().map(k->(UUID)k.get(0)).distinct().toList());
   List<Map<String,Object>> lines=new ArrayList<>();
   sum.forEach((place,q)->lines.add(m("batchId",place.get(0).toString(),"locationCode",place.get(1),"quantity",q.toPlainString())));
   lines.forEach(l->checkPlace(RETURN.equals(d.get("kind")),(String)d.get("returnTo"),Db.uuid(l.get("batchId")),(String)l.get("locationCode"),new BigDecimal((String)l.get("quantity"))));
   db.jdbc.update("UPDATE "+S+"department_supplies SET state='PROPOSED',proposal=?::jsonb,note=?,proposed_by=?,proposed_at=?,row_version=row_version+1 WHERE supply_id=?",db.encode(lines),note,a.id(),db.ts(db.now()),id);
   db.audit(a,key,"DEPARTMENT_SUPPLY",id,"PROPOSED",TO_SETTLE,PROPOSED,m("quantity",total.toPlainString()));
   return new Reply(200,m("supplyId",id,"state",PROPOSED));
  });
 }
 /**
  * The batches are batches of the medicine the department wrote, under any of its codes. Where neither the medicines list nor the stock knows that medicine,
  * the pharmacist says which one it is, and a second person always agrees.
  */
 private void ownMedicine(List<MedicineCodes.Entry> list,String product,List<UUID> batches){
  if(product==null||batches.isEmpty())return;
  if(list==null&&medicines.connected())throw new Violation("medicines_list_unavailable");
  MedicineCodes.Match own=MedicineCodes.match(list,product);
  if(own.ambiguous())return;
  if(MedicineCodes.named(list,product)==null&&db.rows("SELECT 1 FROM "+S+"batches WHERE product_code IN ("+marks(own.codes().size())+") LIMIT 1",own.codes().toArray()).isEmpty())return;
  for(UUID id:batches){
   Map<String,Object> b=db.one("SELECT product_code,batch_no FROM "+S+"batches WHERE batch_id=?",id);
   if(!own.codes().contains(b.get("productCode"))&&!MedicineCodes.match(list,(String)b.get("productCode")).codes().contains(product))throw new Violation("batch_of_another_medicine",List.of(String.valueOf(b.get("batchNo"))));
  }
 }
 /** Enough free stock for what left; the right place for what came back. Asked at both steps, because the stock moves in between. */
 private void checkPlace(boolean back,String returnTo,UUID batch,String location,BigDecimal q){
  Map<String,Object> b=db.one("SELECT (status='ACTIVE' AND expiry_date>?) AS usable FROM "+S+"batches WHERE batch_id=? FOR SHARE",db.today(),batch);
  boolean apart=places().contains(location);
  if(back){
   if(!apart&&("QUARANTINE".equals(returnTo)||!Boolean.TRUE.equals(b.get("usable"))))throw new Violation("quarantine_place_required",places());
   return;
  }
  if(apart)throw new Violation("not_from_quarantine");
  var bal=db.rows("SELECT (on_hand-reserved) AS free FROM "+S+"stock_balances WHERE batch_id=? AND location_code=? FOR UPDATE",batch,location);
  if(bal.isEmpty()||new BigDecimal(bal.getFirst().get("free").toString()).compareTo(q)<0)throw new Violation("insufficient_unreserved_stock");
 }

 /** Another person agrees, and the stock moves; or refuses, and the line waits again. The same person only where the hospital says so, and never for a controlled medicine. */
 public Reply decide(Actor a,UUID key,UUID id,Decision b){
  people.mayDecide(a,SecondPersonService.STOCK,Perm.STOCK_APPROVE);
  if(b.approve()==null)throw new Violation("malformed_request");
  String why=b.note()==null||b.note().isBlank()?null:Domain.text(b.note().strip(),3,400,"invalid_text");
  if(!b.approve()&&why==null)throw new Violation("reason_required");
  var ask=people.ask(a,SecondPersonService.STOCK);
  return db.command(a,key,"department_supply.decide",List.of(id,b),()->{
   oneAtATime(a);
   Map<String,Object> d=db.one("SELECT kind,return_to,quantity,state,product_code,proposal,proposed_by FROM "+S+"department_supplies WHERE supply_id=? FOR UPDATE",id);
   if(!PROPOSED.equals(d.get("state")))throw new Violation("invalid_transition");
   if(!b.approve()){
    db.jdbc.update("UPDATE "+S+"department_supplies SET state='TO_SETTLE',proposal=NULL,note=NULL,proposed_by=NULL,proposed_at=NULL,row_version=row_version+1 WHERE supply_id=?",id);
    db.audit(a,key,"DEPARTMENT_SUPPLY",id,"REFUSED",PROPOSED,TO_SETTLE,m("note",why));
    return new Reply(200,m("supplyId",id,"state",TO_SETTLE));
   }
   boolean back=RETURN.equals(d.get("kind"));
   List<Place> places=new ArrayList<>();
   for(Object o:(List<?>)d.get("proposal")){Map<String,Object> l=db.map(o);places.add(new Place(Db.uuid(l.get("batchId")),null,(String)l.get("locationCode"),new BigDecimal((String)l.get("quantity"))));}
   // No batch named: nothing says which medicine it was, so nobody closes it alone.
   if(places.isEmpty()&&a.id().equals(Db.uuid(d.get("proposedBy"))))throw new Violation("approver_must_be_independent");
   boolean both=people.check(a,ask,d.get("proposedBy"),"approver_must_be_independent",()->places.stream().map(Place::batch).toList());
   if(both){
    // The medicine the department wrote counts too: unknown, or controlled, it needs somebody else whatever batch was named.
    String product=(String)d.get("productCode");
    if(product==null||!PRODUCT.matcher(product).matches())throw new Violation("approver_must_be_independent");
    people.neverControlled(a,ask.list(),Set.of(product),"controlled_needs_two_people");
   }
   places.forEach(p->checkPlace(back,(String)d.get("returnTo"),p.batch(),p.location(),p.quantity()));
   BigDecimal total=places.stream().map(Place::quantity).reduce(BigDecimal.ZERO,BigDecimal::add);
   db.jdbc.update("UPDATE "+S+"department_supplies SET state='SETTLED',settled_by=?,settled_at=?,settled_quantity=?,row_version=row_version+1 WHERE supply_id=?",a.id(),db.ts(db.now()),total,id);
   move(a,id,back,places);
   db.audit(a,key,"DEPARTMENT_SUPPLY",id,"SETTLED",PROPOSED,SETTLED,SecondPersonService.alone(both,m("quantity",total.toPlainString())));
   return new Reply(200,m("supplyId",id,"state",SETTLED,"settledQuantity",total.toPlainString()));
  });
 }
}
