package org.medicuria.signin;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Pooled PostgreSQL connections, one small pool per login (URL + user). Every sign-in used to open fresh connections (TCP, TLS,
 * authentication) to the sign-in and identity databases.
 *
 * Safe to pool: every caller sets its role and scope transaction-locally (SET LOCAL ROLE, set_config(..., true)) or, for the
 * sign-in login, sets the same process-wide cell on every borrow; Hikari rolls back and resets auto-commit when a connection is
 * returned. Size: MEDICURIA_SIGNIN_DB_POOL_SIZE (install setting, default 4, range 1..20) per login.
 */
final class JdbcSource {
  static final String SIZE_SETTING = "MEDICURIA_SIGNIN_DB_POOL_SIZE";
  private static final Map<String, HikariDataSource> POOLS = new ConcurrentHashMap<>();
  private JdbcSource() {}

  /** timeoutSeconds bounds the login and every answer; 0 means 10 seconds for the login and 300 for an answer. */
  static Connection open(String url, String user, String password, int timeoutSeconds) throws SQLException {
    String key = url + "\u0000" + user + "\u0000" + timeoutSeconds;
    return POOLS.computeIfAbsent(key, k -> create(url, user, password, timeoutSeconds)).getConnection();
  }

  /** The pool size of the installation, kept between 1 and 20. An unreadable value means the default, so a typing mistake never stops sign-in. */
  static int size(Map<String, String> env) {
    String raw = env.get(SIZE_SETTING);
    if (raw == null || raw.isBlank()) return 4;
    try { return Math.max(1, Math.min(20, Integer.parseInt(raw.trim()))); } catch (NumberFormatException e) { return 4; }
  }

  private static HikariDataSource create(String url, String user, String password, int timeoutSeconds) {
    return new HikariDataSource(config(url, user, password, timeoutSeconds));
  }

  static HikariConfig config(String url, String user, String password, int timeoutSeconds) {
    HikariConfig c = new HikariConfig();
    c.setPoolName("signin-" + POOLS.size());
    c.setJdbcUrl(url);
    c.setUsername(user);
    c.setPassword(password);
    // Without these limits one connection that was being opened when the database stopped is waited for without end. A value in the address wins.
    String login = String.valueOf(timeoutSeconds > 0 ? timeoutSeconds : 10);
    c.addDataSourceProperty("loginTimeout", login);
    c.addDataSourceProperty("connectTimeout", login);
    c.addDataSourceProperty("socketTimeout", String.valueOf(timeoutSeconds > 0 ? timeoutSeconds : 300));
    c.addDataSourceProperty("tcpKeepAlive", "true");
    if (timeoutSeconds > 0) {
      c.setConnectionTimeout(Math.max(250L, timeoutSeconds * 1000L));
    } else {
      c.setConnectionTimeout(10_000);
    }
    c.setMaximumPoolSize(size(System.getenv()));
    c.setMinimumIdle(1);               // a warm connection, so the first sign-in after a quiet spell does not pay the handshake
    c.setIdleTimeout(300_000);
    c.setMaxLifetime(600_000);         // a failover never leaves long-lived connections on an old leader
    c.setKeepaliveTime(120_000);
    c.setInitializationFailTimeout(-1); // start even while the database is unreachable; borrowers fail closed as before
    return c;
  }
}
