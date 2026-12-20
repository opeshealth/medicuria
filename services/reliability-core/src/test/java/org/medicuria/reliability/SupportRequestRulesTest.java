package org.medicuria.reliability;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;
import org.medicuria.reliability.domain.Domain.Perm;
import org.medicuria.reliability.domain.Domain.Violation;

/** V609 support request input rules (pure, no database). */
class SupportRequestRulesTest {
  @Test void descriptionIsTrimmedAndBounded() {
    assertEquals("Printer on ward 3 will not print", SupportRequestService.description("  Printer on ward 3 will not print \n"));
    assertThrows(Violation.class, () -> SupportRequestService.description("hi"));
    assertThrows(Violation.class, () -> SupportRequestService.description(null));
    assertThrows(Violation.class, () -> SupportRequestService.description("x".repeat(501)));
    assertThrows(Violation.class, () -> SupportRequestService.description("bad\u0007bell"));
  }
  @Test void pageIsAPlainPathOrNothing() {
    assertNull(SupportRequestService.page(" "));
    assertEquals("/workforce/doctor/help", SupportRequestService.page("/workforce/doctor/help"));
    assertThrows(Violation.class, () -> SupportRequestService.page("https://elsewhere.example/x"));
    assertThrows(Violation.class, () -> SupportRequestService.page("/a?b=c"));
  }
  @Test void titleUsesFirstLineCapped() {
    assertEquals("Support: Cannot open lab results", SupportRequestService.title("Cannot open lab results\nsince this morning"));
    assertEquals(9 + 80, SupportRequestService.title("y".repeat(200)).length());
  }
  @Test void permissionIsKnown() {
    assertEquals("m40:support_request", Perm.SUPPORT_REQUEST);
    assertTrue(Perm.ALL.contains(Perm.SUPPORT_REQUEST));
  }
}
