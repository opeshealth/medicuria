package org.synqoria.laboratory;

import static org.synqoria.laboratory.LabKernel.*;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.synqoria.security.TrustedAccessContext;

/**
 * M11 slice 4: critical-result acknowledgement (hazard H05, missed critical result). Delivery, retry and the unconfirmed / escalation sweeps belong to M37; this
 * class writes the notification, the manual communication log and the outbox events M37 consumes ({@code lab.critical.*}). Publishing an event is NOT
 * acceptance: only a recorded human acknowledgement closes a notification as ACKNOWLEDGED.
 *
 * Escalation timing is governed configuration (ESCALATION_TIMER, empty by default). It is COPIED into the notification when the critical result is verified.
 * With no timer configured the notification has none: the clock can never escalate it and it can never be closed ACKNOWLEDGED_BY_TIMEOUT (the service
 * refuses with timer_not_configured and the database CHECK would refuse too). A timeout close is a distinct status, never a clinical acknowledgement.
 * Acknowledgement is by the addressed recipient, or by any holder of lab:critical_ack once the notification is ESCALATED, and needs the read-back confirmation.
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

 /** Manual communication attempt (call, page, in person) by laboratory staff; append-only. */
 public Result recordAttempt(TrustedAccessContext a, UUID command, UUID notificationId, String methodCode, String outcomeCode, Instant now) {
  String ref = k.guard(a, "lab:critical_ack");
  if (methodCode == null || !REASON.matcher(methodCode).matches() || outcomeCode == null || !REASON.matcher(outcomeCode).matches()) throw new Refused("invalid_attempt");
  String d = digest("lab.critical.attempt", notificationId.toString(), methodCode, outcomeCode);
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.critical.attempt", d);
   if (done != null) return new Result(done, true);
   Object[] n = one(c, "SELECT status, version FROM lab_critical_notifications WHERE notification_id = ?", r -> new Object[]{r.getString(1), r.getInt(2)}, notificationId);
   if (n == null) throw new Refused("not_found");
   if (!Set.of("OPEN", "ESCALATED").contains(n[0])) throw new Refused("notification_closed");
   UUID id = UUID.randomUUID();
   exec(c, "INSERT INTO lab_critical_attempts (tenant_id,facility_id,attempt_id,command_id,notification_id,method_code,outcome_code,attempted_by,attempted_at) VALUES (?,?,?,?,?,?,?,?,?)",
    a.tenantId(), a.facilityId(), id, command, notificationId, methodCode, outcomeCode, a.actorId(), now);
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
   Object[] n = one(c, "SELECT status, version, recipient_id FROM lab_critical_notifications WHERE notification_id = ?", r -> new Object[]{r.getString(1), r.getInt(2), r.getObject(3, UUID.class)}, notificationId);
   if (n == null) throw new Refused("not_found");
   if (!Set.of("OPEN", "ESCALATED").contains(n[0])) throw new Refused("notification_closed");
   if (!a.actorId().equals(n[2]) && !"ESCALATED".equals(n[0])) throw new Refused("not_recipient");
   if (exec(c, "UPDATE lab_critical_notifications SET status='ACKNOWLEDGED', version=version+1, acknowledged_by=?, acknowledged_at=?, read_back_confirmed=true, ack_note=? WHERE notification_id=? AND status IN ('OPEN','ESCALATED') AND version=?",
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
   List<Object[]> due = query(c, "SELECT notification_id, version, escalate_to_role_code, result_id FROM lab_critical_notifications WHERE status = 'OPEN' AND due_at IS NOT NULL AND due_at <= ? ORDER BY due_at, notification_id LIMIT 100 FOR UPDATE SKIP LOCKED",
    r -> new Object[]{r.getObject(1, UUID.class), r.getInt(2), r.getString(3), r.getObject(4, UUID.class)}, at);
   for (Object[] n : due) {
    if (exec(c, "UPDATE lab_critical_notifications SET status='ESCALATED', version=version+1, escalated_at=? WHERE notification_id=? AND status='OPEN' AND version=?", at, n[0], n[1]) != 1) continue;
    k.outbox(c, a, "lab_critical", (UUID) n[0], ((Integer) n[1]) + 1, "lab.critical.escalated", command, Map.of("notificationId", n[0].toString(), "resultId", n[3].toString(), "escalateToRoleCode", (String) n[2]));
   }
   UUID id = UUID.nameUUIDFromBytes(("sweep|" + command).getBytes(java.nio.charset.StandardCharsets.UTF_8));
   k.audit(c, a, ref, command, "lab.critical.sweep", "lab_critical", id, id, d);
   return new Result(id, false);
  });
 }

 /** Closes a notification as ACKNOWLEDGED_BY_TIMEOUT. Refused unless a timer was pinned (configured) at creation and its due time has elapsed. Not a clinical acknowledgement. */
 public Result markAcknowledgedByTimeout(TrustedAccessContext a, UUID command, UUID notificationId, Instant now) {
  String ref = k.guard(a, "lab:critical_sweep");
  String d = digest("lab.critical.timeout", notificationId.toString());
  Instant at = now.truncatedTo(ChronoUnit.MICROS);
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.critical.timeout", d);
   if (done != null) return new Result(done, true);
   Object[] n = one(c, "SELECT status, version, due_at FROM lab_critical_notifications WHERE notification_id = ?", r -> new Object[]{r.getString(1), r.getInt(2), r.getTimestamp(3)}, notificationId);
   if (n == null) throw new Refused("not_found");
   if (!Set.of("OPEN", "ESCALATED").contains(n[0])) throw new Refused("notification_closed");
   if (n[2] == null) throw new Refused("timer_not_configured");
   if (at.isBefore(((java.sql.Timestamp) n[2]).toInstant())) throw new Refused("timer_not_elapsed");
   if (exec(c, "UPDATE lab_critical_notifications SET status='ACKNOWLEDGED_BY_TIMEOUT', version=version+1, acknowledged_at=? WHERE notification_id=? AND status IN ('OPEN','ESCALATED') AND version=?", at, notificationId, n[1]) != 1) throw new Refused("notification_closed");
   k.outbox(c, a, "lab_critical", notificationId, ((Integer) n[1]) + 1, "lab.critical.timed_out", command, Map.of("notificationId", notificationId.toString()));
   k.audit(c, a, ref, command, "lab.critical.timeout", "lab_critical", notificationId, notificationId, d);
   return new Result(notificationId, false);
  });
 }

 /** Open and escalated notifications first (S08), oldest first; closed ones stay readable by id. */
 public List<Map<String, Object>> list(TrustedAccessContext a, boolean openOnly) {
  k.guard(a, "lab:read");
  return k.tx(c -> query(c, "SELECT n.notification_id,n.result_id,n.order_id,n.patient_id,n.recipient_id,n.interpretation,n.status,n.version,n.created_at,n.due_at,n.escalate_to_role_code,n.escalated_at,n.acknowledged_by,n.acknowledged_at,n.read_back_confirmed,"
    + "(SELECT count(*) FROM lab_critical_attempts t WHERE t.notification_id = n.notification_id) FROM lab_critical_notifications n "
    + (openOnly ? "WHERE n.status IN ('OPEN','ESCALATED') " : "") + "ORDER BY n.created_at, n.notification_id LIMIT 200",
    LabRows.map("notificationId", "resultId", "orderId", "patientId", "recipientId", "interpretation", "status", "version", "createdAt", "dueAt", "escalateToRoleCode", "escalatedAt", "acknowledgedBy", "acknowledgedAt", "readBackConfirmed", "attempts")));
 }
}
