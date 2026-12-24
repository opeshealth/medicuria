package org.medicuria.registration;
import java.time.Instant;
import java.util.UUID;
/**
 * P05-B0021. Pure internal preflight, deliberately not a public registration POST or proof issuer.
 * Reference code: nothing in the running service calls it. Registration runs through PatientRegistryHttpHandler and RegistrationJdbc.
 */
public final class RegistrationReviewPreflight {
 public enum Result { DENIED_UNVERIFIED_REVIEWER,DENIED_STALE_DECISION,REVIEWED_NOT_RELEASED }
 private RegistrationReviewPreflight(){}
 /** The best answer is "reviewed, not released": this check never lets a registration through by itself. */
 public static Result evaluate(VerifiedReviewerSession reviewer,UUID tenant,UUID facility,UUID registrar,
  UUID candidate,UUID command,UUID patient,long candidateRevision,long currentRevision,long policyRevision,
  ReviewRevocationFence decision,UUID reviewId,long decisionRevision,Instant now){
  if(!ReviewerSeparationFence.allow(reviewer,tenant,facility,registrar,candidate,command,patient,
      candidateRevision,currentRevision,policyRevision,now))return Result.DENIED_UNVERIFIED_REVIEWER;
  if(decision==null||!decision.freshAndUnrevoked(reviewId,decisionRevision,candidateRevision,now))return Result.DENIED_STALE_DECISION;
  return Result.REVIEWED_NOT_RELEASED;
 }
}
