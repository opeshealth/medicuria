package org.medicuria.operations.mortuary;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Strict DTOs. No name, free-text medical data, or client-provided approval verdict. */
public final class MortuaryModels {
 private MortuaryModels(){}
 public record Intake(UUID decedentRef,String intakeRef,String deathRef,
  String originatingUnitRef,String authorizationRef,String belongingsSealRef,
  UUID receivingStaffId,UUID commandId){}
 public record Change(String action,long expectedVersion,UUID commandId,String evidenceRef,
  String storageCode,UUID receivingStaffId,String recipientRef,String authorityRef,
  String sealRef,String conditionCode,UUID witnessStaffId,String belongingsReleaseRef){
   public Change(String action,long expectedVersion,UUID commandId,String evidenceRef,
    String storageCode,UUID receivingStaffId,String recipientRef,String authorityRef){
    this(action,expectedVersion,commandId,evidenceRef,storageCode,receivingStaffId,
     recipientRef,authorityRef,null,null,null,null);
   }
  }
 public record CaseView(UUID caseId,UUID decedentRef,String originatingUnitRef,
  String belongingsSealRef,UUID intakeReceivingStaff,String state,long version,
                        String currentStorage,Instant receivedAt,Instant releasedAt){}
 public record CustodyView(long version,String eventType,String fromStorage,String toStorage,
                           UUID actorId,UUID receivingStaffId,String evidenceRef,Instant occurredAt,
  String sealRef,String conditionCode,UUID witnessStaffId,String belongingsRef){}
 /** Pick-list rows. A receiver is an on-shift custody officer other than the caller; a candidate has current intake proofs and no case. */
 public record CustodyReceiverView(UUID staffId,Instant shiftUntil){}
 public record IntakeCandidateView(UUID decedentRef,long currentProofs){}
 /**
  * An independently issued, current proof the next step can use: the officer picks it instead of retyping its reference. The bound
  * bay, receiver, witness and recipient come with it because the step must name exactly those. Every step re-checks the proof.
  */
 public record EvidenceOptionView(String forAction,String proofKind,String externalRef,String authorityIssuer,Instant validUntil,
  String storageCode,UUID receivingStaffId,UUID witnessStaffId,String recipientRef){}
 public record ApprovalView(String stage,UUID actorId,long caseVersion,Instant createdAt){}
 public record HoldView(UUID holdId,String authorityRef,String reasonCode,boolean active,
  Instant orderedAt,Instant rescindedAt){}
 /** Non-clinical, non-authoritative reference for M01. Never carries cause, narrative or identity detail. */
 public record MortalityReferenceView(UUID decedentRef,UUID caseId,String state,long version,
  Instant receivedAt,Instant releasedAt,boolean deathProofCurrent,boolean identityProofCurrent){}
 public record AuditView(long version,String action,String fromState,String toState,
                         UUID actorId,Instant occurredAt){}
 /** Counts only: no names, no references. Needs m27:review because it includes the number of active legal holds. */
 public record SummaryView(Instant generatedAt,long totalCases,Map<String,Long> byState,long occupiedBays,
  long awaitingReleaseAuthorization,long activeLegalHolds,Instant oldestUnreleasedReceivedAt){}
 /**
  * P17 custody/release record data model. Always SAMPLE_ONLY and never issuable: the template catalogue keeps P17 SAMPLE_ONLY with legal review,
  * signature verification and retention policy outstanding, so this model carries data for preview and review only. contentSha256 covers the
  * case, custody and approval fields so a reviewer can detect that a printed preview differs from the stored record.
  */
 public record ReleaseRecordView(String printId,String documentStatus,String watermark,boolean issuable,List<String> blockers,
  String signatureStatus,UUID caseId,UUID decedentRef,String state,long version,String originatingUnitRef,String belongingsSealRef,
  Instant receivedAt,Instant releasedAt,List<CustodyView> custody,List<ApprovalView> approvals,long activeLegalHolds,
  String contentSha256,Instant generatedAt){}
}
