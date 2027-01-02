package org.medicuria.laboratory;

import static org.medicuria.laboratory.LabKernel.*;

import java.math.BigDecimal;
import java.sql.Connection;
import java.sql.Date;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Tests sent to outside laboratories (V620, drawing 6-laboratory.html "Sent out tests").
 * <ul>
 * <li>Outside laboratory register (hospital reference data): proposed by one person ({@code lab:config_propose}), approved by a different person
 * ({@code lab:config_review}; the database refuses self-approval), retired by status only ({@code lab:config_review}); never deleted.</li>
 * <li>Send-out of a test on an existing laboratory order to an ACTIVE outside laboratory ({@code lab:specimen}): TO_SEND, then handed to the
 * courier (SENT, {@code lab:specimen}), then the outside result as written on their report (RESULT_RECEIVED, {@code lab:result_enter}), then
 * reviewed and attached (REVIEWED, {@code lab:verify}); cancellable before a result arrives ({@code lab:specimen}).</li>
 * </ul>
 * Every step is an append-only event, written with its audit row and outbox event in the same transaction; a repeated command id replays.
 */
public final class LabSendoutService {
 public static final Set<String> REASONS = Set.of("NOT_DONE_ON_SITE", "ANALYZER_OUT_OF_SERVICE", "CONFIRMATION", "DOCTOR_ASKED");
 public static final Set<String> TEMPERATURES = Set.of("COLD_2_8", "ROOM", "FROZEN");
 private final LabKernel k;

 public LabSendoutService(LabKernel k) { this.k = Objects.requireNonNull(k); }

 static String text(String v, int max) {
  if (v == null || v.isBlank() || v.strip().length() > max) throw new Refused("invalid_sendout");
  return v.strip();
 }
 static String optText(String v, int max) {
  if (v == null || v.isBlank()) return null;
  if (v.strip().length() > max) throw new Refused("invalid_sendout");
  return v.strip();
 }
 static Date optDate(String v) {
  if (v == null || v.isBlank()) return null;
  try { return Date.valueOf(LocalDate.parse(v.strip())); } catch (DateTimeParseException e) { throw new Refused("invalid_sendout"); }
 }
 static BigDecimal optPrice(String v) {
  if (v == null || v.isBlank()) return null;
  try {
   BigDecimal p = new BigDecimal(v.strip());
   if (p.signum() < 0 || p.scale() > 2 || p.precision() - p.scale() > 12) throw new Refused("invalid_sendout");
   return p;
  } catch (NumberFormatException e) { throw new Refused("invalid_sendout"); }
 }
 static String telephone(String v) {
  String t = optText(v, 40);
  if (t != null && !t.matches("^[0-9+() .\\-]{3,40}$")) throw new Refused("invalid_sendout");
  return t;
 }

 // ------------------------------------------------------------------ outside laboratories
 public Result proposeLab(TrustedAccessContext a, UUID command, String name, String testsDone, String phone, Instant now) {
  String ref = k.guard(a, "lab:config_propose");
  String n = text(name, 200), td = optText(testsDone, 500), tel = telephone(phone);
  String d = digest("lab.outside_lab.propose", n, String.valueOf(td), String.valueOf(tel));
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.outside_lab.propose", d);
   if (done != null) return new Result(done, true);
   UUID id = UUID.randomUUID();
   exec(c, "INSERT INTO lab_outside_laboratories (tenant_id,facility_id,outside_lab_id,command_id,name,tests_done,telephone,status,version,proposed_by,proposed_at) VALUES (?,?,?,?,?,?,?,'PROPOSED',1,?,?)",
    a.tenantId(), a.facilityId(), id, command, n, td, tel, a.actorId(), now);
   k.outbox(c, a, "lab_outside_laboratory", id, 1, "lab.outside_lab.proposed", command, Map.of("outsideLabId", id.toString()));
   k.audit(c, a, ref, command, "lab.outside_lab.propose", "lab_outside_laboratory", id, id, d);
   return new Result(id, false);
  });
 }

 /** Approves or retires an outside laboratory. Needs lab:config_review. */
 private Result labStatus(TrustedAccessContext a, UUID command, UUID labId, boolean approve, Instant now) {
  String ref = k.guard(a, "lab:config_review");
  String op = approve ? "lab.outside_lab.approve" : "lab.outside_lab.retire";
  String d = digest(op, labId.toString());
  return k.tx(c -> {
   UUID done = k.replay(c, command, op, d);
   if (done != null) return new Result(done, true);
   Object[] row = one(c, "SELECT status, proposed_by, version FROM lab_outside_laboratories WHERE outside_lab_id = ? FOR UPDATE",
    r -> new Object[]{r.getString(1), r.getObject(2), r.getInt(3)}, labId);
   if (row == null) throw new Refused("not_found");
   String status = (String) row[0];
   int version = (Integer) row[2];
   if (approve) {
    if (!"PROPOSED".equals(status)) throw new Refused("config_not_proposed");
    // lab.outsideLabSecondPerson: another person approves unless the hospital switched it off; the database stamps and checks the same value.
    if (a.actorId().equals(row[1]) && LabSettingsService.outsideLabSecondPerson(c)) throw new Refused("self_review_refused");
    exec(c, "UPDATE lab_outside_laboratories SET status='ACTIVE', approved_by=?, approved_at=?, version=version+1 WHERE outside_lab_id=?", a.actorId(), now, labId);
   } else {
    if ("INACTIVE".equals(status)) throw new Refused("config_not_active");
    exec(c, "UPDATE lab_outside_laboratories SET status='INACTIVE', version=version+1 WHERE outside_lab_id=?", labId);
   }
   k.outbox(c, a, "lab_outside_laboratory", labId, version + 1L, approve ? "lab.outside_lab.approved" : "lab.outside_lab.retired", command, Map.of("outsideLabId", labId.toString()));
   k.audit(c, a, ref, command, op, "lab_outside_laboratory", labId, labId, d);
   return new Result(labId, false);
  });
 }
 public Result approveLab(TrustedAccessContext a, UUID command, UUID labId, Instant now) { return labStatus(a, command, labId, true, now); }
 public Result retireLab(TrustedAccessContext a, UUID command, UUID labId, Instant now) { return labStatus(a, command, labId, false, now); }

 public List<Map<String, Object>> labs(TrustedAccessContext a) {
  k.guard(a, "lab:read");
  return k.tx(c -> query(c, "SELECT outside_lab_id, name, tests_done, telephone, status, proposed_by, proposed_at, approved_by, approved_at FROM lab_outside_laboratories ORDER BY (status='INACTIVE'), name LIMIT 500",
   LabRows.map("outsideLabId", "name", "testsDone", "telephone", "status", "proposedBy", "proposedAt", "approvedBy", "approvedAt")));
 }

 // ------------------------------------------------------------------ send-outs
 public Result create(TrustedAccessContext a, UUID command, UUID orderId, String test, UUID labId, String reason, String dueOn, String price, Instant now) {
  return create(a, command, orderId, test, null, labId, reason, dueOn, price, now);
 }
 /** {@code testCode}: the ordered test that goes out (V1510); its reviewed answer then stands for that test. Null when the words name no single test. */
 public Result create(TrustedAccessContext a, UUID command, UUID orderId, String test, String testCode, UUID labId, String reason, String dueOn, String price, Instant now) {
  String ref = k.guard(a, "lab:specimen");
  String t = text(test, 200);
  if (reason == null || !REASONS.contains(reason)) throw new Refused("invalid_sendout");
  Date due = optDate(dueOn);
  BigDecimal p = optPrice(price);
  String d = digest("lab.sendout.create", orderId.toString(), t, labId.toString(), reason, String.valueOf(dueOn), String.valueOf(p) + (testCode == null ? "" : "|" + testCode));
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.sendout.create", d);
   if (done != null) return new Result(done, true);
   Object[] order = one(c, "SELECT patient_id, status FROM lab_orders WHERE order_id = ?", r -> new Object[]{r.getObject(1), r.getString(2)}, orderId);
   if (order == null) throw new Refused("not_found");
   if ("CANCELLED".equals(order[1])) throw new Refused("order_state");
   if (testCode != null && one(c, "SELECT 1 FROM lab_order_items WHERE order_id = ? AND test_code = ?", r -> 1, orderId, testCode) == null) throw new Refused("test_not_ordered");
   String labState = one(c, "SELECT status FROM lab_outside_laboratories WHERE outside_lab_id = ?", r -> r.getString(1), labId);
   if (labState == null) throw new Refused("not_found");
   if (!"ACTIVE".equals(labState)) throw new Refused("outside_lab_not_active");
   UUID id = UUID.randomUUID();
   exec(c, "INSERT INTO lab_sendouts (tenant_id,facility_id,sendout_id,command_id,order_id,patient_id,test_text,test_code,outside_lab_id,reason_code,result_due_on,quoted_price,status,version,requested_by,requested_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'TO_SEND',1,?,?)",
    a.tenantId(), a.facilityId(), id, command, orderId, order[0], t, testCode, labId, reason, due, p, a.actorId(), now);
   k.outbox(c, a, "lab_sendout", id, 1, "lab.sendout.requested", command, Map.of("sendoutId", id.toString(), "orderId", orderId.toString(), "outsideLabId", labId.toString()));
   k.audit(c, a, ref, command, "lab.sendout.create", "lab_sendout", id, id, d);
   return new Result(id, false);
  });
 }

 /** One step: checks the current status, appends the event, moves the status one version and writes outbox + audit. */
 private Result step(TrustedAccessContext a, UUID command, UUID sendoutId, String capability, String op, String kind, Set<String> from, String to,
                     String eventType, Object[] fields, String d, Instant now) {
  // Accepting or returning the outside answer is a validating step: the right, or a job the hospital picked (lab.validatorJobs).
  boolean validating = "lab:verify".equals(capability);
  String ref = validating ? LabSettingsService.guardValidator(k, a, capability) : k.guard(a, capability);
  return k.tx(c -> {
   if (validating) LabSettingsService.requireValidator(c, a, capability);
   UUID done = k.replay(c, command, op, d);
   if (done != null) return new Result(done, true);
   Object[] row = one(c, "SELECT status, version, order_id FROM lab_sendouts WHERE sendout_id = ? FOR UPDATE", r -> new Object[]{r.getString(1), r.getInt(2), r.getObject(3, UUID.class)}, sendoutId);
   if (row == null) throw new Refused("not_found");
   if (!from.contains((String) row[0])) throw new Refused("sendout_state");
   // V1695: another person than the one who typed the outside answer attaches it, unless the hospital lets one person do both (lab.ownResultValidationAllowed). The database checks it too.
   if ("REVIEWED".equals(kind) && !LabSettingsService.ownResultValidation(c) && a.actorId().equals(one(c,
     "SELECT performed_by FROM lab_sendout_events WHERE sendout_id = ? AND event_kind = 'RESULT_RECEIVED' ORDER BY performed_at DESC, event_id DESC LIMIT 1", r -> r.getObject(1, UUID.class), sendoutId)))
    throw new Refused("separation_of_duties");
   UUID id = UUID.randomUUID();
   // Attaching an outside result to the record is a validation: lab.resultReleaseRoles and lab.validatorJobs apply to it as well (V1178, V1644).
   var as = "REVIEWED".equals(kind) ? LabSettingsService.requireRelease(c, a)
    : new LabSettingsService.Release(supervisor(a), validating ? LabSettingsService.pickedJob(a, LabSettingsService.validatorJobs(c)) : null);
   exec(c, "INSERT INTO lab_sendout_events (tenant_id,facility_id,event_id,command_id,sendout_id,event_kind,courier_name,transport_temperature,container_count,result_text,their_report_no,report_matches,note,performed_by,performed_at,as_supervisor,report_document_id,validator_job) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(), a.facilityId(), id, command, sendoutId, kind, fields[0], fields[1], fields[2], fields[3], fields[4], fields[5], fields[6], a.actorId(), now, as.supervisor(), fields.length > 7 ? fields[7] : null, as.job());
   exec(c, "UPDATE lab_sendouts SET status=?, version=version+1 WHERE sendout_id=?", to, sendoutId);
   k.outbox(c, a, "lab_sendout", sendoutId, (Integer) row[1] + 1L, eventType, command, Map.of("sendoutId", sendoutId.toString(), "eventId", id.toString()));
   // A reviewed outside result is part of the order (LabOrderService.orderDetail, outsideResults); the ordering doctor is told of it.
   if ("REVIEWED".equals(kind)) {
    closeTest(c, a, command, (UUID) row[2], sendoutId, now);
    UUID doctor = one(c, "SELECT ordering_clinician_id FROM lab_orders WHERE order_id = ?", r -> r.getObject(1, UUID.class), row[2]);
    k.outbox(c, a, "lab_notice", UUID.randomUUID(), 1, "lab.notice.outside_result", command, Map.of("orderId", row[2].toString(), "sendoutId", sendoutId.toString(), "recipientId", doctor.toString()));
    LabFollowers.also(c, k, a, (UUID) row[2], "lab.notice.outside_result", command, Map.of("orderId", row[2].toString(), "sendoutId", sendoutId.toString()));
   }
   k.audit(c, a, ref, command, op, "lab_sendout", sendoutId, id, d);
   return new Result(id, false);
  });
 }

 /**
  * The accepted outside answer stands for its test (V1510), so the rest of the order is not held by it. An answer that only confirms our own value closes nothing.
  * A send-out from before the test was recorded is matched by its words, or by the only test of the order; without a match the order waits as before.
  */
 private void closeTest(Connection c, TrustedAccessContext a, UUID command, UUID orderId, UUID sendoutId, Instant now) throws java.sql.SQLException {
  LabOrderService.lockPanel(c, a, orderId);
  int closed = exec(c, "INSERT INTO lab_test_closures (tenant_id,facility_id,order_id,test_code,command_id,closure_kind,sendout_id,closed_by,closed_at) "
    + "SELECT s.tenant_id, s.facility_id, s.order_id, i.test_code, ?::uuid, 'OUTSIDE_RESULT', s.sendout_id, ?::uuid, ?::timestamptz FROM lab_sendouts s JOIN lab_orders o ON o.tenant_id=s.tenant_id AND o.facility_id=s.facility_id AND o.order_id=s.order_id "
    + "JOIN lab_order_items i ON i.tenant_id=s.tenant_id AND i.facility_id=s.facility_id AND i.order_id=s.order_id "
    + "JOIN lab_config_versions v ON v.tenant_id=i.tenant_id AND v.facility_id=i.facility_id AND v.config_id=i.test_config_id "
    + "WHERE s.sendout_id = ? AND s.reason_code <> 'CONFIRMATION' AND o.status NOT IN ('REQUESTED','CANCELLED','VERIFIED') AND i.test_code = COALESCE(s.test_code, "
    + "(SELECT min(m.test_code) FROM lab_order_items m JOIN lab_config_versions w ON w.tenant_id=m.tenant_id AND w.facility_id=m.facility_id AND w.config_id=m.test_config_id "
    + "WHERE m.tenant_id=s.tenant_id AND m.facility_id=s.facility_id AND m.order_id=s.order_id AND (lower(s.test_text) IN (lower(m.test_code), lower(w.display)) "
    + "OR (SELECT count(*) FROM lab_order_items n WHERE n.tenant_id=s.tenant_id AND n.facility_id=s.facility_id AND n.order_id=s.order_id) = 1) HAVING count(*) = 1)) "
    + "AND NOT EXISTS (SELECT 1 FROM lab_test_closures x WHERE x.tenant_id=i.tenant_id AND x.facility_id=i.facility_id AND x.order_id=i.order_id AND x.test_code=i.test_code)",
   command, a.actorId(), now, sendoutId);
  if (closed > 0) LabOrderService.recompute(c, k, a, orderId, command, now);
 }

 /** The sample leaves for the outside laboratory. Needs lab:specimen. */
 public Result dispatch(TrustedAccessContext a, UUID command, UUID sendoutId, String courier, String temperature, Integer containers, Instant now) {
  String who = text(courier, 120);
  if (temperature == null || !TEMPERATURES.contains(temperature)) throw new Refused("invalid_sendout");
  if (containers != null && (containers < 1 || containers > 99)) throw new Refused("invalid_sendout");
  String d = digest("lab.sendout.dispatch", sendoutId.toString(), who, temperature, String.valueOf(containers));
  return step(a, command, sendoutId, "lab:specimen", "lab.sendout.dispatch", "DISPATCHED", Set.of("TO_SEND"), "SENT", "lab.sendout.dispatched",
   new Object[]{who, temperature, containers, null, null, null, null}, d, now);
 }

 public Result recordResult(TrustedAccessContext a, UUID command, UUID sendoutId, String result, String theirReportNo, Instant now) {
  return recordResult(a, command, sendoutId, result, theirReportNo, null, now);
 }
 /** {@code reportDocument}: the id of the scan of their report in the hospital's document store (V1178), null when none was attached. The file never passes here. */
 public Result recordResult(TrustedAccessContext a, UUID command, UUID sendoutId, String result, String theirReportNo, UUID reportDocument, Instant now) {
  String res = text(result, 2000), no = optText(theirReportNo, 80);
  String d = digest("lab.sendout.result", sendoutId.toString(), res, String.valueOf(no) + (reportDocument == null ? "" : "|" + reportDocument));
  return step(a, command, sendoutId, "lab:result_enter", "lab.sendout.result", "RESULT_RECEIVED", Set.of("SENT"), "RESULT_RECEIVED", "lab.sendout.result_received",
   new Object[]{null, null, null, res, no, null, null, reportDocument}, d, now);
 }

 /** Accepts the outside answer for this patient and test. Needs lab:verify. An answer that does not match is refused here: it is sent back with returnAnswer. */
 public Result review(TrustedAccessContext a, UUID command, UUID sendoutId, boolean matches, String comment, Instant now) {
  if (!matches) throw new Refused("report_mismatch");
  String note = optText(comment, 500);
  String d = digest("lab.sendout.review", sendoutId.toString(), String.valueOf(note));
  return step(a, command, sendoutId, "lab:verify", "lab.sendout.review", "REVIEWED", Set.of("RESULT_RECEIVED"), "REVIEWED", "lab.sendout.reviewed",
   new Object[]{null, null, null, null, null, Boolean.TRUE, note}, d, now);
 }

 /**
  * "Return, does not match": the outside answer is not for this patient or test. The send-out goes back to "Sent" so that the right answer can be recorded; the
  * refused answer and the note stay in its history and never reach the order.
  */
 public Result returnAnswer(TrustedAccessContext a, UUID command, UUID sendoutId, String note, Instant now) {
  String why = text(note, 500);
  String d = digest("lab.sendout.return", sendoutId.toString(), why);
  return step(a, command, sendoutId, "lab:verify", "lab.sendout.return", "MISMATCH", Set.of("RESULT_RECEIVED"), "SENT", "lab.sendout.returned",
   new Object[]{null, null, null, null, null, Boolean.FALSE, why}, d, now);
 }

 public Result cancel(TrustedAccessContext a, UUID command, UUID sendoutId, String reason, Instant now) {
  String why = text(reason, 500);
  String d = digest("lab.sendout.cancel", sendoutId.toString(), why);
  return step(a, command, sendoutId, "lab:specimen", "lab.sendout.cancel", "CANCELLED", Set.of("TO_SEND", "SENT"), "CANCELLED", "lab.sendout.cancelled",
   new Object[]{null, null, null, null, null, null, why}, d, now);
 }

 /** Send-outs, those still to finish first and then the newest, so that an old one without its answer never falls off the list; each with its laboratory name and its events in order (the outside result included once recorded). */
 public List<Map<String, Object>> list(TrustedAccessContext a) {
  k.guard(a, "lab:read");
  return k.tx(c -> {
   List<Map<String, Object>> rows = query(c,
    "SELECT s.sendout_id, s.sendout_no, s.order_id, s.patient_id, s.test_text, s.outside_lab_id, l.name, s.reason_code, s.result_due_on, s.quoted_price, s.status, s.requested_by, s.requested_at " +
    "FROM lab_sendouts s JOIN lab_outside_laboratories l ON l.outside_lab_id = s.outside_lab_id ORDER BY (s.status IN ('REVIEWED','CANCELLED')), s.requested_at DESC, s.sendout_no DESC LIMIT 300",
    LabRows.map("sendoutId", "sendoutNo", "orderId", "patientId", "testText", "outsideLabId", "outsideLabName", "reasonCode", "resultDueOn", "quotedPrice", "status", "requestedBy", "requestedAt"));
   for (var row : rows) {
    row.put("events", query(c, "SELECT event_id, event_kind, courier_name, transport_temperature, container_count, result_text, their_report_no, report_matches, note, performed_by, performed_at, report_document_id " +
     "FROM lab_sendout_events WHERE sendout_id = ? ORDER BY performed_at, event_id",
     LabRows.map("eventId", "eventKind", "courierName", "transportTemperature", "containerCount", "resultText", "theirReportNo", "reportMatches", "note", "performedBy", "performedAt", "reportDocumentId"),
     UUID.fromString(String.valueOf(row.get("sendoutId")))));
   }
   return rows;
  });
 }
}
