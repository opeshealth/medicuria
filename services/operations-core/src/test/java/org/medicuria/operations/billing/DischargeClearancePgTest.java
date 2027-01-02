package org.medicuria.operations.billing;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;
import static org.junit.jupiter.api.Assertions.*;

/** V1325 on real PostgreSQL: what billing answers before an inpatient's bed is freed, and the release by hospital management. Synthetic fixtures only. */
final class DischargeClearancePgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void code(String expected,org.junit.jupiter.api.function.Executable e){assertEquals(expected,assertThrows(RuntimeException.class,e).getMessage());}

 /** One admitted patient with an account; nothing owed yet. */
 private final class Stay {
  final BillingPgTest.Fx f=host.new Fx(false).configured();
  final DischargeClearance discharges=new DischargeClearance(f.core,f.billing.clearance);
  final Instant now=Instant.now();
  final FolioService folios=new FolioService(f.core,f.billing,new ChargeCaptureService(f.core,f.billing),(c,x)->Optional.of(ZoneOffset.UTC),()->now.minus(Duration.ofDays(1)),Clock.fixed(now,ZoneOffset.UTC));
  final UUID patient=UUID.randomUUID(),encounter=UUID.randomUUID(),account=f.id(f.billing.openAccount(f.c(f.clerk),f.m("patientRef",patient.toString(),"currency","XTS")),"accountId");
  final OperationWorkflow.Actor ward=f.actor("m19:clearance_read"),reader=f.actor("m19:read"),director=f.actor("m19:closings_read");
  UUID invoice;
  Stay(){
   folios.copyStay(f.cell,f.fac,new FolioService.StayCopy(UUID.randomUUID(),patient,encounter,"MED","Medicine","B1",null,null,now.minus(Duration.ofDays(3)),null,null));
   holds(director,"JOB_HOSPITAL_DIRECTOR");
  }
  void holds(OperationWorkflow.Actor a,String job){
   host.admin().update("INSERT INTO medicuria_operations.staff_job_holders(cell_id,facility_id,actor_id,profile_code,source_ref,ends_at) VALUES(?,?,?,?,'job-assignment',now()+interval '1 day')",f.cell,f.fac,a.actor(),job);
  }
  Stay billed(){f.postedCharge(account,"CC1",2);invoice=f.id(f.billing.draftInvoice(f.c(f.clerk),account),"invoiceId");f.billing.issueInvoice(f.c(f.issuer),invoice,f.m());return this;}
  void is(String state,boolean cleared){
   var x=discharges.encounter(ward,encounter,patient);
   assertEquals(state,x.get("state"));assertEquals(cleared,x.get("cleared"));
   assertEquals(Set.of("encounterRef","state","cleared","decisionRef"),x.keySet(),"no amount and no name for the ward service");
   var row=card();assertEquals(state,row.get("dischargeState"),"the cashier's card says the same");assertEquals(cleared,row.get("dischargeCleared"));
  }
  @SuppressWarnings("unchecked") Map<String,Object> card(){
   return ((List<Map<String,Object>>)folios.patientDebt(reader,"INPATIENTS",0,200).get("items")).stream().filter(x->patient.toString().equals(String.valueOf(x.get("patientRef")))).findFirst().orElseThrow();
  }
  List<?> waiting(OperationWorkflow.Actor a){return (List<?>)discharges.waiting(a).get("items");}
  Map<String,Object> body(String reason){return f.m("patientRef",patient.toString(),"reason",reason);}
 }
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}

 @Test void theBedIsFreeOnceTheWholeBillIsPaid(){
  ready();var s=new Stay();var f=s.f;
  s.is("NO_CHARGE",true);
  s.billed();s.is("UNPAID",false);
  f.openShift(f.cashierA,0);
  f.pay(f.cashierA,s.invoice,"CASH",1200,"k1","receivedMinor",1200);s.is("PARTIAL",false);
  f.pay(f.cashierA,s.invoice,"CASH",1000,"k2","receivedMinor",1000);s.is("PAID",true);
  f.postedCharge(s.account,"CC2",1);s.is("PARTIAL",false); // a service added later is owed too
  code("capability_denied",()->s.discharges.encounter(s.reader,s.encounter,s.patient));
 }
 @Test void managementReleasesAPatientWhoCannotPayAndTheDebtStays(){
  ready();var s=new Stay().billed();var f=s.f;
  code("discharge_release_not_allowed",()->s.discharges.release(f.c(f.cashierA),s.encounter,s.body("cannot pay")));
  code("invalid_reason",()->s.discharges.release(f.c(s.director),s.encounter,s.body("x")));
  assertEquals(Boolean.TRUE,s.discharges.waiting(s.director).get("mayRelease"));assertEquals(1,s.waiting(s.director).size());
  assertEquals(Boolean.FALSE,s.discharges.waiting(s.reader).get("mayRelease"));
  code("capability_denied",()->s.discharges.waiting(f.actor("m19:closings_read")));
  Object owed=s.card().get("outstandingDebtMinor");
  Cmd c=f.c(s.director);var first=s.discharges.release(c,s.encounter,s.body("family without means"));
  assertEquals(String.valueOf(first.get("releaseId")),String.valueOf(s.discharges.release(c,s.encounter,s.body("family without means")).get("releaseId")),"a retry releases once");
  assertEquals(1,f.count("m19_discharge_releases"));
  s.is("RELEASED",true);assertEquals(owed,s.card().get("outstandingDebtMinor"));assertTrue(s.waiting(s.director).isEmpty());
  code("discharge_already_cleared",()->s.discharges.release(f.c(s.director),s.encounter,s.body("again")));
  assertThrows(Exception.class,()->host.admin().update("DELETE FROM medicuria_operations.m19_discharge_releases WHERE facility_id=?",f.fac));
 }
 /** Standing in for the director gives the release only with that decision, and only while the hospital lets its director release. The row says it was a stand-in. */
 @Test void aStandInReleasesOnlyWithThatDecisionAndOnlyWhereTheDirectorMay(){
  ready();var s=new Stay().billed();var f=s.f;
  var prices=f.actor("m19:read","m19:refund_approve");var release=f.actor("m19:read");
  s.holds(prices,"JOB_STAND_IN_PRICES_REFUNDS");s.holds(release,"JOB_STAND_IN_RELEASE_UNPAID");
  assertEquals(Boolean.FALSE,s.discharges.waiting(prices).get("mayRelease"));
  code("discharge_release_not_allowed",()->s.discharges.release(f.c(prices),s.encounter,s.body("cannot pay")));
  String jobs="INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M19','discharge_release_jobs',?::jsonb,?)";
  host.admin().update(jobs,f.cell,f.fac,"[{\"code\":\"JOB_FINANCE_MANAGER\",\"en\":\"Finance manager\",\"fr\":\"Responsable financier\"}]",UUID.randomUUID());
  code("discharge_release_not_allowed",()->s.discharges.release(f.c(release),s.encounter,s.body("cannot pay")));
  host.admin().update("UPDATE medicuria_operations.facility_settings SET value='[{\"code\":\"JOB_HOSPITAL_DIRECTOR\",\"en\":\"Hospital director\",\"fr\":\"Directeur\"}]'::jsonb,version=version+1 WHERE cell_id=? AND facility_id=? AND setting_key='discharge_release_jobs'",f.cell,f.fac);
  assertEquals("RELEASED",s.discharges.release(f.c(release),s.encounter,s.body("family without means")).get("state"));
  assertEquals("JOB_STAND_IN_RELEASE_UNPAID",host.admin().queryForObject("SELECT released_job FROM medicuria_operations.m19_discharge_releases WHERE facility_id=?",String.class,f.fac));
 }
 @Test void theHospitalChoosesTheJobsAndWhetherAnUncheckedTransferCounts(){
  ready();var s=new Stay().billed();var f=s.f;
  host.admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M19','discharge_release_jobs',?::jsonb,?)",
   f.cell,f.fac,"[{\"code\":\"JOB_FINANCE_MANAGER\",\"en\":\"Finance manager\",\"fr\":\"Responsable financier\"}]",UUID.randomUUID());
  code("discharge_release_not_allowed",()->s.discharges.release(f.c(s.director),s.encounter,s.body("cannot pay")));
  f.openShift(f.cashierA,0);
  f.pay(f.cashierA,s.invoice,"BANK",2200,"b1","externalRef","TRANSFER-000001");
  s.is("UNVERIFIED_ELECTRONIC",true);
  f.setting("discharge_accepts_unverified_transfer",0);
  s.is("UNVERIFIED_ELECTRONIC",false);
 }
 @Test void aServiceWithoutAPriceIsNeverNothingOwed(){
  ready();var s=new Stay();var f=s.f;s.is("NO_CHARGE",true);
  // The census runs with the question: one bed day at least, and this ward has no tariff.
  var asked=s.folios.dischargeAnswer(s.ward,s.encounter,s.patient);
  assertEquals("CHARGES_TO_BE_PRICED",asked.get("state"));assertEquals(false,asked.get("cleared")); // the discharge waits for the cashier, who sets the price
  s.is("CHARGES_TO_BE_PRICED",false);assertEquals(1,s.waiting(s.director).size());
  code("capability_denied",()->s.folios.dischargeAnswer(s.reader,s.encounter,s.patient));
  f.setting("discharge_waits_for_unpriced_services",0);
  s.is("CHARGES_TO_BE_PRICED",true); // still said, no longer waited for
  assertEquals(Boolean.TRUE,((Map<?,?>)s.waiting(s.director).getFirst()).get("cleared"),"the cashier still sees the missing price");
 }
 /** The minimum day of a stay shorter than one census is on the bill when the ward asks, not after the patient has left. */
 @Test void aStayShorterThanOneCensusOwesItsDayBeforeThePatientLeaves(){
  ready();var s=new Stay();var f=s.f;UUID patient=UUID.randomUUID(),encounter=UUID.randomUUID();
  s.folios.copyStay(f.cell,f.fac,new FolioService.StayCopy(UUID.randomUUID(),patient,encounter,"MED","Medicine","B2",null,null,s.now,null,null));
  assertEquals("CHARGES_TO_BE_PRICED",s.folios.dischargeAnswer(s.ward,encounter,patient).get("state"));
 }
 @Test void atNightTheWardMayReleaseAnUnpaidPatient(){
  ready();var s=new Stay().billed();var f=s.f;int hour=s.now.atZone(ZoneOffset.UTC).getHour();
  f.setting("discharge_night_release_from_hour",hour);f.setting("discharge_night_release_until_hour",(hour+1)%24);
  assertEquals(Boolean.TRUE,s.folios.dischargeAnswer(s.ward,s.encounter,s.patient).get("wardMayRelease"));
  f.setting("discharge_night_release_until_hour",hour); // the same hour: switched off
  assertFalse(s.folios.dischargeAnswer(s.ward,s.encounter,s.patient).containsKey("wardMayRelease"));
  assertTrue(FolioService.night(23,20,7)&&FolioService.night(6,20,7)&&!FolioService.night(7,20,7)&&!FolioService.night(12,20,7)&&FolioService.night(2,1,5)&&!FolioService.night(5,1,5));
 }
 @Test void theSwitchOffMakesAnUnpaidPatientWaitAtNightAsByDay(){
  ready();var s=new Stay().billed();var f=s.f;int hour=s.now.atZone(ZoneOffset.UTC).getHour();
  f.setting("discharge_night_release_from_hour",hour);f.setting("discharge_night_release_until_hour",(hour+1)%24);
  assertEquals(Map.of("hour",hour,"fromHour",hour,"untilHour",(hour+1)%24),s.folios.dischargeAnswer(s.ward,s.encounter,s.patient).get("night"));
  f.setting("discharge_night_release",0);
  var off=s.folios.dischargeAnswer(s.ward,s.encounter,s.patient);
  assertFalse(off.containsKey("wardMayRelease"));assertFalse(off.containsKey("night"));assertEquals(false,off.get("cleared"));
 }
 /** The ward's release as the capture worker copies it, with billing's own answer of that night. */
 private static DischargeClearance.NightRelease leaves(Stay s,Instant at){
  int hour=s.now.atZone(ZoneOffset.UTC).getHour();s.f.setting("discharge_night_release_from_hour",hour);s.f.setting("discharge_night_release_until_hour",(hour+1)%24);
  var told=s.folios.dischargeAnswer(s.ward,s.encounter,s.patient);
  assertEquals(told.get("decisionRef"),s.folios.dischargeAnswer(s.ward,s.encounter,s.patient).get("decisionRef"),"nothing changed: the same answer is named");
  return new DischargeClearance.NightRelease(UUID.randomUUID(),s.encounter,s.patient,at,UUID.randomUUID(),"no money until Monday",(String)told.get("state"),(String)told.get("decisionRef"));
 }
 private static List<?> left(Map<String,Object> read){return (List<?>)read.get("left");}
 @Test void financeSeesWhoLeftUnpaidAtNightUntilTheDebtIsPaid(){
  ready();var s=new Stay().billed();var f=s.f;var n=leaves(s,s.now);
  host.admin().update("UPDATE medicuria_operations.m19_inpatient_stays SET released_at=now(),release_reason='DISCHARGED' WHERE cell_id=? AND facility_id=? AND encounter_ref=?",f.cell,f.fac,s.encounter);
  s.discharges.copyNightRelease(f.cell,f.fac,n);s.discharges.copyNightRelease(f.cell,f.fac,n);
  f.openShift(f.cashierA,0);f.pay(f.cashierA,s.invoice,"CASH",700,"night1","receivedMinor",700);
  var read=left(s.discharges.waiting(s.reader));assertEquals(1,read.size(),"copied twice, listed once");
  var row=(Map<?,?>)read.getFirst();
  assertEquals("NIGHT_RELEASE",row.get("ground"));assertEquals(2200L,row.get("owedAtLeavingMinor"));assertEquals(1500L,row.get("owedMinor"));assertEquals("MED",row.get("wardCode"));
  assertEquals(n.by().toString(),row.get("allowedBy"));assertEquals("no money until Monday",row.get("reason"));assertEquals(n.at().truncatedTo(java.time.temporal.ChronoUnit.MILLIS),Instant.parse((String)row.get("leftAt")).truncatedTo(java.time.temporal.ChronoUnit.MILLIS));
  code("capability_denied",()->s.discharges.waiting(f.actor("m19:closings_read")));
  code("capability_denied",()->s.discharges.waiting(f.actor("m19:clearance_read"),s.folios.hospitalDays(f.actor("m19:clearance_read"),"2026-12-01","2026-12-31")));
  String day=s.now.atZone(ZoneOffset.UTC).toLocalDate().toString(),before=s.now.atZone(ZoneOffset.UTC).toLocalDate().minusDays(1).toString();
  f.setting("finance_lists_night_releases",0);assertEquals(List.of(),left(s.discharges.waiting(s.reader)));f.setting("finance_lists_night_releases",1);
  f.pay(f.cashierA,s.invoice,"CASH",1500,"night2","receivedMinor",1500);
  assertEquals("CHARGES_TO_BE_PRICED",((Map<?,?>)left(s.discharges.waiting(s.reader)).getFirst()).get("state"),"the bed day still has no price: never nothing owed");
  host.admin().update("UPDATE medicuria_operations.m19_billable_items SET reason='zero_value_charge' WHERE cell_id=? AND facility_id=? AND patient_ref=? AND status='UNPRICED'",f.cell,f.fac,s.patient);
  assertEquals(List.of(),left(s.discharges.waiting(s.reader)),"paid, and the bed day is free: the line goes");
  var past=(Map<?,?>)left(s.discharges.waiting(s.reader,s.folios.hospitalDays(s.reader,day,day))).getFirst();
  assertEquals(0L,past.get("owedMinor"));assertEquals(2200L,past.get("owedAtLeavingMinor"),"still readable by date");
  assertEquals(List.of(),left(s.discharges.waiting(s.reader,s.folios.hospitalDays(s.reader,before,before))));
  code("invalid_date",()->s.discharges.waiting(s.reader,s.folios.hospitalDays(s.reader,day,before)));code("invalid_date",()->s.discharges.waiting(s.reader,s.folios.hospitalDays(s.reader,"yesterday",null)));
  assertThrows(Exception.class,()->host.admin().update("DELETE FROM medicuria_operations.m19_night_releases WHERE facility_id=?",f.fac));
 }
 @Test void aServiceOfAnotherVisitNeverHoldsTheBed(){
  ready();var s=new Stay();s.f.setting("discharge_waits_for_unpriced_services",1);var capture=new ChargeCaptureService(s.f.core,s.f.billing);
  capture.record(s.f.cell,s.f.fac,new ChargeCaptureService.Item("LAB_TEST",UUID.randomUUID(),"NOPRICE","Synthetic test",s.patient,UUID.randomUUID(),java.math.BigDecimal.ONE,s.now));
  capture.record(s.f.cell,s.f.fac,new ChargeCaptureService.Item("LAB_TEST",UUID.randomUUID(),"NOPRICE","Synthetic test",s.patient,null,java.math.BigDecimal.ONE,s.now.minus(Duration.ofDays(10))));
  s.is("NO_CHARGE",true);
  capture.record(s.f.cell,s.f.fac,new ChargeCaptureService.Item("LAB_TEST",UUID.randomUUID(),"NOPRICE","Synthetic test",s.patient,null,java.math.BigDecimal.ONE,s.now));
  s.is("CHARGES_TO_BE_PRICED",false);
 }
 @Test void aPatientWhoLeftWithoutTellingAnyoneAndStillOwesIsShownToFinance(){
  ready();var s=new Stay().billed();var f=s.f;
  assertEquals(List.of(),s.discharges.waiting(s.director).get("left"));
  host.admin().update("UPDATE medicuria_operations.m19_inpatient_stays SET released_at=now(),release_reason='ABSCONDED' WHERE cell_id=? AND facility_id=? AND encounter_ref=?",f.cell,f.fac,s.encounter);
  var read=s.discharges.waiting(s.director);
  assertEquals(List.of(),read.get("items"),"the bed is free: nobody waits");
  var left=(Map<?,?>)((List<?>)read.get("left")).getFirst();
  assertEquals(s.patient.toString(),left.get("patientRef"));assertEquals(2200L,left.get("owedMinor"));assertNotNull(left.get("leftAt"));
  f.openShift(f.cashierA,0);f.pay(f.cashierA,s.invoice,"CASH",2200,"left1","receivedMinor",2200);
  assertEquals(List.of(),s.discharges.waiting(s.director).get("left"),"paid later: no longer listed");
 }
 @Test void aSignedDischargeIsShownToTheCashierUntilItIsWithdrawn(){
  ready();var s=new Stay().billed();var f=s.f;
  assertNull(s.card().get("dischargeSignedAt"));
  s.discharges.markSigned(f.cell,f.fac,Map.of(s.encounter,s.now));assertNotNull(s.card().get("dischargeSignedAt"));
  s.discharges.markSigned(f.cell,f.fac,Map.of());assertNull(s.card().get("dischargeSignedAt"));
 }
}
