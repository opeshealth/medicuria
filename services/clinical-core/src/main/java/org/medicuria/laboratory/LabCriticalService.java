package org.medicuria.laboratory;

import static org.medicuria.laboratory.LabKernel.*;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.medicuria.facility.api.PractitionerReads;
import org.medicuria.security.TrustedAccessContext;

/**
 * M11 slice 4: critical-result acknowledgement (hazard H05, missed critical result). Delivery, retry and the unconfirmed / escalation sweeps belong to M37; this
 * class writes the notification, the manual communication log and the outbox events M37 consumes ({@code lab.critical.*}). Publishing an event is NOT
 * acceptance: only a recorded human acknowledgement closes a notification as ACKNOWLEDGED.
 *
 * H05 DESIGN DECISION: a critical result never leaves the unacknowledged set by the passage of time. A timer can only record an escalation (escalated_at and the
 * outbox event lab.critical.escalated); the status stays OPEN until a human acknowledges. There is no timeout-close status.
 *
 * The alert is written when the critical value is ENTERED (V1246) and says "not yet validated" until the value is validated. That state, and a later correction or
 * return of the value, is read from the result itself, so one value has one alert for its whole life.
 *
 * Escalation timing is the hospital setting lab.criticalEscalationMinutes, then the doctors on duty. An ESCALATION_TIMER approved earlier gives the minutes only until
 * the hospital sets that value itself (V1550), and still names who is told. It is COPIED into the notification when it is written. A timer only records escalated_at and the outbox event.
 * Acknowledgement is by the addressed recipient, by a clinician who has the patient in care, or by any holder of lab:critical_ack once the escalation has been
 * recorded. Each one signs in their own name, and the read-back confirmation is always needed.
 *
 * Told by telephone (V1167, drawing "Tell the doctor: critical result"): laboratory staff with lab:critical_call record the calls and, when the clinician
 * read the result back on the telephone, the acknowledgement. The row then names the clinician told and the recorder, two different people except on a paper request (below), and rests on
 * a recorded REACHED call. Before the escalation the requesting doctor or another registered clinician counts as told. The setting lab.criticalPhoneAcknowledgement can switch it off.
 *
 * A paper request (V1250): its doctor has no account, so the call is kept against the person who entered the request. That person may record it alone,
 * unless the hospital asks for a second person (lab.paperRequestCallSecondPerson, V1252, off by default). The call and the request both name them.
 */
public final class LabCriticalService {
 private final LabKernel k;

 public LabCriticalService(LabKernel k) { this.k = Objects.requireNonNull(k); }

 /** The escalation receiver while the laboratory has no timer of its own: LabNotificationRelay sends it to the hospital's doctors on duty (m37.doctorOnDutyRole). */
 static final String ON_DUTY = "DOCTOR_ON_DUTY";
 /** Called inside the transaction that enters a CRITICAL_* value (or validates one entered before V1246). The recipient is the ordering clinician of the order. */
 static void create(Connection c, LabKernel k, TrustedAccessContext a, UUID resultId, UUID orderId, UUID patientId, String interpretation, UUID correlation, Instant at, boolean validated) throws SQLException {
  create(c, k, a, resultId, orderId, patientId, interpretation, correlation, at, validated, null);
 }
 /** {@code markReason}: why a person marked the result critical (MARKED only, V1356); null for a value outside a critical limit. */
 private static void create(Connection c, LabKernel k, TrustedAccessContext a, UUID resultId, UUID orderId, UUID patientId, String interpretation, UUID correlation, Instant at, boolean validated, String markReason) throws SQLException {
  UUID recipient = one(c, "SELECT ordering_clinician_id FROM lab_orders WHERE order_id = ?", r -> r.getObject(1, UUID.class), orderId);
  UUID id = UUID.randomUUID();
  Instant created = at.truncatedTo(ChronoUnit.MICROS);
  LabSettingsService.Escalation esc = LabSettingsService.escalation(c);
  int secs = esc.seconds();
  exec(c, "INSERT INTO lab_critical_notifications (tenant_id,facility_id,notification_id,result_id,order_id,patient_id,recipient_id,interpretation,status,created_at,timer_config_id,timer_seconds,escalate_to_role_code,due_at,marked_by,mark_reason) VALUES (?,?,?,?,?,?,?,?,'OPEN',?,?,?,?,?,?,?)",
   a.tenantId(), a.facilityId(), id, resultId, orderId, patientId, recipient, interpretation, created, esc.timerId(), secs, esc.roleCode(), created.plusSeconds(secs), markReason == null ? null : a.actorId(), markReason);
  k.outbox(c, a, "lab_critical", id, 1, "lab.critical.created", correlation, Map.of("notificationId", id.toString(), "resultId", resultId.toString(), "orderId", orderId.toString(),
   "patientId", patientId.toString(), "recipientId", recipient.toString(), "interpretation", interpretation, "validated", String.valueOf(validated)));
  LabFollowers.critical(c, k, a, id, orderId, patientId, validated, correlation);
 }

 static final String MARKED = "CRITICAL_MARKED";
 /**
  * Laboratory staff mark a result critical themselves: a result in words (a positive culture, a malaria film) or a value without a limit is never
  * compared, so nothing else would raise the alert. Whoever enters or validates results may; the doctor is told at once, as for any critical value.
  */
 public Result mark(TrustedAccessContext a, UUID command, UUID resultId, String reason, Instant now) {
  String ref = a.capabilities().contains("lab:verify") ? k.guard(a, "lab:verify") : k.guard(a, "lab:result_enter");
  String why = reason == null ? "" : reason.strip();
  if (why.length() < 2 || why.length() > 300) throw new Refused("invalid_note");
  String d = digest("lab.critical.mark", resultId.toString(), why);
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.critical.mark", d);
   if (done != null) return new Result(done, true);
   UUID orderId = one(c, "SELECT order_id FROM lab_results WHERE result_id = ?", r -> r.getObject(1, UUID.class), resultId);
   if (orderId == null) throw new Refused("not_found");
   // the panel first, then the result, as in verify: a validation or a correction at the same moment waits
   LabOrderService.lockPanel(c, a, orderId);
   Object[] r = one(c, "SELECT status, patient_id, value_kind FROM lab_results WHERE result_id = ?", x -> new Object[]{x.getString(1), x.getObject(2, UUID.class), x.getString(3)}, resultId);
   if (r == null) throw new Refused("not_found");
   k.checkPatient(c, a, (UUID) r[1]);
   if (!Set.of("ENTERED", "VERIFIED").contains(r[0]) || "NOT_PERFORMED".equals(r[2])) throw new Refused("result_state");
   if (LabResultService.alerted(c, resultId)) throw new Refused("already_decided");
   create(c, k, a, resultId, orderId, (UUID) r[1], MARKED, command, now, "VERIFIED".equals(r[0]), why);
   k.audit(c, a, ref, command, "lab.critical.mark", "lab_result", resultId, resultId, d);
   return new Result(resultId, false);
  });
 }

 /**
  * Who may see and act on an alert: its recipient always (also after the patient left the care list), staff of the patient, facility-wide laboratory staff, and
  * after the recorded escalation every holder of lab:critical_ack. A patient merged since does not close it. Hazard H05: an alert must not disappear.
  */
 private static boolean visible(TrustedAccessContext a, UUID patient, UUID recipient, boolean escalated) {
  return a.actorId().equals(recipient) || inScope(a, patient) || (escalated && a.capabilities().contains("lab:critical_ack"));
 }

 /** The patient is on this person's own care list. Facility-wide laboratory rights are not care: the laboratory records a call instead. */
 private static boolean inCare(TrustedAccessContext a, UUID patient) { return a.permittedPatientIds().contains(patient); }

 /** Manual communication attempt (call, page, in person) by laboratory staff; append-only. */
 public Result recordAttempt(TrustedAccessContext a, UUID command, UUID notificationId, String methodCode, String outcomeCode, Instant now) {
  return recordAttempt(a, command, notificationId, methodCode, outcomeCode, null, now);
 }
 /** A call that reached someone names the clinician who received the result (AC-05); any other outcome names nobody. */
 public Result recordAttempt(TrustedAccessContext a, UUID command, UUID notificationId, String methodCode, String outcomeCode, UUID reachedStaffId, Instant now) {
  String ref = a.capabilities().contains("lab:critical_call") ? k.guard(a, "lab:critical_call") : k.guard(a, "lab:critical_ack");
  if (methodCode == null || !REASON.matcher(methodCode).matches() || outcomeCode == null || !REASON.matcher(outcomeCode).matches()) throw new Refused("invalid_attempt");
  if ("REACHED".equals(outcomeCode) != (reachedStaffId != null)) throw new Refused("receiver_required");
  String d = digest("lab.critical.attempt", notificationId.toString(), methodCode, outcomeCode, String.valueOf(reachedStaffId));
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.critical.attempt", d);
   if (done != null) return new Result(done, true);
   Object[] n = one(c, "SELECT status, patient_id, recipient_id, escalated_at FROM lab_critical_notifications WHERE notification_id = ?", r -> new Object[]{r.getString(1), r.getObject(2, UUID.class), r.getObject(3, UUID.class), r.getTimestamp(4)}, notificationId);
   if (n == null || !visible(a, (UUID) n[1], (UUID) n[2], n[3] != null)) throw new Refused("not_found");
   if (!"OPEN".equals(n[0])) throw new Refused("notification_closed");
   if (a.actorId().equals(reachedStaffId)) requireOwnPaperCall(c, notificationId, reachedStaffId);
   UUID id = insertAttempt(c, a, command, notificationId, methodCode, outcomeCode, reachedStaffId, now);
   k.audit(c, a, ref, command, "lab.critical.attempt", "lab_critical", notificationId, id, d);
   return new Result(id, false);
  });
 }

 /**
  * Nobody records telling themselves. The one exception is the outside doctor of a paper request, who is kept under the person who entered it, while the
  * hospital does not ask for a second person. The database checks the same (V1252).
  */
 private static void requireOwnPaperCall(Connection c, UUID notificationId, UUID person) throws SQLException {
  if (LabSettingsService.paperCallSecondPerson(c) || one(c, "SELECT 1 FROM lab_critical_notifications n JOIN lab_orders o ON o.tenant_id = n.tenant_id AND o.facility_id = n.facility_id AND o.order_id = n.order_id "
    + "WHERE n.notification_id = ? AND n.recipient_id = ? AND o.outside_doctor_name IS NOT NULL", r -> 1, notificationId, person) == null) throw new Refused("separation_of_duties");
 }

 private UUID insertAttempt(Connection c, TrustedAccessContext a, UUID command, UUID notificationId, String methodCode, String outcomeCode, UUID reachedStaffId, Instant at) throws SQLException {
  UUID id = UUID.randomUUID();
  exec(c, "INSERT INTO lab_critical_attempts (tenant_id,facility_id,attempt_id,command_id,notification_id,method_code,outcome_code,attempted_by,attempted_at,reached_staff_id) VALUES (?,?,?,?,?,?,?,?,?,?)",
   a.tenantId(), a.facilityId(), id, command, notificationId, methodCode, outcomeCode, a.actorId(), at, reachedStaffId);
  k.outbox(c, a, "lab_critical", id, 1, "lab.critical.attempted", command, Map.of("notificationId", notificationId.toString()));
  return id;
 }

 /**
  * Acknowledgement recorded by the laboratory after the clinician read the result back on the telephone. With a method the call is recorded in the same
  * transaction as REACHED; without one, an earlier recorded call that reached this clinician is needed. No reachedStaffId = the clinician's own acknowledgement.
  */
 public Result acknowledge(TrustedAccessContext a, UUID command, UUID notificationId, boolean readBackConfirmed, String note, String methodCode, UUID reachedStaffId, Instant now) {
  if (reachedStaffId == null) {
   if (methodCode != null) throw new Refused("receiver_required");
   return acknowledge(a, command, notificationId, readBackConfirmed, note, now);
  }
  String ref = k.guard(a, "lab:critical_call");
  if (!readBackConfirmed) throw new Refused("read_back_required");
  if ((note != null && (note.isBlank() || note.length() > 300)) || (methodCode != null && !REASON.matcher(methodCode).matches())) throw new Refused("invalid_attempt");
  String d = digest("lab.critical.acknowledge", notificationId.toString(), String.valueOf(note), String.valueOf(methodCode), reachedStaffId.toString());
  Instant at = now.truncatedTo(ChronoUnit.MICROS);
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.critical.acknowledge", d);
   if (done != null) return new Result(done, true);
   Object[] n = one(c, "SELECT status, version, recipient_id, escalated_at, patient_id FROM lab_critical_notifications WHERE notification_id = ?", r -> new Object[]{r.getString(1), r.getInt(2), r.getObject(3, UUID.class), r.getTimestamp(4), r.getObject(5, UUID.class)}, notificationId);
   if (n == null || !visible(a, (UUID) n[4], (UUID) n[2], n[3] != null)) throw new Refused("not_found");
   if (!"OPEN".equals(n[0])) throw new Refused("notification_closed");
   if (!LabSettingsService.current(c).phoneAcknowledgement()) throw new Refused("phone_ack_off");
   if (a.actorId().equals(reachedStaffId)) requireOwnPaperCall(c, notificationId, reachedStaffId);
   // Another clinician than the one who ordered counts as told when they are in the staff register (the database checks the same).
   if (n[3] == null && !reachedStaffId.equals(n[2]) && !PractitionerReads.registered(c, reachedStaffId)) throw new Refused("not_recipient");
   if (methodCode != null) insertAttempt(c, a, command, notificationId, methodCode, "REACHED", reachedStaffId, at);
   else if (one(c, "SELECT 1 FROM lab_critical_attempts WHERE notification_id = ? AND outcome_code = 'REACHED' AND reached_staff_id = ? LIMIT 1", r -> 1, notificationId, reachedStaffId) == null) throw new Refused("receiver_required");
   if (exec(c, "UPDATE lab_critical_notifications SET status='ACKNOWLEDGED', version=version+1, acknowledged_by=?, acknowledged_at=?, read_back_confirmed=true, ack_note=?, ack_channel='PHONE_READ_BACK', told_staff_id=? WHERE notification_id=? AND status='OPEN' AND version=?",
     a.actorId(), at, note, reachedStaffId, notificationId, n[1]) != 1) throw new Refused("notification_closed");
   k.outbox(c, a, "lab_critical", notificationId, ((Integer) n[1]) + 1, "lab.critical.acknowledged", command, Map.of("notificationId", notificationId.toString()));
   k.audit(c, a, ref, command, "lab.critical.acknowledge", "lab_critical", notificationId, notificationId, d);
   return new Result(notificationId, false);
  });
 }

 /** The clinical acknowledgement in the person's own name. Needs the read-back confirmation; until the escalation it is for the recipient and for a clinician with the patient in care. */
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
   boolean care = inCare(a, (UUID) n[4]);
   if (!a.actorId().equals(n[2]) && n[3] == null && !care) throw new Refused("not_recipient");
   if (exec(c, "UPDATE lab_critical_notifications SET status='ACKNOWLEDGED', version=version+1, acknowledged_by=?, acknowledged_at=?, read_back_confirmed=true, ack_note=?, ack_channel=? WHERE notification_id=? AND status='OPEN' AND version=?",
     a.actorId(), at, note, a.actorId().equals(n[2]) ? "RECIPIENT" : n[3] != null ? "ESCALATED" : "CARE_TEAM", notificationId, n[1]) != 1) throw new Refused("notification_closed");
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

 /**
  * Open and escalated notifications first (S08); the open list is oldest first, the full list newest first. Each row carries its calls (attemptLog, oldest first) and
  * what this reader may record, so the page offers only a button the service will accept: canRecordCall, canRecordPhoneAcknowledgement, canAcknowledge, callNeedsColleague.
  */
 public List<Map<String, Object>> list(TrustedAccessContext a, boolean openOnly) { return list(a, openOnly, null); }
 /** Every notification of one order, for its report: a busy hospital's other alerts never push it off the list. */
 public List<Map<String, Object>> ofOrder(TrustedAccessContext a, UUID orderId) { return list(a, false, orderId); }
 private List<Map<String, Object>> list(TrustedAccessContext a, boolean openOnly, UUID orderId) {
  k.guard(a, "lab:read");
  return k.tx(c -> {
   // Open alerts beyond the limit: the longest waiting and the newest take turns, so neither the most overdue nor the one just called falls off. Shown oldest first.
   String from = openOnly ? "SELECT * FROM (" : "", rank = openOnly
     ? "LEAST(row_number() OVER (ORDER BY coalesce(n.due_at, n.created_at), n.notification_id), row_number() OVER (ORDER BY n.created_at DESC, n.notification_id))"
     : "(n.status = 'OPEN') DESC, n.created_at DESC";
   List<Map<String, Object>> rows = query(c, from + "SELECT n.notification_id,n.result_id,n.order_id,n.patient_id,n.recipient_id,n.interpretation,n.status,n.version,n.created_at,n.due_at,n.escalate_to_role_code,n.escalated_at,n.acknowledged_by,n.acknowledged_at,n.read_back_confirmed,"
    + "(SELECT count(*) FROM lab_critical_attempts t WHERE t.notification_id = n.notification_id), r.test_code, r.analyte_code, coalesce(r.value_numeric::text, r.value_text), r.unit, n.ack_channel, n.told_staff_id, "
    + "CASE r.status WHEN 'ENTERED' THEN 'NOT_VALIDATED' WHEN 'VERIFIED' THEN 'VALIDATED' ELSE 'REPLACED' END, r.verified_at, nv.val, nv.unit, nv.kind, o.outside_doctor_name, o.outside_doctor_phone FROM lab_critical_notifications n "
    // A paper request (V1250): the doctor to telephone does not work here, so the row carries the name and number.
    + "LEFT JOIN lab_orders o ON o.tenant_id = n.tenant_id AND o.facility_id = n.facility_id AND o.order_id = n.order_id "
    + "LEFT JOIN lab_results r ON r.tenant_id = n.tenant_id AND r.facility_id = n.facility_id AND r.result_id = n.result_id "
    // The value that took its place, when it was corrected or withdrawn after the alert.
    + "LEFT JOIN LATERAL (SELECT coalesce(x.value_numeric::text, x.value_text) AS val, x.unit, x.value_kind AS kind FROM lab_results x WHERE x.tenant_id = r.tenant_id AND x.facility_id = r.facility_id AND x.order_id = r.order_id "
    + "AND (x.supersedes_id = r.result_id OR x.amends_result_id = r.result_id) AND x.status IN ('ENTERED','VERIFIED') ORDER BY x.entered_at DESC, x.result_id LIMIT 1) nv ON true "
    + "WHERE (? OR "+org.medicuria.registration.api.PatientScopeSql.permitted("n.patient_id",a.permittedPatientIds())+" OR n.recipient_id = ? OR (? AND n.escalated_at IS NOT NULL)) " + (openOnly ? "AND n.status = 'OPEN' " : "") + "AND (?::uuid IS NULL OR n.order_id = ?::uuid) "
    + "ORDER BY " + rank + ", n.notification_id LIMIT 200" + (openOnly ? ") shown ORDER BY created_at, notification_id" : ""),
    LabRows.map("notificationId", "resultId", "orderId", "patientId", "recipientId", "interpretation", "status", "version", "createdAt", "dueAt", "escalateToRoleCode", "escalatedAt", "acknowledgedBy", "acknowledgedAt", "readBackConfirmed", "attempts", "testCode", "analyteCode", "value", "unit", "ackChannel", "toldStaffId", "resultState", "validatedAt", "replacedByValue", "replacedByUnit", "replacedByKind", "outsideDoctorName", "outsideDoctorPhone"),
    facilityWide(a), org.medicuria.registration.api.PatientScopeSql.listed(c,a.permittedPatientIds()), a.actorId(), a.capabilities().contains("lab:critical_ack"), orderId, orderId);
   if (rows.isEmpty()) return rows;
   Map<String, List<Map<String, Object>>> calls = new HashMap<>();
   Object[] ids = rows.stream().map(m -> UUID.fromString((String) m.get("notificationId"))).toArray();
   for (var t : query(c, "SELECT notification_id,method_code,outcome_code,reached_staff_id,attempted_by,attempted_at FROM lab_critical_attempts WHERE notification_id = ANY(?) ORDER BY attempted_at, attempt_id",
     LabRows.map("notificationId", "methodCode", "outcomeCode", "reachedStaffId", "attemptedBy", "attemptedAt"), c.createArrayOf("uuid", ids)))
    calls.computeIfAbsent((String) t.remove("notificationId"), x -> new ArrayList<>()).add(t);
   boolean call = a.capabilities().contains("lab:critical_call"), ack = a.capabilities().contains("lab:critical_ack");
   boolean phone = call && LabSettingsService.current(c).phoneAcknowledgement(), second = LabSettingsService.paperCallSecondPerson(c);
   for (var m : rows) {
    boolean open = "OPEN".equals(m.get("status"));
    m.put("attemptLog", calls.getOrDefault(m.get("notificationId"), List.of()));
    m.put("canRecordCall", open && (call || ack));
    // This reader entered the paper request and the hospital asks another person to record the call to its doctor.
    m.put("callNeedsColleague", second && m.get("outsideDoctorName") != null && a.actorId().toString().equals(m.get("recipientId")));
    m.put("canRecordPhoneAcknowledgement", open && phone);
    m.put("canAcknowledge", open && ack && (a.actorId().toString().equals(m.get("recipientId")) || m.get("escalatedAt") != null || inCare(a, UUID.fromString((String) m.get("patientId")))));
   }
   return rows;
  });
 }
}
