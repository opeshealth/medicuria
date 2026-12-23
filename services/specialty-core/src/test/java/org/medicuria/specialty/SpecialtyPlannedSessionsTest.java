package org.medicuria.specialty;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.specialty.SpecialtyPlannedSessions.*;

/** Why a clinic session may start before it is paid. */
class SpecialtyPlannedSessionsTest{
 private static Answer says(String state,boolean later){return new Answer(true,state,later,true);}
 @Test void anUnpaidSessionWaitsAndAPaidOneGoesOn(){
  assertEquals("payment_required",ground(says("NOT_PAID",false),null).refusal());
  assertEquals("payment_required",ground(says("PART_PAID",false),null).refusal());
  for(String s:List.of("PAID","INSURED","EXEMPT"))assertEquals("SETTLED",ground(says(s,false),null).basis());
  assertEquals("payment_price_missing",ground(says("NO_PRICE",false),null).refusal());
  assertEquals("payment_price_missing",ground(says(null,false),null).refusal(),"not on the bill yet");
  assertEquals("OVERRIDE",ground(says("NOT_PAID",false),"no money today").basis());
 }
 @Test void anAdmittedOrEmergencyPatientASilentBillingAndASwitchThatIsOffNeverHold(){
  assertEquals("PAYS_LATER",ground(says("NOT_PAID",true),null).basis());
  assertEquals("BILLING_SILENT",ground(null,null).basis());
  assertEquals("BILLING_SILENT",ground(new Answer(true,"NOT_PAID",false,false),null).basis(),"nobody knows whether it is an emergency");
  assertEquals("NOT_ASKED",ground(new Answer(false,"NOT_PAID",false,true),null).basis());
  assertEquals("payment_price_missing",ground(new Answer(null,null,false,false),null).refusal(),"an answer nobody understands confirms no payment");
 }
 @Test void theAnswerOfBillingIsReadForThisSessionAndThisPatient(){
  UUID session=UUID.randomUUID(),patient=UUID.randomUUID();
  Map<String,Object> m=Map.of("items",List.of(Map.of("ref",session.toString(),"paymentState","NOT_PAID")),"paysLater",List.of(patient.toString()),"paysLaterKnown",true,"waits",true);
  assertEquals(new Answer(true,"NOT_PAID",true,true),SpecialtySessionRelay.Question.answer(m,session,patient));
  assertEquals(new Answer(true,null,false,true),SpecialtySessionRelay.Question.answer(m,UUID.randomUUID(),UUID.randomUUID()));
 }
}
