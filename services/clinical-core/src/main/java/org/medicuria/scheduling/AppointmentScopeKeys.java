package org.medicuria.scheduling;
import java.util.UUID;
/**
 * Refuses a row whose tenant, facility or patient is not the one of the call.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
public final class AppointmentScopeKeys {
 private AppointmentScopeKeys(){}
 public static void requireMatch(AppointmentTenantContext context,UUID tenant,UUID facility,UUID patient){
  if(context==null||tenant==null||facility==null||patient==null)throw new SecurityException("scope required");
  if(!context.tenantId().equals(tenant)||!context.facilityId().equals(facility)||!context.patientId().equals(patient))throw new SecurityException("scope denied");
 }
}
