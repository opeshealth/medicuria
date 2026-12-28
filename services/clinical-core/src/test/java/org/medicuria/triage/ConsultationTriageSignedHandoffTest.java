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
  theRequestToSendIsStoredWithTheSignatureAndOnlyOnce();
  aRefusedDestinationRefusesTheSignatureAndStoresNothing();
  aSignatureRefusedForAnotherReasonStoresNothing();
  whenTheRequestCannotBeStoredTheSignatureIsNotRecorded();
  withoutThePermissionToSendNothingIsAskedOrStored();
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

 // ---- First delivery, sign and send: the request to send is stored in the transaction that records the signature.
 static final UUID POINT=UUID.randomUUID();
 /** A store that lends its transaction to joined work, as the JDBC store does. The fake has no connection to lend, so the joined work is handed none. */
 static TriagePersistencePort joining(TriageFakeAtomicStore store){
  return new TriagePersistencePort(){
   public <V> V transaction(java.util.function.Function<Unit,V> work){return store.transaction(work);}
   @Override public <V> V transactionWithConnection(java.util.function.BiFunction<java.sql.Connection,Unit,V> work){return store.transaction(unit->work.apply(null,unit));}
  };
 }
 /** Stands in for ConsultationEligibility: remembers what the gateway asked of it, and can refuse or fail on request. */
 static final class Destination implements TriageAuthenticatedCommandGateway.SignDestination {
  final TriageFakeAtomicStore store;final List<UUID> asked=new ArrayList<>(),recorded=new ArrayList<>();
  RuntimeException refuse,failRecording;
  Destination(TriageFakeAtomicStore store){this.store=store;}
  @Override public RuntimeException refusal(org.medicuria.security.TrustedAccessContext actor,UUID pointId){asked.add(pointId);return refuse;}
  @Override public void record(java.sql.Connection signature,org.medicuria.security.TrustedAccessContext actor,TriageCase signed,UUID pointId,java.time.Instant now){
   ok(signed.assessedSigned()&&signed.stage()==TriageCase.Stage.ASSESSED,"the request is stored for the signed case");
   ok(store.cases.get(SCOPE).stage()==TriageCase.Stage.ASSESSING,"the request is stored before the signature is committed, in its transaction");
   if(failRecording!=null)throw failRecording;
   recorded.add(pointId);
  }
 }
 static TriageAuthenticatedCommandGateway sending(TriageFakeAtomicStore store,Destination to){
  return new TriageAuthenticatedCommandGateway(new TriageCommandCoordinator(joining(store),TestPatientGates.ALLOW_ALL)).sendingSignedTo(to);
 }
 static final TriageAuthenticatedCommandGateway.Input SIGN_AND_SEND=TriageAuthenticatedCommandGateway.Input.reference("ASSESSMENT_ATTEST",POINT);
 static boolean refused(Class<? extends RuntimeException> kind,Runnable signature){
  try{signature.run();return false;}catch(RuntimeException thrown){return kind.isInstance(thrown);}
 }
 /** The stored case is as it was seeded: still being assessed, at its first revision, with no command recorded. */
 static void unsigned(TriageFakeAtomicStore store,String what){
  var c=store.cases.get(SCOPE);
  ok(c.stage()==TriageCase.Stage.ASSESSING&&c.revision()==1&&store.receipts.isEmpty()&&store.outbox.isEmpty(),what);
 }
 static boolean signed(TriageFakeAtomicStore store){return store.cases.get(SCOPE).stage()==TriageCase.Stage.ASSESSED&&store.cases.get(SCOPE).revision()==2;}

 static void theRequestToSendIsStoredWithTheSignatureAndOnlyOnce(){
  var store=new TriageFakeAtomicStore();store.seed(assessing());
  var to=new Destination(store);
  var followed=new ArrayList<TriageCase>();
  var gateway=sending(store,to).onTriageSigned((actor,after,now)->{ok(to.recorded.size()==1&&signed(store),"the queue is asked after the signature and its request are committed");followed.add(after);});
  var q=command(1);
  var result=gateway.execute(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,SCOPE,q,SIGN_AND_SEND);
  ok(!result.replay()&&result.revision()==2&&signed(store),"signed");
  ok(to.recorded.equals(List.of(POINT))&&followed.size()==1,"the request to send is stored once, with the signature");
  var replay=gateway.execute(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,SCOPE,q,SIGN_AND_SEND);
  ok(replay.replay()&&replay.revision()==2,"the repeat gets the first answer");
  ok(to.recorded.size()==1&&followed.size()==1,"a repeated signature stores no second request and moves nobody");
  // Signing without a point stores no request at all.
  var other=new TriageFakeAtomicStore();other.seed(assessing());
  var none=new Destination(other);
  sending(other,none).execute(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,SCOPE,command(1),TriageAuthenticatedCommandGateway.Input.simple("ASSESSMENT_ATTEST"));
  ok(signed(other)&&none.asked.isEmpty()&&none.recorded.isEmpty(),"sign only");
 }

 static void aRefusedDestinationRefusesTheSignatureAndStoresNothing(){
  var store=new TriageFakeAtomicStore();store.seed(assessing());
  var to=new Destination(store);to.refuse=new IllegalArgumentException("consultation point unknown or closed");
  var gateway=sending(store,to);
  ok(refused(IllegalArgumentException.class,()->gateway.execute(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,SCOPE,command(1),SIGN_AND_SEND)),"an unknown or closed point refuses the signature");
  unsigned(store,"a signature refused for its destination changes nothing");
  ok(to.recorded.isEmpty(),"and stores no request");
 }

 static void aSignatureRefusedForAnotherReasonStoresNothing(){
  var store=new TriageFakeAtomicStore();store.seed(assessing());
  var to=new Destination(store);
  var gateway=sending(store,to);
  ok(refused(TriageCommandConflict.class,()->gateway.execute(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,SCOPE,command(7),SIGN_AND_SEND)),"a stale revision is refused");
  unsigned(store,"a stale signature changes nothing");
  // A case the caller cannot see is answered as such even when the destination is wrong too: the destination's refusal is kept, not thrown first.
  to.refuse=new IllegalArgumentException("consultation point unknown or closed");
  var absent=new TriagePersistencePort.Scope(TriageWorkflowBatchesTest.T,TriageWorkflowBatchesTest.F,TriageWorkflowBatchesTest.P,TriageWorkflowBatchesTest.OTHER);
  ok(refused(SecurityException.class,()->gateway.execute(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,absent,command(1),SIGN_AND_SEND)),"a case that does not exist is answered before the destination");
  unsigned(store,"nothing was signed");
  ok(to.recorded.isEmpty(),"a refused signature stores no request");
 }

 static void whenTheRequestCannotBeStoredTheSignatureIsNotRecorded(){
  var store=new TriageFakeAtomicStore();store.seed(assessing());
  var to=new Destination(store);to.failRecording=new IllegalStateException("queue store down");
  var gateway=sending(store,to);
  var q=command(1);
  ok(refused(IllegalStateException.class,()->gateway.execute(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,SCOPE,q,SIGN_AND_SEND)),"the failure reaches the caller");
  unsigned(store,"signature and request are recorded together or not at all");
  // The same request again, once the store is back: it is carried out, not replayed.
  to.failRecording=null;
  var result=gateway.execute(TriageWorkflowBatchesTest.a,TriageWorkflowBatchesTest.e,SCOPE,q,SIGN_AND_SEND);
  ok(!result.replay()&&signed(store)&&to.recorded.equals(List.of(POINT)),"the retry signs and stores the request once");
 }

 static void withoutThePermissionToSendNothingIsAskedOrStored(){
  var store=new TriageFakeAtomicStore();store.seed(assessing());
  var to=new Destination(store);
  var gateway=sending(store,to);
  var signer=new org.medicuria.security.TrustedAccessContext(TriageWorkflowBatchesTest.T,TriageWorkflowBatchesTest.F,TriageWorkflowBatchesTest.A,Set.of("triage:assess","triage:sign","triage:read"),Set.of(TriageWorkflowBatchesTest.P));
  ok(refused(SecurityException.class,()->gateway.execute(signer,TriageWorkflowBatchesTest.e,SCOPE,command(1),SIGN_AND_SEND)),"signing rights alone do not send a patient to a doctor");
  unsigned(store,"nothing was signed");
  ok(to.asked.isEmpty()&&to.recorded.isEmpty(),"the destination is neither looked up nor written");
  // The same person signs the same assessment without a destination.
  ok(gateway.execute(signer,TriageWorkflowBatchesTest.e,SCOPE,command(1),TriageAuthenticatedCommandGateway.Input.simple("ASSESSMENT_ATTEST")).revision()==2,"sign only is still allowed");
 }

 static void ageInWholeYears(){
  LocalDate born=LocalDate.of(2000,3,10);
  ok(ConsultationPatientFacts.age(born,LocalDate.of(2026,3,9))==25,"the day before the birthday");
  ok(ConsultationPatientFacts.age(born,LocalDate.of(2026,3,10))==26,"on the birthday");
  ok(ConsultationPatientFacts.age(LocalDate.of(2026,12,1),LocalDate.of(2026,12,9))==0,"a newborn is 0 years");
  ok(ConsultationPatientFacts.age(LocalDate.of(2027,1,1),LocalDate.of(2026,12,9))==null,"a future birth date gives no age");
  ok(ConsultationPatientFacts.age(null,LocalDate.of(2026,12,9))==null,"no birth date gives no age");
  ok(ConsultationPatientFacts.months(LocalDate.of(2026,5,10),LocalDate.of(2026,12,9))==6,"a baby is counted in whole months");
  ok(ConsultationPatientFacts.months(LocalDate.of(2024,12,9),LocalDate.of(2026,12,9))==null,"from two years on the age is in years");
  ok(ConsultationPatientFacts.months(null,LocalDate.of(2026,12,9))==null,"an estimated age has no months");
 }
}
