package org.medicuria.operations.billing;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** One charge for each prescription line, from the signed prescription to the hand-over (V1335), on real PostgreSQL. Synthetic fixtures from {@link BillingPgTest.Fx}. */
final class PrescriptionChargesPgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}

 /** One hospital that sells MED-1 and the substitute MED-2 at the price of CC1, and one line of two units. */
 private final class Rx {
  final BillingPgTest.Fx f=host.new Fx(false).configured();
  final ChargeCaptureService capture=new ChargeCaptureService(f.core,f.billing);
  final PrescriptionCharges charges=new PrescriptionCharges(f.core,new CancelledServices(f.core,f.billing));
  final UUID line=UUID.randomUUID(),patient=UUID.randomUUID(),dispense=UUID.randomUUID();
  final Instant signed=Instant.now().minusSeconds(600);
  Rx(){for(String p:List.of("MED-1","MED-2"))f.cfg("service-tariffs",f.m("sourceKind","DISPENSE","sourceCode",p,"chargeCode","CC1"));}
  boolean settle(boolean ended,PrescriptionCharges.Supply... supplies){
   return charges.settle(f.cell,f.fac,new PrescriptionCharges.Line(line,patient,"MED-1",BigDecimal.valueOf(2),ended,false,signed,Instant.now(),List.of(supplies)),true);}
  PrescriptionCharges.Supply supply(String product,int quantity,boolean live){return new PrescriptionCharges.Supply(dispense,product,BigDecimal.valueOf(quantity),live);}
  void price(){while(capture.price(f.cell,f.fac,10)>0){}}
  long items(){return host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_billable_items WHERE facility_id=? AND prescription_ref=?",Long.class,f.fac,line);}
  /** Units of one medicine the patient owes now. */
  int owed(String product){return host.admin().queryForObject("SELECT COALESCE(sum(CASE WHEN cancel_outcome IS NULL THEN quantity ELSE COALESCE(quantity-corrected_quantity,0) END),0)::int "+
   "FROM medicuria_operations.m19_billable_items WHERE facility_id=? AND prescription_ref=? AND source_code=?",Integer.class,f.fac,line,product);}
 }

 @Test void theSignedPrescriptionIsChargedOnceAndTheHandOverNeverAgain(){
  ready();var r=new Rx();
  assertTrue(r.settle(false));assertFalse(r.settle(false),"a second reading charges nothing");
  r.price();
  assertFalse(r.settle(false,r.supply("MED-1",2,true)),"prepared");
  assertFalse(r.settle(true,r.supply("MED-1",2,true)),"handed over");
  assertEquals(1,r.items());assertEquals(2,r.owed("MED-1"));
  assertEquals(Set.of(r.line),r.charges.chargedByPrescription(r.f.cell,r.f.fac,List.of(r.line)));
 }
 @Test void aLinePreparedBeforeTheSettingStaysBilledByItsSupply(){
  ready();var r=new Rx();
  assertFalse(r.charges.settle(r.f.cell,r.f.fac,new PrescriptionCharges.Line(r.line,r.patient,"MED-1",BigDecimal.TWO,false,false,r.signed,Instant.now(),List.of()),false));
  assertEquals(0,r.items());
 }
 @Test void aSubstituteAndASmallerQuantityCorrectTheUnpaidCharge(){
  ready();var swapped=new Rx();swapped.settle(false);swapped.price();
  assertTrue(swapped.settle(true,swapped.supply("MED-2",2,true)));swapped.price();
  assertEquals(0,swapped.owed("MED-1"));assertEquals(2,swapped.owed("MED-2"));
  var less=new Rx();less.settle(false);less.price();
  assertTrue(less.settle(true,less.supply("MED-1",1,true)));less.price();
  assertEquals(1,less.owed("MED-1"));less.f.balancedLedger();
 }
 @Test void aMedicineNotSuppliedLeavesTheBill(){
  ready();var r=new Rx();r.settle(false);r.price();
  assertTrue(r.settle(true));assertEquals(0,r.owed("MED-1"));r.f.balancedLedger();
 }
}
