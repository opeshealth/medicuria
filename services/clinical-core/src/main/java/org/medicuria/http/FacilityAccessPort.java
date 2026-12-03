package org.medicuria.http;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.facility.FacilityBinding;
import java.util.Optional;
/** Server-only current facility resolver: never read tenant, cell or facility from request headers. */
@FunctionalInterface public interface FacilityAccessPort {
 Optional<FacilityBinding> resolve(TrustedAccessContext actor);
}
