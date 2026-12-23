package org.medicuria.persistence;
import java.time.Instant;
import java.util.UUID;
/** P01-B0021. Minimal audit envelope: no names or medical details in log records. */
public record ClinicalAuditEntry(UUID eventId, UUID correlationId, UUID actorId, UUID tenantId,
  UUID facilityId, UUID patientId, String operation, Instant occurredAt) {
 /** What may have been read (the database holds the same list, V1233). */
 public static final java.util.Set<String> OPERATIONS=java.util.Set.of("patient:read","chart:read","chart_history:read","note:read","observation:read","diagnosis:read","lab_result:read","imaging_report:read",
  "medication:read","allergy:read","nursing:read");
 public ClinicalAuditEntry {
  if(eventId==null||correlationId==null||actorId==null||tenantId==null||facilityId==null||patientId==null
     ||occurredAt==null||operation==null||!OPERATIONS.contains(operation))throw new IllegalArgumentException("Invalid read audit entry");
 }
}
