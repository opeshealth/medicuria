package org.medicuria.http;
import org.medicuria.facility.*;
import org.medicuria.security.TrustedAccessContext;
import java.util.*;
/** Connects {@link FacilityAccessPort} to the check that reads the hospital from the database at every request. */
public final class JdbcFacilityAccessPort implements FacilityAccessPort {
 private final JdbcFacilityGate gate;
 public JdbcFacilityAccessPort(JdbcFacilityGate gate){this.gate=Objects.requireNonNull(gate);}
 public Optional<FacilityBinding> resolve(TrustedAccessContext actor){return gate.resolve(actor);}
}
