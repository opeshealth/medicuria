package org.medicuria.reliability;

import java.sql.SQLException;
import java.util.regex.Pattern;

/**
 * What the server log says about a failed step, enough to repair it: this service's own code (backup_credentials_unavailable, backup_failed...), the
 * class of every cause and the SQLSTATE of a database failure, and whether the disk is full. Never another message: a database message can hold the
 * values of a row.
 */
final class FailureWords {
 private static final Pattern CODE=Pattern.compile("[a-z]+(_[a-z0-9]+)+");
 private FailureWords(){}
 static String of(Throwable e){
  StringBuilder out=new StringBuilder();int depth=0;
  for(Throwable t=e;t!=null&&depth<8;t=t.getCause(),depth++){
   if(depth>0)out.append(", caused by ");
   String said=t.getMessage();
   boolean own=(t instanceof org.medicuria.reliability.domain.Domain.Violation||t instanceof IllegalStateException||t instanceof java.io.IOException)
     &&said!=null&&said.length()<=80&&CODE.matcher(said).matches();
   out.append(own?said:t.getClass().getName());
   if(t instanceof SQLException s)out.append(" SQLSTATE ").append(s.getSQLState());
   if(t instanceof java.io.IOException&&said!=null&&said.contains("No space left"))out.append(" (the disk is full)");
  }
  return out.toString();
 }
}
