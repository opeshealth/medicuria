package org.medicuria.operations.billing;

import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.stereotype.Service;
import org.medicuria.operations.api.FacilitySettingValues;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Corrections that wait for a second person (V1326): a credit note, a charge reversal, money moved between accounts, and a payer's share typed on an
 * invoice. Each has its own hospital setting; while it is 0 (as shipped and drawn) the step acts at once and this class only passes it on. While it is
 * 1 the same route records a request instead, and a different person with m19:refund_approve decides. Approving carries out exactly what was asked, in
 * the name of the person who asked, in the same transaction; PostgreSQL refuses the step without that decision. Cancelling an invoice has had its own
 * request since V516; {@link #directCancellation} makes the service follow the setting the screen already follows.
 */
@Service
public class CorrectionRequestService {
 private static final String S="medicuria_operations.";
 private static final Map<String,String> SETTING=Map.of("CREDIT_NOTE","credit_note_needs_second_person","CHARGE_REVERSAL","charge_reversal_needs_second_person",
  "TREASURY_TRANSFER","money_transfer_needs_second_person","PAYER_SHARE","payer_share_needs_second_person");
 private static final Map<String,String> PERMISSION=Map.of("CREDIT_NOTE","m19:cancel_invoice","CHARGE_REVERSAL","m19:reverse_charge","TREASURY_TRANSFER","m19:cashier","PAYER_SHARE","m19:payer");
 private final BillingCore core;
 private final BillingService billing;
 private final InvoiceAdjustmentService adjustments;
 private final LedgerReportService ledger;
 public CorrectionRequestService(BillingCore core,BillingService billing,InvoiceAdjustmentService adjustments,LedgerReportService ledger){
  this.core=core;this.billing=billing;this.adjustments=adjustments;this.ledger=ledger;
 }
 private boolean on(OperationWorkflow.Actor a,String setting){
  return core.scoped(a,()->FacilitySettingValues.number(core.jdbc,a.cell(),a.facility(),"M19",setting)==1);
 }

 // ------------------------------------------------------------------ the routes
 /** Cancelling at once is refused while the hospital wants a request that a second person decides (setting invoice_cancellation_needs_request). */
 public void directCancellation(OperationWorkflow.Actor a){
  a.require("m19:cancel_invoice");
  if(on(a,"invoice_cancellation_needs_request"))throw BillingException.conflict("cancellation_needs_request");
 }
 /** Runs {@code now} at once, or records the request for it when the hospital wants a second person for this kind of correction. */
 public Object ask(String kind,Cmd c,UUID subject,Map<String,Object> raw,Supplier<Object> now){return ask(kind,c,subject,raw,AgreedShare.Answer.UNREAD,now);}
 /** {@code agreed}: for PAYER_SHARE, what the insurance service said; the share is compared when it is asked, so the second person never approves an unexplained figure. */
 public Object ask(String kind,Cmd c,UUID subject,Map<String,Object> raw,AgreedShare.Answer agreed,Supplier<Object> now){
  OperationWorkflow.Actor a=c.actor();
  // The insurer's share may be billed by the insurance service or by a job of the hospital, the same rule as when it acts at once.
  // Moving money: the jobs the hospital picked (cash_banking_by), checked inside the command where the setting is read.
  if("PAYER_SHARE".equals(kind))BillingService.requireShare(a);else if("TREASURY_TRANSFER".equals(kind))a.require("m19:read");else a.require(PERMISSION.get(kind));
  if(!on(a,SETTING.get(kind)))return now.get();
  Map<String,Object> body=new TreeMap<>(raw==null?Map.of():raw);
  Body b=switch(kind){
   case "CHARGE_REVERSAL"->Body.of(body,"reason","expectedVersion");
   case "CREDIT_NOTE"->Body.of(body,"amountMinor","reason");
   case "PAYER_SHARE"->Body.of(body,"payerRef","claimRef","amountMinor","percentBp","reason");
   default->Body.of(body,"kind","fromAccountCode","toAccountCode","amountMinor","currency","reference","shiftId","closedShiftId","feeMinor");
  };
  return core.command(c,BillingCore.fingerprint("correction.request","kind",kind,"id",subject,"body",body),()->{
   UUID patient=null;long amount;String currency,reason;
   switch(kind){
    case "CHARGE_REVERSAL"->{
     Map<String,Object> ch=one("SELECT ch.status,ch.currency,ch.net_minor+ch.tax_minor AS amount,ac.patient_ref FROM "+S+"m19_charges ch JOIN "+S+"m19_accounts ac ON ac.cell_id=ch.cell_id AND ac.facility_id=ch.facility_id AND ac.account_id=ch.account_id "+
      "WHERE ch.cell_id=? AND ch.facility_id=? AND ch.charge_id=?",a,subject);
     if(!List.of("CALCULATED","POSTED","INVOICED").contains(ch.get("status")))throw BillingException.conflict("invalid_state");
     reason=b.text("reason",240);amount=((Number)ch.get("amount")).longValue();currency=ch.get("currency").toString().trim();patient=(UUID)ch.get("patient_ref");
     body.remove("expectedVersion");   // the charge may be read again before the decision; its state is checked when the step is carried out
    }
    case "CREDIT_NOTE","PAYER_SHARE"->{
     Map<String,Object> inv=one("SELECT i.status,i.currency,i.total_minor,i.total_minor-i.paid_minor-i.payer_allocated_minor-i.credited_minor"+
      // Money of a payment started and not yet confirmed is not given away a second time.
      "-COALESCE((SELECT sum(p.amount_minor) FROM "+S+"m19_payments p WHERE p.cell_id=i.cell_id AND p.facility_id=i.facility_id AND p.invoice_id=i.invoice_id AND p.status IN('INITIATED','UNKNOWN_PENDING_LOOKUP')),0) AS due,ac.patient_ref FROM "+S+"m19_invoices i JOIN "+S+"m19_accounts ac ON ac.cell_id=i.cell_id AND ac.facility_id=i.facility_id AND ac.account_id=i.account_id "+
      "WHERE i.cell_id=? AND i.facility_id=? AND i.invoice_id=?",a,subject);
     if(!"ISSUED".equals(inv.get("status")))throw BillingException.conflict("invoice_not_issued");
     Long bp=kind.equals("PAYER_SHARE")?b.optMinor("percentBp"):null;
     if(bp!=null&&(bp<=0||bp>10000))throw BillingException.bad("invalid_percentBp");
     // The amount is fixed when it is asked, so the second person approves a figure and not a percentage.
     amount=bp==null?b.minor("amountMinor"):Math.multiplyExact(((Number)inv.get("total_minor")).longValue(),bp.longValue())/10000;
     if(amount<=0)throw BillingException.bad("invalid_amountMinor");
     if(amount>((Number)inv.get("due")).longValue())throw BillingException.conflict(kind.equals("CREDIT_NOTE")?"credit_note_exceeds_balance":"amount_exceeds_balance");
     if(bp!=null){body.remove("percentBp");body.put("amountMinor",amount);}
     if(kind.equals("PAYER_SHARE")){
      AgreedShare.Check k=AgreedShare.check(core,a,subject,((Number)inv.get("total_minor")).longValue(),b.text("payerRef",120),amount,agreed,b.optText("reason",240));
      body.remove("reason");
      if(k!=null)body.put("agreedShare",k.asMap());
     }
     reason=kind.equals("CREDIT_NOTE")?b.text("reason",240):shorten(b.text("payerRef",120)+(b.optText("claimRef",120)==null?"":" · "+b.optText("claimRef",120)));
     currency=inv.get("currency").toString().trim();patient=(UUID)inv.get("patient_ref");
    }
    default->{
     ledger.mayMove(a,b.optUuid("closedShiftId"));
     amount=b.minor("amountMinor");if(amount<=0)throw BillingException.bad("invalid_amountMinor");
     currency=b.currency("currency");
     reason=shorten(b.code("fromAccountCode")+" → "+b.code("toAccountCode")+" · "+b.text("reference",160));
    }
   }
   UUID id=kind.equals("TREASURY_TRANSFER")?subject:UUID.randomUUID();
   try{
    core.jdbc.update("INSERT INTO "+S+"m19_correction_requests(cell_id,facility_id,request_id,kind,subject_id,patient_ref,amount_minor,currency,reason,body,requested_by) VALUES(?,?,?,?,?,?,?,?,?,?::jsonb,?)",
     a.cell(),a.facility(),id,kind,subject,patient,amount,currency,reason,core.encode(body),a.actor());
   }catch(org.springframework.dao.DuplicateKeyException e){throw BillingException.conflict("correction_already_requested");}
   core.event(c,"CORRECTION_REQUEST",id,"REQUESTED",null,"REQUESTED",null,Map.of("kind",kind,"subjectId",subject.toString(),"amountMinor",amount));
   return Map.of("requestId",id.toString(),"kind",kind,"status","REQUESTED","amountMinor",amount,"currency",currency,"version",1);
  });
 }
 private static String shorten(String s){return s.length()>240?s.substring(0,240):s;}
 private Map<String,Object> one(String sql,OperationWorkflow.Actor a,UUID id){
  List<Map<String,Object>> r=core.jdbc.queryForList(sql,a.cell(),a.facility(),id);
  if(r.isEmpty())throw BillingException.notFound("not_found");
  return r.getFirst();
 }

 // ------------------------------------------------------------------ worklist and decision
 /** Correction requests, newest first, at most 200, with whether the caller asked for each. Needs m19:read. */
 public List<Map<String,Object>> list(OperationWorkflow.Actor a,String status){
  a.require("m19:read");
  if(status!=null&&!status.matches("REQUESTED|APPROVED|REJECTED"))throw BillingException.bad("invalid_status");
  return core.scoped(a,()->core.jdbc.queryForList("SELECT q.request_id AS \"requestId\",q.kind,q.subject_id AS \"subjectId\",q.patient_ref AS \"patientRef\",l.display_name AS \"patientName\","+BillingCore.kindOf("q.patient_ref")+"q.amount_minor AS \"amountMinor\",q.currency,"+
   "q.reason,q.status,q.requested_by AS \"requestedBy\",q.requested_at AS \"requestedAt\",(q.requested_by=?) AS \"requestedByMe\",q.decided_by AS \"decidedBy\",q.decided_at AS \"decidedAt\",q.decision_note AS \"decisionNote\",q.version "+
   "FROM "+S+"m19_correction_requests q LEFT JOIN "+S+"m19_patient_labels l ON l.cell_id=q.cell_id AND l.facility_id=q.facility_id AND l.patient_ref=q.patient_ref "+
   "WHERE q.cell_id=? AND q.facility_id=? AND (?::text IS NULL OR q.status=?) ORDER BY q.requested_at DESC,q.request_id LIMIT 200",a.actor(),a.cell(),a.facility(),status,status));
 }
 /** APPROVE carries the correction out for the person who asked; REJECT needs a note. Never decided by that person. */
 public Map<String,Object> decide(Cmd c,UUID requestId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:refund_approve");
  Body b=Body.of(raw,"decision","note","expectedVersion");
  String decision=b.text("decision",10),note=b.optText("note",240);
  if(!decision.equals("APPROVE")&&!decision.equals("REJECT"))throw BillingException.bad("invalid_decision");
  if(decision.equals("REJECT")&&note==null)throw BillingException.bad("reason_required");
  ledger.zone(a);   // read before the transaction, so that a transfer finds it ready
  return core.command(c,BillingCore.fingerprint("correction.decide","id",requestId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> r=one("SELECT q.*,q.body::text AS body_text FROM "+S+"m19_correction_requests q WHERE q.cell_id=? AND q.facility_id=? AND q.request_id=? FOR UPDATE",a,requestId);
   if(b.optMinor("expectedVersion")!=null&&b.optMinor("expectedVersion")!=((Number)r.get("version")).longValue())throw BillingException.conflict("stale_version");
   if(!"REQUESTED".equals(r.get("status")))throw BillingException.conflict("invalid_state");
   if(a.actor().equals(r.get("requested_by")))throw BillingException.denied("maker_checker_violation");
   String next=decision.equals("APPROVE")?"APPROVED":"REJECTED",kind=(String)r.get("kind");
   core.jdbc.update("UPDATE "+S+"m19_correction_requests SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE cell_id=? AND facility_id=? AND request_id=?",
    next,a.actor(),note,a.cell(),a.facility(),requestId);
   core.event(c,"CORRECTION_REQUEST",requestId,next,"REQUESTED",next,null,Map.of("kind",kind,"subjectId",r.get("subject_id").toString()));
   AskerNotice.tell(core,c,r.get("requested_by"),AskerNotice.Subject.valueOf(kind),next.equals("APPROVED"),null,r.get("amount_minor"),r.get("currency"),note);
   if(next.equals("APPROVED")){
    UUID subject=(UUID)r.get("subject_id");Map<String,Object> body=core.decode((String)r.get("body_text"));
    Cmd step=new Cmd(new OperationWorkflow.Actor((UUID)r.get("requested_by"),a.cell(),a.facility(),new HashSet<>(List.of("m19:read",PERMISSION.get(kind)))),
     UUID.nameUUIDFromBytes(("m19-correction|"+requestId).getBytes(StandardCharsets.UTF_8)));
    switch(kind){
     case "CHARGE_REVERSAL"->billing.reverseCharge(step,subject,body);
     case "CREDIT_NOTE"->adjustments.creditNote(step,subject,body);
     case "PAYER_SHARE"->{
      Object asked=body.remove("agreedShare");
      adjustments.allocateApproved(step,subject,body,asked instanceof Map<?,?> k?AgreedShare.Check.of(k):null);
     }
     // The asker was checked against the picked jobs when asking; the step runs with the asker as the mover.
     default->ledger.transferMoney(step,body,true);
    }
   }
   return Map.of("requestId",requestId.toString(),"status",next,"version",((Number)r.get("version")).longValue()+1);
  });
 }
}
