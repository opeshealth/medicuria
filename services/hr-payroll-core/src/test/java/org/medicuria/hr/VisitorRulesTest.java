package org.medicuria.hr;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Duration;
import java.time.Instant;
import java.util.HashSet;
import java.util.Random;
import org.junit.jupiter.api.Test;
import org.medicuria.hr.VisitorService.PassStatus;

/** Visitor gate pass rules without a database: code shape, validity window, gate status and blocklist keys. */
class VisitorRulesTest {
  static final Instant NOW = Instant.parse("2026-12-10T10:00:00Z");

  @Test void codesAreEightUnambiguousCharacters() {
    var r = new Random(7);
    var seen = new HashSet<String>();
    for (int i = 0; i < 5000; i++) {
      String c = VisitorService.newCode(r);
      assertEquals(8, c.length());
      assertTrue(c.chars().allMatch(ch -> VisitorService.ALPHABET.indexOf(ch) >= 0), c);
      assertTrue(c.chars().noneMatch(ch -> "0O1IL".indexOf(ch) >= 0), c);
      seen.add(c);
    }
    assertTrue(seen.size() > 4990, "31^8 codes: collisions in 5000 draws are practically absent");
  }

  @Test void codeNormalizationAcceptsTypedVariantsAndRefusesOthers() {
    assertEquals("ABCD2345", VisitorService.normalizeCode(" abcd-2345 "));
    assertEquals("ABCD2345", VisitorService.normalizeCode("ABCD 2345"));
    assertNull(VisitorService.normalizeCode("ABCD0345"), "0 is not in the alphabet");
    assertNull(VisitorService.normalizeCode("ABC2345"));
    assertNull(VisitorService.normalizeCode("ABCD23456"));
    assertNull(VisitorService.normalizeCode(null));
    assertNull(VisitorService.normalizeCode("'; DROP--"));
  }

  @Test void windowMustBeForwardAtMostADayAndNotOver() {
    assertTrue(VisitorService.windowProblems(NOW, NOW.plus(Duration.ofHours(11)), NOW).isEmpty());
    assertTrue(VisitorService.windowProblems(NOW, NOW.plus(Duration.ofHours(24)), NOW).isEmpty());
    assertEquals(java.util.List.of("validUntil"), VisitorService.windowProblems(NOW, NOW.plus(Duration.ofHours(24)).plusSeconds(1), NOW));
    assertTrue(VisitorService.windowProblems(NOW, NOW.plus(Duration.ofHours(48)), NOW, Duration.ofHours(48)).isEmpty(), "the hospital allows 48 hours");
    assertEquals(java.util.List.of("validUntil"), VisitorService.windowProblems(NOW, NOW, NOW));
    assertEquals(java.util.List.of("validUntil"), VisitorService.windowProblems(NOW, null, NOW));
    assertEquals(java.util.List.of("validUntil"),
        VisitorService.windowProblems(NOW.minus(Duration.ofHours(5)), NOW.minus(Duration.ofHours(1)), NOW), "already over");
    assertTrue(VisitorService.windowProblems(NOW.plus(Duration.ofDays(31)), NOW.plus(Duration.ofDays(31)).plusSeconds(60), NOW).contains("validFrom"));
  }

  @Test void gateStatusFollowsStoredStateThenBlockThenTime() {
    Instant from = NOW.minusSeconds(60), until = NOW.plus(Duration.ofHours(2));
    assertEquals(PassStatus.VALID, VisitorService.status("ISSUED", from, until, NOW, false));
    assertEquals(PassStatus.BLOCKED, VisitorService.status("ISSUED", from, until, NOW, true));
    assertEquals(PassStatus.NOT_YET_VALID, VisitorService.status("ISSUED", NOW.plusSeconds(1), until, NOW, false));
    assertEquals(PassStatus.EXPIRED, VisitorService.status("ISSUED", from, NOW, NOW, false), "until is exclusive");
    assertEquals(PassStatus.REVOKED, VisitorService.status("REVOKED", from, until, NOW, true));
    assertEquals(PassStatus.CHECKED_OUT, VisitorService.status("CHECKED_OUT", from, until, NOW, false));
    assertEquals(PassStatus.CHECKED_IN, VisitorService.status("CHECKED_IN", from, NOW.minusSeconds(1), NOW, true),
        "a visitor inside stays CHECKED_IN so they can still be let out");
  }

  @Test void onlyValidChecksInAndOnlyCheckedInChecksOut() {
    for (PassStatus s : PassStatus.values()) {
      assertEquals(s == PassStatus.VALID, VisitorService.canCheckIn(s), s.name());
      assertEquals(s == PassStatus.CHECKED_IN, VisitorService.canCheckOut(s), s.name());
    }
  }

  @Test void blocklistKeysMatchSpellingAndCameroonNumberVariants() {
    assertEquals(VisitorService.nameKey("Jean  Paul MBARGA"), VisitorService.nameKey(" jean paul mbarga "));
    assertNull(VisitorService.nameKey("   "));
    assertEquals("677123456", VisitorService.phoneKey("+237 677 12 34 56"));
    assertEquals(VisitorService.phoneKey("677-123-456"), VisitorService.phoneKey("00237677123456"));
    assertNull(VisitorService.phoneKey("--"));
    assertNull(VisitorService.phoneKey(null));
  }
}
