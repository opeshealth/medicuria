package org.medicuria.hr;

import static org.junit.jupiter.api.Assertions.*;

import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.medicuria.hr.domain.Domain.Violation;

/** Self-service rules without a database: roster window, who may cancel which leave request, reason text. */
class SelfServiceRulesTest {
  static final LocalDate D = LocalDate.parse("2026-12-01");

  @Test void rosterWindowIsForwardAndAtMost31Days() {
    assertNull(SelfService.rosterWindowProblem(D, D));
    assertNull(SelfService.rosterWindowProblem(D, D.plusDays(30)), "31 days inclusive is allowed");
    assertEquals("window_too_long", SelfService.rosterWindowProblem(D, D.plusDays(31)));
    assertEquals("invalid_window", SelfService.rosterWindowProblem(D, D.minusDays(1)));
    assertEquals("invalid_window", SelfService.rosterWindowProblem(null, D));
    assertEquals("invalid_window", SelfService.rosterWindowProblem(D, null));
  }

  @Test void onlyTheRequesterCancelsOnlyASubmittedRequestAtTheCurrentVersion() {
    UUID me = UUID.randomUUID(), other = UUID.randomUUID();
    assertNull(SelfService.cancelProblem(me, me, "SUBMITTED", 1, 1));
    assertNull(SelfService.cancelProblem(me, me.toString(), "SUBMITTED", 2, 2), "string ids from rows compare by value");
    assertEquals("permission_denied", SelfService.cancelProblem(me, other, "SUBMITTED", 1, 1), "HR filed it for me: I cannot cancel it here");
    assertEquals("permission_denied", SelfService.cancelProblem(null, me, "SUBMITTED", 1, 1));
    assertEquals("stale_version", SelfService.cancelProblem(me, me, "SUBMITTED", 2, 1));
    for (String s : new String[] {"APPROVED", "REJECTED", "CANCELLED"})
      assertEquals("invalid_transition", SelfService.cancelProblem(me, me, s, 1, 1), s);
  }

  @Test void reasonIsOptionalShortAndPlain() {
    assertNull(SelfService.cleanReason(null));
    assertNull(SelfService.cleanReason("   "));
    assertEquals("plans changed", SelfService.cleanReason("  plans changed "));
    assertThrows(Violation.class, () -> SelfService.cleanReason("x".repeat(301)));
    assertThrows(Violation.class, () -> SelfService.cleanReason("a\u0000b"));
  }

  @Test void onlyFinalRunsAreShownAsPayslips() {
    assertEquals(java.util.List.of("APPROVED", "RECONCILED"), SelfService.FINAL_RUNS);
  }
}
