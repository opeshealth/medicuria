package org.medicuria.operations.mortuary;

import java.util.UUID;

/**
 * Clinical death confirmation seam (clinical-core V518) consulted when a drawn release names a death confirmation id. It answers one
 * question: does clinical-core hold a signed confirmation with this id? Anything other than CONFIRMED refuses the release (fail closed).
 * A release that names no clinical confirmation (an outside certificate number only) does not consult it.
 */
public interface DeathConfirmationGate {
 enum Verdict { CONFIRMED, ABSENT, UNAVAILABLE, NOT_CONFIGURED }

 Verdict check(UUID confirmationId);

 /** Default: nothing configured, so a release naming a clinical confirmation is refused. */
 static DeathConfirmationGate notConfigured(){return id->Verdict.NOT_CONFIGURED;}

 /** Synthetic test deployments only (guarded like the patient gate): performs NO check. */
 static DeathConfirmationGate syntheticUnlinked(){return id->Verdict.CONFIRMED;}
}
