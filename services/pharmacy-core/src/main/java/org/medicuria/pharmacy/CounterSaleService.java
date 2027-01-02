package org.medicuria.pharmacy;

import static org.medicuria.pharmacy.Db.S;
import static org.medicuria.pharmacy.Db.m;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.medicuria.pharmacy.CounterSaleBilling.Bill;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;
import org.medicuria.pharmacy.MedicineCodes.Entry;

/**
 * Sale without a prescription (owner, 2 January 2027): a person who is not a patient here buys a medicine at the counter of the pharmacy. The pharmacy
 * writes the sale, billing makes the bill, the cashier takes the money, the pharmacy hands the medicine over and only then does the stock go down.
 *
 * Only a medicine marked "sold without a prescription" is sold, and never one that is or ever was controlled. Who sells, who marks, whether a mark has a second
 * person, whether the payment comes first, the most of one medicine, whether a name is needed and when an unpaid sale ends are settings of the hospital;
 * the database reads them itself and stamps them on the rows (V1586).
 *
 * Billing is never called inside a transaction. A sale is saved first and then told to billing with its own id as the key; an answer that was lost is
 * repaired when the button is pressed again or the sale is read, and never makes a second bill. No amount is stored here.
 *
 * What a customer brings back after the hand-over goes to a quarantine place, never to the shelf, and the cashier gives the money back.
 */
@Service
public class CounterSaleService {
 /** unit: needed only for a medicine the pharmacy keeps in more than one unit. quantity: a whole number. */
 public record NewLine(String productCode,String quantity,String unit){}
 public record NewSale(String customerName,String customerPhone,List<NewLine> lines){}
 public record Cancel(String reason){}
 public record ReturnLine(Integer lineNo,String quantity){}
 public record Return(List<ReturnLine> lines,String reason){}
 public record Search(String q,String state,String day,Integer page){}
 public record Mark(Boolean sold,String reason){}
 public record MarkDecision(Boolean approve,String note){}

 /** Settings of kind DISPENSING. */
 public static final String ON="COUNTER_SALE_ON",SELLERS="COUNTER_SALE_SELLERS",MARKERS="COUNTER_SALE_MARKERS",MARK_SECOND_PERSON="COUNTER_SALE_MARK_SECOND_PERSON",
  PAY_FIRST="COUNTER_SALE_PAY_FIRST",NAME_REQUIRED="COUNTER_SALE_NAME_REQUIRED",MAX_QUANTITY="COUNTER_SALE_MAX_QUANTITY",EXPIRY_HOURS="COUNTER_SALE_EXPIRY_HOURS",
  RETURNS_ON="COUNTER_SALE_RETURNS_ON",RETURN_DAYS="COUNTER_SALE_RETURN_DAYS",RETURNERS="COUNTER_SALE_RETURNERS";
 private static final int QUANTITY_SHIPPED=10,QUANTITY_MOST=1000,HOURS_SHIPPED=24,HOURS_MOST=720,DAYS_SHIPPED=7,DAYS_MOST=365;
 private static final int MAX_LINES=50,PAGE=25,FOUND=50,OVERDUE_AT_ONCE=5,CODES=100,WORDS=8;
 private static final String WAITING="WAITING_PAYMENT",READY="PAID_READY",DONE="HANDED_OVER",CANCELLED="CANCELLED",EXPIRED="EXPIRED";
 private static final Set<String> STATES=Set.of(WAITING,READY,DONE,CANCELLED,EXPIRED);
 /** Reasons the service writes itself; a person reads them on the sale and on the cancelled bill. */
 private static final String EXPIRY_REASON="Not paid in time / Non payé à temps",BILL_GONE="Bill cancelled at billing / Facture annulée à la facturation",
  BILL_REFUSED="No bill could be made / La facture n’a pas pu être établie";

 /** Whether the value of one of these settings is one the service can use; any other setting passes. */
 static boolean settingFits(String key,Map<String,Object> body){
  return switch(key){
   case SELLERS,MARKERS->Jobs.pick(body.get("codes"));
   // Nobody picked: the jobs that sell.
   case RETURNERS->body.get("codes") instanceof List<?> l&&(l.isEmpty()||Jobs.pick(l));
   case RETURN_DAYS->body.get("count") instanceof Integer n&&n>=1&&n<=DAYS_MOST;
   case MAX_QUANTITY->body.get("count") instanceof Integer n&&n>=1&&n<=QUANTITY_MOST;
   case EXPIRY_HOURS->body.get("count") instanceof Integer n&&n>=1&&n<=HOURS_MOST;
   default->true;
  };
 }

 private final Db db;private final MedicineList medicines;private final SecondPersonService people;private final CounterSaleBilling billing;
 public CounterSaleService(Db db,ObjectProvider<MedicineList> medicines,SecondPersonService people,ObjectProvider<CounterSaleBilling> billing){
  this.db=db;this.people=people;this.medicines=medicines.getIfAvailable(()->MedicineList.NONE);this.billing=billing.getIfAvailable(()->CounterSaleBilling.NONE);
 }

 // ---------------------------------------------------------------- settings and jobs, inside the scope
 private Object setting(String key,String field){
  var found=db.rows("SELECT "+S+"dispensing_setting(NULLIF(current_setting('medicuria.cell',true),'')::uuid,NULLIF(current_setting('medicuria.facility',true),'')::uuid,?) AS body",key);
  return found.getFirst().get("body") instanceof Map<?,?> body?body.get(field):null;
 }
 private boolean yes(String key,boolean shipped){return setting(key,"required") instanceof Boolean b?b:shipped;}
 private int number(String key,int shipped){return setting(key,"count") instanceof Integer n?n:shipped;}
 private boolean on(){return yes(ON,true);}
 /** The picked job under which this person sells (SELLERS), marks (MARKERS) or takes a return (RETURNERS), as the database reads the pick; null when the hospital picked none of theirs. */
 private String jobAs(Actor a,String who){
  Set<String> held=a.jobCodes();
  for(String job:db.jdbc.queryForObject("SELECT "+S+"counter_sale_jobs(?,?,?)",String.class,a.cell(),a.facility(),who).split(","))if(held.contains(job))return job;
  return null;
 }
 private String mustHold(Actor a,String who){
  String job=jobAs(a,who);
  if(job==null)throw new Violation("permission_denied");
  return job;
 }
 private void mayRead(Actor a){
  if(!a.grants().contains(Perm.READ)&&jobAs(a,"SELLERS")==null&&jobAs(a,"RETURNERS")==null&&jobAs(a,"MARKERS")==null)throw new Violation("permission_denied");
 }
 /** One sale, hand-over or mark at a time in a hospital: two people never sell the same last box. */
 private void oneAtATime(Actor a){db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,13))::text","m13|counter-sale|"+a.cell()+"|"+a.facility());}
 private List<Entry> medicinesList(Actor a){
  List<Entry> list=medicines.entries(a);
  if(list==null)throw new Violation("medicines_list_unavailable");
  return list;
 }
 private static String marks(int n){return String.join(",",Collections.nCopies(n,"?"));}
 static String reference(UUID sale){return "CS-"+sale.toString().substring(0,8).toUpperCase(Locale.ROOT);}

 // ---------------------------------------------------------------- stock
 /** Batches that may be sold: in use, in date by the hospital's own day, not reserved, not in a quarantine place. */
 private static final String USABLE="FROM "+S+"batches b JOIN "+S+"stock_balances s ON s.cell_id=b.cell_id AND s.facility_id=b.facility_id AND s.batch_id=b.batch_id "
  +"WHERE b.status='ACTIVE' AND b.expiry_date>? AND s.on_hand>s.reserved AND NOT "+S+"is_quarantine_place(s.cell_id,s.facility_id,s.location_code)";
 private record Key(String code,String unit){}
 /** What is free of every medicine code and unit, less what open sales hold. Codes of one medicine are added up by the caller. */
 private Map<Key,BigDecimal> free(List<String> codes){
  String only=codes==null?"":" AND b.product_code IN ("+marks(codes.size())+")";
  List<Object> args=new ArrayList<>();args.add(db.today());if(codes!=null)args.addAll(codes);
  Map<Key,BigDecimal> out=new TreeMap<>(Comparator.comparing(Key::code).thenComparing(Key::unit));
  for(var r:db.rows("SELECT b.product_code,b.unit,sum(s.on_hand-s.reserved) AS free "+USABLE+only+" GROUP BY b.product_code,b.unit",args.toArray()))
   out.merge(new Key((String)r.get("productCode"),(String)r.get("unit")),new BigDecimal(r.get("free").toString()),BigDecimal::add);
  for(var r:db.rows("SELECT l.product_code,l.unit,sum(l.quantity)::numeric AS held FROM "+S+"counter_sale_lines l JOIN "+S+"counter_sales b ON b.cell_id=l.cell_id AND b.facility_id=l.facility_id AND b.sale_id=l.sale_id "
    +"WHERE b.state IN ('WAITING_PAYMENT','PAID_READY')"+only.replace("b.product_code","l.product_code")+" GROUP BY l.product_code,l.unit",codes==null?new Object[0]:codes.toArray()))
   out.merge(new Key((String)r.get("productCode"),(String)r.get("unit")),new BigDecimal(r.get("held").toString()).negate(),BigDecimal::add);
  return out;
 }
 private static Map<String,BigDecimal> ofMedicine(Map<Key,BigDecimal> free,Collection<String> codes){
  Map<String,BigDecimal> out=new TreeMap<>();
  free.forEach((k,v)->{if(codes.contains(k.code()))out.merge(k.unit(),v,BigDecimal::add);});
  return out;
 }
 private static String plain(BigDecimal v){return v.signum()<=0?"0":v.stripTrailingZeros().toPlainString();}

 // ---------------------------------------------------------------- selling
 private static String optional(String value,int min,int max){return value==null||value.isBlank()?null:Domain.text(value.strip(),min,max,"invalid_text");}
 private static int whole(String value){
  BigDecimal q=Domain.qty(value);
  try{return q.intValueExact();}catch(ArithmeticException e){throw new Violation("quantity_not_whole");}
 }

 /**
  * Writes a sale and has billing make its bill. 201 with the sale; billing.reached false means that billing did not answer yet: the same key again, or
  * the next read, repairs it. Refused by billing (no price, counter sales off there), the sale is cancelled at once and holds no stock.
  */
 public Reply create(Actor a,UUID key,NewSale b){
  String name=optional(b.customerName(),2,120),phone=optional(b.customerPhone(),3,40);
  if(b.lines()==null||b.lines().isEmpty()||b.lines().size()>MAX_LINES)throw new Violation("malformed_request");
  for(NewLine l:b.lines()){if(l==null)throw new Violation("malformed_request");Domain.code(l.productCode(),"invalid_code");whole(l.quantity());}
  if(!billing.connected())throw new Violation(CounterSaleBilling.UNAVAILABLE);
  List<Entry> list=medicinesList(a);
  endOverdue(a);
  Reply saved=db.command(a,key,"counter_sale.create",b,()->{
   String as=mustHold(a,"SELLERS");
   if(!on())throw new Violation(CounterSaleBilling.OFF);
   if(name==null&&yes(NAME_REQUIRED,false))throw new Violation("counter_sale_name_required");
   oneAtATime(a);
   int most=number(MAX_QUANTITY,QUANTITY_SHIPPED);
   record Line(String product,String name,String unit,int quantity,UUID mark){}
   List<Line> lines=new ArrayList<>();Set<String> chosen=new HashSet<>();
   for(NewLine l:b.lines()){
    String product=MedicineCodes.toSave(list,l.productCode());
    Entry entry=MedicineCodes.named(list,product);
    if(entry==null||!entry.approved())throw new Violation("medicine_not_on_list",List.of(l.productCode()));
    List<String> codes=MedicineCodes.match(list,product).codes();
    if(codes.stream().anyMatch(chosen::contains))throw new Violation("counter_sale_medicine_twice",List.of(product));
    chosen.addAll(codes);
    people.neverControlled(a,list,Set.of(product),"counter_sale_controlled");
    UUID mark=markInForce(codes);
    if(mark==null)throw new Violation("counter_sale_not_marked",List.of(product));
    int quantity=whole(l.quantity());
    if(quantity>most)throw new Violation("counter_sale_too_many",List.of(product,String.valueOf(most)));
    Map<String,BigDecimal> free=ofMedicine(free(codes),codes);
    free.values().removeIf(v->v.signum()<=0);
    String unit=l.unit()==null||l.unit().isBlank()?null:l.unit();
    if(unit==null){
     if(free.size()>1)throw new Violation("counter_sale_unit_required",new ArrayList<>(free.keySet()));
     unit=free.isEmpty()?null:free.keySet().iterator().next();
    }
    BigDecimal left=unit==null?BigDecimal.ZERO:free.getOrDefault(unit,BigDecimal.ZERO);
    if(left.compareTo(BigDecimal.valueOf(quantity))<0)throw new Violation("counter_sale_stock_missing",List.of(product,plain(left)));
    String shown=entry.display()==null?entry.code():entry.display();
    lines.add(new Line(product,shown.length()>160?shown.substring(0,160):shown,unit,quantity,mark));
   }
   UUID id=UUID.randomUUID();
   // The jobs, the payment rule, the most of one medicine, the name rule and the end are stamped by the database (V1586); the values here are replaced.
   db.jdbc.update("INSERT INTO "+S+"counter_sales(sale_id,cell_id,facility_id,reference,customer_name,customer_phone,state,created_by,sold_as,command_id,seller_jobs,payment_required,name_required,max_quantity,expires_at) "
    +"VALUES (?,?,?,?,?,?,'WAITING_PAYMENT',?,?,?,'',true,false,?,?)",id,a.cell(),a.facility(),reference(id),name,phone,a.id(),as,key,most,db.ts(db.now()));
   int no=0;
   for(Line l:lines)db.jdbc.update("INSERT INTO "+S+"counter_sale_lines(cell_id,facility_id,sale_id,line_no,product_code,medicine_name,unit,quantity,mark_id) VALUES (?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),id,++no,l.product(),l.name(),l.unit(),l.quantity(),l.mark());
   // The name and the phone of the customer stay out of the audit trail.
   db.audit(a,key,"COUNTER_SALE",id,"SOLD",null,WAITING,m("reference",reference(id),"soldAs",as,"lines",lines.stream().map(l->m("productCode",l.product(),"quantity",l.quantity(),"unit",l.unit())).toList()));
   return new Reply(201,m("saleId",id.toString()));
  });
  UUID id=Db.uuid(db.map(saved.body()).get("saleId"));
  Bill bill=null;
  try{bill=ask(a,id,true);}catch(Violation v){if(!CounterSaleBilling.UNAVAILABLE.equals(v.code()))throw v;}
  Map<String,Object> sale=db.scoped(a,()->sale(id));
  // Pressed again after billing refused: the same answer as the first time.
  if(sale.get("billingRefusal") instanceof String refusal)throw new Violation(refusal,details(sale));
  return new Reply(201,view(a,id,bill));
 }
 @SuppressWarnings("unchecked") private static List<String> details(Map<String,Object> sale){return sale.get("billingRefusalDetails") instanceof List<?> l?(List<String>)l:List.of();}
 private Map<String,Object> sale(UUID id){return db.one("SELECT * FROM "+S+"counter_sales WHERE sale_id=?",id);}
 private UUID markInForce(List<String> codes){
  var found=db.rows("SELECT mark_id FROM "+S+"counter_sale_marks WHERE state='IN_FORCE' AND sold AND product_code IN ("+marks(codes.size())+") ORDER BY asked_at DESC LIMIT 1",codes.toArray());
  return found.isEmpty()?null:Db.uuid(found.getFirst().get("markId"));
 }

 // ---------------------------------------------------------------- billing, always outside a transaction
 /** Refusals that end a new sale: the bill cannot be made as the sale stands. */
 private static final Set<String> FINAL=Set.of(CounterSaleBilling.PRICE_MISSING,CounterSaleBilling.OFF,"quantity_not_whole","counter_sale_mixed_currency");
 /** Refusals that say something about the person or the key, not about the sale. */
 private static final Set<String> ABOUT_THE_CALLER=Set.of(CounterSaleBilling.NOT_ALLOWED,"identity_denied","idempotency_collision");
 private boolean past(Object at){return at!=null&&!Instant.parse(at.toString()).isAfter(db.now());}
 /**
  * Tells billing about a sale it does not know yet, or reads the bill, and writes down what it answered. Null for a closed sale that never had a bill.
  * A refusal that stands must not hold stock for ever. {@code selling}: the person is making this sale now; whatever billing refuses at the first question,
  * there is no bill and the sale ends. After a question without an answer there may be one, so the sale then stays open until its time is over; after that a
  * refusal of the sale itself ends it, because billing answers the bill of a sale it knows before it refuses anything.
  */
 private Bill ask(Actor a,UUID id,boolean selling){
  record Known(Map<String,Object> sale,List<CounterSaleBilling.Line> lines){}
  Known k=db.scoped(a,()->new Known(sale(id),db.rows("SELECT line_no,product_code,medicine_name,unit,quantity FROM "+S+"counter_sale_lines WHERE sale_id=? ORDER BY line_no",id).stream()
   .map(l->new CounterSaleBilling.Line((Integer)l.get("lineNo"),(String)l.get("productCode"),l.get("medicineName")+" ("+l.get("unit")+")",(Integer)l.get("quantity"))).toList()));
  Bill bill;
  if(k.sale().get("toldAt")==null){
   if(Set.of(CANCELLED,EXPIRED).contains(k.sale().get("state")))return null;
   try{bill=billing.tell(a,id,(String)k.sale().get("customerName"),(String)k.sale().get("customerPhone"),k.lines());}
   catch(Violation v){
    boolean silent=CounterSaleBilling.UNAVAILABLE.equals(v.code());
    if(!silent&&(FINAL.contains(v.code())||selling&&k.sale().get("checkedAt")==null||!ABOUT_THE_CALLER.contains(v.code())&&past(k.sale().get("expiresAt"))))refused(a,id,v);
    else if(silent)db.scoped(a,()->db.jdbc.update("UPDATE "+S+"counter_sales SET checked_at=? WHERE sale_id=?",db.ts(db.now()),id));
    throw v;
   }
  }else{
   bill=billing.read(a,id);
   if(bill==null)throw new Violation(CounterSaleBilling.UNAVAILABLE); // it was there before: never answered as "no bill"
  }
  heard(a,id,bill);
  return bill;
 }
 private void refused(Actor a,UUID id,Violation v){
  db.scoped(a,()->{
   Map<String,Object> now=db.one("SELECT state,told_at FROM "+S+"counter_sales WHERE sale_id=? FOR UPDATE",id);
   if(!WAITING.equals(now.get("state"))||now.get("toldAt")!=null)return false;
   db.jdbc.update("UPDATE "+S+"counter_sales SET state='CANCELLED',ended_by=?,ended_at=?,cancel_reason=?,billing_refusal=?,billing_refusal_details=string_to_array(?,',') WHERE sale_id=?",
    a.id(),db.ts(db.now()),BILL_REFUSED,v.code(),String.join(",",v.details()),id);
   db.audit(a,UUID.randomUUID(),"COUNTER_SALE",id,"REFUSED_BY_BILLING",WAITING,CANCELLED,m("code",v.code(),"productCodes",v.details()));
   return true;
  });
 }
 /** Writes down what billing answered. Paid: ready to hand over. Cancelled there (also after the cashier gave the money back): closed here. */
 private void heard(Actor a,UUID id,Bill bill){
  db.scoped(a,()->{
   Map<String,Object> now=db.one("SELECT state,billing_state,told_at FROM "+S+"counter_sales WHERE sale_id=? FOR UPDATE",id);
   String from=(String)now.get("state"),to=from;
   boolean open=WAITING.equals(from)||READY.equals(from);
   if(open)to=switch(bill.state()){case CounterSaleBilling.PAID->READY;case CounterSaleBilling.CANCELLED->CANCELLED;default->WAITING;};
   var at=db.ts(db.now());
   db.jdbc.update("UPDATE "+S+"counter_sales SET billing_state=?,told_at=coalesce(told_at,?),checked_at=?,invoice_id=?,invoice_number=? WHERE sale_id=?",bill.state(),at,at,bill.invoiceId(),bill.invoiceNumber(),id);
   if(!to.equals(from)){
    if(CANCELLED.equals(to))db.jdbc.update("UPDATE "+S+"counter_sales SET state='CANCELLED',ended_by=?,ended_at=?,cancel_reason=? WHERE sale_id=?",a.id(),at,BILL_GONE,id);
    else db.jdbc.update("UPDATE "+S+"counter_sales SET state=?,paid_at=CASE WHEN ?='PAID_READY' THEN ?::timestamptz END WHERE sale_id=?",to,to,at,id);
   }
   if(!to.equals(from)||!bill.state().equals(now.get("billingState")))
    db.audit(a,UUID.randomUUID(),"COUNTER_SALE",id,"BILLING_ANSWERED",from,to,m("billingState",bill.state(),"invoiceNumber",String.valueOf(bill.invoiceNumber())));
   return true;
  });
 }
 /**
  * Ends sales that were not paid in time, a few at each visit of the page, so that they hold no stock. The bill is cancelled first, always: nobody can pay a
  * bill whose medicine is gone. While billing does not answer, or wants a second person for the cancellation, or money came in the meantime, the sale stays
  * open, goes on holding its stock and can still be paid and handed over. Never stops the work it is called from.
  */
 private void endOverdue(Actor a){
  if(!billing.connected())return;
  List<Map<String,Object>> late=db.scoped(a,()->jobAs(a,"SELLERS")==null?List.<Map<String,Object>>of():db.rows("SELECT sale_id,told_at FROM "+S+"counter_sales WHERE state='WAITING_PAYMENT' AND expires_at<=clock_timestamp() AND billing_state IS DISTINCT FROM 'PART_PAID' "
   +"ORDER BY checked_at NULLS FIRST,expires_at LIMIT "+OVERDUE_AT_ONCE));
  List<UUID> told=late.stream().filter(r->r.get("toldAt")!=null).map(r->Db.uuid(r.get("saleId"))).toList();
  Map<UUID,Bill> known;
  try{known=told.isEmpty()?Map.of():billing.readAll(a,told);}catch(Violation v){return;}
  for(var r:late){
   UUID id=Db.uuid(r.get("saleId"));
   try{
    // Asked first: a sale billing never answered about then has its one bill, and a question still on its way cannot make another after the cancellation.
    Bill bill;
    if(r.get("toldAt")==null)bill=ask(a,id,false);
    else{
     bill=known.get(id);
     if(bill!=null)heard(a,id,bill);
     // Its turn comes again after the others.
     else db.scoped(a,()->db.jdbc.update("UPDATE "+S+"counter_sales SET checked_at=? WHERE sale_id=?",db.ts(db.now()),id));
    }
    if(bill==null||!CounterSaleBilling.NOT_PAID.equals(bill.state()))continue;
    billing.cancel(a,id,EXPIRY_REASON);
    db.scoped(a,()->close(a,UUID.randomUUID(),id,EXPIRED,EXPIRY_REASON));
   }catch(Violation v){
    if(CounterSaleBilling.UNAVAILABLE.equals(v.code())||CounterSaleBilling.NOT_ALLOWED.equals(v.code()))return;
   }
  }
 }
 private boolean close(Actor a,UUID key,UUID id,String to,String reason){
  String from=(String)db.one("SELECT state FROM "+S+"counter_sales WHERE sale_id=? FOR UPDATE",id).get("state");
  if(!WAITING.equals(from)&&!(READY.equals(from)&&CANCELLED.equals(to)))return false;
  db.jdbc.update("UPDATE "+S+"counter_sales SET state=?,ended_by=?,ended_at=?,cancel_reason=?,billing_state=CASE WHEN told_at IS NULL THEN NULL ELSE 'CANCELLED' END WHERE sale_id=?",to,a.id(),db.ts(db.now()),reason,id);
  db.audit(a,key,"COUNTER_SALE",id,to,from,to,m("reason",reason));
  return true;
 }

 // ---------------------------------------------------------------- hand-over and cancelling
 /**
  * Hands a sale over: every line whole, from the batches marked for first use and then by first expiry, out of the stock in this one transaction. Where
  * the hospital asks for the payment first, only when billing says now that it is paid. Billing is asked each
  * time: a bill that was cancelled, or paid back, since it was last read is never handed over, and without an answer nothing leaves the pharmacy.
  */
 public Reply handOver(Actor a,UUID key,UUID id){
  List<Entry> list=medicinesList(a);
  db.scoped(a,()->{mustHold(a,"SELLERS");return sale(id);});
  Bill bill=null;
  try{bill=ask(a,id,false);}
  catch(Violation v){
   Map<String,Object> sale=db.scoped(a,()->sale(id));
   if(!DONE.equals(sale.get("state")))throw v;
  }
  Bill now=bill;
  db.command(a,key,"counter_sale.hand_over",id,()->{
   String as=mustHold(a,"SELLERS");
   oneAtATime(a);
   Map<String,Object> sale=db.one("SELECT state,payment_required,told_at,expires_at<=clock_timestamp() AS late,reference FROM "+S+"counter_sales WHERE sale_id=? FOR UPDATE",id);
   String from=(String)sale.get("state");
   if(DONE.equals(from))throw new Violation("counter_sale_already_handed_over");
   if(CANCELLED.equals(from)||EXPIRED.equals(from))throw new Violation("counter_sale_closed");
   // Both must say so: what is written here, and what billing answered a moment ago.
   if(Boolean.TRUE.equals(sale.get("paymentRequired"))&&(!READY.equals(from)||now==null||!CounterSaleBilling.PAID.equals(now.state())))throw new Violation("counter_sale_not_paid");
   if(WAITING.equals(from)&&Boolean.TRUE.equals(sale.get("late")))throw new Violation("counter_sale_expired");
   List<Map<String,Object>> lines=db.rows("SELECT line_no,product_code,unit,quantity FROM "+S+"counter_sale_lines WHERE sale_id=? ORDER BY line_no",id);
   // It may have become a controlled medicine since it was sold.
   people.neverControlled(a,list,lines.stream().map(l->(String)l.get("productCode")).collect(Collectors.toCollection(TreeSet::new)),"counter_sale_controlled");
   db.jdbc.update("UPDATE "+S+"counter_sales SET state='HANDED_OVER',handed_over_by=?,handed_over_as=?,handed_over_at=? WHERE sale_id=?",a.id(),as,db.ts(db.now()),id);
   List<Map<String,Object>> taken=new ArrayList<>();
   for(var l:lines){
    String product=(String)l.get("productCode");
    List<String> codes=MedicineCodes.match(list,product).codes();
    List<Object> args=new ArrayList<>();args.add(db.today());args.addAll(codes);args.add(l.get("unit"));
    BigDecimal needed=BigDecimal.valueOf((Integer)l.get("quantity")),open=needed;
    for(var s:db.rows("SELECT b.batch_id,b.batch_no,s.location_code,(s.on_hand-s.reserved) AS free "+USABLE+" AND b.product_code IN ("+marks(codes.size())+") AND b.unit=? "
      +"ORDER BY b.use_first DESC,b.expiry_date,b.batch_id,s.location_code FOR UPDATE OF s",args.toArray())){
     if(open.signum()==0)break;
     BigDecimal part=open.min(new BigDecimal(s.get("free").toString()));
     db.jdbc.update("INSERT INTO "+S+"stock_ledger(entry_id,cell_id,facility_id,batch_id,location_code,entry_type,on_hand_delta,reserved_delta,counter_sale_id,counter_sale_line,actor_id) VALUES (?,?,?,?,?,'COUNTER_SALE',?,0,?,?,?)",
      UUID.randomUUID(),a.cell(),a.facility(),Db.uuid(s.get("batchId")),s.get("locationCode"),part.negate(),id,l.get("lineNo"),a.id());
     taken.add(m("batchId",s.get("batchId").toString(),"quantity",plain(part)));
     open=open.subtract(part);
    }
    // A prescription may have taken the last box since the sale: nothing leaves the stock, and the cashier gives the money back.
    if(open.signum()>0)throw new Violation("counter_sale_stock_missing",List.of(product,plain(needed.subtract(open))));
   }
   db.audit(a,key,"COUNTER_SALE",id,DONE,from,DONE,m("reference",sale.get("reference"),"handedOverAs",as,"taken",taken));
   return new Reply(200,m("saleId",id.toString(),"state",DONE));
  });
  return new Reply(200,view(a,id,now));
 }

 /**
  * Takes back what was handed over, a whole line or a part of it, with the reason. The medicine enters the hospital's first quarantine place and can only
  * leave it by the existing stock transfer with its second person: nobody knows how it was kept. Nobody says from which batch a box came back, so it is
  * booked on the batches the line was given from, the one that expires last first. No money moves here: the cashier gives it back. Billing is not needed.
  */
 public Reply giveBack(Actor a,UUID key,UUID id,Return b){
  String reason=Domain.text(b.reason(),5,240,"invalid_text").strip();
  if(b.lines()==null||b.lines().isEmpty()||b.lines().size()>MAX_LINES)throw new Violation("malformed_request");
  Set<Integer> chosen=new HashSet<>();
  for(ReturnLine l:b.lines()){if(l==null||l.lineNo()==null||!chosen.add(l.lineNo()))throw new Violation("malformed_request");whole(l.quantity());}
  db.command(a,key,"counter_sale.return",List.of(id,b),()->{
   String as=mustHold(a,"RETURNERS");
   if(!yes(RETURNS_ON,true))throw new Violation("counter_sale_returns_off");
   oneAtATime(a);
   Map<String,Object> sale=db.one("SELECT state,handed_over_at,reference FROM "+S+"counter_sales WHERE sale_id=? FOR UPDATE",id);
   if(!DONE.equals(sale.get("state")))throw new Violation("counter_sale_not_handed_over");
   int days=number(RETURN_DAYS,DAYS_SHIPPED);
   if(daysOver(sale.get("handedOverAt"),days))throw new Violation("counter_sale_return_too_late",List.of(String.valueOf(days)));
   String place=setting(StockService.QUARANTINE_PLACES,"codes") instanceof List<?> l&&!l.isEmpty()?String.valueOf(l.getFirst()):"QUARANTINE";
   List<Map<String,Object>> back=new ArrayList<>();
   for(ReturnLine l:b.lines()){
    var found=db.rows("SELECT l.product_code,l.quantity,(SELECT coalesce(sum(r.quantity),0)::int FROM "+S+"counter_sale_returns r WHERE r.cell_id=l.cell_id AND r.facility_id=l.facility_id AND r.sale_id=l.sale_id AND r.line_no=l.line_no) AS returned "
     +"FROM "+S+"counter_sale_lines l WHERE l.sale_id=? AND l.line_no=?",id,l.lineNo());
    if(found.isEmpty())throw new Violation("malformed_request");
    var line=found.getFirst();
    int quantity=whole(l.quantity()),most=(Integer)line.get("quantity")-(Integer)line.get("returned");
    if(quantity>most)throw new Violation("counter_sale_return_too_much",List.of((String)line.get("productCode"),String.valueOf(most)));
    UUID returned=UUID.randomUUID();
    // The jobs and the days are stamped by the database (V1586); the values here are replaced.
    db.jdbc.update("INSERT INTO "+S+"counter_sale_returns(return_id,cell_id,facility_id,sale_id,line_no,quantity,location_code,reason,returned_by,returned_as,command_id,return_jobs,days_allowed) VALUES (?,?,?,?,?,?,?,?,?,?,?,'',?)",
     returned,a.cell(),a.facility(),id,l.lineNo(),quantity,place,reason,a.id(),as,key,days);
    BigDecimal open=BigDecimal.valueOf(quantity);
    for(var s:db.rows("SELECT e.batch_id,sum(-e.on_hand_delta) AS given FROM "+S+"stock_ledger e JOIN "+S+"batches x ON x.cell_id=e.cell_id AND x.facility_id=e.facility_id AND x.batch_id=e.batch_id "
      +"WHERE e.counter_sale_id=? AND e.counter_sale_line=? GROUP BY e.batch_id,x.expiry_date HAVING sum(-e.on_hand_delta)>0 ORDER BY x.expiry_date DESC,e.batch_id",id,l.lineNo())){
     if(open.signum()==0)break;
     BigDecimal part=open.min(new BigDecimal(s.get("given").toString()));
     db.jdbc.update("INSERT INTO "+S+"stock_ledger(entry_id,cell_id,facility_id,batch_id,location_code,entry_type,on_hand_delta,reserved_delta,counter_sale_id,counter_sale_line,counter_sale_return_id,actor_id) VALUES (?,?,?,?,?,'SALE_RETURN',?,0,?,?,?,?)",
      UUID.randomUUID(),a.cell(),a.facility(),Db.uuid(s.get("batchId")),place,part,id,l.lineNo(),returned,a.id());
     back.add(m("returnId",returned.toString(),"lineNo",l.lineNo(),"batchId",s.get("batchId").toString(),"quantity",plain(part)));
     open=open.subtract(part);
    }
   }
   db.audit(a,key,"COUNTER_SALE",id,"RETURNED",DONE,DONE,m("reference",sale.get("reference"),"returnedAs",as,"reason",reason,"location",place,"returned",back));
   return new Reply(200,m("saleId",id.toString(),"state",DONE));
  });
  Bill bill=null;
  try{bill=ask(a,id,false);}catch(Violation unanswered){/* billing.reached says so */}
  return new Reply(200,view(a,id,bill));
 }
 private boolean daysOver(Object handedOverAt,int days){return handedOverAt==null||past(Instant.parse(handedOverAt.toString()).plus(Duration.ofDays(days)));}

 /**
  * Cancels a sale that was not handed over, with its bill. Refused once money was taken: the cashier gives it back first, and the sale then closes by
  * itself. Where billing wants a second person for it, the refusal says so and the sale stays open until billing says the bill is cancelled. A medicine that
  * was handed over comes back with {@link #giveBack}.
  */
 public Reply cancel(Actor a,UUID key,UUID id,Cancel b){
  String reason=Domain.text(b.reason(),5,240,"invalid_text").strip();
  Map<String,Object> sale=db.scoped(a,()->{mustHold(a,"SELLERS");return sale(id);});
  if(DONE.equals(sale.get("state")))throw new Violation("counter_sale_already_handed_over");
  if(WAITING.equals(sale.get("state"))||READY.equals(sale.get("state"))){
   Bill known=ask(a,id,false); // asked first, as in endOverdue
   if(known==null||CounterSaleBilling.CANCELLED.equals(known.state()))return new Reply(200,view(a,id,known));
   try{billing.cancel(a,id,reason);}
   catch(Violation v){
    if(CounterSaleBilling.ALREADY_PAID.equals(v.code()))try{ask(a,id,false);}catch(Violation unanswered){/* the refusal below says enough */}
    throw v;
   }
  }
  db.command(a,key,"counter_sale.cancel",List.of(id,b),()->{
   mustHold(a,"SELLERS");
   if(!close(a,key,id,CANCELLED,reason)){
    String now=(String)sale(id).get("state");
    throw new Violation(DONE.equals(now)?"counter_sale_already_handed_over":"counter_sale_closed");
   }
   return new Reply(200,m("saleId",id.toString(),"state",CANCELLED));
  });
  return new Reply(200,view(a,id,null));
 }

 // ---------------------------------------------------------------- reads
 /** One sale with its bill as billing gives it now: everything the slip prints. */
 public Map<String,Object> one(Actor a,UUID id){
  db.scoped(a,()->{mayRead(a);return sale(id);});
  Bill bill=null;
  try{bill=ask(a,id,false);}catch(Violation unanswered){/* billing.reached says so */}
  return view(a,id,bill);
 }
 private Map<String,Object> view(Actor a,UUID id,Bill bill){
  return db.scoped(a,()->{
   Rights sells=rights(a);
   Map<String,Object> out=shown(sale(id),lines(List.of(id)).getOrDefault(id,List.of()),bill,sells);
   out.put("batches",db.rows("SELECT l.counter_sale_line AS line_no,b.batch_no,b.expiry_date,l.location_code,(-l.on_hand_delta) AS quantity FROM "+S+"stock_ledger l JOIN "+S+"batches b ON b.cell_id=l.cell_id AND b.facility_id=l.facility_id AND b.batch_id=l.batch_id "
    +"WHERE l.counter_sale_id=? AND l.entry_type='COUNTER_SALE' ORDER BY l.counter_sale_line,b.expiry_date,b.batch_no",id));
   out.put("returns",db.rows("SELECT line_no,quantity::text AS quantity,location_code,reason,returned_by,returned_as,returned_at FROM "+S+"counter_sale_returns WHERE sale_id=? ORDER BY returned_at,line_no",id));
   return out;
  });
 }
 private Map<UUID,List<Map<String,Object>>> lines(List<UUID> sales){
  Map<UUID,List<Map<String,Object>>> out=new HashMap<>();
  if(sales.isEmpty())return out;
  for(var l:db.rows("SELECT l.sale_id,l.line_no,l.product_code,l.medicine_name AS name,l.quantity,l.unit,(SELECT coalesce(sum(r.quantity),0)::int FROM "+S+"counter_sale_returns r WHERE r.cell_id=l.cell_id AND r.facility_id=l.facility_id AND r.sale_id=l.sale_id AND r.line_no=l.line_no) AS returned_quantity "
    +"FROM "+S+"counter_sale_lines l WHERE l.sale_id IN ("+marks(sales.size())+") ORDER BY l.sale_id,l.line_no",sales.toArray()))
   out.computeIfAbsent(Db.uuid(l.remove("saleId")),k->new ArrayList<>()).add(l);
  return out;
 }
 /** What the reader may do with a sale: sell and hand over, and for how many days take it back (0: not at all). */
 private record Rights(boolean sells,int returnDays){}
 private Rights rights(Actor a){return new Rights(jobAs(a,"SELLERS")!=null,jobAs(a,"RETURNERS")!=null&&yes(RETURNS_ON,true)?number(RETURN_DAYS,DAYS_SHIPPED):0);}
 private Map<String,Object> shown(Map<String,Object> sale,List<Map<String,Object>> lines,Bill bill,Rights may){
  boolean left=false;
  Map<Integer,CounterSaleBilling.Priced> priced=new HashMap<>();
  if(bill!=null)bill.lines().forEach(p->priced.put(p.lineNo(),p));
  for(var l:lines){
   var p=priced.get((Integer)l.get("lineNo"));
   left|=(Integer)l.get("returnedQuantity")<(Integer)l.get("quantity");
   l.put("quantity",String.valueOf(l.get("quantity")));l.put("returnedQuantity",String.valueOf(l.get("returnedQuantity")));
   l.put("unitPriceMinor",p==null?null:p.unitPriceMinor());l.put("totalMinor",p==null?null:p.totalMinor());
  }
  String state=(String)sale.get("state");boolean told=sale.get("toldAt")!=null;
  Map<String,Object> out=new LinkedHashMap<>();
  for(String k:List.of("saleId","reference","state","customerName","customerPhone","createdAt","createdBy","soldAs","expiresAt","paymentRequired","paidAt","handedOverAt","handedOverBy","handedOverAs","endedAt","endedBy","cancelReason"))out.put(k,sale.get(k));
  out.put("lines",lines);
  out.put("billing",m("reached",bill!=null,"state",bill==null?sale.get("billingState"):bill.state(),"invoiceId",sale.get("invoiceId"),"invoiceNumber",sale.get("invoiceNumber"),
   "currency",bill==null?null:bill.currency(),"totalMinor",bill==null?null:bill.totalMinor(),"refusal",sale.get("billingRefusal"),"refusalProducts",details(sale)));
  boolean asked=bill!=null&&bill.cancellationAsked()&&WAITING.equals(state);
  out.put("cancellationAsked",asked);
  out.put("mayHandOver",may.sells()&&told&&(READY.equals(state)||WAITING.equals(state)&&!Boolean.TRUE.equals(sale.get("paymentRequired"))));
  out.put("mayCancel",may.sells()&&WAITING.equals(state)&&!asked);
  out.put("mayReturn",DONE.equals(state)&&left&&may.returnDays()>0&&!daysOver(sale.get("handedOverAt"),may.returnDays()));
  return out;
 }

 /** Small letters without accents, as {@link #searchable} makes them of the words. */
 private static String folded(String sql){return "translate(lower("+sql+"),'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ','aaaaaaceeeeiiiinooooouuuuyy')";}
 private record Filter(String where,List<Object> args){}
 private Filter filter(String day,String q,ZoneId zone){
  StringBuilder w=new StringBuilder("true");List<Object> args=new ArrayList<>();
  if(day!=null&&!day.isBlank()){
   LocalDate d;try{d=LocalDate.parse(day);}catch(RuntimeException e){throw new Violation("malformed_request");}
   w.append(" AND (x.created_at AT TIME ZONE ?)::date=?");
   args.add(zone.getId());args.add(d);
  }
  if(q!=null&&!q.isBlank()){
   if(q.length()>80)throw new Violation("malformed_request");
   List<String> words=Arrays.stream(searchable(q).split("\\s+")).filter(x->!x.isEmpty()).toList();
   if(words.size()>WORDS)throw new Violation("malformed_request");
   // Every word is somewhere in the sale: the customer, the phone with or without its spaces, the reference, the bill or a medicine.
   for(String word:words){
    String like="%"+word.replace("\\","\\\\").replace("%","\\%").replace("_","\\_")+"%";
    w.append(" AND ("+folded("concat_ws(' ',x.customer_name,x.customer_phone,replace(x.customer_phone,' ',''),x.reference,x.invoice_number)")+" LIKE ? OR EXISTS(SELECT 1 FROM "+S+"counter_sale_lines l WHERE l.cell_id=x.cell_id AND l.facility_id=x.facility_id "
     +"AND l.sale_id=x.sale_id AND "+folded("l.medicine_name||' '||l.product_code")+" LIKE ?))");
    args.add(like);args.add(like);
   }
  }
  return new Filter(w.toString(),args);
 }
 /**
  * The sales, newest first, {@value #PAGE} on a page, by state, by day of the hospital and by words. Totals count sales and quantities; the amounts
  * shown are billing's own, read for this page only, and missing while billing does not answer.
  */
 public Map<String,Object> list(Actor a,String state,String day,String q,Integer page){
  if(state!=null&&!state.isBlank()&&!STATES.contains(state)||page!=null&&(page<1||page>100_000))throw new Violation("malformed_request");
  int at=page==null?1:page;String only=state==null||state.isBlank()?null:state;
  ZoneId zone=db.zones.read(a.cell(),a.facility()).orElseThrow(()->new Violation("facility_zone_not_configured"));
  db.scoped(a,()->{mayRead(a);return true;});
  endOverdue(a);
  Filter f=filter(day,q,zone);
  Map<UUID,Bill> bills=bills(a,db.scoped(a,()->pageOf(f,only,at)));
  return db.scoped(a,()->{
   Rights may=rights(a);boolean on=on();
   List<Map<String,Object>> rows=pageOf(f,only,at);
   Map<UUID,List<Map<String,Object>>> lines=lines(rows.stream().map(r->Db.uuid(r.get("saleId"))).toList());
   Map<String,Object> byState=new TreeMap<>();
   for(String s:STATES)byState.put(s,0L);
   db.rows("SELECT x.state,count(*) AS n FROM "+S+"counter_sales x WHERE "+f.where()+" GROUP BY x.state",f.args().toArray()).forEach(r->byState.put((String)r.get("state"),r.get("n")));
   List<Object> args=new ArrayList<>(f.args());if(only!=null)args.add(only);
   Map<String,Object> sums=db.one("SELECT count(DISTINCT x.sale_id) AS sales,coalesce(sum(l.quantity),0)::bigint AS quantity FROM "+S+"counter_sales x LEFT JOIN "+S+"counter_sale_lines l ON l.cell_id=x.cell_id AND l.facility_id=x.facility_id AND l.sale_id=x.sale_id "
    +"WHERE "+f.where()+(only==null?"":" AND x.state=?"),args.toArray());
   return m("items",rows.stream().map(r->shown(r,lines.getOrDefault(Db.uuid(r.get("saleId")),List.of()),bills.get(Db.uuid(r.get("saleId"))),may)).toList(),
    "page",at,"pageSize",PAGE,"total",sums.get("sales"),"totals",m("sales",sums.get("sales"),"quantity",String.valueOf(sums.get("quantity")),"byState",byState),
    "on",on,"maySell",may.sells()&&on,"mayMark",jobAs(a,"MARKERS")!=null,
    "settings",m("paymentFirst",yes(PAY_FIRST,true),"nameRequired",yes(NAME_REQUIRED,false),"maxQuantity",number(MAX_QUANTITY,QUANTITY_SHIPPED),"expiryHours",number(EXPIRY_HOURS,HOURS_SHIPPED)));
  });
 }
 private List<Map<String,Object>> pageOf(Filter f,String state,int page){
  List<Object> args=new ArrayList<>(f.args());if(state!=null)args.add(state);
  args.add(PAGE);args.add((long)(page-1)*PAGE);
  return db.rows("SELECT x.* FROM "+S+"counter_sales x WHERE "+f.where()+(state==null?"":" AND x.state=?")+" ORDER BY x.created_at DESC,x.sale_id LIMIT ? OFFSET ?",args.toArray());
 }
 /** The bills of one page, all in one question to billing; only a changed one is written. A sale billing does not know yet is told to it first. */
 private Map<UUID,Bill> bills(Actor a,List<Map<String,Object>> rows){
  Map<UUID,Bill> out=new HashMap<>();
  if(!billing.connected())return out;
  List<Map<String,Object>> told=new ArrayList<>();boolean telling=true;
  for(var r:rows){
   if(r.get("toldAt")!=null)told.add(r);
   else if(telling&&WAITING.equals(r.get("state")))try{
    UUID id=Db.uuid(r.get("saleId"));
    out.put(id,ask(a,id,false));
   }catch(Violation v){
    if(CounterSaleBilling.UNAVAILABLE.equals(v.code()))return out;
    if(ABOUT_THE_CALLER.contains(v.code()))telling=false; // this reader may not make a bill, and may still read them
   }
  }
  if(told.isEmpty())return out;
  try{out.putAll(billing.readAll(a,told.stream().map(r->Db.uuid(r.get("saleId"))).toList()));}catch(Violation unanswered){return out;}
  for(var r:told){
   UUID id=Db.uuid(r.get("saleId"));Bill b=out.get(id);
   if(b!=null&&!b.state().equals(r.get("billingState")))heard(a,id,b);
  }
  return out;
 }

 // ---------------------------------------------------------------- the mark "sold without a prescription"
 private static String searchable(String s){return s==null?"":java.text.Normalizer.normalize(s,java.text.Normalizer.Form.NFD).replaceAll("\\p{M}","").toLowerCase(Locale.ROOT);}
 /**
  * The medicines that can be sold now, with what is free of each; {@code all}: every approved medicine, with its mark, for the person who marks. One item
  * for each unit a medicine is kept in. At most {@value #FOUND} items; total says how many there are. {@code codes}: up to {@value #CODES} medicine codes or
  * entry ids, comma between; then every approved one of them is answered with its mark, whatever the limit.
  */
 public Map<String,Object> medicines(Actor a,String q,boolean every,String codes){
  Set<String> only=codes==null||codes.isBlank()?null:new HashSet<>(List.of(codes.split(",")));
  if(only!=null){if(only.size()>CODES)throw new Violation("malformed_request");only.forEach(c->Domain.code(c,"invalid_code"));}
  boolean all=every||only!=null;
  if(q!=null&&q.length()>80)throw new Violation("malformed_request");
  db.scoped(a,()->{mayRead(a);return true;});
  List<Entry> list=medicinesList(a);
  List<String> words=Arrays.stream(searchable(q).split("\\s+")).filter(w->!w.isEmpty()).toList();
  Set<String> byName=MedicineCodes.controlledByName(list);
  return db.scoped(a,()->{
   int most=number(MAX_QUANTITY,QUANTITY_SHIPPED);boolean on=on();
   Map<String,Boolean> sold=new HashMap<>();Map<String,Map<String,Object>> waiting=new HashMap<>();
   for(var r:db.rows("SELECT mark_id,product_code,sold,state,reason,asked_by,asked_at FROM "+S+"counter_sale_marks WHERE state IN ('IN_FORCE','WAITING') ORDER BY asked_at")){
    if("WAITING".equals(r.get("state")))waiting.put((String)r.get("productCode"),m("markId",r.get("markId"),"reason",r.get("reason"),"askedBy",r.get("askedBy"),"askedAt",r.get("askedAt"),"own",a.id().equals(Db.uuid(r.get("askedBy")))));
    else sold.put((String)r.get("productCode"),(Boolean)r.get("sold"));
   }
   Set<String> controlled=new HashSet<>(byName);
   for(var r:db.rows("SELECT DISTINCT config_key FROM "+S+"governed_config_versions WHERE kind='PRODUCT_CONTROL' AND status IN ('ACTIVE','RETIRED') AND body->>'controlled'='true'"))controlled.add((String)r.get("configKey"));
   Map<Key,BigDecimal> free=free(null);
   Map<String,Map<String,BigDecimal>> freeByCode=new HashMap<>();
   free.forEach((k,v)->freeByCode.computeIfAbsent(k.code(),c->new TreeMap<>()).put(k.unit(),v));
   List<Map<String,Object>> found=new ArrayList<>();
   for(Entry e:list){
    if(!e.approved()||only!=null&&!only.contains(e.id())&&!only.contains(e.code()))continue;
    String text=searchable(e.name()+" "+e.nameFr()+" "+e.form()+" "+e.code()+" "+e.id());
    if(!words.stream().allMatch(text::contains))continue;
    MedicineCodes.Match match=MedicineCodes.match(list,e.id());
    boolean never=match.ambiguous()||match.codes().stream().anyMatch(controlled::contains),marked=match.codes().stream().anyMatch(c->Boolean.TRUE.equals(sold.get(c)));
    if(!all&&(never||!marked))continue;
    Map<String,BigDecimal> units=new TreeMap<>();
    for(String c:match.codes())freeByCode.getOrDefault(c,Map.of()).forEach((u,v)->units.merge(u,v,BigDecimal::add));
    units.values().removeIf(v->v.signum()<=0);
    if(!all&&units.isEmpty())continue;
    Map<String,Object> wish=match.codes().stream().map(waiting::get).filter(Objects::nonNull).findFirst().orElse(null);
    for(var u:units.isEmpty()?Collections.<Map.Entry<String,BigDecimal>>singletonList(new AbstractMap.SimpleEntry<>(null,BigDecimal.ZERO)):units.entrySet())
     found.add(m("productCode",e.id(),"code",e.code(),"name",e.display()==null?e.code():e.display(),"nameFr",e.nameFr(),"unit",u.getKey(),"available",plain(u.getValue()),"maxQuantity",most,
      "sold",marked,"controlled",never,"waiting",wish));
   }
   found.sort(Comparator.comparing(r->searchable((String)r.get("name"))));
   return m("items",found.stream().limit(only==null?FOUND:Long.MAX_VALUE).toList(),"total",found.size(),"on",on,"mayMark",jobAs(a,"MARKERS")!=null,"secondPersonForMark",yes(MARK_SECOND_PERSON,false));
  });
 }

 /** Marks a medicine as sold without a prescription, or takes the mark off, with the reason. Never a controlled medicine. 202: the mark waits for a second person. */
 public Reply mark(Actor a,UUID key,String productCode,Mark b){
  if(b.sold()==null)throw new Violation("malformed_request");
  String given=Domain.code(productCode,"invalid_code"),reason=Domain.text(b.reason(),3,300,"invalid_text").strip();
  boolean sold=b.sold();
  List<Entry> list=medicinesList(a);
  return db.command(a,key,"counter_sale.mark",List.of(given,b),()->{
   String as=mustHold(a,"MARKERS");
   oneAtATime(a);
   String product=MedicineCodes.toSave(list,given);
   Entry entry=MedicineCodes.named(list,product);
   if(sold&&(entry==null||!entry.approved()))throw new Violation("medicine_not_on_list",List.of(given));
   List<String> codes=MedicineCodes.match(list,product).codes();
   if(sold==(markInForce(codes)!=null))throw new Violation("counter_sale_mark_unchanged");
   if(sold)people.neverControlled(a,list,Set.of(product),"counter_sale_controlled");
   boolean waits=sold&&yes(MARK_SECOND_PERSON,false);
   if(waits&&!db.rows("SELECT 1 FROM "+S+"counter_sale_marks WHERE state='WAITING' AND product_code IN ("+marks(codes.size())+")",codes.toArray()).isEmpty())throw new Violation("proposal_already_waiting");
   if(!waits)replace(codes);
   UUID id=UUID.randomUUID();String state=waits?"WAITING":"IN_FORCE";
   db.jdbc.update("INSERT INTO "+S+"counter_sale_marks(mark_id,cell_id,facility_id,product_code,sold,reason,state,second_person_needed,marker_jobs,asked_by,asked_as,command_id) VALUES (?,?,?,?,?,?,?,?,'',?,?,?)",
    id,a.cell(),a.facility(),product,sold,reason,state,waits,a.id(),as,key);
   db.audit(a,key,"COUNTER_SALE_MARK",id,waits?"ASKED":sold?"MARKED":"MARK_TAKEN_OFF",null,state,m("productCode",product,"sold",sold,"reason",reason,"job",as));
   return new Reply(waits?202:201,m("markId",id,"productCode",product,"sold",sold,"state",state));
  });
 }
 private void replace(List<String> codes){
  db.jdbc.update("UPDATE "+S+"counter_sale_marks SET state='REPLACED' WHERE state='IN_FORCE' AND product_code IN ("+marks(codes.size())+")",codes.toArray());
 }
 /** Another person in a marking job agrees with a mark that waits, or refuses it with a reason. The person who asked may only take it back. */
 public Reply decideMark(Actor a,UUID key,UUID id,MarkDecision b){
  if(b.approve()==null)throw new Violation("malformed_request");
  String note=optional(b.note(),3,300);
  List<Entry> list=medicinesList(a);
  return db.command(a,key,"counter_sale.mark_decide",List.of(id,b),()->{
   String as=mustHold(a,"MARKERS");
   oneAtATime(a);
   Map<String,Object> mark=db.one("SELECT product_code,state,asked_by,second_person_needed FROM "+S+"counter_sale_marks WHERE mark_id=? FOR UPDATE",id);
   if(!"WAITING".equals(mark.get("state")))throw new Violation("invalid_transition");
   boolean own=a.id().equals(Db.uuid(mark.get("askedBy"))),secondPersonNeeded=Boolean.TRUE.equals(mark.get("secondPersonNeeded"));
   if(own&&secondPersonNeeded&&b.approve())throw new Violation("approver_must_be_independent");
   if(!own&&!b.approve()&&note==null)throw new Violation("reason_required");
   String product=(String)mark.get("productCode"),to=b.approve()?"IN_FORCE":"REFUSED";
   if(b.approve()){
    people.neverControlled(a,list,Set.of(product),"counter_sale_controlled");
    replace(MedicineCodes.match(list,product).codes());
   }
   db.jdbc.update("UPDATE "+S+"counter_sale_marks SET state=?,decided_by=?,decided_as=?,decided_at=?,decision_note=? WHERE mark_id=?",to,a.id(),as,db.ts(db.now()),note,id);
   db.audit(a,key,"COUNTER_SALE_MARK",id,b.approve()?"APPROVED":"REFUSED","WAITING",to,m("productCode",product,"job",as));
   return new Reply(200,m("markId",id,"productCode",product,"sold",true,"state",to));
  });
 }
}
