package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.time.Duration;
import java.time.Instant;
import java.util.HashSet;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.medicuria.signin.CredentialStore.Method;
import org.medicuria.signin.CredentialStore.Outcome;

/**
 * Opt-in: MEDICURIA_SIGNIN_PG_TEST=1 with MEDICURIA_SIGNIN_TEST_JDBC_URL, _USER, _PASSWORD pointing at a disposable PostgreSQL.
 * The schema is dropped and recreated before every test. Every secret here is a test value.
 */
class CredentialStorePgTest {
  private static String url, user, password;
  private static final SecretHasher HASHER = new SecretHasher();
  private final UUID cell = UUID.randomUUID();
  private final UUID admin = UUID.randomUUID();
  private final Instant t0 = Instant.parse("2026-12-09T08:00:00Z");
  private CredentialStore store;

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
    store.saveSettings(cell, new CredentialStore.Settings(6, 5, 15, 10, true), admin, "pilot defaults for test");
  }

  private final java.util.concurrent.atomic.AtomicInteger seq = new java.util.concurrent.atomic.AtomicInteger();

  private String newAccount(String oneTimePassword) throws Exception {
    String id = StaffId.format("PPH", seq.incrementAndGet());
    store.createAccount(cell, id, UUID.randomUUID(), oneTimePassword.toCharArray(), admin);
    return id;
  }

  private String ready(String pw, String pin) throws Exception {
    String id = newAccount("first-time-test-pw");
    assertEquals(Outcome.MUST_SET_PASSWORD_AND_PIN, store.signIn(cell, id, Method.PASSWORD, "first-time-test-pw".toCharArray(), true, t0).outcome());
    assertEquals(CredentialStore.SetResult.OK, store.completeFirstSignIn(cell, id, "first-time-test-pw".toCharArray(), pw.toCharArray(), pin.toCharArray(), t0));
    return id;
  }

  @Test void accountTakesTheStaffIdHrGeneratedAndRefusesOthers() throws Exception {
    String a = newAccount("first-time-test-pw");
    assertThrows(Exception.class, () -> store.createAccount(cell, a, UUID.randomUUID(), "first-time-test-pw".toCharArray(), admin), "same ID twice");
    String bad = StaffId.format("PPH", 127);
    String wrongCheck = bad.substring(0, bad.length() - 1) + (char) ('0' + ((bad.charAt(bad.length() - 1) - '0' + 1) % 10));
    assertThrows(IllegalArgumentException.class, () -> store.createAccount(cell, wrongCheck, UUID.randomUUID(), "first-time-test-pw".toCharArray(), admin), "bad check digit");
    assertThrows(IllegalArgumentException.class, () -> store.createAccount(cell, "OLD-77", UUID.randomUUID(), "first-time-test-pw".toCharArray(), admin), "old staff number");
    assertThrows(IllegalArgumentException.class, () -> store.createAccount(cell, StaffId.format("PPH", 5000), UUID.randomUUID(), "short".toCharArray(), admin), "short one-time password");
  }

  @Test void settingsChangesAreKeptInHistory() throws Exception {
    store.saveSettings(cell, new CredentialStore.Settings(8, 5, 15, 10, true), admin, "longer PINs from January");
    assertEquals(8, store.settings(cell).pinLength());
    assertEquals(2, store.settingsHistoryCount(cell));
    assertThrows(IllegalArgumentException.class, () -> store.saveSettings(cell, new CredentialStore.Settings(8, 5, 15, 10, true), admin, "no"));
  }

  @Test void firstSignInRequiresPasswordAndPinBeforeAnythingElse() throws Exception {
    String id = newAccount("first-time-test-pw");
    assertEquals(Outcome.REFUSED, store.signIn(cell, id, Method.PIN, "402917".toCharArray(), true, t0).outcome());
    assertEquals(Outcome.MUST_SET_PASSWORD_AND_PIN, store.signIn(cell, id, Method.PASSWORD, "first-time-test-pw".toCharArray(), true, t0).outcome());
    assertEquals(CredentialStore.SetResult.PIN_TOO_EASY, store.completeFirstSignIn(cell, id, "first-time-test-pw".toCharArray(), "new-test-password-1".toCharArray(), "123456".toCharArray(), t0));
    assertEquals(CredentialStore.SetResult.WRONG_CURRENT_SECRET, store.completeFirstSignIn(cell, id, "wrong".toCharArray(), "new-test-password-1".toCharArray(), "402917".toCharArray(), t0));
    assertEquals(CredentialStore.SetResult.OK, store.completeFirstSignIn(cell, id, "first-time-test-pw".toCharArray(), "new-test-password-1".toCharArray(), "402917".toCharArray(), t0));
    assertEquals(Outcome.GRANTED, store.signIn(cell, id, Method.PIN, "402917".toCharArray(), true, t0).outcome());
    assertEquals(Outcome.GRANTED, store.signIn(cell, id, Method.PASSWORD, "new-test-password-1".toCharArray(), true, t0).outcome());
    assertEquals(Outcome.REFUSED, store.signIn(cell, id, Method.PASSWORD, "first-time-test-pw".toCharArray(), true, t0).outcome());
  }

  @Test void typedIdIsForgiving() throws Exception {
    String id = ready("new-test-password-1", "402917");
    assertEquals(Outcome.GRANTED, store.signIn(cell, id.toLowerCase().replace("-", ""), Method.PIN, "402917".toCharArray(), true, t0).outcome());
  }

  @Test void unknownIdAndWrongSecretLookTheSame() throws Exception {
    String id = ready("new-test-password-1", "402917");
    var unknown = store.signIn(cell, StaffId.format("PPH", 999), Method.PIN, "402917".toCharArray(), true, t0);
    var wrong = store.signIn(cell, id, Method.PIN, "402918".toCharArray(), true, t0);
    var garbage = store.signIn(cell, "<script>", Method.PIN, "402917".toCharArray(), true, t0);
    assertEquals(Outcome.REFUSED, unknown.outcome());
    assertEquals(Outcome.REFUSED, wrong.outcome());
    assertEquals(Outcome.REFUSED, garbage.outcome());
  }

  @Test void pinRefusedWhenNotAllowedForTheRoleOrHospital() throws Exception {
    String id = ready("new-test-password-1", "402917");
    assertEquals(Outcome.PIN_NOT_ALLOWED, store.signIn(cell, id, Method.PIN, "402917".toCharArray(), false, t0).outcome());
    store.saveSettings(cell, new CredentialStore.Settings(6, 5, 15, 10, false), admin, "PIN sign-in paused");
    assertEquals(Outcome.PIN_NOT_ALLOWED, store.signIn(cell, id, Method.PIN, "402917".toCharArray(), true, t0).outcome());
    assertEquals(Outcome.GRANTED, store.signIn(cell, id, Method.PASSWORD, "new-test-password-1".toCharArray(), true, t0).outcome());
  }

  @Test void lockoutSurvivesANewStoreAndNeedsAdminAfterTen() throws Exception {
    String id = ready("new-test-password-1", "402917");
    for (int i = 0; i < 5; i++) store.signIn(cell, id, Method.PIN, "000001".toCharArray(), true, t0);
    var restarted = new CredentialStore(CredentialStore.scoped(this::connect, cell), HASHER);
    assertEquals(Outcome.LOCKED, restarted.signIn(cell, id, Method.PIN, "402917".toCharArray(), true, t0.plusSeconds(60)).outcome());
    Instant later = t0.plus(Duration.ofMinutes(16));
    for (int i = 0; i < 5; i++) restarted.signIn(cell, id, Method.PASSWORD, "nope".toCharArray(), true, later);
    assertEquals(Outcome.LOCKED, restarted.signIn(cell, id, Method.PIN, "402917".toCharArray(), true, later.plus(Duration.ofDays(2))).outcome());
    restarted.adminUnlock(cell, id, admin, "identity checked at the desk");
    assertEquals(Outcome.GRANTED, restarted.signIn(cell, id, Method.PIN, "402917".toCharArray(), true, later.plus(Duration.ofDays(2))).outcome());
  }

  @Test void changingThePinNeedsThePasswordAndWrongPasswordsCountTowardLockout() throws Exception {
    String id = ready("new-test-password-1", "402917");
    assertEquals(CredentialStore.SetResult.PIN_TOO_EASY, store.changePin(cell, id, "new-test-password-1".toCharArray(), "111111".toCharArray(), t0));
    assertEquals(CredentialStore.SetResult.OK, store.changePin(cell, id.toLowerCase().replace("-", ""), "new-test-password-1".toCharArray(), "583041".toCharArray(), t0));
    assertEquals(Outcome.GRANTED, store.signIn(cell, id, Method.PIN, "583041".toCharArray(), true, t0).outcome());
    assertEquals(Outcome.REFUSED, store.signIn(cell, id, Method.PIN, "402917".toCharArray(), true, t0).outcome(), "the old PIN stops working");
    for (int i = 0; i < 5; i++)
      assertEquals(CredentialStore.SetResult.WRONG_CURRENT_SECRET, store.changePin(cell, id, "guess".toCharArray(), "694207".toCharArray(), t0));
    assertEquals(Outcome.LOCKED, store.signIn(cell, id, Method.PASSWORD, "new-test-password-1".toCharArray(), true, t0).outcome(), "guesses here lock the account like at sign-in");
    assertEquals(CredentialStore.SetResult.WRONG_CURRENT_SECRET, store.changePin(cell, id, "new-test-password-1".toCharArray(), "694207".toCharArray(), t0), "and a locked account cannot change its PIN");
    assertEquals(CredentialStore.SetResult.WRONG_CURRENT_SECRET, store.changePin(cell, "PPH-999999-0", "new-test-password-1".toCharArray(), "694207".toCharArray(), t0), "an unknown ID looks the same");
  }

  @Test void changePinIsNotForFirstSignInOrPasswordOnlyAccounts() throws Exception {
    String fresh = newAccount("first-time-test-pw");
    assertEquals(CredentialStore.SetResult.NOT_EXPECTED, store.changePin(cell, fresh, "first-time-test-pw".toCharArray(), "583041".toCharArray(), t0));
    String adminAccount = ready("new-test-password-2", "402917");
    store.adminSetPasswordOnly(cell, adminAccount, true, admin, "has administrator powers");
    assertEquals(CredentialStore.SetResult.NOT_EXPECTED, store.changePin(cell, adminAccount, "new-test-password-2".toCharArray(), "583041".toCharArray(), t0));
  }

  @Test void adminResetPinForcesANewPinAtNextPasswordSignIn() throws Exception {
    String id = ready("new-test-password-1", "402917");
    assertThrows(IllegalArgumentException.class, () -> store.adminResetPin(cell, id, admin, "no"));
    store.adminResetPin(cell, id, admin, "staff member forgot the PIN");
    assertEquals(Outcome.REFUSED, store.signIn(cell, id, Method.PIN, "402917".toCharArray(), true, t0).outcome());
    assertEquals(Outcome.MUST_SET_PIN, store.signIn(cell, id, Method.PASSWORD, "new-test-password-1".toCharArray(), true, t0).outcome());
    assertEquals(CredentialStore.SetResult.OK, store.setPinAfterReset(cell, id, "new-test-password-1".toCharArray(), "583012".toCharArray(), t0));
    assertEquals(Outcome.GRANTED, store.signIn(cell, id, Method.PIN, "583012".toCharArray(), true, t0).outcome());
  }

  @Test void onlyHashesAreStoredAndAuditHasNoSecrets() throws Exception {
    String id = ready("new-test-password-1", "402917");
    store.signIn(cell, id, Method.PIN, "402918".toCharArray(), true, t0);
    try (var c = connect(); var s = c.createStatement()) {
      var rs = s.executeQuery("SELECT password_hash, pin_hash FROM medicuria_signin.credentials");
      assertTrue(rs.next());
      assertTrue(rs.getString(1).startsWith("$argon2id$") && rs.getString(2).startsWith("$argon2id$"));
      var all = s.executeQuery("SELECT string_agg(c::text, '|') FROM medicuria_signin.credentials c");
      all.next();
      var dump = new StringBuilder(all.getString(1));
      var audit = s.executeQuery("SELECT string_agg(a::text, '|') FROM medicuria_signin.audit a");
      audit.next();
      dump.append(audit.getString(1));
      for (String secret : new String[] {"402917", "402918", "new-test-password-1", "first-time-test-pw"})
        assertFalse(dump.toString().contains(secret), secret);
      var kinds = new HashSet<String>();
      var k = s.executeQuery("SELECT kind FROM medicuria_signin.audit");
      while (k.next()) kinds.add(k.getString(1));
      assertTrue(kinds.containsAll(java.util.List.of("ACCOUNT_CREATED", "FIRST_SIGNIN_COMPLETED", "SIGNIN_DENIED")), kinds.toString());
    }
  }

  @Test void auditIsAppendOnlyAndHashColumnsRefusePlainText() throws Exception {
    String id = ready("new-test-password-1", "402917");
    try (var c = connect(); var s = c.createStatement()) {
      assertThrows(java.sql.SQLException.class, () -> s.execute("DELETE FROM medicuria_signin.audit"));
      assertThrows(java.sql.SQLException.class, () -> s.execute("UPDATE medicuria_signin.credentials SET pin_hash='402917' WHERE staff_id='" + id + "'"));
    }
  }
}
