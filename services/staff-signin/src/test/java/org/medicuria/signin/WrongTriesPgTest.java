package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.medicuria.signin.CredentialStore.Method;
import org.medicuria.signin.CredentialStore.Outcome;
import org.medicuria.signin.CredentialStore.UnlockOutcome;

/** V439: wrong tries never pause or lock an account, whatever the settings say. Opt-in like CredentialStorePgTest; every secret here is a test value. */
class WrongTriesPgTest {
  private static final SecretHasher HASHER = new SecretHasher();
  private static final String PASSWORD = "own-test-password-1", PIN = "402917";
  private static String url, user, password;
  private final UUID cell = UUID.randomUUID(), admin = UUID.randomUUID(), person = UUID.randomUUID();
  private final String staffId = StaffId.format("PPH", 1);
  private final Instant t0 = Instant.parse("2026-12-22T08:00:00Z");
  private final List<Integer> waits = new ArrayList<>();
  private int open, openWhileWaiting;
  private CredentialStore store;

  @BeforeAll static void env() {
    assumeTrue("1".equals(System.getenv("MEDICURIA_SIGNIN_PG_TEST")), "set MEDICURIA_SIGNIN_PG_TEST=1 with a disposable PostgreSQL");
    url = System.getenv("MEDICURIA_SIGNIN_TEST_JDBC_URL");
    user = System.getenv("MEDICURIA_SIGNIN_TEST_USER");
    password = System.getenv("MEDICURIA_SIGNIN_TEST_PASSWORD");
  }
  private Connection connect() throws Exception { return DriverManager.getConnection(url, user, password); }
  private List<Path> migrations() throws Exception {
    try (var files = Files.list(Path.of("db", "migration"))) { return files.filter(x -> x.toString().endsWith(".sql")).sorted().toList(); }
  }

  @BeforeEach void schema() throws Exception {
    try (var c = connect(); var s = c.createStatement()) {
      s.execute("DROP SCHEMA IF EXISTS medicuria_signin CASCADE");
      for (Path f : migrations()) s.execute(Files.readString(f));
    }
    // Counts the open connections of the store, to prove that none is held while an answer waits.
    CredentialStore.Connections counted = () -> {
      Connection real = connect();
      open++;
      return (Connection) java.lang.reflect.Proxy.newProxyInstance(getClass().getClassLoader(), new Class<?>[] {Connection.class}, (p, m, a) -> {
        if (m.getName().equals("close") && !real.isClosed()) open--;
        try { return m.invoke(real, a); } catch (java.lang.reflect.InvocationTargetException e) { throw e.getCause(); }
      });
    };
    store = new CredentialStore(CredentialStore.scoped(counted, cell), HASHER).withWaits(n -> { waits.add(n); openWhileWaiting += open; });
    store.saveSettings(cell, new CredentialStore.Settings(6, 1, 1440, 2, true), admin, "the strictest values there are");
    store.createAccount(cell, staffId, person, "first-time-test-pw".toCharArray(), admin);
    assertEquals(CredentialStore.SetResult.OK, store.completeFirstSignIn(cell, staffId, "first-time-test-pw".toCharArray(), PASSWORD.toCharArray(), PIN.toCharArray(), t0));
  }
  private Outcome signIn(Method how, String secret) throws Exception { return store.signIn(cell, staffId, how, secret.toCharArray(), true, t0).outcome(); }
  private String one(String sql) throws Exception {
    try (var c = CredentialStore.scoped(this::connect, cell).open(); var s = c.createStatement(); var r = s.executeQuery(sql)) { r.next(); return r.getString(1); }
  }
  private void sql(String text) throws Exception { try (var c = CredentialStore.scoped(this::connect, cell).open(); var s = c.createStatement()) { s.execute(text); } }

  @Test void afterTwentyWrongTriesTheRightPasswordIsAcceptedAtOnce() throws Exception {
    for (int i = 0; i < 20; i++) assertEquals(Outcome.REFUSED, signIn(i % 2 == 0 ? Method.PASSWORD : Method.PIN, i % 2 == 0 ? "guess" : "000001"));
    assertEquals(List.of(0, 0, 0, 0, 1, 2, 3, 4, 5, 5), waits.subList(0, 10));
    assertEquals("20", one("SELECT count(*) FROM medicuria_signin.audit WHERE kind='SIGNIN_DENIED'"));
    assertEquals("0", one("SELECT count(*) FROM medicuria_signin.audit WHERE kind IN('SIGNIN_LOCKED','ACCOUNT_LOCKED')"));
    assertEquals("18|t|f", one("SELECT failures||'|'||left((locked_until IS NULL)::text,1)||'|'||left(admin_locked::text,1) FROM medicuria_signin.credentials"));
    assertEquals(Outcome.GRANTED, signIn(Method.PASSWORD, PASSWORD));
    assertEquals(5, waits.get(20), "right or wrong, the answer waits the same");
    assertEquals(Outcome.GRANTED, signIn(Method.PIN, PIN));
    assertEquals(0, waits.get(21), "a success ends the waiting");
    assertEquals(0, openWhileWaiting, "no connection and no row lock is held while an answer waits");
  }

  @Test void theRightPinUnlocksTheScreenAndConfirmsAnActionAfterManyWrongTries() throws Exception {
    for (int i = 0; i < 2; i++) assertEquals(UnlockOutcome.REFUSED, store.unlockScreen(cell, person, "000001".toCharArray(), t0));
    assertEquals(UnlockOutcome.SIGN_OUT, store.unlockScreen(cell, person, "000001".toCharArray(), t0), "the third wrong PIN signs the screen out");
    for (int i = 0; i < 9; i++) store.stepUpPin(cell, person, "000001".toCharArray(), "EMERGENCY_ACCESS", t0);
    assertEquals(UnlockOutcome.OK, store.unlockScreen(cell, person, PIN.toCharArray(), t0));
    assertEquals(5, waits.get(waits.size() - 1));
    for (int i = 0; i < 9; i++) store.unlockScreen(cell, person, "000001".toCharArray(), t0);
    assertEquals(UnlockOutcome.OK, store.stepUpPin(cell, person, PIN.toCharArray(), "EMERGENCY_ACCESS", t0));
    for (int i = 0; i < 9; i++) assertEquals(CredentialStore.SetResult.WRONG_CURRENT_SECRET, store.changePin(cell, staffId, "guess".toCharArray(), "583041".toCharArray(), t0));
    assertEquals(CredentialStore.SetResult.OK, store.changePin(cell, staffId, PASSWORD.toCharArray(), "583041".toCharArray(), t0));
    assertEquals(0, openWhileWaiting);
  }

  @Test void theLockOfAnAdministratorStillRefusesAndOnlyAnAdministratorEndsIt() throws Exception {
    sql("UPDATE medicuria_signin.credentials SET admin_locked=true");
    assertEquals(Outcome.LOCKED, signIn(Method.PASSWORD, PASSWORD));
    assertEquals(UnlockOutcome.SIGN_OUT, store.unlockScreen(cell, person, PIN.toCharArray(), t0));
    assertTrue(store.firstSignIns(cell, List.of(person)).get(person).locked());
    assertThrows(IllegalArgumentException.class, () -> store.adminUnlock(cell, staffId, person, "I know this person"), "never for oneself");
    store.adminUnlock(cell, staffId, admin, "identity checked at the desk");
    store.adminUnlock(cell, staffId, admin, "identity checked at the desk");
    assertEquals("1", one("SELECT count(*) FROM medicuria_signin.audit WHERE kind='ACCOUNT_UNLOCKED'"), "a repeated call adds nothing");
    assertEquals(Outcome.GRANTED, signIn(Method.PASSWORD, PASSWORD));
    assertFalse(store.firstSignIns(cell, List.of(person)).get(person).locked());
  }

  /** Tries sent together are checked one after the other; other staff and the person's own device do not wait for them. */
  @Test void triesSentTogetherWaitForEachOtherAndNobodyElseDoes() throws Exception {
    String other = StaffId.format("PPH", 2), device = "a".repeat(64);
    store.createAccount(cell, other, UUID.randomUUID(), "first-time-test-pw".toCharArray(), admin);
    store.recordSignInEvent(cell, person, staffId, true, "Chrome on Windows", null, device, t0);
    for (int i = 0; i < 5; i++) signIn(Method.PIN, "000001");
    var inWait = new java.util.concurrent.CountDownLatch(1); var goOn = new java.util.concurrent.CountDownLatch(1);
    var parallel = new CredentialStore(CredentialStore.scoped(this::connect, cell), HASHER).withWaits(n -> { if (n > 0) { inWait.countDown(); goOn.await(); } });
    try (var pool = java.util.concurrent.Executors.newCachedThreadPool()) {
      try {
        var tries = new ArrayList<java.util.concurrent.Future<Outcome>>();
        for (int i = 0; i < 3; i++) tries.add(pool.submit(() -> parallel.signIn(cell, staffId, Method.PIN, "000001".toCharArray(), true, t0).outcome()));
        assertTrue(inWait.await(20, java.util.concurrent.TimeUnit.SECONDS));
        Thread.sleep(1000);
        assertEquals("6", one("SELECT count(*) FROM medicuria_signin.audit WHERE kind='SIGNIN_DENIED'"), "one was checked, the others wait for its answer");
        assertEquals(Outcome.BUSY, parallel.signIn(cell, staffId, Method.PIN, PIN.toCharArray(), true, t0).outcome(), "not checked and not counted");
        assertEquals(Outcome.MUST_SET_PASSWORD_AND_PIN, parallel.signIn(cell, other, Method.PASSWORD, "first-time-test-pw".toCharArray(), true, t0).outcome());
        var own = pool.submit(() -> parallel.signIn(cell, staffId, Method.PIN, PIN.toCharArray(), true, device, t0).outcome());
        for (int i = 0; i < 100 && !"1".equals(one("SELECT count(*) FROM medicuria_signin.audit WHERE kind='SIGNIN_GRANTED'")); i++) Thread.sleep(100);
        assertEquals("1", one("SELECT count(*) FROM medicuria_signin.audit WHERE kind='SIGNIN_GRANTED'"), "the right PIN on the person's own device is not held up by the line");
        goOn.countDown();
        assertEquals(Outcome.GRANTED, own.get());
        for (var f : tries) assertEquals(Outcome.REFUSED, f.get());
      } finally { goOn.countDown(); }
    }
    assertEquals(Outcome.GRANTED, signIn(Method.PIN, PIN));
  }

  @Test void anUnknownNameWaitsLikeAnAccount() throws Exception {
    for (int i = 0; i < 7; i++) assertEquals(Outcome.REFUSED, store.signIn(cell, StaffId.format("PPH", 999), Method.PASSWORD, "guess".toCharArray(), true, t0).outcome());
    assertEquals(List.of(0, 0, 0, 0, 1, 2, 3), waits);
  }

  @Test void aNewOneTimePasswordReplacesTheOwnPasswordOnlyWithAReason() throws Exception {
    assertEquals("already_active", assertThrows(CredentialStore.NotIssued.class, () -> store.issueOneTimePassword(cell, staffId, person, false, admin, UUID.randomUUID(), t0)).getMessage());
    assertThrows(IllegalArgumentException.class, () -> store.issueOneTimePassword(cell, staffId, person, false, admin, UUID.randomUUID(), "no", t0));
    sql("UPDATE medicuria_signin.credentials SET admin_locked=true");
    String given = store.issueOneTimePassword(cell, staffId, person, false, admin, UUID.randomUUID(), "forgot the password", t0).value();
    assertEquals(Outcome.REFUSED, signIn(Method.PASSWORD, PASSWORD));
    assertEquals(Outcome.MUST_SET_PASSWORD_AND_PIN, signIn(Method.PASSWORD, given));
    assertEquals("forgot the password", one("SELECT reason FROM medicuria_signin.audit WHERE kind='ONE_TIME_PASSWORD_ISSUED'"));
    assertEquals("1", one("SELECT count(*) FROM medicuria_signin.audit WHERE kind='ACCOUNT_UNLOCKED'"));
    assertEquals(t0, store.sessionsValidAfter(cell, person).orElseThrow(), "the sessions from before are over");
  }

  /** Also a program of before V439 that still writes a pause or a lock with its wrong try. */
  @Test void theDatabaseKeepsAPauseOutAndAnAdministratorsLockIn() throws Exception {
    String state = "SELECT failures||'|'||(locked_until IS NULL)||'|'||admin_locked FROM medicuria_signin.credentials";
    sql("UPDATE medicuria_signin.credentials SET failures=failures+1,locked_until=now()+interval '1 hour',admin_locked=true");
    assertEquals("1|true|false", one(state));
    sql("UPDATE medicuria_signin.credentials SET failures=40");
    assertEquals("18|true|false", one(state));
    sql("UPDATE medicuria_signin.credentials SET failures=0,admin_locked=true");
    assertEquals("0|true|true", one(state));
    sql("UPDATE medicuria_signin.credentials SET failures=1,admin_locked=false");
    assertEquals("1|true|true", one(state), "counting a wrong try does not lift it");
  }

  @Test void theMigrationEndsRunningPausesAndLeavesAdministratorLocks() throws Exception {
    try (var c = connect(); var s = c.createStatement()) {
      s.execute("DROP SCHEMA medicuria_signin CASCADE");
      for (Path f : migrations()) {
        if (f.getFileName().toString().startsWith("V439")) {
          s.execute("SELECT set_config('medicuria.signin_cell','" + cell + "',false)");
          s.execute("INSERT INTO medicuria_signin.settings(cell_id,pin_length,lock_after,lock_minutes,admin_lock_after,pin_signin_enabled,updated_by) VALUES('" + cell + "',6,5,15,10,true,'" + admin + "')");
          for (int i = 1; i <= 2; i++)
            s.execute("INSERT INTO medicuria_signin.credentials(cell_id,staff_id,user_ref,password_hash,must_set_password,must_set_pin,failures,locked_until,admin_locked,created_by) VALUES('" + cell + "','"
                + StaffId.format("PPH", i) + "',gen_random_uuid(),'" + HASHER.hash("x-test-only".toCharArray()) + "',true,true,5,now()+interval '1 hour'," + (i == 2) + ",'" + admin + "')");
          s.execute("CREATE FUNCTION medicuria_signin.wrong_tries_never_freeze() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RETURN NEW; END'");
          s.execute("CREATE TRIGGER wrong_tries_never_freeze BEFORE UPDATE ON medicuria_signin.credentials FOR EACH ROW EXECUTE FUNCTION medicuria_signin.wrong_tries_never_freeze()");
          s.execute("SELECT set_config('medicuria.signin_cell','',false)"); // the installer names no hospital
        }
        s.execute(Files.readString(f));
      }
    }
    assertEquals("0", one("SELECT count(*) FROM medicuria_signin.credentials WHERE locked_until IS NOT NULL"));
    assertEquals("1", one("SELECT count(*) FROM medicuria_signin.credentials WHERE admin_locked"));
    assertEquals("0", one("SELECT count(*) FROM pg_proc WHERE proname='wrong_tries_never_freeze'"), "the rule made by hand is replaced");
    assertEquals("wrong_tries_never_pause", one("SELECT string_agg(tgname,',') FROM pg_trigger WHERE tgrelid='medicuria_signin.credentials'::regclass AND tgname LIKE 'wrong_tries%'"));
    assertEquals("true", one("SELECT relforcerowsecurity::text FROM pg_class WHERE oid='medicuria_signin.credentials'::regclass"));
  }
}
