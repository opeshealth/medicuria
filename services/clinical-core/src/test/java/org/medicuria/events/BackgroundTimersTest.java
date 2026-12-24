package org.medicuria.events;

import static org.junit.jupiter.api.Assertions.*;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;

/** A timed check that no longer runs is seen; one that waits for another copy, or has just begun, is not called late. */
class BackgroundTimersTest{
 private static final Instant T=Instant.parse("2026-12-24T08:00:00Z");
 private static final Duration MINUTE=Duration.ofMinutes(1),LATE=Duration.ofMinutes(15);
 private final UUID hospital=UUID.randomUUID();
 @AfterEach void clean(){BackgroundTimers.clear();}
 private boolean late(Instant now){return BackgroundTimers.of(hospital).getFirst().late(now,LATE);}
 @Test void aTimerIsLateAfterItsDelayAndTheSetTime(){
  BackgroundTimers.waiting(BackgroundTimers.LAB,MINUTE,hospital,T);
  assertFalse(late(T.plus(Duration.ofMinutes(16))));assertTrue(late(T.plus(Duration.ofMinutes(17))),"it never ran");
  BackgroundTimers.done(BackgroundTimers.LAB,hospital,T.plus(Duration.ofMinutes(17)));
  assertFalse(late(T.plus(Duration.ofMinutes(30))));
  assertEquals(Map.of(hospital,1L),BackgroundTimers.late(T.plus(Duration.ofMinutes(40)),LATE));
 }
 @Test void aCopyThatTakesOverStartsItsTimeAnew(){
  BackgroundTimers.waiting(BackgroundTimers.LAB,MINUTE,hospital,T);
  BackgroundTimers.waiting(BackgroundTimers.LAB,MINUTE,hospital,T.plus(Duration.ofHours(5)));
  assertFalse(late(T.plus(Duration.ofHours(5)).plus(MINUTE)));
 }
 @Test void aHospitalSeesOnlyItsOwnTimers(){
  BackgroundTimers.waiting(BackgroundTimers.LAB,MINUTE,UUID.randomUUID(),T);
  assertTrue(BackgroundTimers.of(hospital).isEmpty());
 }
}
