package org.medicuria.production;

import java.time.Instant;
import java.util.*;
import org.medicuria.security.TrustedSessionAdmission;

/**
 * Which patients a verified actor is currently treating. workforce_grants holds facility permissions and shifts but no patient list, and no authoritative
 * care-relationship source exists yet, so this is a port. Unconfigured means an empty set, which refuses every patient-scoped clinical route.
 */
@FunctionalInterface public interface PatientCareScopePort {
 Set<UUID> permittedPatients(TrustedSessionAdmission.VerifiedIdentity identity,Instant now);

 PatientCareScopePort UNCONFIGURED=(identity,now)->Set.of();

 /** ServiceLoader entry point; selected with MEDICURIA_CARE_SCOPE_PROVIDER. */
 interface Factory { String name(); PatientCareScopePort create(Map<String,String> environment); }
}
