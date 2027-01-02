package org.medicuria.registration;
import org.medicuria.security.TrustedAccessContext;
import java.sql.*;import java.time.*;import java.util.*;
/** The ONE provisional-registration write set (patient, demographics, audit, outbox, command claim) on a caller-owned, already scope-bound transaction.
 * Shared by RegistrationJdbc (M01 registration) and the M03 emergency intake composition so identity creation is never duplicated. Does not commit. */
public final class ProvisionalPatientWriter {
 private ProvisionalPatientWriter(){}
 /** Only used for its steps on a caller-owned connection; it never opens one. */
 private static final PatientIdentityJdbc IDENTITY=new PatientIdentityJdbc(()->{throw new SQLException("the caller owns the transaction");});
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
 /** Writes the five rows of a new patient. Any row that does not land fails the caller's transaction, so a patient without audit cannot exist. */
 public static void write(Connection c,TrustedAccessContext actor,RegistrationCommand command,Instant now) throws SQLException {
  if(c==null||c.getAutoCommit()||actor==null||command==null||now==null)throw new SQLException("explicit transaction required");
    UUID t=actor.tenantId(),f=actor.facilityId(),p=command.patientId(),id=command.commandId(),corr=command.correlationId();
    RegistrationDraft d=command.draft();
    String patientSql="INSERT INTO patient_master_index (tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES (?,?,?,'PROVISIONAL',1)";
    String demographicsSql="INSERT INTO patient_registration_demographics (tenant_id,patient_id,facility_id,legal_name,date_of_birth,estimated_age_years,birth_information_status,preferred_language,recorded_at,administrative_sex) VALUES (?,?,?,?,?,?,?,?,?,?)";
    String auditSql="INSERT INTO patient_registration_audit (tenant_id,facility_id,event_id,actor_id,patient_id,correlation_id,recorded_at,operation) VALUES (?,?,?,?,?,?,?,'patient:register:provisional')";
    String outboxSql="INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,'patient',?,1,'patient.registered.provisional',1,?,'{}'::jsonb)";
    String claimSql="INSERT INTO patient_registration_command_claim (tenant_id,facility_id,command_id,patient_id,fingerprint_hmac) VALUES (?,?,?,?,?)";
    if(exec(c,patientSql,t,p,f)!=1)throw new SQLException("patient insert failed");
    if(exec(c,demographicsSql,t,p,f,d.legalName(),d.dateOfBirth(),d.estimatedAgeYears(),d.birthInformation().name(),d.language(),now,RegistrationDraft.AdministrativeSex.codeOf(d.administrativeSex()))!=1)throw new SQLException("demographics insert failed");
    if(exec(c,auditSql,t,f,UUID.randomUUID(),actor.actorId(),p,corr,now)!=1)throw new SQLException("audit failed");
    if(exec(c,outboxSql,t,f,UUID.randomUUID(),p,corr)!=1)throw new SQLException("outbox failed");
    if(exec(c,claimSql,t,f,id,p,command.fingerprintHmac())!=1)throw new SQLException("claim failed");
 }
 /**
  * For a new patient nobody could name: records the reason UNIDENTIFIED with its event, in the caller's transaction. The list of provisional
  * identities shows only records with a reason, so without it reception never learns that this person is still to be identified.
  */
 public static void unidentified(Connection c,TrustedAccessContext actor,UUID command,UUID patient,Instant now) throws SQLException {
  if(c==null||c.getAutoCommit())throw new SQLException("explicit transaction required");
  if(exec(c,"INSERT INTO patient_provisional_reasons(tenant_id,facility_id,patient_id,reason,mother_patient_id,note_ref,recorded_by,recorded_at) VALUES(?,?,?,'UNIDENTIFIED',NULL,NULL,?,?)",
   actor.tenantId(),actor.facilityId(),patient,actor.actorId(),now)!=1)throw new SQLException("provisional reason failed");
  IDENTITY.event(c,actor,command,patient,1,"PROVISIONAL_REASON_RECORDED","UNIDENTIFIED",null,null,now);
  IDENTITY.outbox(c,actor,patient,1,"patient.provisional.reason_recorded",command);
 }
}
