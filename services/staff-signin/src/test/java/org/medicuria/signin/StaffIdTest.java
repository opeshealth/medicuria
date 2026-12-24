package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;

import java.util.HashSet;
import org.junit.jupiter.api.Test;

/** The staff ID format and its check digit, which catches one wrong digit or two swapped neighbours. Needs no database. */
class StaffIdTest {
  @Test void formatsPrefixSequenceAndCheckDigit() {
    String id = StaffId.format("PPH", 127);
    assertTrue(id.matches("PPH-000127-\\d"), id);
    assertTrue(StaffId.isValid(id));
  }

  @Test void prefixComesFromCallerAndIsChecked() {
    assertTrue(StaffId.format("ABCDEF", 1).startsWith("ABCDEF-"));
    for (String bad : new String[] {"", "P", "PPHTOOLONG", "pph", "P1", null})
      assertThrows(IllegalArgumentException.class, () -> StaffId.format(bad, 1), String.valueOf(bad));
  }

  @Test void sequenceMustBeInRange() {
    assertThrows(IllegalArgumentException.class, () -> StaffId.format("PPH", 0));
    assertThrows(IllegalArgumentException.class, () -> StaffId.format("PPH", 1_000_000));
  }

  @Test void distinctSequencesGiveDistinctIds() {
    var seen = new HashSet<String>();
    for (int i = 1; i <= 5000; i++) assertTrue(seen.add(StaffId.format("PPH", i)));
  }

  @Test void checkDigitCatchesAnySingleWrongDigit() {
    String id = StaffId.format("PPH", 127);
    char[] c = id.toCharArray();
    for (int pos = 4; pos < c.length; pos++) {
      if (c[pos] == '-') continue;
      for (char d = '0'; d <= '9'; d++) {
        if (d == id.charAt(pos)) continue;
        char[] m = c.clone(); m[pos] = d;
        assertFalse(StaffId.isValid(new String(m)), new String(m));
      }
    }
  }

  @Test void checkDigitCatchesSwappedNeighbours() {
    String id = StaffId.format("PPH", 123456);
    String digits = id.substring(4, 10);
    for (int i = 0; i < 5; i++) {
      if (digits.charAt(i) == digits.charAt(i + 1)) continue;
      char[] m = digits.toCharArray(); char t = m[i]; m[i] = m[i + 1]; m[i + 1] = t;
      assertFalse(StaffId.isValid("PPH-" + new String(m) + id.substring(10)));
    }
  }

  @Test void normaliseAcceptsLowerCaseAndMissingDashes() {
    String id = StaffId.format("PPH", 127);
    String loose = id.toLowerCase().replace("-", "");
    assertEquals(id, StaffId.normalise(loose).orElseThrow());
    assertEquals(id, StaffId.normalise("  " + id + " ").orElseThrow());
  }

  @Test void normaliseRefusesGarbageWithoutThrowing() {
    for (String bad : new String[] {null, "", "PPH-000127", "PPH-00012-1", "<script>", "PPH-000127-x", "x".repeat(500)})
      assertTrue(StaffId.normalise(bad).isEmpty(), String.valueOf(bad));
    String id = StaffId.format("PPH", 127);
    char last = id.charAt(id.length() - 1);
    String wrong = id.substring(0, id.length() - 1) + (char) ('0' + ((last - '0' + 1) % 10));
    assertTrue(StaffId.normalise(wrong).isEmpty());
  }
}
