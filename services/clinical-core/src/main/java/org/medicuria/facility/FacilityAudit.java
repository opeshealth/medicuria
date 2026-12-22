package org.medicuria.facility;

import java.sql.*;
import java.util.UUID;
import org.medicuria.safety.SafetyAudit;
import org.medicuria.security.TrustedAccessContext;

/**
 * Command audit of admission, beds, outcomes, diagnoses and professional rights: one row of the append-only, hash-chained command audit
 * (safety_command_audit, V051), written in the transaction of the change itself, so a change without its record cannot be saved. The audit
 * relay forwards the row to the hospital's audit store. Identifiers only: no reason text, no diagnosis, no name.
 */
final class FacilityAudit {
 private FacilityAudit(){}
 /** These commands rest on the right of the person's job, not on a module authorization. */
 static final String BASIS="STAFF-JOB-RIGHT";
 static void done(Connection c,TrustedAccessContext a,UUID patient,String module,String operation,UUID command) throws SQLException {
  SafetyAudit.record(c,a,patient,module,operation,command,BASIS,"OK",null);
 }
}
