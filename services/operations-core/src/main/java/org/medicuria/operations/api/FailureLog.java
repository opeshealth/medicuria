package org.medicuria.operations.api;

/** What the server log keeps of a failure. Of a database failure only its class and SQLSTATE: the message can hold the values of a row. */
public final class FailureLog {
 private FailureLog(){}
 public static void logFailure(Exception e){
  boolean database=e instanceof org.springframework.dao.DataAccessException;String state="unknown";
  for(Throwable t=e;t!=null;t=t.getCause())if(t instanceof java.sql.SQLException s){database=true;state=s.getSQLState();}
  System.Logger log=System.getLogger(FailureLog.class.getName());
  if(database)log.log(System.Logger.Level.ERROR,"database_failure "+e.getClass().getName()+" SQLSTATE "+state);
  else log.log(System.Logger.Level.ERROR,"unhandled_exception",e);
 }
}
