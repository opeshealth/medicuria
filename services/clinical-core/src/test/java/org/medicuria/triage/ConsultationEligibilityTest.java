package org.medicuria.triage;

import java.util.*;

/** Who may appear in a consultation queue: emergency at once, others once the triage assessment with vital signs is signed and payment is cleared.
 *  Synthetic values only. Changed 2026-12-09 (owner flow step 4): a first reading alone no longer queues a patient who is still being triaged. */
public final class ConsultationEligibilityTest {
 static int assertions;
 static void ok(boolean condition,String what){assertions++;if(!condition)throw new AssertionError(what);}
 static TriagePaymentClearance.Answer never(){throw new AssertionError("payment asked");}

 public static void main(String[] args){
  TriageCase routine=TriagePaymentPolicyTest.screenedRoutine();
  var d=ConsultationEligibility.decide(false,null,false,ConsultationEligibilityTest::never);
  ok(ConsultationEligibility.AWAITING_TRIAGE.equals(d.waiting()),"no triage case yet");
  d=ConsultationEligibility.decide(false,routine,false,ConsultationEligibilityTest::never);
  ok(ConsultationEligibility.AWAITING_VITALS.equals(d.waiting()),"no vital signs, payment not asked");

  TriageCase measuring=withVitals(routine,false);
  d=ConsultationEligibility.decide(false,measuring,false,ConsultationEligibilityTest::never);
  ok(ConsultationEligibility.AWAITING_VITALS.equals(d.waiting()),"vital signs being taken, triage not signed: not in the doctor's queue, payment not asked");
  TriageCase measured=withVitals(routine,true);
  d=ConsultationEligibility.decide(false,measured,false,()->new TriagePaymentClearance.Answer("UNPAID",false,"acc:1"));
  ok(ConsultationEligibility.AWAITING_PAYMENT.equals(d.waiting())&&!d.emergency(),"unpaid waits");
  d=ConsultationEligibility.decide(false,measured,false,()->TriagePaymentClearance.Answer.UNAVAILABLE);
  ok(ConsultationEligibility.AWAITING_PAYMENT.equals(d.waiting()),"billing outage is never a clearance");
  d=ConsultationEligibility.decide(false,measured,false,()->new TriagePaymentClearance.Answer("PAID",true,"acc:2"));
  ok(d.waiting()==null&&"PAID".equals(d.paymentState())&&!d.emergency(),"paid is queued");

  for(var bypass:List.of(ConsultationEligibility.decide(true,null,false,ConsultationEligibilityTest::never),
    ConsultationEligibility.decide(false,routine,true,ConsultationEligibilityTest::never),
    ConsultationEligibility.decide(false,TriagePaymentPolicyTest.emergency(),false,ConsultationEligibilityTest::never)))
   ok(bypass.waiting()==null&&bypass.emergency()&&ConsultationEligibility.EMERGENCY_BYPASS.equals(bypass.paymentState()),"emergency never waits");
  // The hold period is a hospital setting (MEDICURIA_CONSULTATION_HOLD_EXPIRY_HOURS): whole hours from 1 to 720, 24 when it is not set.
  ok(java.time.Duration.ofHours(24).equals(ConsultationEligibility.holdPeriod(null)),"hold period default");
  ok(java.time.Duration.ofHours(24).equals(ConsultationEligibility.holdPeriod("  ")),"a blank hold period is the default");
  ok(java.time.Duration.ofHours(1).equals(ConsultationEligibility.holdPeriod("1")),"shortest hold period");
  ok(java.time.Duration.ofHours(720).equals(ConsultationEligibility.holdPeriod(" 720 ")),"longest hold period");
  for(String refused:List.of("0","721","-1","1.5","abc")){
   boolean thrown=false;
   try{ConsultationEligibility.holdPeriod(refused);}catch(IllegalArgumentException named){thrown=named.getMessage().contains("MEDICURIA_CONSULTATION_HOLD_EXPIRY_HOURS");}
   ok(thrown,"hold period refused, naming the setting: "+refused);
  }
  System.out.println("ConsultationEligibilityTest PASS: "+assertions+" assertions");
 }
 static TriageCase withVitals(TriageCase c,boolean signed){
  var id=UUID.randomUUID();
  var o=new TriageCase.Observation(id,"HEART_RATE","80","/min",TriageWorkflowBatchesTest.NOW,TriageWorkflowBatchesTest.A,null);
  return new TriageCase(c.id(),c.tenant(),c.facility(),c.patient(),c.appointment(),c.station(),c.assignee(),c.stage(),c.revision(),c.clinicianPriority(),c.escalationReason(),c.handoverNote(),
   c.paused(),c.safetyHold(),signed,c.arrivedAt(),c.lastReassessment(),Map.of(id,o),c.metadata(),c.changes(),c.genesis());
 }
}
