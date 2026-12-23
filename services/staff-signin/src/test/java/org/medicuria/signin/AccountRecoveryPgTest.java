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
import org.medicuria.signin.CredentialStore.RecoverResult;
import org.medicuria.signin.CredentialStore.RecoveryIssuer;

/**
 * Account recovery (drawing 22, G-S02). Opt-in like CredentialStorePgTest: MEDICURIA_SIGNIN_PG_TEST=1 with
 * MEDICURIA_SIGNIN_TEST_JDBC_URL, _USER, _PASSWORD pointing at a disposable PostgreSQL. Every secret here is a test value.
 */
class AccountRecoveryPgTest {
  private static String url, user, password;
  private static final SecretHasher HASHER = new SecretHasher();
  private final UUID cell = UUID.randomUUID();
  private final UUID supervisor = UUID.randomUUID();
  private final Instant t0 = Instant.parse("2026-12-18T08:00:00Z");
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
    store.saveSettings(cell, new CredentialStore.Settings(6, 5, 15, 10, true), supervisor, "pilot defaults for test");
  }

  private record Person(String staffId, UUID ref) {}

  /** An account that has finished its first sign-in with a password and a PIN. */
  private Person person(String pw, String pin) throws Exception {
    String id = StaffId.format("PPH", ++seq);
    UUID ref = UUID.randomUUID();
    store.createAccount(cell, id, ref, "first-time-test-pw".toCharArray(), supervisor);
    assertEquals(CredentialStore.SetResult.OK, store.completeFirstSignIn(cell, id, "first-time-test-pw".toCharArray(), pw.toCharArray(), pin.toCharArray(), t0));
    return new Person(id, ref);
  }

  private String issue(Person p, Instant at) throws Exception {
    return store.issueRecoveryCode(cell, p.ref(), RecoveryIssuer.SUPERVISOR, supervisor, "lost PIN, identity checked at the desk", at).code();
  }

  @Test void aRecoveryCodeSetsANewPinOnceAndTheOldPinStopsWorking() throws Exception {
    var p = person("old password 1", "481926");
    String code = issue(p, t0);
    assertTrue(code.matches("[A-Z0-9]{4}-[A-Z0-9]{4}"), code);
    assertEquals(RecoverResult.OK, store.recover(cell, p.staffId(), code, "739204".toCharArray(), t0.plusSeconds(60)));
    assertEquals(Outcome.GRANTED, store.signIn(cell, p.staffId(), Method.PIN, "739204".toCharArray(), true, t0.plusSeconds(120)).outcome());
    assertEquals(Outcome.REFUSED, store.signIn(cell, p.staffId(), Method.PIN, "481926".toCharArray(), true, t0.plusSeconds(130)).outcome());
    assertEquals(RecoverResult.REFUSED, store.recover(cell, p.staffId(), code, "615273".toCharArray(), t0.plusSeconds(180)), "the code works once");
  }

  @Test void aLongNewSecretIsAPasswordAndTheCodeMayBeTypedLoosely() throws Exception {
    var p = person("old password 1", "481926");
    String code = issue(p, t0);
    assertEquals(RecoverResult.OK, store.recover(cell, p.staffId().toLowerCase(), " " + code.toLowerCase().replace("-", " ") + " ", "a new long password".toCharArray(), t0.plusSeconds(30)));
    assertEquals(Outcome.GRANTED, store.signIn(cell, p.staffId(), Method.PASSWORD, "a new long password".toCharArray(), true, t0.plusSeconds(90)).outcome());
    assertEquals(Outcome.GRANTED, store.signIn(cell, p.staffId(), Method.PIN, "481926".toCharArray(), true, t0.plusSeconds(95)).outcome(), "the PIN was not touched");
  }

  @Test void aCodeExpiresAtTheHospitalsMinutes() throws Exception {
    var p = person("old password 1", "481926");
    String code = issue(p, t0);
    assertEquals(RecoverResult.REFUSED, store.recover(cell, p.staffId(), code, "739204".toCharArray(), t0.plus(Duration.ofMinutes(10)).plusSeconds(1)));
    String again = issue(p, t0.plus(Duration.ofMinutes(20)));
    assertEquals(RecoverResult.OK, store.recover(cell, p.staffId(), again, "739204".toCharArray(), t0.plus(Duration.ofMinutes(25))));
  }

  @Test void wrongTriesCloseTheCodeAndAnUnknownIdLooksTheSame() throws Exception {
    var p = person("old password 1", "481926");
    String code = issue(p, t0);
    for (int i = 0; i < 5; i++) assertEquals(RecoverResult.REFUSED, store.recover(cell, p.staffId(), "AAAA-BBBB", "739204".toCharArray(), t0.plusSeconds(10 + i)));
    assertEquals(RecoverResult.REFUSED, store.recover(cell, p.staffId(), code, "739204".toCharArray(), t0.plusSeconds(30)), "the right code no longer works after the wrong tries");
    assertEquals(RecoverResult.REFUSED, store.recover(cell, StaffId.format("PPH", 4999), code, "739204".toCharArray(), t0.plusSeconds(40)));
    assertEquals(RecoverResult.REFUSED, store.recover(cell, "not an id", code, "739204".toCharArray(), t0.plusSeconds(50)));
  }

  @Test void aWeakNewPinDoesNotUseTheCodeUp() throws Exception {
    var p = person("old password 1", "481926");
    String code = issue(p, t0);
    assertEquals(RecoverResult.PIN_TOO_EASY, store.recover(cell, p.staffId(), code, "123456".toCharArray(), t0.plusSeconds(10)));
    assertEquals(RecoverResult.PASSWORD_TOO_SHORT, store.recover(cell, p.staffId(), code, "short".toCharArray(), t0.plusSeconds(20)));
    assertEquals(RecoverResult.PASSWORD_TOO_COMMON, store.recover(cell, p.staffId(), code, "Password2026".toCharArray(), t0.plusSeconds(25)));
    assertEquals(RecoverResult.OK, store.recover(cell, p.staffId(), code, "739204".toCharArray(), t0.plusSeconds(30)));
  }

  @Test void nobodyIssuesACodeForThemselvesAndTheHospitalSettingDecidesWho() throws Exception {
    var p = person("old password 1", "481926");
    assertThrows(IllegalStateException.class, () -> store.issueRecoveryCode(cell, p.ref(), RecoveryIssuer.SUPERVISOR, p.ref(), "my own PIN is lost", t0));
    assertThrows(IllegalArgumentException.class, () -> store.issueRecoveryCode(cell, UUID.randomUUID(), RecoveryIssuer.IT_DESK, supervisor, "unknown person", t0));
    assertThrows(IllegalArgumentException.class, () -> store.issueRecoveryCode(cell, p.ref(), RecoveryIssuer.IT_DESK, supervisor, "no", t0));
    try (var c = connect(); var s = c.createStatement()) {
      s.execute("SELECT set_config('medicuria.signin_cell','" + cell + "',false)");
      s.execute("UPDATE medicuria_signin.settings SET recovery_it_desk_issues=false");
    }
    assertThrows(IllegalStateException.class, () -> store.issueRecoveryCode(cell, p.ref(), RecoveryIssuer.IT_DESK, supervisor, "the IT desk may not issue here", t0));
    assertNotNull(issue(p, t0));
  }

  @Test void aNewCodeClosesTheOldOneAndAnAdministratorLockStaysUntilUnlocked() throws Exception {
    var p = person("old password 1", "481926");
    String first = issue(p, t0);
    String second = issue(p, t0.plusSeconds(5));
    assertEquals(RecoverResult.REFUSED, store.recover(cell, p.staffId(), first, "739204".toCharArray(), t0.plusSeconds(10)));
    try (var c = connect(); var s = c.createStatement()) {
      s.execute("SELECT set_config('medicuria.signin_cell','" + cell + "',false)");
      s.execute("UPDATE medicuria_signin.credentials SET admin_locked=true");
    }
    assertEquals(RecoverResult.ACCOUNT_LOCKED, store.recover(cell, p.staffId(), second, "739204".toCharArray(), t0.plusSeconds(60)));
    store.adminUnlock(cell, p.staffId(), supervisor, "identity checked at the desk");
    assertEquals(RecoverResult.OK, store.recover(cell, p.staffId(), second, "739204".toCharArray(), t0.plusSeconds(70)));
  }

  /** Drawing 22 done step: a recovery signs out the person's other sessions, stamped in the same transaction as its audit row (V405). */
  @Test void aRecoveryStampsSessionsValidAfterWithItsAuditRowAndAFailedOneDoesNot() throws Exception {
    var p = person("old password 1", "481926");
    var other = person("old password 2", "552918");
    assertTrue(store.sessionsValidAfter(cell, p.ref()).isEmpty(), "never recovered");
    assertTrue(store.sessionsValidAfter(cell, UUID.randomUUID()).isEmpty(), "no account here");
    String code = issue(p, t0);
    assertEquals(RecoverResult.REFUSED, store.recover(cell, p.staffId(), "WRNG-CODE", "739204".toCharArray(), t0.plusSeconds(30)));
    assertTrue(store.sessionsValidAfter(cell, p.ref()).isEmpty(), "a refused recovery ends nothing");
    assertEquals(RecoverResult.OK, store.recover(cell, p.staffId(), code, "739204".toCharArray(), t0.plusSeconds(60)));
    assertEquals(java.util.Optional.of(t0.plusSeconds(60)), store.sessionsValidAfter(cell, p.ref()));
    assertTrue(store.sessionsValidAfter(cell, other.ref()).isEmpty(), "only the recovered person");
    try (var c = connect(); var s = c.createStatement()) {
      s.execute("SELECT set_config('medicuria.signin_cell','" + cell + "',false)");
      try (var r = s.executeQuery("SELECT c.sessions_valid_after = a.occurred_at FROM medicuria_signin.credentials c JOIN medicuria_signin.audit a"
          + " ON a.cell_id=c.cell_id AND a.staff_id=c.staff_id AND a.kind='CREDENTIAL_RECOVERED' WHERE c.staff_id='" + p.staffId() + "'")) {
        assertTrue(r.next(), "audit row written");
        assertTrue(r.getBoolean(1), "stamp and audit carry the same instant");
      }
    }
  }
}
