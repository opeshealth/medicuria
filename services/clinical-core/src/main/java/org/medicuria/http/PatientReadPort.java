package org.medicuria.http;
import org.medicuria.security.*;
import java.time.Instant;
import java.util.UUID;
/** Reads one patient record together with its audit entry. An implementation never returns a record whose audit entry was not committed. */
@FunctionalInterface public interface PatientReadPort {
 AuditedPatientAccess.Result read(TrustedAccessContext actor,UUID patientId,UUID correlationId,Instant at);
}
