package org.medicuria.operations.billing;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.OperationWorkflow;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Inpatient folios on real PostgreSQL (restricted runtime role, FORCE RLS; V499/V500). Synthetic fixtures only: the codes, prices, zone and census
 * hour are test values, created by the test through maker-checker. Runs when MEDICURIA_OPS_PG_TEST=1 (as the other M19 database tests).
 */
final class FolioPgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 /** The refusal code, whichever layer refuses (a missing permission is a WorkflowViolation since the shared Actor.require). */
 private static void code(String expected,org.junit.jupiter.api.function.Executable e){assertEquals(expected,assertThrows(RuntimeException.class,e).getMessage());}
 private static final ZoneId ZONE=ZoneId.of("UTC");

 private final class Ward {
  final BillingPgTest.Fx f=host.new Fx(false).configured();
  final ChargeCaptureService capture=new ChargeCaptureService(f.core,f.billing);
  final Instant now=Instant.now();
  final FolioService folios=new FolioService(f.core,f.billing,capture,(c,x)->Optional.of(ZONE),()->now.minus(Duration.ofDays(30)),Clock.fixed(now,ZONE));
  final OperationWorkflow.Actor biller=f.actor("m19:capture","m19:post","m19:invoice","m19:read"),cashierA=f.actor("m19:cashier","m19:read"),reader=f.actor("m19:read");
  Ward mapBedDay(String ward){f.cfg("service-tariffs",f.m("sourceKind","BED_DAY","sourceCode",ward,"chargeCode","CC2"));return this;}
  UUID admit(UUID patient,UUID encounter,String ward,Instant in,Instant out,String reason){
   UUID stay=UUID.randomUUID();
   folios.copyStay(f.cell,f.fac,new FolioService.StayCopy(stay,patient,encounter,ward,"Ward "+ward,"B1",null,null,in,out,reason));
   return stay;
  }
  long count(String kind,UUID patient){
   return f.core.scoped(reader,()->f.core.jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m19_billable_items WHERE cell_id=? AND facility_id=? AND source_kind=? AND patient_ref=?",Long.class,f.cell,f.fac,kind,patient));
  }
  @SuppressWarnings("unchecked") Map<String,Object> debtRow(String kind,UUID patient){
   var items=(List<Map<String,Object>>)folios.patientDebt(reader,kind,0,200).get("items");
   return items.stream().filter(x->patient.toString().equals(String.valueOf(x.get("patientRef")))).findFirst().orElse(null);
  }
 }

 @Test void bedDaysAccrueOncePerDayAndShowAsTheAdmittedPatientsDebt(){
  ready();var w=new Ward().mapBedDay("MED");var f=w.f;
  UUID patient=UUID.randomUUID(),enc=UUID.randomUUID();
  w.admit(patient,enc,"MED",w.now.minus(Duration.ofDays(3)),null,null);
  var first=w.folios.censusAccrue(f.c(w.biller));
  assertTrue(((Number)first.get("accruedCount")).intValue()>=3);
  assertEquals(0,((Number)w.folios.censusAccrue(f.c(w.biller)).get("accruedCount")).intValue(),"a second census never charges a day twice");
  long days=w.count("BED_DAY",patient);
  var row=w.debtRow("INPATIENTS",patient);
  assertNotNull(row,"the admitted patient is on the billing list");
  assertEquals(true,row.get("isAdmitted"));assertEquals("MED",row.get("wardCode"));assertEquals("B1",row.get("bedCode"));
  assertEquals(days*500,((Number)row.get("unbilledWipMinor")).longValue(),"every bed day is priced by the governed tariff only");
  assertEquals(row.get("outstandingDebtMinor"),row.get("netPayableMinor"));
  var folio=w.folios.folio(w.reader,UUID.fromString(row.get("accountId").toString()));
  assertNotNull(folio.get("bedInfo"));
  assertEquals(days,((Number)((Map<?,?>)folio.get("metrics")).get("unbilledCount")).longValue());
 }

 @Test void aWardWithoutATariffLeavesTheBedDayUnpricedNeverDropped(){
  ready();var w=new Ward();var f=w.f;
  UUID patient=UUID.randomUUID();
  w.admit(patient,UUID.randomUUID(),"SURG",w.now.minus(Duration.ofDays(2)),null,null);
  w.folios.censusAccrue(f.c(w.biller));
  assertTrue(w.count("BED_DAY",patient)>=2);
  @SuppressWarnings("unchecked") var unpriced=(List<Map<String,Object>>)w.capture.unpriced(w.reader,0,200).get("items");
  assertTrue(unpriced.stream().anyMatch(x->"BED_DAY".equals(x.get("sourceKind"))&&patient.toString().equals(String.valueOf(x.get("patientRef")))&&"service_not_mapped".equals(x.get("reason"))));
 }

 /** The items of a patient as "ward outcome", outcome being LIVE while the service was not taken back. */
 private static List<String> items(Ward w,String kind,UUID patient){
  return w.f.core.scoped(w.reader,()->w.f.core.jdbc.queryForList("SELECT source_code||' '||COALESCE(cancel_outcome,'LIVE') FROM medicuria_operations.m19_billable_items WHERE cell_id=? AND facility_id=? AND source_kind=? AND patient_ref=? ORDER BY 1",
   String.class,w.f.cell,w.f.fac,kind,patient));
 }
 private static void again(Ward w,UUID stay,UUID patient,UUID encounter,String ward,Instant in,Instant out,String reason){
  w.folios.copyStay(w.f.cell,w.f.fac,new FolioService.StayCopy(stay,patient,encounter,ward,"Ward "+ward,"B1",null,null,in,out,reason));
 }
 @Test void aBedGivenInErrorTakesItsFeeAndItsDaysBack(){
  ready();var w=new Ward().mapBedDay("MED");var f=w.f;UUID patient=UUID.randomUUID(),enc=UUID.randomUUID();Instant in=w.now.minus(Duration.ofHours(49));
  UUID stay=w.admit(patient,enc,"MED",in,null,null);
  w.capture.record(f.cell,f.fac,new ChargeCaptureService.Item("BED",stay,"MED","Ward MED",patient,enc,java.math.BigDecimal.ONE,in));
  w.folios.censusAccrue(f.c(w.biller));
  // Two or three counts lie in 49 hours, depending on the time this test runs.
  int days=items(w,"BED_DAY",patient).size();assertTrue(days>=2);
  again(w,stay,patient,enc,"MED",in,w.now,"ASSIGNED_IN_ERROR");
  w.folios.censusAccrue(f.c(w.biller));w.folios.censusAccrue(f.c(w.biller));
  assertEquals(Collections.nCopies(days,"MED REMOVED"),items(w,"BED_DAY",patient));assertEquals(List.of("MED REMOVED"),items(w,"BED",patient));
  assertEquals(0L,f.core.scoped(w.reader,()->f.core.jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m19_charges c JOIN medicuria_operations.m19_accounts a ON a.cell_id=c.cell_id AND a.facility_id=c.facility_id AND a.account_id=c.account_id "+
   "WHERE a.cell_id=? AND a.facility_id=? AND a.patient_ref=? AND c.status<>'REVERSED'",Long.class,f.cell,f.fac,patient)),"nothing is left to pay");
 }
 @Test void aWrongWardIsChargedOnceAtTheRightWardsPrice(){
  ready();var w=new Ward().mapBedDay("MED");var f=w.f;UUID patient=UUID.randomUUID(),enc=UUID.randomUUID();Instant in=w.now.minus(Duration.ofHours(49));
  UUID wrong=w.admit(patient,enc,"SURG",in,null,null);w.folios.censusAccrue(f.c(w.biller));int days=items(w,"BED_DAY",patient).size();
  again(w,wrong,patient,enc,"SURG",in,w.now,"ASSIGNED_IN_ERROR");UUID right=w.admit(patient,enc,"MED",in,null,null);
  w.folios.censusAccrue(f.c(w.biller));w.folios.censusAccrue(f.c(w.biller));
  List<String> once=new ArrayList<>(Collections.nCopies(days,"MED LIVE"));once.addAll(Collections.nCopies(days,"SURG REMOVED"));
  assertEquals(once,items(w,"BED_DAY",patient),"each day once, at the ward of the right bed");
  // The second bed was an error too: a third reference, never a day charged twice.
  again(w,right,patient,enc,"MED",in,w.now,"ASSIGNED_IN_ERROR");w.admit(patient,enc,"MED",in,null,null);w.folios.censusAccrue(f.c(w.biller));w.folios.censusAccrue(f.c(w.biller));
  assertEquals(days,items(w,"BED_DAY",patient).stream().filter(x->x.endsWith("LIVE")).count());
 }
 @Test void theRightBedRecordedAfterTheCountTakesOverThatDay(){
  ready();var w=new Ward().mapBedDay("MED");var f=w.f;UUID patient=UUID.randomUUID(),enc=UUID.randomUUID();
  // The count is at the hour of the setting: yesterday's, whatever the time this test runs.
  int hour=f.core.scoped(w.reader,()->(int)FolioService.numberSetting(f.core,w.reader,"bed_day_census_hour"));
  Instant count=w.now.atZone(ZONE).toLocalDate().minusDays(1).atTime(hour,0).atZone(ZONE).toInstant();
  w.admit(patient,enc,"SURG",count.minusSeconds(600),count.plusSeconds(600),"ASSIGNED_IN_ERROR");
  // Billing had counted the day before the ward said that it was an error.
  w.capture.record(f.cell,f.fac,new ChargeCaptureService.Item("BED_DAY",BedDays.ref(patient,LocalDate.ofInstant(count,ZONE)),"SURG","Bed day",patient,enc,java.math.BigDecimal.ONE,count));
  w.admit(patient,enc,"MED",count.plusSeconds(600),count.plusSeconds(3000),"DISCHARGED");
  w.folios.censusAccrue(f.c(w.biller));w.folios.censusAccrue(f.c(w.biller));
  assertEquals(List.of("MED LIVE","SURG REMOVED"),items(w,"BED_DAY",patient));
 }
 @Test void aPaidBedDayOfACancelledAdmissionIsListedForCorrection(){
  ready();var w=new Ward().mapBedDay("MED");var f=w.f;UUID patient=UUID.randomUUID(),enc=UUID.randomUUID();Instant in=w.now.minus(Duration.ofHours(25));
  UUID stay=w.admit(patient,enc,"MED",in,null,null);w.folios.censusAccrue(f.c(w.biller));
  UUID account=UUID.fromString(w.debtRow("INPATIENTS",patient).get("accountId").toString());
  UUID invoice=UUID.fromString(String.valueOf(((Map<?,?>)w.folios.interimBill(f.c(w.biller),account).get("invoice")).get("invoiceId")));
  f.billing.issueInvoice(f.c(f.actor("m19:issue")),invoice,f.m());f.openShift(f.cashierA,0);
  long due=((Number)f.invoice(invoice).get("patientDueMinor")).longValue();f.pay(f.cashierA,invoice,"CASH",due,"bed-1","receivedMinor",due);
  again(w,stay,patient,enc,"MED",in,w.now,"ASSIGNED_IN_ERROR");w.folios.censusAccrue(f.c(w.biller));
  assertTrue(items(w,"BED_DAY",patient).stream().allMatch("MED TO_CORRECT"::equals));
  assertEquals(items(w,"BED_DAY",patient).size(),((Number)new CancelledServices(f.core,f.billing).toCorrect(w.reader,0,50).get("total")).intValue());assertEquals(due,((Number)f.invoice(invoice).get("paidMinor")).longValue(),"no money moves by itself");
 }

 @Test void aStayAssignedInErrorIsNeverChargedAndBedAccrualNeedsAnAdmission(){
  ready();var w=new Ward().mapBedDay("MED");var f=w.f;
  UUID patient=UUID.randomUUID();
  w.admit(patient,UUID.randomUUID(),"MED",w.now.minus(Duration.ofDays(3)),w.now.minus(Duration.ofDays(1)),"ASSIGNED_IN_ERROR");
  w.folios.censusAccrue(f.c(w.biller));
  assertEquals(0,w.count("BED_DAY",patient));
  UUID acct=f.id(f.billing.openAccount(f.c(f.clerk),f.m("patientRef",UUID.randomUUID().toString(),"currency","XTS")),"accountId");
  code("patient_not_admitted",()->w.folios.bedAccrual(f.c(w.biller),acct,Map.of("quantity",1)));
  code("capability_denied",()->w.folios.censusAccrue(f.c(w.reader)));
 }

 @Test void aDepositNeedsTheDepositsAccountAndAnOpenDrawerAndCountsInIt(){
  ready();var w=new Ward().mapBedDay("MED");var f=w.f;
  UUID patient=UUID.randomUUID();
  w.admit(patient,UUID.randomUUID(),"MED",w.now.minus(Duration.ofDays(2)),null,null);
  w.folios.censusAccrue(f.c(w.biller));
  UUID acct=UUID.fromString(w.debtRow("ALL",patient).get("accountId").toString());
  code("posting_account_not_configured:PATIENT_DEPOSITS",()->w.folios.collectDeposit(f.c(w.cashierA),acct,f.m("amountMinor",300,"tenderCode","CASH")));
  f.cfg("ledger-accounts",f.m("code","A_DEP","name","Test deposits","accountType","LIABILITY","normalSide","CREDIT"));
  f.cfg("system-accounts",f.m("role","PATIENT_DEPOSITS","accountCode","A_DEP"));
  code("open_shift_required",()->w.folios.collectDeposit(f.c(w.cashierA),acct,f.m("amountMinor",300,"tenderCode","CASH")));
  f.openShift(w.cashierA,0);
  var cmd=f.c(w.cashierA);
  var dep=w.folios.collectDeposit(cmd,acct,f.m("amountMinor",300,"tenderCode","CASH","note","Test"));
  assertEquals(dep,w.folios.collectDeposit(cmd,acct,f.m("amountMinor",300,"tenderCode","CASH","note","Test")),"a retry with the same key records one deposit");
  code("invalid_externalRef",()->w.folios.collectDeposit(f.c(w.cashierA),acct,f.m("amountMinor",300,"tenderCode","BANK")));
  code("deposit_tender_needs_gateway",()->w.folios.collectDeposit(f.c(w.cashierA),acct,f.m("amountMinor",300,"tenderCode","CARDX")));
  var row=w.debtRow("ALL",patient);
  assertEquals(300L,((Number)row.get("depositsHeldMinor")).longValue());
  assertEquals(Math.max(0,((Number)row.get("outstandingDebtMinor")).longValue()-300),((Number)row.get("netPayableMinor")).longValue());
  assertEquals(1,((List<?>)w.folios.folio(w.reader,acct).get("deposits")).size());
 }

 @Test void theInterimBillPostsAndDraftsButNeverIssues(){
  ready();var w=new Ward().mapBedDay("MED");var f=w.f;
  UUID patient=UUID.randomUUID();
  w.admit(patient,UUID.randomUUID(),"MED",w.now.minus(Duration.ofDays(2)),null,null);
  w.folios.censusAccrue(f.c(w.biller));
  UUID acct=UUID.fromString(w.debtRow("ALL",patient).get("accountId").toString());
  var r=w.folios.interimBill(f.c(w.biller),acct);
  assertEquals("DRAFT",((Map<?,?>)r.get("invoice")).get("status"));
  code("draft_invoice_exists",()->w.folios.interimBill(f.c(w.biller),acct));
  assertEquals(0L,((Number)w.debtRow("ALL",patient).get("unbilledWipMinor")).longValue(),"the drafted charges left the work in progress");
 }

 @Test void eachHospitalSeesOnlyItsOwnFolios(){
  ready();var a=new Ward().mapBedDay("MED");var b=new Ward();
  UUID patient=UUID.randomUUID();
  a.admit(patient,UUID.randomUUID(),"MED",a.now.minus(Duration.ofDays(2)),null,null);
  a.folios.censusAccrue(a.f.c(a.biller));
  assertNull(b.debtRow("ALL",patient));
  assertEquals(0L,((Number)b.folios.patientDebt(b.reader,"INPATIENTS",0,50).get("total")).longValue());
 }

 /** What is recorded while a charge is switched off is not charged when the hospital switches it on later: the mark of that source moves on. */
 @Test void dosesAndRoundsRecordedWhileTheyAreFreeAreNeverChargedLater()throws Exception{
  ready();var w=new Ward();var f=w.f;
  var s=new ChargeCaptureWorker.Settings(f.cell,UUID.randomUUID(),f.fac,Instant.now().minus(Duration.ofDays(20)),"","","","");
  var worker=new FolioCaptureWorker(f.core,w.capture,w.folios,null,null,null,null);
  assertEquals(s.from(),worker.since(s,FolioCaptureWorker.DOSES),"never read yet: from the day billing began");
  Instant before=Instant.now().minusSeconds(60);
  worker.doses(s,false);worker.clinical(s,FolioCaptureWorker.ROUNDS,FolioCaptureWorker.ROUND_SQL,new String[0]);
  assertTrue(worker.since(s,FolioCaptureWorker.DOSES).isAfter(before));assertTrue(worker.since(s,FolioCaptureWorker.ROUNDS).isAfter(before));
 }

 @Test void theDebtListSaysTheWholeDebtAndHowManyOwe(){
  ready();var w=new Ward();var f=w.f;
  UUID drafted=f.account(),posted=f.account();f.account();
  f.postedCharge(drafted,"CC2",1);f.billing.draftInvoice(f.c(f.clerk),drafted);f.postedCharge(posted,"CC2",2);f.issuedInvoice();
  var all=w.folios.patientDebt(w.reader,"ALL",0,200);var s=(Map<?,?>)w.folios.patientDebt(w.reader,"ALL",0,1).get("summary");
  @SuppressWarnings("unchecked") var rows=(List<Map<String,Object>>)all.get("items");
  assertEquals(rows.stream().mapToLong(x->((Number)x.get("outstandingDebtMinor")).longValue()).sum(),((Number)s.get("totalOutstandingMinor")).longValue());
  assertEquals(3700L,((Number)s.get("totalOutstandingMinor")).longValue());assertEquals(500L,((Number)s.get("totalDraftedMinor")).longValue());
  assertEquals(3L,((Number)s.get("owingCount")).longValue(),"an account that owes nothing is not counted");
  var past=w.folios.patientDebt(w.reader,"ALL",5000,50);assertEquals(List.of(),past.get("items"));
  assertEquals(all.get("total"),past.get("total"),"past the end the count and the summary stay");assertEquals(s,past.get("summary"));
 }
}
