package org.medicuria.operations.billing;

import java.math.BigInteger;
import java.util.*;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.billing.BillingCore.Line;
import org.medicuria.operations.billing.BillingLedgerPort.AllocationView;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Invoice-level adjustments reached from the invoice and cashier screens.
 * <ul>
 * <li>Payer allocation is a thin adapter over the existing {@link BillingService#allocatePayerShare}: no new business rule, permission
 * m19:payer is enforced there. The business key is derived from the actor and the Idempotency-Key, so a retry is a replay.</li>
 * <li>Credit note (V510, owner decision 2026-12-11): reduces the open balance of an ISSUED invoice by at most that balance, with a
 * reason, under the same authority as cancelling (m19:cancel_invoice). The balanced CREDIT_NOTE journal debits the accounts the invoice's
 * charges credited when they were posted (revenue and tax payable), in proportion, and credits patient receivable. An invoice whose
 * balance reaches zero this way is SETTLED by the same rule as any other settlement ({@link BillingService#reconcile}).</li>
 * <li>Manual payment (V510): records a non-cash payment already received (bank transfer, mobile money, card terminal) against an EXISTING
 * issued invoice through the ordinary cashier payment path ({@link CashierService#pay}: same receipt, journal, balance and shift rules).
 * Cash is refused (it goes through the drawer), and the same tender and external reference can never be recorded twice in the facility.</li>
 * </ul>
 */
@Service
public class InvoiceAdjustmentService {
 private final BillingService billing;
 private final BillingCore core;
 private final CashierService cashier;
 public InvoiceAdjustmentService(BillingService billing,BillingCore core,CashierService cashier){this.billing=billing;this.core=core;this.cashier=cashier;}

 static String allocationKey(Cmd c){return "INVOICE-ALLOC|"+c.actor().actor()+"|"+c.id();}

 public AllocationView allocate(Cmd c,UUID invoiceId,Map<String,Object> raw){
  c.actor().require("m19:payer");   // checked here too, before the body is read; allocatePayerShare checks it again
  Body b=Body.of(raw,"payerRef","claimRef","amountMinor");
  return billing.allocatePayerShare(c,invoiceId,b.text("payerRef",120),b.optText("claimRef",120),b.minor("amountMinor"),allocationKey(c));
 }

 // ------------------------------------------------------------------ credit note
 public Map<String,Object> creditNote(Cmd c,UUID invoiceId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:cancel_invoice");
  Body b=Body.of(raw,"amountMinor","reason","expectedVersion");
  long amount=b.minor("amountMinor");String reason=b.text("reason",240);Long expected=b.optMinor("expectedVersion");
  if(amount<=0)throw BillingException.bad("invalid_amountMinor");
  return core.command(c,BillingCore.fingerprint("invoice.credit_note","id",invoiceId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> inv=billing.lockInvoice(a,invoiceId);
   if(expected!=null&&expected!=((Number)inv.get("version")).longValue())throw BillingException.conflict("stale_version");
   if(!"ISSUED".equals(inv.get("status")))throw BillingException.conflict("invoice_not_creditable");
   long open=BillingService.openBalance(inv)-billing.pending(a,invoiceId);   // money in flight is not creditable
   if(amount>open)throw BillingException.conflict("amount_exceeds_balance");
   String cur=inv.get("currency").toString();
   // What the invoice's charges credited when posted (revenue per charge code, tax payable): the credit note reverses the same accounts.
   List<Map<String,Object>> credited=core.jdbc.queryForList("SELECT l.account_code,sum(l.credit_minor) AS amt FROM medicuria_operations.m19_invoice_lines il "+
    "JOIN medicuria_operations.m19_journals j ON j.cell_id=il.cell_id AND j.facility_id=il.facility_id AND j.source_type='CHARGE' AND j.source_id=il.charge_id AND j.kind='CHARGE_POST' "+
    "JOIN medicuria_operations.m19_journal_lines l ON l.cell_id=j.cell_id AND l.facility_id=j.facility_id AND l.journal_id=j.journal_id "+
    "WHERE il.cell_id=? AND il.facility_id=? AND il.invoice_id=? AND l.credit_minor>0 GROUP BY l.account_code ORDER BY l.account_code",a.cell(),a.facility(),invoiceId);
   List<String> accounts=new ArrayList<>();List<Long> weights=new ArrayList<>();
   for(Map<String,Object> r:credited){accounts.add((String)r.get("account_code"));weights.add(((Number)r.get("amt")).longValue());}
   long[] shares=proportional(amount,weights);
   if(shares==null)throw BillingException.conflict("invoice_has_no_posted_revenue");
   List<Line> lines=new ArrayList<>();
   for(int i=0;i<shares.length;i++)if(shares[i]>0)lines.add(new Line(accounts.get(i),shares[i],0));
   lines.add(new Line(core.systemAccount(a,"PATIENT_RECEIVABLE"),0,amount));
   UUID id=UUID.randomUUID();
   UUID journal=core.post(a,"CREDIT_NOTE","CREDIT_NOTE",id,cur,null,lines);
   long number=core.nextNumber(a,"CREDIT_NOTE");
   core.jdbc.update("INSERT INTO medicuria_operations.m19_invoice_credit_notes(cell_id,facility_id,credit_note_id,credit_note_number,invoice_id,amount_minor,currency,reason,journal_id,issued_by) VALUES(?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),id,number,invoiceId,amount,cur,reason,journal,a.actor());
   core.jdbc.update("UPDATE medicuria_operations.m19_invoices SET credited_minor=credited_minor+?,version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=?",amount,a.cell(),a.facility(),invoiceId);
   core.event(c,"CREDIT_NOTE",id,"ISSUED",null,"ISSUED","m19.invoice.credited",
    Map.of("invoiceId",invoiceId.toString(),"creditNoteNumber",number,"amountMinor",amount,"currency",cur.trim()));
   billing.reconcile(c,invoiceId);billing.clearance.recalculateInvoice(c,invoiceId);
   Map<String,Object> after=billing.lockInvoice(a,invoiceId);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("creditNoteId",id.toString());out.put("creditNoteNumber",number);out.put("invoiceId",invoiceId.toString());out.put("amountMinor",amount);
   out.put("currency",cur.trim());out.put("journalId",journal.toString());out.put("invoiceStatus",after.get("status"));
   out.put("patientDueMinor",BillingService.openBalance(after));out.put("version",((Number)after.get("version")).longValue());
   return out;
  });
 }
 /**
  * Splits {@code amount} over the weights in proportion (floor), the remainder going to the largest weight (first on a tie), so the parts
  * always add up to exactly {@code amount}. Null when there is nothing to weigh.
  */
 static long[] proportional(long amount,List<Long> weights){
  BigInteger sum=BigInteger.ZERO;
  for(long w:weights)sum=sum.add(BigInteger.valueOf(w));
  if(weights.isEmpty()||sum.signum()<=0)return null;
  long[] out=new long[weights.size()];long used=0;int largest=0;
  for(int i=0;i<out.length;i++){
   out[i]=BigInteger.valueOf(amount).multiply(BigInteger.valueOf(weights.get(i))).divide(sum).longValueExact();
   used+=out[i];
   if(weights.get(i)>weights.get(largest))largest=i;
  }
  out[largest]+=amount-used;
  return out;
 }

 // ------------------------------------------------------------------ manual (non-cash) payment of an existing invoice
 public Map<String,Object> manualPayment(Cmd c,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:cashier");
  Body b=Body.of(raw,"invoiceId","amountMinor","tenderCode","externalRef");
  UUID invoiceId=b.uuid("invoiceId");long amount=b.minor("amountMinor");String tender=b.code("tenderCode");String ext=b.text("externalRef",120);
  if(amount<=0)throw BillingException.bad("invalid_amountMinor");
  return core.command(c,BillingCore.fingerprint("payment.manual","body",new TreeMap<>(raw)),()->{
   List<Map<String,Object>> t=core.jdbc.queryForList("SELECT kind,requires_gateway FROM medicuria_operations.m19_tender_types WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE'",a.cell(),a.facility(),tender);
   if(t.isEmpty())throw BillingException.notConfigured("tender_not_configured");
   if("CASH".equals(t.getFirst().get("kind")))throw BillingException.conflict("tender_must_be_non_cash");
   // A manual entry records money already received: it never starts a charge at a payment provider.
   if(Boolean.TRUE.equals(t.getFirst().get("requires_gateway")))throw BillingException.conflict("tender_requires_gateway");
   if(Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_manual_payment_refs WHERE cell_id=? AND facility_id=? AND tender_code=? AND external_ref=?) "+
     "OR EXISTS(SELECT 1 FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND tender_code=? AND external_ref=? AND status<>'FAILED')",
     Boolean.class,a.cell(),a.facility(),tender,ext,a.cell(),a.facility(),tender,ext)))
    throw BillingException.conflict("duplicate_external_reference");
   Map<String,Object> body=new LinkedHashMap<>();
   body.put("invoiceId",invoiceId.toString());body.put("tenderCode",tender);body.put("amountMinor",amount);body.put("externalRef",ext);
   body.put("businessKey","MANUAL|"+a.actor()+"|"+c.id());
   Map<String,Object> p=cashier.pay(c,body);   // same transaction: a refusal below undoes the payment too
   try{
    core.jdbc.update("INSERT INTO medicuria_operations.m19_manual_payment_refs(cell_id,facility_id,tender_code,external_ref,payment_id,recorded_by) VALUES(?,?,?,?,?,?)",
     a.cell(),a.facility(),tender,ext,UUID.fromString(String.valueOf(p.get("paymentId"))),a.actor());
   }catch(DuplicateKeyException e){throw BillingException.conflict("duplicate_external_reference");}
   return p;
  });
 }
}
