package org.medicuria.scheduling;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.medicuria.scheduling.SchedulingStatisticsReport.Period;
import org.medicuria.scheduling.SchedulingStatisticsReport.Refusal;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.scheduling.SchedulingStatisticsReport.by;

/** The statistician contract document, period rules and the appointment tally, without a database. */
class SchedulingStatisticsReportTest{
 private static Refusal refused(String from,String to,String zone){return assertThrows(Refusal.class,()->Period.parse(from,to,zone));}

 @Test void aPeriodIsInclusiveLocalDatesAndAHalfOpenInstantRange(){
  Period p=Period.parse("2026-12-01","2026-12-08","Africa/Douala");
  assertEquals(Instant.parse("2026-11-30T23:00:00Z"),p.start());
  assertEquals(Instant.parse("2026-12-08T23:00:00Z"),p.end());
  assertEquals(8,p.days());assertEquals("2026-12-08",p.day(7).toString());
  assertEquals("UTC",Period.parse("2026-12-01","2026-12-01",null).zone().getId(),"a missing zone is UTC");
  assertEquals(366,Period.parse("2028-01-01","2028-12-31","UTC").days());
  Period paris=Period.parse("2026-03-28","2026-03-30","Europe/Paris"); // 29 March 2026 has 23 hours in Paris
  assertEquals("{\"2026-03-27T23:00:00Z\",\"2026-03-28T23:00:00Z\",\"2026-03-29T22:00:00Z\"}",paris.dayStartsLiteral());
 }
 @Test void invalidPeriodsAndZonesAreRefusedWith400(){
  for(String[] bad:new String[][]{{null,"2026-12-01"},{"2026-12-01",null},{"2026-12-02","2026-12-01"},{"01/12/2026","2026-12-02"},{"2026-01-01","2027-01-02"}}){
   Refusal r=refused(bad[0],bad[1],"UTC");
   assertEquals("invalid_period",r.code(),bad[0]+".."+bad[1]);assertEquals(400,r.status());
  }
  for(String bad:new String[]{"Mars/Olympus","+02:00","UTC+1"}){
   Refusal r=refused("2026-12-01","2026-12-01",bad);
   assertEquals("invalid_zone",r.code(),bad);assertEquals(400,r.status());
  }
 }

 @SuppressWarnings("unchecked")
 @Test void theDocumentHasTheContractShapeWithDecimalStringsAndUndefinedRates(){
  Period p=Period.parse("2026-12-01","2026-12-08","Africa/Douala");
  Map<String,Object> doc=new SchedulingStatisticsReport("appointments")
   .indicator("appointments.booked","Appointments booked","Rendez-vous pris","COUNT","EVENTS")
   .indicator("appointments.no_show_rate","No-show rate","Taux d'absence","PERCENT","EVENTS")
   .count("appointments.booked",by(),0)
   .count("appointments.booked",by("clinic","CLINIC_GEN"),12)
   .percent("appointments.no_show_rate",by(),1,8)
   .percent("appointments.no_show_rate",by("category","ROOM"),0,0)
   .notCaptured("appointments.walk_ins","Walk-ins","Sans rendez-vous","NO_SOURCE_FIELD")
   .quality("appointments.not_closed_24h_after_slot","Not closed","Non clôturés",2)
   .build(p,Instant.parse("2026-12-08T11:02:00.500Z"));
  assertEquals(List.of("area","from","to","zone","cutoff","indicators","rows","notCaptured","quality"),List.copyOf(doc.keySet()));
  assertEquals("appointments",doc.get("area"));assertEquals("Africa/Douala",doc.get("zone"));assertEquals("2026-12-08T11:02:00Z",doc.get("cutoff"));
  assertEquals(Map.of("key","appointments.booked","en","Appointments booked","fr","Rendez-vous pris","unit","COUNT","counts","EVENTS"),((List<Map<String,Object>>)doc.get("indicators")).get(0));
  var rows=(List<Map<String,Object>>)doc.get("rows");
  assertEquals(List.of("indicator","breakdown","value","numerator","denominator","status"),List.copyOf(rows.get(0).keySet()));
  assertEquals("0",rows.get(0).get("value"));assertEquals(Map.of(),rows.get(0).get("breakdown"));assertEquals("OBSERVED",rows.get(0).get("status"));
  assertNull(rows.get(0).get("numerator"));assertNull(rows.get(0).get("denominator"));
  assertEquals("12",rows.get(1).get("value"));assertEquals(Map.of("clinic","CLINIC_GEN"),rows.get(1).get("breakdown"));
  assertEquals("12.50",rows.get(2).get("value"));assertEquals("1",rows.get(2).get("numerator"));assertEquals("8",rows.get(2).get("denominator"));
  assertNull(rows.get(3).get("value"));assertEquals("UNDEFINED",rows.get(3).get("status"));
  assertEquals("0",rows.get(3).get("numerator"));assertEquals("0",rows.get(3).get("denominator"));
  assertEquals(List.of(Map.of("key","appointments.walk_ins","en","Walk-ins","fr","Sans rendez-vous","reason","NO_SOURCE_FIELD")),doc.get("notCaptured"));
  assertEquals(List.of(Map.of("key","appointments.not_closed_24h_after_slot","en","Not closed","fr","Non clôturés","count",2L)),doc.get("quality"));
  assertEquals("1000000000000",SchedulingStatisticsReport.decimal(new BigDecimal("1E+12")),"never exponent notation");
 }
 @Test void theBuilderRefusesAnythingOutsideTheContractVocabulary(){
  SchedulingStatisticsReport r=new SchedulingStatisticsReport("appointments").indicator("appointments.a","A","A","COUNT","EVENTS");
  assertThrows(IllegalArgumentException.class,()->r.indicator("appointments.a","A","A","COUNT","EVENTS"),"declared twice");
  assertThrows(IllegalArgumentException.class,()->r.indicator("pharmacy.b","B","B","COUNT","EVENTS"),"another area");
  assertThrows(IllegalArgumentException.class,()->r.indicator("appointments.b","B","B","COUNT","PATIENTS"));
  assertThrows(IllegalArgumentException.class,()->r.count("appointments.undeclared",by(),1));
  assertThrows(IllegalArgumentException.class,()->r.count("appointments.a",by("patient","x"),1),"only the contract breakdown keys");
  r.count("appointments.a",by("date","2026-12-01"),1);
  assertThrows(IllegalArgumentException.class,()->r.count("appointments.a",by("date","2026-12-01"),2),"one row per indicator and breakdown");
  assertThrows(IllegalArgumentException.class,()->r.notCaptured("appointments.x","X","X","UNKNOWN_REASON"));
 }

 @Test void aStatisticWithNoRecordIsUndefinedAndNeverZero(){
  SchedulingStatisticsReport r=new SchedulingStatisticsReport("appointments").indicator("appointments.booking_to_visit_mean_days","Mean wait","Délai moyen","DAYS","EVENTS")
   .statistic("appointments.booking_to_visit_mean_days",by(),new BigDecimal("3.456"),4)
   .statistic("appointments.booking_to_visit_mean_days",by("clinic","CLINIC_GEN"),null,0);
  @SuppressWarnings("unchecked") var rows=(List<Map<String,Object>>)r.build(Period.parse("2026-12-01","2026-12-08","UTC"),Instant.parse("2026-12-08T11:02:00Z")).get("rows");
  assertEquals("3.46",rows.get(0).get("value"));assertEquals("OBSERVED",rows.get(0).get("status"));assertEquals("4",rows.get(0).get("denominator"));assertNull(rows.get(0).get("numerator"));
  assertNull(rows.get(1).get("value"));assertEquals("UNDEFINED",rows.get(1).get("status"));assertEquals("0",rows.get(1).get("denominator"));
 }

 @Test void theTallyCountsEachStatusOnceAndOpenOnlyAfterTheSlotEnded(){
  var t=new SchedulingStatistics.Tally();
  t.add("REQUESTED",4,1);t.add("CONFIRMED",3,2);t.add("ARRIVED",2,1);t.add("FULFILLED",5,5);t.add("CANCELLED",6,6);t.add("NO_SHOW",1,1);
  assertEquals(21,t.booked);assertEquals(3,t.confirmed);assertEquals(2,t.arrived);assertEquals(5,t.fulfilled);assertEquals(6,t.cancelled);assertEquals(1,t.missed);
  assertEquals(4,t.open,"requested, confirmed or arrived, and the slot is over");
  assertEquals(8,t.expected(),"arrived + fulfilled + missed is the no-show denominator");
  assertThrows(IllegalStateException.class,()->t.add("TELEPORTED",1,0));
 }
}
