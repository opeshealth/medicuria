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

/**
 * A SUSPENDED or CLOSED workforce account cannot sign in or unlock a screen, its existing sessions end, and an unreadable identity database
 * changes nothing (owner decision 2026-12-19). Sign-in database for real (opt-in like CredentialStorePgTest); the identity answer is given
 * directly, as AccountStatusReader would give it. Every secret here is a test value.
 */
class AccountStatusPgTest {
  private static String url, user, password;
  private static final SecretHasher HASHER = new SecretHasher();
  private final UUID cell = UUID.randomUUID(), supervisor = UUID.randomUUID();
  private final Instant t0 = Instant.parse("2026-12-19T08:00:00Z");
  private final Map<UUID, String> statuses = new HashMap<>();
  private boolean identityDown;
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
    store = new CredentialStore(CredentialStore.scoped(this::connect, cell), HASHER).withAccountStatus((c, ref) -> {
      if (identityDown) throw new IllegalStateException("identity database unreachable");
      return Optional.ofNullable(statuses.get(ref));
    });
    store.saveSettings(cell, new CredentialStore.Settings(6, 5, 15, 10, true), supervisor, "pilot defaults for test");
  }
  private UUID person(String id) throws Exception {
    UUID ref = UUID.randomUUID();
    store.createAccount(cell, id, ref, "first-time-test-pw".toCharArray(), supervisor);
    assertEquals(CredentialStore.SetResult.OK, store.completeFirstSignIn(cell, id, "first-time-test-pw".toCharArray(), "test password 1".toCharArray(), "481926".toCharArray(), t0));
    return ref;
  }
  private long audits(String kind) throws Exception {
    try (var c = CredentialStore.scoped(this::connect, cell).open(); var q = c.prepareStatement("SELECT count(*) FROM medicuria_signin.audit WHERE cell_id=? AND kind=?")) {
      q.setObject(1, cell); q.setString(2, kind);
      try (var r = q.executeQuery()) { r.next(); return r.getLong(1); }
    }
  }

  @Test void suspendedAndClosedAccountsAreRefusedWithTheRightSecret() throws Exception {
    String id = StaffId.format("PPH", 1);
    UUID ref = person(id);
    statuses.put(ref, "ACTIVE");
    assertEquals(Outcome.GRANTED, store.signIn(cell, id, Method.PASSWORD, "test password 1".toCharArray(), true, t0.plusSeconds(10)).outcome());
    statuses.put(ref, "SUSPENDED");
    assertEquals(Outcome.REFUSED, store.signIn(cell, id, Method.PASSWORD, "test password 1".toCharArray(), true, t0.plusSeconds(20)).outcome());
    assertEquals(Outcome.REFUSED, store.signIn(cell, id, Method.PIN, "481926".toCharArray(), true, t0.plusSeconds(30)).outcome());
    assertEquals(UnlockOutcome.SIGN_OUT, store.unlockScreen(cell, ref, "481926".toCharArray(), t0.plusSeconds(40)));
    statuses.put(ref, "CLOSED");
    assertEquals(Outcome.REFUSED, store.signIn(cell, id, Method.PASSWORD, "test password 1".toCharArray(), true, t0.plusSeconds(50)).outcome());
    assertEquals(4, audits("ACCOUNT_STATUS_REFUSED"));
    statuses.put(ref, "ACTIVE");
    assertEquals(Outcome.GRANTED, store.signIn(cell, id, Method.PASSWORD, "test password 1".toCharArray(), true, t0.plusSeconds(60)).outcome(),
        "status refusals are not counted as wrong secrets");
  }

  @Test void anUnreadableIdentityDatabaseOrNoAccountChangesNothing() throws Exception {
    String id = StaffId.format("PPH", 2);
    UUID ref = person(id);
    identityDown = true;
    assertEquals(Outcome.GRANTED, store.signIn(cell, id, Method.PASSWORD, "test password 1".toCharArray(), true, t0.plusSeconds(10)).outcome());
    assertEquals(UnlockOutcome.OK, store.unlockScreen(cell, ref, "481926".toCharArray(), t0.plusSeconds(20)));
    identityDown = false;
    assertEquals(Outcome.GRANTED, store.signIn(cell, id, Method.PIN, "481926".toCharArray(), true, t0.plusSeconds(30)).outcome(), "no workforce account: as before");
  }

  @Test void endingSessionsStampsTheV405TimeAndIsAudited() throws Exception {
    String id = StaffId.format("PPH", 3);
    UUID ref = person(id);
    Instant at = t0.plusSeconds(100);
    assertTrue(store.endSessions(cell, ref, at));
    assertEquals(Optional.of(at), store.sessionsValidAfter(cell, ref));
    assertEquals(1, audits("SESSIONS_ENDED"));
    assertFalse(store.endSessions(cell, UUID.randomUUID(), at), "nobody to sign out");
  }
}
