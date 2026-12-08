package org.medicuria.statistics;

import java.sql.Connection;
import java.sql.SQLException;

/**
 * One reporting area. Implementations are stateless and read-only. The connection is already bound to the caller's tenant and facility (RLS applies),
 * it is inside a READ ONLY transaction, and the caller rolls it back and closes it: an area never commits, never closes the connection and never
 * returns a patient name, record number, patient id, encounter id, staff name or free text.
 */
public interface StatArea {
 /** The area key of the contract, for example {@code inpatient}. */
 String key();
 StatResult compute(Connection c,StatPeriod p) throws SQLException;
}
