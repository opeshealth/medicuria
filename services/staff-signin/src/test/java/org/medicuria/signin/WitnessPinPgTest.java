package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.medicuria.signin.CredentialStore.Method;
import org.medicuria.signin.CredentialStore.Outcome;

/**
 * The bedside witness PIN check (nurse drawing, Medication round): same verifier, same failure counter and same lockout as PIN sign-in.
 * Opt-in like CredentialStorePgTest: MEDICURIA_SIGNIN_PG_TEST=1 with a disposable PostgreSQL. Every secret here is a test value.
 */
class WitnessPinPgTest {
  private static String url, user, password;
  private static final SecretHasher HASHER = new SecretHasher();
  private final UUID cell = UUID.randomUUID();
  private final UUID admin = UUID.randomUUID();
  private final Instant t0 = Instant.parse("2026-12-13T08:00:00Z");
  private CredentialStore store;
  private int seq;

  @BeforeAll static void env() {
    assumeTrue("1".equals(System.getenv("MEDICURIA_SIGNIN_PG_TEST")), "set MEDICURIA_SIGNIN_PG_TEST=1 with a disposable PostgreSQL");
    url = System.getenv("MEDICURIA_SIGNIN_TEST_JDBC_URL");
    user = System.getenv("MEDICURIA_SIGNIN_TEST_USER");
    password = System.getenv("MEDICURIA_SIGNIN_TEST_PASSWORD");
  }

  private Connection connect() throws Exception { return DriverManager.getConnection(url, user, password); }

  @BeforeEach void schema() throws Exception {
    try (var c = connect(); var s = c.createStatement()) {
      s.execute("DROP SCHEMA IF EXISTS medicuria_signin CASCADE");
      try (var files = Files.list(Path.of("db", "migration"))) {
        for (Path f : files.filter(x -> x.toString().endsWith(".sql")).sorted().toList()) s.execute(Files.readString(f));
      }
    }
    store = new CredentialStore(CredentialStore.scoped(this::connect, cell), HASHER);
    // lock after 5 failures for 15 minutes; administrator lock after 10
    store.saveSettings(cell, new CredentialStore.Settings(6, 5, 15, 10, true), admin, "pilot defaults for test");
  }

  private record Account(String id, UUID ref) {}

  private Account ready(String pin) throws Exception {
    String id = StaffId.format("PPH", ++seq);
    UUID ref = UUID.randomUUID();
    store.createAccount(cell, id, ref, "first-time-test-pw".toCharArray(), admin);
    assertEquals(CredentialStore.SetResult.OK, store.completeFirstSignIn(cell, id, "first-time-test-pw".toCharArray(), "own-test-password".toCharArray(), pin.toCharArray(), t0));
    return new Account(id, ref);
  }

  private long audits(String staffId, String kind) throws Exception {
    try (var c = connect(); var q = c.prepareStatement("SET medicuria.signin_cell = '" + cell + "'")) {
      q.execute();
      try (var r = c.prepareStatement("SELECT count(*) FROM medicuria_signin.audit WHERE cell_id=? AND staff_id IS NOT DISTINCT FROM ? AND kind=?")) {
        r.setObject(1, cell); r.setString(2, staffId); r.setString(3, kind);
        try (var rs = r.executeQuery()) { rs.next(); return rs.getLong(1); }
      }
    }
  }

  @Test void theWitnessOwnPinIsVerifiedAndNamesTheirUserRef() throws Exception {
    var w = ready("482913");
    var r = store.verifyWitnessPin(cell, w.id().toLowerCase().replace("-", " "), "482913".toCharArray(), t0);
    assertTrue(r.verified());
    assertEquals(w.ref(), r.userRef());
    assertEquals(1, audits(w.id(), "WITNESS_PIN_VERIFIED"));
  }

  @Test void wrongPinsCountTowardTheSameLockoutAsSignInAndLockTheAccount() throws Exception {
    var w = ready("482913");
    for (int i = 0; i < 5; i++) assertFalse(store.verifyWitnessPin(cell, w.id(), "000000".toCharArray(), t0).verified());
    // The fifth wrong witness PIN locked the account for sign-in too: this screen cannot be used to guess PINs past the hospital's limit.
    assertFalse(store.verifyWitnessPin(cell, w.id(), "482913".toCharArray(), t0.plusSeconds(1)).verified(), "locked: even the right PIN is refused");
    assertEquals(Outcome.LOCKED, store.signIn(cell, w.id(), Method.PIN, "482913".toCharArray(), true, t0.plusSeconds(2)).outcome());
    assertEquals(1, audits(w.id(), "SIGNIN_LOCKED"));
    assertEquals(6, audits(w.id(), "WITNESS_PIN_DENIED"));
    // After the lock period the right PIN works again and resets the counter.
    assertTrue(store.verifyWitnessPin(cell, w.id(), "482913".toCharArray(), t0.plus(Duration.ofMinutes(16))).verified());
  }

  @Test void wrongSignInsAndWrongWitnessPinsShareOneCounterUpToTheAdministratorLock() throws Exception {
    var w = ready("482913");
    Instant t = t0;
    for (int i = 0; i < 10; i++) {
      if (i % 2 == 0) store.signIn(cell, w.id(), Method.PIN, "000000".toCharArray(), true, t);
      else store.verifyWitnessPin(cell, w.id(), "000000".toCharArray(), t);
      t = t.plus(Duration.ofMinutes(16));   // past each temporary lock, so every attempt is a real failure
    }
    assertEquals(1, audits(w.id(), "ACCOUNT_LOCKED"));
    assertFalse(store.verifyWitnessPin(cell, w.id(), "482913".toCharArray(), t.plus(Duration.ofDays(1))).verified(), "administrator lock holds");
  }

  @Test void anUnknownOrMalformedStaffIdIsTheSameRefusalAndNeedsTheSameWork() throws Exception {
    ready("482913");
    var unknown = store.verifyWitnessPin(cell, StaffId.format("PPH", 9999), "482913".toCharArray(), t0);
    var malformed = store.verifyWitnessPin(cell, "nobody", "482913".toCharArray(), t0);
    assertEquals(unknown, malformed);
    assertFalse(unknown.verified());
    assertNull(unknown.userRef());
    assertNull(unknown.staffId());
  }

  @Test void aPasswordOnlyAccountOrAPinNotYetSetCannotWitness() throws Exception {
    var w = ready("482913");
    store.adminSetPasswordOnly(cell, w.id(), true, admin, "administrator account for test");
    assertFalse(store.verifyWitnessPin(cell, w.id(), "482913".toCharArray(), t0).verified());
    var x = ready("519274");
    store.adminResetPin(cell, x.id(), admin, "PIN reset for test");
    assertFalse(store.verifyWitnessPin(cell, x.id(), "519274".toCharArray(), t0).verified());
  }

  @Test void thePinIsWipedAndNeverWrittenToTheAudit() throws Exception {
    var w = ready("482913");
    char[] pin = "000000".toCharArray();
    store.verifyWitnessPin(cell, w.id(), pin, t0);
    for (char ch : pin) assertEquals('\0', ch);
    try (var c = connect(); var q = c.createStatement()) {
      q.execute("SET medicuria.signin_cell = '" + cell + "'");
      try (var rs = q.executeQuery("SELECT count(*) FROM medicuria_signin.audit WHERE coalesce(reason,'') LIKE '%000000%' OR coalesce(method,'') LIKE '%000000%'")) {
        rs.next(); assertEquals(0, rs.getLong(1));
      }
    }
  }

  @Test void theBackChannelSecretMustDifferFromTheOthers() {
    String redeem = "r".repeat(40), unlock = "u".repeat(40);
    assertThrows(IllegalArgumentException.class, () -> new SignInServer.Config(cell, "https://issuer.example/cb", redeem, false, 20, "", unlock, redeem));
    assertThrows(IllegalArgumentException.class, () -> new SignInServer.Config(cell, "https://issuer.example/cb", redeem, false, 20, "", unlock, unlock));
    assertThrows(IllegalArgumentException.class, () -> new SignInServer.Config(cell, "https://issuer.example/cb", redeem, false, 20, "", unlock, "short"));
    assertEquals("", new SignInServer.Config(cell, "https://issuer.example/cb", redeem, false, 20, "", unlock).witnessSecret(), "off unless configured");
  }
}
