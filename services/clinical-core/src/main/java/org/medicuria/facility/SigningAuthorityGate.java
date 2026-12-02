package org.medicuria.facility;

import java.time.Instant;
import java.util.UUID;
import org.medicuria.security.TrustedAccessContext;

/**
 * Fail-closed professional-authority hook for note signing. Implementations must answer true only on positive, current, in-scope evidence.
 * {@link #DENY_ALL} is the default until the hospital's credentialing registry is configured; no authority is ever assumed.
 */
public interface SigningAuthorityGate {
 boolean maySign(TrustedAccessContext access,UUID practitionerId,String privilegeCode,Instant at);
 SigningAuthorityGate DENY_ALL=(a,p,c,t)->false;
}
