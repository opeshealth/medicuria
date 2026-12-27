package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import org.junit.jupiter.api.Test;

/**
 * The sign-in limit for each network address: other traffic never lifts it, and it opens again after a minute. Needs no
 * database.
 */
class AddressLimiterTest {
  private final Instant t0 = Instant.parse("2026-12-10T08:00:00Z");

  private static void exhaust(AddressLimiter limiter, String address, int attempts, Instant at) {
    for (int i = 0; i < attempts; i++) assertTrue(limiter.allow(address, at), address + " attempt " + i);
    assertFalse(limiter.allow(address, at), address + " is over the limit");
  }

  @Test void refusesAfterTheLimitAndOpensAgainWhenTheMinuteHasPassed() {
    var limiter = new AddressLimiter(3, 100);
    exhaust(limiter, "10.0.0.1", 3, t0);
    assertFalse(limiter.allow("10.0.0.1", t0.plusSeconds(60)));
    assertTrue(limiter.allow("10.0.0.1", t0.plusSeconds(61)));
  }

  @Test void trafficFromManyOtherAddressesNeverResetsALimitedAddress() {
    var limiter = new AddressLimiter(3, 10_000);
    exhaust(limiter, "203.0.113.9", 3, t0);
    for (int i = 0; i < 20_000; i++) limiter.allow("198.51.100." + i, t0.plusSeconds(1));
    assertFalse(limiter.allow("203.0.113.9", t0.plusSeconds(2)), "the flood must not make the limiter forget the limited address");
    assertTrue(limiter.tracked() <= 10_000, "tracked " + limiter.tracked());
  }

  @Test void whenEveryTrackedAddressIsStillCountedAnUnknownAddressIsRefused() {
    var limiter = new AddressLimiter(3, 4);
    for (int i = 0; i < 4; i++) assertTrue(limiter.allow("a" + i, t0));
    assertFalse(limiter.allow("new", t0.plusSeconds(30)), "nothing may be forgotten to make room");
    assertEquals(4, limiter.tracked());
    assertTrue(limiter.allow("a0", t0.plusSeconds(30)), "an address already tracked keeps its own count");
  }

  @Test void onlyAddressesWhoseMinuteHasPassedGiveUpTheirPlace() {
    var limiter = new AddressLimiter(2, 3);
    assertTrue(limiter.allow("old", t0));
    exhaust(limiter, "limited", 2, t0.plusSeconds(40));
    assertTrue(limiter.allow("recent", t0.plusSeconds(50)));
    // At t0+70 only "old" has no attempt left inside the minute.
    assertTrue(limiter.allow("new", t0.plusSeconds(70)));
    assertEquals(3, limiter.tracked());
    assertFalse(limiter.allow("limited", t0.plusSeconds(70)), "still limited: it was not the one that left");
    assertFalse(limiter.allow("another", t0.plusSeconds(70)), "full again, and everything tracked is still counted");
  }

  @Test void anAddressThatKeepsTryingIsNotTheOldestToLeave() {
    var limiter = new AddressLimiter(5, 2);
    assertTrue(limiter.allow("busy", t0));
    assertTrue(limiter.allow("quiet", t0.plusSeconds(10)));
    assertTrue(limiter.allow("busy", t0.plusSeconds(55)));
    // At t0+71 "quiet" has expired; "busy" was seen first but tried again inside the minute.
    assertTrue(limiter.allow("new", t0.plusSeconds(71)));
    assertTrue(limiter.allow("busy", t0.plusSeconds(71)));
    assertEquals(2, limiter.tracked());
  }

  @Test void expiredAddressesAreDroppedWithoutWaitingForTheMapToFill() {
    var limiter = new AddressLimiter(3, 100);
    for (int i = 0; i < 50; i++) limiter.allow("a" + i, t0);
    limiter.allow("later", t0.plusSeconds(120));
    assertEquals(1, limiter.tracked());
  }

  @Test void argumentsAreChecked() {
    var limiter = new AddressLimiter(1, 10);
    Instant now = Instant.parse("2026-12-27T08:00:00Z");
    assertTrue(limiter.allow("a", now)); assertFalse(limiter.allow("a", now));
    limiter.setPerMinute(2); assertTrue(limiter.allow("a", now), "a higher limit counts at once"); assertFalse(limiter.allow("a", now));
    assertThrows(IllegalArgumentException.class, () -> limiter.setPerMinute(0));
    assertThrows(IllegalArgumentException.class, () -> new AddressLimiter(0, 10));
    assertThrows(IllegalArgumentException.class, () -> new AddressLimiter(3, 0));
  }
}
