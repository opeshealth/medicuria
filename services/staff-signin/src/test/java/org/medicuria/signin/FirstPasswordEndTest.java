package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.Test;

/** The end of a first password: what the staff accounts page is told and the words of the sign-in page. Needs no database. */
class FirstPasswordEndTest {
  private final Instant now = Instant.parse("2026-12-28T08:00:00Z");
  private boolean soon(boolean own, Duration left) { return StaffAccountController.endsSoon(new CredentialStore.FirstSignIn(own, left == null ? null : now.plus(left)), now); }

  @Test void endsSoonIsAGivenUnusedPasswordWithADayOrLessLeft() {
    assertTrue(soon(false, Duration.ofHours(24)));
    assertTrue(soon(false, Duration.ofMinutes(1)));
    assertFalse(soon(false, Duration.ofHours(25)));
    assertFalse(soon(false, Duration.ZERO), "already ended");
    assertFalse(soon(true, Duration.ofHours(1)), "the person has their own password");
    assertFalse(soon(false, null), "an older account without an end");
    assertFalse(StaffAccountController.endsSoon(null, now), "none was given");
  }

  @Test void theSignInPageSaysItInBothLanguages() {
    assertEquals("This first password has ended. Ask the person who manages staff accounts for a new one.", Text.t("en", "ONE_TIME_PASSWORD_ENDED"));
    assertEquals("Ce premier mot de passe n’est plus valable. Demandez-en un nouveau à la personne qui gère les comptes du personnel.", Text.t("fr", "ONE_TIME_PASSWORD_ENDED"));
  }
}
