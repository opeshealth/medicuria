package org.medicuria.scheduling;
/**
 * Refuses a booking that asks for more places than the resource has left.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
public final class AppointmentResourceCapacity {
 private AppointmentResourceCapacity(){}
 public static void requireAvailable(int capacity,int occupied,int requested){
  if(capacity<1||occupied<0||requested<1||occupied>capacity||requested>capacity-occupied)throw new IllegalArgumentException("resource capacity denied");
 }
}
