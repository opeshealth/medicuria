package org.medicuria.triage;

import java.util.*;

/** Who may appear in a consultation queue: emergency at once, others after vital signs and payment clearance. Synthetic values only. */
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

  TriageCase measured=withVitals(routine);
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
  System.out.println("ConsultationEligibilityTest PASS: "+assertions+" assertions");
 }
 static TriageCase withVitals(TriageCase c){
  var id=UUID.randomUUID();
  var o=new TriageCase.Observation(id,"HEART_RATE","80","/min",TriageWorkflowBatchesTest.NOW,TriageWorkflowBatchesTest.A,null);
  return new TriageCase(c.id(),c.tenant(),c.facility(),c.patient(),c.appointment(),c.station(),c.assignee(),c.stage(),c.revision(),c.clinicianPriority(),c.escalationReason(),c.handoverNote(),
   c.paused(),c.safetyHold(),c.assessedSigned(),c.arrivedAt(),c.lastReassessment(),Map.of(id,o),c.metadata(),c.changes(),c.genesis());
 }
}
