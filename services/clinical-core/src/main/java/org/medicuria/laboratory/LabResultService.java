package org.medicuria.laboratory;

import static org.medicuria.laboratory.LabKernel.*;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.security.TrustedAccessContext;

/**
 * M11 slice 3: result entry (FHIR R4 Observation shape), the inbound result-submission contract and two-step verification.
 *
 * NEVER INFER: a result is stored exactly as entered. It receives an interpretation (WITHIN_REFERENCE / OUTSIDE_REFERENCE / CRITICAL_LOW / CRITICAL_HIGH)
 * only when an ACTIVE governed REFERENCE_INTERVAL / CRITICAL_LIMIT row matches the exact test + analyte + unit and the patient's sex and age; the matching policy ids are pinned on
 * the result (the database refuses a flag without its policy). No unit conversion, no nearest-match, no default: an unconfigured analyte, or a unit the
 * policy does not name, stays raw and unflagged ("not evaluated"). Delta checks and QC are not implemented because their policies are reviewer-owned
 * configuration that is not supplied; the read model says so explicitly instead of showing a green tick.
 *
 * Verification is separate from entry (ISO 15189 style): the verifier must differ from the enterer (service pre-check, database CHECK on the result and
 * trigger on the verification ledger) and must hold a current LAB_RESULT_VERIFIER grant in the professional-authority registry (empty by default, so by
 * default nobody can verify). A hospital with one person on duty may allow that person to validate their own entry (lab.ownResultValidationAllowed, V1246,
 * off by default); the row and the report then say so. A critical value has its alert from the moment it is entered (hazard H05); its validation adds no second one.
 *
 * Inbound contract for the analyzer gateway (M36 owns device code; nothing device-specific exists here): an idempotent, source-attributed submission,
 * keyed by (sourceSystem, sourceMessageId), that lands as an ENTERED result held for human verification. The submitting integration principal is the
 * recorded enterer, so it can never verify its own submission.
 *
 * Analyser result, two people (V1167, drawing "Accept the analyser result ... waits for validation by another person"): one person accepts the value,
 * another verifies it. The hospital setting lab.analyserSecondPerson (on by default) can waive the acceptance; the database reads the same setting.
 */
public final class LabResultService {
 private static final Pattern NUM = Pattern.compile("^-?\\d{1,18}(\\.\\d{1,12})?$");
 private static final Pattern SOURCE = Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._:\\-]{2,63}$");
 private static final Pattern MESSAGE = Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._:\\-]{0,127}$");
 private static final Pattern ACCESSION = Pattern.compile("^LAB[A-HJ-NP-Z2-9]{10}$");
 private final LabKernel k;

 public LabResultService(LabKernel k) { this.k = Objects.requireNonNull(k); }

 public record Entry(String testCode, String analyteCode, String valueKind, String value, String unit, String methodCode, Instant observedAt, String analyzerCode, String paperSheet, String manualQcReason) {
  /** Entry without the reason for typing by hand after a failed control (lab.manualEntryWhenQcFailed, V1643): null here. */
  public Entry(String testCode, String analyteCode, String valueKind, String value, String unit, String methodCode, Instant observedAt, String analyzerCode, String paperSheet) {
   this(testCode, analyteCode, valueKind, value, unit, methodCode, observedAt, analyzerCode, paperSheet, null);
  }
  /** Entry typed directly: {@code paperSheet} is the number of the paper sheet a person copied it from (V1398), null here. */
  public Entry(String testCode, String analyteCode, String valueKind, String value, String unit, String methodCode, Instant observedAt, String analyzerCode) {
   this(testCode, analyteCode, valueKind, value, unit, methodCode, observedAt, analyzerCode, null);
  }
  /** Entry without an analyzer (the older callers): no analyzer stop-check applies. */
  public Entry(String testCode, String analyteCode, String valueKind, String value, String unit, String methodCode, Instant observedAt) {
   this(testCode, analyteCode, valueKind, value, unit, methodCode, observedAt, null);
  }
 }
 /** {@code machineNote}: the flag text the machine itself sent (V1179), null when it sent none. It is shown, never interpreted. */
 public record Submission(String sourceSystem, String sourceMessageId, String accessionNo, Entry entry, String machineNote) {
  public Submission(String sourceSystem, String sourceMessageId, String accessionNo, Entry entry) { this(sourceSystem, sourceMessageId, accessionNo, entry, null); }
 }
 public record Interpretation(String interpretation, UUID referencePolicyId, UUID criticalPolicyId) {}

 static void validate(Entry e) {
  if (e == null || e.testCode() == null || !CODE.matcher(e.testCode()).matches() || e.analyteCode() == null || !CODE.matcher(e.analyteCode()).matches()
      || e.observedAt() == null || (e.methodCode() != null && !CODE.matcher(e.methodCode()).matches())
   || (e.analyzerCode() != null && !CODE.matcher(e.analyzerCode()).matches()) || (e.paperSheet() != null && (e.paperSheet().isBlank() || e.paperSheet().length() > 60)) || e.value() == null) throw new Refused("invalid_result");
  if ("QUANTITY".equals(e.valueKind())) {
   if (!NUM.matcher(e.value()).matches() || e.unit() == null || !e.unit().matches("^[^\\s]{1,64}$")) throw new Refused("invalid_result");
  } else if ("TEXT".equals(e.valueKind())) {
   if (e.value().isBlank() || e.value().length() > 400 || e.unit() != null) throw new Refused("invalid_result");
  } else if ("NOT_PERFORMED".equals(e.valueKind())) { // FHIR R4 dataAbsentReason: the value is the reason code
   if (!REASON.matcher(e.value()).matches() || e.unit() != null) throw new Refused("invalid_result");
  } else throw new Refused("invalid_result");
 }
 private static String digestOf(String op, String scope, Entry e, String extra) {
  return digest(op, scope, e.testCode(), e.analyteCode(), e.valueKind(), e.value(), String.valueOf(e.unit()), String.valueOf(e.methodCode()), e.observedAt().toString(), String.valueOf(e.analyzerCode()),
   // Joined only when there is a sheet, so a repeat of a command sent before this change still matches.
   (e.paperSheet() == null ? extra : extra + "|paper:" + e.paperSheet())
   // The same for the reason of a value typed after a failed control (V1643).
   + (e.manualQcReason() == null ? "" : "|qcReason:" + e.manualQcReason().strip()));
 }

 /** Exact-match evaluation against ACTIVE governed policies only, for the sex and age of the patient on the day of the measurement. */
 static Interpretation evaluate(Connection c, Entry e, String sex, Integer ageDays) throws SQLException {
  if (!"QUANTITY".equals(e.valueKind())) return new Interpretation(null, null, null);
  BigDecimal v = new BigDecimal(e.value());
  Object[] ref = LabConfigService.activeFor(c, "REFERENCE_INTERVAL", e.testCode(), e.analyteCode(), e.unit(), sex, ageDays);
  Object[] crit = LabConfigService.activeFor(c, "CRITICAL_LIMIT", e.testCode(), e.analyteCode(), e.unit(), sex, ageDays);
  String interp = null;
  if (crit != null) {
   BigDecimal lo = (BigDecimal) crit[1], hi = (BigDecimal) crit[2];
   if (lo != null && v.compareTo(lo) < ((boolean) crit[3] ? 1 : 0)) interp = "CRITICAL_LOW";
   else if (hi != null && v.compareTo(hi) > ((boolean) crit[4] ? -1 : 0)) interp = "CRITICAL_HIGH";
  }
  if (interp == null && ref != null) {
   BigDecimal lo = (BigDecimal) ref[1], hi = (BigDecimal) ref[2];
   boolean outside = (lo != null && v.compareTo(lo) < 0) || (hi != null && v.compareTo(hi) > 0);
   interp = outside ? "OUTSIDE_REFERENCE" : "WITHIN_REFERENCE";
  }
  return new Interpretation(interp, ref == null ? null : (UUID) ref[0], crit == null ? null : (UUID) crit[0]);
 }

 /** Three columns every value list reads: did a person mark the result critical (last), was a critical limit compared with this result, and is there one in force for the same line in another unit. */
 private static final String CRITICAL_COLUMNS = "r.critical_policy_id IS NOT NULL,EXISTS (SELECT 1 FROM lab_config_versions cl WHERE cl.tenant_id=r.tenant_id AND cl.facility_id=r.facility_id "
   + "AND cl.config_kind='CRITICAL_LIMIT' AND cl.status='ACTIVE' AND cl.test_code=r.test_code AND cl.analyte_code=r.analyte_code AND cl.unit IS DISTINCT FROM r.unit),"
   + "EXISTS (SELECT 1 FROM lab_critical_notifications cn WHERE cn.tenant_id=r.tenant_id AND cn.facility_id=r.facility_id AND cn.result_id=r.result_id AND cn.interpretation='CRITICAL_MARKED')";
 /**
  * Why no critical limit was compared with a result, or null when one was (or the test was not done). No critical alert can be raised for such a result,
  * so the validator and the doctor are told in words. WORD_RESULT: the value is text. OTHER_UNIT: the limit in force is in another unit, and nothing is
  * converted. NO_LIMIT: the hospital has set no limit for this line.
  */
 static String criticalGap(String valueKind, boolean compared, boolean limitInOtherUnit) {
  if (compared || "NOT_PERFORMED".equals(valueKind)) return null;
  if ("TEXT".equals(valueKind)) return "WORD_RESULT";
  return limitInOtherUnit ? "OTHER_UNIT" : "NO_LIMIT";
 }
 /** Replaces the three columns above by criticalCheck (MARKED, CHECKED, NOT_EVALUATED, NOT_APPLICABLE) and criticalCheckReason. Worked out on each read, never stored. */
 private static void putCriticalCheck(Map<String, Object> m) {
  boolean compared = Boolean.TRUE.equals(m.remove("criticalCompared")), other = Boolean.TRUE.equals(m.remove("criticalOtherUnit"));
  if (Boolean.TRUE.equals(m.remove("criticalMarked"))) { m.put("criticalCheck", "MARKED"); m.put("criticalCheckReason", null); return; }
  String kind = String.valueOf(m.get("valueKind")), gap = criticalGap(kind, compared, other);
  m.put("criticalCheck", gap != null ? "NOT_EVALUATED" : compared ? "CHECKED" : "NOT_APPLICABLE");
  m.put("criticalCheckReason", gap);
 }

 /** One analyser message matched to a sample by a person (LabAnalyserInboxService): an ENTERED result in that person's name, so another person verifies it. */
 UUID enterMatched(Connection c, TrustedAccessContext a, UUID command, UUID specimenId, Entry e, Instant now) throws SQLException {
  return insertResult(c, a, command, specimenId, e, "MANUAL_ENTRY", null, null, null, null, null, null, now);
 }

 /**
  * The one way a result enters, by hand or from a machine. The sample must be received, the test ordered and the patient in scope. The result stays
  * unverified until another step verifies it.
  */
 private UUID insertResult(Connection c, TrustedAccessContext a, UUID command, UUID specimenId, Entry e, String source, String sourceSystem, String sourceMessageId,
                           String machineNote, UUID supersedes, UUID amends, String amendReason, Instant now) throws SQLException {
  Object[] sp = one(c, "SELECT status, order_id, patient_id FROM lab_specimens WHERE specimen_id = ?", r -> new Object[]{r.getString(1), r.getObject(2, UUID.class), r.getObject(3, UUID.class)}, specimenId);
  if (sp == null) throw new Refused("not_found");
  if (!"RECEIVED".equals(sp[0])) throw new Refused("specimen_not_received");
  UUID orderId = (UUID) sp[1], patientId = (UUID) sp[2];
  k.checkPatient(c, a, patientId);
  if (one(c, "SELECT 1 FROM lab_order_items WHERE order_id = ? AND test_code = ?", r -> 1, orderId, e.testCode()) == null) throw new Refused("test_not_ordered");
  if (e.observedAt().isAfter(now)) throw new Refused("invalid_observed_time");
  if (e.analyzerCode() != null) {
   // A failed control stops patient results on that analyzer while the hospital's setting is on (V512); an analyzer out
   // of service for a fault refuses entry on it either way. An unregistered code is refused, never silently ignored.
   Object[] an = one(c, "SELECT status, qc_failed FROM lab_analyzers WHERE analyzer_code = ?", r -> new Object[]{r.getString(1), r.getBoolean(2)}, e.analyzerCode());
   if (an == null) throw new Refused("analyzer_not_registered");
   boolean qcFailed = (Boolean) an[1];
   if (qcFailed) {
    if (LabSettingsService.current(c).qcStopOnFail()) throw new Refused("qc_failed");
    // The setting lifts the stop of the failed control only. A failed control also puts the analyser out of service, so its status cannot tell a
    // fault apart: the equipment events do, read as LabQcService reads them when a control passes again. A machine reported unusable stays refused.
    String last = one(c, "SELECT e.event_kind FROM lab_equipment_events e JOIN lab_analyzers z ON z.tenant_id=e.tenant_id AND z.facility_id=e.facility_id AND z.analyzer_id=e.analyzer_id "
     + "WHERE z.analyzer_code = ? AND (e.event_kind IN ('RETURNED_TO_SERVICE','MAINTENANCE_DONE') OR (e.event_kind='FAULT_REPORTED' AND NOT e.usable)) ORDER BY e.performed_at DESC, e.event_id DESC LIMIT 1",
     r -> r.getString(1), e.analyzerCode());
    if ("FAULT_REPORTED".equals(last)) throw new Refused("analyzer_out_of_service");
   }
   else if ("OUT_OF_SERVICE".equals(an[0])) throw new Refused("analyzer_out_of_service");
  }
  // lab.manualEntryWhenQcFailed (V1643): a value typed by hand (no analyser named) for a test that an analyser with a failed control runs follows the
  // hospital's choice. The database asks the same function, stamps the rule on the row and refuses on its own (lab_results_manual_qc_stamp).
  String qcReason = null;
  if (e.analyzerCode() == null && "MANUAL_ENTRY".equals(source)) {
   String failed = one(c, "SELECT lab_failed_control_analyzer(?,?,?)", r -> r.getString(1), a.tenantId(), a.facilityId(), e.testCode());
   if (failed != null) {
    String rule = LabSettingsService.manualEntryWhenQcFailed(c);
    if (LabSettingsService.MANUAL_QC_REFUSED.equals(rule)) throw new Refused("manual_entry_qc_refused");
    String given = e.manualQcReason() == null ? null : e.manualQcReason().strip();
    if (given != null && (given.length() < 3 || given.length() > 300)) given = null;
    if (LabSettingsService.MANUAL_QC_REASON.equals(rule) && given == null) throw new Refused("manual_entry_reason_required");
    qcReason = given;
   }
  }
  var who = org.medicuria.registration.api.PatientAgeSexReads.of(c, patientId);
  Interpretation i = evaluate(c, e, who.sex() == null ? null : who.sex().toUpperCase(Locale.ROOT), who.ageInDays(org.medicuria.safety.HospitalDay.of(a, e.observedAt())));
  UUID id = UUID.randomUUID();
  boolean quantity = "QUANTITY".equals(e.valueKind());
  // critical_alert_at_entry (V1386): this service alerts at the entry, so the database refuses a critical value from it without the alert.
  exec(c, "INSERT INTO lab_results (tenant_id,facility_id,result_id,command_id,order_id,specimen_id,patient_id,test_code,analyte_code,value_kind,value_numeric,value_text,unit,method_code,observed_at,source,source_system,source_message_id,payload_digest,reference_policy_id,critical_policy_id,interpretation,status,supersedes_id,amends_result_id,amendment_reason_code,entered_by,entered_at,machine_note,paper_sheet,critical_alert_at_entry,analyzer_code,manual_qc_reason) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'ENTERED',?,?,?,?,?,?,?,true,?,?)",
   a.tenantId(), a.facilityId(), id, command, orderId, specimenId, patientId, e.testCode(), e.analyteCode(), e.valueKind(), quantity ? new BigDecimal(e.value()) : null, quantity ? null : e.value().strip(),
   quantity ? e.unit() : null, e.methodCode(), e.observedAt(), source, sourceSystem, sourceMessageId, digestOf("payload", specimenId.toString(), e, source + sourceSystem + sourceMessageId),
   i.referencePolicyId(), i.criticalPolicyId(), i.interpretation(), supersedes, amends, amendReason, a.actorId(), now, machineNote, e.paperSheet() == null ? null : e.paperSheet().strip(), e.analyzerCode(), qcReason);
  k.outbox(c, a, "lab_result", id, 1, "lab.result.entered", command, Map.of("resultId", id.toString(), "orderId", orderId.toString(), "specimenId", specimenId.toString()));
  // The doctor hears of a critical value now, marked "not yet validated"; waiting for the validation could take the whole night.
  if (critical(i.interpretation())) LabCriticalService.create(c, k, a, id, orderId, patientId, i.interpretation(), command, now, false);
  LabOrderService.recompute(c, k, a, orderId, command, now);
  return id;
 }

 static boolean critical(String interpretation) { return interpretation != null && interpretation.startsWith("CRITICAL_"); }

 /** A value the doctor was already told about is no longer true (corrected, returned or withdrawn): the doctor is told once more. The alert stays with its history. */
 static void tellWithdrawn(Connection c, LabKernel k, TrustedAccessContext a, UUID resultId, UUID orderId, UUID command) throws SQLException {
  UUID doctor = one(c, "SELECT ordering_clinician_id FROM lab_orders WHERE order_id = ?", r -> r.getObject(1, UUID.class), orderId);
  k.outbox(c, a, "lab_notice", UUID.randomUUID(), 1, "lab.notice.result_withdrawn", command, Map.of("orderId", orderId.toString(), "resultId", resultId.toString(), "recipientId", doctor.toString()));
  LabFollowers.also(c, k, a, orderId, "lab.notice.result_withdrawn", command, Map.of("orderId", orderId.toString(), "resultId", resultId.toString()));
 }
 static boolean alerted(Connection c, UUID resultId) throws SQLException {
  return one(c, "SELECT 1 FROM lab_critical_notifications WHERE result_id = ?", r -> 1, resultId) != null;
 }

 /** A result typed by a person. Needs lab:result_enter. */
 public Result enter(TrustedAccessContext a, UUID command, UUID specimenId, Entry e, Instant now) {
  String ref = k.guard(a, "lab:result_enter");
  validate(e);
  String d = digestOf("lab.result.enter", specimenId.toString(), e, "");
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.result.enter", d);
   if (done != null) return new Result(done, true);
   UUID id = insertResult(c, a, command, specimenId, e, "MANUAL_ENTRY", null, null, null, null, null, null, now);
   k.audit(c, a, ref, command, "lab.result.enter", "lab_result", id, id, d);
   return new Result(id, false);
  });
 }

 static String machineNote(String v) {
  if (v == null || v.isBlank()) return null;
  if (v.strip().length() > 200) throw new Refused("invalid_result");
  return v.strip();
 }

 /** Inbound contract (M36 gateway or any attributed source): idempotent per (sourceSystem, sourceMessageId); held ENTERED until a different, qualified human verifies it. */
 public Result submit(TrustedAccessContext a, Submission s, Instant now) {
  String ref = k.guard(a, "lab:result_submit");
  if (s == null || s.sourceSystem() == null || !SOURCE.matcher(s.sourceSystem()).matches() || s.sourceMessageId() == null || !MESSAGE.matcher(s.sourceMessageId()).matches()
      || s.accessionNo() == null || !ACCESSION.matcher(s.accessionNo()).matches()) throw new Refused("invalid_result");
  validate(s.entry());
  String machineNote = machineNote(s.machineNote());
  UUID command = UUID.nameUUIDFromBytes(("lab.result.submit|" + a.tenantId() + "|" + a.facilityId() + "|" + s.sourceSystem() + "|" + s.sourceMessageId()).getBytes(StandardCharsets.UTF_8));
  String d = digestOf("lab.result.submit", s.accessionNo() + "|" + s.sourceSystem() + "|" + s.sourceMessageId(), s.entry(), machineNote == null ? "" : machineNote);
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.result.submit", d);
   if (done != null) return new Result(done, true);
   UUID specimen = one(c, "SELECT specimen_id FROM lab_specimens WHERE accession_no = ?", r -> r.getObject(1, UUID.class), s.accessionNo());
   if (specimen == null) throw new Refused("not_found");
   UUID id = insertResult(c, a, command, specimen, s.entry(), "INBOUND_SUBMISSION", s.sourceSystem(), s.sourceMessageId(), machineNote, null, null, null, now);
   k.audit(c, a, ref, command, "lab.result.submit", "lab_result", id, id, d);
   return new Result(id, false);
  });
 }

 /** Correction BEFORE verification: the earlier ENTERED result is closed SUPERSEDED and the corrected entry (by whoever corrects) takes its place. */
 public Result supersede(TrustedAccessContext a, UUID command, UUID resultId, Entry e, Instant now) {
  String ref = k.guard(a, "lab:result_enter");
  validate(e);
  String d = digestOf("lab.result.supersede", resultId.toString(), e, "");
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.result.supersede", d);
   if (done != null) return new Result(done, true);
   // the order's panel lock always comes before any result row lock, as in verify and release
   UUID orderId = one(c, "SELECT order_id FROM lab_results WHERE result_id = ?", r -> r.getObject(1, UUID.class), resultId);
   if (orderId == null) throw new Refused("not_found");
   LabOrderService.lockPanel(c, a, orderId);
   Object[] o = one(c, "SELECT status, specimen_id, test_code, analyte_code FROM lab_results WHERE result_id = ? FOR UPDATE", r -> new Object[]{r.getString(1), r.getObject(2, UUID.class), r.getString(3), r.getString(4)}, resultId);
   if (o == null) throw new Refused("not_found");
   if (!"ENTERED".equals(o[0])) throw new Refused("result_state");
   if (!o[2].equals(e.testCode()) || !o[3].equals(e.analyteCode())) throw new Refused("invalid_result");
   exec(c, "UPDATE lab_results SET status='SUPERSEDED', closed_by=?, closed_at=? WHERE result_id=? AND status='ENTERED'", a.actorId(), now, resultId);
   UUID id = insertResult(c, a, command, (UUID) o[1], e, "MANUAL_ENTRY", null, null, null, resultId, null, null, now);
   k.outbox(c, a, "lab_result", resultId, 2, "lab.result.superseded", command, Map.of("resultId", resultId.toString()));
   if (alerted(c, resultId)) tellWithdrawn(c, k, a, resultId, orderId, command);
   k.audit(c, a, ref, command, "lab.result.supersede", "lab_result", resultId, id, d);
   return new Result(id, false);
  });
 }

 /**
  * Accept one analyser result (Analyser results page): the value stays ENTERED and moves to "To validate" for another person. A critical value needs
  * the name of the person who was told. Bench staff (lab:result_enter) or a verifier (lab:verify) may accept; whoever accepts cannot verify it.
  */
 public Result accept(TrustedAccessContext a, UUID command, UUID resultId, String note, String criticalToldTo, Instant now) {
  String ref = a.capabilities().contains("lab:result_enter") ? k.guard(a, "lab:result_enter") : k.guard(a, "lab:verify");
  if (note != null && (note.isBlank() || note.length() > 300)) throw new Refused("invalid_note");
  String told = criticalToldTo == null || criticalToldTo.isBlank() ? null : criticalToldTo.strip();
  if (told != null && (told.length() < 2 || told.length() > 200)) throw new Refused("receiver_required");
  String d = digest("lab.result.accept", resultId.toString(), String.valueOf(note), String.valueOf(told));
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.result.accept", d);
   if (done != null) return new Result(done, true);
   UUID orderId = one(c, "SELECT order_id FROM lab_results WHERE result_id = ?", r -> r.getObject(1, UUID.class), resultId);
   if (orderId == null) throw new Refused("not_found");
   // same order of locks as verify: the panel first, then the result is read
   LabOrderService.lockPanel(c, a, orderId);
   Object[] r = one(c, "SELECT status, source, entered_by, patient_id, interpretation FROM lab_results WHERE result_id = ?",
    x -> new Object[]{x.getString(1), x.getString(2), x.getObject(3, UUID.class), x.getObject(4, UUID.class), x.getString(5)}, resultId);
   if (r == null) throw new Refused("not_found");
   k.checkPatient(c, a, (UUID) r[3]);
   if (!"ENTERED".equals(r[0]) || !"INBOUND_SUBMISSION".equals(r[1])) throw new Refused("result_state");
   if (a.actorId().equals(r[2])) throw new Refused("separation_of_duties");
   if (r[4] != null && ((String) r[4]).startsWith("CRITICAL_") && told == null) throw new Refused("receiver_required");
   if (one(c, "SELECT 1 FROM lab_result_acceptances WHERE result_id = ?", x -> 1, resultId) != null) throw new Refused("already_decided");
   UUID id = UUID.randomUUID();
   exec(c, "INSERT INTO lab_result_acceptances (tenant_id,facility_id,acceptance_id,command_id,result_id,note,critical_told_to,accepted_by,accepted_at) VALUES (?,?,?,?,?,?,?,?,?)",
    a.tenantId(), a.facilityId(), id, command, resultId, note == null ? null : note.strip(), told, a.actorId(), now);
   k.outbox(c, a, "lab_result_acceptance", id, 1, "lab.result.accepted", command, Map.of("resultId", resultId.toString(), "orderId", orderId.toString()));
   k.audit(c, a, ref, command, "lab.result.accept", "lab_result", resultId, resultId, d);
   return new Result(resultId, false);
  });
 }

 /** Second step. decision VERIFIED or RETURNED (return needs a note and sends the result back for re-entry). */
 public Result verify(TrustedAccessContext a, UUID command, UUID resultId, String decision, String note, Instant now) {
  String ref = LabSettingsService.guardValidator(k, a, "lab:verify"); // the right, or a job the hospital picked (lab.validatorJobs)
  if (!"VERIFIED".equals(decision) && !"RETURNED".equals(decision)) throw new Refused("invalid_decision");
  if ((note != null && (note.isBlank() || note.length() > 300)) || ("RETURNED".equals(decision) && note == null)) throw new Refused("invalid_decision");
  String op = "lab.result." + decision.toLowerCase(Locale.ROOT);
  String d = digest(op, resultId.toString(), String.valueOf(note));
  Instant at = now.truncatedTo(ChronoUnit.MICROS);
  return k.tx(c -> {
   LabSettingsService.requireValidator(c, a, "lab:verify");
   UUID done = k.replay(c, command, op, d);
   if (done != null) return new Result(done, true);
   Object[] r = one(c, "SELECT status, entered_by, order_id, patient_id, interpretation, amends_result_id, source, manual_qc_setting FROM lab_results WHERE result_id = ?",
    x -> new Object[]{x.getString(1), x.getObject(2, UUID.class), x.getObject(3, UUID.class), x.getObject(4, UUID.class), x.getString(5), x.getObject(6, UUID.class), x.getString(7), x.getString(8)}, resultId);
   if (r == null) throw new Refused("not_found");
   if (!"ENTERED".equals(r[0])) throw new Refused("result_state");
   // lab.ownResultValidationAllowed (V1246, off by default): one person may validate their own entry; never return it, they correct it instead.
   boolean mayOwn = "VERIFIED".equals(decision) && LabSettingsService.ownResultValidation(c);
   if (a.actorId().equals(r[1]) && !mayOwn) throw new Refused("separation_of_duties");
   // V1643: a value typed by hand after a failed control is validated by another person, whatever lab.ownResultValidationAllowed says. The rule is
   // the one stamped on the row at the entry; the database checks the same (lab_results_manual_qc_second_person).
   if (a.actorId().equals(r[1]) && LabSettingsService.MANUAL_QC_REASON.equals(r[7])) throw new Refused("separation_of_duties");
   k.checkPatient(c, a, (UUID) r[3]);
   LabOrderService.lockPanel(c, a, (UUID) r[2]);
   if ("VERIFIED".equals(decision) && "INBOUND_SUBMISSION".equals(r[6])) {
    // An analyser result needs an acceptance by somebody else first, unless the hospital switched that off (the V1167 trigger checks the same).
    UUID accepter = one(c, "SELECT accepted_by FROM lab_result_acceptances WHERE result_id = ?", x -> x.getObject(1, UUID.class), resultId);
    if (a.actorId().equals(accepter) && !mayOwn) throw new Refused("separation_of_duties");
    if (accepter == null && LabSettingsService.current(c).analyserSecondPerson()) throw new Refused("acceptance_required");
   }
   // lab.resultReleaseRoles and lab.validatorJobs: a return for re-entry is not a validation, so only VERIFIED asks for the supervisor or the picked job.
   var as = "VERIFIED".equals(decision) ? LabSettingsService.requireRelease(c, a) : new LabSettingsService.Release(supervisor(a), LabSettingsService.pickedJob(a, LabSettingsService.validatorJobs(c)));
   // the database re-checks separation of duties and the LAB_RESULT_VERIFIER qualification in this insert; a concurrent second decision hits the unique key
   exec(c, "INSERT INTO lab_result_verifications (tenant_id,facility_id,verification_id,command_id,result_id,decision,verifier_id,note,verified_at,as_supervisor,validator_job) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(), a.facilityId(), UUID.randomUUID(), command, resultId, decision, a.actorId(), note, at, as.supervisor(), as.job());
   if ("VERIFIED".equals(decision)) {
    if (exec(c, "UPDATE lab_results SET status='VERIFIED', verified_by=?, verified_at=? WHERE result_id=? AND status='ENTERED'", a.actorId(), at, resultId) != 1) throw new Refused("result_state");
    if (r[5] != null && exec(c, "UPDATE lab_results SET status='AMENDED', closed_by=?, closed_at=? WHERE result_id=? AND status='VERIFIED'", a.actorId(), at, r[5]) != 1) throw new Refused("result_state");
    // The alert was written at the entry and now reads as validated. Only a value entered before V1246 has none yet.
    if (critical((String) r[4]) && !alerted(c, resultId)) LabCriticalService.create(c, k, a, resultId, (UUID) r[2], (UUID) r[3], (String) r[4], command, at, true);
   } else {
    if (exec(c, "UPDATE lab_results SET status='RETURNED', closed_by=?, closed_at=? WHERE result_id=? AND status='ENTERED'", a.actorId(), at, resultId) != 1) throw new Refused("result_state");
    if (alerted(c, resultId)) tellWithdrawn(c, k, a, resultId, (UUID) r[2], command);
   }
   LabOrderService.recompute(c, k, a, (UUID) r[2], command, at);
   // Another sample of the order is still missing: the doctor hears of this one now. A corrected value has its own message.
   if ("VERIFIED".equals(decision) && r[5] == null) LabOrderService.tellSample(c, k, a, (UUID) r[2], resultId, command);
   k.outbox(c, a, "lab_result", resultId, 2, "VERIFIED".equals(decision) ? "lab.result.verified" : "lab.result.returned", command, Map.of("resultId", resultId.toString(), "orderId", r[2].toString()));
   if (r[5] != null && "VERIFIED".equals(decision)) k.outbox(c, a, "lab_result", (UUID) r[5], 2, "lab.result.amended", command, Map.of("resultId", r[5].toString(), "amendedBy", resultId.toString()));
   k.audit(c, a, ref, command, op, "lab_result", resultId, resultId, d);
   return new Result(resultId, false);
  });
 }

 /** Amendment of an already VERIFIED result: a NEW entry that must itself be verified by a different person; the original stays until then (M31 lineage is by reference on the report). */
 public Result amend(TrustedAccessContext a, UUID command, UUID resultId, Entry e, String reasonCode, Instant now) {
  String ref = k.guard(a, "lab:amend");
  validate(e);
  if (reasonCode == null || !REASON.matcher(reasonCode).matches()) throw new Refused("invalid_reason");
  String d = digestOf("lab.result.amend", resultId.toString(), e, reasonCode);
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.result.amend", d);
   if (done != null) return new Result(done, true);
   // the order's panel lock always comes before any result row lock, as in verify and release
   UUID orderId = one(c, "SELECT order_id FROM lab_results WHERE result_id = ?", r -> r.getObject(1, UUID.class), resultId);
   if (orderId == null) throw new Refused("not_found");
   LabOrderService.lockPanel(c, a, orderId);
   Object[] o = one(c, "SELECT status, specimen_id, test_code, analyte_code FROM lab_results WHERE result_id = ? FOR UPDATE", r -> new Object[]{r.getString(1), r.getObject(2, UUID.class), r.getString(3), r.getString(4)}, resultId);
   if (o == null) throw new Refused("not_found");
   if (!"VERIFIED".equals(o[0])) throw new Refused("result_state");
   if (!o[2].equals(e.testCode()) || !o[3].equals(e.analyteCode())) throw new Refused("invalid_result");
   if (one(c, "SELECT 1 FROM lab_results WHERE amends_result_id = ? AND status IN ('ENTERED','VERIFIED')", r -> 1, resultId) != null) throw new Refused("amendment_pending");
   UUID id = insertResult(c, a, command, (UUID) o[1], e, "MANUAL_ENTRY", null, null, null, null, resultId, reasonCode, now);
   // "Withdraw, not valid": the doctor may already have acted on the released value, so the message leaves now and not with the corrected report.
   if ("NOT_PERFORMED".equals(e.valueKind())) tellWithdrawn(c, k, a, resultId, orderId, command);
   k.audit(c, a, ref, command, "lab.result.amend", "lab_result", resultId, id, d);
   return new Result(id, false);
  });
 }

 /**
  * What waits for a second person, with the values: every ENTERED result, and every verified result that the latest released report does not carry
  * yet: a correction, or the result of a sample that came after that report (listed once a new version may be released). Nothing is released here. waitingFor is ACCEPTANCE (analyser value nobody accepted), VALIDATION or CORRECTED_REPORT. A correction (amendsResultId) also gives the value
  * it replaces: its order stays VERIFIED, so the lists by order status cannot show it. Oldest first, at most 500, patients in the caller's scope only.
  */
 public List<Map<String, Object>> pending(TrustedAccessContext a) {
  k.guard(a, "lab:read");
  return k.tx(c -> { var patients = org.medicuria.registration.api.PatientScopeSql.listed(c,a.permittedPatientIds());
   // The late results are found first, so the release rule of the database is asked for those few only.
   var rows = query(c, "WITH late AS MATERIALIZED (SELECT v.tenant_id,v.facility_id,v.result_id,v.order_id,v.amends_result_id FROM lab_reports rp "
    + "JOIN lab_results v ON v.tenant_id=rp.tenant_id AND v.facility_id=rp.facility_id AND v.order_id=rp.order_id AND v.status='VERIFIED' WHERE (? OR "+org.medicuria.registration.api.PatientScopeSql.permitted("v.patient_id",a.permittedPatientIds())+") "
    + "AND NOT EXISTS (SELECT 1 FROM lab_reports nx WHERE nx.tenant_id=rp.tenant_id AND nx.facility_id=rp.facility_id AND nx.amends_report_id=rp.report_id) "
    + "AND NOT EXISTS (SELECT 1 FROM lab_report_results rr WHERE rr.tenant_id=rp.tenant_id AND rr.facility_id=rp.facility_id AND rr.report_id=rp.report_id AND rr.result_id=v.result_id)), "
    + "waiting AS MATERIALIZED (SELECT e.tenant_id,e.facility_id,e.result_id FROM lab_results e WHERE e.status='ENTERED' AND (? OR "+org.medicuria.registration.api.PatientScopeSql.permitted("e.patient_id",a.permittedPatientIds())+") "
    + "UNION ALL SELECT l.tenant_id,l.facility_id,l.result_id FROM late l WHERE l.amends_result_id IS NOT NULL OR lab_order_reportable(l.tenant_id,l.facility_id,l.order_id,true)) "
    + "SELECT r.result_id,r.order_id,r.patient_id,r.test_code,r.analyte_code,r.value_kind,r.value_numeric,r.value_text,r.unit,r.interpretation,r.status,r.source,r.entered_by,r.entered_at,"
    + "r.amends_result_id,r.amendment_reason_code,old.value_numeric,old.value_text,old.unit,ac.accepted_by,o.priority,"
    + "CASE WHEN r.status = 'VERIFIED' THEN 'CORRECTED_REPORT' WHEN r.source = 'INBOUND_SUBMISSION' AND ac.result_id IS NULL AND ? THEN 'ACCEPTANCE' ELSE 'VALIDATION' END," + CRITICAL_COLUMNS + " "
    + "FROM waiting w JOIN lab_results r ON r.tenant_id=w.tenant_id AND r.facility_id=w.facility_id AND r.result_id=w.result_id "
    + "JOIN lab_orders o ON o.tenant_id=r.tenant_id AND o.facility_id=r.facility_id AND o.order_id=r.order_id "
    + "LEFT JOIN lab_results old ON old.tenant_id=r.tenant_id AND old.facility_id=r.facility_id AND old.result_id=r.amends_result_id "
    + "LEFT JOIN lab_result_acceptances ac ON ac.tenant_id=r.tenant_id AND ac.facility_id=r.facility_id AND ac.result_id=r.result_id "
    + "WHERE o.status <> 'CANCELLED' ORDER BY r.entered_at, r.result_id LIMIT 500",
   LabRows.map("resultId", "orderId", "patientId", "testCode", "analyteCode", "valueKind", "valueNumeric", "valueText", "unit", "interpretation", "status", "source", "enteredBy", "enteredAt",
    "amendsResultId", "amendmentReasonCode", "replacedValueNumeric", "replacedValueText", "replacedUnit", "acceptedBy", "priority", "waitingFor", "criticalCompared", "criticalOtherUnit", "criticalMarked"),
   facilityWide(a), patients, facilityWide(a), patients, LabSettingsService.current(c).analyserSecondPerson());
   LabOrderService.putRecordNumbers(c, rows);
   for (var m : rows) putCriticalCheck(m);
   return rows; });
 }

 /** The orders named in one path member: 1 to 20 different ids, comma separated; anything else is refused. */
 static List<UUID> orderIds(String list) {
  List<UUID> ids = new ArrayList<>();
  for (String s : list.split(",", -1)) {
   if (!s.matches("[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")) throw new Refused("invalid_request");
   UUID id = UUID.fromString(s);
   if (!ids.contains(id)) ids.add(id);
  }
  if (ids.size() > 20) throw new Refused("invalid_request");
  return ids;
 }

 /**
  * One result of each named order, for a short list of orders: the value in force of the analyte entered first. The value the latest released report
  * carries comes first, then a verified one, then an entered one, so a correction shows only once it is released; beingCorrected says that a correction of
  * the shown value waits. One query for all orders, patients in the caller's scope only.
  */
 public List<Map<String, Object>> firstOfOrders(TrustedAccessContext a, String orders) {
  k.guard(a, "lab:read");
  List<UUID> ids = orderIds(orders);
  return k.tx(c -> query(c, "SELECT DISTINCT ON (r.order_id) r.order_id,r.result_id,r.test_code,r.analyte_code,r.value_kind,r.value_numeric,r.value_text,r.unit,r.status,"
    // A verified correction closes the first value (AMENDED) before the corrected report is out: until then the released value is still the one shown.
    + "(r.status = 'AMENDED' OR EXISTS (SELECT 1 FROM lab_results n WHERE n.tenant_id=r.tenant_id AND n.facility_id=r.facility_id AND n.amends_result_id=r.result_id AND n.status IN ('ENTERED','VERIFIED'))) "
    + "FROM lab_results r LEFT JOIN LATERAL (SELECT rp.report_id FROM lab_reports rp WHERE rp.tenant_id=r.tenant_id AND rp.facility_id=r.facility_id AND rp.order_id=r.order_id ORDER BY rp.report_version DESC LIMIT 1) lr ON true "
    + "LEFT JOIN lab_report_results rr ON rr.tenant_id=r.tenant_id AND rr.facility_id=r.facility_id AND rr.report_id=lr.report_id AND rr.result_id=r.result_id "
    + "WHERE r.order_id = ANY(?) AND (? OR "+org.medicuria.registration.api.PatientScopeSql.permitted("r.patient_id",a.permittedPatientIds())+") "
    + "ORDER BY r.order_id, (CASE WHEN rr.result_id IS NOT NULL THEN 0 WHEN r.status='VERIFIED' THEN 1 WHEN r.status='ENTERED' THEN 2 ELSE 3 END), "
    + "(SELECT min(f.entered_at) FROM lab_results f WHERE f.tenant_id=r.tenant_id AND f.facility_id=r.facility_id AND f.order_id=r.order_id AND f.test_code=r.test_code AND f.analyte_code=r.analyte_code), r.entered_at DESC, r.result_id",
   LabRows.map("orderId", "resultId", "testCode", "analyteCode", "valueKind", "valueNumeric", "valueText", "unit", "status", "beingCorrected"),
   c.createArrayOf("uuid", ids.toArray()), facilityWide(a), org.medicuria.registration.api.PatientScopeSql.listed(c,a.permittedPatientIds())));
 }

 /**
  * Analyser results waiting for review: inbound submissions (source INBOUND_SUBMISSION) still ENTERED and not accepted yet, newest first, at most 500,
  * each with its sample's accession number. Read-only; only patients in the caller's scope are listed (row-level security applies too).
  */
 public List<Map<String, Object>> pendingSubmissions(TrustedAccessContext a) {
  k.guard(a, "lab:read");
  return k.tx(c -> {
   List<Map<String, Object>> rows = query(c, "SELECT r.result_id,r.order_id,r.specimen_id,s.accession_no,r.patient_id,r.test_code,r.analyte_code,r.value_kind,r.value_numeric,r.value_text,r.unit,r.method_code,r.observed_at,r.source_system,r.interpretation,r.status,r.entered_at,r.machine_note,c.lower_bound,c.upper_bound,pv.value_numeric,pv.value_text,pv.unit,pv.observed_at," + CRITICAL_COLUMNS + " "
    + "FROM lab_results r JOIN lab_specimens s ON s.tenant_id=r.tenant_id AND s.facility_id=r.facility_id AND s.specimen_id=r.specimen_id "
    + "LEFT JOIN lab_config_versions c ON c.tenant_id=r.tenant_id AND c.facility_id=r.facility_id AND c.config_id=r.reference_policy_id "
    + "LEFT JOIN LATERAL (SELECT p.value_numeric,p.value_text,p.unit,p.observed_at FROM lab_results p WHERE p.tenant_id=r.tenant_id AND p.facility_id=r.facility_id AND p.patient_id=r.patient_id "
    + "AND p.test_code=r.test_code AND p.analyte_code=r.analyte_code AND p.order_id<>r.order_id AND p.status='VERIFIED' AND p.value_kind<>'NOT_PERFORMED' AND p.observed_at<r.observed_at "
    + "ORDER BY p.observed_at DESC, p.result_id LIMIT 1) pv ON true WHERE r.source='INBOUND_SUBMISSION' AND r.status='ENTERED' AND NOT EXISTS (SELECT 1 FROM lab_result_acceptances ac WHERE ac.tenant_id=r.tenant_id AND ac.facility_id=r.facility_id AND ac.result_id=r.result_id) ORDER BY r.entered_at DESC, r.result_id LIMIT 500",
    LabRows.map("resultId", "orderId", "specimenId", "accessionNo", "patientId", "testCode", "analyteCode", "valueKind", "valueNumeric", "valueText", "unit", "methodCode", "observedAt", "sourceSystem", "interpretation", "status", "enteredAt",
     "machineNote", "referenceLower", "referenceUpper", "previousValueNumeric", "previousValueText", "previousUnit", "previousObservedAt", "criticalCompared", "criticalOtherUnit", "criticalMarked"));
   List<Map<String, Object>> out = new ArrayList<>();
   for (var m : rows) {
    Object p = m.get("patientId");
    UUID patient = p instanceof UUID u ? u : p == null ? null : UUID.fromString(p.toString());
    if (patient == null || !inScope(a, patient)) continue;
    if (m.get("interpretation") == null) m.put("interpretation", "NOT_EVALUATED");
    putCriticalCheck(m);
    out.add(m);
   }
   LabOrderService.putRecordNumbers(c, out);
   return out;
  });
 }

 /**
  * Results of one order with provenance, who accepted an analyser value, and the patient's previous verified value of the same analyte from another
  * order (the validator reads it beside the new one). Delta / QC are reported as NOT_CONFIGURED: their policies are reviewer-owned and empty.
  */
 public Map<String, Object> forOrder(TrustedAccessContext a, UUID orderId) {
  k.guard(a, "lab:read");
  return k.tx(c -> {
   UUID[] who = one(c, "SELECT patient_id, ordering_clinician_id FROM lab_orders WHERE order_id = ?", r -> new UUID[]{r.getObject(1, UUID.class), r.getObject(2, UUID.class)}, orderId);
   if (who == null || !mayReadOrder(c, a, who[0], who[1])) throw new Refused("not_found");
   UUID patient = who[0];
   List<Map<String, Object>> rows = query(c, "SELECT r.result_id,r.specimen_id,r.test_code,r.analyte_code,r.value_kind,r.value_numeric,r.value_text,r.unit,r.method_code,r.observed_at,r.source,r.source_system,r.interpretation,r.reference_policy_id,r.critical_policy_id,r.status,r.supersedes_id,r.amends_result_id,r.amendment_reason_code,r.entered_by,r.entered_at,r.verified_by,r.verified_at,c.lower_bound,c.upper_bound,c.applies_to_sex,c.age_from_days,c.age_to_days,"
    + "ac.accepted_by,ac.accepted_at,ac.note,ac.critical_told_to,pv.value_numeric,pv.value_text,pv.unit,pv.observed_at,"
    + "(r.status='ENTERED' AND r.source='INBOUND_SUBMISSION' AND ac.result_id IS NULL AND ?)," + CRITICAL_COLUMNS + " FROM lab_results r LEFT JOIN lab_config_versions c ON c.tenant_id=r.tenant_id AND c.facility_id=r.facility_id AND c.config_id=r.reference_policy_id "
    + "LEFT JOIN lab_result_acceptances ac ON ac.tenant_id=r.tenant_id AND ac.facility_id=r.facility_id AND ac.result_id=r.result_id "
    + "LEFT JOIN LATERAL (SELECT p.value_numeric,p.value_text,p.unit,p.observed_at FROM lab_results p WHERE p.tenant_id=r.tenant_id AND p.facility_id=r.facility_id AND p.patient_id=r.patient_id "
    + "AND p.test_code=r.test_code AND p.analyte_code=r.analyte_code AND p.order_id<>r.order_id AND p.status='VERIFIED' AND p.value_kind<>'NOT_PERFORMED' AND p.observed_at<r.observed_at "
    + "ORDER BY p.observed_at DESC, p.result_id LIMIT 1) pv ON true WHERE r.order_id = ? ORDER BY r.entered_at, r.result_id",
    LabRows.map("resultId", "specimenId", "testCode", "analyteCode", "valueKind", "valueNumeric", "valueText", "unit", "methodCode", "observedAt", "source", "sourceSystem", "interpretation", "referencePolicyId", "criticalPolicyId", "status", "supersedesId", "amendsResultId", "amendmentReasonCode", "enteredBy", "enteredAt", "verifiedBy", "verifiedAt", "referenceLower", "referenceUpper", "referenceSex", "referenceAgeFromDays", "referenceAgeToDays",
     "acceptedBy", "acceptedAt", "acceptanceNote", "criticalToldTo", "previousValueNumeric", "previousValueText", "previousUnit", "previousObservedAt", "acceptanceRequired", "criticalCompared", "criticalOtherUnit", "criticalMarked"),
    LabSettingsService.current(c).analyserSecondPerson(), orderId);
   for (var m : rows) { if (m.get("interpretation") == null) m.put("interpretation", "NOT_EVALUATED"); putCriticalCheck(m); }
   // Names for the signature lines of the printed report; null when the person is not in the staff register.
   LabOrderService.putStaffNames(c, rows, "enteredBy", "enteredByName", "verifiedBy", "verifiedByName", "acceptedBy", "acceptedByName");
   boolean ownAllowed = LabSettingsService.ownResultValidation(c);
   putManualQc(c, orderId, rows);
   for (var m : rows) m.put("ownValidationAllowed", "ENTERED".equals(m.get("status")) && ownAllowed && !LabSettingsService.MANUAL_QC_REASON.equals(m.get("manualQcRule")));
   // Shown and printed: the hospital let the person who entered or accepted this value validate it too (lab.ownResultValidationAllowed).
   for (var m : rows) m.put("validatedBySamePerson", m.get("verifiedBy") != null && (m.get("verifiedBy").equals(m.get("enteredBy")) || m.get("verifiedBy").equals(m.get("acceptedBy"))));
   putPaperSheets(c, orderId, rows);
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("results", rows);
   out.put("deltaCheck", "NOT_CONFIGURED");
   // The reviewed answers of outside laboratories belong to the same order: whoever reads its results reads them too.
   var outside = LabOrderService.outsideResults(c, orderId);
   out.put("outsideResults", outside);
   if (!rows.isEmpty() || !outside.isEmpty()) org.medicuria.persistence.RecordReadAudit.write(c, a, patient, "lab_result:read");
   // Quality control is recorded since V512: say so when this facility has runs, rather than the old NOT_CONFIGURED.
   out.put("qualityControl", one(c, "SELECT 1 FROM lab_qc_runs LIMIT 1", r -> 1) == null ? "NOT_CONFIGURED" : "RECORDED");
   return out;
  });
 }

 /** paperSheet: the sheet a value was copied from during a power cut (V1398), null when typed directly. Whoever validates compares it with the sheet. */
 /** V1643: the analyser named at the entry, and for a value typed by hand after a failed control the analyser, the rule in force then and the reason. Null when none. */
 private static void putManualQc(Connection c, UUID orderId, List<Map<String, Object>> rows) throws SQLException {
  Map<String, Map<String, Object>> facts = new HashMap<>();
  for (var m : query(c, "SELECT result_id,analyzer_code,manual_qc_analyzer_code,manual_qc_setting,manual_qc_reason FROM lab_results WHERE order_id = ? AND (analyzer_code IS NOT NULL OR manual_qc_setting IS NOT NULL)",
   LabRows.map("resultId", "analyzerCode", "manualQcAnalyzerCode", "manualQcRule", "manualQcReason"), orderId))
   facts.put(String.valueOf(m.get("resultId")), m);
  for (var m : rows) {
   Map<String, Object> f = facts.get(String.valueOf(m.get("resultId")));
   for (String key : List.of("analyzerCode", "manualQcAnalyzerCode", "manualQcRule", "manualQcReason")) m.put(key, f == null ? null : f.get(key));
  }
 }
 private static void putPaperSheets(Connection c, UUID orderId, List<Map<String, Object>> rows) throws SQLException {
  Map<String, Object> sheets = new HashMap<>();
  for (var m : query(c, "SELECT result_id,paper_sheet FROM lab_results WHERE order_id = ? AND paper_sheet IS NOT NULL", LabRows.map("resultId", "paperSheet"), orderId))
   sheets.put(String.valueOf(m.get("resultId")), m.get("paperSheet"));
  for (var m : rows) m.put("paperSheet", sheets.get(String.valueOf(m.get("resultId"))));
 }

 /** Which order a result belongs to, for a reader that holds only the result id (the programmes relay on lab.result.amended). Care scope applies as on the order. */
 public Map<String, Object> forResult(TrustedAccessContext a, UUID resultId) {
  k.guard(a, "lab:read");
  return k.tx(c -> {
   UUID order = one(c, "SELECT order_id FROM lab_results WHERE result_id = ?", r -> r.getObject(1, UUID.class), resultId);
   UUID patient = order == null ? null : one(c, "SELECT patient_id FROM lab_orders WHERE order_id = ?", r -> r.getObject(1, UUID.class), order);
   if (patient == null || !inScope(a, patient)) throw new Refused("not_found");
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("resultId", resultId.toString());
   out.put("orderId", order.toString());
   return out;
  });
 }
}
