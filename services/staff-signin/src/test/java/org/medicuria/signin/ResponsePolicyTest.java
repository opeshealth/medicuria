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
}
