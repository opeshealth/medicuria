package org.synqoria.laboratory;

import static org.synqoria.laboratory.LabKernel.*;

import java.sql.Array;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.*;
import org.synqoria.security.TrustedAccessContext;

/**
 * The laboratory lists for a session that is limited to named patients (for example an ordering doctor): the scope is applied in SQL before the page limit.
 * Holders of lab:facility work for the whole facility. A critical alert also stays with its addressed recipient, and once escalated it is open to every holder of
 * lab:critical_ack, so that an alert cannot disappear because a care list changed (hazard H05).
 */
final class LabPatientScope {
 private LabPatientScope() {}
 static boolean limited(TrustedAccessContext a) { return !a.permittedPatientIds().isEmpty() && !a.capabilities().contains("lab:facility"); }
 private static Array patients(Connection c, TrustedAccessContext a) throws SQLException { return c.createArrayOf("uuid", a.permittedPatientIds().toArray()); }
 private static final String ALERT = "(n.patient_id = ANY(?) OR n.recipient_id = ? OR (? AND n.escalated_at IS NOT NULL))";

 static List<Map<String, Object>> orders(Connection c, TrustedAccessContext a, String status, String cols, RowMap<Map<String, Object>> row) throws SQLException {
  return query(c, "SELECT " + cols + " FROM lab_orders WHERE (?::text IS NULL OR status = ?) AND patient_id = ANY(?) ORDER BY requested_at DESC, order_id LIMIT 100", row, status, status, patients(c, a));
 }

 static List<Map<String, Object>> worklist(Connection c, TrustedAccessContext a) throws SQLException {
  return query(c, "SELECT sp.specimen_id, sp.order_id, sp.accession_no, sp.specimen_type_code, sp.received_at, o.priority, o.status, "
    + "(SELECT count(*) FROM lab_results r WHERE r.specimen_id = sp.specimen_id AND r.status = 'ENTERED'), "
    + "(SELECT count(*) FROM lab_results r WHERE r.specimen_id = sp.specimen_id AND r.status = 'VERIFIED') "
    + "FROM lab_specimens sp JOIN lab_orders o ON o.tenant_id=sp.tenant_id AND o.facility_id=sp.facility_id AND o.order_id=sp.order_id "
    + "WHERE sp.status = 'RECEIVED' AND o.status IN ('RECEIVED','PROCESSED') AND o.patient_id = ANY(?) ORDER BY sp.received_at, sp.specimen_id LIMIT 200",
   LabRows.map("specimenId", "orderId", "accessionNo", "specimenTypeCode", "receivedAt", "priority", "orderStatus", "enteredResults", "verifiedResults"), patients(c, a));
 }

 static List<Map<String, Object>> alerts(Connection c, TrustedAccessContext a, boolean openOnly) throws SQLException {
  return query(c, "SELECT n.notification_id,n.result_id,n.order_id,n.patient_id,n.recipient_id,n.interpretation,n.status,n.version,n.created_at,n.due_at,n.escalate_to_role_code,n.escalated_at,n.acknowledged_by,n.acknowledged_at,n.read_back_confirmed,"
    + "(SELECT count(*) FROM lab_critical_attempts t WHERE t.notification_id = n.notification_id) FROM lab_critical_notifications n WHERE " + ALERT
    + (openOnly ? " AND n.status = 'OPEN'" : "") + " ORDER BY n.created_at, n.notification_id LIMIT 200",
   LabRows.map("notificationId", "resultId", "orderId", "patientId", "recipientId", "interpretation", "status", "version", "createdAt", "dueAt", "escalateToRoleCode", "escalatedAt", "acknowledgedBy", "acknowledgedAt", "readBackConfirmed", "attempts"),
   patients(c, a), a.actorId(), a.capabilities().contains("lab:critical_ack"));
 }

 /** Recording a communication attempt on an alert the session cannot see is refused as if the alert did not exist. */
 static void requireAlert(Connection c, TrustedAccessContext a, UUID notificationId) throws SQLException {
  if (limited(a) && one(c, "SELECT 1 FROM lab_critical_notifications n WHERE n.notification_id = ? AND " + ALERT, r -> 1, notificationId, patients(c, a), a.actorId(), a.capabilities().contains("lab:critical_ack")) == null)
   throw new Refused("not_found");
 }
}
