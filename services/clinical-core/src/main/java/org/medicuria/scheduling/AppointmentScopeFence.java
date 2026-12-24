package org.medicuria.scheduling;
import java.util.UUID;
/**
 * Deny cross-cell and cross-patient appointment access by default.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
public final class AppointmentScopeFence {
 private AppointmentScopeFence(){}
 public static void require(UUID actorTenant,UUID actorFacility,UUID permittedPatient,UUID rowTenant,UUID rowFacility,UUID rowPatient){
 if(actorTenant==null||actorFacility==null||permittedPatient==null||rowTenant==null||rowFacility==null||rowPatient==null||!actorTenant.equals(rowTenant)||!actorFacility.equals(rowFacility)||!permittedPatient.equals(rowPatient))throw new SecurityException("appointment scope denied");
 }
}
