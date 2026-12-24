package org.medicuria.scheduling;
import java.lang.reflect.*;import java.sql.*;
/**
 * A connection without the strictest transaction isolation is refused. Plain program with a main method; the database
 * connection is a fake.
 */
public final class AppointmentTransactionBoundaryTest {
 public static void main(String[] args)throws Exception {
  Connection c=(Connection)Proxy.newProxyInstance(Connection.class.getClassLoader(),new Class[]{Connection.class},(p,m,a)->{
   switch(m.getName()){case "getAutoCommit":return false;case "isReadOnly":return false;case "getTransactionIsolation":return Connection.TRANSACTION_READ_COMMITTED;default:throw new SQLException("No DB");}
  });
  try {AppointmentTransactionBoundary.require(c,"medicuria_app_role");throw new AssertionError("must deny unverified DB");}catch(SQLException expected){System.out.println("PASS fail closed without PostgreSQL");}
 }
}
