package org.medicuria.security;

import java.util.UUID;

/**
 * Deny-by-default scope predicate, to be invoked by authoritative services after
 * OIDC/MFA validation and trusted patient-scope resolution. This alone is not sufficient
 * to authorize clinical use: purpose, consent, shift, privilege and break-glass rules
 * must be evaluated by the full future policy engine.
 */
public final class PatientScopePolicy {
    private PatientScopePolicy() {}
    /** True when the record is in the caller's facility, the patient in their care scope and patient:read held. */
    public static boolean canReadPatient(
            TrustedAccessContext caller,
            UUID recordTenantId,
            UUID recordFacilityId,
            UUID patientId) {
        if (caller == null || recordTenantId == null || recordFacilityId == null || patientId == null) return false;
        return caller.tenantId().equals(recordTenantId)
                && caller.facilityId().equals(recordFacilityId)
                && caller.capabilities().contains("patient:read")
                && caller.permittedPatientIds().contains(patientId);
    }
    /**
     * True when the caller works with a list of patients and this one is not on it. The one check for modules that decide on a right and a
     * patient (allergies, nursing). A caller without any list (a job that is not tied to patients) is decided by the right alone.
     */
    public static boolean outsideOwnPatients(TrustedAccessContext caller, UUID patientId) {
        return caller != null && patientId != null
                && !caller.permittedPatientIds().isEmpty()
                && !caller.permittedPatientIds().contains(patientId);
    }
}
