package org.medicuria.operations.billing;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * What a department cancelled after billing had captured it (V1330): a laboratory or imaging order cancelled or sent back, a prepared medicine
 * released again. The patient never pays for it:
 * <ul>
 *  <li>not charged yet: the item is VOID and is never priced;</li>
 *  <li>charged, and nobody has paid, covered or decided anything on its bill: the charge is taken back, with its mirror journal when it was posted;</li>
 *  <li>on a bill that carries money or a decision: the bill is left to people. The item is TO_CORRECT and the cashier's list
 *      {@link #toCorrect} shows it until a refund or a credit note has corrected the bill.</li>
 * </ul>
 * Amounts never change here and no money moves. Every step is audited in its own transaction, and repeating it changes nothing.
 */
@Service
public class CancelledServices {
 private static final String T="medicuria_operations.",REASON="service cancelled by the department";
 record Cancelled(UUID sourceRef,Instant at){}
 private final BillingCore core;
 private final BillingService billing;
 public CancelledServices(BillingCore core,BillingService billing){this.core=core;this.billing=billing;}

 private static OperationWorkflow.Actor principal(UUID cell,UUID facility){
  return new OperationWorkflow.Actor(ChargeCaptureService.CAPTURE_PRINCIPAL,cell,facility,Set.of("m19:capture","m19:reverse_charge","m19:cancel_invoice"));
 }
 private static Cmd cmd(OperationWorkflow.Actor a,String step,UUID ref){
  return new Cmd(a,UUID.nameUUIDFromBytes(("m19-cancelled-service|"+step+"|"+ref).getBytes(StandardCharsets.UTF_8)));
 }
 private static long n(Object v){return v==null?0:((Number)v).longValue();}

 /** Applies one cancellation. True when something changed; a service billing never captured, or one already dealt with, changes nothing. */
 boolean apply(UUID cell,UUID facility,String kind,Cancelled x){
  OperationWorkflow.Actor a=principal(cell,facility);
  return core.scoped(a,()->{
   // The same lock order as the cashier's commands: account, invoice, charge, then the item.
   List<Map<String,Object>> found=core.jdbc.queryForList("SELECT i.charge_id,c.account_id FROM "+T+"m19_billable_items i LEFT JOIN "+T+"m19_charges c ON c.cell_id=i.cell_id AND c.facility_id=i.facility_id AND c.charge_id=i.charge_id "+
    "WHERE i.cell_id=? AND i.facility_id=? AND i.source_kind=? AND i.source_ref=? AND i.service_cancelled_at IS NULL",cell,facility,kind,x.sourceRef());
   if(found.isEmpty())return false;
   UUID charge=(UUID)found.getFirst().get("charge_id"),account=(UUID)found.getFirst().get("account_id");
   if(account!=null)core.jdbc.queryForList("SELECT 1 FROM "+T+"m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=? FOR UPDATE",cell,facility,account);
   Map<String,Object> item=core.jdbc.queryForMap("SELECT status,charge_id,service_cancelled_at FROM "+T+"m19_billable_items WHERE cell_id=? AND facility_id=? AND source_kind=? AND source_ref=? FOR UPDATE",cell,facility,kind,x.sourceRef());
   // Priced between the two reads: the next run sees its charge.
   if(item.get("service_cancelled_at")!=null||!Objects.equals(charge,item.get("charge_id")))return false;
   if(charge==null){
    core.jdbc.update("UPDATE "+T+"m19_billable_items SET status='VOID',reason=NULL,service_cancelled_at=?,cancel_outcome='REMOVED' WHERE cell_id=? AND facility_id=? AND source_kind=? AND source_ref=?",
     java.sql.Timestamp.from(x.at()),cell,facility,kind,x.sourceRef());
    core.event(cmd(a,"void",x.sourceRef()),"BILLABLE_ITEM",x.sourceRef(),"SERVICE_CANCELLED","UNPRICED","VOID",null,Map.of("kind",kind));
    return true;
   }
   boolean removed=takeBack(a,charge);
   core.jdbc.update("UPDATE "+T+"m19_billable_items SET service_cancelled_at=?,cancel_outcome=? WHERE cell_id=? AND facility_id=? AND source_kind=? AND source_ref=?",
    java.sql.Timestamp.from(x.at()),removed?"REMOVED":"TO_CORRECT",cell,facility,kind,x.sourceRef());
   core.event(cmd(a,"charge",x.sourceRef()),"BILLABLE_ITEM",x.sourceRef(),"SERVICE_CANCELLED","CHARGED",removed?"REMOVED":"TO_CORRECT",removed?null:"m19.cancelled_service.to_correct",
    Map.of("kind",kind,"chargeId",charge.toString()));
   return true;
  });
 }
 /**
  * A booked clinic session that does not take place (specialty V111), from the specialty service. Repeating it changes nothing. {@code cancelled} false: billing
  * does not hold the session, or was pricing it at this moment; the specialty service says it twice for that reason.
  */
 public Map<String,Object> specialtySession(Cmd c,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:session_capture");
  Body b=Body.of(raw,"sessionId","cancelledAt");
  UUID session=b.uuid("sessionId");Instant at=b.instant("cancelledAt");
  apply(a.cell(),a.facility(),"SPECIALTY",new Cancelled(session,at));
  boolean done=Boolean.TRUE.equals(core.scoped(a,()->core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM "+T+"m19_billable_items WHERE cell_id=? AND facility_id=? AND source_kind='SPECIALTY' AND source_ref=? AND service_cancelled_at IS NOT NULL)",
   Boolean.class,a.cell(),a.facility(),session)));
  return Map.of("sessionId",session.toString(),"cancelled",done);
 }
 /**
  * Takes {@code over} off a medicine item because less is supplied than was charged (V1335). An unpaid charge can only leave whole, so the answer may
  * be more than asked and the caller charges the rest again; on a bill with money or a decision only the part is listed for correction.
  * Zero: the item is being priced at this moment, and the next run does it. Call inside the scoped transaction of the caller.
  */
 BigDecimal reduce(UUID cell,UUID facility,UUID ref,BigDecimal over,Instant at){
  OperationWorkflow.Actor a=principal(cell,facility);
  return core.scoped(a,()->{
   String where=" WHERE cell_id=? AND facility_id=? AND source_kind='DISPENSE' AND source_ref=?";
   Map<String,Object> item=core.jdbc.queryForMap("SELECT quantity,corrected_quantity,service_cancelled_at FROM "+T+"m19_billable_items"+where,cell,facility,ref);
   BigDecimal quantity=(BigDecimal)item.get("quantity"),before=(BigDecimal)item.get("corrected_quantity");
   if(item.get("service_cancelled_at")==null){
    if(!apply(cell,facility,"DISPENSE",new Cancelled(ref,at)))return BigDecimal.ZERO;
    String outcome=core.jdbc.queryForObject("SELECT cancel_outcome FROM "+T+"m19_billable_items"+where,String.class,cell,facility,ref);
    if("REMOVED".equals(outcome)||over.compareTo(quantity)>=0)return quantity;
    core.jdbc.update("UPDATE "+T+"m19_billable_items SET corrected_quantity=?"+where,over,cell,facility,ref);
    return over;
   }
   // Partly listed before: a little more of it is not supplied.
   if(before==null)return BigDecimal.ZERO;
   BigDecimal less=over.min(quantity.subtract(before));
   core.jdbc.update("UPDATE "+T+"m19_billable_items SET corrected_quantity=?"+where,before.add(less),cell,facility,ref);
   core.event(cmd(a,"quantity|"+before.add(less).stripTrailingZeros().toPlainString(),ref),"BILLABLE_ITEM",ref,"SUPPLY_REDUCED","TO_CORRECT","TO_CORRECT","m19.cancelled_service.to_correct",Map.of("kind","DISPENSE"));
   return less;
  });
 }
 /** The money of an item that was not supplied: all of its charge, or the part of its quantity (V1335). */
 private static String part(String item,String charge){
  return "round(("+charge+".net_minor+"+charge+".tax_minor)*COALESCE("+item+".corrected_quantity,"+item+".quantity)/"+item+".quantity)::bigint";
 }
 /** Takes the charge back when that touches nobody's money or decision. False: the bill needs a person. */
 private boolean takeBack(OperationWorkflow.Actor a,UUID charge){
  Map<String,Object> ch=core.jdbc.queryForMap("SELECT status,invoice_id FROM "+T+"m19_charges WHERE cell_id=? AND facility_id=? AND charge_id=?",a.cell(),a.facility(),charge);
  if("REVERSED".equals(ch.get("status")))return true;
  UUID invoice=(UUID)ch.get("invoice_id");
  if(invoice!=null){
   Map<String,Object> inv=billing.lockInvoice(a,invoice);
   if("ISSUED".equals(inv.get("status"))){
    boolean busy=n(inv.get("paid_minor"))!=0||n(inv.get("payer_allocated_minor"))!=0||n(inv.get("credited_minor"))!=0||Boolean.TRUE.equals(inv.get("dispute_open"))||inv.get("bill_to_payer_ref")!=null
     ||Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM "+T+"m19_payments p WHERE p.cell_id=? AND p.facility_id=? AND p.invoice_id=? AND p.status<>'FAILED')",Boolean.class,a.cell(),a.facility(),invoice));
    if(busy)return false;
    // The other services of the bill go back to posted and are on the cashier desk again at once.
    billing.cancelInvoice(cmd(a,"invoice",charge),invoice,Map.of("reason",REASON));
   }else if(!"DRAFT".equals(inv.get("status")))return false;
  }
  billing.reverseCharge(cmd(a,"reverse",charge),charge,Map.of("reason",REASON));
  // A draft that held only this service bills nothing.
  if(invoice!=null){
   Map<String,Object> inv=billing.lockInvoice(a,invoice);
   if("DRAFT".equals(inv.get("status"))&&!Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM "+T+"m19_charges WHERE cell_id=? AND facility_id=? AND invoice_id=?)",Boolean.class,a.cell(),a.facility(),invoice)))
    billing.cancelInvoice(cmd(a,"draft",charge),invoice,Map.of("reason",REASON));
  }
  return true;
 }

 /**
  * Services cancelled after their bill was paid, covered or decided on, the oldest first. A row leaves when the credit notes issued on that bill since the
  * cancellation cover the bill's cancelled services. {@code paymentId} is the payment a refund can be asked on, null when none holds enough.
  */
 private static final String FROM="FROM "+T+"m19_billable_items b JOIN "+T+"m19_charges c ON c.cell_id=b.cell_id AND c.facility_id=b.facility_id AND c.charge_id=b.charge_id "+
  "JOIN "+T+"m19_invoices i ON i.cell_id=c.cell_id AND i.facility_id=c.facility_id AND i.invoice_id=c.invoice_id "+
  "LEFT JOIN "+T+"m19_patient_labels l ON l.cell_id=b.cell_id AND l.facility_id=b.facility_id AND l.patient_ref=b.patient_ref "+
  "WHERE b.cell_id=? AND b.facility_id=? AND b.cancel_outcome='TO_CORRECT' AND c.status='INVOICED' AND i.status IN('ISSUED','SETTLED') "+
  "AND (SELECT COALESCE(sum(k.amount_minor),0) FROM "+T+"m19_credit_notes k WHERE k.cell_id=i.cell_id AND k.facility_id=i.facility_id AND k.invoice_id=i.invoice_id "+
   "AND k.credited_at>=(SELECT min(z.service_cancelled_at) FROM "+T+"m19_billable_items z JOIN "+T+"m19_charges y ON y.cell_id=z.cell_id AND y.facility_id=z.facility_id AND y.charge_id=z.charge_id "+
    "WHERE z.cell_id=i.cell_id AND z.facility_id=i.facility_id AND y.invoice_id=i.invoice_id AND z.cancel_outcome='TO_CORRECT'))"+
  "<(SELECT sum("+part("z","y")+") FROM "+T+"m19_billable_items z JOIN "+T+"m19_charges y ON y.cell_id=z.cell_id AND y.facility_id=z.facility_id AND y.charge_id=z.charge_id "+
   "WHERE z.cell_id=i.cell_id AND z.facility_id=i.facility_id AND y.invoice_id=i.invoice_id AND z.cancel_outcome='TO_CORRECT')";
 /**
  * The cashier's list of cancelled services whose bill a person must still correct, oldest first, with a payment large enough to refund
  * from when there is one. Needs m19:read; reading the patient names is audited.
  */
 public Map<String,Object> toCorrect(OperationWorkflow.Actor a,int offset,int limit){
  a.require("m19:read");
  if(offset<0||limit<1||limit>200)throw BillingException.bad("invalid_limit");
  return core.scoped(a,()->{
   Long total=core.jdbc.queryForObject("SELECT count(*) "+FROM,Long.class,a.cell(),a.facility());
   List<Map<String,Object>> items=core.jdbc.queryForList("SELECT b.source_kind AS \"sourceKind\",b.source_ref AS \"sourceRef\",c.description,b.patient_ref AS \"patientRef\",l.display_name AS \"patientName\",i.invoice_id AS \"invoiceId\",i.invoice_number AS \"invoiceNumber\","+
    "i.account_id AS \"accountId\",c.currency,"+part("b","c")+" AS \"amountMinor\",i.paid_minor AS \"paidMinor\",b.service_cancelled_at AS \"cancelledAt\","+
    // A refund asked for and not paid out yet: nobody asks for the same money twice.
    "EXISTS(SELECT 1 FROM "+T+"m19_refunds r WHERE r.cell_id=i.cell_id AND r.facility_id=i.facility_id AND r.invoice_id=i.invoice_id AND r.with_credit_note AND r.status IN('REQUESTED','APPROVED')) AS \"refundOpen\","+
    "(SELECT p.payment_id FROM "+T+"m19_payments p WHERE p.cell_id=i.cell_id AND p.facility_id=i.facility_id AND p.invoice_id=i.invoice_id AND p.status='CONFIRMED' AND p.amount_minor-COALESCE((SELECT sum(r.amount_minor) FROM "+T+"m19_refunds r "+
     "WHERE r.cell_id=p.cell_id AND r.facility_id=p.facility_id AND r.payment_id=p.payment_id AND r.status<>'REJECTED'),0)>="+part("b","c")+" ORDER BY p.created_at DESC,p.payment_id LIMIT 1) AS \"paymentId\" "+
    FROM+" ORDER BY b.service_cancelled_at,b.source_ref LIMIT ? OFFSET ?",a.cell(),a.facility(),limit,offset);
   // Reading patient names is a disclosure: recorded as in the other cashier lists.
   List<String> named=items.stream().filter(x->x.get("patientName")!=null).map(x->x.get("patientRef").toString()).distinct().sorted().toList();
   if(!named.isEmpty())core.event(new Cmd(a,UUID.randomUUID()),"PATIENT_LABELS",a.facility(),"DISCLOSED",null,null,null,Map.of("list","CANCELLED_SERVICES","patients",named));
   return Map.of("total",total==null?0L:total,"offset",offset,"items",items);
  });
 }
}
