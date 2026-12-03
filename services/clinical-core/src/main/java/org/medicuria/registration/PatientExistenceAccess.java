package org.medicuria.registration;

import java.sql.Connection;
import java.sql.SQLException;
import org.medicuria.security.TrustedAccessContext;

/** Public construction seam for {@link PatientExistence} (its connection type is package-private). The supplied opener must return a transactional connection bound to the given caller's FORCE-RLS scope. */
public final class PatientExistenceAccess {
 private PatientExistenceAccess(){}
 @FunctionalInterface public interface ScopedConnections { Connection open(TrustedAccessContext caller) throws SQLException; }
 public static PatientExistence forCaller(ScopedConnections scoped,TrustedAccessContext caller){return new PatientExistence(()->scoped.open(caller));}
}
