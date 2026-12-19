package org.medicuria.signin;

import java.sql.Connection;
import java.sql.SQLException;
import org.postgresql.ds.PGSimpleDataSource;

/** Opens PostgreSQL connections through the driver's DataSource (no DriverManager); one fresh connection per call, as before. */
final class JdbcSource {
  private JdbcSource() {}
  /** timeoutSeconds 0 keeps the driver defaults. */
  static Connection open(String url, String user, String password, int timeoutSeconds) throws SQLException {
    var ds = new PGSimpleDataSource();
    ds.setURL(url);
    if (timeoutSeconds > 0) { ds.setLoginTimeout(timeoutSeconds); ds.setSocketTimeout(timeoutSeconds); }
    return ds.getConnection(user, password);
  }
}
