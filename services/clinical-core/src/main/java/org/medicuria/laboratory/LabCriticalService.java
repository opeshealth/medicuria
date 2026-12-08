package org.medicuria.laboratory;

import static org.medicuria.laboratory.LabKernel.*;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * M11 slice 4: critical-result acknowledgement (hazard H05, missed critical result). Delivery, retry and the unconfirmed / escalation sweeps belong to M37; this
 * class writes the notification, the manual communication log and the outbox events M37 consumes ({@code lab.critical.*}). Publishing an event is NOT
 * acceptance: only a recorded human acknowledgement closes a notification as ACKNOWLEDGED.
 *
 * H05 DESIGN DECISION: a critical result never leaves the unacknowledged set by the passage of time. A timer can only record an escalation (escalated_at and the
 * outbox event lab.critical.escalated); the status stays OPEN until a human acknowledges. There is no timeout-close status.
 *
 * Escalation timing is governed configuration (ESCALATION_TIMER, empty by default). It is COPIED into the notification when the critical result is verified.
 * With no timer configured the notification has none: the clock can never escalate it. A timer only records escalated_at and the outbox event.
 * Acknowledgement is by the addressed recipient, or by any holder of lab:critical_ack once the escalation has been recorded, and needs the read-back confirmation.
 */
public final class LabCriticalService {
 private final LabKernel k;

 public LabCriticalService(LabKernel k) { this.k = Objects.requireNonNull(k); }

 /** Called inside the verification transaction of a CRITICAL_* result. The recipient is the ordering clinician of the order. */
 static void create(Connection c, LabKernel k, TrustedAccessContext a, UUID resultId, UUID orderId, UUID patientId, String interpretation, UUID correlation, Instant at) throws SQLException {
  UUID recipient = one(c, "SELECT ordering_clinician_id FROM lab_orders WHERE order_id = ?", r -> r.getObject(1, UUID.class), orderId);
  Object[] timer = LabConfigService.active(c, "ESCALATION_TIMER", null, null, null, null);
  UUID id = UUID.randomUUID();
  Instant created = at.truncatedTo(ChronoUnit.MICROS);
  if (timer == null) {
   exec(c, "INSERT INTO lab_critical_notifications (tenant_id,facility_id,notification_id,result_id,order_id,patient_id,recipient_id,interpretation,status,created_at) VALUES (?,?,?,?,?,?,?,?,'OPEN',?)",
    a.tenantId(), a.facilityId(), id, resultId, orderId, patientId, recipient, interpretation, created);
  } else {
   int secs = (Integer) timer[3];
   exec(c, "INSERT INTO lab_critical_notifications (tenant_id,facility_id,notification_id,result_id,order_id,patient_id,recipient_id,interpretation,status,created_at,timer_config_id,timer_seconds,escalate_to_role_code,due_at) VALUES (?,?,?,?,?,?,?,?,'OPEN',?,?,?,?,?)",
    a.tenantId(), a.facilityId(), id, resultId, orderId, patientId, recipient, interpretation, created, timer[0], secs, timer[4], created.plusSeconds(secs));
  }
  k.outbox(c, a, "lab_critical", id, 1, "lab.critical.created", correlation, Map.of("notificationId", id.toString(), "resultId", resultId.toString(), "orderId", orderId.toString(),
   "patientId", patientId.toString(), "recipientId", recipient.toString(), "interpretation", interpretation));
 }

 /**
  * Who may see and act on an alert: its recipient always (also after the patient left the care list), staff of the patient, facility-wide laboratory staff, and
  * after the recorded escalation every holder of lab:critical_ack. A patient merged since does not close it. Hazard H05: an alert must not disappear.
  */
 private static boolean visible(TrustedAccessContext a, UUID patient, UUID recipient, boolean escalated) {
  return a.actorId().equals(recipient) || inScope(a, patient) || (escalated && a.capabilities().contains("lab:critical_ack"));
 }

 /** Manual communication attempt (call, page, in person) by laboratory staff; append-only. */
 public Result recordAttempt(TrustedAccessContext a, UUID command, UUID notificationId, String methodCode, String outcomeCode, Instant now) {
  return recordAttempt(a, command, notificationId, methodCode, outcomeCode, null, now);
 }
 /** A call that reached someone names the clinician who received the result (AC-05); any other outcome names nobody. */
 public Result recordAttempt(TrustedAccessContext a, UUID command, UUID notificationId, String methodCode, String outcomeCode, UUID reachedStaffId, Instant now) {
  String ref = k.guard(a, "lab:critical_ack");
  if (methodCode == null || !REASON.matcher(methodCode).matches() || outcomeCode == null || !REASON.matcher(outcomeCode).matches()) throw new Refused("invalid_attempt");
  if ("REACHED".equals(outcomeCode) != (reachedStaffId != null)) throw new Refused("receiver_required");
  String d = digest("lab.critical.attempt", notificationId.toString(), methodCode, outcomeCode, String.valueOf(reachedStaffId));
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.critical.attempt", d);
   if (done != null) return new Result(done, true);
   Object[] n = one(c, "SELECT status, patient_id, recipient_id, escalated_at FROM lab_critical_notifications WHERE notification_id = ?", r -> new Object[]{r.getString(1), r.getObject(2, UUID.class), r.getObject(3, UUID.class), r.getTimestamp(4)}, notificationId);
   if (n == null || !visible(a, (UUID) n[1], (UUID) n[2], n[3] != null)) throw new Refused("not_found");
   if (!"OPEN".equals(n[0])) throw new Refused("notification_closed");
   UUID id = UUID.randomUUID();
   exec(c, "INSERT INTO lab_critical_attempts (tenant_id,facility_id,attempt_id,command_id,notification_id,method_code,outcome_code,attempted_by,attempted_at,reached_staff_id) VALUES (?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(), a.facilityId(), id, command, notificationId, methodCode, outcomeCode, a.actorId(), now, reachedStaffId);
   k.outbox(c, a, "lab_critical", id, 1, "lab.critical.attempted", command, Map.of("notificationId", notificationId.toString()));
   k.audit(c, a, ref, command, "lab.critical.attempt", "lab_critical", notificationId, id, d);
   return new Result(id, false);
  });
 }

 /** The clinical acknowledgement. Needs the read-back confirmation; refused for anyone but the recipient until escalation. */
 public Result acknowledge(TrustedAccessContext a, UUID command, UUID notificationId, boolean readBackConfirmed, String note, Instant now) {
  String ref = k.guard(a, "lab:critical_ack");
  if (!readBackConfirmed) throw new Refused("read_back_required");
  if (note != null && (note.isBlank() || note.length() > 300)) throw new Refused("invalid_attempt");
  String d = digest("lab.critical.acknowledge", notificationId.toString(), String.valueOf(note));
  Instant at = now.truncatedTo(ChronoUnit.MICROS);
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.critical.acknowledge", d);
   if (done != null) return new Result(done, true);
   Object[] n = one(c, "SELECT status, version, recipient_id, escalated_at, patient_id FROM lab_critical_notifications WHERE notification_id = ?", r -> new Object[]{r.getString(1), r.getInt(2), r.getObject(3, UUID.class), r.getTimestamp(4), r.getObject(5, UUID.class)}, notificationId);
   if (n == null || !visible(a, (UUID) n[4], (UUID) n[2], n[3] != null)) throw new Refused("not_found");
   if (!"OPEN".equals(n[0])) throw new Refused("notification_closed");
   if (!a.actorId().equals(n[2]) && n[3] == null) throw new Refused("not_recipient");
   if (exec(c, "UPDATE lab_critical_notifications SET status='ACKNOWLEDGED', version=version+1, acknowledged_by=?, acknowledged_at=?, read_back_confirmed=true, ack_note=? WHERE notification_id=? AND status='OPEN' AND version=?",
     a.actorId(), at, note, notificationId, n[1]) != 1) throw new Refused("notification_closed");
   k.outbox(c, a, "lab_critical", notificationId, ((Integer) n[1]) + 1, "lab.critical.acknowledged", command, Map.of("notificationId", notificationId.toString()));
   k.audit(c, a, ref, command, "lab.critical.acknowledge", "lab_critical", notificationId, notificationId, d);
   return new Result(notificationId, false);
  });
 }

 /** Unacknowledged sweep: OPEN notifications whose pinned due time has passed become ESCALATED (M37 routes the event to the configured role). No timer = never. */
 public Result sweep(TrustedAccessContext a, UUID command, Instant now) {
  String ref = k.guard(a, "lab:critical_sweep");
  String d = digest("lab.critical.sweep", "all");
  Instant at = now.truncatedTo(ChronoUnit.MICROS);
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.critical.sweep", d);
   if (done != null) return new Result(done, true);
   List<Object[]> due = query(c, "SELECT notification_id, version, escalate_to_role_code, result_id FROM lab_critical_notifications WHERE status = 'OPEN' AND escalated_at IS NULL AND due_at IS NOT NULL AND due_at <= ? ORDER BY due_at, notification_id LIMIT 100 FOR UPDATE SKIP LOCKED",
    r -> new Object[]{r.getObject(1, UUID.class), r.getInt(2), r.getString(3), r.getObject(4, UUID.class)}, at);
   for (Object[] n : due) {
    if (exec(c, "UPDATE lab_critical_notifications SET version=version+1, escalated_at=? WHERE notification_id=? AND status='OPEN' AND escalated_at IS NULL AND version=?", at, n[0], n[1]) != 1) continue;
    k.outbox(c, a, "lab_critical", (UUID) n[0], ((Integer) n[1]) + 1, "lab.critical.escalated", command, Map.of("notificationId", n[0].toString(), "resultId", n[3].toString(), "escalateToRoleCode", (String) n[2]));
   }
   UUID id = UUID.nameUUIDFromBytes(("sweep|" + command).getBytes(java.nio.charset.StandardCharsets.UTF_8));
   k.audit(c, a, ref, command, "lab.critical.sweep", "lab_critical", id, id, d);
   return new Result(id, false);
  });
 }

 /**
  * When the overdue sweep last ran in this facility (by the scheduled service identity or by a person), from the hash-chained command audit. Null fields
  * mean it has never run here. Staff see it next to the manual button so a stopped scheduler is visible.
  */
 public Map<String, Object> lastSweep(TrustedAccessContext a) {
  k.guard(a, "lab:read");
  return k.tx(c -> {
   Object[] row = one(c, "SELECT occurred_at, actor_id FROM lab_command_audit WHERE operation = 'lab.critical.sweep' ORDER BY audit_seq DESC LIMIT 1",
    r -> new Object[]{r.getTimestamp(1), r.getObject(2, UUID.class)});
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("lastRunAt", row == null ? null : iso((java.sql.Timestamp) row[0]));
   out.put("lastRunBy", row == null ? null : row[1].toString());
   return out;
  });
 }

 /** Open and escalated notifications first (S08), oldest first; closed ones stay readable by id. */
 public List<Map<String, Object>> list(TrustedAccessContext a, boolean openOnly) {
  k.guard(a, "lab:read");
  return k.tx(c -> query(c, "SELECT n.notification_id,n.result_id,n.order_id,n.patient_id,n.recipient_id,n.interpretation,n.status,n.version,n.created_at,n.due_at,n.escalate_to_role_code,n.escalated_at,n.acknowledged_by,n.acknowledged_at,n.read_back_confirmed,"
    + "(SELECT count(*) FROM lab_critical_attempts t WHERE t.notification_id = n.notification_id), r.test_code, r.analyte_code, coalesce(r.value_numeric::text, r.value_text), r.unit FROM lab_critical_notifications n "
    + "LEFT JOIN lab_results r ON r.tenant_id = n.tenant_id AND r.facility_id = n.facility_id AND r.result_id = n.result_id "
    + "WHERE (? OR n.patient_id = ANY(?) OR n.recipient_id = ? OR (? AND n.escalated_at IS NOT NULL)) " + (openOnly ? "AND n.status = 'OPEN' " : "") + "ORDER BY n.created_at, n.notification_id LIMIT 200",
    LabRows.map("notificationId", "resultId", "orderId", "patientId", "recipientId", "interpretation", "status", "version", "createdAt", "dueAt", "escalateToRoleCode", "escalatedAt", "acknowledgedBy", "acknowledgedAt", "readBackConfirmed", "attempts", "testCode", "analyteCode", "value", "unit"),
    facilityWide(a), c.createArrayOf("uuid", a.permittedPatientIds().toArray()), a.actorId(), a.capabilities().contains("lab:critical_ack")));
 }
}
