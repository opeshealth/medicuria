package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.stereotype.Service;
import org.medicuria.operations.api.FacilitySettingValues;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Routine payment clearance of one account (decision 1). Cleared: PAID, INSURED, CREDIT, EXEMPT. Not cleared: NO_CHARGE, UNPAID,
 * PARTIAL, DISPUTED, UNVERIFIED_ELECTRONIC. The state is derived from the local ledger on every read and never changes the ledger.
 * Emergency care does not read it: M03 bypasses it and the debt stays here.
 */
@Service
public class PaymentClearance {
 private static final Set<String> CLEARED=Set.of("PAID","INSURED","CREDIT","EXEMPT");
 private static final String T="medicuria_operations.";
 /** Payment row {@code p} and its tender {@code t}: cash taken in an open drawer, a gateway-confirmed payment and an independently verified transfer are confirmed funds. */
 static final String VERIFIED="(t.kind='CASH' OR t.requires_gateway OR EXISTS(SELECT 1 FROM "+T+"m19_payment_verifications v WHERE v.cell_id=p.cell_id AND v.facility_id=p.facility_id AND v.payment_id=p.payment_id))";
 private static final String COVERAGE_SQL="SELECT coverage_id AS \"coverageId\",account_id AS \"accountId\",kind,limit_minor AS \"limitMinor\",basis_ref AS \"basisRef\",valid_until AS \"validUntil\",status,requested_by AS \"requestedBy\","+
  "requested_at AS \"requestedAt\",decided_by AS \"decidedBy\",decided_at AS \"decidedAt\",decision_note AS \"decisionNote\",revoke_reason AS \"revokeReason\",version FROM "+T+"m19_coverages ";
 private final BillingCore core;
 public PaymentClearance(BillingCore core){this.core=core;}

 record Decision(String state,long obligation,long confirmed,long unverified,long insured,String currency,UUID coverage){
  boolean cleared(){return CLEARED.contains(state);}
 }
 /**
  * The rule itself, pure and in order of priority. A dispute wins over everything; an insurer's share counts before credit; electronic money
  * nobody has verified clears nothing.
  */
 static String state(long obligation,long confirmed,long unverified,long insured,boolean disputed,boolean exempt,long credit){
  if(disputed)return "DISPUTED";
  if(exempt)return "EXEMPT";
  if(obligation==0)return "NO_CHARGE";
  if(confirmed>=obligation)return "PAID";
  if(confirmed+insured>=obligation)return "INSURED";
  if(credit>0&&confirmed+insured+credit>=obligation)return "CREDIT";
  if(unverified>0)return "UNVERIFIED_ELECTRONIC";
  return confirmed+insured>0?"PARTIAL":"UNPAID";
 }
 /** One account has one currency and every amount below is in it, so nothing is ever converted. */
 Decision derive(OperationWorkflow.Actor a,UUID account){
  Map<String,Object> m;
  try{m=core.jdbc.queryForMap("SELECT a.currency,"+
   "(SELECT COALESCE(sum(c.net_minor+c.tax_minor),0) FROM "+T+"m19_charges c WHERE c.cell_id=a.cell_id AND c.facility_id=a.facility_id AND c.account_id=a.account_id AND c.status IN('CALCULATED','POSTED','INVOICED'))-(SELECT COALESCE(sum(i.credited_minor),0) FROM "+T+"m19_invoices i WHERE i.cell_id=a.cell_id AND i.facility_id=a.facility_id AND i.account_id=a.account_id AND i.status IN('ISSUED','SETTLED')) AS obligation,"+
   "f.confirmed,f.unverified,"+
   // a deposit applied to an invoice (V511) is confirmed money when it came in cash or a second person checked the transfer (V1320)
   "g.applied,g.applied_unverified,"+
   // an insurer share counts once per claim and invoice, and only when it belongs to a claim or is already settled
   "(SELECT COALESCE(sum(x.amt),0) FROM (SELECT max(l.amount_minor) AS amt FROM "+T+"m19_payer_allocations l JOIN "+T+"m19_invoices i ON i.cell_id=l.cell_id AND i.facility_id=l.facility_id AND i.invoice_id=l.invoice_id "+
   "WHERE l.cell_id=a.cell_id AND l.facility_id=a.facility_id AND i.account_id=a.account_id AND (l.status='SETTLED' OR (l.status='ALLOCATED' AND l.claim_ref IS NOT NULL)) GROUP BY i.invoice_id,COALESCE(l.claim_ref,l.allocation_id::text)) x) AS insured,"+
   "EXISTS(SELECT 1 FROM "+T+"m19_invoices i WHERE i.cell_id=a.cell_id AND i.facility_id=a.facility_id AND i.account_id=a.account_id AND i.dispute_open) AS disputed,"+
   "k.coverage_id,k.kind,k.limit_minor FROM "+T+"m19_accounts a CROSS JOIN LATERAL ("+
   "SELECT COALESCE(sum(q.net) FILTER(WHERE q.ok),0) AS confirmed,COALESCE(sum(q.net) FILTER(WHERE NOT q.ok),0) AS unverified FROM (SELECT (p.status='CONFIRMED' AND "+VERIFIED+") AS ok,"+
   // an approved refund is already promised back to the patient; one that also corrects the bill leaves nothing more to pay
   "p.amount_minor-COALESCE((SELECT sum(r.amount_minor) FROM "+T+"m19_refunds r WHERE r.cell_id=p.cell_id AND r.facility_id=p.facility_id AND r.payment_id=p.payment_id AND (r.status='SETTLED' OR (r.status='APPROVED' AND NOT r.with_credit_note))),0) AS net "+
   "FROM "+T+"m19_payments p JOIN "+T+"m19_invoices i ON i.cell_id=p.cell_id AND i.facility_id=p.facility_id AND i.invoice_id=p.invoice_id "+
   "JOIN "+T+"m19_tender_types t ON t.cell_id=p.cell_id AND t.facility_id=p.facility_id AND t.code=p.tender_code "+
   "WHERE p.cell_id=a.cell_id AND p.facility_id=a.facility_id AND i.account_id=a.account_id AND p.status<>'FAILED') q) f "+
   "CROSS JOIN LATERAL (SELECT COALESCE(sum(q.amount_minor) FILTER(WHERE q.ok),0) AS applied,COALESCE(sum(q.amount_minor) FILTER(WHERE NOT q.ok),0) AS applied_unverified FROM (SELECT x.amount_minor,"+DepositService.VERIFIED+" AS ok "+
   "FROM "+T+"m19_deposit_applications x JOIN "+T+"m19_folio_deposits d ON d.cell_id=x.cell_id AND d.facility_id=x.facility_id AND d.deposit_id=x.deposit_id "+
   "WHERE x.cell_id=a.cell_id AND x.facility_id=a.facility_id AND x.account_id=a.account_id AND "+DepositService.LIVE+") q) g "+
   "LEFT JOIN "+T+"m19_coverages k ON k.cell_id=a.cell_id AND k.facility_id=a.facility_id AND k.account_id=a.account_id AND k.status='APPROVED' AND k.valid_until>clock_timestamp() "+
   "WHERE a.cell_id=? AND a.facility_id=? AND a.account_id=?",a.cell(),a.facility(),account);
  }catch(EmptyResultDataAccessException e){throw BillingException.notFound("not_found");}
  Policy p=policy(a);
  long obligation=n(m,"obligation"),confirmed=n(m,"confirmed")+n(m,"applied"),unverified=n(m,"unverified")+n(m,"applied_unverified"),insured=p.insurance()?n(m,"insured"):0;
  String kind=(String)m.get("kind");
  if("CREDIT".equals(kind)?!p.credit():!p.exemption())kind=null;
  return new Decision(state(obligation,confirmed,unverified,insured,(Boolean)m.get("disputed"),"EXEMPTION".equals(kind),"CREDIT".equals(kind)?n(m,"limit_minor"):0),
   obligation,confirmed,unverified,insured,m.get("currency").toString(),(UUID)m.get("coverage_id"));
 }

 /**
  * Whether an issued bill leaves nothing for the patient: the insurer's share (counted as in {@link #derive}) and the money received cover it. Money not yet
  * checked, a refund already promised or an open dispute: no. Call inside the scoped transaction.
  */
 boolean patientOwesNothing(OperationWorkflow.Actor a,UUID invoice){
  if(!policy(a).insurance())return false;
  return Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT NOT i.dispute_open AND s.insured>0 AND i.total_minor-i.credited_minor-i.paid_minor-s.insured"+
   "+COALESCE((SELECT sum(r.amount_minor) FROM "+T+"m19_refunds r JOIN "+T+"m19_payments p ON p.cell_id=r.cell_id AND p.facility_id=r.facility_id AND p.payment_id=r.payment_id "+
   "WHERE p.cell_id=i.cell_id AND p.facility_id=i.facility_id AND p.invoice_id=i.invoice_id AND r.status='APPROVED' AND NOT r.with_credit_note),0)<=0 "+
   "AND NOT EXISTS(SELECT 1 FROM "+T+"m19_payments p JOIN "+T+"m19_tender_types t ON t.cell_id=p.cell_id AND t.facility_id=p.facility_id AND t.code=p.tender_code "+
   "WHERE p.cell_id=i.cell_id AND p.facility_id=i.facility_id AND p.invoice_id=i.invoice_id AND p.status='CONFIRMED' AND NOT "+VERIFIED+") "+
   "AND NOT EXISTS(SELECT 1 FROM "+T+"m19_deposit_applications x JOIN "+T+"m19_folio_deposits d ON d.cell_id=x.cell_id AND d.facility_id=x.facility_id AND d.deposit_id=x.deposit_id "+
   "WHERE x.cell_id=i.cell_id AND x.facility_id=i.facility_id AND x.invoice_id=i.invoice_id AND "+DepositService.LIVE+" AND NOT "+DepositService.VERIFIED+") "+
   "FROM "+T+"m19_invoices i CROSS JOIN LATERAL (SELECT COALESCE(sum(q.amt),0) AS insured FROM (SELECT max(l.amount_minor) AS amt FROM "+T+"m19_payer_allocations l "+
   "WHERE l.cell_id=i.cell_id AND l.facility_id=i.facility_id AND l.invoice_id=i.invoice_id AND (l.status='SETTLED' OR (l.status='ALLOCATED' AND l.claim_ref IS NOT NULL)) "+
   "GROUP BY COALESCE(l.claim_ref,l.allocation_id::text)) q) s WHERE i.cell_id=? AND i.facility_id=? AND i.invoice_id=?",Boolean.class,a.cell(),a.facility(),invoice));
 }

 /** The facility's approved policy (M19 settings). It is read on every answer, so a change applies at once; without one the documented defaults apply. */
 record Policy(UUID id,boolean routineCheck,boolean insurance,boolean credit,boolean exemption,int maxDays,String currency,Long maxCredit){}
 private Policy policy(OperationWorkflow.Actor a){
  return core.jdbc.query("SELECT * FROM "+T+"m19_clearance_policies WHERE cell_id=? AND facility_id=? AND status='ACTIVE'",(r,i)->new Policy(r.getObject("policy_id",UUID.class),r.getBoolean("routine_check"),
   r.getBoolean("accept_insurance"),r.getBoolean("accept_credit"),r.getBoolean("accept_exemption"),r.getInt("max_coverage_days"),r.getString("credit_currency"),r.getObject("max_credit_minor",Long.class)),a.cell(),a.facility())
   .stream().findFirst().orElse(new Policy(null,true,true,true,true,366,null,null));
 }
 private static long n(Map<String,Object> m,String k){return ((Number)m.get(k)).longValue();}

 /** Last step of every money command: records a change of state with audit and outbox in the caller's transaction. */
 void recalculate(Cmd c,UUID account){
  OperationWorkflow.Actor a=c.actor();
  core.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended('m19.clearance|'||?::text,0))::text",account.toString());
  Decision d=derive(a,account);
  List<Map<String,Object>> last=core.jdbc.queryForList("SELECT state,version FROM "+T+"m19_clearance_decisions WHERE cell_id=? AND facility_id=? AND account_id=? ORDER BY version DESC LIMIT 1",a.cell(),a.facility(),account);
  String from=last.isEmpty()?null:(String)last.getFirst().get("state");
  if(d.state().equals(from))return;
  long version=last.isEmpty()?1:n(last.getFirst(),"version")+1;
  core.jdbc.update("INSERT INTO "+T+"m19_clearance_decisions(cell_id,facility_id,account_id,version,state,cleared,obligation_minor,confirmed_minor,unverified_minor,insured_minor,currency,coverage_id,decided_by,command_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
   a.cell(),a.facility(),account,version,d.state(),d.cleared(),d.obligation(),d.confirmed(),d.unverified(),d.insured(),d.currency(),d.coverage(),a.actor(),c.id());
  core.event(c,"CLEARANCE",account,"CHANGED",from,d.state(),"m19.clearance.changed",Map.of("accountId",account.toString(),"state",d.state(),"cleared",d.cleared(),"version",version));
 }
 void recalculateInvoice(Cmd c,UUID invoice){
  recalculate(c,core.jdbc.queryForObject("SELECT account_id FROM "+T+"m19_invoices WHERE cell_id=? AND facility_id=? AND invoice_id=?",UUID.class,c.actor().cell(),c.actor().facility(),invoice));
 }

 /** Governed M19 setting: 1 (shipped) = a transfer or mobile payment the cashier recorded lets the visit go on and is checked by a second person afterwards; 0 = the patient waits for that check. */
 static final String TRANSFER_SETTING="consultation_accepts_unverified_transfer";
 /**
  * Only the missing check of a recorded transfer or mobile payment stands between this account and "paid". Money an operator has not confirmed yet
  * never counts. The answer keeps the state UNVERIFIED_ELECTRONIC, so the payment stays on the list to check. Call inside the scoped transaction.
  */
 boolean recordedTransferCovers(OperationWorkflow.Actor a,UUID account,Decision d){
  if(!"UNVERIFIED_ELECTRONIC".equals(d.state())||d.confirmed()+d.unverified()+d.insured()<d.obligation())return false;
  Long open=core.jdbc.queryForObject("SELECT count(*) FROM "+T+"m19_payments p JOIN "+T+"m19_invoices i ON i.cell_id=p.cell_id AND i.facility_id=p.facility_id AND i.invoice_id=p.invoice_id "+
   "WHERE p.cell_id=? AND p.facility_id=? AND i.account_id=? AND p.status NOT IN('CONFIRMED','FAILED')",Long.class,a.cell(),a.facility(),account);
  return open!=null&&open==0;
 }

 /** Whether a transfer, a mobile payment or an advance on the bill {@code i} still waits for its check. */
 static final String UNCHECKED_MONEY="(EXISTS(SELECT 1 FROM "+T+"m19_payments p JOIN "+T+"m19_tender_types t ON t.cell_id=p.cell_id AND t.facility_id=p.facility_id AND t.code=p.tender_code "+
  "WHERE p.cell_id=i.cell_id AND p.facility_id=i.facility_id AND p.invoice_id=i.invoice_id AND p.status='CONFIRMED' AND NOT "+VERIFIED+" "+
  // A payment taken off the bill (not received, or given back) no longer waits for a check.
  "AND p.amount_minor>COALESCE((SELECT sum(r.amount_minor) FROM "+T+"m19_refunds r WHERE r.cell_id=p.cell_id AND r.facility_id=p.facility_id AND r.payment_id=p.payment_id AND r.status='SETTLED'),0)) "+
  "OR EXISTS(SELECT 1 FROM "+T+"m19_deposit_applications x JOIN "+T+"m19_folio_deposits d ON d.cell_id=x.cell_id AND d.facility_id=x.facility_id AND d.deposit_id=x.deposit_id "+
  "WHERE x.cell_id=i.cell_id AND x.facility_id=i.facility_id AND x.invoice_id=i.invoice_id AND "+DepositService.LIVE+" AND NOT "+DepositService.VERIFIED+"))";
 /** {@link #UNCHECKED_MONEY} of one bill. Used when services wait for that check. Call inside the scoped transaction. */
 boolean uncheckedMoney(OperationWorkflow.Actor a,UUID invoice){
  return Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT "+UNCHECKED_MONEY+" FROM "+T+"m19_invoices i WHERE i.cell_id=? AND i.facility_id=? AND i.invoice_id=?",Boolean.class,a.cell(),a.facility(),invoice));
 }

 // ------------------------------------------------------------------ reads
 /**
  * Minimum necessary answer for the routine queue: no amount, no name. Expired coverage is seen at once because the state is derived now.
  * {@code visitRef} is the triage case (charge point TRIAGE) or the M03 reception arrival id (charge point RECEPTION, V1277): the consultation
  * fee account is opened on whichever the facility charges at, so either reference clears the queue gate once paid. An arrival reception
  * marked EMERGENCY_PAY_LATER is answered PAY_LATER and cleared: the deferral (reason and author, append-only) is the decision, the debt stays.
  * A patient whose insurance card reception checked goes straight to the queue (drawing 4), answered INSURED: see {@link #insuranceChecked}.
  */
 public Map<String,Object> visit(OperationWorkflow.Actor a,UUID visitRef,UUID patientRef){
  a.require("m19:clearance_read");
  return core.scoped(a,()->{
   Map<String,Object> answer=visitAnswer(a,visitRef,patientRef);
   // Asked only when the money itself does not clear the visit, so a paid visit keeps its own answer.
   if(Boolean.TRUE.equals(answer.get("cleared")))return answer;
   if(!core.jdbc.queryForList("SELECT 1 FROM "+T+"m19_arrival_payment_intents WHERE cell_id=? AND facility_id=? AND arrival_ref=? AND patient_ref=? AND payment_intent='EMERGENCY_PAY_LATER'",
     Integer.class,a.cell(),a.facility(),visitRef,patientRef).isEmpty())
    return Map.of("visitRef",visitRef.toString(),"state","PAY_LATER","cleared",true,"decisionRef","deferral:"+visitRef);
   Optional<UUID> checked=insuranceChecked(a,visitRef,patientRef);
   return checked.<Map<String,Object>>map(arrival->Map.of("visitRef",visitRef.toString(),"state","INSURED","cleared",true,"decisionRef","insurance-check:"+arrival)).orElse(answer);
  });
 }
 /** Governed M19 setting: 1 (as drawn) = "Insurance card checked" at reception lets the patient into the queue; 0 = the fee is settled first. */
 static final String INSURANCE_SETTING="insurance_checked_clears_queue";
 /**
  * The arrival whose insurance card reception checked, when that lets this visit into the queue: the setting is on, the clearance policy accepts
  * insurance, and it is the visit itself (an arrival id) or, for a triage case, the patient's latest arrival within the consultation fee window.
  * The debt and the fee are untouched: the cashier still records the insurer's share and collects the rest.
  */
 private Optional<UUID> insuranceChecked(OperationWorkflow.Actor a,UUID visitRef,UUID patientRef){
  if(org.medicuria.operations.FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19",INSURANCE_SETTING)!=1||!policy(a).insurance())return Optional.empty();
  // Arrivals recorded before V1284 carry the choice only in the payment choices of the RECEPTION charge point.
  if(!core.jdbc.queryForList("SELECT 1 FROM "+T+"m19_arrival_payment_intents WHERE cell_id=? AND facility_id=? AND arrival_ref=? AND patient_ref=? AND payment_intent='INSURANCE_CHECKED'",
    Integer.class,a.cell(),a.facility(),visitRef,patientRef).isEmpty())return Optional.of(visitRef);
  long hours=org.medicuria.operations.FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19",ConsultationFeeService.WINDOW_SETTING);
  return core.jdbc.queryForList("SELECT arrival_ref,insurance_checked FROM "+T+"m19_patient_arrivals WHERE cell_id=? AND facility_id=? AND patient_ref=? AND identified_at>clock_timestamp()-make_interval(hours=>?) "+
    "ORDER BY (arrival_ref=?) DESC,identified_at DESC,arrival_ref LIMIT 1",a.cell(),a.facility(),patientRef,(int)hours,visitRef)
   .stream().filter(r->Boolean.TRUE.equals(r.get("insurance_checked"))).map(r->(UUID)r.get("arrival_ref")).findFirst();
 }
 /** Governed M19 setting: 0 (shipped) = a visit whose consultation fee the hospital never set goes on without paying; 1 = it is held. */
 static final String MISSING_FEE_SETTING="missing_consultation_fee_holds_patient";
 /** The answer of the money alone. Call inside the scoped transaction. */
 private Map<String,Object> visitAnswer(OperationWorkflow.Actor a,UUID visitRef,UUID patientRef){
   Policy policy=policy(a);
   if(!policy.routineCheck())return Map.of("visitRef",visitRef.toString(),"state","NOT_REQUIRED","cleared",true,"decisionRef","policy:"+policy.id());
   List<Map<String,Object>> r=core.jdbc.queryForList("SELECT account_id,patient_ref FROM "+T+"m19_accounts WHERE cell_id=? AND facility_id=? AND visit_ref=?",a.cell(),a.facility(),visitRef);
   // an account of another patient is never an answer for this one
   if(r.isEmpty()||!patientRef.equals(r.getFirst().get("patient_ref"))){
    // The arrival was captured but the hospital has not set up its consultation fee (V486): said plainly, so it can be set. The patient
    // goes on unless the hospital chose to hold (MISSING_FEE_SETTING): there is nothing to pay, and care does not stop on a missing price.
    // Only after the pricing worker has tried it: before its first try the fee is being prepared, which is NO_ACCOUNT (not cleared) like any visit
    // whose account is not open yet.
    boolean feeMissing=r.isEmpty()&&!core.jdbc.queryForList("SELECT 1 FROM "+T+"m19_billable_items WHERE cell_id=? AND facility_id=? AND source_kind=? AND source_ref=? AND patient_ref=? AND status='UNPRICED' AND tried_at IS NOT NULL",
     Integer.class,a.cell(),a.facility(),ConsultationFeeService.KIND,visitRef,patientRef).isEmpty();
    if(feeMissing&&org.medicuria.operations.FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19",MISSING_FEE_SETTING)!=1)
     return Map.of("visitRef",visitRef.toString(),"state","FEE_NOT_CONFIGURED","cleared",true,"decisionRef","no-fee-set:"+visitRef);
    return Map.of("visitRef",visitRef.toString(),"state",feeMissing?"FEE_NOT_CONFIGURED":"NO_ACCOUNT","cleared",false);
   }
   UUID account=(UUID)r.getFirst().get("account_id");Decision d=derive(a,account);
   long version=core.jdbc.queryForObject("SELECT COALESCE(max(version),0) FROM "+T+"m19_clearance_decisions WHERE cell_id=? AND facility_id=? AND account_id=?",Long.class,a.cell(),a.facility(),account);
   boolean cleared=d.cleared()||recordedTransferCovers(a,account,d)&&org.medicuria.operations.api.FacilitySettingValues.number(core.jdbc,a.cell(),a.facility(),"M19",TRANSFER_SETTING)==1;
   return Map.of("visitRef",visitRef.toString(),"state",d.state(),"cleared",cleared,"decisionRef",account+":"+version);
 }
 /** The clearance of one account with its figures, coverages, unverified money and past decisions. Needs m19:read; reads only. */
 public Map<String,Object> account(OperationWorkflow.Actor a,UUID account){
  a.require("m19:read");
  return core.scoped(a,()->{
   Decision d=derive(a,account);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("accountId",account.toString());out.put("state",d.state());out.put("cleared",d.cleared());out.put("currency",d.currency());
   out.put("obligationMinor",d.obligation());out.put("confirmedMinor",d.confirmed());out.put("unverifiedMinor",d.unverified());out.put("insuredMinor",d.insured());
   out.put("outstandingMinor",Math.max(0,d.obligation()-d.confirmed()-d.insured()));   // credit and exemption never reduce it
   out.put("visitRef",core.jdbc.queryForObject("SELECT visit_ref FROM "+T+"m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=?",UUID.class,a.cell(),a.facility(),account));
   out.put("coverages",core.jdbc.queryForList(COVERAGE_SQL+"WHERE cell_id=? AND facility_id=? AND account_id=? ORDER BY requested_at DESC LIMIT 50",a.cell(),a.facility(),account));
   out.put("unverifiedPayments",core.jdbc.queryForList("SELECT p.payment_id AS \"paymentId\",p.receipt_number AS \"receiptNumber\",p.tender_code AS \"tenderCode\",p.amount_minor AS \"amountMinor\",p.external_ref AS \"externalRef\" "+
    "FROM "+T+"m19_payments p JOIN "+T+"m19_invoices i ON i.cell_id=p.cell_id AND i.facility_id=p.facility_id AND i.invoice_id=p.invoice_id "+
    "JOIN "+T+"m19_tender_types t ON t.cell_id=p.cell_id AND t.facility_id=p.facility_id AND t.code=p.tender_code WHERE p.cell_id=? AND p.facility_id=? AND i.account_id=? AND p.status='CONFIRMED' AND NOT "+VERIFIED+" ORDER BY p.created_at LIMIT 50",
    a.cell(),a.facility(),account));
   // Deposits received without cash that a second person has not checked yet, whether or not they were already used on a bill.
   out.put("unverifiedDeposits",core.jdbc.queryForList("SELECT d.deposit_id AS \"depositId\",d.receipt_number AS \"receiptNumber\",d.tender_code AS \"tenderCode\",d.amount_minor AS \"amountMinor\",d.external_ref AS \"externalRef\",(d.received_by=?) AS \"receivedByMe\" "+
    "FROM "+T+"m19_folio_deposits d WHERE d.cell_id=? AND d.facility_id=? AND d.account_id=? AND d.refunded_minor<d.amount_minor AND NOT "+DepositService.VERIFIED+" ORDER BY d.issued_at LIMIT 50",
    a.actor(),a.cell(),a.facility(),account));
   out.put("history",core.jdbc.queryForList("SELECT version,state,cleared,decided_at AS \"decidedAt\" FROM "+T+"m19_clearance_decisions WHERE cell_id=? AND facility_id=? AND account_id=? ORDER BY version DESC LIMIT 50",a.cell(),a.facility(),account));
   return out;
  });
 }

 // ------------------------------------------------------------------ commands
 /** Ties an account opened without a visit to its triage case. A visit has one account and the link never moves. */
 public Map<String,Object> linkVisit(Cmd c,UUID account,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:capture");UUID visit=Body.of(raw,"visitRef").uuid("visitRef");
  return core.command(c,BillingCore.fingerprint("account.visit","id",account,"visit",visit),()->{
   int n;
   try{n=core.jdbc.update("UPDATE "+T+"m19_accounts SET visit_ref=?,version=version+1 WHERE cell_id=? AND facility_id=? AND account_id=? AND status='OPEN' AND visit_ref IS NULL",visit,a.cell(),a.facility(),account);}
   catch(DuplicateKeyException e){throw BillingException.conflict("visit_already_has_account");}
   if(n!=1)throw BillingException.conflict("visit_link_not_allowed");
   core.event(c,"ACCOUNT",account,"VISIT_LINKED","OPEN","OPEN",null,Map.of("visitRef",visit.toString()));
   recalculate(c,account);
   return Map.of("accountId",account.toString(),"visitRef",visit.toString());
  });
 }
 /**
  * Asks for credit (with a ceiling) or an exemption on an open account. Needs m19:coverage_request and stays inside the hospital's policy
  * (kinds accepted, longest period, highest credit). It counts for nothing until {@link #decideCoverage}.
  * A limit or an end date that is not sent is filled in here from the hospital's settings: the balance of the account, and coverage_default_days within the
  * policy. When the hospital asks for both (coverage_ask_limit_and_end_date = 1) the request is still kept, and the answer names what was filled in ("filled").
  */
 public Map<String,Object> requestCoverage(Cmd c,UUID account,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:coverage_request");
  Body b=Body.of(raw,"kind","limitMinor","basisRef","validUntil");
  return core.command(c,BillingCore.fingerprint("coverage.request","id",account,"body",new TreeMap<>(raw)),()->{
   String kind=b.text("kind",10);Long limit=b.optMinor("limitMinor");var until=b.optInstant("validUntil");
   if(!Set.of("CREDIT","EXEMPTION").contains(kind))throw BillingException.bad("invalid_kind");
   if("CREDIT".equals(kind)?limit!=null&&limit==0:limit!=null)throw BillingException.bad("invalid_limitMinor");
   if(until!=null&&!until.isAfter(java.time.Instant.now()))throw BillingException.bad("invalid_validUntil");
   List<String> currency=core.jdbc.queryForList("SELECT currency FROM "+T+"m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=? AND status='OPEN'",String.class,a.cell(),a.facility(),account);
   if(currency.isEmpty())throw BillingException.notFound("not_found");
   Policy p=policy(a);
   if("CREDIT".equals(kind)?!p.credit():!p.exemption())throw BillingException.conflict("coverage_kind_not_accepted");
   List<String> filled=new ArrayList<>();
   if("CREDIT".equals(kind)&&limit==null){
    Decision now=derive(a,account);limit=now.obligation()-now.confirmed()-now.unverified()-now.insured();filled.add("limitMinor");
    if(limit<=0)throw BillingException.bad("invalid_limitMinor");
   }
   if(until==null){
    long days=Math.min(p.maxDays(),FacilitySettingValues.number(core.jdbc,a.cell(),a.facility(),"M19","coverage_default_days"));
    until=java.time.Instant.now().plus(java.time.Duration.ofDays(days));filled.add("validUntil");
   }
   boolean asks=FacilitySettingValues.number(core.jdbc,a.cell(),a.facility(),"M19","coverage_ask_limit_and_end_date")==1;
   if(until.isAfter(java.time.Instant.now().plus(java.time.Duration.ofDays(p.maxDays()))))throw BillingException.conflict("coverage_period_above_policy");
   // a ceiling is never converted: credit in another currency needs its own policy
   if(limit!=null&&p.maxCredit()!=null&&(limit>p.maxCredit()||!p.currency().equals(currency.getFirst())))throw BillingException.conflict("credit_limit_above_policy");
   // an expired approval no longer counts, so it must not block its successor
   for(Map<String,Object> old:core.jdbc.queryForList("SELECT coverage_id FROM "+T+"m19_coverages WHERE cell_id=? AND facility_id=? AND account_id=? AND status='APPROVED' AND valid_until<=clock_timestamp() FOR UPDATE",a.cell(),a.facility(),account))
    revokeRow(c,(UUID)old.get("coverage_id"),"expired");
   UUID id=UUID.randomUUID();
   try{core.jdbc.update("INSERT INTO "+T+"m19_coverages(cell_id,facility_id,coverage_id,account_id,kind,limit_minor,basis_ref,valid_until,requested_by) VALUES(?,?,?,?,?,?,?,?,?)",
     a.cell(),a.facility(),id,account,kind,limit,b.text("basisRef",160),java.sql.Timestamp.from(until),a.actor());}
   catch(DuplicateKeyException e){throw BillingException.conflict("coverage_already_exists");}
   core.event(c,"COVERAGE",id,"REQUESTED",null,"REQUESTED",null,filled.isEmpty()?Map.<String,Object>of("accountId",account.toString(),"kind",kind):Map.<String,Object>of("accountId",account.toString(),"kind",kind,"filled",String.join(",",filled)));
   Map<String,Object> answer=new LinkedHashMap<>(Map.<String,Object>of("coverageId",id.toString(),"status","REQUESTED","version",1));
   if(asks&&!filled.isEmpty())answer.put("filled",filled);
   return answer;
  });
 }
 /** Approves or rejects a request. Needs m19:coverage_approve; not the person who asked, unless the hospital lets one person do both. Audited, sent to the outbox, clearance worked out again. */
 public Map<String,Object> decideCoverage(Cmd c,UUID id,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:coverage_approve");
  Body b=Body.of(raw,"decision","note","expectedVersion");
  return core.command(c,BillingCore.fingerprint("coverage.decide","id",id,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> k=lock(a,id,b);
   if(!"REQUESTED".equals(k.get("status")))throw BillingException.conflict("invalid_state");
   boolean alone=core.alone(a,"credit_exemption_needs_second_person",k.get("requested_by"),"maker_checker_violation");
   String d=b.text("decision",8);
   if(!Set.of("APPROVE","REJECT").contains(d))throw BillingException.bad("invalid_decision");
   String next=d.equals("APPROVE")?"APPROVED":"REJECTED";
   core.jdbc.update("UPDATE "+T+"m19_coverages SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE cell_id=? AND facility_id=? AND coverage_id=?",
    next,a.actor(),b.optText("note",240),a.cell(),a.facility(),id);
   core.event(c,"COVERAGE",id,d,"REQUESTED",next,"m19.coverage."+next.toLowerCase(Locale.ROOT),Map.of("accountId",k.get("account_id").toString(),"kind",k.get("kind")));
   if(alone)core.decidedAlone(c,"COVERAGE",id,next,d);
   Object currency=core.jdbc.queryForObject("SELECT currency FROM "+T+"m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=?",String.class,a.cell(),a.facility(),k.get("account_id"));
   // INSURANCE cover from before the insurance module is decided here too, but nobody asks for it from the approvals page.
   if(!"INSURANCE".equals(k.get("kind")))
    AskerNotice.tell(core,c,k.get("requested_by"),AskerNotice.Subject.valueOf((String)k.get("kind")),next.equals("APPROVED"),null,k.get("limit_minor"),currency,b.optText("note",240));
   recalculate(c,(UUID)k.get("account_id"));
   return Map.of("coverageId",id.toString(),"status",next,"version",n(k,"version")+1);
  });
 }
 /** Ends an approved coverage early, with a reason. Needs m19:coverage_approve. The patient may owe the bill again at once. */
 public Map<String,Object> revokeCoverage(Cmd c,UUID id,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:coverage_approve");
  Body b=Body.of(raw,"reason","expectedVersion");
  return core.command(c,BillingCore.fingerprint("coverage.revoke","id",id,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> k=lock(a,id,b);
   if(!"APPROVED".equals(k.get("status")))throw BillingException.conflict("invalid_state");
   revokeRow(c,id,b.text("reason",240));
   recalculate(c,(UUID)k.get("account_id"));
   return Map.of("coverageId",id.toString(),"status","REVOKED","version",n(k,"version")+1);
  });
 }
 private void revokeRow(Cmd c,UUID id,String reason){
  core.jdbc.update("UPDATE "+T+"m19_coverages SET status='REVOKED',revoked_by=?,revoked_at=clock_timestamp(),revoke_reason=?,version=version+1 WHERE cell_id=? AND facility_id=? AND coverage_id=?",
   c.actor().actor(),reason,c.actor().cell(),c.actor().facility(),id);
  core.event(c,"COVERAGE",id,"REVOKED","APPROVED","REVOKED","m19.coverage.revoked",Map.of());
 }
 /** The coverage row, locked, refused when another person changed it since the screen was read. */
 private Map<String,Object> lock(OperationWorkflow.Actor a,UUID id,Body b){
  Map<String,Object> k;
  try{k=core.jdbc.queryForMap("SELECT * FROM "+T+"m19_coverages WHERE cell_id=? AND facility_id=? AND coverage_id=? FOR UPDATE",a.cell(),a.facility(),id);}
  catch(EmptyResultDataAccessException e){throw BillingException.notFound("not_found");}
  if(b.optMinor("expectedVersion")!=null&&b.optMinor("expectedVersion")!=n(k,"version"))throw BillingException.conflict("stale_version");
  return k;
 }
 /** Credit and exemption requests awaiting (or having had) a decision, newest first, for the Approvals inbox. */
 public List<Map<String,Object>> coverageRequests(OperationWorkflow.Actor a,String status){
  a.require("m19:read");
  if(status!=null&&!status.isBlank()&&!List.of("REQUESTED","APPROVED","REJECTED","REVOKED").contains(status))throw BillingException.bad("invalid_status");
  return core.scoped(a,()->core.jdbc.queryForList("SELECT c.coverage_id AS \"coverageId\",c.account_id AS \"accountId\",ac.patient_ref AS \"patientRef\",c.kind,c.limit_minor AS \"limitMinor\",ac.currency,c.basis_ref AS \"basisRef\",c.valid_until AS \"validUntil\",c.status,c.requested_at AS \"requestedAt\",c.decided_at AS \"decidedAt\",c.decision_note AS \"decisionNote\",c.version,(c.requested_by=?) AS \"requestedByMe\","+BillingCore.own("c","credit_exemption_needs_second_person")+"c.requested_by AS \"requestedBy\" "+
   "FROM "+T+"m19_coverages c JOIN "+T+"m19_accounts ac ON ac.cell_id=c.cell_id AND ac.facility_id=c.facility_id AND ac.account_id=c.account_id "+
   "WHERE c.cell_id=? AND c.facility_id=? AND (?::text IS NULL OR c.status=?) ORDER BY c.requested_at DESC,c.coverage_id LIMIT 200",a.actor(),a.cell(),a.facility(),status,status));
 }
 /** A second person confirms, against a statement or the provider, that a non-cash payment really arrived. */
 public Map<String,Object> verifyPayment(Cmd c,UUID paymentId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:payment_verify");
  Body b=Body.of(raw,"evidenceRef");
  return core.command(c,BillingCore.fingerprint("payment.verify","id",paymentId,"body",new TreeMap<>(raw)),()->{
   List<Map<String,Object>> r=core.jdbc.queryForList("SELECT p.status,p.created_by,p.invoice_id,t.kind,t.requires_gateway FROM "+T+"m19_payments p JOIN "+T+"m19_tender_types t ON t.cell_id=p.cell_id AND t.facility_id=p.facility_id AND t.code=p.tender_code "+
    "WHERE p.cell_id=? AND p.facility_id=? AND p.payment_id=? FOR UPDATE OF p",a.cell(),a.facility(),paymentId);
   if(r.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> p=r.getFirst();
   if(!"CONFIRMED".equals(p.get("status"))||"CASH".equals(p.get("kind"))||Boolean.TRUE.equals(p.get("requires_gateway")))throw BillingException.conflict("verification_not_applicable");
   boolean alone=core.alone(a,"transfer_check_needs_second_person",p.get("created_by"),"maker_checker_violation");
   if(!core.jdbc.queryForList("SELECT 1 FROM "+T+"m19_refunds WHERE cell_id=? AND facility_id=? AND payment_id=? AND kind='NOT_RECEIVED'",a.cell(),a.facility(),paymentId).isEmpty())throw BillingException.conflict("payment_marked_not_received");
   try{core.jdbc.update("INSERT INTO "+T+"m19_payment_verifications(cell_id,facility_id,payment_id,evidence_ref,verified_by) VALUES(?,?,?,?,?)",a.cell(),a.facility(),paymentId,b.text("evidenceRef",160),a.actor());}
   catch(DuplicateKeyException e){throw BillingException.conflict("payment_already_verified");}
   core.event(c,"PAYMENT",paymentId,"VERIFIED","CONFIRMED","CONFIRMED","m19.payment.verified",Map.of("invoiceId",p.get("invoice_id").toString()));
   if(alone)core.decidedAlone(c,"PAYMENT",paymentId,"CONFIRMED","VERIFIED");
   recalculateInvoice(c,(UUID)p.get("invoice_id"));
   return Map.of("paymentId",paymentId.toString(),"verified",true);
  });
 }
}
