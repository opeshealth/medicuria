package org.medicuria.registration;
import java.time.Duration;import java.time.Instant;
/**
 * P05-B0032: bounds replay exposure; actual reviewer grant validation is external.
 * Reference code: nothing in the running service calls it. Registration runs through PatientRegistryHttpHandler and RegistrationJdbc.
 */
public final class ReviewFreshnessWindow {
 private static final Duration MAX_AGE=Duration.ofSeconds(15);
 private ReviewFreshnessWindow(){}
 /** True while the grant runs and was checked in the last 15 seconds. */
 public static boolean fresh(Instant issued,Instant expires,Instant observed,Instant now){
  if(issued==null||expires==null||observed==null||now==null||!issued.isBefore(expires)||!now.isBefore(expires)
   ||now.isBefore(issued)||observed.isAfter(now)||observed.isBefore(issued))return false;
  Duration age=Duration.between(observed,now);
  return !age.isNegative()&&age.compareTo(MAX_AGE)<=0;
 }
}
