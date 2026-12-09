package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.UUID;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Opt-in like the other PostgreSQL tests (MEDICURIA_SIGNIN_PG_TEST=1). The service is exercised as a restricted role that owns nothing,
 * the way a deployment runs it: it sees only the cell it names, nothing when it names none, and cannot write another cell's rows.
 */
class RowSecurityPgTest {
  private static final String RUNTIME = "signin_rls_probe";
  private static String url, user, password;
  private final UUID cellA = UUID.randomUUID(), cellB = UUID.randomUUID(), admin = UUID.randomUUID();

  @BeforeAll static void env() {
    assumeTrue("1".equals(System.getenv("MEDICURIA_SIGNIN_PG_TEST")), "set MEDICURIA_SIGNIN_PG_TEST=1 with a disposable PostgreSQL");
    url = System.getenv("MEDICURIA_SIGNIN_TEST_JDBC_URL");
    user = System.getenv("MEDICURIA_SIGNIN_TEST_USER");
    password = System.getenv("MEDICURIA_SIGNIN_TEST_PASSWORD");
  }

  /** A connection that has dropped to the restricted runtime role. */
  private Connection restricted() throws Exception {
    Connection c = DriverManager.getConnection(url, user, password);
    try (var s = c.createStatement()) { s.execute("SET ROLE " + RUNTIME); }
    return c;
  }

  @BeforeEach void schema() throws Exception {
    try (var c = DriverManager.getConnection(url, user, password); var s = c.createStatement()) {
      s.execute("DROP SCHEMA IF EXISTS medicuria_signin CASCADE");
      try (var files = Files.list(Path.of("db", "migration"))) {
        for (Path f : files.filter(x -> x.toString().endsWith(".sql")).sorted().toList()) s.execute(Files.readString(f));
      }
      s.execute("DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='" + RUNTIME + "') THEN CREATE ROLE " + RUNTIME + " NOLOGIN NOSUPERUSER NOBYPASSRLS; END IF; END $$");
      s.execute("GRANT USAGE ON SCHEMA medicuria_signin TO " + RUNTIME);
      s.execute("GRANT SELECT, INSERT, UPDATE ON medicuria_signin.settings, medicuria_signin.credentials TO " + RUNTIME);
      s.execute("GRANT SELECT, INSERT ON medicuria_signin.settings_history, medicuria_signin.audit TO " + RUNTIME);
    }
    for (UUID cell : new UUID[] {cellA, cellB}) {
      var store = new CredentialStore(CredentialStore.scoped(this::restricted, cell), new SecretHasher());
      store.saveSettings(cell, new CredentialStore.Settings(6, 5, 15, 10, true), admin, "pilot defaults for test");
      store.createAccount(cell, StaffId.format("PPH", 1), UUID.randomUUID(), "first-time-test-pw".toCharArray(), admin);
    }
  }

  private static int count(Connection c, String table) throws SQLException {
    try (var s = c.createStatement(); var r = s.executeQuery("SELECT count(*) FROM medicuria_signin." + table)) { r.next(); return r.getInt(1); }
  }

  @Test void a_session_sees_only_the_cell_it_names() throws Exception {
    try (var c = CredentialStore.scoped(this::restricted, cellA).open()) {
      assertEquals(1, count(c, "credentials"));
      assertEquals(1, count(c, "settings"));
      assertEquals(1, count(c, "settings_history"));
      assertEquals(2, count(c, "audit"));
    }
  }

  @Test void a_session_that_names_no_cell_sees_nothing() throws Exception {
    try (var c = restricted()) {
      for (String t : new String[] {"credentials", "settings", "settings_history", "audit"}) assertEquals(0, count(c, t), t);
    }
  }

  @Test void a_session_cannot_write_or_change_another_cells_rows() throws Exception {
    try (var c = CredentialStore.scoped(this::restricted, cellA).open(); var s = c.createStatement()) {
      assertThrows(SQLException.class, () -> s.execute("INSERT INTO medicuria_signin.audit(cell_id,kind,occurred_at) VALUES ('" + cellB + "','SIGNIN_DENIED',now())"));
      assertEquals(0, s.executeUpdate("UPDATE medicuria_signin.credentials SET admin_locked=true WHERE cell_id='" + cellB + "'"));
    }
    try (var c = CredentialStore.scoped(this::restricted, cellB).open(); var s = c.createStatement();
        var r = s.executeQuery("SELECT admin_locked FROM medicuria_signin.credentials")) {
      r.next();
      assertEquals(false, r.getBoolean(1));
    }
  }

  @Test void the_restricted_role_cannot_remove_audit_or_accounts() throws Exception {
    try (var c = CredentialStore.scoped(this::restricted, cellA).open(); var s = c.createStatement()) {
      assertThrows(SQLException.class, () -> s.execute("DELETE FROM medicuria_signin.credentials"));
      assertThrows(SQLException.class, () -> s.execute("DROP TABLE medicuria_signin.audit"));
    }
  }
}
