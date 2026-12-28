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
 static TriageCase.Observation of(String[] x,UUID replaces){return new TriageCase.Observation(UUID.randomUUID(),x[0],x[1],x[2],NOW.minusSeconds(60),A,replaces);}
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
  // 5) A whole set of vital signs is one step of the case: one revision, one event, every reading.
  TriageCase open=special(TriageCase.Stage.ASSESSING,Map.of(),null,false,false,Map.of());
  var set=List.of(reading(),reading(),reading());
  TriageCase saved=assessment.recordObservationSet(a,e,open,cmd(open),set);
  yes(saved.observations().size()==3&&saved.revision()==open.revision()+1&&saved.changes().size()==open.changes().size()+1,"a set is not one step");
  yes("OBSERVATION_SET".equals(saved.changes().getLast().operation())&&TriageAudit.verify(saved),"a set is not audited");
  // 6) All or nothing: one refused reading (taken in the future, or used twice) refuses the set, and the case is untouched.
  var ahead=new TriageCase.Observation(UUID.randomUUID(),"SPO2_ROOM_AIR","97","%",NOW.plusSeconds(3600),A,null);
  refused(()->assessment.recordObservationSet(a,e,open,cmd(open),List.of(reading(),ahead)),"a set with a reading of the future was accepted");
  refused(()->assessment.recordObservationSet(a,e,open,cmd(open),List.of(first,first)),"a set with the same reading twice was accepted");
  refused(()->assessment.recordObservationSet(a,e,open,cmd(open),List.of()),"an empty set was accepted");
  yes(open.observations().isEmpty(),"a refused set left a reading behind");
  // 7) The wire: a set is read with its command, and is refused where it does not belong.
  String one="{\"id\":\"22222222-2222-4222-8222-222222222222\",\"code\":\"HEART_RATE\",\"value\":\"80\",\"unit\":\"/min\",\"takenAt\":\"2026-12-25T08:00:00Z\"}";
  var body=TriageStrictJson.parse(("{\"action\":\"OBSERVATION_SET\",\"observations\":["+one+","+one+"]}").getBytes(java.nio.charset.StandardCharsets.UTF_8));
  yes(((List<?>)body.get("observations")).size()==2,"the set of the request was not read");
  refused(()->TriageStrictJson.parse("{\"observations\":[]}".getBytes(java.nio.charset.StandardCharsets.UTF_8)),"an empty set was read");
  refused(()->TriageStrictJson.parse("{\"observations\":[\"x\"]}".getBytes(java.nio.charset.StandardCharsets.UTF_8)),"a set of texts was read");
  yes("triage:assess".equals(TriageAuthenticatedCommandGateway.capability("OBSERVATION_SET")),"a set needs another right than a reading");
  // 8) What no living person can have is refused, alone, in a set and as a correction; what is unusual but possible is recorded.
  for(String[] bad:new String[][]{{"BODY_TEMPERATURE","55","°C"},{"BODY_TEMPERATURE","45,1","°C"},{"SPO2_ROOM_AIR","150","%"},{"SPO2_ON_OXYGEN","100.5","%"}}){
   refused(()->assessment.recordObservation(a,e,open,cmd(open),of(bad,null)),"an impossible reading was recorded: "+bad[0]+" "+bad[1]);
   refused(()->assessment.recordObservationSet(a,e,open,cmd(open),List.of(reading(),of(bad,null))),"a set with an impossible reading was recorded: "+bad[0]+" "+bad[1]);
  }
  for(String[] rare:new String[][]{{"BODY_TEMPERATURE","45","°C"},{"BODY_TEMPERATURE","24","°C"},{"SPO2_ROOM_AIR","100","%"},{"SPO2_ROOM_AIR","0","%"},{"HEART_RATE","0","/min"},{"BP_SYSTOLIC","310","mmHg"}})
   yes(assessment.recordObservation(a,e,open,cmd(open),of(rare,null)).observations().size()==1,"an unusual but possible reading was refused: "+rare[0]+" "+rare[1]);
  var warm=of(new String[]{"BODY_TEMPERATURE","37","°C"},null);
  TriageCase warmed=assessment.recordObservation(a,e,open,cmd(open),warm);
  refused(()->assessment.correctObservation(a,e,warmed,cmd(warmed),of(new String[]{"BODY_TEMPERATURE","55","°C"},warm.id())),"a correction to an impossible value was recorded");
  yes(assessment.correctObservation(a,e,warmed,cmd(warmed),of(new String[]{"BODY_TEMPERATURE","38","°C"},warm.id())).observations().size()==2,"a possible correction was refused");
  System.out.println("TriageReassessmentObservationTest PASS repeat-triage readings append only while a reassessment is in progress");
 }
}
