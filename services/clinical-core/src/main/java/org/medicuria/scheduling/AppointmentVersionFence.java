package org.medicuria.scheduling;
/**
 * Accepts a change only on the version the caller saw, and answers the next one.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
public final class AppointmentVersionFence {private AppointmentVersionFence(){}public static long next(long expected,long actual){if(expected<1||actual!=expected||actual==Long.MAX_VALUE)throw new IllegalStateException("revision conflict");return actual+1;}}
