package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;

import java.util.UUID;
import org.junit.jupiter.api.Test;

/** The screen lock's configuration rules, without a database: the back-channel secret and the two hospital settings. */
class ScreenLockConfigTest {
  private static final UUID CELL = UUID.randomUUID();
  private static final String RETURN = "https://app.example.org/oidc/staff-signin-return";
  private static final String REDEEM = "redeem-secret-for-tests-only-0123456789";

  @Test void theUnlockAddressesAreOffUnlessTheWebServerHasItsOwnSecret() {
    assertEquals("", new SignInServer.Config(CELL, RETURN, REDEEM, false, 20).unlockSecret());
    assertEquals("", new SignInServer.Config(CELL, RETURN, REDEEM, false, 20, "/staff-signin").unlockSecret());
    assertEquals("", new SignInServer.Config(CELL, RETURN, REDEEM, false, 20, "", null).unlockSecret());
    assertThrows(IllegalArgumentException.class, () -> new SignInServer.Config(CELL, RETURN, REDEEM, false, 20, "", "too-short"));
    assertThrows(IllegalArgumentException.class, () -> new SignInServer.Config(CELL, RETURN, REDEEM, false, 20, "", REDEEM), "never the redeem secret");
    assertEquals("unlock-secret-for-tests-only-9876543210", new SignInServer.Config(CELL, RETURN, REDEEM, false, 20, "", "unlock-secret-for-tests-only-9876543210").unlockSecret());
  }

  @Test void screenLockSettingsHaveIndustryDefaultsAndSafeBounds() {
    var s = new CredentialStore.Settings(6, 5, 15, 10, true);
    assertEquals(3, s.screenUnlockTries());
    assertEquals(5, s.idleLockMinutes());
    assertEquals(10, new CredentialStore.Settings(6, 5, 15, 10, true, 10, 120).screenUnlockTries());
    for (int[] bad : new int[][] {{0, 5}, {11, 5}, {3, 0}, {3, 121}})
      assertThrows(IllegalArgumentException.class, () -> new CredentialStore.Settings(6, 5, 15, 10, true, bad[0], bad[1]));
  }

  @Test void unlocksPerPersonAreCappedBelowAnyHospitalsTries() {
    assertTrue(SignInServer.UNLOCKS_PER_MINUTE >= 1 && SignInServer.UNLOCKS_PER_MINUTE <= 10);
  }
}
