package org.medicuria.scheduling;
import java.util.Map;import java.util.UUID;
/**
 * Minimal safe event metadata: no patient name, diagnosis, or appointment reason.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
public final class AppointmentOutboxHeaders {
 private AppointmentOutboxHeaders(){}
 public static Map<String,String> create(UUID eventId,UUID tenantId,UUID facilityId,long revision){
  if(eventId==null||tenantId==null||facilityId==null||revision<=0)throw new IllegalArgumentException("invalid event metadata");
  return Map.of("event_id",eventId.toString(),"tenant_id",tenantId.toString(),"facility_id",facilityId.toString(),"revision",Long.toString(revision),"schema_version","1");
 }
}
