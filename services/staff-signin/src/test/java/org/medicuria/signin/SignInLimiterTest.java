package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;
import org.medicuria.signin.SignInLimiter.State;

/** Wrong tries make the answer slower but never lock the account; an administrator's lock stays. Needs no database. */
class SignInLimiterTest {
  @Test void wrongTriesNeverLockHoweverMany() {
    State s = State.FRESH;
    for (int i = 0; i < 200; i++) { s = s.afterFailure(); assertFalse(s.adminLocked()); }
    assertEquals(18, s.failures());
  }

  @Test void answersWaitOneSecondMoreFromTheFifthTryAndAtMostFive() {
    int[] expected = {0, 0, 0, 0, 0, 1, 2, 3, 4, 5, 5, 5};
    for (int n = 0; n < expected.length; n++) assertEquals(expected[n], SignInLimiter.waitSeconds(n), "after " + n);
    assertEquals(5, SignInLimiter.waitSeconds(Integer.MAX_VALUE));
    assertEquals(0, SignInLimiter.waitSeconds(State.FRESH.failures()));
  }

  @Test void aWrongTryNeverLiftsTheLockOfAnAdministrator() {
    assertTrue(new State(0, true).afterFailure().adminLocked());
  }
}
