package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Demo stack only: every synthetic persona gets a sign-in account, once. Opt-in like CredentialStorePgTest. */
class DemoAccountsPgTest {
  private static String url, user, password;
  private final UUID cell = UUID.randomUUID();
  private CredentialStore store;

  @BeforeAll static void env() {
    assumeTrue("1".equals(System.getenv("MEDICURIA_SIGNIN_PG_TEST")), "set MEDICURIA_SIGNIN_PG_TEST=1 with a disposable PostgreSQL");
    url = System.getenv("MEDICURIA_SIGNIN_TEST_JDBC_URL");
    user = System.getenv("MEDICURIA_SIGNIN_TEST_USER");
    password = System.getenv("MEDICURIA_SIGNIN_TEST_PASSWORD");
  }

  @BeforeEach void schema() throws Exception {
    try (var c = DriverManager.getConnection(url, user, password); var s = c.createStatement()) {
      s.execute("DROP SCHEMA IF EXISTS medicuria_signin CASCADE");
      try (var files = Files.list(Path.of("db", "migration"))) {
        for (Path f : files.filter(x -> x.toString().endsWith(".sql")).sorted().toList()) s.execute(Files.readString(f));
      }
    }
    store = new CredentialStore(CredentialStore.scoped(() -> DriverManager.getConnection(url, user, password), cell), new SecretHasher());
  }

  private static final List<String> PERSONAS = List.of(
      "clinician|SYNTHETIC clinician|aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa|t|f|c|aud=",
      "itadmin|SYNTHETIC platform admin|bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb|t|f|c|aud=",
      "service|no uuid subject|not-a-uuid|t|f|c|aud=");

  @Test void everyPersonaGetsOneAccountAndARerunAddsNothing() throws Exception {
    var first = DemoAccounts.seed(store, cell, PERSONAS, "DEMO", List.of("itadmin"));
    assertEquals(2, first.size(), "a persona whose subject is not a uuid is skipped");
    for (var a : first) {
      assertTrue(a.staffId().startsWith("DEMO-") && StaffId.isValid(a.staffId()), a.staffId());
      assertTrue(a.oneTimePassword().length() >= 16);
    }
    assertNotEquals(first.get(0).oneTimePassword(), first.get(1).oneTimePassword());
    var again = DemoAccounts.seed(store, cell, PERSONAS, "DEMO", List.of("itadmin"));
    assertTrue(again.isEmpty(), "existing accounts are kept and their passwords never printed again");
    var more = DemoAccounts.seed(store, cell, List.of(PERSONAS.get(0), "pharmacist|SYNTHETIC pharmacist|cccccccc-cccc-4ccc-8ccc-cccccccccccc|t|f|c|aud="), "DEMO", List.of());
    assertEquals(1, more.size());
    assertEquals("DEMO-000003", more.get(0).staffId().substring(0, 11), "numbering continues after the existing accounts");
  }

  @Test void seededAccountsStartWithTheFirstSignInStepAndAdminsArePasswordOnly() throws Exception {
    var made = DemoAccounts.seed(store, cell, PERSONAS, "DEMO", List.of("itadmin"));
    var clinician = made.get(0);
    var r = store.signIn(cell, clinician.staffId(), CredentialStore.Method.PASSWORD, clinician.oneTimePassword().toCharArray(), true, Instant.now());
    assertEquals(CredentialStore.Outcome.MUST_SET_PASSWORD_AND_PIN, r.outcome());
    assertEquals(UUID.fromString("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"), r.userRef(), "user_ref is the persona's subject");
    var admin = made.get(1);
    assertEquals(CredentialStore.SetResult.OK, store.completeFirstSignIn(cell, admin.staffId(), admin.oneTimePassword().toCharArray(),
        "admin-test-password-1".toCharArray(), "402917".toCharArray(), Instant.now()));
    assertEquals(CredentialStore.Outcome.PIN_NOT_ALLOWED, store.signIn(cell, admin.staffId(), CredentialStore.Method.PIN, "402917".toCharArray(), true, Instant.now()).outcome());
  }

  /** V437: the login name finds the same account as the staff ID, in any capitals; an unknown address reads like a wrong password. */
  @Test void aLoginNameFindsTheAccountOfTheStaffId() throws Exception {
    var made = DemoAccounts.seed(store, cell, PERSONAS, "DEMO", List.of()).get(0);
    try (var c = DriverManager.getConnection(url, user, password); var s = c.createStatement()) {
      s.execute("SELECT set_config('medicuria.signin_cell','" + cell + "',false)");
      s.execute("UPDATE medicuria_signin.credentials SET login_name='reviewer@hospital.test' WHERE staff_id='" + made.staffId() + "'");
    }
    var now = Instant.now();
    var in = store.signIn(cell, " Reviewer@Hospital.test ", CredentialStore.Method.PASSWORD, made.oneTimePassword().toCharArray(), true, now);
    assertEquals(CredentialStore.Outcome.MUST_SET_PASSWORD_AND_PIN, in.outcome());
    for (String wrong : List.of("nobody@hospital.test", "@", "reviewer@hospital.test' OR '1'='1"))
      assertEquals(CredentialStore.Outcome.REFUSED, store.signIn(cell, wrong, CredentialStore.Method.PASSWORD, made.oneTimePassword().toCharArray(), true, now).outcome(), wrong);
    assertEquals(CredentialStore.Outcome.REFUSED, store.signIn(cell, "reviewer@hospital.test", CredentialStore.Method.PASSWORD, "not the password".toCharArray(), true, now).outcome());
  }
}
