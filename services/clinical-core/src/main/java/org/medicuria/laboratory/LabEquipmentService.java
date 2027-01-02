package org.medicuria.laboratory;

import static org.medicuria.laboratory.LabKernel.*;

import java.sql.Connection;
import java.sql.Date;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * The laboratory's own analyzer registry and equipment log (V512): the hospital registers each analyzer it runs, faults
 * and maintenance are recorded as append-only events, and a fault that makes the machine unusable takes it out of service.
 * A fault also leaves a message for the maintenance role. This is the laboratory's register of its machines; preventive-maintenance planning stays with the maintenance service
 * (M23) - the next-service date recorded here is the laboratory's own note, shown as recorded.
 */
public final class LabEquipmentService {
 private final LabKernel k;

 public LabEquipmentService(LabKernel k) { this.k = Objects.requireNonNull(k); }

 private static String text(String v, int max) {
  if (v == null || v.isBlank() || v.strip().length() > max) throw new Refused("invalid_equipment");
  return v.strip();
 }
 private static String optText(String v, int max) {
  if (v == null || v.isBlank()) return null;
  if (v.strip().length() > max) throw new Refused("invalid_equipment");
  return v.strip();
 }
 private static Date optDate(String v) {
  if (v == null || v.isBlank()) return null;
  try { return Date.valueOf(LocalDate.parse(v.strip())); }
  catch (DateTimeParseException e) { throw new Refused("invalid_equipment"); }
 }

 /** Adds an analyser. Needs lab:config_propose. */
 public Result register(TrustedAccessContext a, UUID command, String code, String display, String location, String nextServiceOn, Instant now) {
  String ref = k.guard(a, "lab:config_propose");
  if (code == null || !CODE.matcher(code).matches()) throw new Refused("invalid_equipment");
  String disp = text(display, 200), loc = optText(location, 200);
  Date next = optDate(nextServiceOn);
  String d = digest("lab.analyzer.register", code, disp, String.valueOf(loc), String.valueOf(nextServiceOn));
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.analyzer.register", d);
   if (done != null) return new Result(done, true);
   UUID id = UUID.randomUUID();
   exec(c, "INSERT INTO lab_analyzers (tenant_id,facility_id,analyzer_id,command_id,analyzer_code,display,location_text,status,qc_failed,next_service_on,version,registered_by,registered_at) VALUES (?,?,?,?,?,? ,?,'ONLINE',false,?,1,?,?)",
    a.tenantId(), a.facilityId(), id, command, code, disp, loc, next, a.actorId(), now);
   k.outbox(c, a, "lab_analyzer", id, 1, "lab.analyzer.registered", command, Map.of("analyzerId", id.toString(), "analyzerCode", code));
   k.audit(c, a, ref, command, "lab.analyzer.register", "lab_analyzer", id, id, d);
   return new Result(id, false);
  });
 }

 /** Registered analyzers with their latest QC outcome and the five latest log events each. */
 public List<Map<String, Object>> list(TrustedAccessContext a) {
  k.guard(a, "lab:read");
  return k.tx(c -> {
   List<Map<String, Object>> rows = query(c,
    "SELECT a.analyzer_id, a.analyzer_code, a.display, a.location_text, a.status, a.qc_failed, a.next_service_on, a.registered_at, " +
    "(SELECT q.outcome FROM lab_qc_runs q WHERE q.analyzer_code = a.analyzer_code ORDER BY q.recorded_at DESC, q.qc_run_id DESC LIMIT 1) AS last_qc_outcome, " +
    "(SELECT q.recorded_at FROM lab_qc_runs q WHERE q.analyzer_code = a.analyzer_code ORDER BY q.recorded_at DESC, q.qc_run_id DESC LIMIT 1) AS last_qc_at, " +
    "(SELECT q.recorded_at FROM lab_qc_runs q WHERE q.analyzer_code = a.analyzer_code AND q.outcome = 'PASSED' ORDER BY q.recorded_at DESC, q.qc_run_id DESC LIMIT 1) AS last_qc_passed_at, " +
    // Which control levels still hold a stopped machine (V1691), with commas between them; null while no control failed.
    "CASE WHEN a.qc_failed THEN lab_qc_failed_levels(a.tenant_id, a.facility_id, a.analyzer_code) END AS failed_control_levels " +
    "FROM lab_analyzers a ORDER BY a.display, a.analyzer_code LIMIT 200",
    LabRows.map("analyzerId", "analyzerCode", "display", "locationText", "status", "qcFailed", "nextServiceOn", "registeredAt", "lastQcOutcome", "lastQcAt", "lastQcPassedAt", "failedControlLevels"));
   for (var row : rows) {
    var events = query(c, "SELECT event_id, event_kind, usable, note, performed_by, performed_at FROM lab_equipment_events WHERE analyzer_id = ? ORDER BY performed_at DESC, event_id DESC LIMIT 5",
     LabRows.map("eventId", "eventKind", "usable", "note", "performedBy", "performedAt"), UUID.fromString(String.valueOf(row.get("analyzerId"))));
    row.put("events", events);
   }
   return rows;
  });
 }

 /** The machine's row was read and locked just before: an update that finds no row means its state was not kept, and the report must not look recorded. */
 private static void move(Connection c, String sql, Object... binds) throws java.sql.SQLException {
  if (exec(c, sql, binds) != 1) throw new Refused("unavailable");
 }
 /** Records a service, fault or return of an analyser. Needs lab:result_enter. After a failed control the machine stays out of use, whatever is recorded here. */
 private Result event(TrustedAccessContext a, UUID command, UUID analyzerId, String kind, Boolean usable, String note,
                      String nextServiceOn, String op, Instant now) {
  String ref = k.guard(a, "lab:result_enter");
  String nt = optText(note, 300);
  Date next = "MAINTENANCE_DONE".equals(kind) ? optDate(nextServiceOn) : null;
  if ("MAINTENANCE_DONE".equals(kind) && nextServiceOn != null && !nextServiceOn.isBlank() && next == null) throw new Refused("invalid_equipment");
  String d = digest(op, analyzerId.toString(), String.valueOf(usable), String.valueOf(nt), String.valueOf(nextServiceOn));
  return k.tx(c -> {
   UUID done = k.replay(c, command, op, d);
   if (done != null) return new Result(done, true);
   Object[] row = one(c, "SELECT qc_failed, analyzer_code FROM lab_analyzers WHERE analyzer_id = ? FOR UPDATE", r -> new Object[]{r.getBoolean(1), r.getString(2)}, analyzerId);
   if (row == null) throw new Refused("not_found");
   boolean qcFailed = (Boolean) row[0];
   UUID id = UUID.randomUUID();
   exec(c, "INSERT INTO lab_equipment_events (tenant_id,facility_id,event_id,command_id,analyzer_id,event_kind,usable,note,performed_by,performed_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(), a.facilityId(), id, command, analyzerId, kind, usable, nt, a.actorId(), now);
   if ("FAULT_REPORTED".equals(kind) && Boolean.FALSE.equals(usable)) {
    move(c, "UPDATE lab_analyzers SET status='OUT_OF_SERVICE', version=version+1 WHERE analyzer_id=?", analyzerId);
   } else if ("RETURNED_TO_SERVICE".equals(kind) && !qcFailed) {
    move(c, "UPDATE lab_analyzers SET status='ONLINE', version=version+1 WHERE analyzer_id=?", analyzerId);
   } else if ("MAINTENANCE_DONE".equals(kind)) {
    if (qcFailed) move(c, "UPDATE lab_analyzers SET next_service_on=coalesce(?, next_service_on), version=version+1 WHERE analyzer_id=?", next, analyzerId);
    else move(c, "UPDATE lab_analyzers SET status='ONLINE', next_service_on=coalesce(?, next_service_on), version=version+1 WHERE analyzer_id=?", next, analyzerId);
   }
   k.outbox(c, a, "lab_equipment_event", id, 1, "lab.equipment.event", command, Map.of("eventId", id.toString(), "analyzerId", analyzerId.toString(), "eventKind", kind));
   // A fault is handed to maintenance as a message to the hospital's maintenance role (LabNotificationRelay to M37). The machine's code only, never the note.
   if ("FAULT_REPORTED".equals(kind))
    k.outbox(c, a, "lab_notice", UUID.randomUUID(), 1, "lab.notice.analyser_fault", command, Map.of("eventId", id.toString(), "analyzerId", analyzerId.toString(), "analyzerCode", (String) row[1], "usable", String.valueOf(!Boolean.FALSE.equals(usable))));
   k.audit(c, a, ref, command, op, "lab_equipment_event", id, id, d);
   return new Result(id, false);
  });
 }

 /** A fault report: what happened, and whether the machine can still be used. An unusable machine leaves service at once. */
 public Result fault(TrustedAccessContext a, UUID command, UUID analyzerId, boolean usable, String note, Instant now) {
  return event(a, command, analyzerId, "FAULT_REPORTED", usable, note, null, "lab.equipment.fault", now);
 }
 /** Maintenance done: records the visit and the next service date; a QC-failed analyzer still needs a passing control. */
 public Result serviceDone(TrustedAccessContext a, UUID command, UUID analyzerId, String note, String nextServiceOn, Instant now) {
  return event(a, command, analyzerId, "MAINTENANCE_DONE", null, note, nextServiceOn, "lab.equipment.service", now);
 }
 /** Return to service after a fault (a QC-failed analyzer is not returned by this: it needs a passing control first). */
 public Result returnToService(TrustedAccessContext a, UUID command, UUID analyzerId, String note, Instant now) {
  return event(a, command, analyzerId, "RETURNED_TO_SERVICE", null, note, null, "lab.equipment.return", now);
 }
}
