package org.medicuria.registration.api;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.List;
import java.util.UUID;
import org.medicuria.security.TrustedAccessContext;

/**
 * Which patients of this hospital were first registered by an emergency arrival. Registration asks when the records office puts people without a name on
 * the list of identities to complete; the composition roots wire the triage module, which holds the arrivals.
 */
public interface EmergencyArrivals {
 EmergencyArrivals NONE=(c,a)->List.of();
 /** On the caller's scoped connection, for the caller's own hospital only. */
 List<UUID> firstRegistered(Connection c,TrustedAccessContext a) throws SQLException;
}
