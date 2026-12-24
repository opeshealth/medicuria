package org.medicuria.scheduling;
/*
 * Refuses any connection that is not inside an open SERIALIZABLE transaction.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
import java.sql.*; public final class AppointmentWriteFence {private AppointmentWriteFence(){} public static void require(Connection connection)throws SQLException {if(connection==null||connection.getAutoCommit()||connection.getTransactionIsolation()!=Connection.TRANSACTION_SERIALIZABLE)throw new SQLException("restricted serializable transaction required");} }
