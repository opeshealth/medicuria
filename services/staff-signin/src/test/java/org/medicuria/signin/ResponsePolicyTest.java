package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;

import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * The pages' Content-Security-Policy. Chrome applies form-action to the redirect that answers a form post as well, so the
 * address a signed-in member of staff is sent back to must be listed when it is on another origin than these pages
 * (found by tests/m03_triage_to_consultation.browser.cjs: "Save and continue" did nothing in the test stack).
 */
class ResponsePolicyTest {
  private static final UUID CELL = UUID.fromString("11111111-1111-4111-8111-111111111111");
  private static final String SECRET = "0123456789abcdef0123456789abcdef";

  private static SignInServer.Config config(String returnUrl) {
    return new SignInServer.Config(CELL, returnUrl, SECRET, false, 20, "/staff-signin");
  }

  @Test void formsMayPostToThesePagesAndBeSentBackToTheConfiguredReturnOriginOnly() {
    String policy = SignInServer.contentSecurityPolicy(config("https://oidc.hospital.example/staff-signin-return"));
    assertTrue(policy.contains("; form-action 'self' https://oidc.hospital.example; "), policy);
    assertTrue(policy.startsWith("default-src 'none'; "), policy);
    assertTrue(policy.contains("frame-ancestors 'none'"), policy);
    assertFalse(policy.contains("staff-signin-return"), "only the origin is listed, never the path: " + policy);
  }

  @Test void aPortInTheReturnAddressIsKept() {
    assertTrue(SignInServer.contentSecurityPolicy(config("https://id.hospital.example:8443/oidc/staff-signin-return"))
        .contains("form-action 'self' https://id.hospital.example:8443;"));
  }

  @Test void aReturnAddressThatCouldAddToThePolicyIsRefusedAtStart() {
    for (String bad : new String[] {
        "https://id.example; script-src *", "https://id.example 'unsafe-inline'/x", "https://user:pw@id.example/x", "https:///x",
        "https://id.example\n/x", "https://*.example/x", "http://id.example/x"})
      assertThrows(IllegalArgumentException.class, () -> config(bad), bad);
  }

  @Test void onlyThePagesOwnScriptMayRun() throws Exception {
    String policy = SignInServer.contentSecurityPolicy(config("https://oidc.hospital.example/staff-signin-return"));
    var script = java.util.regex.Pattern.compile("<script>(.*?)</script>", java.util.regex.Pattern.DOTALL);
    for (String page : new String[] {Pages.signIn("en", "s", "c", "", null), Pages.first("fr", "c", 6, java.util.Map.of()), Pages.newPin("en", "c", 6, java.util.Map.of()),
        Pages.recoverCode("fr", "c", 6, 10, java.util.Map.of()), Pages.message("fr", "T", "<script>alert(1)</script>")}) {
      var m = script.matcher(page);
      assertTrue(m.find(), page);
      String hash = java.util.Base64.getEncoder().encodeToString(java.security.MessageDigest.getInstance("SHA-256").digest(m.group(1).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
      assertTrue(policy.contains("; script-src 'sha256-" + hash + "'; "), policy);
      assertFalse(m.find(), "one script only");
    }
    assertFalse(policy.contains("script-src 'unsafe-inline'"), policy);
  }

  @Test void aPersonOnAPhoneCanSeeWhatTheyTypedAndIsNeverLeftWithoutANextStep() {
    for (String page : new String[] {Pages.signIn("en", "s", "c", "", null), Pages.first("en", "c", 6, java.util.Map.of()), Pages.newPin("en", "c", 6, java.util.Map.of()),
        Pages.changePin("en", "c", 6, "", java.util.Map.of()), Pages.recoverCode("en", "c", 6, 10, java.util.Map.of())}) {
      assertTrue(page.contains("id=\"show\" hidden") && page.contains("Show what I typed"), page);
      assertTrue(page.contains("name=\"lang\" value=\"en\""), "the form keeps the language for a page opened too long ago");
    }
    assertTrue(Pages.first("fr", "c", 6, java.util.Map.of()).contains("Afficher ma saisie"));
    assertTrue(Pages.message("fr", "T", "B").contains("href=\"/login?lang=fr\"") && Pages.message("fr", "T", "B").contains("Recommencer"));
    assertTrue(Pages.done("en", "T", "B").contains("href=\"/\"") && Pages.done("en", "T", "B").contains("Back to Medicuria"));
    for (String page : new String[] {Pages.signIn("fr", "s", "c", "", null), Pages.first("fr", "c", 6, java.util.Map.of())})
      assertFalse(page.contains("dentifiant d\u2019agent") || page.contains("provisoire"), "the words of the slip: matricule, mot de passe \u00e0 usage unique");
  }
}
