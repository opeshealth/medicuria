package org.medicuria.scheduling;
/*
 * Refuses an appointment that ends before it starts or lasts longer than one day.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
import java.time.*; public final class AppointmentTimeFence {private AppointmentTimeFence(){} public static void require(Instant start,Instant end){if(start==null||end==null||!end.isAfter(start)||Duration.between(start,end).toMinutes()>1440)throw new IllegalArgumentException("invalid appointment interval");} }
