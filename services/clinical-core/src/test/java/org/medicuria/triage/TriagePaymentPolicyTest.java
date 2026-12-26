package org.medicuria.triage;

import java.util.*;

/** Facility payment policy for routine triage calls: governed setting, fail closed when absent. Synthetic values only. */
public final class TriagePaymentPolicyTest {
 static int assertions;
 static void ok(boolean condition,String what){assertions++;if(!condition)throw new AssertionError(what);}
 static void rejects(Runnable r,String what){assertions++;try{r.run();throw new AssertionError("expected rejection: "+what);}catch(IllegalArgumentException expected){}}

 public static void main(String[] args){
  String key=TriagePaymentClearance.POLICY_SETTING;
  // absent, blank, empty list or an unknown state: not configured
  ok(TriagePaymentClearance.Policy.from(Map.of()).isEmpty(),"absent setting");
  ok(TriagePaymentClearance.Policy.from(Map.of(key,"  ")).isEmpty(),"blank setting");
  ok(TriagePaymentClearance.Policy.from(Map.of(key,", ,")).isEmpty(),"empty list");
  ok(TriagePaymentClearance.Policy.from(Map.of(key,"PAID,FREE_FOR_ALL")).isEmpty(),"unknown state");
  ok(TriagePaymentClearance.Policy.from(Map.of(key,"PAID,UNAVAILABLE")).isEmpty(),"outage is never a clearance");
  ok(TriagePaymentClearance.Policy.from(Map.of(key,"PAID,FEE_NOT_CONFIGURED")).isEmpty(),"a fee that is not set up is never a clearance");
  rejects(()->new TriagePaymentClearance.Policy(Set.of("FEE_NOT_CONFIGURED")),"policy listing fee not configured");
  rejects(()->new TriagePaymentClearance.Policy(Set.of()),"empty policy");
  // a configured list is read as written, nothing added
  var policy=TriagePaymentClearance.Policy.from(Map.of(key," PAID , INSURED")).orElseThrow();
  ok(policy.clearedStates().equals(Set.of("PAID","INSURED")),"configured states");

  UUID patient=UUID.randomUUID(),caseId=UUID.randomUUID();
  java.util.function.BiFunction<Map<String,Object>,TriagePaymentClearance.Policy,TriagePaymentClearance.Answer> read=(body,p)->
   TriagePaymentClearance.over((a,path)->Optional.ofNullable(body),p).current(null,patient,caseId);
  Map<String,Object> paid=Map.of("visitRef",caseId.toString(),"state","PAID","cleared",true,"decisionRef","acc:1");
  Map<String,Object> exempt=Map.of("visitRef",caseId.toString(),"state","EXEMPT","cleared",true,"decisionRef","acc:2");
  ok(read.apply(paid,policy).cleared(),"M19 cleared and listed");
  ok(!read.apply(exempt,policy).cleared(),"M19 cleared but facility does not list EXEMPT");
  ok(read.apply(exempt,policy).state().equals("EXEMPT"),"state kept for audit");
  ok(!read.apply(Map.of("visitRef",caseId.toString(),"state","PAID","cleared",false),policy).cleared(),"M19 not cleared");
  ok(read.apply(Map.of("visitRef",caseId.toString(),"state","PAID","cleared",true),policy)==TriagePaymentClearance.Answer.UNAVAILABLE,"cleared without reference");
  ok(read.apply(Map.of("visitRef",caseId.toString(),"state","MADE_UP","cleared",false),policy)==TriagePaymentClearance.Answer.UNAVAILABLE,"unknown M19 state");
  // consultation fee not set up in M19 (V486): read as its own state; only M19 decides whether the patient goes on
  var feeMissing=read.apply(Map.of("visitRef",caseId.toString(),"state","FEE_NOT_CONFIGURED","cleared",false),policy);
  ok("FEE_NOT_CONFIGURED".equals(feeMissing.state())&&!feeMissing.cleared(),"fee not configured is read and not cleared");
  ok(read.apply(Map.of("visitRef",caseId.toString(),"state","FEE_NOT_CONFIGURED","cleared",true),policy)==TriagePaymentClearance.Answer.UNAVAILABLE,"fee not configured claimed cleared without reference");
  ok(!read.apply(Map.of("visitRef",caseId.toString(),"state","FEE_NOT_CONFIGURED","cleared",false,"decisionRef","x:1"),policy).cleared(),"the hospital holds patients without a fee: M19 says not cleared");
  var goesOn=read.apply(Map.of("visitRef",caseId.toString(),"state","FEE_NOT_CONFIGURED","cleared",true,"decisionRef","no-fee-set:"+caseId),policy);
  ok(goesOn.cleared()&&"FEE_NOT_CONFIGURED".equals(goesOn.state()),"no fee set and M19 lets the patient go on: cleared, with the reason kept");
  ok(!ConsultationArrivals.owedAtReception(goesOn),"nothing is owed at the cashier when no fee is set and the patient goes on");
  // a recorded transfer nobody has checked yet: only M19 decides whether the patient goes on, and the state is kept so that it is still checked
  ok(!read.apply(Map.of("visitRef",caseId.toString(),"state","UNVERIFIED_ELECTRONIC","cleared",false,"decisionRef","a:1"),policy).cleared(),"the hospital waits for the check");
  var transfer=read.apply(Map.of("visitRef",caseId.toString(),"state","UNVERIFIED_ELECTRONIC","cleared",true,"decisionRef","a:1"),policy);
  ok(transfer.cleared()&&"UNVERIFIED_ELECTRONIC".equals(transfer.state()),"recorded transfer: the patient goes on, not shown as paid");
  // approved credit goes on when the hospital lists it, as the installation does
  ok(read.apply(Map.of("visitRef",caseId.toString(),"state","CREDIT","cleared",true,"decisionRef","a:1"),TriagePaymentClearance.Policy.from(Map.of(key,"PAID,INSURED,EXEMPT,CREDIT,NOT_REQUIRED")).orElseThrow()).cleared(),"approved credit");
  // no policy: refused as policy not configured, M19 is not asked
  ok(TriagePaymentClearance.over((a,path)->{throw new AssertionError("M19 asked without policy");},null).current(null,patient,caseId)==TriagePaymentClearance.Answer.POLICY_NOT_CONFIGURED,"no policy");
  // composition: no M19 setting at all stays UNAVAILABLE; M19 set but no policy is POLICY_NOT_CONFIGURED
  ok(TriagePaymentClearance.configured(Map.of(),UUID.randomUUID(),UUID.randomUUID(),java.time.Clock.systemUTC())==TriagePaymentClearance.UNCONFIGURED,"no M19");
  ok(TriagePaymentClearance.configured(Map.of(TriagePaymentClearance.PREFIX+"BASE_URL","https://billing.invalid"),UUID.randomUUID(),UUID.randomUUID(),java.time.Clock.systemUTC())
   .current(null,patient,caseId)==TriagePaymentClearance.Answer.POLICY_NOT_CONFIGURED,"M19 without policy");
  // the hospital does not ask for payment before triage: the queue says so, and billing is not asked
  var notAsked=TriageFacilityQueueHttpHandler.NOT_ASKED.current(null,patient,caseId);
  ok(notAsked.cleared()&&"NOT_REQUIRED".equals(notAsked.state()),"rule off: the row does not wait for payment");
  // the local never-cleared states cannot be built as cleared
  rejects(()->new TriagePaymentClearance.Answer("POLICY_NOT_CONFIGURED",true,"x:1"),"policy-not-configured cleared");
  rejects(()->new TriagePaymentClearance.Answer("UNAVAILABLE",true,"x:1"),"unavailable cleared");

  // queue: a routine call is refused with the policy code; an emergency is called without any payment answer
  var q=new TriageQueueService();
  String code=refusal(()->q.call(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,screenedRoutine(),cmd(),TriagePaymentClearance.Answer.POLICY_NOT_CONFIGURED));
  ok(TriageQueueService.POLICY_NOT_CONFIGURED.equals(code),"routine refused as policy not configured: "+code);
  ok(TriageRoutineCallRefused.UNAVAILABLE.equals(refusal(()->q.call(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,screenedRoutine(),cmd(),TriagePaymentClearance.Answer.UNAVAILABLE))),"outage code");
  // the fee not set up: the routine call waits with its own code for the administrator; an emergency is called at once
  var noFee=new TriagePaymentClearance.Answer("FEE_NOT_CONFIGURED",false,null);
  ok(TriageRoutineCallRefused.FEE_NOT_CONFIGURED.equals(refusal(()->q.call(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,screenedRoutine(),cmd(),noFee))),"fee not configured code");
  var noFeeGoesOn=q.call(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,screenedRoutine(),cmd(),goesOn);
  ok(noFeeGoesOn.stage()==TriageCase.Stage.CALLED&&"FEE_NOT_CONFIGURED".equals(noFeeGoesOn.metadata().get("paymentState")),"called without a fee, and the case says why");
  var urgent=q.call(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,emergency(),cmd(),noFee);
  ok(urgent.stage()==TriageCase.Stage.CALLED&&"EMERGENCY_BYPASS".equals(urgent.metadata().get("paymentState")),"emergency bypass when the fee is not set up");
  // the triage queue reads the live clearance only for routine patients still before the call; emergencies are never looked up
  var summary=new TriageReadService.Summary(UUID.randomUUID(),TriageCase.Stage.WAITING,null,null,2,TriageWorkflowBatchesTest.NOW,false,false,false,"NO_EMERGENCY_SIGNS",null,null,false,null,null);
  ok(TriageFacilityQueueHttpHandler.needsClearance(summary),"routine waiting patient is looked up");
  ok(!TriageFacilityQueueHttpHandler.needsClearance(new TriageReadService.Summary(summary.id(),TriageCase.Stage.WAITING,null,null,2,TriageWorkflowBatchesTest.NOW,false,false,false,"EMERGENCY",null,null,false,null,null)),"emergency first look is never looked up");
  ok(!TriageFacilityQueueHttpHandler.needsClearance(new TriageReadService.Summary(summary.id(),TriageCase.Stage.ARRIVED,null,null,1,TriageWorkflowBatchesTest.NOW,false,false,true,null,null,null,true,null,null)),"emergency case is never looked up");
  ok(!TriageFacilityQueueHttpHandler.needsClearance(new TriageReadService.Summary(summary.id(),TriageCase.Stage.CALLED,null,null,3,TriageWorkflowBatchesTest.NOW,false,false,false,"NO_EMERGENCY_SIGNS","PAID",TriageWorkflowBatchesTest.NOW,false,null,null)),"already called is not looked up");
  var called=q.call(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,emergency(),cmd(),TriagePaymentClearance.Answer.POLICY_NOT_CONFIGURED);
  ok(called.stage()==TriageCase.Stage.CALLED&&"EMERGENCY_BYPASS".equals(called.metadata().get("paymentState")),"emergency bypass without policy");
  // Billing does not answer (HND-05): the patient goes on, marked to be paid, unless the hospital chose to hold.
  var states=new TriagePaymentClearance.Policy(java.util.Set.of("PAID"));
  org.medicuria.safety.ServiceReader silent=(actor,path)->{throw new org.medicuria.safety.SafetyRefused("unavailable");};
  ok(TriagePaymentClearance.over(silent,states,true).current(null,UUID.randomUUID(),UUID.randomUUID()).equals(TriagePaymentClearance.Answer.TO_BE_PAID),"billing silent: goes on, to be paid");
  ok(!TriagePaymentClearance.over(silent,states,false).current(null,UUID.randomUUID(),UUID.randomUUID()).cleared(),"billing silent, hold chosen: waits");
  ok(!TriagePaymentClearance.over((actor,path)->Optional.of(Map.of("state","PAID")),states,true).current(null,UUID.randomUUID(),UUID.randomUUID()).cleared(),"an answer that is not understood never clears");
  ok(TriagePaymentClearance.goesOnWhenSilent(Map.of())&&!TriagePaymentClearance.goesOnWhenSilent(Map.of(TriagePaymentClearance.SILENT_SETTING,"hold")),"goes on by default");
  var toPay=q.call(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,screenedRoutine(),cmd(),TriagePaymentClearance.Answer.TO_BE_PAID);
  ok(toPay.stage()==TriageCase.Stage.CALLED&&"TO_BE_PAID".equals(toPay.metadata().get("paymentState")),"called and marked to be paid");
  // Hospital workflow rules (V504): the first look and the payment before a routine call are settings; the decision is recorded on the case.
  ok(TriageRoutineCallRefused.FIRST_LOOK.equals(refusal(()->q.call(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,waiting(),cmd(),null,true,false))),"payment off, first look on: still refused without a first look");
  var noLook=q.call(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,waiting(),cmd(),null,false,false);
  ok(noLook.stage()==TriageCase.Stage.CALLED&&TriageQueueService.PAYMENT_NOT_REQUIRED.equals(noLook.metadata().get("paymentState")),"both off: called at once, payment recorded as not required");
  var noPay=q.call(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,screenedRoutine(),cmd(),null,true,false);
  ok(noPay.stage()==TriageCase.Stage.CALLED&&TriageQueueService.PAYMENT_NOT_REQUIRED.equals(noPay.metadata().get("paymentState")),"payment off: billing is not asked");
  ok(TriageRoutineCallRefused.ASK.equals(refusal(()->q.call(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,waiting(),cmd(),null,false,true))),"first look off, payment on: goes straight to the payment question");
  var paidNoLook=q.call(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,waiting(),cmd(),new TriagePaymentClearance.Answer("PAID",true,"acc:9"),false,true);
  ok(paidNoLook.stage()==TriageCase.Stage.CALLED&&"PAID".equals(paidNoLook.metadata().get("paymentState")),"first look off: paid patient is called without one");
  ok(TriageRoutineCallRefused.NOT_CLEARED.equals(refusal(()->q.call(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,screenedRoutine(),cmd(),new TriagePaymentClearance.Answer("UNPAID",false,"acc:8"),true,true))),"both on behave as before");
  var urgentAnyRules=q.call(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,emergency(),cmd(),null,true,true);
  ok(urgentAnyRules.stage()==TriageCase.Stage.CALLED&&"EMERGENCY_BYPASS".equals(urgentAnyRules.metadata().get("paymentState")),"emergency bypass whatever the rules");
  // The mark the payment rule reads: a wrong first look is withdrawn also while the alert the screen raised for it is open.
  var priority=new TriagePriorityService();
  var look=emergency();
  current=priority.raiseManualEscalation(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,look,firstLookEmergency());var alerted=current;
  ok(TriageQueueService.emergencyMark(look,alerted)==null,"the alert of an emergency first look changes nothing");
  current=q.firstLook(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,alerted,cmd(),"NO_EMERGENCY_SIGNS");var corrected=current;
  ok(Boolean.FALSE.equals(TriageQueueService.emergencyMark(alerted,corrected)),"withdrawn while its own alert is open");
  ok(corrected.escalationReason()!=null,"the alert itself stays open until a person resolves it");
  ok(Boolean.TRUE.equals(TriageQueueService.emergencyMark(corrected,q.firstLook(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,corrected,firstLookEmergency(),"EMERGENCY"))),"found again: marked again");
  var other=emergency();
  current=priority.raiseManualEscalation(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,other,cmd());other=current;
  ok(TriageQueueService.emergencyMark(other,q.firstLook(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,other,cmd(),"NO_EMERGENCY_SIGNS"))==null,"an alert raised for another reason keeps the mark");
  System.out.println("TriagePaymentPolicyTest PASS: "+assertions+" assertions");
 }
 static String refusal(Runnable r){try{r.run();}catch(TriageRoutineCallRefused x){return x.code();}throw new AssertionError("expected refusal");}

 // Fixtures reuse the existing synthetic workflow test identities and fake store.
 static int revision;
 static TriageCommand cmd(){return new TriageCommand(UUID.randomUUID(),TriageWorkflowBatchesTest.A,TriageWorkflowBatchesTest.NOW.plusSeconds(++revision),current.revision(),"synthetic payment policy check");}
 static TriageCase current;
 static TriageCase waiting(){
  var db=new TriageFakeAtomicStore();var coord=new TriageCommandCoordinator(db,TestPatientGates.ALLOW_ALL);
  var scope=new TriagePersistencePort.Scope(TriageWorkflowBatchesTest.T,TriageWorkflowBatchesTest.F,TriageWorkflowBatchesTest.P,UUID.randomUUID());
  coord.arrive(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,scope,new TriageCommand(UUID.randomUUID(),TriageWorkflowBatchesTest.A,TriageWorkflowBatchesTest.NOW,0,"synthetic intake"),null);
  current=db.cases.get(scope);
  current=new TriageQueueService().enqueue(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,current,cmd(),UUID.randomUUID());
  return current;
 }
 static TriageCase screenedRoutine(){waiting();current=new TriageQueueService().firstLook(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,current,cmd(),"NO_EMERGENCY_SIGNS");return current;}
 static TriageCase emergency(){waiting();current=new TriageQueueService().firstLook(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,current,firstLookEmergency(),"EMERGENCY");return current;}
 static TriageCommand firstLookEmergency(){return new TriageCommand(UUID.randomUUID(),TriageWorkflowBatchesTest.A,TriageWorkflowBatchesTest.NOW.plusSeconds(++revision),current.revision(),"synthetic emergency signs observed");}
}
