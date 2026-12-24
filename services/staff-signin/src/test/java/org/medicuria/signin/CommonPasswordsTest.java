package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

/** Common passwords and the person's own staff ID are refused, with the reason in English and French. Needs no database. */
class CommonPasswordsTest {
  private static final String ID = StaffId.format("PPH", 127);
  private static boolean refused(String s) { return CommonPasswords.refuses(s.toCharArray(), ID); }

  @Test void whatEverybodyTriesFirstIsRefused() {
    for (String s : new String[] {"password", "Password1", "Password2026!", "mot de passe", "MotDePasse1", "azerty123", "12345678", "987654321", "00000000", "aaaaaaaa", "Médecin1", "medicuria", "1q2w3e4r"})
      assertTrue(refused(s), s);
  }

  @Test void theOwnStaffIdIsRefusedHoweverItIsTyped() {
    assertTrue(refused(ID)); assertTrue(refused(ID.toLowerCase())); assertTrue(refused(ID.replace("-", "")));
  }

  @Test void ordinaryPasswordsAndSentencesAreAccepted() {
    for (String s : new String[] {"new-test-password-1", "a long own password", "a new long password", "old password 1", "test password 1", "first-time-test-pw", "ma soeur aime le riz", "48291375", "密码密码密码密码"})
      assertFalse(refused(s), s);
  }

  @Test void theReasonIsSaidInBothLanguages() {
    for (var r : CredentialStore.SetResult.values())
      if (r.name().startsWith("PASSWORD_")) { assertFalse(Text.t("en", r.name()).isBlank()); assertFalse(Text.t("fr", r.name()).isBlank()); }
  }
}
