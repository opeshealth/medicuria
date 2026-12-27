package org.medicuria.operations.billing;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.medicuria.operations.api.ApprovalsSource;
import org.medicuria.operations.domain.OperationWorkflow;
import org.springframework.stereotype.Component;

/**
 * M19's part of the approvals inbox: every money request that waits for a second person. Discounts (m19:discount_approve); refunds of payments and
 * deposits, supplier bills, invoice cancellations and corrections (m19:refund_approve); credit and exemptions (m19:coverage_approve); proposed prices
 * (m19:price_approve or m19:config_approve). Never an item the viewer already signed, nor one they asked for or captured unless
 * the hospital lets one person do both: the same rules as the services that decide.
 * Read-only.
 */
@Component
public class M19ApprovalsSource implements ApprovalsSource {
 private static final int LIMIT=100,DECIDED_LIMIT=500;
 private static final String S="medicuria_operations.",REFUND="m19:refund_approve",DISCOUNT="m19:discount_approve",COVERAGE="m19:coverage_approve",PRICE="m19:price_approve",CONFIG="m19:config_approve";
 private final BillingCore core;
 public M19ApprovalsSource(BillingCore core){this.core=core;}

 @Override public String module(){return "M19";}

 // ------------------------------------------------------------------ what each kind is made of
 /**
  * One kind of request. Every query answers the same columns: id, title, amount, currency, asked_by, asked_at, reason, version, and the decision
  * (decision, decided_at, note) where there is one. {@code open} is what waits, {@code mine} the person of the decision.
  */
 private record Source(String kind,String title,String select,String open,String notMine,String asked,String decider,String decided){}
 private static final Source
  DISCOUNTS=new Source("DISCOUNT","Discount: ",
   "SELECT c.charge_id AS id,c.description AS title,c.discount_requested_minor AS amount,c.currency,c.discount_requested_by AS asked_by,c.discount_requested_at AS asked_at,c.discount_request_basis AS reason,c.version,"+
   "c.discount_request_status AS decision,c.discount_decided_at AS decided_at,c.discount_decision_note AS note FROM "+S+"m19_charges c WHERE c.cell_id=? AND c.facility_id=? ",
   "AND c.status='CALCULATED' AND c.discount_request_status='PENDING' ","AND (c.discount_requested_by<>? AND c.created_by<>? OR "+oneMay("c","discount_needs_second_person")+") ","c.discount_requested_at,c.charge_id","c.discount_decided_by","c.discount_decided_at"),
  DEPOSIT_REFUNDS=new Source("DEPOSIT_REFUND","Deposit refund: ",refunds("m19_deposit_refunds"),"AND x.status='REQUESTED' ","AND (x.requested_by<>? OR "+oneMay("x","refund_needs_second_person")+") ","x.requested_at,x.refund_id","x.decided_by","x.decided_at"),
  PAYMENT_REFUNDS=new Source("PAYMENT_REFUND","Payment refund: ",refunds("m19_refunds"),"AND x.status='REQUESTED' ","AND (x.requested_by<>? OR "+oneMay("x","refund_needs_second_person")+") ","x.requested_at,x.refund_id","x.decided_by","x.decided_at"),
  CANCELLATIONS=new Source("INVOICE_CANCELLATION","Invoice cancellation: ",
   "SELECT q.request_id AS id,q.reason AS title,i.total_minor AS amount,i.currency,i.invoice_number,q.requested_by AS asked_by,q.requested_at AS asked_at,q.reason,q.version,q.status AS decision,q.decided_at,q.decision_note AS note "+
   "FROM "+S+"m19_cancellation_requests q JOIN "+S+"m19_invoices i ON i.cell_id=q.cell_id AND i.facility_id=q.facility_id AND i.invoice_id=q.invoice_id WHERE q.cell_id=? AND q.facility_id=? ",
   "AND q.status='REQUESTED' ","AND (q.requested_by<>? OR "+oneMay("q","invoice_cancellation_needs_second_person")+") ","q.requested_at,q.request_id","q.decided_by","q.decided_at"),
  CORRECTIONS=new Source("CORRECTION","Correction: ",
   "SELECT q.request_id AS id,q.reason AS title,q.amount_minor AS amount,q.currency,q.kind AS correction_kind,q.requested_by AS asked_by,q.requested_at AS asked_at,q.reason,q.version,q.status AS decision,q.decided_at,q.decision_note AS note "+
   "FROM "+S+"m19_correction_requests q WHERE q.cell_id=? AND q.facility_id=? ","AND q.status='REQUESTED' ","AND q.requested_by<>? ","q.requested_at,q.request_id","q.decided_by","q.decided_at"),
  // Credit has a ceiling, an exemption has no amount. Cover by an insurer is the insurance module's own decision and is left out.
  COVERAGES=new Source(null,null,
   "SELECT v.coverage_id AS id,v.kind AS coverage_kind,v.basis_ref AS title,v.limit_minor AS amount,ac.currency,v.valid_until,v.requested_by AS asked_by,v.requested_at AS asked_at,v.basis_ref AS reason,v.version,v.status AS decision,v.decided_at,v.decision_note AS note "+
   "FROM "+S+"m19_coverages v JOIN "+S+"m19_accounts ac ON ac.cell_id=v.cell_id AND ac.facility_id=v.facility_id AND ac.account_id=v.account_id WHERE v.cell_id=? AND v.facility_id=? AND v.kind IN('CREDIT','EXEMPTION') ",
   "AND v.status='REQUESTED' ","AND (v.requested_by<>? OR "+oneMay("v","credit_exemption_needs_second_person")+") ","v.requested_at,v.coverage_id","v.decided_by","v.decided_at"),
  EXPENSES=new Source("EXPENSE","Supplier bill: ",
   "SELECT e.expense_id AS id,e.vendor_name AS title,e.net_minor+e.tax_minor AS amount,e.currency,e.due_date,COALESCE(e.bill_number,'EXP-'||e.voucher_number) AS bill_number,sg.signer,sg.signed_at,e.created_by AS asked_by,e.created_at AS asked_at,e.description AS reason,e.version,"+
   "e.status AS decision,COALESCE(e.refused_at,e.approved_at) AS decided_at,e.refusal_reason AS note FROM "+S+"m19_expenses e LEFT JOIN "+S+"m19_expense_signatures sg ON sg.cell_id=e.cell_id AND sg.facility_id=e.facility_id AND sg.expense_id=e.expense_id "+
   "WHERE e.cell_id=? AND e.facility_id=? ","AND e.status='DRAFT' ","AND (e.created_by<>? OR "+oneMay("e","supplier_bill_needs_second_person")+") ","e.created_at,e.expense_id","COALESCE(e.refused_by,e.approved_by)","COALESCE(e.refused_at,e.approved_at)");
 /** The hospital lets one person ask and decide (V1660, V1661): the own request then waits here too, or nobody would find it. */
 private static String oneMay(String row,String key){return S+"hospital_setting("+row+".cell_id,"+row+".facility_id,'M19','"+key+"',1)=0";}
 /** Money given back on a person's request. NOT_RECEIVED rows are the service's own entry for a transfer that never arrived: nobody asked for a refund. */
 private static String refunds(String table){
  return "SELECT x.refund_id AS id,x.reason AS title,x.amount_minor AS amount,x.currency,x.requested_by AS asked_by,x.requested_at AS asked_at,x.reason,x.version,x.status AS decision,x.decided_at,x.decision_note AS note "+
   "FROM "+S+table+" x WHERE x.cell_id=? AND x.facility_id=? AND x.kind='GIVEN_BACK' ";
 }

 // ------------------------------------------------------------------ waiting
 @Override public List<Map<String,Object>> pendingFor(OperationWorkflow.Actor a){
  Set<String> p=a.permissions();
  if(Collections.disjoint(p,Set.of(DISCOUNT,REFUND,COVERAGE,PRICE,CONFIG)))return List.of();
  return core.scoped(a,()->{
   List<Map<String,Object>> out=new ArrayList<>();
   if(p.contains(DISCOUNT))out.addAll(waiting(a,DISCOUNTS,DISCOUNT));
   if(p.contains(REFUND)){
    for(Source s:List.of(DEPOSIT_REFUNDS,PAYMENT_REFUNDS,CANCELLATIONS,CORRECTIONS))out.addAll(waiting(a,s,REFUND));
    out.addAll(expenses(a));
   }
   if(p.contains(COVERAGE))out.addAll(waiting(a,COVERAGES,COVERAGE));
   if(p.contains(PRICE)||p.contains(CONFIG))out.addAll(prices(a,p.contains(PRICE)?PRICE:CONFIG));
   return out;
  });
 }
 private List<Map<String,Object>> rows(OperationWorkflow.Actor a,Source s){
  List<Object> args=new ArrayList<>(List.of(a.cell(),a.facility()));
  for(int i=s.notMine().length()-s.notMine().replace("?","").length();i>0;i--)args.add(a.actor());
  args.add(LIMIT);
  return core.jdbc.queryForList(s.select()+s.open()+s.notMine()+"ORDER BY "+s.asked()+" LIMIT ?",args.toArray());
 }
 private List<Map<String,Object>> waiting(OperationWorkflow.Actor a,Source s,String permission){
  return rows(a,s).stream().map(r->item(s,r,permission)).toList();
 }
 /** Supplier bills, with the signature that is due. The person who signed first is not offered the second one. */
 private List<Map<String,Object>> expenses(OperationWorkflow.Actor a){
  long limit=ExpenseService.limit(core,a);
  List<Map<String,Object>> out=new ArrayList<>();
  for(var r:rows(a,EXPENSES)){
   if(a.actor().equals(r.get("signer")))continue;
   Map<String,Object> m=item(EXPENSES,r,REFUND);
   String stage=ExpenseService.stage(limit,((Number)r.get("amount")).longValue(),r.get("signer"));
   m.put("stage",stage);m.put("twoSignatures",!"APPROVE".equals(stage));
   out.add(m);
  }
  return out;
 }
 /** Proposed prices with the price in force beside them. {@code oldAmountMinor} is left out for a service that has no price yet.
  *  The first price of an item nobody approved yet does not wait here: approving it is refused (charge_code_not_active). The item is approved in
  *  the Price list, which approves the item and its price in one press; the price waits here once only the price is left to decide. */
 private List<Map<String,Object>> prices(OperationWorkflow.Actor a,String permission){
  List<Map<String,Object>> out=new ArrayList<>();
  for(var r:core.jdbc.queryForList(PRICE_SELECT+"WHERE tp.cell_id=? AND tp.facility_id=? AND tp.status='DRAFT' AND cc.status='ACTIVE' AND (tp.created_by<>? OR "+oneMay("tp","price_needs_second_person")+") ORDER BY tp.created_at,tp.price_id LIMIT ?",a.cell(),a.facility(),a.actor(),LIMIT)){
   Map<String,Object> m=line("PRICE_CHANGE",r,"Price: "+r.get("title"));
   m.put("since",ApprovalsSource.moment(r.get("asked_at")));m.put("decidePermission",permission);
   out.add(priced(m,r));
  }
  return out;
 }
 private static final String PRICE_SELECT="SELECT tp.price_id AS id,cc.description AS title,tp.charge_code,tp.unit_price_minor AS amount,tp.currency,tp.effective_from,tp.created_by AS asked_by,tp.created_at AS asked_at,tp.basis_ref AS reason,tp.refusal_reason AS note,"+
  // The price the new one follows. While it waits: the one in force now. Once decided: the last approved one that had started by then, although the
  // decision itself may have ended it.
  "(SELECT o.unit_price_minor FROM "+S+"m19_tariff_prices o WHERE o.cell_id=tp.cell_id AND o.facility_id=tp.facility_id AND o.charge_code=tp.charge_code AND o.currency=tp.currency AND o.price_id<>tp.price_id AND o.approved_by IS NOT NULL "+
  "AND o.approved_at<COALESCE(tp.approved_at,tp.retired_at,clock_timestamp()) AND o.effective_from<=COALESCE(tp.approved_at,tp.retired_at,clock_timestamp()) "+
  "AND (tp.status<>'DRAFT' OR o.status='ACTIVE' AND (o.effective_until IS NULL OR o.effective_until>clock_timestamp())) ORDER BY o.effective_from DESC LIMIT 1) AS old_amount "+
  "FROM "+S+"m19_tariff_prices tp JOIN "+S+"m19_charge_codes cc ON cc.cell_id=tp.cell_id AND cc.facility_id=tp.facility_id AND cc.code=tp.charge_code ";
 private static Map<String,Object> priced(Map<String,Object> m,Map<String,Object> r){
  if(r.get("old_amount")!=null)m.put("oldAmountMinor",r.get("old_amount"));
  m.put("effectiveFrom",String.valueOf(r.get("effective_from")));
  return m;
 }

 // ------------------------------------------------------------------ decided
 @Override public List<Map<String,Object>> decidedBy(OperationWorkflow.Actor a,Instant from,Instant to){
  Timestamp f=Timestamp.from(from),t=Timestamp.from(to);
  return core.scoped(a,()->{
   List<Map<String,Object>> out=new ArrayList<>();
   for(Source s:List.of(DISCOUNTS,DEPOSIT_REFUNDS,PAYMENT_REFUNDS,CANCELLATIONS,CORRECTIONS,COVERAGES,EXPENSES))
    for(var r:core.jdbc.queryForList(s.select()+"AND "+s.decider()+"=? AND "+s.decided()+">=? AND "+s.decided()+"<? ORDER BY "+s.decided()+" LIMIT "+DECIDED_LIMIT,a.cell(),a.facility(),a.actor(),f,t))
     // A later state (paid out, ended early) does not change what was decided.
     out.add(decision(line(kind(s,r),r,title(s,r)),r,Set.of("REJECTED","REFUSED").contains(String.valueOf(r.get("decision")))?"REJECTED":"APPROVED",r.get("decided_at")));
   for(var r:core.jdbc.queryForList(EXPENSES.select()+"AND sg.signer=? AND sg.signed_at>=? AND sg.signed_at<? ORDER BY sg.signed_at LIMIT "+DECIDED_LIMIT,a.cell(),a.facility(),a.actor(),f,t)){
    // The note belongs to the person who refused later, not to the one who signed.
    r.remove("note");
    out.add(decision(line("EXPENSE",r,title(EXPENSES,r)),r,"SIGNED",r.get("signed_at")));
   }
   // A refused price names no decider on its row: the audit line of the decision does.
   for(var r:core.jdbc.queryForList("SELECT p.*,v.action,v.occurred_at FROM ("+PRICE_SELECT+"WHERE tp.cell_id=? AND tp.facility_id=?) p JOIN "+S+"m19_audit_events v ON v.cell_id=? AND v.facility_id=? AND v.entity_type='CONFIG_m19_tariff_prices' AND v.entity_id=p.id "+
     "WHERE v.actor_id=? AND v.action IN('APPROVED','REFUSED') AND v.occurred_at>=? AND v.occurred_at<? ORDER BY v.occurred_at LIMIT "+DECIDED_LIMIT,a.cell(),a.facility(),a.cell(),a.facility(),a.actor(),f,t))
    out.add(decision(priced(line("PRICE_CHANGE",r,"Price: "+r.get("title")),r),r,"REFUSED".equals(r.get("action"))?"REJECTED":"APPROVED",r.get("occurred_at")));
   return out;
  });
 }

 // ------------------------------------------------------------------ one line, in the shape all modules share
 private static String kind(Source s,Map<String,Object> r){return s.kind()==null?(String)r.get("coverage_kind"):s.kind();}
 private static String title(Source s,Map<String,Object> r){
  if(s.title()!=null)return s.title()+r.get("title");
  return ("CREDIT".equals(r.get("coverage_kind"))?"Credit: ":"Fee exemption: ")+r.get("title");
 }
 private static Map<String,Object> item(Source s,Map<String,Object> r,String permission){
  Map<String,Object> m=line(kind(s,r),r,title(s,r));
  m.put("since",ApprovalsSource.moment(r.get("asked_at")));m.put("version",r.get("version"));m.put("decidePermission",permission);
  return m;
 }
 /** What both lists show: what it is, the amount, who asked and why. A request without an amount has no amount field, so no screen shows a zero. */
 private static Map<String,Object> line(String kind,Map<String,Object> r,String title){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("source","M19");m.put("kind",kind);m.put("id",String.valueOf(r.get("id")));m.put("title",title);
  if(r.get("amount")!=null)m.put("amountMinor",r.get("amount"));
  if(r.get("currency")!=null)m.put("currency",r.get("currency").toString().trim());
  if(r.get("asked_by")!=null)m.put("requestedBy",String.valueOf(r.get("asked_by")));
  if(r.get("reason")!=null)m.put("reason",r.get("reason"));
  if(r.get("correction_kind")!=null)m.put("correctionKind",r.get("correction_kind"));
  if(r.get("invoice_number")!=null)m.put("invoiceNumber",r.get("invoice_number"));
  if(r.get("bill_number")!=null)m.put("billNumber",r.get("bill_number"));
  for(String[] day:new String[][]{{"valid_until","validUntil"},{"due_date","dueDate"}})if(r.get(day[0])!=null)m.put(day[1],String.valueOf(r.get(day[0])));
  return m;
 }
 private static Map<String,Object> decision(Map<String,Object> m,Map<String,Object> r,String decision,Object at){
  m.put("decision",decision);m.put("decidedAt",ApprovalsSource.moment(at));
  if(r.get("note")!=null)m.put("note",r.get("note"));
  return m;
 }
}
