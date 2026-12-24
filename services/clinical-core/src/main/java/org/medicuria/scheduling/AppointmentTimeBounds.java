package org.medicuria.scheduling;
import java.time.*;
/**
 * Refuses an appointment that ends before it starts or lasts longer than the given maximum.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
public final class AppointmentTimeBounds {
 private AppointmentTimeBounds(){}
 public static void requireValid(Instant start,Instant end,Duration maximum){
  if(start==null||end==null||maximum==null||maximum.isNegative()||maximum.isZero())throw new IllegalArgumentException("invalid appointment bounds");
  if(!end.isAfter(start)||Duration.between(start,end).compareTo(maximum)>0)throw new IllegalArgumentException("appointment window denied");
 }
}
