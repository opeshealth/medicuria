package org.medicuria.pharmacy;

import static org.medicuria.pharmacy.Db.S;
import static org.medicuria.pharmacy.Db.m;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/**
 * How a prescription ends when it does not end at the counter: not supplied, or given to the wrong person; the doses a ward takes from its own stock;
 * and the controlled medicines register with its balances. Every record here is added only (V570).
 */
@Service
public class SupplyService {
 public record NotSupplied(String reasonCode,String note){}
 public record GivenInError(String reason,String receivedBy){}
 public record WardUse(UUID doseRef,UUID orderRef,String locationCode,String quantity){}
 /** Setting of kind DISPENSING, body {"codes":[...]}. */
 public static final String NOT_SUPPLIED_REASONS="NOT_SUPPLIED_REASONS";
 static final List<String> DEFAULT_REASONS=List.of("BOUGHT_OUTSIDE","NO_MONEY","PATIENT_REFUSED","OUT_OF_STOCK","NOT_COLLECTED");
 private static final int MAX_REGISTER_DAYS=366;
 private final Db db;
 private final DispenseService dispenses;
 private final MedicineList medicines;
 public SupplyService(Db db,DispenseService dispenses,org.springframework.beans.factory.ObjectProvider<MedicineList> medicines){
  this.db=db;this.dispenses=dispenses;this.medicines=medicines.getIfAvailable(()->MedicineList.NONE);
 }

 /** The reasons a person can choose, in the hospital's order. */
 public List<String> reasons(Actor a){a.require(Perm.READ);return db.scoped(a,this::reasonCodes);}
 /** The reasons for not supplying: the hospital's list, or the shipped default. */
 private List<String> reasonCodes(){
  var found=db.rows("SELECT body FROM "+S+"governed_config_versions WHERE kind=? AND config_key=? AND status='ACTIVE'",DispenseService.DISPENSING_KIND,NOT_SUPPLIED_REASONS);
  return found.size()==1&&db.map(found.getFirst().get("body")).get("codes") instanceof List<?> l&&!l.isEmpty()?l.stream().map(String::valueOf).toList():DEFAULT_REASONS;
 }

 /**
  * The patient does not take the medicine, or not the rest of it: the prescription leaves the waiting list and the doctor reads why. Nothing is closed for
  * good: a new reservation, or a new version of the prescription, puts it back. What is still reserved is released first, so no stock stays held.
  */
 public Reply notSupplied(Actor a,UUID key,UUID order,NotSupplied b){
  a.require(Perm.DISPENSE);
  String reason=Domain.code(b.reasonCode(),"invalid_code");
  String note=b.note()==null||b.note().isBlank()?null:Domain.text(b.note(),3,400,"invalid_text").strip();
  return db.command(a,key,"order.not_supplied",List.of(order,b),()->{
   Map<String,Object> o=db.one("SELECT o.order_version,o.patient_ref,o.quantity,o.status,"+DispenseService.SUPPLIED+" AS supplied FROM "+S+"order_feed o WHERE o.order_ref=? FOR UPDATE",order);
   if(!"ACTIVE".equals(o.get("status")))throw new Violation("order_not_active");
   if(!reasonCodes().contains(reason))throw new Violation("invalid_code");
   if(!db.rows("SELECT 1 FROM "+S+"dispenses WHERE order_ref=? AND status IN ('RESERVED','RELEASE_REQUESTED','PREPARED','CONSUME_PENDING','AUTHORIZED','DENIED') LIMIT 1",order).isEmpty())throw new Violation("reservation_open");
   BigDecimal rest=new BigDecimal(o.get("quantity").toString()).subtract(new BigDecimal(o.get("supplied").toString()));
   if(rest.signum()<=0)throw new Violation("already_supplied");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"not_supplied_records(record_id,cell_id,facility_id,order_ref,order_version,patient_ref,reason_code,note,quantity,recorded_by) VALUES (?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),order,o.get("orderVersion"),Db.uuid(o.get("patientRef")),reason,note,rest,a.id());
   db.audit(a,key,"ORDER_FEED",order,"NOT_SUPPLIED",null,"NOT_SUPPLIED",m("reasonCode",reason,"quantity",rest.toPlainString()));
   return new Reply(201,m("recordId",id,"orderRef",order,"reasonCode",reason,"quantity",rest.toPlainString()));
  });
 }

 /**
  * The medicine reached the wrong person. The hand-over stays as it was written; this record is added to it. The quantity belongs to the right patient again,
  * the doctor reads it on the prescription, and the cashier's list of bills to correct takes it up. No stock comes back: that is a return, if it happens.
  */
 public Reply givenInError(Actor a,UUID key,UUID id,GivenInError b){
  a.require(Perm.DISPENSE);DispenseService.pharmacistOnly(a);
  String reason=Domain.text(b.reason(),3,1000,"invalid_text").strip(),receiver=Domain.text(b.receivedBy(),2,200,"invalid_text").strip();
  Reply reply=db.command(a,key,"dispense.given_in_error",List.of(id,b),()->{
   UUID order=Db.uuid(db.one("SELECT order_ref FROM "+S+"dispenses WHERE dispense_id=?",id).get("orderRef"));
   db.one("SELECT order_ref FROM "+S+"order_feed WHERE order_ref=? FOR UPDATE",order);
   Map<String,Object> d=db.one("SELECT status,patient_ref,quantity,given_in_error_at FROM "+S+"dispenses WHERE dispense_id=? FOR UPDATE",id);
   String status=(String)d.get("status");
   if(!Set.of("HANDED_OVER","RECONCILED").contains(status))throw new Violation("not_handed_over");
   if(d.get("givenInErrorAt")!=null)throw new Violation("already_recorded");
   db.jdbc.update("INSERT INTO "+S+"given_in_error_records(cell_id,facility_id,dispense_id,order_ref,patient_ref,quantity,reason,received_by,recorded_by) VALUES (?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),id,order,Db.uuid(d.get("patientRef")),new BigDecimal(d.get("quantity").toString()),reason,receiver,a.id());
   db.jdbc.update("UPDATE "+S+"dispenses SET given_in_error_at=?,row_version=row_version+1 WHERE dispense_id=?",db.ts(db.now()),id);
   dispenses.settleSupplied(order);
   db.audit(a,key,"DISPENSE",id,"GIVEN_IN_ERROR",status,status,m("reason",reason));
   return new Reply(201,m("dispenseId",id,"orderRef",order,"givenInError",true));
  });
  Map<String,Object> out=new LinkedHashMap<>(db.map(reply.body()));
  out.put("m08Told",dispenses.givenInErrorAtM08(a,key,id));
  return new Reply(reply.status(),out);
 }

 // ------------------------------------------------------------------- ward stock and the night cupboard
 private static String marks(int n){return String.join(",",Collections.nCopies(n,"?"));}
 /**
  * Places that hold usable stock of these medicines: active, not expired, not reserved, not in quarantine. First the batches marked for first use,
  * then the earliest expiry date. With a location the balances are locked.
  */
 private List<Map<String,Object>> places(UUID order,List<String> codes,String location){
  List<Object> args=new ArrayList<>(List.of(order));args.addAll(codes);args.add(db.today());
  if(location!=null)args.add(location);
  return db.rows("SELECT s.batch_id,s.location_code,x.batch_no,x.expiry_date,x.unit,(s.on_hand-s.reserved) AS available FROM "+S+"order_feed o JOIN "+S+"batches x ON x.cell_id=o.cell_id AND x.facility_id=o.facility_id AND x.unit=o.unit "+
   "JOIN "+S+"stock_balances s ON s.cell_id=x.cell_id AND s.facility_id=x.facility_id AND s.batch_id=x.batch_id WHERE o.order_ref=? AND x.product_code IN ("+marks(codes.size())+") AND x.status='ACTIVE' AND x.expiry_date>? AND s.on_hand>s.reserved AND NOT "+S+"is_quarantine_place(s.cell_id,s.facility_id,s.location_code)"+
   (location==null?"":" AND s.location_code=?")+" ORDER BY s.location_code,x.use_first DESC,x.expiry_date,x.batch_id"+(location==null?"":" FOR UPDATE OF s"),args.toArray());
 }
 /** Every product code that names the ordered medicine. */
 private List<String> codesOf(Actor a,UUID order){
  String product=(String)db.scoped(a,()->db.one("SELECT product_code FROM "+S+"order_feed WHERE order_ref=?",order)).get("productCode");
  return MedicineCodes.match(medicines.entries(a),product).codes();
 }
 /** The hospital's rule, or a name on the fixed controlled list. byName: read before the transaction opens. */
 private boolean controlled(List<String> codes,Set<String> byName){
  return codes.stream().anyMatch(byName::contains)||!db.rows("SELECT 1 FROM "+S+"governed_config_versions WHERE kind='PRODUCT_CONTROL' AND status='ACTIVE' AND body->>'controlled'='true' AND config_key IN ("+marks(codes.size())+") LIMIT 1",codes.toArray()).isEmpty();
 }
 /** Where the prescribed medicine is in stock, for the nurse who takes a dose without the pharmacy: place and quantity, no price and no patient. */
 public Map<String,Object> wardStock(Actor a,UUID order){
  dispenses.requireOrderRead(a,order);
  List<String> codes=codesOf(a,order);
  Set<String> byName=MedicineCodes.controlledByName(medicines.entries(a));
  return db.scoped(a,()->{
   Map<String,BigDecimal> sum=new TreeMap<>();
   for(Map<String,Object> r:places(order,codes,null))sum.merge((String)r.get("locationCode"),new BigDecimal(r.get("available").toString()),BigDecimal::add);
   return m("orderRef",order,"unit",db.one("SELECT unit FROM "+S+"order_feed WHERE order_ref=?",order).get("unit"),"controlled",controlled(codes,byName),
    "places",sum.entrySet().stream().map(e->m("locationCode",e.getKey(),"available",e.getValue().toPlainString())).toList());
  });
 }
 /** One dose taken from a ward's stock lowers that place, from the batch that expires first. One line for each dose. A controlled medicine goes through the pharmacy, with its witness. */
 public Reply useWardStock(Actor a,UUID key,WardUse b){
  if(b.doseRef()==null||b.orderRef()==null)throw new Violation("malformed_request");
  String location=Domain.code(b.locationCode(),"invalid_code");
  BigDecimal q=Domain.qty(b.quantity());
  dispenses.requireOrderRead(a,b.orderRef());
  List<String> codes=codesOf(a,b.orderRef());
  List<MedicineCodes.Entry> list=medicines.entries(a);
  // Without the list a controlled name cannot be recognised, so nothing leaves a ward's stock unseen.
  if(list==null&&medicines.connected())throw new Violation("medicines_list_unavailable");
  Set<String> byName=MedicineCodes.controlledByName(list);
  return db.command(a,key,"ward_stock.use",b,()->{
   if(controlled(codes,byName))throw new Violation("controlled_through_pharmacy");
   if(!db.rows("SELECT 1 FROM "+S+"ward_stock_uses WHERE dose_ref=?",b.doseRef()).isEmpty())throw new Violation("already_recorded");
   List<Map<String,Object>> found=places(b.orderRef(),codes,location);
   Map<String,Object> batch=found.stream().filter(r->new BigDecimal(r.get("available").toString()).compareTo(q)>=0).findFirst().orElseThrow(()->new Violation("no_eligible_stock"));
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"ward_stock_uses(use_id,cell_id,facility_id,dose_ref,order_ref,patient_ref,batch_id,location_code,quantity,unit,taken_by) SELECT ?,o.cell_id,o.facility_id,?,o.order_ref,o.patient_ref,?,?,?,o.unit,? FROM "+S+"order_feed o WHERE o.order_ref=?",
    id,b.doseRef(),Db.uuid(batch.get("batchId")),location,q,a.id(),b.orderRef());
   db.jdbc.update("INSERT INTO "+S+"stock_ledger(entry_id,cell_id,facility_id,batch_id,location_code,entry_type,on_hand_delta,reserved_delta,ward_use_id,actor_id) VALUES (?,?,?,?,?,'WARD_USE',?,0,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),Db.uuid(batch.get("batchId")),location,q.negate(),id,a.id());
   db.audit(a,key,"WARD_STOCK",id,"TAKEN",null,"TAKEN",m("orderRef",b.orderRef().toString(),"doseRef",b.doseRef().toString(),"location",location));
   return new Reply(201,m("useId",id,"locationCode",location,"batchNo",batch.get("batchNo"),"quantity",q.toPlainString(),"unit",batch.get("unit")));
  });
 }

 // ------------------------------------------------------------------- the controlled medicines register
 /**
  * The register between two dates of the hospital (both included): for each controlled medicine and unit the opening balance, every line with the balance after
  * it, and the closing balance. The balances come from the stock ledger, so they are the same as on the stock page.
  */
 public Map<String,Object> register(Actor a,String fromDate,String toDate){
  a.require(Perm.READ);
  LocalDate from,to;
  try{from=LocalDate.parse(fromDate);to=LocalDate.parse(toDate);}catch(RuntimeException e){throw new Violation("invalid_period");}
  if(to.isBefore(from)||ChronoUnit.DAYS.between(from,to)>=MAX_REGISTER_DAYS)throw new Violation("invalid_period");
  ZoneId zone=db.zones.read(a.cell(),a.facility()).orElseThrow(()->new Violation("facility_zone_not_configured"));
  Instant start=from.atStartOfDay(zone).toInstant(),end=to.plusDays(1).atStartOfDay(zone).toInstant();
  List<MedicineCodes.Entry> list=medicines.entries(a);
  return db.scoped(a,()->{
   // Two rules of one medicine (its entry and its product code) are one page of the register.
   Map<String,String> pageOf=new LinkedHashMap<>();
   for(Map<String,Object> c:db.rows("SELECT config_key FROM "+S+"governed_config_versions WHERE kind='PRODUCT_CONTROL' AND status='ACTIVE' AND body->>'controlled'='true' ORDER BY config_key")){
    String own=(String)c.get("configKey");
    if(!pageOf.containsKey(own))for(String code:MedicineCodes.match(list,own).codes())pageOf.putIfAbsent(code,own);
   }
   // A medicine whose name is on the fixed list has its page too, also while an old rule still says "not controlled".
   for(String own:MedicineCodes.controlledByName(list))
    if(MedicineCodes.isEntryId(own)&&!pageOf.containsKey(own))for(String code:MedicineCodes.match(list,own).codes())pageOf.putIfAbsent(code,own);
   Map<String,Map<String,Object>> pages=new LinkedHashMap<>();
   if(!pageOf.isEmpty()){
    List<String> codes=List.copyOf(pageOf.keySet());
    List<Object> before=new ArrayList<>(List.of(db.ts(start)));before.addAll(codes);
    for(Map<String,Object> r:db.rows("SELECT b.product_code,b.unit,coalesce(sum(l.on_hand_delta) FILTER (WHERE l.created_at<?),0) AS opening FROM "+S+"batches b LEFT JOIN "+S+"stock_ledger l ON l.cell_id=b.cell_id AND l.facility_id=b.facility_id AND l.batch_id=b.batch_id WHERE b.product_code IN ("+marks(codes.size())+") GROUP BY b.product_code,b.unit ORDER BY b.product_code,b.unit",before.toArray())){
     Map<String,Object> page=page(pages,pageOf.get((String)r.get("productCode")),(String)r.get("unit"));
     page.put("opening",new BigDecimal(page.get("opening").toString()).add(new BigDecimal(r.get("opening").toString())).toPlainString());
    }
    List<Object> args=new ArrayList<>(codes);args.add(db.ts(start));args.add(db.ts(end));
    // Moves between two stores of the pharmacy do not change what the hospital holds, so they are not lines of the register.
    List<Map<String,Object>> lines=dispenses.disclosed(a,"CONTROLLED_REGISTER",db.whole("SELECT b.product_code,b.unit,b.batch_no,l.entry_type,l.on_hand_delta AS change,l.location_code,l.actor_id,l.created_at AS at,coalesce(h.witness_id,r.witness_id) AS witness_id,coalesce(r.decided_by,CASE WHEN y.proposed_by IS NOT NULL THEN y.settled_by END) AS decided_by,"+
     "coalesce(r.proposed_by,y.proposed_by) AS proposed_by,coalesce(r.source_ref,NULLIF(concat_ws(' ',y.unit_code,y.reference),'')) AS source_ref,r.reason_code,h.recipient_ref,h.recipient_name,d.dispense_id,d.given_in_error_at,o.patient_ref,o.patient_label FROM "+S+"stock_ledger l "+
     "JOIN "+S+"batches b ON b.cell_id=l.cell_id AND b.facility_id=l.facility_id AND b.batch_id=l.batch_id "+
     "LEFT JOIN "+S+"dispenses d ON d.cell_id=l.cell_id AND d.facility_id=l.facility_id AND d.dispense_id=l.dispense_id "+
     "LEFT JOIN "+S+"handovers h ON h.cell_id=l.cell_id AND h.facility_id=l.facility_id AND h.dispense_id=l.dispense_id "+
     "LEFT JOIN "+S+"movement_requests r ON r.cell_id=l.cell_id AND r.facility_id=l.facility_id AND r.movement_id=l.movement_id "+
     "LEFT JOIN "+S+"department_supplies y ON y.cell_id=l.cell_id AND y.facility_id=l.facility_id AND y.supply_id=l.department_supply_id "+
     "LEFT JOIN "+S+"order_feed o ON o.cell_id=d.cell_id AND o.facility_id=d.facility_id AND o.order_ref=d.order_ref "+
     "WHERE b.product_code IN ("+marks(codes.size())+") AND l.on_hand_delta<>0 AND l.entry_type NOT IN ('TRANSFER_OUT','TRANSFER_IN') AND l.created_at>=? AND l.created_at<? ORDER BY l.created_at,l.entry_id",args.toArray()));
    for(Map<String,Object> l:lines){
     Map<String,Object> page=page(pages,pageOf.get((String)l.get("productCode")),(String)l.get("unit"));
     BigDecimal balance=new BigDecimal((page.get("closing")==null?page.get("opening"):page.get("closing")).toString()).add(new BigDecimal(l.get("change").toString()));
     l.put("balance",balance.toPlainString());page.put("closing",balance.toPlainString());
     linesOf(page).add(l);
    }
   }
   for(Map<String,Object> p:pages.values())if(p.get("closing")==null)p.put("closing",p.get("opening"));
   return m("from",from.toString(),"to",to.toString(),"zone",zone.getId(),"medicines",List.copyOf(pages.values()));
  });
 }
 private static Map<String,Object> page(Map<String,Map<String,Object>> pages,String product,String unit){
  return pages.computeIfAbsent(product+"|"+unit,k->m("productCode",product,"unit",unit,"opening","0","closing",null,"lines",new ArrayList<Map<String,Object>>()));
 }
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> linesOf(Map<String,Object> page){return (List<Map<String,Object>>)page.get("lines");}
}
