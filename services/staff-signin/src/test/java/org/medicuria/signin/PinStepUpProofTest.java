package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

/** The PIN step-up proof format (contract /internal/step-up); the same vector is checked by the web server's verifier test. */
class PinStepUpProofTest {
  static final String SECRET = "unlock-secret-for-tests-only-9876543210";
  static final String PAYLOAD = "v1|0b6f3c1e-9a7d-4c2b-8e1f-2a3b4c5d6e7f|EMERGENCY_ACCESS|" + "a".repeat(64) + "|1798000000|bm9uY2U";
  static final String PROOF = "djF8MGI2ZjNjMWUtOWE3ZC00YzJiLThlMWYtMmEzYjRjNWQ2ZTdmfEVNRVJHRU5DWV9BQ0NFU1N8YWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYXwxNzk4MDAwMDAwfGJtOXVZMlU.ffsEaAyehcbzpyCT5mWsSCkai5WCJBPb_JL7YP8zkhA";

  @Test void proofIsTheKeyedHashOfThePayload() throws Exception {
    assertEquals(PROOF, SignInServer.stepUpProof(SECRET, PAYLOAD));
    assertNotEquals(PROOF, SignInServer.stepUpProof(SECRET + "x", PAYLOAD));
  }

  /** clinical-core holds only the witness key: a proof signed with it must never pass as another step-up. */
  @Test void aWitnessProofIsSignedWithItsOwnKey() throws Exception {
    assertEquals(PROOF, SignInServer.stepUpProof(SECRET, SignInServer.STEP_UP_KEY, PAYLOAD));
    assertNotEquals(PROOF, SignInServer.stepUpProof(SECRET, SignInServer.WITNESS_KEY, PAYLOAD));
  }

  @Test void proofLivesTwoMinutes() { assertEquals(120, SignInServer.STEP_UP_SECONDS); }
}
