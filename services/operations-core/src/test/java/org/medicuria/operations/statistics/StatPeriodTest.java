package org.medicuria.operations.statistics;

import java.time.Instant;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** The period of a report: inclusive local dates, at most 366 days, and only a real time zone. Needs no database. */
final class StatPeriodTest {
 private static StatisticsException refused(String from,String to,String zone){
  return assertThrows(StatisticsException.class,()->StatPeriod.parse(from,to,zone));
 }

 @Test void theDatesAreInclusiveLocalDatesAndTheInstantRangeIsHalfOpen(){
  StatPeriod p=StatPeriod.parse("2026-12-01","2026-12-08","Africa/Douala");   // UTC+1, no daylight saving
  assertEquals(Instant.parse("2026-11-30T23:00:00Z"),p.start());
  assertEquals(Instant.parse("2026-12-08T23:00:00Z"),p.end());
  assertEquals("Africa/Douala",p.zone().getId());
 }

 @Test void aMissingZoneIsUtcAndOneDayIsAValidPeriod(){
  StatPeriod p=StatPeriod.parse("2026-12-08","2026-12-08",null);
  assertEquals("UTC",p.zone().getId());
  assertEquals(Instant.parse("2026-12-08T00:00:00Z"),p.start());
  assertEquals(Instant.parse("2026-12-09T00:00:00Z"),p.end());
 }

 @Test void aDayWithAClockChangeIsStillOneLocalDay(){
  StatPeriod p=StatPeriod.parse("2026-03-29","2026-03-29","Europe/Paris");   // 23 hours long
  assertEquals(Instant.parse("2026-03-28T23:00:00Z"),p.start());
  assertEquals(Instant.parse("2026-03-29T22:00:00Z"),p.end());
 }

 @Test void aPeriodIsAtMost366Days(){
  assertDoesNotThrow(()->StatPeriod.parse("2024-01-01","2024-12-31","UTC"));   // 366 days
  assertEquals("invalid_period",refused("2025-01-01","2026-01-02","UTC").getMessage());   // 367 days
 }

 @Test void aMissingMalformedOrReversedPeriodIsInvalidPeriod(){
  for(String[] c:new String[][]{{null,"2026-12-08"},{"2026-12-01",null},{"2026-12-08","2026-12-01"},{"01/12/2026","2026-12-08"},
    {"2026-02-30","2026-03-01"},{"2026-12-01T00:00:00Z","2026-12-08"},{"","2026-12-08"}}){
   StatisticsException e=refused(c[0],c[1],"UTC");
   assertEquals("invalid_period",e.getMessage());assertEquals(400,e.status());
  }
 }

 @Test void onlyAnIanaZoneIsAccepted(){
  for(String zone:new String[]{"Mars/Olympus","+01:00","UTC+1","africa/douala","Africa/Douala; DROP"}){
   StatisticsException e=refused("2026-12-01","2026-12-08",zone);
   assertEquals("invalid_zone",e.getMessage());assertEquals(400,e.status());
  }
  assertEquals("invalid_zone",refused(null,null,"Nowhere/None").getMessage(),"the zone is checked before the dates");
 }
}
