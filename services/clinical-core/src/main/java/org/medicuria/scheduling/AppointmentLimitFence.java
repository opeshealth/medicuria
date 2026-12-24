package org.medicuria.scheduling;
/**
 * Refuses one more appointment when the number already booked has reached the maximum.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
public final class AppointmentLimitFence {private AppointmentLimitFence(){} public static void require(int existing,int maximum){if(existing<0||maximum<=0||existing>=maximum)throw new IllegalStateException("appointment capacity exceeded");} }
