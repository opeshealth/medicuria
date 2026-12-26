package org.medicuria.facility.api;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.Collection;
import java.util.Map;
import java.util.UUID;
import org.medicuria.security.TrustedAccessContext;

/**
 * What the bed board asks of nursing: when a check of the ward round was last recorded for each stay, so a round that was really made stops
 * "Round overdue". M04 does not read nursing's tables; the composition roots wire nursing's answer. {@link #NONE} knows of none (tests of the bed work alone).
 */
@FunctionalInterface public interface StayChecks {
 /** The time of the last recorded check per visit, on the caller's scoped connection. A visit without one is not in the answer. */
 Map<UUID,Instant> last(Connection c,TrustedAccessContext a,Collection<UUID> encounters)throws SQLException;
 StayChecks NONE=(c,a,encounters)->Map.of();
}
