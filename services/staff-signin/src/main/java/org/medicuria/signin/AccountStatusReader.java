package org.medicuria.signin;

import java.sql.DriverManager;
import java.util.*;

/**
 * Reads a person's workforce account status from the identity database (medicuria_identity.workforce_accounts, subject_id = user_ref) for
 * CredentialStore: SUSPENDED or CLOSED refuses sign-in and screen unlock. Fails open by design (owner decision 2026-12-19): if the identity
 * database cannot be read, or the person has no workforce account, the answer is empty and sign-in behaves as before; the fault is logged.
 * A person with accounts in several facilities is barred only when none of them is ACTIVE or PENDING_VERIFICATION.
 *
 * <p>Connection: the screens login (MEDICURIA_SIGNIN_IDENTITY_SCREENS_*), SET LOCAL ROLE medicuria_identity_m33_screens_runtime, read-only,
 * with a short login timeout so a slow identity database does not hold up sign-in.
 */
final class AccountStatusReader implements CredentialStore.AccountStatus {
  private final String url, user, password;
  private final int timeoutSeconds;

  AccountStatusReader(String url, String user, String password, int timeoutSeconds) {
    this.url = url; this.user = user; this.password = password; this.timeoutSeconds = timeoutSeconds;
  }
  /** From MEDICURIA_SIGNIN_IDENTITY_SCREENS_*; null when unset (no reader: sign-in unchanged). */
  static AccountStatusReader fromEnvironment() {
    String u = System.getenv().getOrDefault("MEDICURIA_SIGNIN_IDENTITY_SCREENS_JDBC_URL", "");
    String n = System.getenv().getOrDefault("MEDICURIA_SIGNIN_IDENTITY_SCREENS_DB_USER", "");
    if (u.isBlank() || n.isBlank()) return null;
    return new AccountStatusReader(u, n, System.getenv().getOrDefault("MEDICURIA_SIGNIN_IDENTITY_SCREENS_DB_PASSWORD", ""), 3);
  }

  @Override public Optional<String> of(UUID cell, UUID userRef) {
    var props = new Properties();
    props.setProperty("user", user); props.setProperty("password", password);
    props.setProperty("loginTimeout", String.valueOf(timeoutSeconds)); props.setProperty("socketTimeout", String.valueOf(timeoutSeconds));
    try (var c = DriverManager.getConnection(url, props)) {
      c.setAutoCommit(false);
      c.setReadOnly(true);
      try (var s = c.createStatement()) { s.execute("SET LOCAL ROLE medicuria_identity_m33_screens_runtime"); }
      try (var s = c.prepareStatement("SELECT set_config('medicuria.cell',?,true)")) { s.setString(1, cell.toString()); s.executeQuery().close(); }
      Set<String> seen = new HashSet<>();
      try (var s = c.prepareStatement("SELECT status FROM medicuria_identity.workforce_accounts WHERE cell_id=? AND subject_id=?")) {
        s.setObject(1, cell); s.setObject(2, userRef);
        try (var r = s.executeQuery()) { while (r.next()) seen.add(r.getString(1)); }
      }
      c.rollback();
      if (seen.contains("ACTIVE") || seen.contains("PENDING_VERIFICATION")) return Optional.of("ACTIVE");
      if (seen.contains("SUSPENDED")) return Optional.of("SUSPENDED");
      if (seen.contains("CLOSED")) return Optional.of("CLOSED");
      return seen.isEmpty() ? Optional.empty() : Optional.of(seen.iterator().next());
    } catch (Exception e) {
      System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "identity account status unreadable (" + e.getClass().getSimpleName() + "); sign-in continues as before");
      return Optional.empty();
    }
  }
}
