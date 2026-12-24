package org.medicuria.facility;

import java.util.UUID;

/**
 * Which cell and tenant a hospital belongs to, its status and revision. Built only from the server's own records: a tenant or facility named in a
 * request header must never end up here.
 */
public record FacilityBinding(UUID cellId, UUID tenantId, UUID facilityId, String status, long revision) {
    public FacilityBinding {
        if (cellId == null || tenantId == null || facilityId == null || revision < 1
                || !("ACTIVE".equals(status) || "SUSPENDED".equals(status) || "RETIRED".equals(status))) {
            throw new IllegalArgumentException("Invalid authoritative facility binding");
        }
    }
}
