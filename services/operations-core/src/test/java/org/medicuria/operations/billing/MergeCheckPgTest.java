package org.medicuria.operations.billing;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** What billing answers before a patient record is closed by a merge, on real PostgreSQL: counts only, for one narrow right. Synthetic fixtures only. */
final class MergeCheckPgTest {
 private final BillingPgTest host=new BillingPgTest();
 @Test void openBillsAndUnusedDepositsAreCountedWithoutAnyAmount(){
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  var f=host.new Fx(false).configured();var api=new MergeCheckApi(null,f.core);
  UUID patient=UUID.randomUUID(),account=f.id(f.billing.openAccount(f.c(f.clerk),f.m("patientRef",patient.toString(),"currency","XTS")),"accountId");
  var decider=f.actor(MergeCheckApi.RIGHT);
  assertEquals(Map.of("OPEN_BILL",0L,"DEPOSIT",0L),api.counts(decider,patient),"an account with nothing on it holds nothing");
  f.postedCharge(account,"CC1",2);assertEquals(1L,api.counts(decider,patient).get("OPEN_BILL"),"a service waiting for its bill");
  UUID bill=f.id(f.billing.draftInvoice(f.c(f.clerk),account),"invoiceId");f.billing.issueInvoice(f.c(f.issuer),bill,f.m());
  assertEquals(1L,api.counts(decider,patient).get("OPEN_BILL"));
  f.cfg("ledger-accounts",f.m("code","A_DEP","name","Test deposits","accountType","LIABILITY","normalSide","CREDIT"));f.cfg("system-accounts",f.m("role","PATIENT_DEPOSITS","accountCode","A_DEP"));
  var folios=new FolioService(f.core,f.billing,new ChargeCaptureService(f.core,f.billing),(c,x)->Optional.of(ZoneOffset.UTC),()->Instant.now().minus(Duration.ofDays(30)),Clock.systemUTC());
  f.openShift(f.cashierA,0);folios.collectDeposit(f.c(f.cashierA),account,f.m("amountMinor",300,"tenderCode","CASH"));
  assertEquals(1L,api.counts(decider,patient).get("DEPOSIT"));
  f.pay(f.cashierA,bill,"CASH",2200,"k1","receivedMinor",2200);
  assertEquals(Map.of("OPEN_BILL",0L,"DEPOSIT",1L),api.counts(decider,patient),"a paid bill is no longer open");
  assertEquals("capability_denied",assertThrows(RuntimeException.class,()->api.counts(f.clerk,patient)).getMessage());
 }
}
