package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

/** Which PINs are accepted: length, digits only, no repeats or runs, and not the staff ID. Needs no database. */
class PinPolicyTest {
  private final PinPolicy six = new PinPolicy(6);
  private final String staffId = "PPH-000127-4";

  @Test void lengthSettingIsLimitedToSixToEight() {
    assertThrows(IllegalArgumentException.class, () -> new PinPolicy(5));
    assertThrows(IllegalArgumentException.class, () -> new PinPolicy(9));
    assertEquals(8, new PinPolicy(8).length());
  }

  @Test void acceptsAnOrdinaryPin() {
    assertEquals(PinPolicy.Result.OK, six.check("402917", staffId));
    assertEquals(PinPolicy.Result.OK, new PinPolicy(8).check("40291735", staffId));
  }

  @Test void refusesWrongLengthAndNonDigits() {
    assertEquals(PinPolicy.Result.WRONG_LENGTH, six.check("40291", staffId));
    assertEquals(PinPolicy.Result.WRONG_LENGTH, six.check("4029173", staffId));
    assertEquals(PinPolicy.Result.DIGITS_ONLY, six.check("40a917", staffId));
    assertEquals(PinPolicy.Result.DIGITS_ONLY, six.check("４０２９１７", staffId));
    assertEquals(PinPolicy.Result.WRONG_LENGTH, six.check(null, staffId));
  }

  @Test void refusesRepeatsAndRuns() {
    for (String p : new String[] {"111111", "000000", "123456", "654321", "234567", "890123"})
      assertEquals(PinPolicy.Result.TOO_EASY, six.check(p, staffId), p);
  }

  @Test void refusesTheStaffIdDigits() {
    assertEquals(PinPolicy.Result.TOO_EASY, six.check("000127", staffId));
  }
}
