package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;

/** A database that stops while a connection is opened or read is given up, not waited for without end. Needs no database. */
class JdbcSourceLimitsTest{
  private static List<String> limits(int seconds) {
    var p = JdbcSource.config("jdbc:postgresql://db/x", "reader", "test-only", seconds).getDataSourceProperties();
    return List.of(p.getProperty("loginTimeout"), p.getProperty("connectTimeout"), p.getProperty("socketTimeout"), p.getProperty("tcpKeepAlive"));
  }

  @Test void everyPoolHasLimits() {
    assertEquals(List.of("10", "10", "300", "true"), limits(0));
    assertEquals(List.of("5", "5", "5", "true"), limits(5));
  }
}
