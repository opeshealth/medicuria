package org.medicuria.registration;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;
import java.sql.*;import java.time.*;import java.util.*;
/** P05-B0005/P05-B0006. One explicit DB transaction: patient, demographics, audit, outbox and command claim. TEST seam, not deployed. */
final class RegistrationJdbc {
 @FunctionalInterface public interface Connections { Connection open() throws SQLException; }
 /** SEX_REQUIRED: no administrative sex was given while the facility's workflowRules.registration.sex_required is on; nothing was written. */
 public enum State { COMMITTED, REJECTED, UNAVAILABLE, SEX_REQUIRED }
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
    // Standard registration records male or female (owner decision 2026-12-13). The facility setting is read in this transaction, so a change applies
    // to the next registration; a setting that cannot be read fails the registration rather than switching the requirement off.
    if(command.draft().administrativeSex()==null&&WorkflowRules.on(c,actor,WorkflowRule.REGISTRATION_SEX_REQUIRED)){
     try{c.rollback();}catch(SQLException ignored){}
     return new Result(State.SEX_REQUIRED,null);
    }
    ProvisionalPatientWriter.write(c,actor,command,now);
    c.commit();return new Result(State.COMMITTED,command.patientId());
   }catch(Exception e){try{c.rollback();}catch(SQLException ignored){}return new Result(State.UNAVAILABLE,null);}
  }catch(Exception e){return new Result(State.UNAVAILABLE,null);}
 }
}
