package org.medicuria.facility.api;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.UUID;

/**
 * Is this woman in labour now? Asked before the nurse or midwife who writes the maternity record (maternity:write) may request her admission and name the
 * ward. The maternity register answers (M10); the composition root connects it. Without a register the answer is no, and only whoever holds encounter.write
 * requests an admission, as before. Runs on the caller's scoped connection inside its transaction.
 */
@FunctionalInterface public interface OpenLabour {
 OpenLabour UNKNOWN=(c,tenant,facility,patient)->false;
 boolean of(Connection c,UUID tenant,UUID facility,UUID patient) throws SQLException;
}
