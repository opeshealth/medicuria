package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * V430 sign-in history (2-doctor My profile > Security). Opt-in like CredentialStorePgTest: MEDICURIA_SIGNIN_PG_TEST=1 with
 * MEDICURIA_SIGNIN_TEST_JDBC_URL, _USER, _PASSWORD pointing at a disposable PostgreSQL. Every value here is a test value.
 */
class SignInEventsPgTest {
  private static String url, user, password;
  private final UUID cell = UUID.randomUUID();
  private final UUID supervisor = UUID.randomUUID();
  private final Instant t0 = Instant.parse("2026-12-19T08:00:00Z");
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
    store = new CredentialStore(CredentialStore.scoped(this::connect, cell), new SecretHasher());
    store.saveSettings(cell, new CredentialStore.Settings(6, 5, 15, 10, true), supervisor, "pilot defaults for test");
  }

  @Test void attemptsAreRecordedForTheAccountOnlyNewestFirstAndAppendOnly() throws Exception {
    String id = StaffId.format("PPH", 1);
    UUID ref = UUID.randomUUID();
    store.createAccount(cell, id, ref, "first-time-test-pw".toCharArray(), supervisor);
    assertTrue(store.recordSignInEvent(cell, null, id, false, "Chrome on Android", "10.0.0.5", t0));
    assertTrue(store.recordSignInEvent(cell, ref, id, true, "Chrome on Android", "10.0.0.5", t0.plusSeconds(60)));
    // An unknown staff ID records nothing: there is nobody to show it to.
    assertFalse(store.recordSignInEvent(cell, null, StaffId.format("PPH", 2), false, "Firefox on Windows", "10.0.0.9", t0));
    var mine = store.signInEvents(cell, ref);
    assertEquals(2, mine.size());
    assertTrue(mine.get(0).succeeded());
    assertFalse(mine.get(1).succeeded());
    assertTrue(store.signInEvents(cell, UUID.randomUUID()).isEmpty());
    assertEquals(java.util.Optional.of(id), store.staffIdOf(cell, ref), "the person's own staff ID, for a profile not linked yet");
    assertTrue(store.staffIdOf(cell, UUID.randomUUID()).isEmpty());
    for (int i = 0; i < 35; i++) store.recordSignInEvent(cell, ref, id, true, "Safari on iOS", null, t0.plusSeconds(120 + i));
    assertEquals(30, store.signInEvents(cell, ref).size());
    try (var c = connect(); var s = c.createStatement()) {
      s.execute("SELECT set_config('medicuria.signin_cell','" + cell + "',false)");
      assertThrows(Exception.class, () -> s.execute("UPDATE medicuria_signin.sign_in_events SET succeeded=false"));
      assertThrows(Exception.class, () -> s.execute("DELETE FROM medicuria_signin.sign_in_events"));
    }
  }

  @Test void deviceLabelKeepsOnlyBrowserAndSystem() {
    assertEquals("Chrome on Android", CredentialStore.deviceLabel("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36"));
    assertEquals("Edge on Windows", CredentialStore.deviceLabel("Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36 Edg/131.0"));
    assertEquals("Browser on unknown system", CredentialStore.deviceLabel(null));
  }
}
