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
  // no policy: refused as policy not configured, M19 is not asked
  ok(TriagePaymentClearance.over((a,path)->{throw new AssertionError("M19 asked without policy");},null).current(null,patient,caseId)==TriagePaymentClearance.Answer.POLICY_NOT_CONFIGURED,"no policy");
  // composition: no M19 setting at all stays UNAVAILABLE; M19 set but no policy is POLICY_NOT_CONFIGURED
  ok(TriagePaymentClearance.configured(Map.of(),UUID.randomUUID(),UUID.randomUUID(),java.time.Clock.systemUTC())==TriagePaymentClearance.UNCONFIGURED,"no M19");
  ok(TriagePaymentClearance.configured(Map.of(TriagePaymentClearance.PREFIX+"BASE_URL","https://billing.invalid"),UUID.randomUUID(),UUID.randomUUID(),java.time.Clock.systemUTC())
   .current(null,patient,caseId)==TriagePaymentClearance.Answer.POLICY_NOT_CONFIGURED,"M19 without policy");
  // the local never-cleared states cannot be built as cleared
  rejects(()->new TriagePaymentClearance.Answer("POLICY_NOT_CONFIGURED",true,"x:1"),"policy-not-configured cleared");
  rejects(()->new TriagePaymentClearance.Answer("UNAVAILABLE",true,"x:1"),"unavailable cleared");

  // queue: a routine call is refused with the policy code; an emergency is called without any payment answer
  var q=new TriageQueueService();
  String code=refusal(()->q.call(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,screenedRoutine(),cmd(),TriagePaymentClearance.Answer.POLICY_NOT_CONFIGURED));
  ok(TriageQueueService.POLICY_NOT_CONFIGURED.equals(code),"routine refused as policy not configured: "+code);
  ok(TriageRoutineCallRefused.UNAVAILABLE.equals(refusal(()->q.call(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,screenedRoutine(),cmd(),TriagePaymentClearance.Answer.UNAVAILABLE))),"outage code");
  var called=q.call(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,emergency(),cmd(),TriagePaymentClearance.Answer.POLICY_NOT_CONFIGURED);
  ok(called.stage()==TriageCase.Stage.CALLED&&"EMERGENCY_BYPASS".equals(called.metadata().get("paymentState")),"emergency bypass without policy");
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
