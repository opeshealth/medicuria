package org.medicuria.operations;

import java.util.List;
import java.util.UUID;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Outbound/pull side of a vehicle GPS or telematics provider. No vendor is selected and no credentials exist, so the only implementation is
 * {@link #unconfigured()}, which refuses every call. Inbound signed position callbacks (TransportTrackingApi) are independent of this interface.
 * A real adapter must be added together with a named vendor, a sandbox, stored credentials and a data-protection review.
 */
public interface GpsProviderAdapter {
 enum Status{NOT_CONFIGURED,CONNECTED}
 record Fix(UUID vehicleRef,double latitude,double longitude,java.time.Instant recordedAt){}
 Status status();
 /** Pulls fixes for the vehicles; the unconfigured adapter always throws gps_provider_not_configured. */
 List<Fix> fetch(UUID cell,UUID facility,List<UUID> vehicles);
 static GpsProviderAdapter unconfigured(){
  return new GpsProviderAdapter(){
   public Status status(){return Status.NOT_CONFIGURED;}
   public List<Fix> fetch(UUID cell,UUID facility,List<UUID> vehicles){throw new WorkflowViolation("gps_provider_not_configured");}
  };
 }
}
