package org.medicuria.hr;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.medicuria.hr.domain.Domain.Violation;

/** Pay record attachment rules without a database (V1500): register codes, record references and the content digest. */
class PayAttachmentRulesTest {
  private static String refused(String accepted, String type, byte[] bytes) {
    return assertThrows(Violation.class, () -> PayAttachmentService.checkKind(accepted, type, bytes)).getMessage();
  }
  @Test void onlyTheHospitalsKindsAndOnlyFilesThatAreWhatTheySay() {
    byte[] pdf = "%PDF-1.7 x".getBytes(StandardCharsets.UTF_8), page = " <html>x".getBytes(StandardCharsets.UTF_8);
    assertDoesNotThrow(() -> PayAttachmentService.checkKind("JPEG,PDF", "application/pdf", pdf));
    assertDoesNotThrow(() -> PayAttachmentService.checkKind("ANY", "application/octet-stream", new byte[] {1, 2, 3}));
    assertEquals("attachment_type_refused", refused("JPEG,PDF", "text/html", page));
    assertEquals("attachment_type_mismatch", refused("ANY", "text/plain", page));
    assertEquals("attachment_type_mismatch", refused("JPEG,PDF", "image/jpeg", pdf));
  }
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
