package org.medicuria.operations;

import java.time.Duration;
import java.util.function.DoubleSupplier;

/** Exponential backoff with jitter, capped; pure and deterministic under an injected random. */
public final class NotificationRetryPolicy {
 private final Duration base,cap;
 private final DoubleSupplier random;
 public NotificationRetryPolicy(Duration base,Duration cap,DoubleSupplier random){
  if(base.isNegative()||base.isZero()||cap.compareTo(base)<0)throw new IllegalArgumentException("bad_backoff");
  this.base=base;this.cap=cap;this.random=random;
 }
 /** The policy in use: the first retry within 30 seconds, later ones further apart, never more than 30 minutes. */
 public static NotificationRetryPolicy standard(){
  return new NotificationRetryPolicy(Duration.ofSeconds(30),Duration.ofMinutes(30),Math::random);
 }
 /** attempt is the 1-based number of the attempt that just failed. Result lies in [ceil/2, ceil]. */
 public Duration delayAfter(int attempt){
  if(attempt<1)throw new IllegalArgumentException("attempt");
  long ceilMs=Math.min(cap.toMillis(),base.toMillis()*(1L<<Math.min(attempt-1,20)));
  double r=Math.min(1.0,Math.max(0.0,random.getAsDouble()));
  return Duration.ofMillis(ceilMs/2+(long)((ceilMs-ceilMs/2)*r));
 }
}
