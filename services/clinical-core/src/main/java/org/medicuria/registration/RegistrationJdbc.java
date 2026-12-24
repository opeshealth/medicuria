package org.medicuria.registration;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;
import java.sql.*;import java.time.*;import java.util.*;
/** P05-B0005/P05-B0006. One explicit DB transaction: patient, demographics, audit, outbox and command claim. Called by PatientRegistryHttpHandler for the registration desk. */
final class RegistrationJdbc {
 @FunctionalInterface public interface Connections { Connection open() throws SQLException; }
 /** SEX_REQUIRED: no administrative sex was given while the facility's workflowRules.registration.sex_required is on; nothing was written.
  * REPLAYED: this command id already registered a patient with the same details (a retry after a lost reply); nothing new was written and
  * the patient first created is returned. CONFLICT: this command id already registered a patient with different details; nothing was written. */
 // IDENTITY_DOCUMENT_REQUIRED: no document type was chosen while m01.reception.identityDocumentType is REQUIRED; nothing was written.
 public enum State { COMMITTED, REPLAYED, CONFLICT, REJECTED, UNAVAILABLE, SEX_REQUIRED, IDENTITY_DOCUMENT_REQUIRED }
 /** Keeps the presented identity document on the new record, in the registration's own transaction. */
 @FunctionalInterface interface DocumentStore { void keep(Connection c,UUID patient,RegistrationIdentityDocument document) throws SQLException; }
 /** patientNumber: the hospital patient number issued with the record (V1380); a retry returns the same one. */
 public record Result(State state, UUID patientId, String patientNumber){
  public Result(State state,UUID patientId){this(state,patientId,null);}
  public Result{if((state==State.COMMITTED||state==State.REPLAYED)!=(patientId!=null))throw new IllegalArgumentException("State mismatch");}}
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
 /** Without an identity document rule: for callers inside the service that do not register at a desk. The HTTP registration never uses it. */
 public Result create(TrustedAccessContext actor,RegistrationCommand command,boolean activeFacility,
   boolean validShift,boolean currentGrants,boolean unresolvedDuplicate,Instant now) {
  return create(actor,command,activeFacility,validShift,currentGrants,unresolvedDuplicate,now,null,null);
 }
 /** @throws PatientIdentityJdbc.Refused when the presented document cannot be kept (unknown type, number already on another record); nothing was written. */
 Result create(TrustedAccessContext actor,RegistrationCommand command,boolean activeFacility,
   boolean validShift,boolean currentGrants,boolean unresolvedDuplicate,Instant now,RegistrationIdentityDocument document,DocumentStore store) {
  if(!RegistrationRequestPolicy.allowed(actor,command,activeFacility,validShift,currentGrants,unresolvedDuplicate,false,now))return new Result(State.REJECTED,null);
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())return new Result(State.UNAVAILABLE,null);
   try{
    // A command id is claimed once per facility. A repeat with the same fingerprint answers with the patient it first created, so a retry
    // after a lost reply neither fails nor makes a second patient; the same id with different details is refused.
    try(PreparedStatement s=c.prepareStatement("SELECT patient_id,fingerprint_hmac FROM patient_registration_command_claim WHERE tenant_id=? AND facility_id=? AND command_id=?")){
     s.setQueryTimeout(5);s.setObject(1,actor.tenantId());s.setObject(2,actor.facilityId());s.setObject(3,command.commandId());
     try(ResultSet r=s.executeQuery()){
      if(r.next()){
       UUID earlier=r.getObject(1,UUID.class);byte[] seen=r.getBytes(2);
       boolean same=earlier!=null&&seen!=null&&java.security.MessageDigest.isEqual(seen,command.fingerprintHmac());
       String number=same?org.medicuria.registration.api.PatientRecordNumbers.of(c,earlier):null;
       try{c.rollback();}catch(SQLException ignored){}
       return same?new Result(State.REPLAYED,earlier,number):new Result(State.CONFLICT,null);
      }
     }
    }
    // Standard registration records male or female (owner decision 2026-12-13). The facility setting is read in this transaction, so a change applies
    // to the next registration; a setting that cannot be read fails the registration rather than switching the requirement off.
    if(command.draft().administrativeSex()==null&&WorkflowRules.on(c,actor,WorkflowRule.REGISTRATION_SEX_REQUIRED)){
     try{c.rollback();}catch(SQLException ignored){}
     return new Result(State.SEX_REQUIRED,null);
    }
    // The document type is compulsory unless the hospital made it optional. The setting is read in this transaction, and only when something is
    // missing: a registration to complete later (emergency, newborn, import, unknown person) never depends on it.
    if(document!=null&&document.missingFor(command.draft())&&ReceptionSettings.current(c).identityDocumentRequired()){
     try{c.rollback();}catch(SQLException ignored){}
     return new Result(State.IDENTITY_DOCUMENT_REQUIRED,null);
    }
    ProvisionalPatientWriter.write(c,actor,command,now);
    if(document!=null&&document.presented()){
     if(store==null)throw new PatientIdentityJdbc.Refused("attributes_not_configured");
     try{store.keep(c,command.patientId(),document);}
     catch(SQLException e){if("23505".equals(e.getSQLState()))throw new PatientIdentityJdbc.Refused("identifier_in_use");throw e;}
    }
    String number=org.medicuria.registration.api.PatientRecordNumbers.of(c,command.patientId());
    c.commit();return new Result(State.COMMITTED,command.patientId(),number);
   }catch(PatientIdentityJdbc.Refused r){try{c.rollback();}catch(SQLException ignored){}throw r;
   }catch(Exception e){try{c.rollback();}catch(SQLException ignored){}return new Result(State.UNAVAILABLE,null);}
  }catch(PatientIdentityJdbc.Refused r){throw r;
  }catch(Exception e){return new Result(State.UNAVAILABLE,null);}
 }
}
