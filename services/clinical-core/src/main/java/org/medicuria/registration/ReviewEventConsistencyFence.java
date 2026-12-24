package org.medicuria.registration;
/**
 * P05-B0035: reject review event gaps, resurrection and contradictory snapshots.
 * Reference code: nothing in the running service calls it. Registration runs through PatientRegistryHttpHandler and RegistrationJdbc.
 */
public final class ReviewEventConsistencyFence {
 private ReviewEventConsistencyFence(){}
 public static boolean consistent(ReviewEventTransition.Snapshot before,ReviewEventTransition.Snapshot after,ReviewEventTransition.Kind kind){
  if(before==null||after==null||kind==null)return false;
  try{return ReviewEventTransition.apply(before,after.version(),kind).equals(after);}catch(IllegalArgumentException e){return false;}
 }
}
