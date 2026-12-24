package org.medicuria.scheduling;
/**
 * Audit numbers run without a gap: only the number directly after the last one is accepted.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
public final class AppointmentAuditSequence {
 private AppointmentAuditSequence(){}
 public static long next(long previous,long submitted){
  if(previous<0||previous==Long.MAX_VALUE||submitted!=previous+1)throw new IllegalStateException("audit sequence gap or replay");
  return submitted;
 }
}
