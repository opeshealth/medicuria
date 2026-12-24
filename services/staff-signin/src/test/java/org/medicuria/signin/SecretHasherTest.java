package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

/** Passwords and PINs are stored as Argon2id hashes, and a damaged hash is a refusal, not a crash. Needs no database. */
class SecretHasherTest {
  private final SecretHasher hasher = new SecretHasher();

  @Test void hashIsArgon2idWithOwaspParameters() {
    String h = hasher.hash("402917".toCharArray());
    assertTrue(h.startsWith("$argon2id$v=19$m=19456,t=2,p=1$"), h);
    assertFalse(h.contains("402917"));
  }

  @Test void samePinGivesDifferentHashes() {
    assertNotEquals(hasher.hash("402917".toCharArray()), hasher.hash("402917".toCharArray()));
  }

  @Test void verifiesOnlyTheRightSecret() {
    String h = hasher.hash("402917".toCharArray());
    assertTrue(hasher.verify("402917".toCharArray(), h));
    assertFalse(hasher.verify("402918".toCharArray(), h));
    assertFalse(hasher.verify("".toCharArray(), h));
  }

  @Test void malformedStoredHashIsARefusalNotACrash() {
    for (String bad : new String[] {null, "", "plain", "$argon2id$v=19$m=1,t=1,p=1$$", "$argon2i$v=19$m=19456,t=2,p=1$AAAA$AAAA"})
      assertFalse(hasher.verify("402917".toCharArray(), bad), String.valueOf(bad));
  }

  @Test void dummyVerifyTakesTimeButNeverSucceeds() {
    assertFalse(hasher.verifyAgainstNothing("402917".toCharArray()));
  }
}
