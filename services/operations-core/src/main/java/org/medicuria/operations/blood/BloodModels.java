package org.medicuria.operations.blood;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Strict DTOs for M15. No clinical value is accepted from the client as an authority: groups and verdicts come from configured policy and independent evidence. */
public final class BloodModels {
 private BloodModels(){}
 public record Result(String testCode,String resultCode){}
 /** V1260: unitRef, expiresAt and originRef may be omitted (local number, facility shelf life, NOT_RECORDED); storageCode is the intended approved place. */
 public record Intake(String unitRef,String productCode,String groupCode,String originRef,
  Instant collectedAt,Instant expiresAt,List<Result> results,UUID commandId,String storageCode){}
 public record Change(String action,long expectedVersion,UUID commandId,String reasonCode,String storageCode,
  List<Result> results,UUID patientRef,String requestRef,UUID receiverId,String transportRef,String conditionCode,
  String disposition,String scannedUnitRef,UUID scannedPatientRef,String observationCode,String observationRef,ReactionDetail reaction,ReviewDetail review,Integer volumeMl,String note,
  /** ISSUE only (V1336): why the unit leaves although the patient has not paid. */ String paymentOverrideReason){
  public Change(String action,long expectedVersion,UUID commandId,String reasonCode,String storageCode,List<Result> results,UUID patientRef,String requestRef,UUID receiverId,String transportRef,String conditionCode,
   String disposition,String scannedUnitRef,UUID scannedPatientRef,String observationCode,String observationRef,ReactionDetail reaction,ReviewDetail review,Integer volumeMl,String note){
   this(action,expectedVersion,commandId,reasonCode,storageCode,results,patientRef,requestRef,receiverId,transportRef,conditionCode,disposition,scannedUnitRef,scannedPatientRef,observationCode,observationRef,reaction,review,volumeMl,note,null);
  }
 }
 /** Structured transfusion reaction as staff record it. Category, severity and signs are codes chosen on the screen; nothing is inferred here. */
 public record ReactionDetail(String category,String severity,List<String> signs,Instant onsetAt,Boolean transfusionStopped,String note){}
 /** The physician's review of an open reaction: imputability and an optional note. */
 public record ReviewDetail(String imputability,String category,String severity,String note){}
 public record ReservationView(UUID reservationId,UUID patientRef,String requestRef,String status,
  boolean reactionOpen,int bedsideChecksPassed,UUID issueReceiver,Instant issuedAt,Instant holdUntil,
  UUID wardReceivedBy,Instant wardReceivedAt,
  /** V1334: reserved on a doctor's signed emergency release, before the group and crossmatch were known. */ boolean emergencyRelease,
  /** Finished transfusions only: until when a reaction can still be reported here. Null while it runs. */ Instant reactionReportUntil,
  /** The unit is still reserved although blood_reservation_hold_hours have passed. Nothing frees it by itself. */ boolean holdEnded,
  /** V1810: the registry says the patient has died; a person of the blood bank releases the unit. */ boolean patientDeceased){}
 public record UnitView(UUID unitId,String unitRef,String productCode,String groupCode,String state,long version,
  String storageCode,Instant receivedAt,Instant expiresAt,boolean expired,ReservationView reservation,boolean expiringSoon,String originRef,String intakeStorageCode,
  Instant collectedAt,int screeningResults,
  /** Billing's word when the unit may not leave before payment; paymentHolds is then true. Null and false for everything else, also for an emergency or an admitted patient. */
  String paymentState,boolean paymentHolds,
  /** The unit is reserved for an emergency release or a request that is not routine: it never waits for payment. */
  @com.fasterxml.jackson.annotation.JsonIgnore boolean urgent){
  UnitView waiting(String state){return new UnitView(unitId,unitRef,productCode,groupCode,this.state,version,storageCode,receivedAt,expiresAt,expired,reservation,expiringSoon,originRef,
   intakeStorageCode,collectedAt,screeningResults,state,true,urgent);}
 }
 public record ScreeningView(String testCode,String resultCode,UUID recordedBy,Instant recordedAt){}
 public record TransfusionEventView(String kind,String observationCode,String observationRef,UUID actorId,Instant recordedAt,
  String reactionCategory,String reactionSeverity,List<String> reactionSigns,Instant reactionOnsetAt,Boolean transfusionStopped,String imputability,String note,Integer volumeMl){}
 public record TraceView(long version,String action,String fromState,String toState,UUID actorId,UUID patientRef,Instant occurredAt){}
 /** Counts of CONFIGURED authority data so a screen can show an honest "not configured" empty state. */
 /** emergencyRules: the hospital's live rules for a patient whose group is not known (recipient GROUP_NOT_KNOWN); 0 means no unit may be given on an emergency release. */
 public record PolicyStatus(long storageLocations,long screeningRules,long compatibilityRules,long emergencyRules){}
 /** M15 settings: a proposed authority row (ADD) or the revocation of one (REVOKE). Body keys depend on the kind; nothing is defaulted. */
 public record PolicyProposal(UUID commandId,String kind,String action,UUID targetPolicyId,java.util.Map<String,Object> body,String sourceRef,String validFrom,String validUntil){}
 public record PolicyDecision(int expectedVersion,boolean approve,String note){}
 /** Laboratory step 1 (maker): a patient's grouping or a patient/unit crossmatch, typed by staff. It counts only after a different person verifies it. */
 public record LabResult(UUID commandId,String kind,UUID patientRef,String groupCode,UUID unitId,String resultCode,String sampleRef,Instant validUntil,
  /** Why the sample is used longer than the hospital's days (V1690); null when it is not, or from an app that does not ask. */ String pastValidityReason){
  public LabResult(UUID commandId,String kind,UUID patientRef,String groupCode,UUID unitId,String resultCode,String sampleRef,Instant validUntil){this(commandId,kind,patientRef,groupCode,unitId,resultCode,sampleRef,validUntil,null);}
 }
 /** Laboratory step 2 (checker, a different person): VERIFY writes the evidence row, REJECT closes the result; REVOKE withdraws verified evidence with a reason; CONFIRM is the later second
  * check of a result that one person recorded and validated alone (setting blood_lab_one_person_allowed). */
 public record LabDecision(int expectedVersion,String decision,String note,String reasonCode){}
 public record LabResultView(UUID resultId,String kind,UUID patientRef,String groupCode,UUID unitId,String unitRef,String resultCode,String sampleRef,Instant validUntil,
  UUID recordedBy,Instant recordedAt,String status,UUID decidedBy,Instant decidedAt,String note,UUID revokedBy,Instant revokedAt,String revokeReason,int version,
  /** V1334: recorded and validated by the same person; another person confirms it afterwards (secondCheckedBy). */ boolean singlePerson,UUID secondCheckedBy,Instant secondCheckedAt,
  /** V1690: the sample is used longer than the hospital's days, and why (null: no reason was sent). */ boolean pastValidity,String pastValidityReason,
  /** Set when the list was asked for one patient: that patient, also on a result kept under a record merged into it. */ UUID askedPatientRef){
  LabResultView askedFor(UUID patient){return new LabResultView(resultId,kind,patientRef,groupCode,unitId,unitRef,resultCode,sampleRef,validUntil,recordedBy,recordedAt,status,decidedBy,decidedAt,note,revokedBy,revokedAt,revokeReason,version,
   singlePerson,secondCheckedBy,secondCheckedAt,pastValidity,pastValidityReason,patient);}
 }
 /** A unit whose transfusion has an open reaction waiting for a physician review. */
 public record OpenReaction(UUID unitId,String unitRef,String productCode,String groupCode,UUID patientRef,long version,String category,String severity,
  Boolean transfusionStopped,Instant onsetAt,UUID reportedBy,Instant reportedAt){}
}
