package org.medicuria.scheduling;
import java.sql.*;
/**
 * Runs work in the caller's transaction with the scope set, then commits. Any failure rolls back.
 * Unlike AppointmentRestrictedTransaction it checks neither the role nor the tables.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
public final class AppointmentTransactionExecutor {
 private AppointmentTransactionExecutor(){}
 @FunctionalInterface public interface Work<T>{T execute(Connection connection)throws SQLException;}
 public static <T> T execute(Connection connection,AppointmentTenantContext context,Work<T> work)throws SQLException{
  if(connection==null||context==null||work==null)throw new SQLException("transaction inputs required");
  AppointmentWriteFence.require(connection);
  try{AppointmentJdbcScope.install(connection,context);T value=work.execute(connection);connection.commit();return value;}
  catch(SQLException|RuntimeException failure){try{connection.rollback();}catch(SQLException rollback){failure.addSuppressed(rollback);}throw failure;}
 }
}
