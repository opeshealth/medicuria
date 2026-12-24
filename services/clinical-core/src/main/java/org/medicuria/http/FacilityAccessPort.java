package org.medicuria.http;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.facility.FacilityBinding;
import java.util.Optional;
/** Finds the hospital of the signed-in person. An implementation never takes the tenant, cell or facility from request headers. Empty means refused. */
@FunctionalInterface public interface FacilityAccessPort {
 Optional<FacilityBinding> resolve(TrustedAccessContext actor);
}
