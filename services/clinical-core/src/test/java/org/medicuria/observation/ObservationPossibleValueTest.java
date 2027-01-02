package org.medicuria.observation;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** Launch test IP2: the ward round recorded a temperature of 50. Every capture of a vital sign asks the same rule as triage. */
final class ObservationPossibleValueTest {
 private final UUID t=UUID.randomUUID(),f=UUID.randomUUID();private final Instant now=Instant.parse("2027-01-02T10:00:00Z");
 private ObservationAdmissionGuard.Decision ask(String operation,String code,String unit,String value,boolean released){
  return new ObservationAdmissionGuard(null,null,null,(a,b)->false).evaluate(t,f,operation,
   Map.of("observationId",UUID.randomUUID().toString(),"code",code,"unit",unit,"value",value,"measuredAt","2027-01-02T09:59:00Z"),now,released);
 }
 private void refused(ObservationAdmissionGuard.Decision d){assertEquals(ObservationAdmissionGuard.Outcome.REJECT,d.outcome());assertEquals("IMPOSSIBLE_VALUE",d.reasonCode());}
 @Test void aValueNobodyCanHaveIsRefused(){
  for(String[] r:new String[][]{{"BODY_TEMPERATURE","\u00b0C","50"},{"BODY_TEMPERATURE","\u00b0C","12"},{"BP_SYSTOLIC","mmHg","301"},{"BP_DIASTOLIC","mmHg","201"},
    {"HEART_RATE","/min","400"},{"RESPIRATORY_RATE","/min","151"},{"SPO2","%","101"},{"SPO2_ROOM_AIR","%","150"},{"SPO2_ON_OXYGEN","%","-1"}})
   refused(ask("observation.capture_numeric",r[0],r[1],r[2],false));
 }
 @Test void aCorrectionAndAReleasedReadingAreRefusedToo(){
  refused(ask("observation.capture_correction","BODY_TEMPERATURE","\u00b0C","50",false));
  refused(ask("observation.capture_numeric","BODY_TEMPERATURE","\u00b0C","50",true));
 }
 @Test void anExtremeButPossibleValueIsRecorded(){
  for(String[] r:new String[][]{{"HEART_RATE","/min","0"},{"RESPIRATORY_RATE","/min","96"},{"BODY_TEMPERATURE","\u00b0C","26"},{"BODY_TEMPERATURE","\u00b0C","45"},{"SPO2","%","100"},{"URINE_OUTPUT","mL","900"}})
   assertEquals(ObservationAdmissionGuard.Outcome.ADMIT,ask("observation.capture_numeric",r[0],r[1],r[2],false).outcome(),r[0]+" "+r[2]);
 }
}
