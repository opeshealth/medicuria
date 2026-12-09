package org.medicuria.triage;

import java.time.LocalDate;
import java.util.*;

/**
 * Owner flow 2026-12-09, steps 4-5: signing the triage assessment hands the patient to the doctor's queue with no manual step, and the doctor's
 * queue rows carry the patient's age. Simulated atomic store and synthetic values only.
 */
public final class ConsultationTriageSignedHandoffTest {
 static int assertions;
 static void ok(boolean condition,String what){assertions++;if(!condition)throw new AssertionError(what);}

 public static void main(String[] args){
  signingCallsTheQueueOnceAfterCommit();
  otherCommandsDoNotCallTheQueue();
  aQueueFailureNeverUndoesTheSignature();
  ageInWholeYears();
  System.out.println("ConsultationTriageSignedHandoffTest PASS: "+assertions+" assertions");
 }

 static TriageCase assessing(){
  return TriageWorkflowBatchesTest.special(TriageCase.Stage.ASSESSING,Map.of("assessmentNarrative","Documented"),null,false,false,Map.of());
 }
 static TriageCommand command(int expected){return new TriageCommand(UUID.randomUUID(),TriageWorkflowBatchesTest.A,TriageWorkflowBatchesTest.NOW,expected,"reviewed reason");}
 static final TriagePersistencePort.Scope SCOPE=new TriagePersistencePort.Scope(TriageWorkflowBatchesTest.T,TriageWorkflowBatchesTest.F,TriageWorkflowBatchesTest.P,TriageWorkflowBatchesTest.CASE);

 static void signingCallsTheQueueOnceAfterCommit(){
  var store=new TriageFakeAtomicStore();store.seed(assessing());
  var seen=new ArrayList<TriageCase>();
  var gateway=new TriageAuthenticatedCommandGateway(new TriageCommandCoordinator(store,TestPatientGates.ALLOW_ALL))
   .onTriageSigned((actor,after,now)->{ok(store.cases.get(SCOPE).assessedSigned(),"the signature is committed before the queue is asked");seen.add(after);});
  var q=command(1);
  var result=gateway.execute(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,SCOPE,q,TriageAuthenticatedCommandGateway.Input.simple("ASSESSMENT_ATTEST"));
  ok(!result.replay(),"first signature");
  ok(seen.size()==1&&seen.get(0).assessedSigned()&&seen.get(0).stage()==TriageCase.Stage.ASSESSED,"the queue receives the signed case");
  ok(seen.get(0).patient().equals(TriageWorkflowBatchesTest.P),"the signed patient");
  var replay=gateway.execute(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,SCOPE,q,TriageAuthenticatedCommandGateway.Input.simple("ASSESSMENT_ATTEST"));
  ok(replay.replay()&&seen.size()==1,"a replayed signature does not hand the patient over twice");
 }

 static void otherCommandsDoNotCallTheQueue(){
  var store=new TriageFakeAtomicStore();store.seed(assessing());
  var seen=new ArrayList<TriageCase>();
  var gateway=new TriageAuthenticatedCommandGateway(new TriageCommandCoordinator(store,TestPatientGates.ALLOW_ALL)).onTriageSigned((actor,after,now)->seen.add(after));
  gateway.execute(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,SCOPE,command(1),TriageAuthenticatedCommandGateway.Input.text("ASSESSMENT_NARRATIVE","Still assessing"));
  ok(seen.isEmpty(),"documenting without signing never moves the patient");
 }

 static void aQueueFailureNeverUndoesTheSignature(){
  var store=new TriageFakeAtomicStore();store.seed(assessing());
  var gateway=new TriageAuthenticatedCommandGateway(new TriageCommandCoordinator(store,TestPatientGates.ALLOW_ALL))
   .onTriageSigned((actor,after,now)->{throw new IllegalStateException("queue down");});
  var result=gateway.execute(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,SCOPE,command(1),TriageAuthenticatedCommandGateway.Input.simple("ASSESSMENT_ATTEST"));
  ok(result.revision()==2&&store.cases.get(SCOPE).assessedSigned(),"the signature stands; the relay re-checks the hold");
 }

 static void ageInWholeYears(){
  LocalDate born=LocalDate.of(2000,3,10);
  ok(ConsultationPatientFacts.age(born,LocalDate.of(2026,3,9))==25,"the day before the birthday");
  ok(ConsultationPatientFacts.age(born,LocalDate.of(2026,3,10))==26,"on the birthday");
  ok(ConsultationPatientFacts.age(LocalDate.of(2026,12,1),LocalDate.of(2026,12,9))==0,"a newborn is 0 years");
  ok(ConsultationPatientFacts.age(LocalDate.of(2027,1,1),LocalDate.of(2026,12,9))==null,"a future birth date gives no age");
  ok(ConsultationPatientFacts.age(null,LocalDate.of(2026,12,9))==null,"no birth date gives no age");
 }
}
