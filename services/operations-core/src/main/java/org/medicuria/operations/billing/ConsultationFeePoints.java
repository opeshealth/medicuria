package org.medicuria.operations.billing;

import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.util.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Which consultation fee an arrival owes (V1321). The fee stays ONE item per arrival; only its source code says where the patient consults:
 * {@code POINT:VISIT_TYPE} (for example CARDIOLOGY_CONSULT:FOLLOW_UP), {@code POINT}, or {@link #GENERAL} when the point is not known. The hospital's
 * ACTIVE service mappings of kind {@link ConsultationFeeService#KIND} decide the price: the most specific mapping wins and {@link #GENERAL} is the
 * fallback ({@link #candidates}), so a point without a mapping pays the general fee. No point, visit type or amount is named in code.
 *
 * <p>Works for both charge points. The visit reference is the reception arrival (RECEPTION) or the triage case (TRIAGE). The point is that of the
 * visit's queue ticket when there is one (staff may have sent the patient elsewhere), otherwise the point reception chose. A triage case takes the
 * patient's latest identified arrival within the governed window {@link ConsultationFeeService#WINDOW_SETTING}, as the payment clearance does.
 *
 * <p>When the point changes before anything is paid, the unpaid fee is reversed and the right one captured in one transaction. Once money, an insurer's
 * share, a credit note, a dispute, a discount or a bill made by a person is on the fee, it is never changed by itself: the change is
 * audited once and the fee carries {@link #KEPT} as its reason on the consultation fee list. An arrival reception cancelled loses its unpaid fee, so registering the patient again at the
 * right point leaves one fee.
 */
@Component
public class ConsultationFeePoints {
 private static final Logger LOG=LoggerFactory.getLogger(ConsultationFeePoints.class);
 /** Source code of the general consultation fee: the mapping used when the point is unknown or has no fee of its own. */
 static final String GENERAL="ARRIVAL";
 /** Reason shown on a fee that was left as it is although the consultation point changed. */
 static final String KEPT="fee_kept_after_point_change";
 private static final int PAGE=500;
 private static final String T="medicuria_operations.";

 /**
  * What the clinical side knows of each visit, read with the capture worker's read-only login. Parameters: tenant, facility, visit refs, window
  * hours, oldest arrival time. A ticket is followed for a reception arrival only when it is the patient's only arrival in the window: with two
  * arrivals (two services on one day) each keeps the point reception chose, so one ticket never prices both. The consultation that started first
  * decides, so a later referral to another doctor does not change the fee of the visit.
  */
 static final String SQL="WITH s AS (SELECT ?::uuid AS tenant,?::uuid AS facility,?::uuid[] AS refs,make_interval(hours=>?) AS span,?::timestamptz AS since) "+
  "SELECT a.arrival_id AS ref,COALESCE(t.code,p.code) AS point,a.visit_type,a.state='CANCELLED' AS cancelled,CASE WHEN a.state='CANCELLED' THEN a.updated_by END AS cancelled_by "+
  "FROM s JOIN consultation_arrivals a ON a.tenant_id=s.tenant AND a.facility_id=s.facility AND a.arrival_id=ANY(s.refs) "+
  "JOIN consultation_points p ON p.tenant_id=a.tenant_id AND p.facility_id=a.facility_id AND p.point_id=a.point_id "+
  "LEFT JOIN LATERAL (SELECT tp.code FROM consultation_queue_entries q JOIN consultation_points tp ON tp.tenant_id=q.tenant_id AND tp.facility_id=q.facility_id AND tp.point_id=q.point_id "+
  "WHERE q.tenant_id=a.tenant_id AND q.facility_id=a.facility_id AND q.patient_id=a.patient_id AND q.state<>'REMOVED' AND q.queued_at>=a.recorded_at AND q.queued_at<a.recorded_at+s.span "+
  "AND NOT EXISTS(SELECT 1 FROM consultation_arrivals o WHERE o.tenant_id=a.tenant_id AND o.facility_id=a.facility_id AND o.patient_id=a.patient_id AND o.arrival_id<>a.arrival_id "+
  "AND o.state='REGISTERED' AND o.recorded_at>a.recorded_at-s.span AND o.recorded_at<a.recorded_at+s.span) "+
  "ORDER BY (q.started_at IS NULL),q.started_at,q.queued_at DESC,q.entry_id LIMIT 1) t ON true "+
  "UNION ALL "+
  "SELECT e.case_id,COALESCE(t.code,r.code),r.visit_type,false,NULL::uuid "+
  "FROM s JOIN medicuria_triage_secure_outbox_quarantine e ON e.tenant_id=s.tenant AND e.facility_id=s.facility AND e.event_type='ARRIVAL' AND e.created_at>=s.since AND e.case_id=ANY(s.refs) "+
  "LEFT JOIN LATERAL (SELECT tp.code FROM consultation_queue_entries q JOIN consultation_points tp ON tp.tenant_id=q.tenant_id AND tp.facility_id=q.facility_id AND tp.point_id=q.point_id "+
  "WHERE q.tenant_id=e.tenant_id AND q.facility_id=e.facility_id AND q.patient_id=e.patient_id AND q.triage_case_id=e.case_id AND q.state<>'REMOVED' "+
  "ORDER BY (q.started_at IS NULL),q.started_at,q.queued_at DESC,q.entry_id LIMIT 1) t ON true "+
  "LEFT JOIN LATERAL (SELECT ap.code,a.visit_type FROM consultation_arrivals a JOIN consultation_points ap ON ap.tenant_id=a.tenant_id AND ap.facility_id=a.facility_id AND ap.point_id=a.point_id "+
  "WHERE a.tenant_id=e.tenant_id AND a.facility_id=e.facility_id AND a.patient_id=e.patient_id AND a.state='REGISTERED' AND a.recorded_at<=e.created_at AND a.recorded_at>e.created_at-s.span "+
  "ORDER BY a.recorded_at DESC,a.arrival_id LIMIT 1) r ON true";

 /** One visit as the clinical side sees it now; {@code point} is null when no consultation point is known yet, {@code cancelledBy} is who removed the ticket. */
 record Seen(UUID visitRef,String point,String visitType,boolean cancelled,UUID cancelledBy){
  Seen(UUID visitRef,String point,String visitType,boolean cancelled){this(visitRef,point,visitType,cancelled,null);}
  /** The source code this visit should carry, or null while its point is unknown. */
  String sourceCode(){return point==null?null:visitType==null?point:point+":"+visitType;}
 }
 /** The mappings to try for an arrival, most specific first: point and visit type, the point, the general fee. */
 static List<String> candidates(String sourceCode){
  LinkedHashSet<String> out=new LinkedHashSet<>();out.add(sourceCode);
  int cut=sourceCode.indexOf(':');
  if(cut>0)out.add(sourceCode.substring(0,cut));
  out.add(GENERAL);
  return List.copyOf(out);
 }

 private final BillingCore core;
 private final BillingService billing;
 private final ChargeCaptureService capture;
 public ConsultationFeePoints(BillingCore core,BillingService billing,ChargeCaptureService capture){this.core=core;this.billing=billing;this.capture=capture;}

 /** The capture service principal, allowed here to take back a fee that nobody has paid. Not a person. */
 private static OperationWorkflow.Actor principal(UUID cell,UUID facility){
  return new OperationWorkflow.Actor(ChargeCaptureService.CAPTURE_PRINCIPAL,cell,facility,Set.of("m19:capture","m19:post","m19:reverse_charge","m19:cancel_invoice"));
 }
 private static Cmd cmd(OperationWorkflow.Actor a,String step,UUID charge){
  // Keyed on the charge being replaced: a charge is replaced once, so going back to an earlier point is a new command, and a retry is a replay.
  return new Cmd(a,UUID.nameUUIDFromBytes(("m19-fee-point|"+step+"|"+charge).getBytes(StandardCharsets.UTF_8)));
 }

 /** Brings the fees of the window in line with where the patients consult. Run before pricing. Returns how many items changed. */
 int refresh(ChargeCaptureWorker.Settings s,ReceptionArrivalCharges.Opener source)throws SQLException{
  OperationWorkflow.Actor a=principal(s.cell(),s.facility());
  int hours=(int)(long)core.scoped(a,()->org.medicuria.operations.FacilitySettings.number(core.jdbc,s.cell(),s.facility(),"M19",ConsultationFeeService.WINDOW_SETTING));
  List<Map<String,Object>> items=core.scoped(a,()->core.jdbc.queryForList("SELECT b.source_ref,b.source_code,b.occurred_at FROM "+T+"m19_billable_items b "+
   "LEFT JOIN "+T+"m19_charges c ON c.cell_id=b.cell_id AND c.facility_id=b.facility_id AND c.charge_id=b.charge_id "+
   "WHERE b.cell_id=? AND b.facility_id=? AND b.source_kind=? AND b.occurred_at>clock_timestamp()-make_interval(hours=>?) AND b.service_cancelled_at IS NULL AND (b.status='UNPRICED' OR c.status<>'REVERSED') ORDER BY b.occurred_at,b.source_ref",
   s.cell(),s.facility(),ConsultationFeeService.KIND,hours));
  if(items.isEmpty())return 0;
  Map<UUID,String> stored=new HashMap<>();for(Map<String,Object> i:items)stored.put((UUID)i.get("source_ref"),(String)i.get("source_code"));
  List<Seen> changed=new ArrayList<>();
  try(Connection c=source.open();PreparedStatement p=c.prepareStatement(SQL)){
   p.setQueryTimeout(30);
   for(int from=0;from<items.size();from+=PAGE){
    List<Map<String,Object>> page=items.subList(from,Math.min(items.size(),from+PAGE));
    p.setObject(1,s.tenant());p.setObject(2,s.facility());
    p.setArray(3,c.createArrayOf("uuid",page.stream().map(i->i.get("source_ref")).toArray()));
    p.setInt(4,hours);p.setTimestamp(5,(Timestamp)page.getFirst().get("occurred_at"));
    try(ResultSet r=p.executeQuery()){
     while(r.next()){
      Seen x=new Seen(r.getObject(1,UUID.class),r.getString(2),r.getString(3),r.getBoolean(4),r.getObject(5,UUID.class));
      if(x.cancelled()||x.sourceCode()!=null&&!x.sourceCode().equals(stored.get(x.visitRef())))changed.add(x);
     }
    }
   }
  }
  int n=0;
  for(Seen x:changed){
   try{if(apply(s.cell(),s.facility(),x))n++;}
   catch(BillingException|org.medicuria.operations.domain.WorkflowViolation e){
    // Rolled back as a whole: the earlier fee stands, its reason is on the cashier's list, and the next run tries again.
    String why=e.getMessage()==null?"":e.getMessage();String reason=why.length()>80?why.substring(0,80):why;
    LOG.warn("m19 consultation fee not moved to the new point: {}",reason);
    core.scoped(a,()->core.jdbc.update("UPDATE "+T+"m19_billable_items SET reason=? WHERE cell_id=? AND facility_id=? AND source_kind=? AND source_ref=?",reason,s.cell(),s.facility(),ConsultationFeeService.KIND,x.visitRef()));
   }catch(RuntimeException e){LOG.error("m19 consultation fee point not applied: {}",e.getClass().getSimpleName());}
  }
  if(n>0)LOG.info("m19 consultation fee points updated={}",n);
  return n;
 }

 /**
  * Applies what is known of one visit to its fee, in one transaction with its audit row. Repeating it changes nothing. Returns true when something
  * was changed. The amount is always that of the ACTIVE tariff of the mapped code; nothing is charged for a visit that has no fee item.
  */
 boolean apply(UUID cell,UUID facility,Seen x){
  OperationWorkflow.Actor a=principal(cell,facility);
  return core.scoped(a,()->{
   Map<String,Object> item=core.jdbc.queryForList("SELECT source_code,status,charge_id FROM "+T+"m19_billable_items WHERE cell_id=? AND facility_id=? AND source_kind=? AND source_ref=? AND service_cancelled_at IS NULL FOR UPDATE",
    cell,facility,ConsultationFeeService.KIND,x.visitRef()).stream().findFirst().orElse(null);
   if(item==null)return false;
   String before=(String)item.get("source_code"),now=x.sourceCode()==null?before:x.sourceCode();
   if("UNPRICED".equals(item.get("status"))){
    if(now.equals(before))return false;
    // Not charged yet: the pricing pass that follows takes the fee of this point. tried_at is cleared so it does not wait for the retry pause.
    core.jdbc.update("UPDATE "+T+"m19_billable_items SET source_code=?,reason=NULL,tried_at=NULL WHERE cell_id=? AND facility_id=? AND source_kind=? AND source_ref=?",now,cell,facility,ConsultationFeeService.KIND,x.visitRef());
    return true;
   }
   UUID old=(UUID)item.get("charge_id");
   UUID account=core.jdbc.queryForObject("SELECT account_id FROM "+T+"m19_charges WHERE cell_id=? AND facility_id=? AND charge_id=?",UUID.class,cell,facility,old);
   // Same lock order as the cashier's commands (account, invoice, charge), so a payment and this change take turns.
   boolean open="OPEN".equals(core.jdbc.queryForObject("SELECT status FROM "+T+"m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=? FOR UPDATE",String.class,cell,facility,account));
   core.jdbc.queryForList("SELECT 1 FROM "+T+"m19_invoices i WHERE i.cell_id=? AND i.facility_id=? AND i.invoice_id=(SELECT c.invoice_id FROM "+T+"m19_charges c WHERE c.cell_id=? AND c.facility_id=? AND c.charge_id=?) FOR UPDATE",cell,facility,cell,facility,old);
   Map<String,Object> ch=core.jdbc.queryForMap("SELECT charge_code,status,invoice_id,discount_minor,discount_request_status FROM "+T+"m19_charges WHERE cell_id=? AND facility_id=? AND charge_id=? FOR UPDATE",cell,facility,old);
   if("REVERSED".equals(ch.get("status")))return false;
   if(x.cancelled()){
    // Reception cancelled the arrival. What was paid is given back through the ordinary refund, asked for here and decided and paid by people.
    if(!open||!untouched(a,ch))return toCorrect(a,x,old,ch);
    takeBack(a,old,ch,"arrival cancelled before payment");
    core.event(cmd(a,"cancelled",old),"CONSULTATION_FEE",x.visitRef(),"CANCELLED_WITH_ARRIVAL",(String)ch.get("charge_code"),null,null,Map.of("chargeId",old.toString()));
    return true;
   }
   if(now.equals(before))return false;
   Optional<String> target=capture.mapping(a,ConsultationFeeService.KIND,now).map(m->(String)m.get("code"));
   UUID current=old;String reason=null,action="POINT_NOTED";
   if(target.isPresent()&&!target.get().equals(ch.get("charge_code"))){
    if(open&&untouched(a,ch)){
     takeBack(a,old,ch,"consultation point changed before payment");
     Map<String,Object> body=new LinkedHashMap<>();
     body.put("accountId",account.toString());body.put("chargeCode",target.get());body.put("quantity",1);body.put("sourceKind",ConsultationFeeService.KIND);body.put("sourceRef",x.visitRef().toString());
     current=UUID.fromString((String)billing.capture(cmd(a,"capture",old),body).get("chargeId"));action="FEE_CHANGED";
    }else{reason=KEPT;action="FEE_KEPT";}
   }
   core.jdbc.update("UPDATE "+T+"m19_billable_items SET source_code=?,charge_id=?,reason=? WHERE cell_id=? AND facility_id=? AND source_kind=? AND source_ref=?",now,current,reason,cell,facility,ConsultationFeeService.KIND,x.visitRef());
   Map<String,Object> detail=new LinkedHashMap<>();
   detail.put("from",before);detail.put("to",now);detail.put("chargeId",old.toString());detail.put("newChargeId",current.toString());
   // A fresh id: the same visit may be sent back and forth, and each change is its own audit row.
   core.event(new Cmd(a,UUID.randomUUID()),"CONSULTATION_FEE",x.visitRef(),action,cut(before),cut(now),null,detail);
   return true;
  });
 }

 /**
  * The cancelled arrival's fee is on a bill that carries money or a decision: it goes on the cashier's list of cancelled services
  * ({@link CancelledServices#toCorrect}) until a refund or a credit note has corrected the bill, and its refund is asked for in the same transaction
  * ({@link #askRefund}). A fee not on an issued bill waits for the person working on it.
  */
 private boolean toCorrect(OperationWorkflow.Actor a,Seen x,UUID charge,Map<String,Object> ch){
  // Held to the end: a cashier's refund or credit note of the same bill waits, so the money is never asked back twice.
  if(ch.get("invoice_id")!=null)billing.lockInvoice(a,(UUID)ch.get("invoice_id"));
  if(ch.get("invoice_id")==null||!Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT status IN('ISSUED','SETTLED') FROM "+T+"m19_invoices WHERE cell_id=? AND facility_id=? AND invoice_id=?",Boolean.class,a.cell(),a.facility(),ch.get("invoice_id"))))return false;
  core.jdbc.update("UPDATE "+T+"m19_billable_items SET service_cancelled_at=clock_timestamp(),cancel_outcome='TO_CORRECT' WHERE cell_id=? AND facility_id=? AND source_kind=? AND source_ref=?",a.cell(),a.facility(),ConsultationFeeService.KIND,x.visitRef());
  core.event(cmd(a,"to-correct",charge),"BILLABLE_ITEM",x.visitRef(),"SERVICE_CANCELLED","CHARGED","TO_CORRECT","m19.cancelled_service.to_correct",Map.of("kind",ConsultationFeeService.KIND,"chargeId",charge.toString()));
  // On a savepoint: a request the database refuses never takes the fee off the cashier's list, where a person then asks for it.
  try{core.nested(()->askRefund(a,x,charge,(UUID)ch.get("invoice_id")));}
  catch(RuntimeException e){LOG.warn("m19 refund of a removed ticket not asked for, it stays on the list: {}",e.getClass().getSimpleName());}
  return true;
 }
 /** Why the money is given back, as the cashier, the approver and the credit note read it. */
 static final String REMOVED="Ticket removed at reception / Ticket retiré à l’accueil";
 /**
  * Asks for the money of a removed ticket back, as the cashier would ({@link CashierService#requestRefund} with correctBill): an ordinary REQUESTED refund, decided
  * and paid out by people under the same rules. The person who removed the ticket counts as the one who asked, so they cannot decide it. Asked once: the item is
  * marked cancelled in the same transaction. Only for a bill settled by money that has arrived and that nobody has corrected yet, and only for the whole fee;
  * an insurer's share, a deposit, a transfer not checked yet or an earlier refund leaves the entry on the list for a person.
  */
 private void askRefund(OperationWorkflow.Actor a,Seen x,UUID charge,UUID invoice){
  List<Map<String,Object>> fee=core.jdbc.queryForList("SELECT c.net_minor+c.tax_minor AS fee FROM "+T+"m19_charges c JOIN "+T+"m19_invoices i ON i.cell_id=c.cell_id AND i.facility_id=c.facility_id AND i.invoice_id=c.invoice_id "+
   "WHERE c.cell_id=? AND c.facility_id=? AND c.charge_id=? AND i.status='SETTLED' AND i.payer_allocated_minor=0 AND i.credited_minor=0 AND NOT i.dispute_open "+
   "AND NOT EXISTS(SELECT 1 FROM "+T+"m19_refunds r WHERE r.cell_id=i.cell_id AND r.facility_id=i.facility_id AND r.invoice_id=i.invoice_id AND r.status<>'REJECTED')",a.cell(),a.facility(),charge);
  if(fee.isEmpty())return;
  long left=((Number)fee.getFirst().get("fee")).longValue();
  List<Map<String,Object>> paid=core.jdbc.queryForList("SELECT p.payment_id,p.amount_minor,p.currency FROM "+T+"m19_payments p JOIN "+T+"m19_tender_types t ON t.cell_id=p.cell_id AND t.facility_id=p.facility_id AND t.code=p.tender_code "+
   "WHERE p.cell_id=? AND p.facility_id=? AND p.invoice_id=? AND p.status='CONFIRMED' AND "+PaymentClearance.VERIFIED+" ORDER BY p.created_at DESC,p.payment_id",a.cell(),a.facility(),invoice);
  if(left<=0||paid.stream().mapToLong(p->((Number)p.get("amount_minor")).longValue()).sum()<left)return;
  UUID by=x.cancelledBy()==null?a.actor():x.cancelledBy();
  for(Map<String,Object> p:paid){
   if(left==0)break;
   long part=Math.min(left,((Number)p.get("amount_minor")).longValue());left-=part;
   UUID id=UUID.randomUUID();
   core.jdbc.update("INSERT INTO "+T+"m19_refunds(cell_id,facility_id,refund_id,payment_id,invoice_id,amount_minor,currency,reason,requested_by,with_credit_note) VALUES(?,?,?,?,?,?,?,?,?,true)",
    a.cell(),a.facility(),id,p.get("payment_id"),invoice,part,p.get("currency"),REMOVED,by);
   core.event(new Cmd(a,UUID.nameUUIDFromBytes(("m19-fee-point|refund|"+charge+"|"+p.get("payment_id")).getBytes(StandardCharsets.UTF_8))),"REFUND",id,"REQUESTED",null,"REQUESTED","m19.refund.requested",
    Map.of("paymentId",p.get("payment_id").toString(),"amountMinor",part,"visitRef",x.visitRef().toString(),"requestedBy",by.toString()));
  }
 }
 /** True when nobody has acted on the fee: no discount, and no invoice or only the one this service drafted, with no money or decision on it. */
 private boolean untouched(OperationWorkflow.Actor a,Map<String,Object> ch){
  if(((Number)ch.get("discount_minor")).longValue()!=0||"PENDING".equals(ch.get("discount_request_status")))return false;
  UUID invoice=(UUID)ch.get("invoice_id");
  if(invoice==null)return true;
  return Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT i.status IN('DRAFT','ISSUED') AND i.drafted_by=? AND i.bill_to_payer_ref IS NULL AND i.paid_minor=0 AND i.payer_allocated_minor=0 AND i.credited_minor=0 AND NOT i.dispute_open "+
   "AND NOT EXISTS(SELECT 1 FROM "+T+"m19_payments p WHERE p.cell_id=i.cell_id AND p.facility_id=i.facility_id AND p.invoice_id=i.invoice_id AND p.status IN('INITIATED','UNKNOWN_PENDING_LOOKUP','CONFIRMED')) "+
   "FROM "+T+"m19_invoices i WHERE i.cell_id=? AND i.facility_id=? AND i.invoice_id=?",Boolean.class,ConsultationFeeService.FEE_PRINCIPAL,a.cell(),a.facility(),invoice));
 }
 /** Cancels the unpaid invoice of the fee, if any, and reverses the fee with its mirror journal. Other charges go back to posted and are billed again. */
 private void takeBack(OperationWorkflow.Actor a,UUID charge,Map<String,Object> ch,String reason){
  if(ch.get("invoice_id")!=null)billing.cancelInvoice(cmd(a,"invoice",charge),(UUID)ch.get("invoice_id"),Map.of("reason",reason));
  // Only a posted charge can be reversed; one still calculated is posted first, so the ledger shows both sides.
  if("CALCULATED".equals(ch.get("status")))billing.post(cmd(a,"post",charge),charge,Map.of());
  billing.reverseCharge(cmd(a,"reverse",charge),charge,Map.of("reason",reason));
 }
 private static String cut(String s){return s.length()>AUDIT_STATUS?s.substring(0,AUDIT_STATUS):s;}
 /** Width of from_status and to_status in m19_audit_events. */
 private static final int AUDIT_STATUS=40;
}
