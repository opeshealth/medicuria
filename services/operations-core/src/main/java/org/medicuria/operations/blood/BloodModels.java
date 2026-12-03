package org.medicuria.operations.blood;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Strict DTOs for M15. No clinical value is accepted from the client as an authority: groups and verdicts come from configured policy and independent evidence. */
public final class BloodModels {
 private BloodModels(){}
 public record Result(String testCode,String resultCode){}
 public record Intake(String unitRef,String productCode,String groupCode,String originRef,
  Instant collectedAt,Instant expiresAt,List<Result> results,UUID commandId){}
 public record Change(String action,long expectedVersion,UUID commandId,String reasonCode,String storageCode,
  List<Result> results,UUID patientRef,String requestRef,UUID receiverId,String transportRef,String conditionCode,
  String disposition,String scannedUnitRef,UUID scannedPatientRef,String observationCode,String observationRef){}
 public record ReservationView(UUID reservationId,UUID patientRef,String requestRef,String status,
  boolean reactionOpen,int bedsideChecksPassed,UUID issueReceiver,Instant issuedAt){}
 public record UnitView(UUID unitId,String unitRef,String productCode,String groupCode,String state,long version,
  String storageCode,Instant receivedAt,Instant expiresAt,boolean expired,ReservationView reservation){}
 public record ScreeningView(String testCode,String resultCode,UUID recordedBy,Instant recordedAt){}
 public record TransfusionEventView(String kind,String observationCode,String observationRef,UUID actorId,Instant recordedAt){}
 public record TraceView(long version,String action,String fromState,String toState,UUID actorId,UUID patientRef,Instant occurredAt){}
 /** Counts of CONFIGURED authority data so a screen can show an honest "not configured" empty state. */
 public record PolicyStatus(long storageLocations,long screeningRules,long compatibilityRules){}
 /** M15 settings: a proposed authority row (ADD) or the revocation of one (REVOKE). Body keys depend on the kind; nothing is defaulted. */
 public record PolicyProposal(UUID commandId,String kind,String action,UUID targetPolicyId,java.util.Map<String,Object> body,String sourceRef,String validFrom,String validUntil){}
 public record PolicyDecision(int expectedVersion,boolean approve,String note){}
}
