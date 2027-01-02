package org.medicuria.security;

import java.util.Set;
import java.util.UUID;

/**
 * Authenticated scope is built only by the backend from a validated identity/session.
 * Do not deserialize this class from a caller-supplied request body or tenant header.
 * Foundation domain model; not an OIDC token verifier or a complete authorization service.
 * jobs: the codes of the person's running jobs ({@link HeldJobs}). They are not rights; only a hospital setting that names jobs reads them.
 */
public record TrustedAccessContext(
        UUID tenantId,
        UUID facilityId,
        UUID actorId,
        Set<String> capabilities,
        Set<UUID> permittedPatientIds,
        Set<String> jobs) {
    public TrustedAccessContext(UUID tenantId, UUID facilityId, UUID actorId, Set<String> capabilities, Set<UUID> permittedPatientIds) {
        this(tenantId, facilityId, actorId, capabilities, permittedPatientIds, Set.of());
    }
    public TrustedAccessContext {
        if (tenantId == null || facilityId == null || actorId == null) throw new IllegalArgumentException("Missing authenticated scope");
        capabilities = Set.copyOf(capabilities);
        permittedPatientIds = permittedPatientIds instanceof FacilityPatients f && f.of(tenantId, facilityId) ? f : Set.copyOf(permittedPatientIds);
        jobs = Set.copyOf(jobs);
    }
}
