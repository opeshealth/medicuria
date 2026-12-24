package org.medicuria.operations.billing;

import java.nio.charset.StandardCharsets;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Consultation fee before triage (owner patient-arrival flow, V486). Every triage arrival is a billable service of kind {@value #KIND}; the
 * capture worker charges it only through the hospital's ACTIVE mapping of the arrival's consultation point, else TRIAGE_ARRIVAL/ARRIVAL ({@link ConsultationFeePoints}), and the ACTIVE tariff of the mapped charge code
 * (amount and currency are never in code), on the account of that visit. This service then posts the charge and puts it on a draft invoice,
 * lists the arrivals for the cashier, and lets the cashier issue that invoice and take the payment in one intent. The payment changes the
 * derived visit clearance, which is what releases the patient to the triage call; emergencies never wait for it (M03).
 * A fee that is not set up stays visible as NOT_CONFIGURED and the visit is answered FEE_NOT_CONFIGURED: the patient goes on
 * (cleared, with that state as the reason) unless the facility setting {@link PaymentClearance#MISSING_FEE_SETTING} holds them.
 */
@Service
public class ConsultationFeeService {
 public static final String KIND="TRIAGE_ARRIVAL";
 /** Governed M19 facility setting: hours of arrivals on the cashier's list (default 24). */
 static final String WINDOW_SETTING="consultation_fee_worklist_hours";
 /**
  * Service principal that posts the consultation fee and drafts its invoice. The amount comes only from the governed tariff, so there is no choice
  * to review; the person who issues the invoice (the cashier) is therefore always a different actor from its drafter, as issueInvoice requires.
  */
 static final UUID FEE_PRINCIPAL=new UUID(0L,0x19FL);
 static final Set<String> STATES=Set.of("NOT_CONFIGURED","PREPARING","AWAITING_PAYMENT","PAID","CANCELLED");
 private static final String T="medicuria_operations.";

 private final BillingCore core;
 private final BillingService billing;
 private final CashierService cashier;
 public ConsultationFeeService(BillingCore core,BillingService billing,CashierService cashier){this.core=core;this.billing=billing;this.cashier=cashier;}

 static OperationWorkflow.Actor principal(UUID cell,UUID facility){
  return new OperationWorkflow.Actor(FEE_PRINCIPAL,cell,facility,Set.of("m19:post","m19:invoice"));
 }
 private static UUID id(String s){return UUID.nameUUIDFromBytes(("m19-consultation-fee|"+s).getBytes(StandardCharsets.UTF_8));}
 private static String cut(String s,int max){return s==null?null:s.length()>max?s.substring(0,max):s;}

 /**
  * Posts each charged consultation fee and drafts its invoice, oldest arrival first. A step that fails (for example a posting account that is not
  * set up) is recorded as the reason on the arrival, shown to the cashier, and tried again on the next pass. Returns how many invoices were drafted.
  */
 public int prepare(UUID cell,UUID facility,int max){
  OperationWorkflow.Actor a=principal(cell,facility);
  List<Map<String,Object>> rows=core.scoped(a,()->core.jdbc.queryForList("SELECT b.source_ref,c.charge_id,c.account_id,c.status FROM "+T+"m19_billable_items b "+
   "JOIN "+T+"m19_charges c ON c.cell_id=b.cell_id AND c.facility_id=b.facility_id AND c.charge_id=b.charge_id "+
   "WHERE b.cell_id=? AND b.facility_id=? AND b.source_kind=? AND b.status='CHARGED' AND c.status IN('CALCULATED','POSTED') AND c.discount_request_status IS DISTINCT FROM 'PENDING' "+
   "ORDER BY b.occurred_at LIMIT ?",cell,facility,KIND,max));
  int drafted=0;
  for(Map<String,Object> r:rows){
   UUID charge=(UUID)r.get("charge_id"),account=(UUID)r.get("account_id");String why=null;
   try{
    if("CALCULATED".equals(r.get("status")))billing.post(new Cmd(a,id("post|"+charge)),charge,Map.of());
    billing.draftInvoice(new Cmd(a,id("draft|"+account+"|"+charge)),account);
    drafted++;
   }catch(BillingException e){why=e.getMessage();}
   catch(org.medicuria.operations.domain.WorkflowViolation e){why=e.getMessage();}
   String reason=cut(why,80);
   core.scoped(a,()->core.jdbc.update("UPDATE "+T+"m19_billable_items SET reason=?,tried_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND source_kind=? AND source_ref=?",
    reason,cell,facility,KIND,r.get("source_ref")));
  }
  return drafted;
 }

 /**
  * State of one arrival, derived from its billable item, charge and invoice (never stored). An unpriced item is NOT_CONFIGURED only once the
  * pricing worker has tried it (tried_at set, with its reason); before that first try it is PREPARING, so a busy worker is never shown as a fee
  * the hospital forgot to set up.
  */
 private static final String ROWS="SELECT b.source_ref AS visit_ref,b.patient_ref,l.display_name,b.occurred_at,b.status AS item_status,b.reason,"+
  "c.charge_id,c.status AS charge_status,c.net_minor+c.tax_minor AS charge_minor,c.currency AS charge_currency,c.account_id,"+
  // reception's payment choice for the arrival (charge point RECEPTION, V1277); null for triage arrivals
  "pi.payment_intent,pi.pay_later_reason,"+
  "i.invoice_id,i.status AS invoice_status,i.version AS invoice_version,i.total_minor,(i.total_minor-i.paid_minor-i.payer_allocated_minor-i.credited_minor) AS due_minor,i.currency AS invoice_currency,"+
  "CASE WHEN b.status='UNPRICED' AND b.tried_at IS NOT NULL THEN 'NOT_CONFIGURED' WHEN b.status='UNPRICED' THEN 'PREPARING' WHEN c.status='REVERSED' OR i.status='CANCELLED' THEN 'CANCELLED' "+
  "WHEN i.status='SETTLED' OR (i.status='ISSUED' AND i.total_minor-i.paid_minor-i.payer_allocated_minor-i.credited_minor<=0) THEN 'PAID' "+
  "WHEN i.status IN('DRAFT','ISSUED') THEN 'AWAITING_PAYMENT' ELSE 'PREPARING' END AS fee_state "+
  "FROM "+T+"m19_billable_items b LEFT JOIN "+T+"m19_charges c ON c.cell_id=b.cell_id AND c.facility_id=b.facility_id AND c.charge_id=b.charge_id "+
  "LEFT JOIN "+T+"m19_invoices i ON i.cell_id=c.cell_id AND i.facility_id=c.facility_id AND i.invoice_id=c.invoice_id "+
  "LEFT JOIN "+T+"m19_arrival_payment_intents pi ON pi.cell_id=b.cell_id AND pi.facility_id=b.facility_id AND pi.arrival_ref=b.source_ref "+
  "LEFT JOIN "+T+"m19_patient_labels l ON l.cell_id=b.cell_id AND l.facility_id=b.facility_id AND l.patient_ref=b.patient_ref "+
  "WHERE b.cell_id=? AND b.facility_id=? AND b.source_kind='"+KIND+"'";

 /** One arrival as the cashier's list shows it. The amount is empty while the fee is not configured or was cancelled, never zero. */
 private static Map<String,Object> view(Map<String,Object> r){
  Map<String,Object> m=new LinkedHashMap<>();
  String state=(String)r.get("fee_state");
  m.put("visitRef",r.get("visit_ref").toString());m.put("patientRef",r.get("patient_ref").toString());m.put("patientName",r.get("display_name"));
  m.put("arrivedAt",r.get("occurred_at"));m.put("state",state);
  // the reason is a stable code (for example service_not_mapped, tariff_not_configured, posting_account_not_configured:PATIENT_RECEIVABLE)
  m.put("reason",r.get("reason"));
  boolean invoiced=r.get("invoice_id")!=null;
  m.put("currency",invoiced?r.get("invoice_currency"):r.get("charge_currency"));
  m.put("amountDueMinor",state.equals("NOT_CONFIGURED")||state.equals("CANCELLED")?null:invoiced?r.get("due_minor"):r.get("charge_minor"));
  m.put("accountId",r.get("account_id")==null?null:r.get("account_id").toString());
  m.put("invoiceId",invoiced?r.get("invoice_id").toString():null);
  m.put("invoiceStatus",r.get("invoice_status"));
  m.put("collectable",state.equals("AWAITING_PAYMENT"));
  // INSURANCE_CHECKED is the insurance-check note on the fee; EMERGENCY_PAY_LATER carries the deferral reason (still collectable later)
  m.put("paymentIntent",r.get("payment_intent"));
  m.put("payLaterReason",r.get("pay_later_reason"));
  return m;
 }

 /**
  * The cashier's list of arriving patients and their consultation fee, oldest arrival first, within the facility's window. {@code pending} keeps
  * the arrivals still owing (NOT_CONFIGURED, PREPARING, AWAITING_PAYMENT). {@code notConfigured} counts the arrivals of the window that cannot be
  * charged, so the screen can say what to set up; {@code holdsPatient} is true when the hospital makes those patients wait.
  */
 public Map<String,Object> worklist(OperationWorkflow.Actor a,boolean pending,int offset,int limit){
  a.require("m19:read");
  if(offset<0||limit<1||limit>200)throw BillingException.bad("invalid_limit");
  return core.scoped(a,()->{
   long hours=org.medicuria.operations.FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19",WINDOW_SETTING);
   String from="FROM ("+ROWS+" AND b.occurred_at>clock_timestamp()-make_interval(hours=>?)) x"+(pending?" WHERE x.fee_state IN('NOT_CONFIGURED','PREPARING','AWAITING_PAYMENT')":"");
   long total=core.jdbc.queryForObject("SELECT count(*) "+from,Long.class,a.cell(),a.facility(),(int)hours);
   long notConfigured=core.jdbc.queryForObject("SELECT count(*) FROM ("+ROWS+" AND b.occurred_at>clock_timestamp()-make_interval(hours=>?)) x WHERE x.fee_state='NOT_CONFIGURED'",Long.class,a.cell(),a.facility(),(int)hours);
   List<Map<String,Object>> items=core.jdbc.queryForList("SELECT * "+from+" ORDER BY x.occurred_at,x.visit_ref LIMIT ? OFFSET ?",a.cell(),a.facility(),(int)hours,limit,offset)
    .stream().map(ConsultationFeeService::view).toList();
   // Reading patient names is a disclosure: recorded with who read the list and which patients were shown (as the other cashier lists).
   List<String> named=items.stream().filter(x->x.get("patientName")!=null).map(x->(String)x.get("patientRef")).distinct().sorted().toList();
   if(!named.isEmpty())core.event(new Cmd(a,UUID.randomUUID()),"PATIENT_LABELS",a.facility(),"DISCLOSED",null,null,null,Map.of("list","CONSULTATION_FEES","patients",named));
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("total",total);out.put("offset",offset);out.put("windowHours",hours);out.put("notConfigured",notConfigured);
   out.put("holdsPatient",org.medicuria.operations.FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19",PaymentClearance.MISSING_FEE_SETTING)==1);out.put("items",items);
   return out;
  });
 }

 /** The fee state of one visit, for the visit clearance answer; empty when the visit has no consultation fee item. */
 Optional<String> state(OperationWorkflow.Actor a,UUID visitRef){
  return core.jdbc.queryForList("SELECT x.fee_state FROM ("+ROWS+" AND b.source_ref=?) x",String.class,a.cell(),a.facility(),visitRef).stream().findFirst();
 }

 /**
  * The cashier takes the consultation fee of one visit: issues the draft invoice (drafted by {@link #FEE_PRINCIPAL}, so maker and checker differ)
  * when it is not issued yet, then records the payment through the ordinary cashier payment with the cashier's business key. A retry with the same
  * business key never takes the money twice and never issues twice. The amount is checked against what is due by the payment itself.
  */
 public Map<String,Object> collect(Cmd c,UUID visitRef,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:cashier");
  Body b=Body.of(raw,"tenderCode","amountMinor","receivedMinor","externalRef","businessKey");
  String key=b.text("businessKey",120);
  Map<String,Object> row=core.scoped(a,()->core.jdbc.queryForList("SELECT * FROM ("+ROWS+" AND b.source_ref=?) x",a.cell(),a.facility(),visitRef).stream().findFirst()
   .orElseThrow(()->BillingException.notFound("not_found")));
  String state=(String)row.get("fee_state");
  switch(state){
   case "NOT_CONFIGURED"->throw BillingException.notConfigured("consultation_fee_not_configured");
   case "PREPARING"->throw BillingException.conflict("consultation_fee_not_ready");
   case "CANCELLED"->throw BillingException.conflict("consultation_fee_cancelled");
   default->{}
  }
  UUID invoice=(UUID)row.get("invoice_id");
  if("DRAFT".equals(row.get("invoice_status"))){
   // issueInvoice itself requires m19:issue and refuses an issuer who drafted the invoice
   billing.issueInvoice(new Cmd(a,id("issue|"+a.actor()+"|"+key)),invoice,Map.of("expectedVersion",((Number)row.get("invoice_version")).longValue()));
  }
  Map<String,Object> body=new LinkedHashMap<>();
  body.put("invoiceId",invoice.toString());
  for(String k:List.of("tenderCode","amountMinor","receivedMinor","externalRef","businessKey"))if(raw.get(k)!=null)body.put(k,raw.get(k));
  Map<String,Object> paid=new LinkedHashMap<>(cashier.pay(c,body));
  paid.put("visitRef",visitRef.toString());
  return paid;
 }
}
