package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.Duration;
import org.junit.jupiter.api.Test;

/**
 * The order feed waits longer when idle, up to a ceiling, and returns to the base interval when an order moves. Needs
 * no database.
 */
class FeedRelayPollBackoffTest {
 private static final Duration BASE=Duration.ofSeconds(5),MAX=Duration.ofSeconds(20);

 @Test void idlePassesBackOffToTheCeiling(){
  FeedRelay.Summary idle=new FeedRelay.Summary(false,0,0,0,0,0);
  Duration w=Relay(idle,BASE);assertEquals(Duration.ofSeconds(10),w);
  w=Relay(idle,w);assertEquals(MAX,w);
  w=Relay(idle,w);assertEquals(MAX,w);
 }

 @Test void anyMovedOrderReturnsToBase(){
  assertEquals(BASE,Relay(new FeedRelay.Summary(false,1,0,0,0,0),MAX));
  assertEquals(BASE,Relay(new FeedRelay.Summary(false,0,1,0,0,0),MAX));
  assertEquals(BASE,Relay(new FeedRelay.Summary(false,0,0,1,0,0),MAX));
 }

 private static Duration Relay(FeedRelay.Summary s,Duration current){return FeedRelay.nextPollDelay(s,current,BASE,MAX);}
}
