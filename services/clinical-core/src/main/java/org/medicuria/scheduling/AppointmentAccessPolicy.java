package org.medicuria.scheduling;
import org.medicuria.security.TrustedAccessContext;
import java.util.*;
/**
 * Strict patient-scoped authorization. Input MUST be backend verified, never request headers.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
public final class AppointmentAccessPolicy {
 public enum Action { READ, REQUEST, MANAGE }
 /** True when the booking is in the caller's facility, the patient in their care scope and the permission of this action held. */
 public boolean permits(TrustedAccessContext ctx,AppointmentAggregate booking,Action action){
  if(ctx==null || booking==null || action==null)return false;
  if(!ctx.tenantId().equals(booking.tenant()) || !ctx.facilityId().equals(booking.facility()))return false;
  if(!ctx.permittedPatientIds().contains(booking.patient()))return false;
  String capability=switch(action){case READ->"appointment:read";case REQUEST->"appointment:request";case MANAGE->"appointment:manage";};
  return ctx.capabilities().contains(capability);
 }
}
