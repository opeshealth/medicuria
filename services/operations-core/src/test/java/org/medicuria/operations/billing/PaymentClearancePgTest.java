package org.medicuria.operations.billing;

import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import static org.junit.jupiter.api.Assertions.*;

/** Decisions 1 and 11 on real PostgreSQL: payment clearance of a visit and the single P11 receipt register. Synthetic fixtures only. */
final class PaymentClearancePgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static void code(String expected,org.junit.jupiter.api.function.Executable e){assertEquals(expected,assertThrows(BillingException.class,e).getMessage());}
 private static String chain(Throwable t){StringBuilder s=new StringBuilder();while(t!=null){s.append(t.getMessage()).append(' ');t=t.getCause();}return s.toString();}

 /** One visit account of patient P with an issued invoice of 2200 minor units. */
 private final class Visit {
  final BillingPgTest.Fx f;final PaymentClearance clr;final UUID visit=UUID.randomUUID(),patient=UUID.randomUUID(),account;UUID invoice;
  final OperationWorkflow.Actor m03,requester,approver;
  Visit(boolean gateway){
   f=host.new Fx(gateway).configured();clr=f.billing.clearance;
   m03=f.actor("m19:clearance_read");requester=f.actor("m19:coverage_request","m19:read");approver=f.actor("m19:coverage_approve","m19:payment_verify","m19:read");
   account=f.id(f.billing.openAccount(f.c(f.clerk),f.m("patientRef",patient.toString(),"visitRef",visit.toString(),"currency","XTS")),"accountId");
  }
  Visit invoiced(){
   f.postedCharge(account,"CC1",2);invoice=f.id(f.billing.draftInvoice(f.c(f.clerk),account),"invoiceId");f.billing.issueInvoice(f.c(f.issuer),invoice,f.m());return this;
  }
  String state(){return (String)clr.visit(m03,visit,patient).get("state");}
  boolean cleared(){return (Boolean)clr.visit(m03,visit,patient).get("cleared");}
  void is(String state,boolean cleared){assertEquals(state,state());assertEquals(cleared,cleared());}
  UUID cash(long amount){return f.id(f.pay(f.cashierA,invoice,"CASH",amount,"k"+UUID.randomUUID(),"receivedMinor",amount),"paymentId");}
  UUID request(String kind,Long limit,Instant until){
   Map<String,Object> b=f.m("kind",kind,"basisRef","TEST-BASIS","validUntil",until.toString());if(limit!=null)b.put("limitMinor",limit);
   return f.id(clr.requestCoverage(f.c(requester),account,b),"coverageId");
  }
  long outstanding(){return ((Number)clr.account(f.clerk,account).get("outstandingMinor")).longValue();}
 }

 @Test void cashClearsOnlyWhenTheWholeObligationIsPaidAndLaterChargesOrRefundsRecalculate(){
  ready();var v=new Visit(false);var f=v.f;
  v.is("NO_CHARGE",false);
  f.billing.capture(f.c(f.clerk),f.m("accountId",v.account.toString(),"chargeCode","CC2","quantity",1,"sourceKind","ORDER","sourceRef","s1"));
  v.is("UNPAID",false);                         // a calculated charge is already owed
  v=new Visit(false).invoiced();f=v.f;f.openShift(f.cashierA,0);
  v.is("UNPAID",false);
  v.cash(1200);v.is("PARTIAL",false);
  UUID second=v.cash(1000);v.is("PAID",true);
  var r=f.cashier.requestRefund(f.c(f.cashierA),second,f.m("amountMinor",100,"reason","test"));
  v.is("PAID",true);                            // a request alone promises nothing
  f.cashier.decideRefund(f.c(f.supervisor),f.id(r,"refundId"),f.m("decision","APPROVE"));
  v.is("PARTIAL",false);
  f.cashier.settleRefund(f.c(f.cashierA),f.id(r,"refundId"),f.m("settlementRef","drawer"));
  v.is("PARTIAL",false);assertEquals(100,v.outstanding());
  v.cash(100);v.is("PAID",true);
  f.postedCharge(v.account,"CC2",1);v.is("PARTIAL",false);assertEquals(500,v.outstanding());
  f.balancedLedger();
  // history, audit and outbox hold every change exactly once
  var states=host.admin().queryForList("SELECT state FROM medicuria_operations.m19_clearance_decisions WHERE account_id=? ORDER BY version",String.class,v.account);
  assertEquals(List.of("NO_CHARGE","UNPAID","PARTIAL","PAID","PARTIAL","PAID","PARTIAL"),states);
  for(String t:List.of("m19_audit_events","m19_outbox"))
   assertEquals(states.size(),host.admin().queryForObject("SELECT count(*) FROM medicuria_operations."+t+" WHERE entity_type='CLEARANCE' AND entity_id=?",Integer.class,v.account));
 }

 @Test void unverifiedElectronicMoneyNeverClearsUntilASecondPersonVerifiesIt(){
  ready();var v=new Visit(false).invoiced();var f=v.f;f.setting("consultation_accepts_unverified_transfer",0); // the hospital chose to wait for the check
  UUID pid=f.id(f.pay(f.cashierA,v.invoice,"BANK",2200,"b1","externalRef","typed-by-cashier"),"paymentId");
  assertEquals("SETTLED",f.invoice(v.invoice).get("status"));
  v.is("UNVERIFIED_ELECTRONIC",false);
  var self=new OperationWorkflow.Actor(f.cashierA.actor(),f.cell,f.fac,Set.of("m19:payment_verify"));
  code("maker_checker_violation",()->v.clr.verifyPayment(f.c(self),pid,f.m("evidenceRef","statement")));
  assertThrows(WorkflowViolation.class,()->v.clr.verifyPayment(f.c(f.cashierA),pid,f.m("evidenceRef","statement")));
  assertEquals(1,((List<?>)v.clr.account(f.clerk,v.account).get("unverifiedPayments")).size());
  var cmd=f.c(v.approver);
  v.clr.verifyPayment(cmd,pid,f.m("evidenceRef","bank statement line 7"));v.is("PAID",true);
  assertEquals(true,v.clr.verifyPayment(cmd,pid,f.m("evidenceRef","bank statement line 7")).get("verified"));
  code("payment_already_verified",()->v.clr.verifyPayment(f.c(v.approver),pid,f.m("evidenceRef","again")));
  // a gateway payment without a confirmed outcome is unverified; the provider's confirmation clears
  var g=new Visit(true).invoiced();
  g.f.gw.nextCharge=new PaymentGateway.Result(PaymentGateway.Outcome.TIMEOUT,null,null,"timeout");
  UUID gp=g.f.id(g.f.pay(g.f.cashierA,g.invoice,"CARDX",2200,"g1","externalRef","slip"),"paymentId");
  g.is("UNVERIFIED_ELECTRONIC",false);
  g.f.gw.nextLookup=new PaymentGateway.Result(PaymentGateway.Outcome.CONFIRMED,"gw",2200L,null);
  g.f.cashier.lookup(g.f.c(g.f.cashierA),gp);g.is("PAID",true);
 }

 /** As shipped: the recorded transfer lets the patient go on, and it stays on the list to check. */
 @Test void aRecordedTransferLetsTheVisitGoOnAndIsStillChecked(){
  ready();var v=new Visit(false).invoiced();var f=v.f;
  f.pay(f.cashierA,v.invoice,"BANK",1200,"t1","externalRef","MOMO-1");v.is("UNVERIFIED_ELECTRONIC",false); // a part of the fee is not the fee
  f.pay(f.cashierA,v.invoice,"BANK",1000,"t2","externalRef","MOMO-2");v.is("UNVERIFIED_ELECTRONIC",true);
  assertEquals(2,((List<?>)v.clr.account(f.clerk,v.account).get("unverifiedPayments")).size(),"both stay on the list to check");
  assertEquals(false,v.clr.account(f.clerk,v.account).get("cleared"),"the money itself is not confirmed by this");
  f.setting("consultation_accepts_unverified_transfer",0);v.is("UNVERIFIED_ELECTRONIC",false);
 }

 /** The claim of an outpatient: the fee on the arrival's bill and the medicine on a bill without a visit, each on one claim only. */
 @Test void aClaimTakesAllBillsOfTheVisitAndNothingOfAnotherDay(){
  ready();var f=host.new Fx(false).configured();var now=Instant.now();
  f.cfg("charge-codes",f.m("code","CF","description","Coded service","currency","XTS","revenueAccountCode","A_REV","codeSystem","TESTSYS"));
  f.cfg("tariff-prices",f.m("chargeCode","CF","currency","XTS","unitPriceMinor",1000,"effectiveFrom",now.minus(Duration.ofDays(1)).toString(),"basisRef","TEST-TARIFF"));
  UUID patient=UUID.randomUUID(),arrival=UUID.randomUUID(),visit=UUID.randomUUID(),second=UUID.randomUUID();
  UUID fee=f.id(f.billing.openAccount(f.c(f.clerk),f.m("patientRef",patient.toString(),"visitRef",arrival.toString(),"currency","XTS")),"accountId");
  UUID medicines=f.id(f.billing.openAccount(f.c(f.clerk),f.m("patientRef",patient.toString(),"currency","XTS")),"accountId");
  UUID feeCharge=f.postedCharge(fee,"CF",5),medicine=f.postedCharge(medicines,"CF",2),old=f.postedCharge(medicines,"CF",3);
  item(f,"TRIAGE_ARRIVAL",arrival,patient,null,now.minusSeconds(3600),feeCharge);
  item(f,"CONSULTATION",UUID.randomUUID(),patient,visit,now.minusSeconds(3000),null);
  item(f,"DISPENSE",UUID.randomUUID(),patient,null,now.minusSeconds(2400),medicine);
  item(f,"DISPENSE",UUID.randomUUID(),patient,null,now.minus(Duration.ofDays(3)),old);
  java.util.function.Function<UUID,Set<UUID>> claim=e->new HashSet<>(f.billing.chargesForEncounter(f.clerk,e).charges().stream().map(BillingLedgerPort.ChargeView::chargeId).toList());
  assertEquals(Set.of(feeCharge,medicine),claim.apply(visit));
  // a second record of the same arrival never claims the fee or that medicine again
  item(f,"CONSULTATION",UUID.randomUUID(),patient,second,now.minusSeconds(1800),null);
  assertEquals("encounter_not_found",assertThrows(BillingException.class,()->claim.apply(second)).getMessage());
  assertEquals(Set.of(feeCharge,medicine),claim.apply(visit));
  // the insurer's share is put on both bills, and on the medicines bill never more than the medicine of this visit
  UUID feeBill=f.id(f.billing.draftInvoice(f.c(f.clerk),fee),"invoiceId"),medBill=f.id(f.billing.draftInvoice(f.c(f.clerk),medicines),"invoiceId");
  f.billing.issueInvoice(f.c(f.issuer),feeBill,f.m());f.billing.issueInvoice(f.c(f.issuer),medBill,f.m());
  assertEquals(7000L,((Number)f.billing.shareClaim(f.c(f.payer),"CLAIM-V",visit,"PAYER-1",9000,"XTS").get("allocatedMinor")).longValue());
  assertEquals(0L,((Number)f.invoice(feeBill).get("patientDueMinor")).longValue());assertEquals(3000L,((Number)f.invoice(medBill).get("patientDueMinor")).longValue());
  assertEquals(Set.of(feeCharge,medicine),claim.apply(visit),"a bill the insurer pays stays in the claim");f.balancedLedger();
 }
 /** A fee the patient has already paid in full is not asked from the insurer again. */
 @Test void aFeeThePatientPaidIsNotClaimed(){
  ready();var v=new Visit(false).invoiced();var f=v.f;UUID visit=UUID.randomUUID();
  item(f,"CONSULTATION",UUID.randomUUID(),v.patient,visit,Instant.now().plusSeconds(60),null);
  assertEquals("code_system_not_configured:CC1",assertThrows(BillingException.class,()->f.billing.chargesForEncounter(f.clerk,visit)).getMessage(),"the unpaid fee is part of the claim");
  f.openShift(f.cashierA,0);v.cash(2200);
  assertEquals("encounter_not_found",assertThrows(BillingException.class,()->f.billing.chargesForEncounter(f.clerk,visit)).getMessage());
 }
 /** One captured service, as the charge capture stores it; {@code charge} null: no price yet. */
 private void item(BillingPgTest.Fx f,String kind,UUID ref,UUID patient,UUID encounter,Instant at,UUID charge){
  host.admin().update("INSERT INTO medicuria_operations.m19_billable_items(cell_id,facility_id,source_kind,source_ref,source_code,source_label,patient_ref,encounter_ref,quantity,occurred_at,status,charge_id) VALUES(?,?,?,?,'TEST','Test service',?,?,1,?,?,?)",
   f.cell,f.fac,kind,ref,patient,encounter,java.sql.Timestamp.from(at),charge==null?"UNPRICED":"CHARGED",charge);
 }

 @Test void onlyInsuranceThatBelongsToAClaimCounts(){
  ready();var v=new Visit(false).invoiced();var f=v.f;f.openShift(f.cashierA,0);
  var bare=f.billing.allocatePayerShare(f.c(f.payer),v.invoice,"PAYER-1",null,2200,"a1");
  v.is("UNPAID",false);
  f.billing.releasePayerShare(f.c(f.payer),bare.allocationId(),"no claim");
  var al=f.billing.allocatePayerShare(f.c(f.payer),v.invoice,"PAYER-1","CLAIM-1",1700,"a2");
  v.is("PARTIAL",false);v.cash(500);v.is("INSURED",true);
  f.billing.releasePayerShare(f.c(f.payer),al.allocationId(),"refused by payer");v.is("PARTIAL",false);
  var again=f.billing.allocatePayerShare(f.c(f.payer),v.invoice,"PAYER-1","CLAIM-2",1700,"a3");
  f.billing.settlePayerShare(f.c(f.payer),again.allocationId(),"paid");v.is("INSURED",true);
 }

 @Test void approvedCreditAndExemptionClearWithoutTouchingTheDebt(){
  ready();var v=new Visit(false).invoiced();var f=v.f;Instant later=Instant.now().plus(Duration.ofDays(1));
  UUID credit=v.request("CREDIT",2199L,later);
  v.is("UNPAID",false);                         // a request clears nothing
  code("coverage_already_exists",()->v.request("EXEMPTION",null,later));
  var self=new OperationWorkflow.Actor(v.requester.actor(),f.cell,f.fac,Set.of("m19:coverage_approve"));
  code("maker_checker_violation",()->v.clr.decideCoverage(f.c(self),credit,f.m("decision","APPROVE")));
  code("stale_version",()->v.clr.decideCoverage(f.c(v.approver),credit,f.m("decision","APPROVE","expectedVersion",9)));
  v.clr.decideCoverage(f.c(v.approver),credit,f.m("decision","APPROVE","expectedVersion",1));
  v.is("UNPAID",false);                         // one minor unit short of the obligation
  v.clr.revokeCoverage(f.c(v.approver),credit,f.m("reason","limit too low"));
  UUID enough=v.request("CREDIT",2200L,later);v.clr.decideCoverage(f.c(v.approver),enough,f.m("decision","APPROVE"));
  v.is("CREDIT",true);assertEquals(2200,v.outstanding());
  v.clr.revokeCoverage(f.c(v.approver),enough,f.m("reason","changed"));v.is("UNPAID",false);
  long journals=f.count("m19_journals");
  UUID ex=v.request("EXEMPTION",null,Instant.now().plusMillis(1500));v.clr.decideCoverage(f.c(v.approver),ex,f.m("decision","APPROVE"));
  v.is("EXEMPT",true);assertEquals(2200,v.outstanding());assertEquals(journals,f.count("m19_journals"));
  try{Thread.sleep(1700);}catch(InterruptedException e){fail(e);}
  v.is("UNPAID",false);                         // expiry needs no job
  UUID next=v.request("EXEMPTION",null,later);v.clr.decideCoverage(f.c(v.approver),next,f.m("decision","APPROVE"));v.is("EXEMPT",true);
  assertTrue(chain(assertThrows(Exception.class,()->host.admin().update("UPDATE medicuria_operations.m19_coverages SET limit_minor=1 WHERE coverage_id=?",enough))).contains("m19_coverage"));
  assertTrue(chain(assertThrows(Exception.class,()->host.admin().update("DELETE FROM medicuria_operations.m19_clearance_decisions WHERE account_id=?",v.account))).contains("m19_"));
 }


 /** A limit and an end date that are not sent are filled in: the balance, and the usual days inside the payment rule. The answer names them only when the hospital asks for them. */
 @Test void aMissingLimitAndEndDateAreFilledInFromTheSettings(){
  ready();var v=new Visit(false).invoiced();var f=v.f;f.setting("coverage_default_days",10);
  var r=v.clr.requestCoverage(f.c(v.requester),v.account,f.m("kind","CREDIT","basisRef","TEST-BASIS"));
  assertFalse(r.containsKey("filled"));
  UUID id=f.id(r,"coverageId");
  var row=host.admin().queryForMap("SELECT limit_minor,valid_until FROM medicuria_operations.m19_coverages WHERE coverage_id=?",id);
  assertEquals(2200L,((Number)row.get("limit_minor")).longValue());
  assertEquals(10,Math.round(Duration.between(Instant.now(),((java.sql.Timestamp)row.get("valid_until")).toInstant()).toMinutes()/1440.0));
  v.clr.decideCoverage(f.c(v.approver),id,f.m("decision","APPROVE"));v.is("CREDIT",true);
  // The hospital asks for both, and its payment rule allows fewer days than the usual number.
  var w=new Visit(false).invoiced();var g=w.f;g.setting("coverage_ask_limit_and_end_date",1);g.setting("coverage_default_days",60);
  g.cfg("clearance-policies",g.m("maxCoverageDays",5,"basisRef","P"));
  var asked=w.clr.requestCoverage(g.c(w.requester),w.account,g.m("kind","CREDIT","basisRef","TEST-BASIS"));
  assertEquals(List.of("limitMinor","validUntil"),asked.get("filled"));
  Instant until=host.admin().queryForObject("SELECT valid_until FROM medicuria_operations.m19_coverages WHERE coverage_id=?",java.sql.Timestamp.class,g.id(asked,"coverageId")).toInstant();
  assertTrue(until.isBefore(Instant.now().plus(Duration.ofDays(5)).plusSeconds(5)),"never longer than the payment rule");
  // Nothing is owed any more: there is no balance to give credit for.
  var paid=new Visit(false).invoiced();paid.f.openShift(paid.f.cashierA,0);paid.cash(2200);
  code("invalid_limitMinor",()->paid.clr.requestCoverage(paid.f.c(paid.requester),paid.account,paid.f.m("kind","CREDIT","basisRef","TEST-BASIS")));
 }
 @Test void theFacilityPolicyIsApprovedByASecondPersonAndAppliesAtOnce(){
  ready();var v=new Visit(false).invoiced();var f=v.f;
  var config=f.config;var maker=f.actor("m19:config","m19:read");var checker=f.actor("m19:config_approve","m19:read");
  java.util.function.Function<Map<String,Object>,String> set=b->{String key=(String)config.create(f.c(maker),"clearance-policies",b).get("key");config.approve(f.c(checker),"clearance-policies",key);return key;};
  v.is("UNPAID",false);
  code("invalid_maxCoverageDays",()->config.create(f.c(maker),"clearance-policies",f.m("maxCoverageDays",367,"basisRef","P")));
  code("invalid_maxCreditMinor",()->config.create(f.c(maker),"clearance-policies",f.m("maxCoverageDays",30,"basisRef","P","creditCurrency","XTS")));
  var both=new OperationWorkflow.Actor(maker.actor(),f.cell,f.fac,Set.of("m19:config","m19:config_approve"));
  String draft=(String)config.create(f.c(maker),"clearance-policies",f.m("routineCheck",false,"maxCoverageDays",30,"basisRef","P0")).get("key");
  code("maker_checker_violation",()->config.approve(f.c(both),"clearance-policies",draft));v.is("UNPAID",false);
  config.approve(f.c(checker),"clearance-policies",draft);v.is("NOT_REQUIRED",true);assertEquals(2200,v.outstanding());
  set.apply(f.m("maxCoverageDays",30,"basisRef","P1","creditCurrency","XTS","maxCreditMinor",2200,"acceptExemption",false));
  assertEquals(1,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_clearance_policies WHERE facility_id=? AND status='ACTIVE'",Integer.class,f.fac));
  Instant soon=Instant.now().plus(Duration.ofDays(2));
  code("credit_limit_above_policy",()->v.request("CREDIT",2201L,soon));
  code("coverage_period_above_policy",()->v.request("CREDIT",2200L,Instant.now().plus(Duration.ofDays(31))));
  code("coverage_kind_not_accepted",()->v.request("EXEMPTION",null,soon));
  v.clr.decideCoverage(f.c(v.approver),v.request("CREDIT",2200L,soon),f.m("decision","APPROVE"));v.is("CREDIT",true);
  set.apply(f.m("maxCoverageDays",30,"basisRef","P2","acceptCredit",false));v.is("UNPAID",false);
 }
 @Test void anOpenDisputeBlocksFutureRoutineClearanceEvenWhenPaid(){
  ready();var v=new Visit(false).invoiced();var f=v.f;f.openShift(f.cashierA,0);v.cash(2200);v.is("PAID",true);
  var d=f.billing.raiseDispute(f.c(f.clerk),v.invoice,f.m("reason","wrong service"));v.is("DISPUTED",false);
  f.billing.resolveDispute(f.c(f.issuer),f.id(d,"disputeId"),f.m("outcome","REJECTED","resolutionRef","r"));v.is("PAID",true);
 }

 @Test void theVisitAnswerIsMinimalAndScopedToFacilityAndPatient(){
  ready();var v=new Visit(false).invoiced();var f=v.f;
  var ans=v.clr.visit(v.m03,v.visit,v.patient);
  assertEquals(Set.of("visitRef","state","cleared","decisionRef"),ans.keySet());
  assertEquals("NO_ACCOUNT",v.clr.visit(v.m03,v.visit,UUID.randomUUID()).get("state"));
  assertEquals("NO_ACCOUNT",v.clr.visit(v.m03,UUID.randomUUID(),v.patient).get("state"));
  var other=new OperationWorkflow.Actor(UUID.randomUUID(),f.cell,UUID.randomUUID(),Set.of("m19:clearance_read"));
  assertEquals("NO_ACCOUNT",v.clr.visit(other,v.visit,v.patient).get("state"));
  assertThrows(WorkflowViolation.class,()->v.clr.visit(f.clerk,v.visit,v.patient));
  // a second account for the visit is refused; the next visit opens its own account while this debt remains
  code("account_already_open",()->f.billing.openAccount(f.c(f.clerk),f.m("patientRef",v.patient.toString(),"visitRef",v.visit.toString(),"currency","XTS")));
  UUID next=f.id(f.billing.openAccount(f.c(f.clerk),f.m("patientRef",v.patient.toString(),"currency","XTS")),"accountId");
  code("visit_already_has_account",()->v.clr.linkVisit(f.c(f.clerk),next,f.m("visitRef",v.visit.toString())));
  UUID later=UUID.randomUUID();v.clr.linkVisit(f.c(f.clerk),next,f.m("visitRef",later.toString()));
  assertEquals("NO_CHARGE",v.clr.visit(v.m03,later,v.patient).get("state"));
  code("visit_link_not_allowed",()->v.clr.linkVisit(f.c(f.clerk),next,f.m("visitRef",UUID.randomUUID().toString())));
 }

 @Test void concurrentMoneyCommandsLeaveOneConsistentHistory()throws Exception{
  ready();var v=new Visit(false).invoiced();var f=v.f;
  List<OperationWorkflow.Actor> cashiers=new ArrayList<>();
  for(int i=0;i<4;i++){var a=f.actor("m19:cashier","m19:read");cashiers.add(a);f.openShift(a,0);}
  try(var pool=Executors.newFixedThreadPool(6)){
   List<Future<?>> all=new ArrayList<>();
   for(var a:cashiers)all.add(pool.submit(()->f.pay(a,v.invoice,"CASH",500,"k"+a.actor(),"receivedMinor",500)));
   all.add(pool.submit(()->f.postedCharge(v.account,"CC2",1)));
   all.add(pool.submit(()->f.postedCharge(v.account,"CC2",1)));
   for(var x:all)x.get(60,TimeUnit.SECONDS);
  }
  v.is("PARTIAL",false);assertEquals(1200,v.outstanding());
  assertEquals("PARTIAL",host.admin().queryForObject("SELECT state FROM medicuria_operations.m19_clearance_decisions WHERE account_id=? ORDER BY version DESC LIMIT 1",String.class,v.account));
 }

 // ------------------------------------------------------------------ decision 11
 @Test void theCashierPrintsFromTheOneP11RegisterAndAnUnapprovedTemplateIsNeverOfficial(){
  ready();var v=new Visit(false).invoiced();var f=v.f;f.openShift(f.cashierA,0);var s=new BillingPrintService(f.core,f.billing);
  UUID pid=v.cash(1000);                        // no template exists and the payment still goes through
  var cmd=f.c(f.cashierA);var first=s.printReceipt(cmd,pid,"fr");
  assertEquals(false,first.get("official"));assertEquals(1,first.get("copyNo"));
  assertTrue(((String)first.get("html")).contains("NON OFFICIEL"));assertTrue(((String)first.get("html")).contains("position:fixed"));
  assertEquals(first,s.printReceipt(cmd,pid,"fr"));
  // a draft template changes nothing; an approved one makes later copies official and the numbering continues
  var draft=s.createTemplate(f.c(f.maker),f.m("docCode","P11","locale","en","issuerName","Test Hospital"));
  var second=s.printReceipt(f.c(f.cashierA),pid,"en");
  assertEquals(false,second.get("official"));assertTrue(((String)second.get("html")).contains("NOT OFFICIAL"));assertTrue(((String)second.get("html")).contains("DUPLICATE 2"));
  s.approveTemplate(f.c(f.approver),f.id(draft,"templateId"));
  var third=s.printReceipt(f.c(f.actor("m19:print")),pid,"en");
  assertEquals(true,third.get("official"));assertEquals(3,third.get("copyNo"));assertFalse(((String)third.get("html")).contains("NOT OFFICIAL"));
  assertThrows(WorkflowViolation.class,()->s.printReceipt(f.c(f.clerk),pid,"en"));
  code("print_template_not_configured:P10:en",()->s.printInvoice(f.c(f.actor("m19:print")),v.invoice,"en"));
  // the database refuses an official copy without a template, a gap in the sequence and any new row in the retired counter
  String ins="INSERT INTO medicuria_operations.m19_print_documents(cell_id,facility_id,document_id,doc_code,locale,source_type,source_id,copy_no,official,snapshot,body_html,content_digest,generated_by) "+
   "VALUES(?,?,gen_random_uuid(),'P11','en','PAYMENT',?,?,?,'{}','x',encode(sha256('x'),'hex'),gen_random_uuid())";
  assertTrue(chain(assertThrows(Exception.class,()->host.admin().update(ins,f.cell,f.fac,pid,4,true))).contains("m19_pd_official"));
  assertTrue(chain(assertThrows(Exception.class,()->host.admin().update(ins,f.cell,f.fac,pid,6,false))).contains("m19_receipt_copy_sequence"));
  assertTrue(chain(assertThrows(Exception.class,()->legacy(f,pid))).contains("m19_receipt_register_is_p11"));
 }
 private void legacy(BillingPgTest.Fx f,UUID payment){
  host.admin().update("INSERT INTO medicuria_operations.m19_audit_events(event_id,cell_id,facility_id,entity_type,entity_id,action,actor_id,command_id,detail_digest) VALUES(gen_random_uuid(),?,?,'RECEIPT',?,'PRINTED',gen_random_uuid(),gen_random_uuid(),repeat('a',64))",f.cell,f.fac,payment);
 }
 @Test void theFormerCashierCounterIsCarriedOver(){
  ready();var v=new Visit(false).invoiced();var f=v.f;f.openShift(f.cashierA,0);UUID pid=v.cash(1000);
  // two prints made by the cashier before V169
  host.admin().execute("ALTER TABLE medicuria_operations.m19_audit_events DISABLE TRIGGER m19_no_second_receipt_register");
  try{legacy(f,pid);legacy(f,pid);}finally{host.admin().execute("ALTER TABLE medicuria_operations.m19_audit_events ENABLE TRIGGER m19_no_second_receipt_register");}
  var s=new BillingPrintService(f.core,f.billing);
  var d=s.printReceipt(f.c(f.cashierA),pid,"en");
  assertEquals(3,d.get("copyNo"));assertEquals(true,d.get("duplicate"));assertTrue(((String)d.get("html")).contains("DUPLICATE 3"));
  assertEquals(4,s.printReceipt(f.c(f.cashierA),pid,"en").get("copyNo"));
 }
}
