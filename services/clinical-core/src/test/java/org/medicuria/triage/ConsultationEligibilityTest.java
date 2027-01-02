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
  // Hospital workflow rules (V504). Each blocker is a setting; an emergency never waits whatever they say.
  var unpaid=(java.util.function.Supplier<TriagePaymentClearance.Answer>)()->new TriagePaymentClearance.Answer("UNPAID",false,"acc:3");
  var noPayment=new ConsultationEligibility.Rules(true,true,false);
  d=ConsultationEligibility.decide(false,measured,false,ConsultationEligibilityTest::never,noPayment);
  ok(d.waiting()==null&&TriageQueueService.PAYMENT_NOT_REQUIRED.equals(d.paymentState())&&!d.emergency(),"payment rule off: queued without asking billing, recorded as not required");
  d=ConsultationEligibility.decide(false,measuring,false,ConsultationEligibilityTest::never,noPayment);
  ok(ConsultationEligibility.AWAITING_VITALS.equals(d.waiting()),"payment rule off: the signed assessment is still required");
  var noSignature=new ConsultationEligibility.Rules(true,false,true);
  d=ConsultationEligibility.decide(false,measuring,false,unpaid,noSignature);
  ok(ConsultationEligibility.AWAITING_PAYMENT.equals(d.waiting()),"signature rule off: an unsigned assessment goes on to the payment check");
  d=ConsultationEligibility.decide(false,routine,false,()->new TriagePaymentClearance.Answer("PAID",true,"acc:4"),noSignature);
  ok(d.waiting()==null&&"PAID".equals(d.paymentState()),"signature rule off: paid and unsigned is queued");
  d=ConsultationEligibility.decide(false,routine,false,ConsultationEligibilityTest::never,new ConsultationEligibility.Rules(true,false,false));
  ok(d.waiting()==null&&TriageQueueService.PAYMENT_NOT_REQUIRED.equals(d.paymentState()),"signature and payment rules off: queued at once");
  d=ConsultationEligibility.decide(false,null,false,ConsultationEligibilityTest::never,new ConsultationEligibility.Rules(false,true,false));
  ok(d.waiting()==null&&TriageQueueService.PAYMENT_NOT_REQUIRED.equals(d.paymentState()),"triage and payment rules off: sent straight to the doctor without a triage case");
  d=ConsultationEligibility.decide(false,null,false,ConsultationEligibilityTest::never,new ConsultationEligibility.Rules(false,true,true));
  ok(ConsultationEligibility.AWAITING_TRIAGE.equals(d.waiting()),"triage rule off but payment on: payment is per visit, opened at triage, so the patient waits for triage");
  d=ConsultationEligibility.decide(false,measured,false,unpaid,ConsultationEligibility.Rules.ALL);
  ok(ConsultationEligibility.AWAITING_PAYMENT.equals(d.waiting()),"all rules on behave as before");
  var none=new ConsultationEligibility.Rules(false,false,false);
  for(var bypass:List.of(ConsultationEligibility.decide(true,null,false,ConsultationEligibilityTest::never,none),
    ConsultationEligibility.decide(false,TriagePaymentPolicyTest.emergency(),false,ConsultationEligibilityTest::never,ConsultationEligibility.Rules.ALL)))
   ok(bypass.waiting()==null&&bypass.emergency()&&ConsultationEligibility.EMERGENCY_BYPASS.equals(bypass.paymentState()),"emergency never waits, with any rules");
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
  // V1152: an emergency visit whose payment reception deferred (setting on, stamped on the arrival) answers payment as cleared, labelled
  // EMERGENCY_PAYMENT_DEFERRED - but triage is never bypassed: without a signed assessment the patient still waits, and payment is not asked.
  d=ConsultationEligibility.decide(false,measured,false,()->ConsultationEligibility.DEFERRED,ConsultationEligibility.Rules.ALL);
  ok(d.waiting()==null&&!d.emergency()&&"EMERGENCY_PAYMENT_DEFERRED".equals(d.paymentState()),"deferred emergency payment: queued after signed triage, not marked emergency");
  d=ConsultationEligibility.decide(false,measuring,false,()->ConsultationEligibility.DEFERRED,ConsultationEligibility.Rules.ALL);
  ok(ConsultationEligibility.AWAITING_VITALS.equals(d.waiting()),"deferred payment never skips the signed triage assessment");
  d=ConsultationEligibility.decide(false,null,false,()->ConsultationEligibility.DEFERRED,ConsultationEligibility.Rules.ALL);
  ok(ConsultationEligibility.AWAITING_TRIAGE.equals(d.waiting()),"deferred payment never skips triage");
  receptionChargePoint();
  paidAtReceptionSentToAnotherPoint(measured);
  System.out.println("ConsultationEligibilityTest PASS: "+assertions+" assertions");
 }
 /** Charge point RECEPTION (M19 keys the fee on the arrival id): AT_CASHIER right after identify until paid; TRIAGE (NO_ACCOUNT by arrival) unchanged. */
 static void receptionChargePoint(){
  UUID arrival=UUID.randomUUID(),patient=UUID.randomUUID();
  ConsultationArrivals.ReceptionFee unpaid=(x,p)->ConsultationArrivals.owedAtReception(new TriagePaymentClearance.Answer("UNPAID",false,"acc:9"));
  ConsultationArrivals.ReceptionFee paid=(x,p)->ConsultationArrivals.owedAtReception(new TriagePaymentClearance.Answer("PAID",true,"acc:9"));
  ConsultationArrivals.ReceptionFee triagePoint=(x,p)->ConsultationArrivals.owedAtReception(new TriagePaymentClearance.Answer("NO_ACCOUNT",false,null));
  ConsultationArrivals.ReceptionFee outage=(x,p)->ConsultationArrivals.owedAtReception(TriagePaymentClearance.Answer.UNAVAILABLE);
  String ps=ConsultationArrivals.paymentState("REGISTERED",arrival,patient,null,null,false,unpaid);
  ok("AWAITING_PAYMENT".equals(ps)&&"AT_CASHIER".equals(ConsultationArrivals.stepOf("REGISTERED","AWAITING_TRIAGE",null,ps)),"reception charge unpaid: at cashier after identify");
  ps=ConsultationArrivals.paymentState("REGISTERED",arrival,patient,null,null,false,paid);
  ok(ps==null&&"WAITING".equals(ConsultationArrivals.stepOf("REGISTERED","AWAITING_TRIAGE",null,ps)),"reception charge paid: on to triage");
  for(var f:List.of(triagePoint,outage,ConsultationArrivals.ReceptionFee.NONE))
   ok(ConsultationArrivals.paymentState("REGISTERED",arrival,patient,null,null,false,f)==null,"TRIAGE charge point, outage or no reader: nothing to say");
  ok(ConsultationArrivals.paymentState("REGISTERED",arrival,patient,null,null,true,unpaid)==null,"emergency deferral is never sent to the cashier");
  ok(ConsultationArrivals.paymentState("AWAITING_IDENTITY",arrival,null,null,null,false,unpaid)==null,"unidentified: not charged yet");
  // No consultation fee in the price list: the patient goes on to triage and reception reads why; nobody is sent to the cashier.
  var noFee=ConsultationArrivals.ReceptionFee.over((a,p,v)->new TriagePaymentClearance.Answer("FEE_NOT_CONFIGURED",true,"no-fee-set:1"),(a,p)->{throw new AssertionError("triage asked");},null);
  ps=ConsultationArrivals.paymentState("REGISTERED",arrival,patient,null,null,false,noFee);
  ok("FEE_NOT_CONFIGURED".equals(ps)&&!noFee.owed(arrival,patient)&&"WAITING".equals(ConsultationArrivals.stepOf("REGISTERED","AWAITING_TRIAGE",null,ps)),"no fee set: said, and not at the cashier");
  // The hospital does not ask for payment before the consultation: reception reads so, and says "triage", never "cashier".
  var ruleOff=ConsultationArrivals.ReceptionFee.over((a,p,v)->new TriagePaymentClearance.Answer("NOT_REQUIRED",true,"rule-off:triage.payment_before_consultation"),(a,p)->{throw new AssertionError("triage asked");},null);
  ps=ConsultationArrivals.paymentState("REGISTERED",arrival,patient,null,null,false,ruleOff);
  ok("NOT_REQUIRED".equals(ps)&&!ruleOff.owed(arrival,patient)&&"WAITING".equals(ConsultationArrivals.stepOf("REGISTERED","AWAITING_TRIAGE",null,ps)),"payment rule off: said, and not at the cashier");
  // Charged on the triage case instead (NO_ACCOUNT by arrival): the triage desk's answer decides.
  var onCase=ConsultationArrivals.ReceptionFee.over((a,p,v)->new TriagePaymentClearance.Answer("NO_ACCOUNT",false,null),(a,p)->true,null);
  ok("AWAITING_PAYMENT".equals(onCase.shown(arrival,patient)),"fee on the triage case still owed");
  ok("PAID".equals(ConsultationArrivals.paymentState("REGISTERED",arrival,patient,"WAITING","PAID",false,unpaid)),"a queue ticket's own payment state wins");
  ok(ConsultationArrivals.owedAtReception(new TriagePaymentClearance.Answer("FEE_NOT_CONFIGURED",false,null)),"fee not configured is owed (cashier/admin act)");
 }
 /** Paid at point A on the arrival, triage case opened apart from it, sent to point B: the point plays no part, only the visit and its fee. */
 static void paidAtReceptionSentToAnotherPoint(TriageCase measured){
  UUID caseId=measured.id(),arrival=UUID.randomUUID();
  var none=new TriagePaymentClearance.Answer("NO_ACCOUNT",false,null);var paid=new TriagePaymentClearance.Answer("PAID",true,"acc:20");var owed=new TriagePaymentClearance.Answer("UNPAID",false,"acc:21");
  java.util.function.Function<Map<UUID,TriagePaymentClearance.Answer>,java.util.function.Function<UUID,TriagePaymentClearance.Answer>> billing=m->id->m.getOrDefault(id,none);
  java.util.function.Function<TriagePaymentClearance.Answer,ConsultationEligibility.Decision> gate=answer->ConsultationEligibility.decide(false,measured,false,()->answer);
  var d=gate.apply(ConsultationEligibility.visitFee(caseId,arrival,()->false,billing.apply(Map.of(arrival,paid))));
  ok(d.waiting()==null&&"PAID".equals(d.paymentState()),"paid at reception, separate case, other point: admitted");
  d=gate.apply(ConsultationEligibility.visitFee(caseId,arrival,()->false,billing.apply(Map.of(arrival,owed))));
  ok(ConsultationEligibility.AWAITING_PAYMENT.equals(d.waiting()),"unpaid at reception stays held at the other point too");
  d=gate.apply(ConsultationEligibility.visitFee(caseId,arrival,()->false,billing.apply(Map.of(caseId,owed,arrival,paid))));
  ok(ConsultationEligibility.AWAITING_PAYMENT.equals(d.waiting()),"a case with its own unpaid fee is never cleared by another fee");
  d=gate.apply(ConsultationEligibility.visitFee(caseId,arrival,()->true,billing.apply(Map.of(arrival,paid))));
  ok(ConsultationEligibility.AWAITING_PAYMENT.equals(d.waiting()),"the fee of an arrival with its own triage case belongs to that visit");
  d=gate.apply(ConsultationEligibility.visitFee(caseId,null,()->false,billing.apply(Map.of(arrival,paid))));
  ok(ConsultationEligibility.AWAITING_PAYMENT.equals(d.waiting()),"no arrival of this visit: nothing clears it");
  d=gate.apply(ConsultationEligibility.visitFee(caseId,arrival,()->{throw new IllegalStateException("unreadable");},billing.apply(Map.of(arrival,paid))));
  ok(ConsultationEligibility.AWAITING_PAYMENT.equals(d.waiting()),"unreadable is never a clearance");
  // Reception wrote "emergency, pays later", but this hospital switched that rule off: the patient passes the cashier, and goes on once paid.
  var later=ConsultationEligibility.heldUnlessDeferred(new TriagePaymentClearance.Answer("PAY_LATER",true,"deferral:1"));
  ok(!later.cleared()&&ConsultationArrivals.owedAtReception(later)&&ConsultationArrivals.owedAtTriage(later),"pay later with the rule off: held at both desks");
  // The arrival could not be read: an urgent patient is not held, and nothing is called paid.
  var unread=ConsultationEligibility.whenUnreadable(owed,true);
  ok(unread.cleared()&&"TO_BE_PAID".equals(unread.state())&&!ConsultationArrivals.owedAtTriage(unread),"arrival unreadable, emergencies may pay later: goes on, marked to be paid");
  ok("TO_BE_PAID".equals(ConsultationEligibility.whenUnreadable(null,true).state())&&"TO_BE_PAID".equals(ConsultationEligibility.whenUnreadable(none,true).state()),"no answer and no account: the same");
  ok(ConsultationEligibility.whenUnreadable(paid,true)==paid&&ConsultationEligibility.whenUnreadable(paid,false)==paid,"paid stays paid");
  ok(ConsultationEligibility.whenUnreadable(owed,false)==owed,"nobody pays later here: billing's answer stands");
  ok("UNAVAILABLE".equals(ConsultationEligibility.whenUnreadable(none,false).state())&&!ConsultationArrivals.owedAtTriage(ConsultationEligibility.whenUnreadable(none,false)),"no account for the case is not \"owed\" when the arrival was not read");
  ok("UNPAID".equals(ConsultationEligibility.whenUnreadable(new TriagePaymentClearance.Answer("PAY_LATER",true,"deferral:1"),false).state()),"the rule is off: the cashier first, as before");
  ok(ConsultationEligibility.heldUnlessDeferred(paid)==paid&&ConsultationEligibility.heldUnlessDeferred(null)==null,"every other answer is billing's own");
 }
 static TriageCase withVitals(TriageCase c,boolean signed){
  var id=UUID.randomUUID();
  var o=new TriageCase.Observation(id,"HEART_RATE","80","/min",TriageWorkflowBatchesTest.NOW,TriageWorkflowBatchesTest.A,null);
  return new TriageCase(c.id(),c.tenant(),c.facility(),c.patient(),c.appointment(),c.station(),c.assignee(),c.stage(),c.revision(),c.clinicianPriority(),c.escalationReason(),c.handoverNote(),
   c.paused(),c.safetyHold(),signed,c.arrivedAt(),c.lastReassessment(),Map.of(id,o),c.metadata(),c.changes(),c.genesis());
 }
}
