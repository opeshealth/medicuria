package org.medicuria.operations.mortuary;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.WorkflowViolation;

/** Launch test MO1: the intake keeps the day the body came and what the death paper says. No database: only the fields the register accepts. SYNTHETIC values. */
final class MortuaryIntakeFieldsTest {
 private static Map<String,String> intake(String... more){
  var f=new HashMap<String,String>(Map.of("sex","Female","from","Medicine","authorisingDocument","Death record","belongings","None","timeReceived","05:00"));
  for(int i=0;i<more.length;i+=2)f.put(more[i],more[i+1]);
  return f;
 }
 private static String code(Map<String,String> f){try{MortuaryRegisterStore.clean("INTAKE",f);return "NO_ERROR";}catch(WorkflowViolation v){return v.getMessage();}}

 @Test void anIntakeWithoutTheNewFieldsIsStillAccepted(){
  var out=MortuaryRegisterStore.clean("INTAKE",intake());
  assertEquals("FEMALE",out.get("sex"));
  assertFalse(out.containsKey("dateReceived"));
  assertFalse(out.containsKey("causeOfDeath"));
 }
 @Test void theDayReceivedAndTheDeathPaperAreKept(){
  var out=MortuaryRegisterStore.clean("INTAKE",intake("dateReceived","2026-12-28","dateOfDeath","2026-12-27","timeOfDeath","23:40","causeOfDeath"," Road accident "));
  assertEquals("2026-12-28",out.get("dateReceived"));
  assertEquals("2026-12-27",out.get("dateOfDeath"));
  assertEquals("23:40",out.get("timeOfDeath"));
  assertEquals("Road accident",out.get("causeOfDeath"));
 }
 @Test void aDayThatIsNotInTheCalendarOrATimeThatIsNotOneIsRefused(){
  assertEquals("invalid_mortuary_record",code(intake("dateReceived","28/12/2026")));
  assertEquals("invalid_mortuary_record",code(intake("dateReceived","2026-02-30")));
  assertEquals("invalid_mortuary_record",code(intake("dateOfDeath","2026-13-01")));
  assertEquals("invalid_mortuary_record",code(intake("dateOfDeath","2026-12-27","timeOfDeath","24:00")));
 }
 @Test void aDeathIsNeverAfterTheDayTheBodyCameAndATimeOfDeathNeedsItsDay(){
  assertEquals("invalid_mortuary_record",code(intake("dateReceived","2026-12-27","dateOfDeath","2026-12-28")));
  assertEquals("invalid_mortuary_record",code(intake("timeOfDeath","10:00")));
  assertEquals("NO_ERROR",code(intake("dateReceived","2026-12-28","dateOfDeath","2026-12-28")));
 }
 @Test void theNewFieldsBelongToTheIntakeOnly(){
  var move=new HashMap<String,String>(Map.of("name","S","from","A","to","B","sealNumber","S","condition","N"));
  move.put("causeOfDeath","x");
  assertThrows(WorkflowViolation.class,()->MortuaryRegisterStore.clean("MOVE",move));
  assertEquals("invalid_mortuary_record",code(intake("causeOfDeath","x".repeat(301))));
 }
}
