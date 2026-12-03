package org.medicuria.http;
import org.medicuria.security.*;
import java.time.Instant;
import java.util.UUID;
/** Boundary for audited patient data reads: never exposes an uncommitted result. */
@FunctionalInterface public interface PatientReadPort {
 AuditedPatientAccess.Result read(TrustedAccessContext actor,UUID patientId,UUID correlationId,Instant at);
}
