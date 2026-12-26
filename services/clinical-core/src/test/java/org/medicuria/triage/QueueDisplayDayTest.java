package org.medicuria.triage;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.Instant;
import org.junit.jupiter.api.Test;

/** Which waiting numbers the waiting-room screen shows: today's and those of the night before, never a number left open on an earlier day. */
class QueueDisplayDayTest {
 private static final Instant MIDNIGHT=Instant.parse("2026-12-24T23:00:00Z");   // midnight of 25 December in Douala

 @Test void inTheAfternoonOnlyTheNumbersOfTodayAreShown(){
  assertEquals(MIDNIGHT,QueueCalls.waitingFrom(Instant.parse("2026-12-25T14:00:00Z"),MIDNIGHT));
 }

 @Test void afterMidnightThePeopleOfTheEveningStayOnTheScreen(){
  assertEquals(Instant.parse("2026-12-24T11:10:00Z"),QueueCalls.waitingFrom(Instant.parse("2026-12-24T23:10:00Z"),MIDNIGHT));
 }
}
