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

  private static final Path WEB_GATE_SOURCE = Path.of("..", "..", "apps", "web", "styles", "drawn", "2-doctor.css");

  @Test void theGateSheetIsTheDrawingsGateWithoutItsScope() throws Exception {
    assumeTrue(Files.exists(WEB_GATE_SOURCE), "run from the repository (services/staff-signin)");
    var drawing = new java.util.HashSet<String>();
    for (String line : Files.readAllLines(WEB_GATE_SOURCE)) drawing.add(line.replace(".dw-2 ", ""));
    String[] sheet = Files.readString(Path.of("src", "main", "resources", "drawn-gate.css")).split("\\R");
    boolean inside = false;
    int copied = 0;
    for (String line : sheet) {
      if (line.equals("/* from the drawing: begin */")) { inside = true; continue; }
      if (line.equals("/* from the drawing: end */")) { inside = false; continue; }
      if (!inside) continue;
      copied++;
      assertTrue(drawing.contains(line), "not a line of the drawing's sheet (rerun tools/build-signin-gate-css.mjs): " + line);
    }
    assertTrue(copied > 20, "the gate rules are in the sheet");
  }

  @Test void theSignInPagesWearTheGate() {
    String in = Pages.signIn("en", "state", "csrf", "", null);
    assertTrue(in.contains("<div id=\"gate\" class=\"gx\"><div class=\"gbrand\">") && in.contains("<main class=\"gform\">") && in.contains("class=\"gseal\""), in);
    assertTrue(in.contains("#gate .gform h2{"), "the drawing's rules are in the page");
    assertTrue(in.contains("name=\"staff_id\"") && in.contains("name=\"secret\"") && in.contains("name=\"method\"") && in.contains("name=\"csrf\"") && in.contains("class=\"sm p\""));
    assertFalse(in.contains("box-shadow") || in.contains("gradient"), "flat");
    String fr = Pages.signIn("fr", "state", "csrf", "AB", "No");
    assertTrue(fr.contains("lang=\"fr\"") && fr.contains("aria-current=\"true\"") && fr.contains("R\u00e9serv\u00e9 au personnel autoris\u00e9"), fr);
    for (String page : new String[] {Pages.first("en", "c", 6, Map.of()), Pages.newPin("fr", "c", 6, Map.of("current", "x")), Pages.changePin("en", "c", 6, "ID", Map.of()),
        Pages.done("en", "Title", "Body"), Pages.message("fr", "Title", "Body")})
      assertTrue(page.contains("<div id=\"gate\" class=\"gx\">") && page.contains("<main class=\"gform\">") && page.contains("</main></div></body></html>"), page);
  }

  @Test void aSecondTryKeepsTheChosenMethod() {
    String in = Pages.signIn("en", "s", "c", null, null, true);
    assertTrue(in.contains("value=\"PIN\" checked") && in.indexOf("value=\"PIN\"") < in.indexOf("value=\"PASSWORD\""), "staff ID and PIN first, password still possible");
    assertTrue(Pages.signIn("en", "s", "c", "AB", "No", true).contains("value=\"PIN\" checked"));
    assertTrue(Pages.signIn("en", "s", "c", "AB", "No", false).contains("value=\"PASSWORD\" checked"));
  }

  @Test void theHospitalIdentityKeepsOnlySafeValues() {
    var v = HospitalIdentity.parse("{\"configured\":true,\"hospitalName\":\" Example Hospital \",\"address\":null,\"phone\":\"+237 000\",\"sealMediaType\":\"image/png\",\"sealBase64\":\"iVBO\\\"><script>\"}");
    assertEquals("Example Hospital", v.name());
    assertNull(v.address());
    assertNull(v.seal(), "a seal that is not plain base64 is not shown");
    assertNull(v.language());
    assertEquals("fr", HospitalIdentity.parse("{\"configured\":true,\"defaultLanguage\":\"fr\"}").language());
    assertNull(HospitalIdentity.parse("{\"configured\":true,\"defaultLanguage\":\"de\"}").language());
    assertEquals(HospitalIdentity.View.NONE, HospitalIdentity.parse("{\"configured\":false,\"hospitalName\":\"X\"}"));
  }

  @Test void theSignInPageOpensInTheHospitalsLanguageUnlessThePersonChose() {
    assertEquals("fr", SignInServer.lang(null, "fr", "en-GB"));
    assertEquals("en", SignInServer.lang("en", "fr", "fr-FR"));
    assertEquals("fr", SignInServer.lang(null, null, "fr-FR"));
    assertEquals("en", SignInServer.lang(null, null, null));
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
