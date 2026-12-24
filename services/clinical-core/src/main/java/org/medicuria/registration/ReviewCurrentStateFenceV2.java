package org.medicuria.registration;
import java.util.*;
/**
 * P05-B0046. Readiness predicate; positive result never grants registration authority.
 * Reference code: nothing in the running service calls it. Registration runs through PatientRegistryHttpHandler and RegistrationJdbc.
 */
public final class ReviewCurrentStateFenceV2 {
 private ReviewCurrentStateFenceV2(){}
 public enum Decision { PRECONDITIONS_ONLY, DENIED }
 /** Denies when the review or the reviewer's grant changed since they were read, or when the history does not verify. */
 public static Decision inspect(List<ReviewScopedHistoryV2.Event> rows,UUID tenant,UUID facility,UUID review,
  long observedVersion,long currentVersion,long observedGrantEpoch,long currentGrantEpoch,boolean sessionVerified){
  if(!sessionVerified||observedVersion<1||currentVersion!=observedVersion||observedGrantEpoch<0
   ||currentGrantEpoch!=observedGrantEpoch)return Decision.DENIED;
  var v=ReviewScopedHistoryV2.verify(rows,tenant,facility,review);
  return v.isPresent()&&v.get().state().version()==currentVersion
   &&v.get().state().state()==ReviewEventTransition.State.APPROVED?Decision.PRECONDITIONS_ONLY:Decision.DENIED;
 }
}
