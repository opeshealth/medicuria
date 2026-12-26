package org.medicuria.triage;

import org.medicuria.security.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.Instant;
import java.util.*;
import java.util.function.UnaryOperator;

/** Secure orchestration. No caller-controlled identity claims; caller supplies server-verified access context. */
public final class TriageCommandCoordinator {
 public record Result(int revision,String auditDigest,boolean replay){
  public Result {if(revision<1||!TriageCase.hex(auditDigest))throw new IllegalArgumentException("invalid triage result");}
 }
 private final TriagePersistencePort database;
 private final PatientGate gate;
 /** Fail-closed patient existence gate for new arrivals (M01 PatientExistence). Must throw for merged, foreign-scope and unknown patients with one non-leaking error. */
 @FunctionalInterface public interface PatientGate {
  void requireActive(TrustedAccessContext identity,UUID patient);
  /** For something new (an arrival, a case, a queue entry): also refuses a patient marked as having died ({@link TriagePatientDeceased}). Late entries on an existing case keep requireActive. */
  default void requireLiving(TrustedAccessContext identity,UUID patient){requireActive(identity,patient);}
 }
 /** The patient gate is mandatory: there is deliberately no constructor without one, so production cannot omit it. */
 public TriageCommandCoordinator(TriagePersistencePort database,PatientGate gate){this.database=Objects.requireNonNull(database);this.gate=Objects.requireNonNull(gate,"patient gate required");}
 /**
  * Operations that add patient-attributed evidence to an existing case. A new one is refused unless the M01 identity is still ACTIVE, so nothing new accumulates on an
  * identity absorbed by a merge after arrival. Queue, safety-hold, escalation and handover operations are deliberately absent: a merge must not strand a patient who is
  * physically in the department, and whether those should also stop is a governance decision that this class does not make.
  */
 static final Set<String> EVIDENCE_OPERATIONS=Set.of("ARRIVAL_REASON","LANGUAGE","INTERPRETER_REQUEST","ACCESSIBILITY_SUPPORT","IDENTITY_VERIFICATION","ARRIVAL_CHANNEL",
  "REFERRAL_REFERENCE","ATTENDANT_CONTACT","CONSENT_EVIDENCE","OBSERVATION_RECORD","OBSERVATION_SET","OBSERVATION_CORRECTION","ASSESSMENT_NARRATIVE","ASSESSMENT_DEVICE_SOURCE","PATIENT_STATEMENT",
  "ALLERGY_REVIEW_REFERENCE","ASSESSMENT_ATTEST","ASSESSMENT_ADDENDUM","MEASUREMENT_DECLINED","CLINICIAN_PRIORITY_SET","CLINICIAN_PRIORITY_REVISED","REASSESSMENT_DOCUMENTED","PRIORITY_EVIDENCE_LINK");
 /** Probes before the case row is locked (no second connection held under the lock). The outcome is kept, not thrown, so that a replay of a command committed before the merge still returns its original receipt. */
 private RuntimeException patientRefusal(TrustedAccessContext identity,UUID patient,String operation){
  if(!EVIDENCE_OPERATIONS.contains(operation))return null;
  try{gate.requireActive(identity,patient);return null;}catch(RuntimeException refused){return refused;}
 }
 private static String digest(String input){return TriageAudit.hash(input);}
 private static String fingerprint(TriagePersistencePort.Scope s,TriageCommand q,String operation,String canonicalPayload){
  if(!TriageCase.safe(operation,80)||canonicalPayload==null||canonicalPayload.length()>10000)throw new IllegalArgumentException("invalid command fingerprint data");
  return digest("triage-command-v1|"+s.tenant()+"|"+s.facility()+"|"+s.patient()+"|"+s.caseId()+"|"+q.actor()+"|"+q.expectedRevision()+"|"+operation+"|"+canonicalPayload.length()+":"+canonicalPayload);
 }
 /**
  * Work that belongs to a command and must be committed with it or not at all (a transactional outbox): it runs on the command's own database
  * transaction, after the case, its audit event and its receipt are written, and only for a command that is actually carried out. A refused
  * command and a repeat of a recorded one never reach it. Throwing rolls the whole command back.
  */
 @FunctionalInterface public interface Joined { void with(java.sql.Connection transaction,TriageCase after) throws java.sql.SQLException; }
 public Result mutate(TrustedAccessContext identity,TrustedClinicalAccessEvidence evidence,
  TriagePersistencePort.Scope scope,TriageCommand command,String capability,String operation,
  String canonicalPayload,UnaryOperator<TriageCase> domainMutation){
  return mutate(identity,evidence,scope,command,capability,operation,canonicalPayload,domainMutation,null);
 }
 /** The same command with {@code joined} work in its transaction; null for none. */
 public Result mutate(TrustedAccessContext identity,TrustedClinicalAccessEvidence evidence,
  TriagePersistencePort.Scope scope,TriageCommand command,String capability,String operation,
  String canonicalPayload,UnaryOperator<TriageCase> domainMutation,Joined joined){
  if(identity==null||scope==null||command==null||domainMutation==null||capability==null)throw new SecurityException("triage command unavailable");
  if(!identity.tenantId().equals(scope.tenant())||!identity.facilityId().equals(scope.facility())||!identity.actorId().equals(command.actor()))throw new SecurityException("triage resource unavailable");
  TriageAuthorization.require(identity,evidence,scope.tenant(),scope.facility(),scope.patient(),capability,command.trustedNow());
  String expectedFingerprint=fingerprint(scope,command,operation,canonicalPayload);
  final RuntimeException patientRefused=patientRefusal(identity,scope.patient(),operation);
  java.util.function.BiFunction<java.sql.Connection,TriagePersistencePort.Unit,Result> work=(transaction,tx)->{
   TriageCase c=tx.loadLocked(scope);
   if(c==null)throw new SecurityException("triage resource unavailable");
   if(!TriageAudit.verify(c))throw new SecurityException("triage audit integrity invalid");
   var existing=tx.receipt(scope,command.commandId());
   if(existing!=null){
      if(!existing.fingerprint().equals(expectedFingerprint))throw new SecurityException("idempotency key reused with different command");
      if(!TriageAuditEvidence.receiptMatchesCase(c,existing))throw new SecurityException("triage replay evidence mismatch");
      return new Result(existing.revision(),existing.eventDigest(),true);
   }
   if(patientRefused!=null)throw patientRefused;
   if(c.revision()!=command.expectedRevision())throw new TriageCommandConflict(true);
   TriageCase after;try{after=domainMutation.apply(c);}catch(IllegalStateException invalidState){throw new TriageCommandConflict(false);}
   if(after==null||after.revision()!=c.revision()+1||!after.id().equals(c.id())||!after.tenant().equals(c.tenant())||!after.facility().equals(c.facility())||!after.patient().equals(c.patient())||
      !Objects.equals(after.appointment(),c.appointment())||!after.arrivedAt().equals(c.arrivedAt())||
      !Objects.equals(after.genesis(),c.genesis())||after.changes().size()!=c.changes().size()+1||
      !after.changes().subList(0,c.changes().size()).equals(c.changes())||!TriageAudit.verify(after))
      throw new SecurityException("triage mutation invariant failed");
   TriageCase.Change last=after.changes().get(after.changes().size()-1);
   if(!last.commandId().equals(command.commandId())||!last.actor().equals(command.actor())||!last.operation().equals(operation)||!last.at().equals(command.trustedNow()))throw new SecurityException("triage audit attribution mismatch");
   tx.update(c,after);tx.appendAuditAndOutbox(after,last);
   tx.saveReceipt(scope,new TriagePersistencePort.Receipt(command.commandId(),expectedFingerprint,after.revision(),last.digest(),command.trustedNow()));
   if(joined!=null)try{joined.with(transaction,after);}
   catch(java.sql.SQLException failure){throw new IllegalStateException("work joined to the triage command failed",failure);}
   return new Result(after.revision(),last.digest(),false);
  };
  // Joined work needs the command's own connection; a command without any runs as it always has.
  return joined==null?database.transaction(tx->work.apply(null,tx)):database.transactionWithConnection(work);
 }
 /** The M01 active-patient gate, for the known-patient emergency intake that composes its own transaction (EmergencyIntakeService.intakeKnown). */
 void requireActivePatient(TrustedAccessContext identity,UUID patient){gate.requireLiving(identity,patient);}
 /** Intake creation has a separate idempotent transaction and must not infer clinical priority. */
 public Result arrive(TrustedAccessContext identity,TrustedClinicalAccessEvidence evidence,TriagePersistencePort.Scope scope,TriageCommand command,UUID appointment){
  if(identity==null||scope==null||command==null||command.expectedRevision()!=0||!identity.actorId().equals(command.actor())||!identity.tenantId().equals(scope.tenant())||!identity.facilityId().equals(scope.facility()))throw new SecurityException("triage intake unavailable");
  TriageAuthorization.require(identity,evidence,scope.tenant(),scope.facility(),scope.patient(),"triage:intake",command.trustedNow());
  gate.requireLiving(identity,scope.patient());
  return database.transaction(tx->arriveIn(tx,scope,command,String.valueOf(appointment),()->new TriageIntakeService().register(identity,evidence,scope.caseId(),scope.patient(),appointment,command.trustedNow())));
 }
 /** Idempotent first-arrival creation inside a caller-owned persistence unit (same logic for plain intake and M03 emergency intake). The caller has already authorized and supplies the new aggregate. */
 Result arriveIn(TriagePersistencePort.Unit tx,TriagePersistencePort.Scope scope,TriageCommand command,String canonicalPayload,java.util.function.Supplier<TriageCase> fresh){
  String fingerprint=fingerprint(scope,command,"ARRIVAL",canonicalPayload);
  {
   TriageCase existingCase=tx.loadLocked(scope);
   var previous=tx.receipt(scope,command.commandId());
   if(previous!=null){
      if(!previous.fingerprint().equals(fingerprint)||existingCase==null||!TriageAudit.verify(existingCase)||
         !TriageAuditEvidence.receiptMatchesCase(existingCase,previous))throw new SecurityException("triage intake replay evidence mismatch");
      return new Result(previous.revision(),previous.eventDigest(),true);
   }
   if(existingCase!=null)throw new TriageCommandConflict(false);
   var c=fresh.get();
   // A genesis event is persisted with the case, outbox and receipt in ONE transaction.
   // The aggregate's mutation chain begins at revision 2; revision 1 is the external genesis event.
   String initialState=TriageAudit.stateDigest(c);
   String genesisDigest=TriageAudit.eventDigest(c,"0".repeat(64),initialState,"ARRIVAL",command.actor(),command.commandId(),command.trustedNow(),1);
   var genesis=new TriageCase.Change(1,"ARRIVAL",command.actor(),command.commandId(),command.trustedNow(),"0".repeat(64),initialState,genesisDigest);
   c=c.withGenesis(genesis);
   tx.create(c);
   tx.appendAuditAndOutbox(c,genesis);
   tx.saveReceipt(scope,new TriagePersistencePort.Receipt(command.commandId(),fingerprint,1,genesisDigest,command.trustedNow()));
   return new Result(1,genesisDigest,false);
  }
 }
}
