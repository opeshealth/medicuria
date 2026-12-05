package org.medicuria.triage;
import org.medicuria.security.*;
import java.time.*;
import java.util.*;
/**
 * Maker-checker on M03 priority (triage audit 2026-12-05 HIGH-1): whoever signed the assessment may not set its clinician priority,
 * except on an emergency case. Also LOW-9: the public gateway constructor refuses missing payment/acuity collaborators.
 */
public final class TriageSeparationOfDutiesTest {
 static final UUID T=TriageWorkflowBatchesTest.T,F=TriageWorkflowBatchesTest.F,P=TriageWorkflowBatchesTest.P,A=TriageWorkflowBatchesTest.A,OTHER=TriageWorkflowBatchesTest.OTHER,CASE=TriageWorkflowBatchesTest.CASE;
 static final Instant NOW=TriageWorkflowBatchesTest.NOW;
 static final TrustedAccessContext a=TriageWorkflowBatchesTest.a;
 static final TrustedClinicalAccessEvidence e=TriageWorkflowBatchesTest.e;
 static final TriagePriorityService priority=new TriagePriorityService();
 static int checks=0;
 static void ok(boolean c,String m){checks++;if(!c)throw new AssertionError(m);}
 static TriageCase assessed(Map<String,String> md,String escalation){return TriageWorkflowBatchesTest.special(TriageCase.Stage.ASSESSED,md,escalation,false,false,Map.of());}
 static TriageCommand cmd(TriageCase c){return new TriageCommand(UUID.randomUUID(),A,NOW,c.revision(),"reviewed reason");}
 static String refusal(Runnable r){try{r.run();return null;}catch(TriageRoutineCallRefused x){return x.code();}}

 static void sameSignerRefused(){
  var c=assessed(Map.of("attestedBy",A.toString()),null);
  ok(TriagePriorityService.MAKER_CHECKER.equals(refusal(()->priority.setClinicianPriority(a,e,c,cmd(c),"P2"))),"signer must not set priority");
  var unknown=assessed(Map.of(),null);
  ok(TriagePriorityService.MAKER_CHECKER.equals(refusal(()->priority.setClinicianPriority(a,e,unknown,cmd(unknown),"P2"))),"unknown signer fails closed");
 }
 static void differentUserAllowed(){
  var c=assessed(Map.of("attestedBy",OTHER.toString()),null);
  var after=priority.setClinicianPriority(a,e,c,cmd(c),"P2");
  ok(after.stage()==TriageCase.Stage.PRIORITIZED&&"P2".equals(after.clinicianPriority()),"second clinician sets priority");
  ok(A.toString().equals(after.metadata().get("prioritySetBy"))&&!after.metadata().containsKey("prioritySignerOverride"),"no override recorded");
 }
 static void emergencyUnaffected(){
  for(var c:List.of(assessed(Map.of("attestedBy",A.toString(),"intakeKind","EMERGENCY_PROVISIONAL"),null),
    assessed(Map.of("attestedBy",A.toString(),"firstLook","EMERGENCY"),null),
    assessed(Map.of("attestedBy",A.toString()),"manual escalation"))){
   var after=priority.setClinicianPriority(a,e,c,cmd(c),"P1");
   ok(after.stage()==TriageCase.Stage.PRIORITIZED,"emergency never waits for a second clinician");
   ok("EMERGENCY".equals(after.metadata().get("prioritySignerOverride")),"self-approval is visible in audit");
  }
 }
 static void gatewayRefusesSameSignerWithConflictCode(){
  var c=assessed(Map.of("attestedBy",A.toString()),null);
  var store=new TriageFakeAtomicStore();store.seed(c);
  var gw=new TriageAuthenticatedCommandGateway(new TriageCommandCoordinator(store,TestPatientGates.ALLOW_ALL));
  var scope=new TriagePersistencePort.Scope(T,F,P,CASE);
  String code=refusal(()->gw.execute(a,e,scope,cmd(c),TriageAuthenticatedCommandGateway.Input.text("CLINICIAN_PRIORITY_SET","P2")));
  ok(TriagePriorityService.MAKER_CHECKER.equals(code),"gateway surfaces maker_checker_required");
  ok(store.cases.get(scope).revision()==c.revision()&&store.audits.isEmpty()&&store.outbox.isEmpty(),"refusal writes nothing");
 }
 static void productionConstructorFailsClosed(){
  var co=new TriageCommandCoordinator(new TriageFakeAtomicStore(),TestPatientGates.ALLOW_ALL);
  TriageAcuityPolicy.Source src=x->Optional.empty();
  for(Runnable r:List.<Runnable>of(()->new TriageAuthenticatedCommandGateway(co,null,TriagePaymentClearance.UNCONFIGURED),()->new TriageAuthenticatedCommandGateway(co,src,null))){
   try{r.run();ok(false,"null collaborator accepted");}catch(NullPointerException expected){checks++;}
  }
  new TriageAuthenticatedCommandGateway(co,src,TriagePaymentClearance.UNCONFIGURED);checks++;
 }
 public static void main(String[] args){
  sameSignerRefused();differentUserAllowed();emergencyUnaffected();gatewayRefusesSameSignerWithConflictCode();productionConstructorFailsClosed();
  System.out.println("TriageSeparationOfDutiesTest PASS checks="+checks);
 }
}
