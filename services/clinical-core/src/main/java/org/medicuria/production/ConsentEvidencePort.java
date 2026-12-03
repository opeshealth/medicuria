package org.medicuria.production;

import java.time.Instant;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Port to the M32 consent and purpose-of-use decision. {@link M32HttpConsentEvidencePort} calls M32, but its purpose vocabulary and legal-basis mapping are governed
 * inputs the deployment supplies; none ships here. When no provider is configured every patient-level evidence request is refused,
 * so longitudinal, triage and encounter-provisioning routes answer "not found" rather than proceeding without consent evidence.
 */
@FunctionalInterface public interface ConsentEvidencePort {
 /** The M32 answer. Empty, or either flag false, is a refusal. */
 record Decision(boolean consentOrLegalBasisVerified,boolean purposeApproved,Instant validUntil){}
 Optional<Decision> evaluate(TrustedAccessContext actor,UUID patient,String capability,Instant now);

 ConsentEvidencePort UNCONFIGURED=(actor,patient,capability,now)->Optional.empty();

 /** ServiceLoader entry point; selected with MEDICURIA_M32_PROVIDER. */
 interface Factory { String name(); ConsentEvidencePort create(Map<String,String> environment); }
}
