package org.medicuria.triage;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;

/** The settings kept by name (ArrivalOption) and the observation plan of an emergency case, without a database. Synthetic values only. */
class ArrivalOptionTest {
 private static Map<String,String> word(String code){return Map.of("code",code,"en"," Power cut ","fr","Coupure de courant");}
 private static void refused(ArrivalOption option,Object value){assertThrows(IllegalArgumentException.class,()->option.checked(value));}

 @Test void ownWordsAreCodesWithBothLabelsBesideTheStandardOnes(){
  var kept=ArrivalOption.SCAN_REASONS.checked(List.of(word("POWER_CUT")));
  assertEquals(List.of(Map.of("code","POWER_CUT","en","Power cut","fr","Coupure de courant")),kept);
  assertTrue(ArrivalOption.SCAN_REASONS.has(Map.of("scanReasons",kept),"POWER_CUT"));assertFalse(ArrivalOption.SCAN_REASONS.has(Map.of("scanReasons",kept),"POWER"));
  assertEquals(List.of(),ArrivalOption.SCAN_REASONS.checked(""));assertEquals(List.of(),ArrivalOption.SCAN_REASONS.checked(null));
  refused(ArrivalOption.SCAN_REASONS,List.of(word("SCANNER_UNAVAILABLE")));
  refused(ArrivalOption.SCAN_REASONS,List.of(word("POWER_CUT"),word("POWER_CUT")));
  refused(ArrivalOption.SCAN_REASONS,List.of(word("power cut")));
  refused(ArrivalOption.SCAN_REASONS,List.of(Map.of("code","POWER_CUT","en","Power cut")));
  refused(ArrivalOption.SCAN_REASONS,List.of(Map.of("code","POWER_CUT","en","x".repeat(61),"fr","Coupure")));
  refused(ArrivalOption.SCAN_REASONS,"POWER_CUT");
  var many=new ArrayList<Map<String,String>>();for(int i=0;i<21;i++)many.add(word("WORD_"+i));
  refused(ArrivalOption.SCAN_REASONS,many);
 }
 @Test void withoutAChoiceEverythingStaysAsBefore(){
  var in=ArrivalOption.withDefaults(Map.of());
  for(String list:List.of("observationAnswers","scanReasons","newbornCare","queueRemoveReasons"))assertEquals(List.of(),in.get(list),list);
  assertEquals(20,in.get("selfCheckinsPerMinute"));assertEquals(20,in.get("directorNoteVisits"));assertEquals(30,in.get("triageWaitAttentionMinutes"));assertEquals(60,in.get("triageWaitLateMinutes"));
  refused(ArrivalOption.SELF_CHECKINS_PER_MINUTE,4);refused(ArrivalOption.DIRECTOR_NOTE_VISITS,101);
 }
 /** The plan written with the bed stays through a change of bed and ends with the observation. */
 @Test void theObservationPlanLastsAsLongAsTheObservation(){
  Instant now=Instant.parse("2026-12-27T08:00:00Z");UUID one=UUID.randomUUID(),patient=UUID.randomUUID(),staff=UUID.randomUUID();
  var steps=new ArrayList<EmergencyCaseEvents.Event>();
  steps.add(new EmergencyCaseEvents.Event(UUID.randomUUID(),one,patient,"STAGE","OBSERVATION",null,staff,now));
  steps.add(new EmergencyCaseEvents.Event(UUID.randomUUID(),one,patient,"OBS_BED","OBS 1","Synthetic plan",staff,now.plusSeconds(1)));
  steps.add(new EmergencyCaseEvents.Event(UUID.randomUUID(),one,patient,"OBS_BED","OBS 2",null,staff,now.plusSeconds(2)));
  assertEquals("Synthetic plan",EmergencyCaseEvents.fold(steps,now,ids->Map.of()).cases().getFirst().observationPlan());
  steps.add(new EmergencyCaseEvents.Event(UUID.randomUUID(),one,patient,"STAGE","TREATMENT",null,staff,now.plusSeconds(3)));
  assertNull(EmergencyCaseEvents.fold(steps,now,ids->Map.of()).cases().getFirst().observationPlan());
 }
}
