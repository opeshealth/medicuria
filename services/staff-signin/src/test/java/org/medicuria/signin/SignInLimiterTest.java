package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.medicuria.signin.SignInLimiter.State;
import org.medicuria.signin.SignInLimiter.Status;

class SignInLimiterTest {
  private final SignInLimiter limiter = new SignInLimiter(5, Duration.ofMinutes(15), 10);
  private final Instant t0 = Instant.parse("2026-12-09T08:00:00Z");

  private State fail(State s, int times, Instant at) {
    for (int i = 0; i < times; i++) s = limiter.afterFailure(s, at);
    return s;
  }

  @Test void freshAccountIsOpen() {
    assertEquals(Status.OPEN, limiter.status(State.FRESH, t0));
  }

  @Test void fourFailuresStillOpen() {
    assertEquals(Status.OPEN, limiter.status(fail(State.FRESH, 4, t0), t0));
  }

  @Test void fifthFailureLocksForFifteenMinutes() {
    State s = fail(State.FRESH, 5, t0);
    assertEquals(Status.TEMPORARILY_LOCKED, limiter.status(s, t0.plusSeconds(14 * 60 + 59)));
    assertEquals(Status.OPEN, limiter.status(s, t0.plus(Duration.ofMinutes(15))));
  }

  @Test void tenthFailureLocksUntilAdministratorUnlocks() {
    State s = fail(State.FRESH, 5, t0);
    s = fail(s, 5, t0.plus(Duration.ofMinutes(20)));
    assertEquals(Status.ADMIN_LOCKED, limiter.status(s, t0.plus(Duration.ofDays(30))));
    assertEquals(Status.OPEN, limiter.status(limiter.afterAdminUnlock(), t0.plus(Duration.ofDays(30))));
  }

  @Test void successResetsTheCount() {
    State s = fail(State.FRESH, 4, t0);
    s = limiter.afterSuccess();
    s = fail(s, 4, t0);
    assertEquals(Status.OPEN, limiter.status(s, t0));
  }

  @Test void failuresWhileLockedDoNotExtendPastAdminThresholdSilently() {
    State s = fail(State.FRESH, 12, t0);
    assertEquals(Status.ADMIN_LOCKED, limiter.status(s, t0));
  }

  @Test void thresholdsAreChecked() {
    assertThrows(IllegalArgumentException.class, () -> new SignInLimiter(0, Duration.ofMinutes(15), 10));
    assertThrows(IllegalArgumentException.class, () -> new SignInLimiter(5, Duration.ZERO, 10));
    assertThrows(IllegalArgumentException.class, () -> new SignInLimiter(5, Duration.ofMinutes(15), 5));
  }
}
