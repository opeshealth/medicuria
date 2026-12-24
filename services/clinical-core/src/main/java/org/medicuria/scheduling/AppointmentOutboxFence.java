package org.medicuria.scheduling;
/*
 * Refuses an outbox event without its ids or with a badly written type.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
import java.util.*;public final class AppointmentOutboxFence {private AppointmentOutboxFence(){}public static void require(UUID eventId,UUID appointmentId,String type){if(eventId==null||appointmentId==null||type==null||!type.matches("[A-Z_]{3,64}"))throw new IllegalArgumentException("invalid outbox envelope");}}
