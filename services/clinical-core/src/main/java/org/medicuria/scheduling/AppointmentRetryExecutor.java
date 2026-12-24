package org.medicuria.scheduling;
import java.sql.SQLException;
/**
 * Retries only retryable SQL failures; never retries arbitrary application failures.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
public final class AppointmentRetryExecutor {
 private AppointmentRetryExecutor(){}
 @FunctionalInterface public interface SqlOperation<T>{T run() throws SQLException;}
 /** Runs the operation, again after a retryable failure. The operation must open its own transaction each time. */
 public static <T> T execute(SqlOperation<T> operation) throws SQLException {
  if(operation==null)throw new IllegalArgumentException("operation required");
  for(int attempt=1;;attempt++){
   try{return operation.run();}
   catch(SQLException failure){if(!AppointmentRetryPolicy.retryable(failure,attempt))throw failure;}
  }
 }
}
