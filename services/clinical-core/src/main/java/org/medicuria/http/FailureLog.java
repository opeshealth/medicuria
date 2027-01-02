package org.medicuria.http;

import java.sql.SQLException;

/** What the server log keeps of a request that could not be answered: the kinds of failure and the SQLSTATE. Never a message, which can hold the values of a patient's row. */
public final class FailureLog {
 private FailureLog(){}
 public static void logFailure(Throwable e){
  System.getLogger(FailureLog.class.getName()).log(System.Logger.Level.ERROR,"request_failed "+words(e));
 }
 /** The class of the failure and of what caused it, each database failure with its SQLSTATE. */
 public static String words(Throwable e){
  StringBuilder out=new StringBuilder();int depth=0;
  for(Throwable t=e;t!=null&&depth<8;t=t.getCause(),depth++){
   if(depth>0)out.append(", caused by ");
   out.append(t.getClass().getName());
   if(t instanceof SQLException s)out.append(" SQLSTATE ").append(s.getSQLState());
  }
  return out.toString();
 }
}
