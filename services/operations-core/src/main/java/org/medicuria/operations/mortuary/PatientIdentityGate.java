package org.medicuria.operations.mortuary;

import java.util.UUID;

/**
 * M01 patient-identity seam consulted before every release-critical M27 transition (REVIEW_RELEASE, AUTHORIZE_RELEASE,
 * HANDOVER). It answers one question: is the M01 record behind this decedent reference a VERIFIED, un-merged identity?
 * Everything else, including "cannot tell", refuses the release (fail closed). M27 never decides or changes M01 identity,
 * and this gate is NOT a death confirmation (adt:outcome:confirm-death stays a separate authority).
 *
 * Assumption flagged for the reviewer: the pseudonymous decedentRef held by M27 is the M01 patient id. The platform has no other
 * decedentRef to patient mapping (see M01_FOLLOWUPS_2026-11-08.md); if one is introduced, only the adapter changes.
 */
public interface PatientIdentityGate {
 enum Verdict { VERIFIED, PROVISIONAL, MERGED, ABSENT, UNAVAILABLE, NOT_CONFIGURED }

 Verdict check(UUID decedentRef);

 /** Default: nothing is configured, so every release-critical transition is refused. */
 static PatientIdentityGate notConfigured(){return ref->Verdict.NOT_CONFIGURED;}

 /**
  * Explicit opt-in for synthetic-data test environments in which no M01 service is reachable. It performs NO check and must never be
  * enabled where a real decedent can be handled; it exists so the rest of the release flow can be exercised with synthetic data.
  */
 static PatientIdentityGate syntheticUnlinked(){return ref->Verdict.VERIFIED;}
}
