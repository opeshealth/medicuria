package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.billing.BillingCore.Line;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * What a patient's advance deposit (V500) becomes (V511). Held = amount - applied - refunded - any refund still open.
 * <ul>
 *  <li>Apply: part or all of what is held settles an ISSUED invoice of the same folio, like a payment. Dr PATIENT_DEPOSITS (4191), Cr PATIENT_RECEIVABLE
 *      (4111); the invoice's paid amount grows and payment clearance counts it (m19:cashier).</li>
 *  <li>Take off: one use of a deposit is taken off its bill again (V1970): the mirror entry, the bill is owed again, the deposit is free (m19:cashier). A bill
 *      is cancelled only after this.</li>
 *  <li>Check: a deposit received without cash is confirmed by a different person against a statement or the provider (m19:payment_verify, V1320).
 *      Until then clearance counts what was applied from it as not verified, exactly as it does for a payment.</li>
 *  <li>Refund what is left: requested (m19:refund_request), decided by a different person (m19:refund_approve, also a database CHECK), paid out by the
 *      cashier (m19:cashier): Dr PATIENT_DEPOSITS, Cr the deposit's tender account; cash leaves the cashier's own open drawer.</li>
 * </ul>
 * Nothing is ever edited: each application and refund is its own row with its journal, audit and outbox entry in the same transaction.
 */
@Service
public class DepositService {
 private static final String S="medicuria_operations.";
 /** Deposit row {@code d}: cash, a provider-confirmed tender, or a transfer a second person checked (V1320). Anything else is not confirmed money yet. */
 static final String VERIFIED="(EXISTS(SELECT 1 FROM "+S+"m19_tender_types vt WHERE vt.cell_id=d.cell_id AND vt.facility_id=d.facility_id AND vt.code=d.tender_code AND (vt.kind='CASH' OR vt.requires_gateway)) "+
  "OR EXISTS(SELECT 1 FROM "+S+"m19_deposit_verifications dv WHERE dv.cell_id=d.cell_id AND dv.facility_id=d.facility_id AND dv.deposit_id=d.deposit_id))";
 /** Use row {@code x} of a deposit that was not taken off its bill again (V1970). */
 static final String LIVE="NOT EXISTS(SELECT 1 FROM "+S+"m19_deposit_application_releases xr WHERE xr.cell_id=x.cell_id AND xr.facility_id=x.facility_id AND xr.application_id=x.application_id)";
 private final BillingCore core;
 private final BillingService billing;
 public DepositService(BillingCore core,BillingService billing){this.core=core;this.billing=billing;}

 static final String REFUND_SQL="SELECT r.refund_id AS \"refundId\",r.deposit_id AS \"depositId\",r.account_id AS \"accountId\",d.receipt_number AS \"depositReceiptNumber\","+
  "r.amount_minor AS \"amountMinor\",r.currency,r.reason,r.status,r.requested_at AS \"requestedAt\",r.decided_at AS \"decidedAt\",r.decision_note AS \"decisionNote\","+
  "r.settled_at AS \"settledAt\",r.settlement_ref AS \"settlementRef\",r.journal_id AS \"journalId\",r.kind,r.version,(r.requested_by=?) AS \"requestedByMe\","+BillingCore.own("r","refund_needs_second_person")+"r.requested_by AS \"requestedBy\","+
  "(SELECT ac.patient_ref FROM "+S+"m19_accounts ac WHERE ac.cell_id=r.cell_id AND ac.facility_id=r.facility_id AND ac.account_id=r.account_id) AS \"patientRef\" "+
  "FROM "+S+"m19_deposit_refunds r JOIN "+S+"m19_folio_deposits d ON d.cell_id=r.cell_id AND d.facility_id=r.facility_id AND d.deposit_id=r.deposit_id ";

 private Map<String,Object> lockDeposit(OperationWorkflow.Actor a,UUID id){
  List<Map<String,Object>> r=core.jdbc.queryForList("SELECT * FROM "+S+"m19_folio_deposits WHERE cell_id=? AND facility_id=? AND deposit_id=? FOR UPDATE",a.cell(),a.facility(),id);
  if(r.isEmpty())throw BillingException.notFound("not_found");
  return r.getFirst();
 }
 private Map<String,Object> lockRefund(OperationWorkflow.Actor a,UUID id){
  List<Map<String,Object>> r=core.jdbc.queryForList("SELECT * FROM "+S+"m19_deposit_refunds WHERE cell_id=? AND facility_id=? AND refund_id=? FOR UPDATE",a.cell(),a.facility(),id);
  if(r.isEmpty())throw BillingException.notFound("not_found");
  return r.getFirst();
 }
 private static long n(Object o){return o==null?0:((Number)o).longValue();}
 /** What is still held on a locked deposit row: never counts money already applied, refunded, or promised by an open refund. */
 private long held(OperationWorkflow.Actor a,Map<String,Object> d){
  long open=core.jdbc.queryForObject("SELECT COALESCE(sum(amount_minor),0) FROM "+S+"m19_deposit_refunds WHERE cell_id=? AND facility_id=? AND deposit_id=? AND status IN('REQUESTED','APPROVED')",
   Long.class,a.cell(),a.facility(),d.get("deposit_id"));
  return n(d.get("amount_minor"))-n(d.get("applied_minor"))-n(d.get("refunded_minor"))-open;
 }
 private static void expected(Body b,Map<String,Object> r){
  Long v=b.optMinor("expectedVersion");
  if(v!=null&&v!=n(r.get("version")))throw BillingException.conflict("stale_version");
 }

 // ------------------------------------------------------------------ check a transferred deposit
 /** POST deposits/{id}/verification {evidenceRef}: a second person confirms, against a statement or the provider, that a non-cash deposit really arrived. */
 public Map<String,Object> verify(Cmd c,UUID depositId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:payment_verify");
  Body b=Body.of(raw,"evidenceRef");
  String evidence=b.text("evidenceRef",160);
  return core.command(c,BillingCore.fingerprint("deposit.verify","id",depositId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> d=lockDeposit(a,depositId);
   if(Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM "+S+"m19_tender_types WHERE cell_id=? AND facility_id=? AND code=? AND (kind='CASH' OR requires_gateway))",Boolean.class,a.cell(),a.facility(),d.get("tender_code"))))
    throw BillingException.conflict("verification_not_applicable");
   boolean alone=core.alone(a,"transfer_check_needs_second_person",d.get("received_by"),"maker_checker_violation");
   if(!core.jdbc.queryForList("SELECT 1 FROM "+S+"m19_deposit_refunds WHERE cell_id=? AND facility_id=? AND deposit_id=? AND kind='NOT_RECEIVED'",a.cell(),a.facility(),depositId).isEmpty())throw BillingException.conflict("payment_marked_not_received");
   try{core.jdbc.update("INSERT INTO "+S+"m19_deposit_verifications(cell_id,facility_id,deposit_id,evidence_ref,verified_by) VALUES(?,?,?,?,?)",a.cell(),a.facility(),depositId,evidence,a.actor());}
   catch(org.springframework.dao.DuplicateKeyException e){throw BillingException.conflict("deposit_already_verified");}
   core.event(c,"DEPOSIT",depositId,"VERIFIED","HELD","HELD","m19.deposit.verified",Map.of("accountId",d.get("account_id").toString()));
   if(alone)core.decidedAlone(c,"DEPOSIT",depositId,"HELD","VERIFIED");
   billing.clearance.recalculate(c,(UUID)d.get("account_id"));
   return Map.of("depositId",depositId.toString(),"verified",true);
  });
 }

 /**
  * The person who checks transfers found that this deposit never reached the hospital, while it was still unused: it holds nothing any more. Never by
  * the cashier who recorded it, never after it was checked as received; nothing is paid out and the reason is kept.
  */
 public Map<String,Object> notReceived(Cmd c,UUID depositId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:payment_verify");
  Body b=Body.of(raw,"reason");String reason=b.text("reason",240);
  return core.command(c,BillingCore.fingerprint("deposit.not_received","id",depositId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> d=lockDeposit(a,depositId);
   Map<String,Object> t=core.jdbc.queryForMap("SELECT kind,requires_gateway,ledger_account_code FROM "+S+"m19_tender_types WHERE cell_id=? AND facility_id=? AND code=?",a.cell(),a.facility(),d.get("tender_code"));
   if("CASH".equals(t.get("kind"))||Boolean.TRUE.equals(t.get("requires_gateway")))throw BillingException.conflict("verification_not_applicable");
   boolean alone=core.alone(a,"transfer_check_needs_second_person",d.get("received_by"),"maker_checker_violation");
   if(!core.jdbc.queryForList("SELECT 1 FROM "+S+"m19_deposit_verifications WHERE cell_id=? AND facility_id=? AND deposit_id=?",a.cell(),a.facility(),depositId).isEmpty())throw BillingException.conflict("deposit_already_verified");
   long amount=n(d.get("amount_minor"));
   if(held(a,d)!=amount)throw BillingException.conflict("deposit_already_used");
   UUID id=UUID.randomUUID();String cur=d.get("currency").toString().trim();
   core.jdbc.update("INSERT INTO "+S+"m19_deposit_refunds(cell_id,facility_id,refund_id,deposit_id,account_id,amount_minor,currency,reason,requested_by,kind) VALUES(?,?,?,?,?,?,?,?,?,'NOT_RECEIVED')",
    a.cell(),a.facility(),id,depositId,d.get("account_id"),amount,cur,reason,ChargeCaptureService.CAPTURE_PRINCIPAL);
   core.jdbc.update("UPDATE "+S+"m19_deposit_refunds SET status='APPROVED',decided_by=?,decided_at=clock_timestamp(),version=version+1 WHERE cell_id=? AND facility_id=? AND refund_id=?",a.actor(),a.cell(),a.facility(),id);
   UUID journal=core.post(a,"DEPOSIT_REFUND","DEPOSIT_REFUND",id,cur,null,
    List.of(new Line(core.systemAccount(a,"PATIENT_DEPOSITS"),amount,0),new Line((String)t.get("ledger_account_code"),0,amount)));
   core.jdbc.update("UPDATE "+S+"m19_deposit_refunds SET status='SETTLED',settled_by=?,settled_at=clock_timestamp(),settlement_ref='NOT_RECEIVED',journal_id=?,version=version+1 WHERE cell_id=? AND facility_id=? AND refund_id=?",
    a.actor(),journal,a.cell(),a.facility(),id);
   core.jdbc.update("UPDATE "+S+"m19_folio_deposits SET refunded_minor=refunded_minor+? WHERE cell_id=? AND facility_id=? AND deposit_id=?",amount,a.cell(),a.facility(),depositId);
   core.event(c,"DEPOSIT",depositId,"NOT_RECEIVED","HELD","HELD","m19.deposit.not_received",Map.of("accountId",d.get("account_id").toString(),"amountMinor",amount,"reversalId",id.toString()));
   if(alone)core.decidedAlone(c,"DEPOSIT",depositId,"HELD","NOT_RECEIVED");
   billing.clearance.recalculate(c,(UUID)d.get("account_id"));
   return Map.of("depositId",depositId.toString(),"status","NOT_RECEIVED","amountMinor",amount);
  });
 }

 // ------------------------------------------------------------------ apply to an invoice
 /** POST deposits/{id}/applications {invoiceId, amountMinor}: settles part of an ISSUED invoice of the same folio from what the deposit still holds. */
 public Map<String,Object> apply(Cmd c,UUID depositId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:cashier");
  Body b=Body.of(raw,"invoiceId","amountMinor");
  UUID invoiceId=b.uuid("invoiceId");long amount=b.minor("amountMinor");
  if(amount<=0)throw BillingException.bad("invalid_amountMinor");
  return core.command(c,BillingCore.fingerprint("deposit.apply","id",depositId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> d=lockDeposit(a,depositId);
   Map<String,Object> inv=billing.lockInvoice(a,invoiceId);
   if(!d.get("account_id").equals(inv.get("account_id")))throw BillingException.conflict("deposit_invoice_other_folio");
   if(!"ISSUED".equals(inv.get("status")))throw BillingException.conflict("invoice_not_issued");
   String cur=d.get("currency").toString().trim();
   if(!cur.equals(inv.get("currency").toString().trim()))throw BillingException.conflict("currency_mismatch");
   if(amount>held(a,d))throw BillingException.conflict("deposit_amount_exceeds_held");
   long due=n(inv.get("total_minor"))-n(inv.get("paid_minor"))-n(inv.get("payer_allocated_minor"))-n(inv.get("credited_minor"))-billing.pending(a,invoiceId);
   if(amount>due)throw BillingException.conflict("deposit_amount_exceeds_due");
   UUID id=UUID.randomUUID();
   // One journal per application (a deposit may settle several invoices): its source is the application itself.
   UUID journal=core.post(a,"DEPOSIT_APPLICATION","DEPOSIT_APPLICATION",id,cur,null,
    List.of(new Line(core.systemAccount(a,"PATIENT_DEPOSITS"),amount,0),new Line(core.systemAccount(a,"PATIENT_RECEIVABLE"),0,amount)));
   core.jdbc.update("INSERT INTO "+S+"m19_deposit_applications(cell_id,facility_id,application_id,deposit_id,account_id,invoice_id,amount_minor,currency,journal_id,applied_by) VALUES(?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),id,depositId,d.get("account_id"),invoiceId,amount,cur,journal,a.actor());
   core.jdbc.update("UPDATE "+S+"m19_folio_deposits SET applied_minor=applied_minor+? WHERE cell_id=? AND facility_id=? AND deposit_id=?",amount,a.cell(),a.facility(),depositId);
   core.jdbc.update("UPDATE "+S+"m19_invoices SET paid_minor=paid_minor+?,version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=?",amount,a.cell(),a.facility(),invoiceId);
   core.event(c,"DEPOSIT",depositId,"APPLIED","HELD","HELD","m19.deposit.applied",
    Map.of("applicationId",id.toString(),"invoiceId",invoiceId.toString(),"accountId",d.get("account_id").toString(),"amountMinor",amount,"currency",cur,"journalId",journal.toString()));
   billing.reconcile(c,invoiceId);
   billing.clearance.recalculateInvoice(c,invoiceId);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("applicationId",id.toString());out.put("depositId",depositId.toString());out.put("invoiceId",invoiceId.toString());
   out.put("amountMinor",amount);out.put("currency",cur);out.put("journalId",journal.toString());
   return out;
  });
 }

 /** GET deposits/{id}/applications: the bills this deposit was used on, newest first, and which uses were taken off again. Needs m19:read. */
 public List<Map<String,Object>> uses(OperationWorkflow.Actor a,UUID depositId){
  a.require("m19:read");
  return core.scoped(a,()->core.jdbc.queryForList("SELECT x.application_id AS \"applicationId\",x.invoice_id AS \"invoiceId\",i.invoice_number AS \"invoiceNumber\",i.status AS \"invoiceStatus\","+
   "x.amount_minor AS \"amountMinor\",x.currency,x.applied_at AS \"appliedAt\",r.released_at AS \"releasedAt\",r.reason FROM "+S+"m19_deposit_applications x "+
   "JOIN "+S+"m19_invoices i ON i.cell_id=x.cell_id AND i.facility_id=x.facility_id AND i.invoice_id=x.invoice_id "+
   "LEFT JOIN "+S+"m19_deposit_application_releases r ON r.cell_id=x.cell_id AND r.facility_id=x.facility_id AND r.application_id=x.application_id "+
   "WHERE x.cell_id=? AND x.facility_id=? AND x.deposit_id=? ORDER BY x.applied_at DESC,x.application_id LIMIT 200",a.cell(),a.facility(),depositId));
 }
 /**
  * POST deposit-applications/{id}/release {reason}: takes one use of a deposit off its bill. Nothing is edited: a release row and its own entry are added
  * (Dr PATIENT_RECEIVABLE, Cr PATIENT_DEPOSITS). The bill is owed again; a bill cancelled earlier keeps its figures. No money leaves the hospital: giving
  * the deposit back stays its own request with its own approval.
  */
 public Map<String,Object> release(Cmd c,UUID applicationId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:cashier");
  Body b=Body.of(raw,"reason");String reason=b.text("reason",240);
  return core.command(c,BillingCore.fingerprint("deposit.release","id",applicationId,"body",new TreeMap<>(raw)),()->{
   List<Map<String,Object>> found=core.jdbc.queryForList("SELECT * FROM "+S+"m19_deposit_applications WHERE cell_id=? AND facility_id=? AND application_id=?",a.cell(),a.facility(),applicationId);
   if(found.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> x=found.getFirst();UUID depositId=(UUID)x.get("deposit_id"),invoiceId=(UUID)x.get("invoice_id");
   // The same order of locks as apply: the deposit, then the bill. Two people at once take turns here.
   lockDeposit(a,depositId);Map<String,Object> inv=billing.lockInvoice(a,invoiceId);
   if(!core.jdbc.queryForList("SELECT 1 FROM "+S+"m19_deposit_application_releases WHERE cell_id=? AND facility_id=? AND application_id=?",a.cell(),a.facility(),applicationId).isEmpty())
    throw BillingException.conflict("deposit_use_already_released");
   long amount=n(x.get("amount_minor"));String cur=x.get("currency").toString().trim();
   UUID journal=core.post(a,"DEPOSIT_APPLICATION_RELEASE","DEPOSIT_APPLICATION",applicationId,cur,null,
    List.of(new Line(core.systemAccount(a,"PATIENT_RECEIVABLE"),amount,0),new Line(core.systemAccount(a,"PATIENT_DEPOSITS"),0,amount)));
   core.jdbc.update("INSERT INTO "+S+"m19_deposit_application_releases(cell_id,facility_id,application_id,deposit_id,invoice_id,amount_minor,currency,reason,journal_id,released_by) VALUES(?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),applicationId,depositId,invoiceId,amount,cur,reason,journal,a.actor());
   core.jdbc.update("UPDATE "+S+"m19_folio_deposits SET applied_minor=applied_minor-? WHERE cell_id=? AND facility_id=? AND deposit_id=?",amount,a.cell(),a.facility(),depositId);
   if(!"CANCELLED".equals(inv.get("status"))){
    core.jdbc.update("UPDATE "+S+"m19_invoices SET paid_minor=paid_minor-?,status='ISSUED',settled_at=NULL,version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=?",amount,a.cell(),a.facility(),invoiceId);
    if("SETTLED".equals(inv.get("status")))core.event(c,"INVOICE",invoiceId,"REOPENED","SETTLED","ISSUED","m19.invoice.reopened",Map.of());
   }
   core.event(c,"DEPOSIT",depositId,"APPLICATION_RELEASED","HELD","HELD","m19.deposit.application_released",
    Map.of("applicationId",applicationId.toString(),"invoiceId",invoiceId.toString(),"accountId",x.get("account_id").toString(),"amountMinor",amount,"currency",cur,"journalId",journal.toString()));
   billing.clearance.recalculateInvoice(c,invoiceId);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("applicationId",applicationId.toString());out.put("depositId",depositId.toString());out.put("invoiceId",invoiceId.toString());
   out.put("amountMinor",amount);out.put("currency",cur);out.put("journalId",journal.toString());
   return out;
  });
 }

 // ------------------------------------------------------------------ refund what is left
 /** POST deposits/{id}/refunds {amountMinor, reason}: asks for part or all of what is still held to be given back. */
 public Map<String,Object> requestRefund(Cmd c,UUID depositId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:refund_request");
  Body b=Body.of(raw,"amountMinor","reason");
  long amount=b.minor("amountMinor");String reason=b.text("reason",240);
  if(amount<=0)throw BillingException.bad("invalid_amountMinor");
  return core.command(c,BillingCore.fingerprint("deposit.refund.request","id",depositId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> d=lockDeposit(a,depositId);
   if(amount>held(a,d))throw BillingException.conflict("deposit_amount_exceeds_held");
   UUID id=UUID.randomUUID();String cur=d.get("currency").toString().trim();
   try{
    core.jdbc.update("INSERT INTO "+S+"m19_deposit_refunds(cell_id,facility_id,refund_id,deposit_id,account_id,amount_minor,currency,reason,requested_by) VALUES(?,?,?,?,?,?,?,?,?)",
     a.cell(),a.facility(),id,depositId,d.get("account_id"),amount,cur,reason,a.actor());
   }catch(org.springframework.dao.DuplicateKeyException e){throw BillingException.conflict("deposit_refund_already_open");}
   core.event(c,"DEPOSIT_REFUND",id,"REQUESTED",null,"REQUESTED","m19.deposit_refund.requested",
    Map.of("depositId",depositId.toString(),"accountId",d.get("account_id").toString(),"amountMinor",amount,"currency",cur));
   return Map.of("refundId",id.toString(),"status","REQUESTED","version",1);
  });
 }
 /** POST deposit-refunds/{id}/decision {decision: APPROVE|REJECT, note?, expectedVersion?}: not by the person who asked, unless the hospital lets one person do both. */
 public Map<String,Object> decideRefund(Cmd c,UUID refundId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:refund_approve");
  Body b=Body.of(raw,"decision","note","expectedVersion");
  String d=b.text("decision",8);
  if(!d.equals("APPROVE")&&!d.equals("REJECT"))throw BillingException.bad("invalid_decision");
  String note=b.optText("note",240);
  if(d.equals("REJECT")&&note==null)throw BillingException.bad("reason_required");
  return core.command(c,BillingCore.fingerprint("deposit.refund.decide","id",refundId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> r=lockRefund(a,refundId);expected(b,r);
   if(!"REQUESTED".equals(r.get("status")))throw BillingException.conflict("invalid_state");
   boolean alone=core.alone(a,"refund_needs_second_person",r.get("requested_by"),"maker_checker_violation");
   String next=d.equals("APPROVE")?"APPROVED":"REJECTED";
   core.jdbc.update("UPDATE "+S+"m19_deposit_refunds SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE cell_id=? AND facility_id=? AND refund_id=?",
    next,a.actor(),note,a.cell(),a.facility(),refundId);
   core.event(c,"DEPOSIT_REFUND",refundId,d,"REQUESTED",next,"m19.deposit_refund."+next.toLowerCase(Locale.ROOT),Map.of("depositId",r.get("deposit_id").toString()));
   if(alone)core.decidedAlone(c,"DEPOSIT_REFUND",refundId,next,d);
   AskerNotice.tell(core,c,r.get("requested_by"),AskerNotice.Subject.DEPOSIT_REFUND,next.equals("APPROVED"),null,r.get("amount_minor"),r.get("currency"),note);
   return Map.of("refundId",refundId.toString(),"status",next,"version",n(r.get("version"))+1);
  });
 }
 /** POST deposit-refunds/{id}/settle {settlementRef}: the cashier pays out an APPROVED refund through the deposit's own payment method. */
 public Map<String,Object> settleRefund(Cmd c,UUID refundId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:cashier");
  Body b=Body.of(raw,"settlementRef","expectedVersion");
  String ref=b.text("settlementRef",160);
  return core.command(c,BillingCore.fingerprint("deposit.refund.settle","id",refundId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> r=lockRefund(a,refundId);expected(b,r);
   if(!"APPROVED".equals(r.get("status")))throw BillingException.conflict("invalid_state");
   UUID depositId=(UUID)r.get("deposit_id");
   Map<String,Object> d=lockDeposit(a,depositId);
   long amount=n(r.get("amount_minor"));
   if(n(d.get("amount_minor"))-n(d.get("applied_minor"))-n(d.get("refunded_minor"))<amount)throw BillingException.conflict("deposit_amount_exceeds_held");
   List<Map<String,Object>> tt=core.jdbc.queryForList("SELECT * FROM "+S+"m19_tender_types WHERE cell_id=? AND facility_id=? AND code=?",a.cell(),a.facility(),d.get("tender_code"));
   if(tt.isEmpty())throw BillingException.notConfigured("tender_not_configured");
   Map<String,Object> t=tt.getFirst();
   if(Boolean.TRUE.equals(t.get("requires_gateway")))throw BillingException.notConfigured("gateway_refund_not_configured");
   String cur=r.get("currency").toString().trim();
   // Cash leaves the person's own open drawer, never more than it holds.
   UUID shift="CASH".equals(t.get("kind"))?CashDrawer.takeOut(core,a,r.get("currency"),amount):null;
   UUID journal=core.post(a,"DEPOSIT_REFUND","DEPOSIT_REFUND",refundId,cur,null,
    List.of(new Line(core.systemAccount(a,"PATIENT_DEPOSITS"),amount,0),new Line((String)t.get("ledger_account_code"),0,amount)));
   core.jdbc.update("UPDATE "+S+"m19_deposit_refunds SET status='SETTLED',settled_by=?,settled_at=clock_timestamp(),settlement_ref=?,shift_id=?,journal_id=?,version=version+1 "+
    "WHERE cell_id=? AND facility_id=? AND refund_id=?",a.actor(),ref,shift,journal,a.cell(),a.facility(),refundId);
   core.jdbc.update("UPDATE "+S+"m19_folio_deposits SET refunded_minor=refunded_minor+? WHERE cell_id=? AND facility_id=? AND deposit_id=?",amount,a.cell(),a.facility(),depositId);
   core.event(c,"DEPOSIT_REFUND",refundId,"SETTLED","APPROVED","SETTLED","m19.deposit_refund.settled",
    Map.of("depositId",depositId.toString(),"accountId",r.get("account_id").toString(),"amountMinor",amount,"currency",cur,"journalId",journal.toString()));
   return Map.of("refundId",refundId.toString(),"status","SETTLED","journalId",journal.toString());
  });
 }
 public List<Map<String,Object>> refunds(OperationWorkflow.Actor a,String status){return refunds(a,status,null,null);}
 /** GET deposit-refunds?status=&from=&to=: newest first, at most 200; with from and to only those asked for on these days. */
 public List<Map<String,Object>> refunds(OperationWorkflow.Actor a,String status,String from,String to){
  a.require("m19:read");
  if(status!=null&&status.isBlank())status=null;
  if(status!=null&&!Set.of("REQUESTED","APPROVED","REJECTED","SETTLED").contains(status))throw BillingException.bad("invalid_status");
  String st=status;
  LedgerSpan span=(from==null||from.isBlank())&&(to==null||to.isBlank())?LedgerSpan.ALL:LedgerSpan.of(from,to,billing.zone(a));
  return core.scoped(a,()->core.jdbc.queryForList(REFUND_SQL+"WHERE r.cell_id=? AND r.facility_id=? AND (?::text IS NULL OR r.status=?) AND (?::timestamptz IS NULL OR r.requested_at>=?) AND (?::timestamptz IS NULL OR r.requested_at<?) ORDER BY r.requested_at DESC,r.refund_id LIMIT 200",
   a.actor(),a.cell(),a.facility(),st,st,span.from(),span.from(),span.until(),span.until()));
 }
}
