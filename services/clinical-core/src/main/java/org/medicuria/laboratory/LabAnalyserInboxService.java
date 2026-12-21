package org.medicuria.laboratory;

import static org.medicuria.laboratory.LabKernel.*;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.time.ZoneId;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.security.TrustedAccessContext;

/**
 * Analyser messages and their connections (drawing 6, Analyser results; table of V1179). A message whose sample number the laboratory knows becomes a waiting
 * result as before (LabResultService.submit). One it does not know is kept here instead of being lost, until a person ties it to a received sample and says how
 * they checked, or closes it with a reason. Nothing is ever matched by guessing: not by patient, not by a similar number, not by time.
 */
public final class LabAnalyserInboxService {
 /** {@code held}: no sample carries this number; the message waits for a person. */
 public record Submitted(Result result, boolean held) {}
 private static final Pattern SOURCE = Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._:\\-]{2,63}$");
 private static final Pattern MESSAGE = Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._:\\-]{0,127}$");
 private static final int ROWS = 500;
 private final LabKernel k;

 public LabAnalyserInboxService(LabKernel k) { this.k = Objects.requireNonNull(k); }

 /** The inbound contract: idempotent per (sourceSystem, sourceMessageId), whether the message became a result or is held. */
 public Submitted submit(TrustedAccessContext a, LabResultService.Submission s, Instant now) {
  String ref = k.guard(a, "lab:result_submit");
  if (s.sourceSystem() == null || !SOURCE.matcher(s.sourceSystem()).matches() || s.sourceMessageId() == null || !MESSAGE.matcher(s.sourceMessageId()).matches()
   || s.accessionNo() == null || !CODE.matcher(s.accessionNo()).matches()) throw new Refused("invalid_result");
  LabResultService.validate(s.entry());
  String machineNote = LabResultService.machineNote(s.machineNote());
  // A message that is already held stays held: sent again, it answers as a replay.
  boolean known = k.tx(c -> one(c, "SELECT 1 FROM lab_analyser_messages WHERE source_system = ? AND source_message_id = ?", r -> 1, s.sourceSystem(), s.sourceMessageId()) == null
   && specimen(c, s.accessionNo()) != null);
  if (known) return new Submitted(new LabResultService(k).submit(a, s, now), false);
  var e = s.entry();
  UUID command = UUID.nameUUIDFromBytes(("lab.analyser_message.hold|" + a.tenantId() + "|" + a.facilityId() + "|" + s.sourceSystem() + "|" + s.sourceMessageId()).getBytes(StandardCharsets.UTF_8));
  String d = digest("lab.analyser_message.hold", s.accessionNo(), e.testCode(), e.analyteCode(), e.valueKind(), e.value(), String.valueOf(e.unit()), String.valueOf(e.methodCode()), String.valueOf(e.analyzerCode()), e.observedAt().toString(), String.valueOf(machineNote));
  Result held = k.tx(c -> {
   UUID done = k.replay(c, command, "lab.analyser_message.hold", d);
   if (done != null) return new Result(done, true);
   UUID id = UUID.randomUUID();
   exec(c, "INSERT INTO lab_analyser_messages (tenant_id,facility_id,message_id,command_id,source_system,source_message_id,accession_no,test_code,analyte_code,value_kind,value_text,unit,method_code,analyzer_code,observed_at,machine_note,status,received_by,received_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'WAITING',?,?)",
    a.tenantId(), a.facilityId(), id, command, s.sourceSystem(), s.sourceMessageId(), s.accessionNo(), e.testCode(), e.analyteCode(), e.valueKind(), e.value().strip(), e.unit(), e.methodCode(), e.analyzerCode(), e.observedAt(), machineNote, a.actorId(), now);
   k.outbox(c, a, "lab_analyser_message", id, 1, "lab.analyser_message.received", command, Map.of("messageId", id.toString()));
   k.audit(c, a, ref, command, "lab.analyser_message.hold", "lab_analyser_message", id, id, d);
   return new Result(id, false);
  });
  return new Submitted(held, true);
 }
 private static UUID specimen(Connection c, String accession) throws SQLException {
  return one(c, "SELECT specimen_id FROM lab_specimens WHERE accession_no = ?", r -> r.getObject(1, UUID.class), accession);
 }

 /** The state of one waiting message, locked. Whoever sent it never decides on it. */
 private static void lockWaiting(Connection c, TrustedAccessContext a, UUID message) throws SQLException {
  Object[] row = one(c, "SELECT status, received_by FROM lab_analyser_messages WHERE message_id = ? FOR UPDATE", r -> new Object[]{r.getString(1), r.getObject(2, UUID.class)}, message);
  if (row == null) throw new Refused("not_found");
  if (!"WAITING".equals(row[0])) throw new Refused("message_state");
  if (a.actorId().equals(row[1])) throw new Refused("separation_of_duties");
 }

 /**
  * Match to a sample: {@code accessionNo} is the number read from the tube, {@code checkedHow} says how the person made sure. The value is stored exactly as
  * the machine sent it, in the matching person's name, so another person verifies it. Every check of a hand-entered result applies (sample received, test
  * ordered, analyzer in service, patient in scope).
  */
 public Result match(TrustedAccessContext a, UUID command, UUID message, String accessionNo, String checkedHow, Instant now) {
  String ref = k.guard(a, "lab:result_enter");
  if (!facilityWide(a)) throw new Refused("permission_denied");
  if (accessionNo == null || !CODE.matcher(accessionNo).matches() || checkedHow == null || checkedHow.strip().length() < 3 || checkedHow.strip().length() > 300) throw new Refused("invalid_match");
  String d = digest("lab.analyser_message.match", message.toString(), accessionNo, checkedHow);
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.analyser_message.match", d);
   if (done != null) return new Result(done, true);
   lockWaiting(c, a, message);
   UUID specimen = specimen(c, accessionNo);
   if (specimen == null) throw new Refused("not_found");
   var entry = one(c, "SELECT test_code,analyte_code,value_kind,value_text,unit,method_code,observed_at,analyzer_code FROM lab_analyser_messages WHERE message_id = ?",
    r -> new LabResultService.Entry(r.getString(1), r.getString(2), r.getString(3), r.getString(4), r.getString(5), r.getString(6), r.getTimestamp(7).toInstant(), r.getString(8)), message);
   UUID result = new LabResultService(k).enterMatched(c, a, command, specimen, entry, now);
   exec(c, "UPDATE lab_analyser_messages SET status='MATCHED', decided_by=?, decided_at=?, checked_how=?, result_id=? WHERE message_id=? AND status='WAITING'", a.actorId(), now, checkedHow.strip(), result, message);
   k.outbox(c, a, "lab_analyser_message", message, 2, "lab.analyser_message.matched", command, Map.of("messageId", message.toString(), "resultId", result.toString()));
   k.audit(c, a, ref, command, "lab.analyser_message.match", "lab_analyser_message", message, result, d);
   return new Result(result, false);
  });
 }

 /** Close a message that belongs to no sample (a control, a test run, a wrong number). It stays on record. */
 public Result reject(TrustedAccessContext a, UUID command, UUID message, String reasonCode, Instant now) {
  String ref = k.guard(a, "lab:result_enter");
  if (!facilityWide(a)) throw new Refused("permission_denied");
  if (reasonCode == null || !REASON.matcher(reasonCode).matches()) throw new Refused("invalid_reason");
  String d = digest("lab.analyser_message.reject", message.toString(), reasonCode);
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.analyser_message.reject", d);
   if (done != null) return new Result(done, true);
   lockWaiting(c, a, message);
   exec(c, "UPDATE lab_analyser_messages SET status='REJECTED', decided_by=?, decided_at=?, reject_reason_code=? WHERE message_id=? AND status='WAITING'", a.actorId(), now, reasonCode, message);
   k.outbox(c, a, "lab_analyser_message", message, 2, "lab.analyser_message.rejected", command, Map.of("messageId", message.toString()));
   k.audit(c, a, ref, command, "lab.analyser_message.reject", "lab_analyser_message", message, message, d);
   return new Result(message, false);
  });
 }

 /** Held messages, the waiting ones first. They belong to no known patient, so only the facility-wide laboratory view reads them. */
 public Map<String, Object> messages(TrustedAccessContext a) {
  k.guard(a, "lab:read");
  if (!facilityWide(a)) throw new Refused("permission_denied");
  return k.tx(c -> {
   var rows = query(c, "SELECT message_id,source_system,source_message_id,accession_no,test_code,analyte_code,value_kind,value_text,unit,analyzer_code,observed_at,machine_note,status,received_at,decided_by,decided_at,checked_how,reject_reason_code,result_id "
     + "FROM lab_analyser_messages ORDER BY (status<>'WAITING'), received_at DESC, message_id LIMIT " + ROWS,
    LabRows.map("messageId", "sourceSystem", "sourceMessageId", "accessionNo", "testCode", "analyteCode", "valueKind", "value", "unit", "analyzerCode", "observedAt", "machineNote", "status", "receivedAt", "decidedBy", "decidedAt", "checkedHow", "reasonCode", "resultId"));
   LabOrderService.putStaffNames(c, rows, "decidedBy", "decidedByName");
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("messages", rows);
   out.putAll(one(c, "SELECT count(*), count(*) FILTER (WHERE status='WAITING') FROM lab_analyser_messages", LabRows.map("total", "waiting")));
   return out;
  });
 }

 /**
  * The connection log: every source that ever sent a message, when it last did, and the latest messages. It reports what arrived; it cannot see whether a
  * cable or a server is up, so it never says "connected".
  */
 public Map<String, Object> connections(TrustedAccessContext a, ZoneId zone, Instant now) {
  k.guard(a, "lab:read");
  if (!facilityWide(a)) throw new Refused("permission_denied");
  Instant day = now.atZone(zone).toLocalDate().atStartOfDay(zone).toInstant();
  String all = "(SELECT source_system, entered_at AS at, test_code, status AS outcome, specimen_id, NULL::text AS accession_no, machine_note FROM lab_results WHERE source='INBOUND_SUBMISSION' "
   + "UNION ALL SELECT source_system, received_at, test_code, status, NULL::uuid, accession_no, machine_note FROM lab_analyser_messages) m";
  return k.tx(c -> {
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("connections", query(c, "SELECT m.source_system, max(m.at), count(*) FILTER (WHERE m.at >= ?), count(*) FILTER (WHERE m.outcome='WAITING') FROM " + all + " GROUP BY m.source_system ORDER BY m.source_system",
    LabRows.map("sourceSystem", "lastMessageAt", "messagesToday", "waiting"), day));
   out.put("log", query(c, "SELECT m.source_system, m.at, m.test_code, m.outcome, coalesce(m.accession_no, (SELECT s.accession_no FROM lab_specimens s WHERE s.specimen_id = m.specimen_id)), m.machine_note FROM " + all + " ORDER BY m.at DESC LIMIT " + ROWS,
    LabRows.map("sourceSystem", "receivedAt", "testCode", "outcome", "accessionNo", "machineNote")));
   out.put("total", one(c, "SELECT count(*) FROM " + all, r -> r.getLong(1)));
   return out;
  });
 }
}
