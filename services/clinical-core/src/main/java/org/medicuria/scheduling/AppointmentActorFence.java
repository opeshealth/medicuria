package org.medicuria.scheduling;
/*
 * Refuses a call without a complete identity (person, tenant, facility).
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
import java.util.*; public final class AppointmentActorFence {private AppointmentActorFence(){} public static void require(UUID actor,UUID tenant,UUID facility){if(actor==null||tenant==null||facility==null)throw new SecurityException("missing identity context");} }
