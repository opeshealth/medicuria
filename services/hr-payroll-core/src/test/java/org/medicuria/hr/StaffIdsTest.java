package org.medicuria.hr;

import static org.junit.jupiter.api.Assertions.*;

import java.util.HashSet;
import org.junit.jupiter.api.Test;
import org.medicuria.hr.domain.StaffIds;

/** The staff ID HR gives every new person (spec docs/specs/SPEC-staff-id-and-pin.md, D2). Same rules as the sign-in service checks. */
class StaffIdsTest {
  @Test void formatsPrefixSequenceAndDammCheckDigit() {
    assertEquals("PPH-000127-5", StaffIds.format("PPH", 127)); // Damm over 000127; the table gives 4 for the published example 572
    assertEquals("STF-000001-", StaffIds.format("STF", 1).substring(0, 11));
  }

  @Test void distinctSequencesGiveDistinctIds() {
    var seen = new HashSet<String>();
    for (int i = 1; i <= 5000; i++) assertTrue(seen.add(StaffIds.format("PPH", i)));
  }

  @Test void refusesBadPrefixOrSequence() {
    for (String bad : new String[] {null, "", "P", "pph", "PPHTOOLONG", "P1"})
      assertThrows(IllegalArgumentException.class, () -> StaffIds.format(bad, 1));
    assertThrows(IllegalArgumentException.class, () -> StaffIds.format("PPH", 0));
    assertThrows(IllegalArgumentException.class, () -> StaffIds.format("PPH", 1_000_000));
  }

  @Test void fitsTheStaffNumberColumnRule() {
    assertTrue(StaffIds.format("ABCDEF", 999_999).matches("[A-Z0-9_-]{1,32}"));
  }

  @Test void aStaffIdStartsWithTheLettersOfTheDepartment() {
    String shipped = StaffIds.DEPARTMENT_LETTERS;
    assertEquals("EMG", StaffIds.lettersFor("EMERGENCY", shipped, "STF"));
    assertEquals("PHA", StaffIds.lettersFor("PHARMACY", shipped, "STF"));
    assertEquals("WAR", StaffIds.lettersFor("WARD1", shipped, "STF"));
    assertEquals("NUR", StaffIds.lettersFor("WARD1", "X=AB, WARD1=NUR", "STF"));
    assertEquals("STF", StaffIds.lettersFor("7", shipped, "STF"), "a code without two letters");
    assertEquals("PPH", StaffIds.lettersFor("PHARMACY", StaffIds.HOSPITAL, "PPH"));
    var spec = FacilitySettings.SPECS.stream().filter(s -> s.key().equals("staff_id_department_letters")).findFirst().orElseThrow();
    assertEquals(shipped, spec.check(spec.fallback()));
    for (Object bad : new Object[] {"", "WARD1", "WARD1=A", "WARD1=nur", "WARD1=NUR,", "ward=NUR"})
      assertThrows(IllegalArgumentException.class, () -> spec.check(bad), String.valueOf(bad));
  }

  @Test void prefixSettingIsTextOfTwoToSixCapitals() {
    var spec = FacilitySettings.SPECS.stream().filter(s -> s.key().equals("staff_id_prefix")).findFirst().orElseThrow();
    assertEquals(SettingSpec.Type.TEXT, spec.type());
    assertEquals("STF", spec.fallback());
    assertEquals("PPH", spec.check(" PPH "));
    for (Object bad : new Object[] {"", "P", "pph", "PPHTOOLONG", "PP-H", 12, null})
      assertThrows(IllegalArgumentException.class, () -> spec.check(bad), String.valueOf(bad));
    assertEquals("^[A-Z]{2,6}$", spec.view("PPH", "STF", 1).get("pattern"));
  }
}
