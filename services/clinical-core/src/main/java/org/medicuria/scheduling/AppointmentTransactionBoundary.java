package org.medicuria.scheduling;
import java.sql.*;
/**
 * Fail-closed transaction entry: caller owns commit and rollback.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
public final class AppointmentTransactionBoundary {
 private AppointmentTransactionBoundary(){}
 public static void require(Connection c,String role)throws SQLException {
  AppointmentJdbcSafetyGate.require(c,role);
  if(c.getTransactionIsolation()!=Connection.TRANSACTION_SERIALIZABLE)throw new SQLException("Serializable transaction required");
 }
}
