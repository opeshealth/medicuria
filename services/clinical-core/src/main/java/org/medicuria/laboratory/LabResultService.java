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
 * only when an ACTIVE governed REFERENCE_INTERVAL / CRITICAL_LIMIT row matches the exact test + analyte + unit; the matching policy ids are pinned on
 * the result (the database refuses a flag without its policy). No unit conversion, no nearest-match, no default: an unconfigured analyte, or a unit the
 * policy does not name, stays raw and unflagged ("not evaluated"). Delta checks and QC are not implemented because their policies are reviewer-owned
 * configuration that is not supplied; the read model says so explicitly instead of showing a green tick.
 *
 * Verification is separate from entry (ISO 15189 style): the verifier must differ from the enterer (service pre-check, database CHECK on the result and
 * trigger on the verification ledger) and must hold a current LAB_RESULT_VERIFIER grant in the professional-authority registry (empty by default, so by
 * default nobody can verify). A critical result also creates its critical-result notification in the same transaction (hazard H05).
 *
 * Inbound contract for the analyzer gateway (M36 owns device code; nothing device-specific exists here): an idempotent, source-attributed submission,
 * keyed by (sourceSystem, sourceMessageId), that lands as an ENTERED result held for human verification. The submitting integration principal is the
 * recorded enterer, so it can never verify its own submission.
 */
public final class LabResultService {
 private static final Pattern NUM = Pattern.compile("^-?\\d{1,18}(\\.\\d{1,12})?$");
 private static final Pattern SOURCE = Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._:\\-]{2,63}$");
 private static final Pattern MESSAGE = Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._:\\-]{0,127}$");
 private static final Pattern ACCESSION = Pattern.compile("^LAB[A-HJ-NP-Z2-9]{10}$");
 private final LabKernel k;

 public LabResultService(LabKernel k) { this.k = Objects.requireNonNull(k); }

 public record Entry(String testCode, String analyteCode, String valueKind, String value, String unit, String methodCode, Instant observedAt, String analyzerCode) {
  /** Entry without an analyzer (the older callers): no analyzer stop-check applies. */
  public Entry(String testCode, String analyteCode, String valueKind, String value, String unit, String methodCode, Instant observedAt) {
   this(testCode, analyteCode, valueKind, value, unit, methodCode, observedAt, null);
  }
 }
 public record Submission(String sourceSystem, String sourceMessageId, String accessionNo, Entry entry) {}
 public record Interpretation(String interpretation, UUID referencePolicyId, UUID criticalPolicyId) {}

 private static void validate(Entry e) {
  if (e == null || e.testCode() == null || !CODE.matcher(e.testCode()).matches() || e.analyteCode() == null || !CODE.matcher(e.analyteCode()).matches()
      || e.observedAt() == null || (e.methodCode() != null && !CODE.matcher(e.methodCode()).matches())
   || (e.analyzerCode() != null && !CODE.matcher(e.analyzerCode()).matches()) || e.value() == null) throw new Refused("invalid_result");
  if ("QUANTITY".equals(e.valueKind())) {
   if (!NUM.matcher(e.value()).matches() || e.unit() == null || !e.unit().matches("^[^\\s]{1,64}$")) throw new Refused("invalid_result");
  } else if ("TEXT".equals(e.valueKind())) {
   if (e.value().isBlank() || e.value().length() > 400 || e.unit() != null) throw new Refused("invalid_result");
  } else if ("NOT_PERFORMED".equals(e.valueKind())) { // FHIR R4 dataAbsentReason: the value is the reason code
   if (!REASON.matcher(e.value()).matches() || e.unit() != null) throw new Refused("invalid_result");
  } else throw new Refused("invalid_result");
 }
 private static String digestOf(String op, String scope, Entry e, String extra) {
  return digest(op, scope, e.testCode(), e.analyteCode(), e.valueKind(), e.value(), String.valueOf(e.unit()), String.valueOf(e.methodCode()), e.observedAt().toString(), String.valueOf(e.analyzerCode()), extra);
 }

 /** Exact-match evaluation against ACTIVE governed policies only. Package-private for the unit tests. */
 static Interpretation evaluate(Connection c, Entry e) throws SQLException {
  if (!"QUANTITY".equals(e.valueKind())) return new Interpretation(null, null, null);
  BigDecimal v = new BigDecimal(e.value());
  Object[] ref = LabConfigService.active(c, "REFERENCE_INTERVAL", e.testCode(), e.analyteCode(), e.unit(), null);
  Object[] crit = LabConfigService.active(c, "CRITICAL_LIMIT", e.testCode(), e.analyteCode(), e.unit(), null);
  String interp = null;
  if (crit != null) {
   BigDecimal lo = (BigDecimal) crit[1], hi = (BigDecimal) crit[2];
   if (lo != null && v.compareTo(lo) < 0) interp = "CRITICAL_LOW";
   else if (hi != null && v.compareTo(hi) > 0) interp = "CRITICAL_HIGH";
  }
  if (interp == null && ref != null) {
   BigDecimal lo = (BigDecimal) ref[1], hi = (BigDecimal) ref[2];
   boolean outside = (lo != null && v.compareTo(lo) < 0) || (hi != null && v.compareTo(hi) > 0);
   interp = outside ? "OUTSIDE_REFERENCE" : "WITHIN_REFERENCE";
  }
  return new Interpretation(interp, ref == null ? null : (UUID) ref[0], crit == null ? null : (UUID) crit[0]);
 }

 private UUID insertResult(Connection c, TrustedAccessContext a, UUID command, UUID specimenId, Entry e, String source, String sourceSystem, String sourceMessageId,
                           UUID supersedes, UUID amends, String amendReason, Instant now) throws SQLException {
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
   if (qcFailed) { if (LabSettingsService.current(c).qcStopOnFail()) throw new Refused("qc_failed"); }
   else if ("OUT_OF_SERVICE".equals(an[0])) throw new Refused("analyzer_out_of_service");
  }
  Interpretation i = evaluate(c, e);
  UUID id = UUID.randomUUID();
  boolean quantity = "QUANTITY".equals(e.valueKind());
  exec(c, "INSERT INTO lab_results (tenant_id,facility_id,result_id,command_id,order_id,specimen_id,patient_id,test_code,analyte_code,value_kind,value_numeric,value_text,unit,method_code,observed_at,source,source_system,source_message_id,payload_digest,reference_policy_id,critical_policy_id,interpretation,status,supersedes_id,amends_result_id,amendment_reason_code,entered_by,entered_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'ENTERED',?,?,?,?,?)",
   a.tenantId(), a.facilityId(), id, command, orderId, specimenId, patientId, e.testCode(), e.analyteCode(), e.valueKind(), quantity ? new BigDecimal(e.value()) : null, quantity ? null : e.value().strip(),
   quantity ? e.unit() : null, e.methodCode(), e.observedAt(), source, sourceSystem, sourceMessageId, digestOf("payload", specimenId.toString(), e, source + sourceSystem + sourceMessageId),
   i.referencePolicyId(), i.criticalPolicyId(), i.interpretation(), supersedes, amends, amendReason, a.actorId(), now);
  k.outbox(c, a, "lab_result", id, 1, "lab.result.entered", command, Map.of("resultId", id.toString(), "orderId", orderId.toString(), "specimenId", specimenId.toString()));
  LabOrderService.recompute(c, k, a, orderId, command, now);
  return id;
 }

 public Result enter(TrustedAccessContext a, UUID command, UUID specimenId, Entry e, Instant now) {
  String ref = k.guard(a, "lab:result_enter");
  validate(e);
  String d = digestOf("lab.result.enter", specimenId.toString(), e, "");
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.result.enter", d);
   if (done != null) return new Result(done, true);
   UUID id = insertResult(c, a, command, specimenId, e, "MANUAL_ENTRY", null, null, null, null, null, now);
   k.audit(c, a, ref, command, "lab.result.enter", "lab_result", id, id, d);
   return new Result(id, false);
  });
 }

 /** Inbound contract (M36 gateway or any attributed source): idempotent per (sourceSystem, sourceMessageId); held ENTERED until a different, qualified human verifies it. */
 public Result submit(TrustedAccessContext a, Submission s, Instant now) {
  String ref = k.guard(a, "lab:result_submit");
  if (s == null || s.sourceSystem() == null || !SOURCE.matcher(s.sourceSystem()).matches() || s.sourceMessageId() == null || !MESSAGE.matcher(s.sourceMessageId()).matches()
      || s.accessionNo() == null || !ACCESSION.matcher(s.accessionNo()).matches()) throw new Refused("invalid_result");
  validate(s.entry());
  UUID command = UUID.nameUUIDFromBytes(("lab.result.submit|" + a.tenantId() + "|" + a.facilityId() + "|" + s.sourceSystem() + "|" + s.sourceMessageId()).getBytes(StandardCharsets.UTF_8));
  String d = digestOf("lab.result.submit", s.accessionNo() + "|" + s.sourceSystem() + "|" + s.sourceMessageId(), s.entry(), "");
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.result.submit", d);
   if (done != null) return new Result(done, true);
   UUID specimen = one(c, "SELECT specimen_id FROM lab_specimens WHERE accession_no = ?", r -> r.getObject(1, UUID.class), s.accessionNo());
   if (specimen == null) throw new Refused("not_found");
   UUID id = insertResult(c, a, command, specimen, s.entry(), "INBOUND_SUBMISSION", s.sourceSystem(), s.sourceMessageId(), null, null, null, now);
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
   UUID id = insertResult(c, a, command, (UUID) o[1], e, "MANUAL_ENTRY", null, null, resultId, null, null, now);
   k.outbox(c, a, "lab_result", resultId, 2, "lab.result.superseded", command, Map.of("resultId", resultId.toString()));
   k.audit(c, a, ref, command, "lab.result.supersede", "lab_result", resultId, id, d);
   return new Result(id, false);
  });
 }

 /** Second step. decision VERIFIED or RETURNED (return needs a note and sends the result back for re-entry). */
 public Result verify(TrustedAccessContext a, UUID command, UUID resultId, String decision, String note, Instant now) {
  String ref = k.guard(a, "lab:verify");
  if (!"VERIFIED".equals(decision) && !"RETURNED".equals(decision)) throw new Refused("invalid_decision");
  if ((note != null && (note.isBlank() || note.length() > 300)) || ("RETURNED".equals(decision) && note == null)) throw new Refused("invalid_decision");
  String op = "lab.result." + decision.toLowerCase(Locale.ROOT);
  String d = digest(op, resultId.toString(), String.valueOf(note));
  Instant at = now.truncatedTo(ChronoUnit.MICROS);
  return k.tx(c -> {
   UUID done = k.replay(c, command, op, d);
   if (done != null) return new Result(done, true);
   Object[] r = one(c, "SELECT status, entered_by, order_id, patient_id, interpretation, amends_result_id FROM lab_results WHERE result_id = ?",
    x -> new Object[]{x.getString(1), x.getObject(2, UUID.class), x.getObject(3, UUID.class), x.getObject(4, UUID.class), x.getString(5), x.getObject(6, UUID.class)}, resultId);
   if (r == null) throw new Refused("not_found");
   if (!"ENTERED".equals(r[0])) throw new Refused("result_state");
   if (a.actorId().equals(r[1])) throw new Refused("separation_of_duties");
   k.checkPatient(c, a, (UUID) r[3]);
   LabOrderService.lockPanel(c, a, (UUID) r[2]);
   // the database re-checks separation of duties and the LAB_RESULT_VERIFIER qualification in this insert; a concurrent second decision hits the unique key
   exec(c, "INSERT INTO lab_result_verifications (tenant_id,facility_id,verification_id,command_id,result_id,decision,verifier_id,note,verified_at) VALUES (?,?,?,?,?,?,?,?,?)",
    a.tenantId(), a.facilityId(), UUID.randomUUID(), command, resultId, decision, a.actorId(), note, at);
   if ("VERIFIED".equals(decision)) {
    if (exec(c, "UPDATE lab_results SET status='VERIFIED', verified_by=?, verified_at=? WHERE result_id=? AND status='ENTERED'", a.actorId(), at, resultId) != 1) throw new Refused("result_state");
    if (r[5] != null && exec(c, "UPDATE lab_results SET status='AMENDED', closed_by=?, closed_at=? WHERE result_id=? AND status='VERIFIED'", a.actorId(), at, r[5]) != 1) throw new Refused("result_state");
    if (r[4] != null && ((String) r[4]).startsWith("CRITICAL_")) LabCriticalService.create(c, k, a, resultId, (UUID) r[2], (UUID) r[3], (String) r[4], command, at);
   } else {
    if (exec(c, "UPDATE lab_results SET status='RETURNED', closed_by=?, closed_at=? WHERE result_id=? AND status='ENTERED'", a.actorId(), at, resultId) != 1) throw new Refused("result_state");
   }
   LabOrderService.recompute(c, k, a, (UUID) r[2], command, at);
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
   UUID id = insertResult(c, a, command, (UUID) o[1], e, "MANUAL_ENTRY", null, null, null, resultId, reasonCode, now);
   k.audit(c, a, ref, command, "lab.result.amend", "lab_result", resultId, id, d);
   return new Result(id, false);
  });
 }

 /** Results of one order with provenance. Delta / QC are reported as NOT_CONFIGURED: their policies are reviewer-owned and empty. */
 /**
  * Analyser results waiting for review: inbound submissions (source INBOUND_SUBMISSION) still ENTERED, newest first, at most 200,
  * each with its sample's accession number. Read-only; only patients in the caller's scope are listed (row-level security applies too).
  */
 public List<Map<String, Object>> pendingSubmissions(TrustedAccessContext a) {
  k.guard(a, "lab:read");
  return k.tx(c -> {
   List<Map<String, Object>> rows = query(c, "SELECT r.result_id,r.order_id,r.specimen_id,s.accession_no,r.patient_id,r.test_code,r.analyte_code,r.value_kind,r.value_numeric,r.value_text,r.unit,r.method_code,r.observed_at,r.source_system,r.interpretation,r.status,r.entered_at FROM lab_results r JOIN lab_specimens s ON s.tenant_id=r.tenant_id AND s.facility_id=r.facility_id AND s.specimen_id=r.specimen_id WHERE r.source='INBOUND_SUBMISSION' AND r.status='ENTERED' ORDER BY r.entered_at DESC, r.result_id LIMIT 200",
    LabRows.map("resultId", "orderId", "specimenId", "accessionNo", "patientId", "testCode", "analyteCode", "valueKind", "valueNumeric", "valueText", "unit", "methodCode", "observedAt", "sourceSystem", "interpretation", "status", "enteredAt"));
   List<Map<String, Object>> out = new ArrayList<>();
   for (var m : rows) {
    Object p = m.get("patientId");
    UUID patient = p instanceof UUID u ? u : p == null ? null : UUID.fromString(p.toString());
    if (patient == null || !inScope(a, patient)) continue;
    if (m.get("interpretation") == null) m.put("interpretation", "NOT_EVALUATED");
    out.add(m);
   }
   return out;
  });
 }

 public Map<String, Object> forOrder(TrustedAccessContext a, UUID orderId) {
  k.guard(a, "lab:read");
  return k.tx(c -> {
   UUID patient = one(c, "SELECT patient_id FROM lab_orders WHERE order_id = ?", r -> r.getObject(1, UUID.class), orderId);
   if (patient == null || !inScope(a, patient)) throw new Refused("not_found");
   List<Map<String, Object>> rows = query(c, "SELECT r.result_id,r.specimen_id,r.test_code,r.analyte_code,r.value_kind,r.value_numeric,r.value_text,r.unit,r.method_code,r.observed_at,r.source,r.source_system,r.interpretation,r.reference_policy_id,r.critical_policy_id,r.status,r.supersedes_id,r.amends_result_id,r.amendment_reason_code,r.entered_by,r.entered_at,r.verified_by,r.verified_at,c.lower_bound,c.upper_bound FROM lab_results r LEFT JOIN lab_config_versions c ON c.tenant_id=r.tenant_id AND c.facility_id=r.facility_id AND c.config_id=r.reference_policy_id WHERE r.order_id = ? ORDER BY r.entered_at, r.result_id",
    LabRows.map("resultId", "specimenId", "testCode", "analyteCode", "valueKind", "valueNumeric", "valueText", "unit", "methodCode", "observedAt", "source", "sourceSystem", "interpretation", "referencePolicyId", "criticalPolicyId", "status", "supersedesId", "amendsResultId", "amendmentReasonCode", "enteredBy", "enteredAt", "verifiedBy", "verifiedAt", "referenceLower", "referenceUpper"), orderId);
   for (var m : rows) if (m.get("interpretation") == null) m.put("interpretation", "NOT_EVALUATED");
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("results", rows);
   out.put("deltaCheck", "NOT_CONFIGURED");
   // Quality control is recorded since V512: say so when this facility has runs, rather than the old NOT_CONFIGURED.
   out.put("qualityControl", one(c, "SELECT 1 FROM lab_qc_runs LIMIT 1", r -> 1) == null ? "NOT_CONFIGURED" : "RECORDED");
   return out;
  });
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
