package org.medicuria.laboratory;

import static org.medicuria.laboratory.LabKernel.*;

import java.sql.Connection;
import java.time.Instant;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * M11 slice 5: report release and amendment (FHIR R4 DiagnosticReport shape). A report contains only VERIFIED results of its own order and is immutable
 * once released. An amendment is a NEW report version that points at the report it amends and carries a reason; the original is never touched
 * (database triggers refuse UPDATE/DELETE). The signed, rendered document is owned by M31: this module links to it BY REFERENCE only
 * (document id + version + content digest of the M31 lineage record) and never stores or renders signatures or templates. Affected recipients are
 * re-notified through the outbox event {@code lab.report.amended} (M37 delivery).
 */
public final class LabReportService {
 private final LabKernel k;

 public LabReportService(LabKernel k) { this.k = Objects.requireNonNull(k); }

 public record Lineage(UUID documentId, Integer documentVersion, String contentDigest) {
  void check() {
   boolean all = documentId != null && documentVersion != null && contentDigest != null, none = documentId == null && documentVersion == null && contentDigest == null;
   if (!(all || none) || (all && (documentVersion < 1 || !contentDigest.matches("^[0-9a-f]{64}$")))) throw new Refused("invalid_lineage");
  }
 }

 private static List<UUID> currentVerified(Connection c, UUID orderId) throws java.sql.SQLException {
  return query(c, "SELECT result_id FROM lab_results WHERE order_id = ? AND status = 'VERIFIED' ORDER BY test_code, analyte_code, result_id", r -> r.getObject(1, UUID.class), orderId);
 }

 /** Whether a report may go out now (V1510): something is verified, every test with a verified value is complete, and no test whose sample is in the laboratory is left without one. The database checks the same at the insert. */
 static boolean reportable(Connection c, TrustedAccessContext a, UUID orderId, boolean correction) throws java.sql.SQLException {
  return Boolean.TRUE.equals(one(c, "SELECT lab_order_reportable(?,?,?,?)", r -> r.getBoolean(1), a.tenantId(), a.facilityId(), orderId, correction));
 }

 /** First release (version 1): every verified value of the order. A test whose sample is still missing follows as version 2 (V1510). */
 public Result release(TrustedAccessContext a, UUID command, UUID orderId, Lineage m31, Instant now) {
  String ref = LabSettingsService.guardValidator(k, a, "lab:release"); // the right, or a job the hospital picked (lab.validatorJobs)
  if (m31 == null) m31 = new Lineage(null, null, null);
  m31.check();
  Lineage link = m31;
  String d = digest("lab.report.release", orderId.toString(), String.valueOf(link.documentId()), String.valueOf(link.documentVersion()), String.valueOf(link.contentDigest()));
  return k.tx(c -> {
   LabSettingsService.requireValidator(c, a, "lab:release");
   UUID done = k.replay(c, command, "lab.report.release", d);
   if (done != null) return new Result(done, true);
   LabOrderService.lockPanel(c, a, orderId);
   Object[] o = one(c, "SELECT status, patient_id, ordering_clinician_id FROM lab_orders WHERE order_id = ?", r -> new Object[]{r.getString(1), r.getObject(2, UUID.class), r.getObject(3, UUID.class)}, orderId);
   if (o == null) throw new Refused("not_found");
   k.checkPatient(c, a, (UUID) o[1]);
   if (!reportable(c, a, orderId, false)) throw new Refused("results_incomplete");
   if (one(c, "SELECT 1 FROM lab_reports WHERE order_id = ?", r -> 1, orderId) != null) throw new Refused("report_already_exists");
   List<UUID> results = currentVerified(c, orderId);
   if (results.isEmpty()) throw new Refused("results_incomplete");
   UUID id = UUID.randomUUID();
   var as = LabSettingsService.requireRelease(c, a); // lab.resultReleaseRoles (V1178), lab.validatorJobs (V1644)
   exec(c, "INSERT INTO lab_reports (tenant_id,facility_id,report_id,command_id,order_id,patient_id,recipient_id,report_version,m31_document_id,m31_document_version,m31_content_digest,released_by,released_at,as_supervisor,validator_job) VALUES (?,?,?,?,?,?,?,1,?,?,?,?,?,?,?)",
    a.tenantId(), a.facilityId(), id, command, orderId, o[1], o[2], link.documentId(), link.documentVersion(), link.contentDigest(), a.actorId(), now, as.supervisor(), as.job());
   for (UUID rid : results) exec(c, "INSERT INTO lab_report_results (tenant_id,facility_id,report_id,result_id) VALUES (?,?,?,?)", a.tenantId(), a.facilityId(), id, rid);
   Map<String, String> told = new HashMap<>(Map.of("reportId", id.toString(), "orderId", orderId.toString(), "patientId", o[1].toString(), "recipientId", o[2].toString()));
   UUID sample = "VERIFIED".equals(o[0]) ? null : LabReadyNotices.toldSample(c, orderId);
   if (sample != null) told.put("toldSampleId", sample.toString());
   k.outbox(c, a, "lab_report", id, 1, "lab.report.released", command, told);
   k.audit(c, a, ref, command, "lab.report.release", "lab_report", id, id, d);
   return new Result(id, false);
  });
 }

 /**
  * Amendment of the LATEST report of an order. At least one result of the amended report must have been replaced by a VERIFIED amendment (amend + verify run on
  * the result first, which closes the replaced result AMENDED; a value corrected twice before the new report is released counts too), or a line left empty at the release must have a verified value since; the new version contains the order's current verified results. The original report row and its result links are untouched.
  */
 public Result amend(TrustedAccessContext a, UUID command, UUID reportId, String reasonCode, String note, Lineage m31, Instant now) {
  String ref = LabSettingsService.guardValidator(k, a, "lab:amend"); // a corrected report is a release: a picked job may send it, and correct no value
  if (reasonCode == null || !REASON.matcher(reasonCode).matches() || (note != null && (note.isBlank() || note.length() > 300))) throw new Refused("invalid_reason");
  if (m31 == null) m31 = new Lineage(null, null, null);
  m31.check();
  Lineage link = m31;
  String d = digest("lab.report.amend", reportId.toString(), reasonCode, String.valueOf(note), String.valueOf(link.documentId()), String.valueOf(link.documentVersion()), String.valueOf(link.contentDigest()));
  return k.tx(c -> {
   LabSettingsService.requireValidator(c, a, "lab:amend");
   UUID done = k.replay(c, command, "lab.report.amend", d);
   if (done != null) return new Result(done, true);
   Object[] p = one(c, "SELECT order_id, patient_id, recipient_id, report_version FROM lab_reports WHERE report_id = ?", r -> new Object[]{r.getObject(1, UUID.class), r.getObject(2, UUID.class), r.getObject(3, UUID.class), r.getInt(4)}, reportId);
   if (p == null) throw new Refused("not_found");
   k.checkPatient(c, a, (UUID) p[1]);
   LabOrderService.lockPanel(c, a, (UUID) p[0]);
   if (one(c, "SELECT 1 FROM lab_reports WHERE amends_report_id = ?", r -> 1, reportId) != null) throw new Refused("report_already_exists");
   Integer replaced = one(c, "SELECT count(*)::int FROM lab_results o JOIN lab_report_results rr ON rr.tenant_id=o.tenant_id AND rr.facility_id=o.facility_id AND rr.result_id=o.result_id WHERE rr.report_id = ? AND o.status = 'AMENDED'", r -> r.getInt(1), reportId);
   // A line that was empty at the release (V1213) and measured later also needs a new report version; otherwise its verified value would never reach the doctor.
   boolean late = one(c, "SELECT 1 FROM lab_results o WHERE o.order_id = ? AND o.status = 'VERIFIED' AND o.amends_result_id IS NULL AND NOT EXISTS (SELECT 1 FROM lab_report_results rr WHERE rr.tenant_id=o.tenant_id AND rr.facility_id=o.facility_id AND rr.report_id = ? AND rr.result_id=o.result_id) LIMIT 1", r -> 1, p[0], reportId) != null;
   if ((replaced == null || replaced == 0) && !late) throw new Refused("no_verified_amendment");
   if (!reportable(c, a, (UUID) p[0], true)) throw new Refused("results_incomplete");
   List<UUID> results = currentVerified(c, (UUID) p[0]);
   UUID id = UUID.randomUUID();
   int version = ((Integer) p[3]) + 1;
   var as = LabSettingsService.requireRelease(c, a); // a corrected report is a release too
   exec(c, "INSERT INTO lab_reports (tenant_id,facility_id,report_id,command_id,order_id,patient_id,recipient_id,report_version,amends_report_id,amendment_reason_code,amendment_note,m31_document_id,m31_document_version,m31_content_digest,released_by,released_at,as_supervisor,validator_job) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(), a.facilityId(), id, command, p[0], p[1], p[2], version, reportId, reasonCode, note == null ? null : note.strip(), link.documentId(), link.documentVersion(), link.contentDigest(), a.actorId(), now, as.supervisor(), as.job());
   for (UUID rid : results) exec(c, "INSERT INTO lab_report_results (tenant_id,facility_id,report_id,result_id) VALUES (?,?,?,?)", a.tenantId(), a.facilityId(), id, rid);
   k.outbox(c, a, "lab_report", id, version, "lab.report.amended", command, Map.of("reportId", id.toString(), "amendsReportId", reportId.toString(), "orderId", p[0].toString(), "patientId", p[1].toString(), "recipientId", p[2].toString()));
   LabReadyNotices.corrected(c, k, a, (UUID) p[0], (UUID) p[1], (UUID) p[2], version, command);
   k.audit(c, a, ref, command, "lab.report.amend", "lab_report", reportId, id, d);
   return new Result(id, false);
  });
 }

 /**
  * Closed-loop acknowledgement of one released report version by a clinician who orders laboratory work (lab:order) and has the patient in scope: the
  * clinician records that they have read it. One acknowledgement per version; an amended report is a new version and needs its own. A second command for a
  * version that is already acknowledged answers as a replay with the existing record (the acknowledgement is not repeated or overwritten).
  * Only the LATEST version of an order can be acknowledged: an older version was replaced and is not what the clinician must act on.
  */
 public Result acknowledge(TrustedAccessContext a, UUID command, UUID reportId, String note, Instant now) {
  String ref = k.guard(a, "lab:order");
  if (note != null && (note.isBlank() || note.length() > 300)) throw new Refused("invalid_note");
  String d = digest("lab.report.acknowledge", reportId.toString(), String.valueOf(note));
  Instant at = now.truncatedTo(java.time.temporal.ChronoUnit.MICROS);
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.report.acknowledge", d);
   if (done != null) return new Result(done, true);
   Object[] p = one(c, "SELECT order_id, patient_id, recipient_id FROM lab_reports WHERE report_id = ?", r -> new Object[]{r.getObject(1, UUID.class), r.getObject(2, UUID.class), r.getObject(3, UUID.class)}, reportId);
   if (p == null) throw new Refused("not_found");
   k.checkOrderReader(c, a, (UUID) p[1], (UUID) p[2]);
   if (one(c, "SELECT 1 FROM lab_reports WHERE amends_report_id = ?", r -> 1, reportId) != null) throw new Refused("report_superseded");
   if (one(c, "SELECT 1 FROM lab_report_acknowledgements WHERE report_id = ?", r -> 1, reportId) != null) return new Result(reportId, true);
   exec(c, "INSERT INTO lab_report_acknowledgements (tenant_id,facility_id,report_id,command_id,patient_id,acknowledged_by,acknowledged_at,note) VALUES (?,?,?,?,?,?,?,?)",
    a.tenantId(), a.facilityId(), reportId, command, p[1], a.actorId(), at, note == null ? null : note.strip());
   k.audit(c, a, ref, command, "lab.report.acknowledge", "lab_report", reportId, reportId, d);
   return new Result(reportId, false);
  });
 }

 /** Whole lineage of an order's reports, oldest first, each with its result ids and its acknowledgement (null until a clinician records one). */
 public List<Map<String, Object>> forOrder(TrustedAccessContext a, UUID orderId) {
  k.guard(a, "lab:read");
  return k.tx(c -> {
   UUID[] who = one(c, "SELECT patient_id, ordering_clinician_id FROM lab_orders WHERE order_id = ?", r -> new UUID[]{r.getObject(1, UUID.class), r.getObject(2, UUID.class)}, orderId);
   if (who == null || !mayReadOrder(c, a, who[0], who[1])) throw new Refused("not_found");
   UUID patient = who[0];
   List<Map<String, Object>> reports = query(c, "SELECT p.report_id,p.report_version,p.amends_report_id,p.amendment_reason_code,p.amendment_note,p.m31_document_id,p.m31_document_version,p.m31_content_digest,p.released_by,p.released_at,"
    + "k.acknowledged_by,k.acknowledged_at,k.note FROM lab_reports p LEFT JOIN lab_report_acknowledgements k ON k.tenant_id = p.tenant_id AND k.facility_id = p.facility_id AND k.report_id = p.report_id WHERE p.order_id = ? ORDER BY p.report_version",
    LabRows.map("reportId", "reportVersion", "amendsReportId", "amendmentReasonCode", "amendmentNote", "m31DocumentId", "m31DocumentVersion", "m31ContentDigest", "releasedBy", "releasedAt", "acknowledgedBy", "acknowledgedAt", "acknowledgementNote"), orderId);
   for (var rep : reports) {
    // Lines of the ordered tests that this report version has no value for (V1213): every reader shows and prints them as "Not reported".
    // state: CLOSED (the laboratory no longer waits for the test), TO_FOLLOW (no line of the test is in this report yet) or NOT_REPORTED (an empty line of a reported test).
    rep.put("notReported", query(c, "SELECT i.test_code, u.a, CASE WHEN EXISTS (SELECT 1 FROM lab_test_closures x WHERE x.tenant_id=i.tenant_id AND x.facility_id=i.facility_id AND x.order_id=i.order_id AND x.test_code=i.test_code) THEN 'CLOSED' "
     + "WHEN EXISTS (SELECT 1 FROM lab_report_results x JOIN lab_results r ON r.tenant_id=x.tenant_id AND r.facility_id=x.facility_id AND r.result_id=x.result_id WHERE x.report_id = ? AND r.test_code=i.test_code) THEN 'NOT_REPORTED' ELSE 'TO_FOLLOW' END FROM lab_order_items i JOIN lab_config_versions v ON v.tenant_id=i.tenant_id AND v.facility_id=i.facility_id AND v.config_id=i.test_config_id "
     + "CROSS JOIN LATERAL unnest(v.required_analytes) WITH ORDINALITY u(a,n) WHERE i.order_id = ? AND NOT EXISTS (SELECT 1 FROM lab_report_results x JOIN lab_results r ON r.tenant_id=x.tenant_id AND r.facility_id=x.facility_id AND r.result_id=x.result_id "
     + "WHERE x.report_id = ? AND r.test_code=i.test_code AND r.analyte_code=u.a) ORDER BY i.test_code, u.n", LabRows.map("testCode", "analyteCode", "state"), UUID.fromString((String) rep.get("reportId")), orderId, UUID.fromString((String) rep.get("reportId"))));
    rep.put("resultIds", query(c, "SELECT result_id FROM lab_report_results WHERE report_id = ? ORDER BY result_id", r -> r.getObject(1).toString(), UUID.fromString((String) rep.get("reportId"))));
   }
   // Names for the signature lines of the printed report; null when the person is not in the staff register.
   LabOrderService.putStaffNames(c, reports, "releasedBy", "releasedByName", "acknowledgedBy", "acknowledgedByName");
   if (!reports.isEmpty()) org.medicuria.persistence.RecordReadAudit.write(c, a, patient, "lab_result:read");
   return reports;
  });
 }
}
