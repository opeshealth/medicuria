package org.medicuria.triage;
import java.util.UUID;
import static org.medicuria.triage.TriageWorkflowBatchesTest.a;
import static org.medicuria.triage.TriageWorkflowBatchesTest.e;
import static org.medicuria.triage.TriageWorkflowBatchesTest.assessment;
import static org.medicuria.triage.TriageWorkflowBatchesTest.cmd;
import static org.medicuria.triage.TriageWorkflowBatchesTest.special;
import static org.medicuria.triage.TriageWorkflowBatchesTest.NOW;
import static org.medicuria.triage.TriageWorkflowBatchesTest.A;

/** Launch test T1: a reading no living person can have is refused by the service; an extreme but possible one is recorded. */
public final class TriageVitalLimitsTest {
 private TriageVitalLimitsTest(){}
 static TriageCase.Observation reading(String code,String value,String unit){return new TriageCase.Observation(UUID.randomUUID(),code,value,unit,NOW.minusSeconds(60),A,null);}
 static boolean refused(TriageCase.Observation obs){
  TriageCase c=special(TriageCase.Stage.ASSESSING,java.util.Map.of(),null,false,false,java.util.Map.of());
  try{assessment.recordObservation(a,e,c,cmd(c),obs);return false;}catch(IllegalArgumentException expected){return "observation value impossible".equals(expected.getMessage());}
 }
 static void yes(boolean ok,String message){if(!ok)throw new AssertionError(message);}
 public static void main(String[] args){
  yes(refused(reading("BODY_TEMPERATURE","55","\u00b0C")),"a temperature of 55 was recorded");
  yes(refused(reading("BODY_TEMPERATURE","12","\u00b0C")),"a temperature of 12 was recorded");
  yes(refused(reading("SPO2_ROOM_AIR","150","%")),"a saturation of 150 % was recorded");
  yes(refused(reading("SPO2_ON_OXYGEN","101","%")),"a saturation of 101 % on oxygen was recorded");
  yes(refused(reading("HEART_RATE","400","/min")),"a pulse of 400 was recorded");
  yes(refused(reading("BP_SYSTOLIC","301","mmHg")),"a systolic pressure of 301 was recorded");
  yes(refused(reading("RESPIRATORY_RATE","-1","/min")),"a negative breathing rate was recorded");
  yes(!refused(reading("HEART_RATE","0","/min")),"a pulse of 0 (arrest) must be recorded");
  yes(!refused(reading("BODY_TEMPERATURE","41,5","\u00b0C")),"a temperature of 41.5 must be recorded");
  yes(!refused(reading("SPO2_ROOM_AIR","100","%")),"a saturation of 100 % must be recorded");
  yes(!refused(reading("BODY_WEIGHT","72","kg")),"a weight is not judged here");
  System.out.println("TriageVitalLimitsTest: all checks passed");
 }
}
