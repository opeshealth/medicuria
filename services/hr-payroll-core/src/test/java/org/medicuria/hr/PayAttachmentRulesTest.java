package org.medicuria.hr;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.medicuria.hr.domain.Domain.Violation;

/** Pay record attachment rules without a database (V1500): register codes, record references and the content digest. */
class PayAttachmentRulesTest {
  @Test void knownRegistersAndSafeReferencesPass() {
    assertDoesNotThrow(() -> PayAttachmentService.check("runs", "3f1c2a7e-1111-4222-8333-944455556666"));
    assertDoesNotThrow(() -> PayAttachmentService.check("adjustments", "ADJ-2026-12:7"));
  }
  @Test void unknownRegisterOrUnsafeReferenceIsRefused() {
    assertThrows(Violation.class, () -> PayAttachmentService.check("staff", "x"));
    assertThrows(Violation.class, () -> PayAttachmentService.check(null, "x"));
    assertThrows(Violation.class, () -> PayAttachmentService.check("runs", "../etc/passwd"));
    assertThrows(Violation.class, () -> PayAttachmentService.check("runs", ""));
    assertThrows(Violation.class, () -> PayAttachmentService.check("runs", "a".repeat(121)));
  }
  @Test void digestIsLowerHexSha256() {
    assertEquals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
      PayAttachmentService.sha("abc".getBytes(StandardCharsets.UTF_8)));
  }
}
