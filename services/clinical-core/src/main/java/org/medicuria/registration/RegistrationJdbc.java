package org.medicuria.registration;
import org.medicuria.security.TrustedAccessContext;
import java.sql.*;import java.time.*;import java.util.*;
/** P05-B0005/P05-B0006. One explicit DB transaction: patient, demographics, audit, outbox and command claim. TEST seam, not deployed. */
final class RegistrationJdbc {
 @FunctionalInterface public interface Connections { Connection open() throws SQLException; }
 public enum State { COMMITTED, REJECTED, UNAVAILABLE }
 public record Result(State state, UUID patientId){public Result{if((state==State.COMMITTED)!=(patientId!=null))throw new IllegalArgumentException("State mismatch");}}
 private final Connections connections;
 public RegistrationJdbc(Connections connections){this.connections=Objects.requireNonNull(connections);}
 private static int exec(Connection c,String sql,Object... binds) throws SQLException {
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(5);
   for(int i=0;i<binds.length;i++){
    Object b=binds[i];if(b instanceof Instant instant)s.setTimestamp(i+1,Timestamp.from(instant));
    else if(b instanceof LocalDate date)s.setDate(i+1,java.sql.Date.valueOf(date));
    else if(b instanceof byte[] raw)s.setBytes(i+1,raw);
    else s.setObject(i+1,b);
   }
   return s.executeUpdate();
  }
 }
 public Result create(TrustedAccessContext actor,RegistrationCommand command,boolean activeFacility,
   boolean validShift,boolean currentGrants,boolean unresolvedDuplicate,Instant now) {
  if(!RegistrationRequestPolicy.allowed(actor,command,activeFacility,validShift,currentGrants,unresolvedDuplicate,false,now))return new Result(State.REJECTED,null);
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())return new Result(State.UNAVAILABLE,null);
   try{
    ProvisionalPatientWriter.write(c,actor,command,now);
    c.commit();return new Result(State.COMMITTED,command.patientId());
   }catch(Exception e){try{c.rollback();}catch(SQLException ignored){}return new Result(State.UNAVAILABLE,null);}
  }catch(Exception e){return new Result(State.UNAVAILABLE,null);}
 }
}
