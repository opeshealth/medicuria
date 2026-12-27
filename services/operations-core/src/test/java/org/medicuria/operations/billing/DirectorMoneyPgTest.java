package org.medicuria.operations.billing;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.OperationWorkflow;
import static org.junit.jupiter.api.Assertions.*;

/** The money decisions and money figures of the director's pages (drawing 12), on real PostgreSQL. Synthetic fixtures from {@link BillingPgTest.Fx}. */
final class DirectorMoneyPgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static long n(Object o){return ((Number)o).longValue();}

 private final class Office {
  final BillingPgTest.Fx f=host.new Fx(false).configured();
  final ExpenseService expenses=new ExpenseService(f.core);
  final M19ApprovalsSource inbox=new M19ApprovalsSource(f.core);
  final M19MoneyFigures figures=new M19MoneyFigures(f.core);
  final OperationWorkflow.Actor clerk=f.actor("m19:post","m19:read"),
   director=f.actor("gov:read","m19:read","m19:refund_approve","m19:discount_approve","m19:coverage_approve");
  Office(){
   f.cfg("ledger-accounts",f.m("code","A_EXP","name","Test supplies","accountType","EXPENSE","normalSide","DEBIT"));
   f.cfg("ledger-accounts",f.m("code","A_AP","name","Test supplier payable","accountType","LIABILITY","normalSide","CREDIT"));
   f.cfg("system-accounts",f.m("role","SUPPLIER_PAYABLE","accountCode","A_AP"));
  }
  UUID bill(String number){
   return UUID.fromString(String.valueOf(((Map<?,?>)expenses.record(f.c(clerk),f.m("vendorName","Test Vendor","billNumber",number,"categoryCode","A_EXP","dueDate","2026-05-01T17:00:00Z",
    "description","Test consumables","netMinor",1000,"taxMinor",193,"currency","XTS")).get("expense")).get("expenseId")));
  }
  Map<String,Object> waiting(OperationWorkflow.Actor a,String kind,UUID id){
   return inbox.pendingFor(a).stream().filter(m->kind.equals(m.get("kind"))&&id.toString().equals(m.get("id"))).findFirst().orElse(null);
  }
  Map<String,Object> decided(OperationWorkflow.Actor a,String kind,UUID id){
   return inbox.decidedBy(a,Instant.now().minusSeconds(3600),Instant.now().plusSeconds(60)).stream().filter(m->kind.equals(m.get("kind"))&&id.toString().equals(m.get("id"))).findFirst().orElse(null);
  }
  OperationWorkflow.Actor sameWith(OperationWorkflow.Actor a,String...p){return new OperationWorkflow.Actor(a.actor(),f.cell,f.fac,Set.of(p));}
  UUID coverage(UUID account,String kind,Long limit){
   Map<String,Object> b=f.m("kind",kind,"basisRef","Test basis","validUntil",Instant.now().plus(Duration.ofDays(5)).toString());if(limit!=null)b.put("limitMinor",limit);
   return f.id(f.billing.clearance.requestCoverage(f.c(f.actor("m19:coverage_request","m19:read")),account,b),"coverageId");
  }
 }

 @Test void everyMoneyRequestWaitsForTheDirectorWithItsAmountAskerAndReason(){
  ready();var o=new Office();var f=o.f;
  UUID bill=o.bill("DM-1");
  var e=o.waiting(o.director,"EXPENSE",bill);
  assertNotNull(e,"a supplier bill waits");assertEquals(1193L,n(e.get("amountMinor")));assertEquals(o.clerk.actor().toString(),e.get("requestedBy"));
  assertEquals("Test consumables",e.get("reason"));assertEquals("m19:refund_approve",e.get("decidePermission"));assertEquals("APPROVE",e.get("stage"));
  assertNull(o.waiting(o.sameWith(o.clerk,"m19:refund_approve"),"EXPENSE",bill),"never the own request");
  assertNull(o.waiting(f.actor("m19:discount_approve"),"EXPENSE",bill),"only with the right to decide it");

  UUID inv=f.issuedInvoice();f.openShift(f.cashierA,0);
  UUID payment=f.id(f.pay(f.cashierA,inv,"CASH",2200,"dm-pay","receivedMinor",2200),"paymentId");
  UUID refund=f.id(f.cashier.requestRefund(f.c(f.cashierA),payment,f.m("amountMinor",300,"reason","Test overpaid")),"refundId");
  assertEquals(300L,n(o.waiting(o.director,"PAYMENT_REFUND",refund).get("amountMinor")));

  UUID other=f.issuedInvoice();
  UUID cancel=f.id(f.billing.requestCancellation(f.c(f.issuer),other,f.m("reason","Test wrong patient")),"requestId");
  assertEquals(2200L,n(o.waiting(o.director,"INVOICE_CANCELLATION",cancel).get("amountMinor")));

  UUID account=f.account();
  UUID credit=o.coverage(account,"CREDIT",500L),exempt=o.coverage(f.account(),"EXEMPTION",null);
  assertEquals(500L,n(o.waiting(o.director,"CREDIT",credit).get("amountMinor")));
  var x=o.waiting(o.director,"EXEMPTION",exempt);
  assertNotNull(x);assertFalse(x.containsKey("amountMinor"),"an exemption has no amount: it is left out, never shown as zero");
  assertNotNull(x.get("validUntil"));assertEquals("m19:coverage_approve",x.get("decidePermission"));

  f.setting("credit_note_needs_second_person",1);
  UUID third=f.issuedInvoice();
  var requests=new CorrectionRequestService(f.core,f.billing,new InvoiceAdjustmentService(f.billing),new LedgerReportService(f.core));
  UUID correction=f.id(asMap(requests.ask("CREDIT_NOTE",f.c(f.issuer),third,f.m("amountMinor",100,"reason","Test counted twice"),()->Map.of())),"requestId");
  var k=o.waiting(o.director,"CORRECTION",correction);
  assertEquals("CREDIT_NOTE",k.get("correctionKind"));assertEquals(100L,n(k.get("amountMinor")));assertEquals("Test counted twice",k.get("reason"));
 }
 @SuppressWarnings("unchecked") private static Map<String,Object> asMap(Object o){return (Map<String,Object>)o;}

 @Test void theRegisterKeepsAmountAskerReasonAndNoteOfEachDecision(){
  ready();var o=new Office();var f=o.f;
  UUID inv=f.issuedInvoice();f.openShift(f.cashierA,0);
  UUID payment=f.id(f.pay(f.cashierA,inv,"CASH",2200,"dm-pay","receivedMinor",2200),"paymentId");
  UUID refund=f.id(f.cashier.requestRefund(f.c(f.cashierA),payment,f.m("amountMinor",300,"reason","Test overpaid")),"refundId");
  f.cashier.decideRefund(f.c(o.director),refund,f.m("decision","REJECT","note","Test already given back"));
  var d=o.decided(o.director,"PAYMENT_REFUND",refund);
  assertEquals("REJECTED",d.get("decision"));assertEquals(300L,n(d.get("amountMinor")));assertEquals(f.cashierA.actor().toString(),d.get("requestedBy"));
  assertEquals("Test overpaid",d.get("reason"));assertEquals("Test already given back",d.get("note"));assertNotNull(d.get("decidedAt"));
  assertNull(o.waiting(o.director,"PAYMENT_REFUND",refund),"decided: it no longer waits");

  UUID account=f.account();UUID credit=o.coverage(account,"CREDIT",500L);
  f.billing.clearance.decideCoverage(f.c(o.director),credit,f.m("decision","APPROVE"));
  f.billing.clearance.revokeCoverage(f.c(o.director),credit,f.m("reason","Test ended"));
  assertEquals("APPROVED",o.decided(o.director,"CREDIT",credit).get("decision"),"ending it later does not change what was decided");

  UUID bill=o.bill("DM-2");o.expenses.approve(f.c(o.director),bill,f.m());
  assertEquals(1193L,n(o.decided(o.director,"EXPENSE",bill).get("amountMinor")));
 }

 @Test void depositsInsurersAndMoneyPaidBackStandBesideRevenue(){
  ready();var o=new Office();var f=o.f;
  UUID inv=f.issuedInvoice();f.openShift(f.cashierA,0);
  UUID payment=f.id(f.pay(f.cashierA,inv,"CASH",2200,"dm-pay","receivedMinor",2200),"paymentId");
  UUID refund=f.id(f.cashier.requestRefund(f.c(f.cashierA),payment,f.m("amountMinor",300,"reason","Test overpaid")),"refundId");
  f.cashier.decideRefund(f.c(o.director),refund,f.m("decision","APPROVE"));
  f.cashier.settleRefund(f.c(f.cashierA),refund,f.m("settlementRef","TEST"));
  Instant from=Instant.now().minusSeconds(3600),to=Instant.now().plusSeconds(60);
  var row=o.figures.summary(o.director,from,to).getFirst();
  assertEquals(2200L,n(row.get("revenueMinor")),"revenue keeps its meaning");
  assertEquals(300L,n(row.get("paidBackMinor")));assertEquals(0L,n(row.get("depositsMinor")));assertEquals(0L,n(row.get("insurersPaidMinor")));
  @SuppressWarnings("unchecked") var items=(List<Map<String,Object>>)o.figures.byMethod(o.director,from,to).get("items");
  assertEquals(items.stream().mapToLong(r->n(r.get("receivedMinor"))).sum(),n(row.get("revenueMinor"))+n(row.get("depositsMinor")),"both answers count the same records");
  assertEquals(items.stream().mapToLong(r->n(r.get("paidBackMinor"))).sum(),n(row.get("paidBackMinor")));
 }

 // ------------------------------------------------------------------ supplier bills: refuse, two signatures
 private static void code(String expected,org.junit.jupiter.api.function.Executable e){assertEquals(expected,assertThrows(RuntimeException.class,e).getMessage());}
 private static void refusedByDatabase(String rule,org.junit.jupiter.api.function.Executable e){
  StringBuilder s=new StringBuilder();for(Throwable t=assertThrows(Exception.class,e);t!=null;t=t.getCause())s.append(t.getMessage());
  assertTrue(s.toString().contains(rule),s.toString());
 }
 private void limit(Office o,long minor){
  host.admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M21','two_signatures_above_minor',?::jsonb,?)",
   o.f.cell,o.f.fac,String.valueOf(minor),UUID.randomUUID());
 }
 private static Map<?,?> bill(Map<String,Object> answer){return (Map<?,?>)answer.get("expense");}

 @Test void aBillIsRefusedWithAReasonByAnotherPersonAndMayBeRecordedAgain(){
  ready();var o=new Office();var f=o.f;UUID id=o.bill("DM-3");
  assertEquals(true,o.expenses.detail(o.director,id).get("canRefuse"));assertEquals(false,o.expenses.detail(o.clerk,id).get("canRefuse"));
  code("reason_required",()->o.expenses.refuse(f.c(o.director),id,f.m()));
  code("self_approval_refused",()->o.expenses.refuse(f.c(o.sameWith(o.clerk,"m19:refund_approve","m19:read")),id,f.m("reason","Test")));
  code("capability_denied",()->o.expenses.refuse(f.c(f.cashierA),id,f.m("reason","Test")));
  code("stale_version",()->o.expenses.refuse(f.c(o.director),id,f.m("reason","Test","expectedVersion",9)));
  var c=f.c(o.director);var body=f.m("reason","Test: not delivered","expectedVersion",1);
  var refused=o.expenses.refuse(c,id,body);
  assertEquals("REFUSED",bill(refused).get("status"));assertEquals("Test: not delivered",bill(refused).get("refusalReason"));assertEquals(false,bill(refused).get("canApprove"));
  assertEquals(refused,o.expenses.refuse(c,id,body),"a retry is a replay");
  assertEquals(1L,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_audit_events WHERE entity_id=? AND action='REFUSED'",Long.class,id));
  code("invalid_state",()->o.expenses.approve(f.c(o.director),id,f.m()));
  code("not_approved",()->o.expenses.pay(f.c(f.cashierA),id,f.m("tenderCode","BANK","paymentRef","T")));
  assertEquals(0,f.count("m19_journals"),"nothing was booked");
  var d=o.decided(o.director,"EXPENSE",id);assertEquals("REJECTED",d.get("decision"));assertEquals("Test: not delivered",d.get("note"));
  assertNotEquals(id,o.bill("DM-3"),"the supplier's number may be recorded again, corrected");
  code("duplicate_vendor_bill",()->o.bill("DM-3"));
 }

 @Test void aboveTheLimitOnePersonSignsAndAnotherApproves(){
  ready();var o=new Office();var f=o.f;limit(o,1000);
  UUID id=o.bill("DM-4");var second=f.actor("m19:refund_approve","m19:read");
  assertEquals("FIRST_SIGNATURE",o.waiting(o.director,"EXPENSE",id).get("stage"));
  code("second_signature_required",()->o.expenses.approve(f.c(o.director),id,f.m()));
  refusedByDatabase("m19_expense_needs_first_signature",()->f.core.scoped(o.director,()->f.core.jdbc.update("UPDATE medicuria_operations.m19_expenses SET status='APPROVED',approved_by=?,approved_at=now(),version=version+1 WHERE cell_id=? AND facility_id=? AND expense_id=?",
   o.director.actor(),f.cell,f.fac,id)));
  code("self_approval_refused",()->o.expenses.firstSignature(f.c(o.sameWith(o.clerk,"m19:refund_approve")),id,f.m()));
  var c=f.c(o.director);var signed=o.expenses.firstSignature(c,id,f.m());
  assertEquals("DRAFT",bill(signed).get("status"));assertEquals("SECOND_SIGNATURE",bill(signed).get("stage"));assertEquals(false,bill(signed).get("canApprove"));
  assertEquals(signed,o.expenses.firstSignature(c,id,f.m()),"a retry is a replay");
  code("already_signed",()->o.expenses.firstSignature(f.c(second),id,f.m()));
  code("same_person_cannot_sign_twice",()->o.expenses.approve(f.c(o.director),id,f.m()));
  assertNull(o.waiting(o.director,"EXPENSE",id),"the first signer is not asked again");
  assertEquals("SECOND_SIGNATURE",o.waiting(second,"EXPENSE",id).get("stage"));
  assertEquals("APPROVED",bill(o.expenses.approve(f.c(second),id,f.m())).get("status"));
  assertEquals("SIGNED",o.decided(o.director,"EXPENSE",id).get("decision"));assertEquals("APPROVED",o.decided(second,"EXPENSE",id).get("decision"));
  assertEquals(1000L,host.admin().queryForObject("SELECT signature_limit_minor FROM medicuria_operations.m19_expenses WHERE expense_id=?",Long.class,id),"the limit in force is kept on the bill");
 }

 /** One person records and approves a bill only when the hospital says so (V1740); above the limit it is still two different people. */
 @Test void theRecorderApprovesTheirOwnBillOnlyWhenTheHospitalSaysSo(){
  ready();var o=new Office();var f=o.f;var same=o.sameWith(o.clerk,"m19:refund_approve","m19:read");UUID id=o.bill("DM-OWN");
  code("self_approval_refused",()->o.expenses.approve(f.c(same),id,f.m()));assertNull(o.waiting(same,"EXPENSE",id));
  f.setting("supplier_bill_needs_second_person",0);
  assertNotNull(o.waiting(same,"EXPENSE",id),"the own bill waits there too, or nobody would find it");
  assertEquals(true,o.expenses.detail(same,id).get("canApprove"));
  assertEquals("APPROVED",bill(o.expenses.approve(f.c(same),id,f.m())).get("status"));
  assertEquals(1,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_audit_events WHERE entity_id=? AND action='DECIDED_WITHOUT_SECOND_PERSON'",Integer.class,id));
  limit(o,1000);UUID large=o.bill("DM-OWN-2");
  o.expenses.firstSignature(f.c(same),large,f.m());
  code("same_person_cannot_sign_twice",()->o.expenses.approve(f.c(same),large,f.m()));
  assertEquals("APPROVED",bill(o.expenses.approve(f.c(o.director),large,f.m())).get("status"));
 }

 @Test void withoutALimitOneApprovalIsEnough(){
  ready();var o=new Office();var f=o.f;UUID id=o.bill("DM-5");
  code("second_signature_not_needed",()->o.expenses.firstSignature(f.c(o.director),id,f.m()));
  assertEquals("APPROVED",bill(o.expenses.approve(f.c(o.director),id,f.m())).get("status"));
 }

 @Test void whatFinanceStillOwesItsSuppliers(){
  ready();var o=new Office();var f=o.f;
  assertEquals(0L,n(o.figures.supplierBillsToPay(o.director).getFirst().get("toPayMinor")));
  UUID a=o.bill("DM-6"),b=o.bill("DM-7");o.bill("DM-8");
  o.expenses.approve(f.c(o.director),a,f.m());o.expenses.approve(f.c(o.director),b,f.m());
  o.expenses.pay(f.c(f.cashierA),b,f.m("tenderCode","BANK","paymentRef","T"));
  var row=o.figures.supplierBillsToPay(o.director).getFirst();
  assertEquals(1193L,n(row.get("toPayMinor")),"approved and not paid: neither the waiting nor the paid bill");assertEquals(1L,n(row.get("bills")));
  assertEquals(1193L,n(row.get("overdueMinor")));assertEquals(1L,n(row.get("overdueBills")));
  assertThrows(RuntimeException.class,()->o.figures.supplierBillsToPay(f.actor("m19:cashier")));
 }

 // ------------------------------------------------------------------ prices
 @Test void aPriceChangeShowsOldAndNewAndItsApprovalEndsTheOldPrice(){
  ready();var o=new Office();var f=o.f;var chief=f.actor("m19:price_approve","gov:read");
  String from=Instant.now().minusSeconds(60).toString();
  UUID id=UUID.fromString((String)f.config.create(f.c(f.maker),"tariff-prices",f.m("chargeCode","CC1","currency","XTS","unitPriceMinor",1500,"effectiveFrom",from,"basisRef","Test new tariff")).get("key"));
  var w=o.waiting(chief,"PRICE_CHANGE",id);
  assertEquals(1000L,n(w.get("oldAmountMinor")));assertEquals(1500L,n(w.get("amountMinor")));assertEquals("Price: Test service one",w.get("title"));assertEquals("m19:price_approve",w.get("decidePermission"));
  assertNull(o.waiting(o.director,"PRICE_CHANGE",id),"only with the right to decide prices");
  refusedByDatabase("m19_tariff_window_overlap",()->f.config.approve(f.c(chief),"tariff-prices",id.toString()));
  code("maker_checker_violation",()->f.config.approve(f.c(o.sameWith(f.maker,"m19:price_approve")),"tariff-prices",id.toString(),f.m("replacesCurrent",true)));
  var c=f.c(chief);
  f.config.approve(c,"tariff-prices",id.toString(),f.m("replacesCurrent",true));f.config.approve(c,"tariff-prices",id.toString(),f.m("replacesCurrent",true));
  var now=f.config.tariffPrices(f.maker).stream().filter(p->"CC1".equals(p.get("chargeCode"))).toList();
  assertEquals(1,now.size());assertEquals(1500L,n(now.getFirst().get("amountMinor")));
  var d=o.decided(chief,"PRICE_CHANGE",id);assertEquals("APPROVED",d.get("decision"));assertEquals(1000L,n(d.get("oldAmountMinor")));
 }
 /** The choice of another facility of the same installation, which must change nothing in this one. */
 private void anotherFacilityAllows(BillingPgTest.Fx f,String key){
  host.admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M19',?,'0'::jsonb,?)",f.cell,UUID.randomUUID(),key,UUID.randomUUID());
 }
 /** Setting price_needs_second_person = 0 (V1661): the proposer finds the own price in Approvals and may decide it; the taxes keep two people. */
 @Test void onePersonMayApproveAPriceOnlyWhenTheHospitalAllowsIt(){
  ready();var o=new Office();var f=o.f;var same=o.sameWith(f.maker,"m19:price_approve","m19:config_approve","m19:config","m19:read","gov:read");
  UUID id=UUID.fromString((String)f.config.create(f.c(f.maker),"tariff-prices",f.m("chargeCode","CC1","currency","XTS","unitPriceMinor",1500,"effectiveFrom",Instant.now().minusSeconds(60).toString(),"basisRef","Test new tariff")).get("key"));
  assertNull(o.waiting(same,"PRICE_CHANGE",id));
  code("maker_checker_violation",()->f.config.approve(f.c(same),"tariff-prices",id.toString(),f.m("replacesCurrent",true)));
  // The database refuses it too while the setting is 1, whatever stamp the writer sends.
  // A service without a price: with one in force the overlap would be refused first.
  f.cfg("charge-codes",f.m("code","CC_DB","description","Test database rule","currency","XTS","revenueAccountCode","A_REV"));
  UUID first=UUID.fromString((String)f.config.create(f.c(f.maker),"tariff-prices",f.m("chargeCode","CC_DB","currency","XTS","unitPriceMinor",900,"effectiveFrom",Instant.now().minusSeconds(60).toString(),"basisRef","Test first price")).get("key"));
  refusedByDatabase("m19_config_invalid_transition",()->host.admin().update("UPDATE medicuria_operations.m19_tariff_prices SET status='ACTIVE',approved_by=created_by,approved_at=now(),single_person_allowed=true WHERE price_id=?",first));
  anotherFacilityAllows(f,"price_needs_second_person");
  code("maker_checker_violation",()->f.config.approve(f.c(same),"tariff-prices",id.toString(),f.m("replacesCurrent",true)));
  f.setting("price_needs_second_person",0);
  assertNotNull(o.waiting(same,"PRICE_CHANGE",id));
  assertEquals(true,f.config.list(same,"tariff-prices").getFirst().get("ownDecisionAllowed"));
  f.config.create(f.c(f.maker),"tax-rates",f.m("code","TAX2","rateBp",500,"basisRef","TEST-TAX-BASIS"));
  code("maker_checker_violation",()->f.config.approve(f.c(same),"tax-rates","TAX2"));
  f.config.approve(f.c(same),"tariff-prices",id.toString(),f.m("replacesCurrent",true));
  assertEquals("ACTIVE",host.admin().queryForObject("SELECT status FROM medicuria_operations.m19_tariff_prices WHERE price_id=?",String.class,id));
  assertEquals(true,host.admin().queryForObject("SELECT single_person_allowed FROM medicuria_operations.m19_tariff_prices WHERE price_id=?",Boolean.class,id));
  assertEquals(1L,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_audit_events WHERE entity_id=? AND action='PRICE_DECIDED_WITHOUT_SECOND_PERSON'",Long.class,id));
  // The price can still be ended after the hospital asks for two people again.
  f.setting("price_needs_second_person",1);
  assertEquals("RETIRED",f.config.retire(f.c(f.approver),"tariff-prices",id.toString()).get("status"));
 }
 /** Setting billing_setup_needs_second_person = 0 (V1665): the proposer may approve an everyday list; accounts keep two people, and prices have their own setting. */
 @Test void onePersonMayApproveAnEverydayListOnlyWhenTheHospitalAllowsIt(){
  ready();var o=new Office();var f=o.f;var same=o.sameWith(f.maker,"m19:config_approve","m19:config","m19:read");
  f.config.create(f.c(f.maker),"charge-codes",f.m("code","CC_ONE","description","Test one person","currency","XTS","revenueAccountCode","A_REV"));
  code("maker_checker_violation",()->f.config.approve(f.c(same),"charge-codes","CC_ONE"));
  f.config.create(f.c(f.maker),"tender-types",f.m("code","T_ONE","kind","BANK_TRANSFER","ledgerAccountCode","A_BANK"));
  f.config.create(f.c(f.maker),"service-tariffs",f.m("sourceKind","LAB_TEST","sourceCode","TEST-ONE","chargeCode","CC1"));
  // The database refuses each list too while the setting is 1, whatever stamp the writer sends.
  for(String table:List.of("m19_charge_codes","m19_tender_types","m19_service_tariffs"))
   refusedByDatabase("m19_service_tariffs".equals(table)?"m19_st_mc":"m19_config_invalid_transition",()->host.admin().update("UPDATE medicuria_operations."+table+" SET status='ACTIVE',approved_by=created_by,approved_at=now(),single_person_allowed=true WHERE cell_id=? AND facility_id=? AND status='DRAFT'",f.cell,f.fac));
  anotherFacilityAllows(f,"billing_setup_needs_second_person");
  code("maker_checker_violation",()->f.config.approve(f.c(same),"charge-codes","CC_ONE"));
  f.setting("billing_setup_needs_second_person",0);
  f.config.approve(f.c(same),"charge-codes","CC_ONE");
  assertEquals("ACTIVE",host.admin().queryForObject("SELECT status FROM medicuria_operations.m19_charge_codes WHERE cell_id=? AND facility_id=? AND code='CC_ONE'",String.class,f.cell,f.fac));
  assertEquals(true,host.admin().queryForObject("SELECT single_person_allowed FROM medicuria_operations.m19_charge_codes WHERE cell_id=? AND facility_id=? AND code='CC_ONE'",Boolean.class,f.cell,f.fac));
  assertEquals(1L,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_audit_events WHERE cell_id=? AND facility_id=? AND action='BILLING_SETUP_DECIDED_WITHOUT_SECOND_PERSON'",Long.class,f.cell,f.fac));
  String account=(String)f.config.create(f.c(f.maker),"ledger-accounts",f.m("code","A_ONE","name","Test","accountType","ASSET","normalSide","DEBIT")).get("key");
  code("maker_checker_violation",()->f.config.approve(f.c(same),"ledger-accounts",account));
 }
 /** Setting invoice_issue_needs_second_person = 0 (V1664): the drafter may issue, and the audit says so. */
 @Test void theDrafterMayIssueAnInvoiceOnlyWhenTheHospitalAllowsIt(){
  ready();var o=new Office();var f=o.f;var same=o.sameWith(f.clerk,"m19:issue","m19:invoice","m19:read");
  UUID account=f.account();f.postedCharge(account,"CC1",1);UUID invoice=f.id(f.billing.draftInvoice(f.c(f.clerk),account),"invoiceId");
  code("maker_checker_violation",()->f.billing.issueInvoice(f.c(same),invoice,f.m()));
  // The database refuses it too while the setting is 1, whatever stamp the writer sends.
  refusedByDatabase("m19_inv_independent_issue",()->host.admin().update("UPDATE medicuria_operations.m19_invoices SET status='ISSUED',invoice_number=999999,issued_by=drafted_by,issued_at=now(),single_person_allowed=true,version=version+1 WHERE invoice_id=?",invoice));
  anotherFacilityAllows(f,"invoice_issue_needs_second_person");
  code("maker_checker_violation",()->f.billing.issueInvoice(f.c(same),invoice,f.m()));
  f.setting("invoice_issue_needs_second_person",0);
  assertEquals(true,f.billing.invoiceDetail(same,invoice).get("ownDecisionAllowed"));assertEquals(true,f.billing.invoiceDetail(same,invoice).get("draftedByMe"));
  f.billing.issueInvoice(f.c(same),invoice,f.m());
  assertEquals(1L,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_audit_events WHERE entity_id=? AND action='INVOICE_ISSUED_WITHOUT_SECOND_PERSON'",Long.class,invoice));
  assertEquals(true,host.admin().queryForObject("SELECT single_person_allowed FROM medicuria_operations.m19_invoices WHERE invoice_id=?",Boolean.class,invoice));
 }
 @Test void theFirstPriceOfANewItemWaitsOnlyOnceItCanBeApproved(){
  ready();var o=new Office();var f=o.f;var chief=f.actor("m19:price_approve","gov:read");
  f.config.create(f.c(f.maker),"charge-codes",f.m("code","CC_NEW","description","Test new item","currency","XTS","revenueAccountCode","A_REV"));
  UUID id=UUID.fromString((String)f.config.create(f.c(f.maker),"tariff-prices",f.m("chargeCode","CC_NEW","currency","XTS","unitPriceMinor",700,"effectiveFrom",Instant.now().toString(),"basisRef","Test")).get("key"));
  code("charge_code_not_active",()->f.config.approve(f.c(chief),"tariff-prices",id.toString()));
  assertNull(o.waiting(chief,"PRICE_CHANGE",id),"nothing is offered that is always refused");
  f.config.approve(f.c(f.approver),"charge-codes","CC_NEW");
  assertNotNull(o.waiting(chief,"PRICE_CHANGE",id));f.config.approve(f.c(chief),"tariff-prices",id.toString());
 }
 @Test void theRightForPricesOpensNothingElse(){
  ready();var o=new Office();var f=o.f;var chief=f.actor("m19:price_approve");
  String account=(String)f.config.create(f.c(f.maker),"ledger-accounts",f.m("code","A_X","name","Test","accountType","ASSET","normalSide","DEBIT")).get("key");
  code("capability_denied",()->f.config.approve(f.c(chief),"ledger-accounts",account));code("capability_denied",()->f.config.retire(f.c(chief),"ledger-accounts",account));
  UUID active=f.core.scoped(f.maker,()->f.core.jdbc.queryForObject("SELECT price_id FROM medicuria_operations.m19_tariff_prices WHERE cell_id=? AND facility_id=? AND charge_code='CC1'",UUID.class,f.cell,f.fac));
  code("invalid_state",()->f.config.retire(f.c(chief),"tariff-prices",active.toString(),f.m("reason","Test")));
  UUID id=UUID.fromString((String)f.config.create(f.c(f.maker),"tariff-prices",f.m("chargeCode","CC1","currency","XTS","unitPriceMinor",9,"effectiveFrom",Instant.now().toString(),"basisRef","Test")).get("key"));
  code("reason_required",()->f.config.retire(f.c(chief),"tariff-prices",id.toString()));
  f.config.retire(f.c(chief),"tariff-prices",id.toString(),f.m("reason","Test: too low"));
  var d=o.decided(chief,"PRICE_CHANGE",id);assertEquals("REJECTED",d.get("decision"));assertEquals("Test: too low",d.get("note"));
 }

 // ------------------------------------------------------------------ the asker is told
 private record Sent(UUID to,String title,String body){}
 private static List<Sent> listen(BillingPgTest.Fx f,boolean fails){
  List<Sent> sent=new ArrayList<>();
  org.medicuria.operations.api.SystemMessages m=(a,from,cmd,to,title,body,locale)->{
   // A real failure of the database, so the savepoint is what keeps the decision.
   if(fails)f.core.jdbc.update("INSERT INTO medicuria_operations.no_such_table VALUES(1)");
   sent.add(new Sent(to,title,body));return cmd;};
  f.core.messages(new org.springframework.beans.factory.support.StaticListableBeanFactory(Map.of("m37",m)).getBeanProvider(org.medicuria.operations.api.SystemMessages.class));
  return sent;
 }
 @Test void theAskerIsToldOnceWithAmountAndReason(){
  ready();var o=new Office();var f=o.f;var sent=listen(f,false);
  UUID id=o.bill("DM-9");var c=f.c(o.director);
  o.expenses.refuse(c,id,f.m("reason","Test: not delivered"));o.expenses.refuse(c,id,f.m("reason","Test: not delivered"));
  assertEquals(1,sent.size(),"a retry sends nothing again");
  assertEquals(o.clerk.actor(),sent.getFirst().to());assertEquals("Supplier bill: refused / Facture fournisseur : demande refusée",sent.getFirst().title());
  assertTrue(sent.getFirst().body().contains("Test Vendor, 11.93 "),sent.getFirst().body());assertTrue(sent.getFirst().body().contains("Note: Test: not delivered"));
  UUID credit=o.coverage(f.account(),"EXEMPTION",null);f.billing.clearance.decideCoverage(f.c(o.director),credit,f.m("decision","APPROVE"));
  assertEquals("Your request was approved: Fee exemption. / Votre demande a été acceptée : Exonération.",sent.getLast().body());
 }
 /** The real message service in the same transaction: the notice stands in the asker's own inbox. */
 @Test void theNoticeReachesTheAskersInbox(){
  ready();var o=new Office();var f=o.f;
  var ds=f.core.jdbc.getDataSource();var json=tools.jackson.databind.json.JsonMapper.builder().build();
  var store=new org.medicuria.operations.OperationsStore(f.core.jdbc,json,new org.springframework.jdbc.datasource.DataSourceTransactionManager(ds),"medicuria_operations_runtime");
  var m37=new org.medicuria.operations.NotificationDeliveryService(store,f.core.jdbc,new org.medicuria.operations.OperationsConnectorService(store,f.core.jdbc),new org.medicuria.operations.NotificationDispatcher.FailClosed(),
   org.medicuria.operations.NotificationRetryPolicy.standard(),null,json,Clock.systemUTC(),1,1,1,org.medicuria.operations.RecipientDirectory.FAIL_CLOSED);
  f.core.messages(new org.springframework.beans.factory.support.StaticListableBeanFactory(Map.of("m37",m37)).getBeanProvider(org.medicuria.operations.api.SystemMessages.class));
  UUID id=o.bill("DM-12");o.expenses.refuse(f.c(o.director),id,f.m("reason","Test: not delivered"));
  assertEquals(1L,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.notification_jobs WHERE cell_id=? AND facility_id=? AND recipient_ref=?",Long.class,f.cell,f.fac,"staff:"+o.clerk.actor()));
 }
 @Test void aMessageThatFailsNeverUndoesTheDecision(){
  ready();var o=new Office();var f=o.f;listen(f,true);UUID id=o.bill("DM-10");
  assertEquals("APPROVED",bill(o.expenses.approve(f.c(o.director),id,f.m())).get("status"));
  assertEquals("APPROVED",o.expenses.detail(o.director,id).get("status"));
 }

 // ------------------------------------------------------------------ closings
 @Test void aClosedDrawerShowsWhatCameInWhatWasPaidOutAndWhatWasMoved(){
  ready();var o=new Office();var f=o.f;UUID shift=f.openShift(f.cashierA,500);
  UUID payment=f.id(f.pay(f.cashierA,f.issuedInvoice(),"CASH",2200,"dm-c1","receivedMinor",2200),"paymentId");
  UUID refund=f.id(f.cashier.requestRefund(f.c(f.cashierA),payment,f.m("amountMinor",300,"reason","Test")),"refundId");
  f.cashier.decideRefund(f.c(o.director),refund,f.m("decision","APPROVE"));f.cashier.settleRefund(f.c(f.cashierA),refund,f.m("settlementRef","T"));
  UUID bill=o.bill("DM-11");o.expenses.approve(f.c(o.director),bill,f.m());o.expenses.pay(f.c(f.cashierA),bill,f.m("tenderCode","CASH","paymentRef","T"));
  new LedgerReportService(f.core).transferMoney(f.c(f.cashierA),f.m("kind","BANK_DEPOSIT","fromAccountCode","A_CASH","toAccountCode","A_BANK","amountMinor",400,"currency","XTS","reference","T","shiftId",shift.toString()));
  f.cashier.closeShift(f.c(f.cashierA),shift,f.m("countedCashMinor",807));
  var s=f.cashier.shifts(f.actor("m19:closings_read"),"CLOSED").getFirst();
  assertEquals(2200L,n(s.get("cashReceivedMinor")));assertEquals(1493L,n(s.get("cashPaidOutMinor")));assertEquals(300L,n(s.get("cashRefundsMinor")));assertEquals(1193L,n(s.get("cashBillsMinor")));
  assertEquals(400L,n(s.get("cashMovedMinor")));assertEquals(400L,n(s.get("cashToBankMinor")));assertEquals(300L,n(s.get("paidOutMinor")),"the earlier field keeps its meaning");
  assertEquals(n(s.get("expectedCashMinor")),n(s.get("openingFloatMinor"))+n(s.get("cashReceivedMinor"))-n(s.get("cashPaidOutMinor"))-n(s.get("cashMovedMinor")),"the figures add up to the expected cash");
 }
 @Test void aPeriodIsCountedInHospitalDaysAndNeverCut(){
  ready();var f=new Office().f;var reader=f.actor("m19:closings_read");
  var douala=new BillingService(f.core);douala.installZone("Africa/Douala");
  var cashier=new CashierService(f.core,douala,new org.springframework.beans.factory.support.StaticListableBeanFactory().getBeanProvider(PaymentGateway.class));
  for(int i=0;i<101;i++)closed(f,Instant.parse("2026-03-02T10:00:00Z").plusSeconds(i));
  closed(f,Instant.parse("2026-03-02T23:30:00Z"));   // half past midnight in Douala: the next day
  assertEquals(101,cashier.shifts(reader,"CLOSED","2026-03-02","2026-03-02").size());
  var next=cashier.shifts(reader,"CLOSED","2026-03-03","2026-03-03");
  assertEquals(1,next.size());assertEquals("2026-03-03",next.getFirst().get("closingDay"));
  assertEquals(100,cashier.shifts(reader,"CLOSED").size(),"without a period the list is the last 100, as before");
  code("period_needs_closed_shifts",()->cashier.shifts(f.cashierA,null,"2026-03-02",null));
  code("invalid_period",()->cashier.shifts(reader,"CLOSED","2026-03-03","2026-03-02"));
 }
 /** A drawer closed at a fixed moment, written straight into the table because the service always closes now. */
 private void closed(BillingPgTest.Fx f,Instant at){
  host.admin().update("INSERT INTO medicuria_operations.m19_shifts(cell_id,facility_id,shift_id,cashier_id,currency,opening_float_minor,status,opened_at,closed_at,closed_by,counted_cash_minor,expected_cash_minor,variance_minor) "+
   "VALUES(?,?,?,?,'XTS',0,'CLOSED',?,?,?,0,0,0)",f.cell,f.fac,UUID.randomUUID(),UUID.randomUUID(),java.sql.Timestamp.from(at.minusSeconds(3600)),java.sql.Timestamp.from(at),UUID.randomUUID());
 }
}
