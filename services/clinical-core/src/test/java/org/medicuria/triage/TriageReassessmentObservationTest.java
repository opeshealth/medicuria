package org.medicuria.triage;
import java.util.*;
import static org.medicuria.triage.TriageWorkflowBatchesTest.a;
import static org.medicuria.triage.TriageWorkflowBatchesTest.e;
import static org.medicuria.triage.TriageWorkflowBatchesTest.assessment;
import static org.medicuria.triage.TriageWorkflowBatchesTest.cmd;
import static org.medicuria.triage.TriageWorkflowBatchesTest.special;
import static org.medicuria.triage.TriageWorkflowBatchesTest.NOW;
import static org.medicuria.triage.TriageWorkflowBatchesTest.A;

/**
 * Repeat-triage readings (slice S7): a signed case takes structured observations while a reassessment is in
 * progress (started, not yet completed), and at no other time after signing. The signed first assessment's
 * readings are append-only: ids stay unique and replaces stays null.
 */
public final class TriageReassessmentObservationTest {
 private TriageReassessmentObservationTest(){}
 static void yes(boolean ok,String message){if(!ok)throw new AssertionError(message);}
 static void refused(Runnable task,String message){try{task.run();}catch(IllegalStateException|IllegalArgumentException expected){return;}throw new AssertionError(message);}
 static TriageCase.Observation reading(){return new TriageCase.Observation(UUID.randomUUID(),"HEART_RATE","80","/min",NOW.minusSeconds(60),A,null);}
 public static void main(String[] args){
  var started=Map.of("reassessmentRequestedAt",NOW.minusSeconds(300).toString(),"reassessmentStartedAt",NOW.minusSeconds(120).toString());
  // 1) While the repeat triage is in progress, a reading is appended; stage and signature do not move.
  for(var stage:new TriageCase.Stage[]{TriageCase.Stage.ASSESSED,TriageCase.Stage.PRIORITIZED,TriageCase.Stage.ASSIGNED}){
   TriageCase c=special(stage,started,null,false,false,Map.of());
   var obs=reading();
   TriageCase after=assessment.recordObservation(a,e,c,cmd(c),obs);
   yes(after.observations().size()==1&&after.observations().containsKey(obs.id()),"repeat reading was not appended in "+stage);
   yes(after.stage()==stage&&after.assessedSigned(),"repeat reading moved the signed case in "+stage);
   yes(after.revision()==2&&"OBSERVATION_RECORD".equals(after.changes().get(0).operation()),"repeat reading not audited in "+stage);
   yes(TriageAudit.verify(after),"audit chain broken in "+stage);
  }
  // 2) Without a started reassessment, a signed case still takes no new readings.
  for(var stage:new TriageCase.Stage[]{TriageCase.Stage.ASSESSED,TriageCase.Stage.PRIORITIZED,TriageCase.Stage.ASSIGNED}){
   TriageCase c=special(stage,Map.of(),null,false,false,Map.of());
   var obs=reading();
   refused(()->assessment.recordObservation(a,e,c,cmd(c),obs),"signed case accepted a reading without a started reassessment in "+stage);
  }
  // 3) After completion the window closes: no started marker, so readings are refused again.
  TriageCase completed=special(TriageCase.Stage.PRIORITIZED,Map.of("reassessmentRequestedAt",NOW.minusSeconds(300).toString()),null,false,false,Map.of());
  var late=reading();
  refused(()->assessment.recordObservation(a,e,completed,cmd(completed),late),"reading accepted after the reassessment window closed");
  // 4) The first assessment is unchanged: ASSESSING still records, and an id used once cannot be reused.
  TriageCase assessing=special(TriageCase.Stage.ASSESSING,Map.of(),null,false,false,Map.of());
  var first=reading();
  TriageCase recorded=assessment.recordObservation(a,e,assessing,cmd(assessing),first);
  refused(()->assessment.recordObservation(a,e,recorded,cmd(recorded),first),"a reading id was accepted twice");
  System.out.println("TriageReassessmentObservationTest PASS repeat-triage readings append only while a reassessment is in progress");
 }
}
