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
  // ---- screen lock (V004) ----------------------------------------------------------------------------------------------------

  private UUID readyRef(String pin) throws Exception {
    String id = StaffId.format("PPH", seq.incrementAndGet());
    UUID ref = UUID.randomUUID();
    store.createAccount(cell, id, ref, "first-time-test-pw".toCharArray(), admin);
    assertEquals(Outcome.MUST_SET_PASSWORD_AND_PIN, store.signIn(cell, id, Method.PASSWORD, "first-time-test-pw".toCharArray(), true, t0).outcome());
    assertEquals(CredentialStore.SetResult.OK, store.completeFirstSignIn(cell, id, "first-time-test-pw".toCharArray(), "new-test-password-1".toCharArray(), pin.toCharArray(), t0));
    return ref;
  }

  private java.util.List<String> kinds() throws Exception {
    try (var c = connect(); var s = c.createStatement()) {
      s.execute("SELECT set_config('medicuria.signin_cell','" + cell + "',false)");
      var r = s.executeQuery("SELECT kind FROM medicuria_signin.audit ORDER BY occurred_at, kind");
      var out = new java.util.ArrayList<String>();
      while (r.next()) out.add(r.getString(1));
      return out;
    }
  }

  @Test void screenUnlocksWithTheOwnPinAndIsAudited() throws Exception {
    UUID ref = readyRef("402917");
    assertEquals(CredentialStore.UnlockOutcome.OK, store.unlockScreen(cell, ref, "402917".toCharArray(), t0.plusSeconds(60)));
    assertTrue(kinds().contains("SCREEN_UNLOCKED"));
    // Another person's PIN never unlocks this person's screen.
    UUID other = readyRef("839172");
    assertEquals(CredentialStore.UnlockOutcome.REFUSED, store.unlockScreen(cell, ref, "839172".toCharArray(), t0.plusSeconds(70)));
    assertEquals(CredentialStore.UnlockOutcome.OK, store.unlockScreen(cell, other, "839172".toCharArray(), t0.plusSeconds(80)));
  }

  @Test void wrongPinsSignOutAfterTheHospitalsTriesAndCountTowardsTheAccountLockout() throws Exception {
    store.saveSettings(cell, new CredentialStore.Settings(6, 5, 15, 10, true, 2, 5), admin, "two tries for test");
    UUID ref = readyRef("402917");
    assertEquals(CredentialStore.UnlockOutcome.REFUSED, store.unlockScreen(cell, ref, "111111".toCharArray(), t0.plusSeconds(60)));
    assertEquals(CredentialStore.UnlockOutcome.SIGN_OUT, store.unlockScreen(cell, ref, "111112".toCharArray(), t0.plusSeconds(61)));
    // Once signed out by the lock screen, even the right PIN does not unlock it: the person signs in again.
    assertEquals(CredentialStore.UnlockOutcome.SIGN_OUT, store.unlockScreen(cell, ref, "402917".toCharArray(), t0.plusSeconds(62)));
    assertEquals(3, kinds().stream().filter("SCREEN_UNLOCK_DENIED"::equals).count());
    // The two wrong PINs count in the sign-in failure counter: three wrong sign-ins more lock the account (lock_after 5).
    for (int i = 0; i < 3; i++) store.signIn(cell, staffIdOf(ref), Method.PASSWORD, "wrong-password-x".toCharArray(), true, t0.plusSeconds(70 + i));
    assertEquals(Outcome.LOCKED, store.signIn(cell, staffIdOf(ref), Method.PASSWORD, "new-test-password-1".toCharArray(), true, t0.plusSeconds(80)).outcome());
  }

  @Test void aLockedPasswordOnlyOrUnknownAccountCannotUnlockTheScreen() throws Exception {
    assertEquals(CredentialStore.UnlockOutcome.SIGN_OUT, store.unlockScreen(cell, UUID.randomUUID(), "402917".toCharArray(), t0));
    UUID ref = readyRef("402917");
    store.adminSetPasswordOnly(cell, staffIdOf(ref), true, admin, "administrator powers");
    assertEquals(CredentialStore.UnlockOutcome.SIGN_OUT, store.unlockScreen(cell, ref, "402917".toCharArray(), t0.plusSeconds(60)));
    UUID locked = readyRef("839172");
    for (int i = 0; i < 5; i++) store.signIn(cell, staffIdOf(locked), Method.PASSWORD, "wrong-password-x".toCharArray(), true, t0.plusSeconds(100 + i));
    assertEquals(CredentialStore.UnlockOutcome.SIGN_OUT, store.unlockScreen(cell, locked, "839172".toCharArray(), t0.plusSeconds(120)));
    assertEquals(CredentialStore.UnlockOutcome.REFUSED, store.unlockScreen(cell, ref, "".toCharArray(), t0.plusSeconds(130)));
  }

  @Test void screenLockSettingsAreStoredWithHistoryAndBounded() throws Exception {
    assertEquals(3, store.settings(cell).screenUnlockTries());
    assertEquals(5, store.settings(cell).idleLockMinutes());
    store.saveSettings(cell, new CredentialStore.Settings(6, 5, 15, 10, true, 4, 10), admin, "ward computers");
    assertEquals(4, store.settings(cell).screenUnlockTries());
    assertEquals(10, store.settings(cell).idleLockMinutes());
    assertThrows(IllegalArgumentException.class, () -> new CredentialStore.Settings(6, 5, 15, 10, true, 0, 5));
    assertThrows(IllegalArgumentException.class, () -> new CredentialStore.Settings(6, 5, 15, 10, true, 3, 121));
  }

  private String staffIdOf(UUID ref) throws Exception {
    try (var c = connect(); var s = c.createStatement()) {
      s.execute("SELECT set_config('medicuria.signin_cell','" + cell + "',false)");
      var r = s.executeQuery("SELECT staff_id FROM medicuria_signin.credentials WHERE user_ref='" + ref + "'");
      assertTrue(r.next());
      return r.getString(1);
    }
  }
}
