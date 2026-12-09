package org.medicuria.facility;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** V482 ward setup rules that need no database: the round due time and the second-person rule. */
class WardSetupRulesTest {
 private static final Instant ADMITTED=Instant.parse("2026-12-09T08:00:00Z");

 @Test void dueIsTheLastRoundOfTheStayPlusTheApprovedFrequency(){
  assertEquals(Instant.parse("2026-12-09T13:30:00Z"),WardSetupJdbc.nextRoundDue(ADMITTED,Instant.parse("2026-12-09T11:30:00Z"),2));
 }
 @Test void withoutARoundYetDueIsTheStartOfTheStayPlusTheFrequency(){
  assertEquals(Instant.parse("2026-12-09T12:00:00Z"),WardSetupJdbc.nextRoundDue(ADMITTED,null,4));
  // a round older than the stay (another patient's) never counts
  assertEquals(Instant.parse("2026-12-09T09:00:00Z"),WardSetupJdbc.nextRoundDue(ADMITTED,Instant.parse("2026-12-08T22:00:00Z"),1));
 }
 @Test void noApprovedFrequencyMeansNoDueTimeNeverADefault(){
  assertNull(WardSetupJdbc.nextRoundDue(ADMITTED,null,null));
  assertNull(WardSetupJdbc.nextRoundDue(ADMITTED,Instant.parse("2026-12-09T09:00:00Z"),null));
  assertNull(WardSetupJdbc.nextRoundDue(null,null,2),"a free bed has no due round");
  for(int bad:new int[]{0,-1,25})assertNull(WardSetupJdbc.nextRoundDue(ADMITTED,null,bad),"out of range: "+bad);
  assertNotNull(WardSetupJdbc.nextRoundDue(ADMITTED,null,24));
 }
 @Test void theProposerCannotApproveTheirOwnProposal(){
  UUID nurse=UUID.randomUUID();
  var refused=assertThrows(BedOccupancyJdbc.Refused.class,()->WardSetupJdbc.requireSecondPerson(nurse,nurse));
  assertEquals("second_person_required",refused.code());
  assertThrows(BedOccupancyJdbc.Refused.class,()->WardSetupJdbc.requireSecondPerson(nurse,null));
  assertDoesNotThrow(()->WardSetupJdbc.requireSecondPerson(nurse,UUID.randomUUID()));
 }
 @Test void detailsAreOptionalTrimmedAndBounded(){
  var d=WardSetupJdbc.details("  Level 3 ","",null);
  assertEquals("Level 3",d.floor());assertNull(d.wing(),"blank means not set up");assertNull(d.wardNumber());
  assertEquals("W-12",WardSetupJdbc.details(null,null,"W-12").wardNumber());
  assertThrows(BedOccupancyJdbc.Refused.class,()->WardSetupJdbc.details("x".repeat(41),null,null));
  assertThrows(BedOccupancyJdbc.Refused.class,()->WardSetupJdbc.details(null,null,"<12>"));
  assertThrows(BedOccupancyJdbc.Refused.class,()->WardSetupJdbc.details(3L,null,null));
 }
 @Test void hoursMustBeAWholeNumberFromOneToTwentyFour(){
  assertEquals(1,WardSetupJdbc.hours(1L));assertEquals(24,WardSetupJdbc.hours(24L));
  for(Object bad:new Object[]{0L,25L,-2L,"2",2.5,null})assertThrows(BedOccupancyJdbc.Refused.class,()->WardSetupJdbc.hours(bad),String.valueOf(bad));
 }
}
