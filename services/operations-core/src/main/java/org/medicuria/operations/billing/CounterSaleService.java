package org.medicuria.operations.billing;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.medicuria.operations.api.FacilitySettingValues;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;
import org.springframework.stereotype.Service;

/**
 * The bill of a pharmacy counter sale: medicines sold to a customer who is not a patient (V1900). The pharmacy names the sale and its medicines; the
 * prices come from the same medicine price list as the prescriptions, never from the caller. The bill is an ordinary one: one account of the kind
 * COUNTER_SALE with the sale as its reference, charges, an issued invoice, then the cashier's payment, receipt, refund, shift and journals. There is no
 * second money path, and an answer is always read from the bill as it stands.
 */
@Service
public class CounterSaleService {
 static final String KIND="COUNTER_SALE";
 /** Governed M19 settings: counter sales are billed at all (ships 1). Discounts on them (ships 0) are checked by PostgreSQL (V1900). */
 static final String ACCEPTED="counter_sales_accepted",CANCEL_SECOND="counter_sale_cancel_second_person";
 /** Shown wherever a list or a paper names the patient, when the customer gave no name. */
 static final String NO_NAME="Counter sale / Vente au comptoir";
 static final String CANCEL_NEEDS_SECOND="counter_sale_cancel_needs_second_person";
 static final int MAX_LINES=100,MAX_READ=100;
 private static final String T="medicuria_operations.";
 private final BillingCore core;
 private final BillingService billing;
 private final ChargeCaptureService capture;
 public CounterSaleService(BillingCore core,BillingService billing,ChargeCaptureService capture){this.core=core;this.billing=billing;this.capture=capture;}

 private record SaleLine(int lineNo,String productCode,String description,int quantity){}

 /**
  * Bills a sale. The sale is its own key: a repeat, by whoever, answers the same bill as it stands now (also after the hospital stopped counter sales),
  * and another content under the same sale is refused. Everything is written in one transaction or not at all, so a sale refused for a missing price
  * leaves nothing behind and may be sent again once the price is set.
  */
 public Map<String,Object> create(Cmd c,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();require(a,"m19:counter_sale");
  Body b=Body.of(raw,"saleId","customerName","customerPhone","lines");
  UUID sale=b.uuid("saleId");
  if(!sale.equals(c.id()))throw BillingException.bad("idempotency_key_is_not_the_sale");
  String name=b.optText("customerName",200),phone=b.optText("customerPhone",40);
  List<SaleLine> lines=lines(raw.get("lines"));
  String hash=BillingCore.fingerprint("counter.sale","customer",name,"phone",phone,"lines",lines);
  return core.scoped(a,()->{
   lock(a,sale);
   Map<String,Object> existing=account(a,sale);
   if(existing!=null){
    if(!hash.equals(String.valueOf(existing.get("sale_request_hash")).trim()))throw BillingException.conflict("idempotency_collision");
    return answer(a,sale);
   }
   if(FacilitySettingValues.number(core.jdbc,a.cell(),a.facility(),"M19",ACCEPTED)==0)throw BillingException.conflict("counter_sales_off");
   Map<SaleLine,String> codes=new LinkedHashMap<>();Set<String> currencies=new TreeSet<>(),missing=new LinkedHashSet<>();
   for(SaleLine l:lines)capture.mapping(a,"DISPENSE",l.productCode()).filter(m->priced(a,(String)m.get("code"))).ifPresentOrElse(m->{
    codes.put(l,(String)m.get("code"));currencies.add(m.get("currency").toString().trim());
   },()->missing.add(l.productCode()));
   if(!missing.isEmpty())throw BillingException.notConfigured("counter_sale_price_missing",Map.of("productCodes",List.copyOf(missing)));
   if(currencies.size()>1)throw BillingException.conflict("counter_sale_mixed_currency");
   UUID accountId=open(c,sale,name,phone,currencies.iterator().next(),hash);
   OperationWorkflow.Actor pricing=ChargeCaptureService.principal(a.cell(),a.facility()),books=ConsultationFeeService.principal(a.cell(),a.facility());
   for(SaleLine l:lines){
    Map<String,Object> body=new LinkedHashMap<>();
    body.put("accountId",accountId.toString());body.put("chargeCode",codes.get(l));body.put("quantity",l.quantity());
    body.put("sourceKind",KIND);body.put("sourceRef",sale+":"+l.lineNo());body.put("notes",l.description());
    UUID charge=UUID.fromString((String)billing.capture(new Cmd(pricing,step(sale,"charge|"+l.lineNo())),body).get("chargeId"));
    billing.post(new Cmd(books,step(sale,"post|"+l.lineNo())),charge,Map.of());
   }
   // Every amount is the approved price, so the service drafts and the seller issues: two identities, as when a cashier collects a posted charge.
   UUID invoice=UUID.fromString((String)billing.draftInvoice(new Cmd(books,step(sale,"draft")),accountId).get("invoiceId"));
   billing.issueInvoice(new Cmd(as(a,"m19:issue"),step(sale,"issue")),invoice,Map.of());
   return answer(a,sale);
  });
 }
 /** The bill of a sale as it stands now. */
 public Map<String,Object> read(OperationWorkflow.Actor a,UUID sale){
  require(a,"m19:counter_sale");
  return core.scoped(a,()->answer(a,sale));
 }
 /** The bills of several sales at once, for a list of the pharmacy: one query whatever their number. A sale this hospital does not know is left out. */
 public Map<String,Object> readMany(OperationWorkflow.Actor a,String ids){
  require(a,"m19:counter_sale");
  Set<UUID> sales=new LinkedHashSet<>();
  try{for(String s:(ids==null?"":ids).split(",",MAX_READ+1))sales.add(UUID.fromString(s.strip()));}
  catch(IllegalArgumentException e){throw BillingException.bad("invalid_ids");}
  if(sales.size()>MAX_READ)throw BillingException.bad("invalid_ids");
  return core.scoped(a,()->{
   boolean checked=waitsForTheCheck(a);
   return Map.of("items",bills(a,sales).stream().map(b->answer(b,checked)).toList());
  });
 }
 /**
  * Cancels the bill of a sale nobody paid. Who may is the hospital's pick (M19 counter_sale_cancel_by, {@link MoneyHands}). Refused once money was taken
  * and not given back, or while a payment is under way: that is a refund. A repeat answers the cancelled bill. The bill is cancelled and its charges are
  * reversed in the books; one on which money came and went, or which carries a credit note, cannot be cancelled and is closed by a credit note of the rest.
  * Where the hospital wants a second person (counter_sale_cancel_second_person 1) nothing is cancelled here: the picked job asks with a cancellation
  * request ({@link BillingService#requestCancellation}) and another person decides it.
  */
 public Map<String,Object> cancel(Cmd c,UUID sale,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();require(a,"m19:counter_sale","m19:cashier","m19:finance_manager","m19:cash_bank_read");
  Body b=Body.of(raw,"reason");String reason=b.text("reason",240);
  return core.scoped(a,()->{
   lock(a,sale);
   UUID invoice=(UUID)bill(a,sale).get("invoice_id");
   MoneyHands.require(core,a,MoneyHands.SALE_CANCEL);
   // Read again under the lock of the bill: a payment, a refund or the decision of another person may have come first.
   Map<String,Object> inv=billing.lockInvoice(a,invoice);
   if("CANCELLED".equals(state(bill(a,sale),false)))return answer(a,sale);
   if(n(inv,"paid_minor")>0||payments(a,invoice,"'INITIATED','UNKNOWN_PENDING_LOOKUP'"))throw BillingException.conflict("counter_sale_paid");
   if(secondPerson(core,a))throw BillingException.conflict(CANCEL_NEEDS_SECOND);
   if(n(inv,"credited_minor")>0||payments(a,invoice,"'CONFIRMED'"))billing.creditRestOfSale(c,inv,reason);
   else billing.cancelInvoice(new Cmd(as(a,"m19:cancel_invoice"),step(sale,"cancel|"+c.id())),invoice,Map.of("reason",reason));
   return answer(a,sale);
  });
 }
 /** The command of a cancellation sent without a key: the sale itself, which can be cancelled once. */
 static UUID cancelKey(UUID sale){return step(sale,"cancel");}

 // ------------------------------------------------------------------ parts
 /** Does the cancellation of an unpaid counter sale take two people in this hospital? PostgreSQL stamps and checks the same rule (V1900). */
 static boolean secondPerson(BillingCore core,OperationWorkflow.Actor a){return FacilitySettingValues.number(core.jdbc,a.cell(),a.facility(),"M19",CANCEL_SECOND)==1;}
 /** One of these rights. Which of their holders may do the step is said by the hospital's own setting afterwards. */
 static void require(OperationWorkflow.Actor a,String... any){
  for(String p:any)if(a.permissions().contains(p))return;
  a.require(any[0]);
 }
 /** The same person, with the one right of the step the service takes for them; their own rights stay, so the hospital's picks still read them. */
 private static OperationWorkflow.Actor as(OperationWorkflow.Actor a,String right){
  Set<String> p=new HashSet<>(a.permissions());p.add(right);
  return new OperationWorkflow.Actor(a.actor(),a.cell(),a.facility(),Set.copyOf(p));
 }
 private static UUID step(UUID sale,String s){return UUID.nameUUIDFromBytes(("m19-counter-sale|"+sale+"|"+s).getBytes(StandardCharsets.UTF_8));}
 private static long n(Map<String,Object> m,String k){return ((Number)m.get(k)).longValue();}
 /** One request at a time for a sale. */
 private void lock(OperationWorkflow.Actor a,UUID sale){
  core.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended('m19.counter_sale|'||?::text||?::text,0))::text",a.facility().toString(),sale.toString());
 }
 @SuppressWarnings("unchecked") private static List<SaleLine> lines(Object raw){
  if(!(raw instanceof List<?> l)||l.isEmpty()||l.size()>MAX_LINES)throw BillingException.bad("invalid_lines");
  List<SaleLine> out=new ArrayList<>();Set<Integer> seen=new HashSet<>();
  for(Object o:l){
   if(!(o instanceof Map<?,?> m))throw BillingException.bad("invalid_lines");
   Map<String,Object> line=(Map<String,Object>)m;
   Body b=Body.of(line,"lineNo","productCode","description","quantity");
   int no=b.integer("lineNo",1,100000);
   if(!seen.add(no))throw BillingException.bad("invalid_lineNo");
   out.add(new SaleLine(no,b.text("productCode",80),b.text("description",200),quantity(line.get("quantity"))));
  }
  out.sort(Comparator.comparingInt(SaleLine::lineNo));
  return List.copyOf(out);
 }
 /** Whole units only, as for the medicines of a prescription. The pharmacy may write 10 as 10.0000. */
 private static int quantity(Object raw){
  BigDecimal q;
  try{q=raw instanceof Number||raw instanceof String?new BigDecimal(raw.toString().strip()):null;}catch(NumberFormatException e){q=null;}
  if(q==null||q.signum()<=0||q.compareTo(BigDecimal.valueOf(100000))>0)throw BillingException.bad("invalid_quantity");
  try{return q.intValueExact();}catch(ArithmeticException e){throw BillingException.notConfigured("quantity_not_whole");}
 }
 private boolean priced(OperationWorkflow.Actor a,String code){
  return Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM "+T+"m19_tariff_prices WHERE cell_id=? AND facility_id=? AND charge_code=? AND status='ACTIVE' AND unit_price_minor>0 "+
   "AND effective_from<=clock_timestamp() AND (effective_until IS NULL OR effective_until>clock_timestamp()))",Boolean.class,a.cell(),a.facility(),code));
 }
 /** The account of the sale and the name the lists and papers show. The name is the customer's own or {@link #NO_NAME}: no patient service is asked. */
 private UUID open(Cmd c,UUID sale,String name,String phone,String currency,String hash){
  OperationWorkflow.Actor a=c.actor();UUID id=UUID.randomUUID();
  core.jdbc.update("INSERT INTO "+T+"m19_accounts(cell_id,facility_id,account_id,patient_ref,currency,created_by,account_kind,customer_name,customer_phone,sale_request_hash) VALUES(?,?,?,?,?,?,?,?,?,?)",
   a.cell(),a.facility(),id,sale,currency,a.actor(),KIND,name,phone,hash);
  core.jdbc.update("INSERT INTO "+T+"m19_patient_labels(cell_id,facility_id,patient_ref,display_name) VALUES(?,?,?,?)",a.cell(),a.facility(),sale,name==null?NO_NAME:name);
  core.event(c,"ACCOUNT",id,"OPENED",null,"OPEN",null,Map.of("currency",currency,"accountKind",KIND,"saleId",sale.toString()));
  return id;
 }
 private Map<String,Object> account(OperationWorkflow.Actor a,UUID sale){
  List<Map<String,Object>> r=core.jdbc.queryForList("SELECT * FROM "+T+"m19_accounts WHERE cell_id=? AND facility_id=? AND patient_ref=? AND account_kind='COUNTER_SALE'",a.cell(),a.facility(),sale);
  return r.isEmpty()?null:r.getFirst();
 }
 /** The bills of these sales, each with its account (made together, in one transaction), its lines and what waits on it. */
 private List<Map<String,Object>> bills(OperationWorkflow.Actor a,Collection<UUID> sales){
  return core.jdbc.queryForList("SELECT k.patient_ref AS sale_id,k.status AS account_status,i.invoice_id,i.invoice_number,i.status,i.currency,i.total_minor,i.paid_minor,i.credited_minor,"+
   "EXISTS(SELECT 1 FROM "+T+"m19_refunds r WHERE r.cell_id=i.cell_id AND r.facility_id=i.facility_id AND r.invoice_id=i.invoice_id AND r.status='APPROVED') AS refund_promised,"+
   "EXISTS(SELECT 1 FROM "+T+"m19_cancellation_requests q WHERE q.cell_id=i.cell_id AND q.facility_id=i.facility_id AND q.invoice_id=i.invoice_id AND q.status='REQUESTED') AS cancellation_asked,"+
   PaymentClearance.UNCHECKED_MONEY+" AS unchecked,"+
   "(SELECT jsonb_build_object('lines',jsonb_agg(jsonb_build_array(n.line_no,c.unit_price_minor,c.net_minor+c.tax_minor) ORDER BY n.line_no))::text FROM "+T+"m19_charges c "+
   "CROSS JOIN LATERAL (SELECT split_part(c.source_ref,':',2)::int AS line_no) n WHERE c.cell_id=k.cell_id AND c.facility_id=k.facility_id AND c.account_id=k.account_id AND c.source_kind='COUNTER_SALE') AS lines "+
   "FROM "+T+"m19_accounts k JOIN LATERAL (SELECT x.* FROM "+T+"m19_invoices x WHERE x.cell_id=k.cell_id AND x.facility_id=k.facility_id AND x.account_id=k.account_id ORDER BY x.drafted_at,x.invoice_id LIMIT 1) i ON true "+
   "WHERE k.cell_id=? AND k.facility_id=? AND k.account_kind='COUNTER_SALE' AND k.patient_ref=ANY(?::uuid[]) ORDER BY array_position(?::uuid[],k.patient_ref)",
   a.cell(),a.facility(),array(sales),array(sales));
 }
 private static String[] array(Collection<UUID> ids){return ids.stream().map(UUID::toString).toArray(String[]::new);}
 private Map<String,Object> bill(OperationWorkflow.Actor a,UUID sale){
  List<Map<String,Object>> r=bills(a,List.of(sale));
  if(r.isEmpty())throw BillingException.notFound("not_found");
  return r.getFirst();
 }
 private boolean payments(OperationWorkflow.Actor a,UUID invoice,String states){
  return Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM "+T+"m19_payments WHERE cell_id=? AND facility_id=? AND invoice_id=? AND status IN("+states+"))",Boolean.class,a.cell(),a.facility(),invoice));
 }
 /** Does the hospital let services wait for the check of a transfer (services_accept_unverified_transfer 0)? */
 private boolean waitsForTheCheck(OperationWorkflow.Actor a){return FacilitySettingValues.number(core.jdbc,a.cell(),a.facility(),"M19",ServicePayments.TRANSFER_SETTING)==0;}
 /**
  * NOT_PAID, PART_PAID, PAID or CANCELLED. A bill whose money was all given back or credited is CANCELLED: nothing may be handed over on it. While the
  * hospital lets services wait for the check of a transfer, an unchecked one is NOT_PAID, as for a prescription. Money that an approved refund has
  * promised back no longer pays the medicines: the bill is PART_PAID until the cashier has given it back.
  */
 private static String state(Map<String,Object> bill,boolean checked){
  String status=(String)bill.get("status");long paid=n(bill,"paid_minor");
  if("CANCELLED".equals(status)||"CLOSED".equals(bill.get("account_status"))||paid==0&&n(bill,"credited_minor")>=n(bill,"total_minor"))return "CANCELLED";
  if("SETTLED".equals(status)){
   if(checked&&Boolean.TRUE.equals(bill.get("unchecked")))return "NOT_PAID";
   return Boolean.TRUE.equals(bill.get("refund_promised"))?"PART_PAID":"PAID";
  }
  return paid>0?"PART_PAID":"NOT_PAID";
 }
 private Map<String,Object> answer(OperationWorkflow.Actor a,UUID sale){return answer(bill(a,sale),waitsForTheCheck(a));}
 private Map<String,Object> answer(Map<String,Object> bill,boolean checked){
  Map<String,Object> out=new LinkedHashMap<>();String state=state(bill,checked);
  out.put("saleId",bill.get("sale_id").toString());out.put("state",state);out.put("invoiceId",bill.get("invoice_id").toString());out.put("invoiceNumber",bill.get("invoice_number"));
  out.put("currency",bill.get("currency").toString().trim());out.put("totalMinor",n(bill,"total_minor"));
  out.put("cancellationAsked",!"CANCELLED".equals(state)&&Boolean.TRUE.equals(bill.get("cancellation_asked")));
  List<Map<String,Object>> lines=new ArrayList<>();
  for(Object o:(List<?>)core.decode((String)bill.get("lines")).get("lines")){
   List<?> l=(List<?>)o;Map<String,Object> line=new LinkedHashMap<>();
   line.put("lineNo",((Number)l.get(0)).intValue());line.put("unitPriceMinor",((Number)l.get(1)).longValue());line.put("totalMinor",((Number)l.get(2)).longValue());
   lines.add(line);
  }
  out.put("lines",lines);
  return out;
 }
}
