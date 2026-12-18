package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** The recovery pages use the drawing's own sheet, copied byte for byte from the one the web app imports (never hand-edited). */
class DrawnSheetTest {
  private static final Path WEB_SHEET = Path.of("..", "..", "apps", "web", "styles", "drawn", "22-account-recovery-and-role.css");

  @Test void theBundledSheetIsTheGeneratedScopedSheet() throws Exception {
    assumeTrue(Files.exists(WEB_SHEET), "run from the repository (services/staff-signin)");
    assertArrayEquals(Files.readAllBytes(WEB_SHEET), Files.readAllBytes(Path.of("src", "main", "resources", "drawn-22.css")));
  }

  @Test void theRecoveryPagesWearTheDrawingsWrapperAndOwnMarkup() {
    String start = Pages.recoverStart("en", "csrf", java.util.List.of("SUPERVISOR", "IT_DESK"), "", "", null);
    assertTrue(start.contains("<div class=\"dw-22\"><header><b>MEDICURIA</b>"), start);
    assertTrue(start.contains("<section id=\"v\"") && start.contains("id=\"sid\"") && start.contains("id=\"how\"") && start.contains("class=\"go\""));
    assertTrue(start.contains(".dw-22 header{display:flex"), "the drawing's own rules are in the page");
    String code = Pages.recoverCode("fr", "csrf", 6, 10, Map.of("code", "Ce code est faux"));
    assertTrue(code.contains("id=\"code\"") && code.contains("id=\"n1\"") && code.contains("id=\"n2\"") && code.contains("class=\"err\" role=\"alert\""));
    assertTrue(code.contains("Ce code est faux"));
  }
}
