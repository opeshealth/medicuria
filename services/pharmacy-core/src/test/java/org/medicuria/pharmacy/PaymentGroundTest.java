package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.medicuria.pharmacy.MedicinePayments.Answer;

/** Payment before the medicine: what each answer of billing and of the medication service means at the counter. No database. */
class PaymentGroundTest {
 private static final UUID PATIENT=UUID.randomUUID(),ORDER=UUID.randomUUID();
 /** Billing is up and refused the question. */
 private static final Answer REFUSED=new Answer(Map.of(),Set.of(),false);
 private static DispenseService.PaymentGround ground(Answer answer){return DispenseService.paymentGround(true,false,answer,PATIENT,List.of(ORDER));}
 private static Answer said(String state,boolean laterKnown){return new Answer(Map.of(ORDER,state),Set.of(),laterKnown);}

 @Test void onlyBillingThatIsDownLetsAnUnpaidMedicineGo(){
  assertEquals("NOT_ANSWERED",ground(null).basis());
  assertEquals("payment_price_missing",ground(REFUSED.with(PATIENT,false)).refusal(),"refused, and not an emergency");
  assertEquals("payment_required",ground(said("NOT_PAID",true)).refusal());
  assertEquals("payment_required",ground(said("NOT_PAID",false).with(PATIENT,false)).refusal());
 }
 @Test void anAdmittedPatientOrAnEmergencyNeverWaits(){
  assertEquals("PAYS_LATER",ground(REFUSED.with(PATIENT,true)).basis());
  assertEquals("PAYS_LATER",ground(said("NOT_PAID",false).with(PATIENT,true)).basis());
  assertEquals("PAYS_LATER",DispenseService.paymentGround(true,true,null,PATIENT,List.of(ORDER)).basis());
 }
 @Test void whenNobodyCanSayItCareGoesOnAndIsRecorded(){
  assertEquals("NOT_ANSWERED",ground(REFUSED.with(PATIENT,null)).basis());
  assertEquals("NOT_ANSWERED",ground(said("NOT_PAID",false).with(PATIENT,null)).basis());
 }
 @Test void aPaidMedicineIsSettledWhateverElseIsUnknown(){
  assertEquals("SETTLED",ground(said("PAID",false)).basis());
 }
}
