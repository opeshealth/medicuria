package org.medicuria.scheduling;
/*
 * Refuses a call for any patient but the permitted one.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
import java.util.*;public final class AppointmentPatientFence {private AppointmentPatientFence(){}public static void require(UUID requested,UUID permitted){if(requested==null||permitted==null||!requested.equals(permitted))throw new SecurityException("patient access denied");}}
