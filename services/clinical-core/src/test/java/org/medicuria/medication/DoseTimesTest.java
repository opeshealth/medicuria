package org.medicuria.medication;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** The frequency of a signed ward order becomes dose times at the hospital's round times; what is not understood gives none. */
class DoseTimesTest {
 private static final ZoneId DOUALA=ZoneId.of("Africa/Douala"); // UTC+1 all year
 private static final Instant NOW=Instant.parse("2026-12-22T09:30:00Z"); // 10:30 in the hospital
 private static List<Instant> from(String frequency,String priority,Integer days){
  return DoseTimes.from(frequency,priority,days==null?null:BigDecimal.valueOf(days),days==null?null:"d",NOW,NOW,DoseTimes.DEFAULT,DOUALA);
 }
 @Test void routineOrdersFollowTheRounds(){
  assertEquals(List.of("2026-12-22T19:00:00Z","2026-12-23T07:00:00Z"),from("BID","routine",1).stream().map(Instant::toString).toList(),"20:00 today and 08:00 tomorrow, until the course ends");
  assertEquals(9,from("three times daily","routine",3).size());
  assertEquals("2026-12-22T21:00:00Z",from("HS","routine",1).getFirst().toString());
 }
 @Test void theCourseGivesTheNumberOfDoses(){
  assertEquals(6,from("TWICE_DAILY","routine",3).size());
  assertEquals(14,from("ONCE_DAILY","routine",null).size(),"no duration: the days ahead of the setting");
 }
 @Test void anUrgentOrderStartsNow(){
  var t=from("Q8H","urgent",1);
  assertEquals(List.of(NOW,NOW.plusSeconds(8*3600),NOW.plusSeconds(16*3600)),t);
  assertEquals(List.of(NOW),from("STAT","stat",null));
 }
 /** What the prescriber is shown before the signature is what the signed order then gets. */
 @Test void theFirstDoseIsShownBeforeTheSignature(){
  for(String f:List.of("QD","BID","TID","QID","Q6H","HS","STAT"))for(String p:List.of("routine","asap"))
   assertEquals(from(f,p,null).getFirst(),DoseTimes.first(f,p,NOW,DoseTimes.DEFAULT,DOUALA),f+" "+p);
  assertEquals(NOW,DoseTimes.first("QD","asap",NOW,DoseTimes.DEFAULT,DOUALA));
  assertEquals("2026-12-23T07:00:00Z",DoseTimes.first("QD","routine",NOW,DoseTimes.DEFAULT,DOUALA).toString(),"08:00 the next morning");
  assertEquals(DoseTimes.first("AT-BEDTIME","routine",NOW,DoseTimes.DEFAULT,DOUALA),DoseTimes.first("AT-BEDTIME","asap",NOW,DoseTimes.DEFAULT,DOUALA),"nothing to choose");
  assertNull(DoseTimes.first("WEEKLY","routine",NOW,DoseTimes.DEFAULT,DOUALA));
 }
 @Test void anAsNeededDoseIsTooSoonBeforeItsInterval(){
  assertEquals(Duration.ofHours(4),DoseTimes.interval("EVERY_4_HOURS"));assertEquals(Duration.ofHours(8),DoseTimes.interval("TID"));assertNull(DoseTimes.interval("PRN"));assertNull(DoseTimes.interval("STAT"));
  assertTrue(MedicationDoses.tooSoon("Q6H",NOW.minusSeconds(3600),NOW));assertFalse(MedicationDoses.tooSoon("Q6H",NOW.minusSeconds(6*3600),NOW));
  assertFalse(MedicationDoses.tooSoon("Q6H",null,NOW));assertTrue(MedicationDoses.tooSoon("STAT",NOW.minusSeconds(90*3600),NOW),"ordered once");
  assertFalse(MedicationDoses.tooSoon("PRN",NOW,NOW),"no interval is written: the last time given is shown, nothing is claimed");
 }
 private static List<Instant> after(String frequency,String priority,Instant last){
  return DoseTimes.from(frequency,priority,BigDecimal.ONE,"d",NOW,last,NOW,DoseTimes.DEFAULT,DOUALA);
 }
 @Test void theNextDosesGoOnFromTheLastDueTime(){
  Instant last=NOW.minusSeconds(3*3600);
  assertEquals(last.plusSeconds(8*3600),after("Q8H","urgent",last).getFirst(),"never earlier than one interval after the last one");
  assertEquals(NOW,after("Q8H","urgent",NOW.minusSeconds(20*3600)).getFirst(),"never earlier than now");
  assertEquals("2026-12-22T13:00:00Z",after("Q6H","routine",Instant.parse("2026-12-22T07:00:00Z")).getFirst().toString());
 }
 @Test void everyFewHoursIsCountedFromTheMorningRound(){
  assertEquals("2026-12-22T13:00:00Z",from("Q6H","routine",1).getFirst().toString(),"08:00, 14:00, 20:00, 02:00");
 }
 @Test void whatIsNotUnderstoodGivesNoTimes(){
  assertTrue(from("WHEN_THE_DOCTOR_SAYS","routine",3).isEmpty());assertFalse(DoseTimes.understood("WHEN_THE_DOCTOR_SAYS"));
  assertTrue(DoseTimes.from("BID","routine",BigDecimal.ONE,"moon",NOW,NOW,DoseTimes.DEFAULT,DOUALA).isEmpty());
 }
 @Test void aFinishedCourseHasNoMoreDoses(){
  assertTrue(DoseTimes.from("BID","routine",BigDecimal.TWO,"d",NOW.minusSeconds(3*86400),NOW,DoseTimes.DEFAULT,DOUALA).isEmpty());
 }
 @Test void roundTimesAreCheckedBeforeTheyAreKept(){
  for(String bad:List.of("","8:00","24:00","20:00,08:00","08:00,08:00"))assertThrows(IllegalArgumentException.class,()->DoseTimes.parse(bad),bad);
 }
}
