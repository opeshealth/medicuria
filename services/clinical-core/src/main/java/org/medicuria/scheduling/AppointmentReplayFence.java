package org.medicuria.scheduling;
/*
 * Refuses a retry whose digest is not the stored one. The comparison takes the same time for every input.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
import java.util.*;public final class AppointmentReplayFence {private AppointmentReplayFence(){}public static void require(String supplied,String stored){if(supplied==null||stored==null||!java.security.MessageDigest.isEqual(supplied.getBytes(java.nio.charset.StandardCharsets.UTF_8),stored.getBytes(java.nio.charset.StandardCharsets.UTF_8)))throw new SecurityException("idempotency digest mismatch");}}
