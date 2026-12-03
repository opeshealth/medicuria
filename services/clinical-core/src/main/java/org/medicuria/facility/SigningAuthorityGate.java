package org.medicuria.facility;

import java.sql.Connection;
import java.time.Instant;
import java.util.UUID;
import org.medicuria.security.TrustedAccessContext;

/**
 * Fail-closed professional-authority hook for note signing. Implementations must answer true only on positive, current, in-scope evidence.
 * {@link #DENY_ALL} is the default until the hospital's credentialing registry is configured; no authority is ever assumed.
 */
public interface SigningAuthorityGate {
 boolean maySign(TrustedAccessContext access,UUID practitionerId,String privilegeCode,Instant at);
 /**
  * The same question inside the transaction that writes the signature, so a privilege withdrawn after {@link #maySign} refuses. A registry gate must lock the
  * grant it relies on until that transaction ends. {@code writing} is null for a store without a database connection.
  */
 default boolean maySignInTransaction(Connection writing,TrustedAccessContext access,UUID practitionerId,String privilegeCode,Instant at){
  return maySign(access,practitionerId,privilegeCode,at);
 }
 SigningAuthorityGate DENY_ALL=(a,p,c,t)->false;
}
