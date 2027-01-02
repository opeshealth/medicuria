package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** V438: when a running session may be renewed. Opt-in like CredentialStorePgTest; every secret here is a test value. */
class SessionLengthPgTest {
  private static final String SESSION = "session-number-one", REDEEM = "synthetic-redeem-secret-for-tests-only", UNLOCK = "synthetic-unlock-secret-for-tests-only";
  private static String url, user, password;
  private final UUID cell = UUID.randomUUID(), supervisor = UUID.randomUUID(), person = UUID.randomUUID();
  private final String staffId = StaffId.format("PPH", 1);
  private final Instant t0 = Instant.now().minusSeconds(3600).truncatedTo(java.time.temporal.ChronoUnit.SECONDS);
  private String status = "ACTIVE";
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
    store = new CredentialStore(CredentialStore.scoped(this::connect, cell), new SecretHasher()).withAccountStatus((c, ref) -> Optional.of(status));
    store.saveSettings(cell, new CredentialStore.Settings(6, 5, 15, 10, true), supervisor, "defaults for the test");
    store.createAccount(cell, staffId, person, "first-time-test-pw".toCharArray(), supervisor);
  }
  private boolean allowed(String session, Instant now) throws Exception { return store.sessionCheck(cell, person, session, t0, now).allowed(); }
  private void sql(String text) throws Exception {
    try (var c = CredentialStore.scoped(this::connect, cell).open(); var s = c.createStatement()) { s.execute(text); }
  }

  @Test void aShiftIsTwelveHoursAndAHospitalSetting() throws Exception {
    assertEquals(new CredentialStore.SessionCheck(true, true, 12, 5), store.sessionCheck(cell, person, SESSION, t0, t0.plus(Duration.ofHours(12)).minusSeconds(1)));
    assertFalse(allowed(SESSION, t0.plus(Duration.ofHours(12))));
    sql("UPDATE medicuria_signin.settings SET session_max_hours=8");
    assertFalse(allowed(SESSION, t0.plus(Duration.ofHours(8))));
    assertTrue(allowed(SESSION, t0.plus(Duration.ofHours(7))));
    assertThrows(Exception.class, () -> sql("UPDATE medicuria_signin.settings SET session_max_hours=25"));
  }

  @Test void lockedSuspendedAndEndedAccountsAreNotRenewed() throws Exception {
    Instant now = t0.plusSeconds(600);
    status = "SUSPENDED"; assertFalse(allowed(SESSION, now));
    status = "CLOSED"; assertFalse(allowed(SESSION, now));
    status = "ACTIVE"; assertTrue(allowed(SESSION, now));
    sql("UPDATE medicuria_signin.credentials SET admin_locked=true"); assertFalse(allowed(SESSION, now));
    sql("UPDATE medicuria_signin.credentials SET admin_locked=false"); sql("UPDATE medicuria_signin.credentials SET failures=18"); assertTrue(allowed(SESSION, now), "wrong tries end no session");
    assertTrue(store.endSessions(cell, person, t0.plusSeconds(1)));
    assertFalse(allowed(SESSION, now), "sessions from before the end are over");
    assertTrue(store.sessionCheck(cell, person, "a-later-sign-in-1", t0.plusSeconds(2), now).allowed());
  }

  @Test void aSignOutEndsThatSessionOnlyOnceAndForGood() throws Exception {
    Instant now = t0.plusSeconds(600);
    store.endSession(cell, person, SESSION, now);
    store.endSession(cell, person, SESSION, now.plusSeconds(5));
    assertFalse(allowed(SESSION, now));
    assertTrue(allowed("the-other-computer", now), "the same person at another computer stays signed in");
    try (var c = CredentialStore.scoped(this::connect, cell).open(); var s = c.createStatement(); var r = s.executeQuery("SELECT count(*),min(staff_id) FROM medicuria_signin.audit WHERE kind='SIGNED_OUT'")) {
      r.next(); assertEquals(1, r.getInt(1)); assertEquals(staffId, r.getString(2));
    }
  }

  @Test void aOneClickSignInIsWrittenOnceWithThePersonBehindIt() throws Exception {
    UUID withoutAccount = UUID.randomUUID();
    store.oneClickSignIn(cell, person, SESSION, t0);
    store.oneClickSignIn(cell, person, SESSION, t0.plusSeconds(5));
    store.oneClickSignIn(cell, withoutAccount, SESSION, t0);
    try (var c = CredentialStore.scoped(this::connect, cell).open(); var s = c.createStatement();
         var r = s.executeQuery("SELECT actor_id,staff_id,method FROM medicuria_signin.audit WHERE kind='SIGNIN_GRANTED' AND reason LIKE 'one click %' ORDER BY staff_id NULLS LAST")) {
      assertTrue(r.next()); assertEquals(person, r.getObject(1, UUID.class)); assertEquals(staffId, r.getString(2)); assertNull(r.getString(3), "neither password nor PIN was used");
      assertTrue(r.next()); assertEquals(withoutAccount, r.getObject(1, UUID.class)); assertNull(r.getString(2));
      assertFalse(r.next(), "a repeated call adds nothing");
    }
  }

  @Test void aJobOpenedByAReviewerStandsUnderTheReviewerOnceForEachOpening() throws Exception {
    UUID reviewer = UUID.randomUUID();
    store.oneClickSignIn(cell, person, SESSION, reviewer, "opening-number-0001", t0);
    store.oneClickSignIn(cell, person, SESSION, reviewer, "opening-number-0001", t0.plusSeconds(5));
    store.oneClickSignIn(cell, person, SESSION, reviewer, "opening-number-0002", t0.plusSeconds(9));
    try (var c = CredentialStore.scoped(this::connect, cell).open(); var s = c.createStatement();
         var r = s.executeQuery("SELECT actor_id,staff_id,reason FROM medicuria_signin.audit WHERE kind='SIGNIN_GRANTED' AND reason LIKE 'one click %' ORDER BY occurred_at")) {
      for (int i = 0; i < 2; i++) { assertTrue(r.next()); assertEquals(reviewer, r.getObject(1, UUID.class)); assertEquals(staffId, r.getString(2)); assertTrue(r.getString(3).contains(person.toString())); }
      assertFalse(r.next(), "a repeated call adds nothing");
    }
  }

  @Test void somebodyWithoutASignInHereIsNamedAsUnknown() throws Exception {
    assertEquals(new CredentialStore.SessionCheck(true, false, 12, 5), store.sessionCheck(cell, UUID.randomUUID(), SESSION, t0, t0.plusSeconds(60)));
  }

  @Test void eachAddressAnswersOnlyItsOwnCaller() throws Exception {
    var server = new SignInServer(store, new SignInServer.Config(cell, "https://issuer.test/return", REDEEM, false, 20, "", UNLOCK), Clock.systemUTC());
    int port = server.start("127.0.0.1", 0);
    try {
      String form = "user_ref=" + person + "&session_id=" + SESSION, check = form + "&signed_in_at=" + t0.getEpochSecond();
      assertEquals("401", post(port, "session-check", UNLOCK, check).split(" ")[0]);
      assertEquals("401", post(port, "session-end", REDEEM, form).split(" ")[0]);
      assertEquals("400", post(port, "session-check", REDEEM, form).split(" ")[0]);
      assertEquals("401", post(port, "session-start", UNLOCK, form).split(" ")[0]);
      assertEquals("400", post(port, "session-start", REDEEM, "user_ref=" + person).split(" ")[0]);
      assertEquals("200 {\"recorded\":true}", post(port, "session-start", REDEEM, form));
      assertEquals("400", post(port, "session-start", REDEEM, form.replace("user_ref", "opened_account") + "&opened_by=" + person).split(" ")[0], "an opening without its number");
      assertEquals("400", post(port, "session-start", REDEEM, form.replace("user_ref", "opened_account")).split(" ")[0], "an opening without the reviewer: what a service from before openings answers too");
      assertEquals("400", post(port, "session-start", REDEEM, form + "&opened_by=" + person + "&opening_id=opening-number-0001").split(" ")[0], "two ways of naming the account");
      assertEquals("200 {\"recorded\":true,\"opened_by\":true}", post(port, "session-start", REDEEM, form.replace("user_ref", "opened_account") + "&opened_by=" + person + "&opening_id=opening-number-0001"));
      assertEquals("200 {\"allowed\":true,\"known\":true,\"maxHours\":12,\"idleMinutes\":5}", post(port, "session-check", REDEEM, check));
      assertEquals("401", post(port, "session-state", REDEEM, check).split(" ")[0]);
      assertEquals("400", post(port, "session-state", UNLOCK, form).split(" ")[0]);
      assertEquals("200 {\"allowed\":true}", post(port, "session-state", UNLOCK, check));
      assertEquals("200 {\"ended\":true}", post(port, "session-end", UNLOCK, form));
      assertEquals("200 {\"allowed\":false}", post(port, "session-state", UNLOCK, check));
      assertEquals("200 {\"allowed\":false,\"known\":true,\"maxHours\":12,\"idleMinutes\":5}", post(port, "session-check", REDEEM, check));
    } finally { server.stop(); }
  }
  @Test void aLockIsKeptUntilThePersonsPinAndOnlyForItsOwnSession() throws Exception {
    sql("UPDATE medicuria_signin.credentials SET must_set_password=false,must_set_pin=false,pin_hash='" + new SecretHasher().hash("481926".toCharArray()) + "'");
    String other = "the-other-computer";
    Instant now = t0.plusSeconds(600);
    store.lockSession(cell, person, SESSION, now);
    store.lockSession(cell, person, other, now);
    assertTrue(store.sessionLocked(cell, person, SESSION));
    assertFalse(store.sessionLocked(cell, UUID.randomUUID(), SESSION), "the lock belongs to the person of the session");
    assertTrue(allowed(SESSION, now), "the issuer still renews the held token of a locked session");
    assertEquals(CredentialStore.UnlockOutcome.REFUSED, store.unlockScreen(cell, person, "000001".toCharArray(), SESSION, now.plusSeconds(5)));
    assertTrue(store.sessionLocked(cell, person, SESSION), "a wrong PIN frees nothing");
    assertEquals(CredentialStore.UnlockOutcome.OK, store.unlockScreen(cell, person, "481926".toCharArray(), SESSION, now.plusSeconds(10)));
    assertFalse(store.sessionLocked(cell, person, SESSION));
    assertTrue(store.sessionLocked(cell, person, other), "the screen at the other computer stays locked");
    store.lockSession(cell, person, SESSION, now.plusSeconds(20));
    assertTrue(store.sessionLocked(cell, person, SESSION), "a second lock counts again");
    assertEquals(CredentialStore.UnlockOutcome.OK, store.unlockScreen(cell, person, "481926".toCharArray(), now.plusSeconds(30)));
    assertFalse(store.sessionLocked(cell, person, SESSION), "an unlock of the version before names no session");
  }

  @Test void aLockedSessionIsNotAllowedForTheWebServer() throws Exception {
    var server = new SignInServer(store, new SignInServer.Config(cell, "https://issuer.test/return", REDEEM, false, 20, "", UNLOCK), Clock.systemUTC());
    int port = server.start("127.0.0.1", 0);
    try {
      String form = "user_ref=" + person + "&session_id=" + SESSION, check = form + "&signed_in_at=" + t0.getEpochSecond();
      assertEquals("401", post(port, "session-lock", REDEEM, form).split(" ")[0]);
      assertEquals("400", post(port, "session-lock", UNLOCK, "user_ref=" + person).split(" ")[0]);
      assertEquals("200 {\"locked\":true}", post(port, "session-lock", UNLOCK, form));
      assertEquals("200 {\"allowed\":false}", post(port, "session-state", UNLOCK, check));
      assertEquals("200 {\"allowed\":true,\"known\":true,\"maxHours\":12,\"idleMinutes\":5}", post(port, "session-check", REDEEM, check));
    } finally { server.stop(); }
  }
  private static String post(int port, String path, String secret, String form) throws Exception {
    var r = HttpClient.newHttpClient().send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/internal/" + path)).header("Authorization", "Bearer " + secret)
        .header("Content-Type", "application/x-www-form-urlencoded").POST(HttpRequest.BodyPublishers.ofString(form)).build(), HttpResponse.BodyHandlers.ofString());
    return r.statusCode() + " " + r.body();
  }
}
