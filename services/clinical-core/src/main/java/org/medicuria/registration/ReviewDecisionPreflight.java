package org.medicuria.registration;
import java.time.Instant;import java.util.UUID;
/**
 * P05-B0041. Conservative domain preflight; MUST NOT be treated as production IAM.
 * Reference code: nothing in the running service calls it. Registration runs through PatientRegistryHttpHandler and RegistrationJdbc.
 */
public final class ReviewDecisionPreflight {
 public enum Result { PRECONDITIONS_MET_NOT_AUTHORIZED, DENIED }
 private ReviewDecisionPreflight(){}
 /** Checks that reviewer, facility and candidate revision still agree. A pass is not yet an authorisation. */
 public static Result inspect(VerifiedReviewerSession session,ReviewCommandEnvelope command,
  UUID activeTenant,UUID activeFacility,long currentCandidateRevision,long minimumPolicyRevision,Instant now){
  if(session==null||command==null||activeTenant==null||activeFacility==null||now==null||currentCandidateRevision<0
   ||minimumPolicyRevision<0)return Result.DENIED;
  if(!activeTenant.equals(command.tenant())||!activeFacility.equals(command.facility())
   ||!session.reviewerId().equals(command.reviewer())||command.revision()!=currentCandidateRevision
   ||!session.authorizes(command.tenant(),command.facility(),command.registrar(),minimumPolicyRevision,now))return Result.DENIED;
  return Result.PRECONDITIONS_MET_NOT_AUTHORIZED;
 }
}
