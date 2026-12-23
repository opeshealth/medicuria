package org.medicuria.persistence;

import java.sql.*;
import java.time.Instant;
import java.util.UUID;
import org.medicuria.security.TrustedAccessContext;

/**
 * "Who read what of this patient": one row of clinical_read_audit (V004, V1233) in the transaction of the read. The read is released only when the
 * row is saved with it. Identifiers only; the kinds of record are {@link ClinicalAuditEntry#OPERATIONS}.
 */
public final class RecordReadAudit {
 private RecordReadAudit(){}
 /** On a connection already bound to the caller's tenant, facility and person. */
 public static void write(Connection c,TrustedAccessContext a,UUID patient,String operation) throws SQLException {
  // A record the privacy officer marked asks who opens it for a reason; a record without a mark goes straight on.
  RestrictedRecords.opened(c,a,patient);
  AuditWriteJdbc.insert(c,new ClinicalAuditEntry(UUID.randomUUID(),UUID.randomUUID(),a.actorId(),a.tenantId(),a.facilityId(),patient,operation,Instant.now()));
 }
 /** On the chart's own transaction, which is bound to the tenant, facility, patient and encounter but not to a person: it is told who reads. */
 public static void writeForChart(Connection c,TrustedAccessContext a,UUID patient,String operation) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT set_config('app.actor_id',?,true)")){s.setQueryTimeout(5);s.setString(1,a.actorId().toString());s.execute();}
  write(c,a,patient,operation);
 }
}
