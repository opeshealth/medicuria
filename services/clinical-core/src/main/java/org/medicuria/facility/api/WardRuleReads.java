package org.medicuria.facility.api;

import java.sql.Connection;
import java.sql.SQLException;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.wardlist.WardObservationSettings;

/**
 * M04 public read for other modules: the ward rules approved in Ward settings (two people, append-only) that other modules must follow.
 * Runs on the caller's scoped connection (row-level security applies). Handoff 14-H10: nursing tasks read the ward's late-task limit here
 * instead of touching the M04 settings table.
 */
public final class WardRuleReads {
 private WardRuleReads(){}
 /** Minutes after the due time when a nursing task counts as late, as approved by the hospital; null when none was approved. */
 public static Integer approvedTaskLateMinutes(Connection c,TrustedAccessContext a)throws SQLException{
  return WardObservationSettings.approvedTaskLateMinutes(c,a);
 }
}
