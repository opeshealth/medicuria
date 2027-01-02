package org.medicuria.triage;

import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.registration.*;
import org.medicuria.security.TrustedAccessContext;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.*;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

/**
 * M03-S02 emergency intake: creates a PROVISIONAL M01 patient (unverified identity; later reconciled through the existing V023 verify / maker-checker merge flow)
 * and the M03 triage case in ONE PostgreSQL transaction on ONE connection. It composes the existing writers instead of duplicating them:
 * {@link ProvisionalPatientWriter} (patient, demographics, audit, outbox, claim) and {@link TriageCommandCoordinator#arriveIn} (case, hash-chained genesis event,
 * triage outbox, receipt). Either everything commits or nothing does.
 * Idempotent on the caller's command id: a retry (also a concurrent one, serialised by a transaction advisory lock) replays the original result and writes nothing;
 * the same id with a different request is refused. Scope (tenant, facility, actor) comes from the verified identity only. The case is flagged in its audited state
 * (intakeKind=EMERGENCY_PROVISIONAL) and in the immutable m03_emergency_intakes link row. No acuity, priority or clinical value is inferred or defaulted.
 * Duplicate review is DEFERRED by design for emergencies (identity is unknown); reconciliation happens afterwards through the M01 merge request flow.
 * Out of scope here: the M04 encounter (the encounter command core has no production wiring yet), HTTP transport, screen.
 */
public final class EmergencyIntakeService {
 /** Facts the trusted caller resolved from facility / shift / grant services (same inputs as RegistrationJdbc.create). */
 public record Gate(boolean activeFacility,boolean validShift,boolean currentGrants){}
 public record Result(UUID patientId,UUID caseId,int revision,String eventDigest,boolean replay){}
 /** V740: the person who came with the patient. Name required when given; relationship and phone optional. Stored in the same transaction. */
 public record Companion(String name,String relationship,String phone){
  public Companion{
   name=clean(name,200);relationship=clean(relationship,64);phone=clean(phone,20);
   if(name==null)throw new IllegalArgumentException("companion name");
   if(phone!=null&&!phone.matches("\\+?[0-9 ]{6,20}"))throw new IllegalArgumentException("companion phone");
  }
  private static String clean(String v,int max){if(v==null)return null;v=v.strip();if(v.isEmpty())return null;if(v.length()>max)throw new IllegalArgumentException("companion");return v;}
 }
 private final TriagePersistencePort database;
 private final TriageCommandCoordinator coordinator;
 private final byte[] fingerprintKey;
 public EmergencyIntakeService(TriagePersistencePort database,TriageCommandCoordinator coordinator,byte[] fingerprintKey){
  this.database=Objects.requireNonNull(database);this.coordinator=Objects.requireNonNull(coordinator);
  if(fingerprintKey==null||fingerprintKey.length<32)throw new IllegalArgumentException("weak fingerprint key");
  this.fingerprintKey=fingerprintKey.clone();
 }
 private byte[] fingerprint(TrustedAccessContext actor,RegistrationDraft draft,String arrivalMode,Companion companion){
  try{
   byte[] base=RegistrationFingerprint.sign(fingerprintKey,actor.tenantId(),actor.facilityId(),draft);
   Mac mac=Mac.getInstance("HmacSHA256");mac.init(new SecretKeySpec(fingerprintKey,"HmacSHA256"));
   mac.update("M03-EMERGENCY-INTAKE-v1|".getBytes(StandardCharsets.UTF_8));mac.update(base);mac.update(("|"+arrivalMode).getBytes(StandardCharsets.UTF_8));
   return mac.doFinal();
  }catch(java.security.GeneralSecurityException e){throw new IllegalStateException("fingerprint unavailable",e);}
 }
 private static void insertCompanion(Connection c,TrustedAccessContext actor,UUID caseId,UUID patientId,Companion companion,Instant now)throws SQLException{
  try(var ins=c.prepareStatement("INSERT INTO m03_emergency_intake_companions (tenant_id,facility_id,case_id,patient_id,companion_name,relationship,phone,recorded_by,recorded_at) VALUES (?,?,?,?,?,?,?,?,?)")){
   ins.setObject(1,actor.tenantId());ins.setObject(2,actor.facilityId());ins.setObject(3,caseId);ins.setObject(4,patientId);
   ins.setString(5,companion.name());ins.setString(6,companion.relationship());ins.setString(7,companion.phone());ins.setObject(8,actor.actorId());ins.setTimestamp(9,Timestamp.from(now));ins.setQueryTimeout(5);
   if(ins.executeUpdate()!=1)throw new SQLException("emergency companion not persisted");
  }
 }
 /** The service's own ways of arriving are always taken: an emergency is never refused because a list changed, and phones in use send them. Any other way is one the hospital
  *  added to its settings (emergency.arrival_modes). Asked only when the arrival is new, so a retry is never refused after a change of the settings. */
 private static void requireWay(Connection c,String way)throws SQLException{
  if(!TriageIntakeService.ARRIVAL_CHANNELS.contains(way)&&!EmergencySettings.current(c).arrivalModes().contains(way))throw new IllegalArgumentException("invalid arrival mode");
 }
 /** V841: the known-patient emergency arrival, counted by the emergency statistics with the V036 first registrations. */
 private static void insertKnownArrival(Connection c,TrustedAccessContext actor,UUID caseId,UUID patientId,String arrivalMode,Instant now)throws SQLException{
  try(var ins=c.prepareStatement("INSERT INTO m03_emergency_known_arrivals (tenant_id,facility_id,case_id,patient_id,arrival_mode,recorded_by,recorded_at) VALUES (?,?,?,?,?,?,?)")){
   ins.setObject(1,actor.tenantId());ins.setObject(2,actor.facilityId());ins.setObject(3,caseId);ins.setObject(4,patientId);
   ins.setString(5,arrivalMode);ins.setObject(6,actor.actorId());ins.setTimestamp(7,Timestamp.from(now));ins.setQueryTimeout(5);
   if(ins.executeUpdate()!=1)throw new SQLException("emergency known arrival not persisted");
  }
 }
 /**
  * Emergency arrival of a patient already on file. The caller supplies the patient-scoped access evidence (same source as the triage screens);
  * the case carries intakeKind=EMERGENCY_KNOWN. Idempotent through the triage receipt of the caller's case and command ids: the arrival mode and
  * companion are part of the canonical payload, so the same ids with a different request are refused. The companion row is written in the same
  * transaction as the case, only on first creation.
  */
 public Result intakeKnown(TrustedAccessContext actor,org.medicuria.security.TrustedClinicalAccessEvidence proof,UUID commandId,UUID caseId,UUID patientId,String arrivalMode,Companion companion,Instant trustedNow){
  if(actor==null||commandId==null||caseId==null||patientId==null||trustedNow==null)throw new SecurityException("emergency intake unavailable");
  if(!TriageIntakeService.writable(arrivalMode))throw new IllegalArgumentException("invalid arrival mode");
  if(!actor.capabilities().contains("triage:intake")||!actor.capabilities().contains("triage:emergency-intake"))throw new SecurityException("emergency intake unavailable");
  Instant now=trustedNow.truncatedTo(ChronoUnit.MICROS);
  TriageAuthorization.require(actor,proof,actor.tenantId(),actor.facilityId(),patientId,"triage:intake",now);
  coordinator.requireActivePatient(actor,patientId);
  String payload="EMERGENCY_KNOWN|"+arrivalMode+(companion==null?"":"|"+companion.name().length()+":"+companion.name()+"|"+Objects.toString(companion.relationship(),"")+"|"+Objects.toString(companion.phone(),""));
  var scope=new TriagePersistencePort.Scope(actor.tenantId(),actor.facilityId(),patientId,caseId);
  var command=new TriageCommand(commandId,actor.actorId(),now,0,null);
  return database.transactionWithConnection((c,unit)->{
   try{ScopedDbTransaction.bind(c,actor);}catch(SQLException e){throw new IllegalStateException("emergency intake unavailable",e);}
   var r=coordinator.arriveIn(unit,scope,command,payload,()->{
    var fresh=new TriageIntakeService().registerEmergencyKnown(actor,proof,caseId,patientId,arrivalMode,now);
    try{
     requireWay(c,arrivalMode);
     if(companion!=null)insertCompanion(c,actor,caseId,patientId,companion,now);
     insertKnownArrival(c,actor,caseId,patientId,arrivalMode,now);
     EmergencyConsentRelay.raise(c,actor,caseId,patientId,commandId);
     // Reception saved the same coming as an emergency: that alert has gone out.
     if(!ConsultationArrivals.emergencyAtReception(c,patientId,now))TriageEscalationRelay.raiseArrival(c,actor,caseId,patientId,commandId);
    }catch(SQLException e){throw new IllegalStateException("emergency intake unavailable",e);}
    return fresh;
   });
   return new Result(patientId,caseId,r.revision(),r.auditDigest(),r.replay());
  });
 }
 public Result intake(TrustedAccessContext actor,Gate gate,UUID commandId,RegistrationDraft draft,String arrivalMode,Instant trustedNow){
  return intake(actor,gate,commandId,draft,arrivalMode,null,trustedNow);
 }
 /** As above, plus the optional accompanying person (V740). The patient's sex travels in the draft (male, female or null = not recorded). */
 public Result intake(TrustedAccessContext actor,Gate gate,UUID commandId,RegistrationDraft draft,String arrivalMode,Companion companion,Instant trustedNow){
  if(actor==null||gate==null||commandId==null||draft==null||trustedNow==null)throw new SecurityException("emergency intake unavailable");
  if(!TriageIntakeService.writable(arrivalMode))throw new IllegalArgumentException("invalid arrival mode");
  Instant now=trustedNow.truncatedTo(ChronoUnit.MICROS);
  if(!actor.capabilities().contains("triage:intake")||!actor.capabilities().contains("triage:emergency-intake"))throw new SecurityException("emergency intake unavailable");
  byte[] fp=fingerprint(actor,draft,arrivalMode,companion);
  // Emergency: duplicate review is deferred to reconciliation, so the gate is evaluated with review marked as deferred (never auto-merge).
  var deferred=new RegistrationDraft(draft.legalName(),draft.dateOfBirth(),draft.estimatedAgeYears(),draft.birthInformation(),draft.language(),true,draft.administrativeSex());
  UUID patientId=UUID.randomUUID(),caseId=UUID.randomUUID();
  var registration=new RegistrationCommand(patientId,commandId,UUID.randomUUID(),fp,deferred,now);
  if(!RegistrationRequestPolicy.allowed(actor,registration,gate.activeFacility(),gate.validShift(),gate.currentGrants(),false,false,now))throw new SecurityException("emergency intake unavailable");
  String payload="EMERGENCY_PROVISIONAL|"+arrivalMode;
  return database.transactionWithConnection((c,unit)->{
   try{
    ScopedDbTransaction.bind(c,actor);
    try(var lock=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){lock.setString(1,"m03-emergency|"+actor.tenantId()+"|"+actor.facilityId()+"|"+commandId);lock.executeQuery().close();}
    UUID existingPatient=null,existingCase=null;byte[] existingFp=null;
    try(var q=c.prepareStatement("SELECT patient_id,case_id,request_fingerprint FROM m03_emergency_intakes WHERE tenant_id=? AND facility_id=? AND command_id=?")){
     q.setObject(1,actor.tenantId());q.setObject(2,actor.facilityId());q.setObject(3,commandId);q.setQueryTimeout(5);
     try(var r=q.executeQuery()){if(r.next()){existingPatient=r.getObject(1,UUID.class);existingCase=r.getObject(2,UUID.class);existingFp=r.getBytes(3);}}
    }
    var command=new TriageCommand(commandId,actor.actorId(),now,0,null);
    if(existingPatient!=null){
     if(!MessageDigest.isEqual(existingFp,fp))throw new SecurityException("idempotency key reused with different command");
     var scope=new TriagePersistencePort.Scope(actor.tenantId(),actor.facilityId(),existingPatient,existingCase);
     var again=coordinator.arriveIn(unit,scope,command,payload,()->{throw new SecurityException("emergency replay must not create");});
     return new Result(existingPatient,existingCase,again.revision(),again.auditDigest(),true);
    }
    requireWay(c,arrivalMode);
    ProvisionalPatientWriter.write(c,actor,registration,now);
    // Nobody could name this person: reception finds them in the list of provisional identities.
    if(draft.legalName()==null||draft.legalName().isBlank())ProvisionalPatientWriter.unidentified(c,actor,commandId,patientId,now);
    try(var ins=c.prepareStatement("INSERT INTO m03_emergency_intakes (tenant_id,facility_id,command_id,patient_id,case_id,arrival_mode,request_fingerprint,registered_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)")){
     ins.setObject(1,actor.tenantId());ins.setObject(2,actor.facilityId());ins.setObject(3,commandId);ins.setObject(4,patientId);ins.setObject(5,caseId);
     ins.setString(6,arrivalMode);ins.setBytes(7,fp);ins.setObject(8,actor.actorId());ins.setTimestamp(9,Timestamp.from(now));ins.setQueryTimeout(5);
     if(ins.executeUpdate()!=1)throw new SQLException("emergency link not persisted");
    }
    if(companion!=null)insertCompanion(c,actor,caseId,patientId,companion,now);
    EmergencyConsentRelay.raise(c,actor,caseId,patientId,commandId);TriageEscalationRelay.raiseArrival(c,actor,caseId,patientId,commandId);
    var scope=new TriagePersistencePort.Scope(actor.tenantId(),actor.facilityId(),patientId,caseId);
    var created=coordinator.arriveIn(unit,scope,command,payload,()->new TriageIntakeService().registerEmergencyProvisional(actor,caseId,patientId,arrivalMode,now));
    return new Result(patientId,caseId,created.revision(),created.auditDigest(),false);
   }catch(SQLException e){throw new IllegalStateException("emergency intake unavailable",e);}
  });
 }
}
