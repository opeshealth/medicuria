package org.medicuria.auditrelay;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.Duration;
import org.junit.jupiter.api.Test;

/**
 * The relay waits longer after each idle pass, up to a ceiling, and returns to the base interval as soon as evidence
 * moves. Needs no database.
 */
class PollBackoffTest {
 private static final Duration BASE=Duration.ofSeconds(5),MAX=Duration.ofSeconds(60);

 @Test void idlePassesDoubleTheWaitUpToTheCeiling(){
  Relay.Summary idle=new Relay.Summary(0,0,0,0,0);
  Duration w=BASE;
  w=Relay.nextPollDelay(idle,w,BASE,MAX);assertEquals(Duration.ofSeconds(10),w);
  w=Relay.nextPollDelay(idle,w,BASE,MAX);assertEquals(Duration.ofSeconds(20),w);
  w=Relay.nextPollDelay(idle,w,BASE,MAX);assertEquals(Duration.ofSeconds(40),w);
  w=Relay.nextPollDelay(idle,w,BASE,MAX);assertEquals(MAX,w);
  w=Relay.nextPollDelay(idle,w,BASE,MAX);assertEquals(MAX,w);
 }

 @Test void capturedOrDeliveredEvidenceReturnsToTheBaseInterval(){
  assertEquals(BASE,Relay.nextPollDelay(new Relay.Summary(1,0,0,0,0),MAX,BASE,MAX));
  assertEquals(BASE,Relay.nextPollDelay(new Relay.Summary(0,3,0,0,0),MAX,BASE,MAX));
 }

 @Test void awaitingAttestationAloneDoesNotKeepTheRelayBusy(){
  assertEquals(Duration.ofSeconds(10),Relay.nextPollDelay(new Relay.Summary(0,0,0,7,0),BASE,BASE,MAX));
 }
}
