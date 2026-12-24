package org.medicuria.scheduling;
/* Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02). */
import java.util.*; public final class AppointmentResourceFence {private AppointmentResourceFence(){} public static void require(UUID resource,UUID assignedFacility,UUID requestFacility){if(resource==null||assignedFacility==null||requestFacility==null||!assignedFacility.equals(requestFacility))throw new SecurityException("resource facility mismatch");} }
