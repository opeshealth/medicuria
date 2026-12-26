package org.medicuria.laboratory;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.api.WardTeamReads;
import org.medicuria.security.TrustedAccessContext;

/**
 * Tells the people who wait for a result that it is there. The ordering doctor hears when the whole order is validated, and before that for each sample whose
 * tests are all validated while another sample is still missing: that is the moment the results enter the doctor's lists, whether or not the laboratory presses Release afterwards (LabNotificationRelay then sends nothing more for the release).
 * The doctor now responsible for the visit, a colleague who follows the result and, for a patient in a bed, the nurses on duty hear as well ({@link LabFollowers}). Written in the transaction of the validation.
 */
final class LabReadyNotices {
 static final String READY = "lab.notice.results_ready", WARD = "lab.notice.ward_results_ready", WARD_CORRECTED = "lab.notice.ward_results_corrected";
 private LabReadyNotices() {}

 /** aggregate_id is the order, so the release can find it, and one order never gives two of them (unique key of the outbox). */
 static void validated(Connection c, LabKernel k, TrustedAccessContext a, UUID order, UUID patient, UUID doctor, UUID correlation) throws SQLException {
  k.outbox(c, a, "lab_notice", order, 1, READY, correlation, Map.of("orderId", order.toString(), "recipientId", doctor.toString()));
  ward(c, k, a, order, patient, doctor, 1, WARD, correlation);
 }
 /**
  * One sample of an order that still waits for another: every test of this sample is validated, so the doctor and the ward are told of it now and not when the
  * last sample is done. Told once for each sample; aggregate_id is the sample, so the notice of the whole order (above) stays its own.
  */
 static void sampleValidated(Connection c, LabKernel k, TrustedAccessContext a, UUID order, UUID specimen, UUID patient, UUID doctor, UUID correlation) throws SQLException {
  if (!sampleDone(c, order, specimen)) return;
  k.outboxOnce(c, a, "lab_notice", specimen, 1, READY, correlation, Map.of("orderId", order.toString(), "recipientId", doctor.toString()));
  for (var member : LabFollowers.of(c, a, order, patient)) {
   if (member.staff().equals(doctor)) continue;
   k.outboxOnce(c, a, "lab_notice", UUID.nameUUIDFromBytes((specimen + "|" + member.staff()).getBytes(StandardCharsets.UTF_8)), 1, WARD, correlation,
    Map.of("orderId", order.toString(), "recipientId", member.staff().toString(), "nurse", String.valueOf(member.nurse())));
  }
 }
 /** Whether every test of the order that needs this sample is validated or closed. */
 private static boolean sampleDone(Connection c, UUID order, UUID specimen) throws SQLException {
  return Boolean.TRUE.equals(LabKernel.one(c, "SELECT count(*) > 0 AND bool_and(lab_test_complete(i.tenant_id, i.facility_id, i.order_id, i.test_code, false) OR EXISTS (SELECT 1 FROM lab_test_closures x WHERE x.tenant_id=i.tenant_id AND x.facility_id=i.facility_id AND x.order_id=i.order_id AND x.test_code=i.test_code)) "
   + "FROM lab_specimens s JOIN lab_order_items i ON i.tenant_id=s.tenant_id AND i.facility_id=s.facility_id AND i.order_id=s.order_id "
   + "JOIN lab_config_versions v ON v.tenant_id=i.tenant_id AND v.facility_id=i.facility_id AND v.config_id=i.test_config_id AND v.specimen_type_code=s.specimen_type_code WHERE s.specimen_id = ? AND s.order_id = ?",
   r -> r.getBoolean(1), specimen, order));
 }
 /** A sample of an unfinished order whose doctor was told, or null: its release needs no second message (LabNotificationRelay). */
 static UUID toldSample(Connection c, UUID order) throws SQLException {
  for (UUID s : LabKernel.query(c, "SELECT specimen_id FROM lab_specimens WHERE order_id = ? AND status = 'RECEIVED' ORDER BY created_at, specimen_id", r -> r.getObject(1, UUID.class), order))
   if (sampleDone(c, order, s)) return s;
  return null;
 }
 /** version is the version of the corrected report: each correction tells the ward again. The ordering doctor hears through lab.report.amended. */
 static void corrected(Connection c, LabKernel k, TrustedAccessContext a, UUID order, UUID patient, UUID doctor, int version, UUID correlation) throws SQLException {
  ward(c, k, a, order, patient, doctor, version, WARD_CORRECTED, correlation);
 }
 /** A rejected sample is drawn again at the bed: the nurses on duty there are told, with the hospital's own words for the reason. */
 static void rejected(Connection c, LabKernel k, TrustedAccessContext a, UUID order, UUID patient, UUID specimen, String reason, UUID correlation) throws SQLException {
  for (var member : WardTeamReads.onDutyFor(c, a.tenantId(), a.facilityId(), patient, Instant.now())) {
   if (!member.nurse()) continue;
   k.outbox(c, a, "lab_notice", UUID.nameUUIDFromBytes((specimen + "|" + member.staff()).getBytes(StandardCharsets.UTF_8)), 1, "lab.notice.specimen_rejected", correlation,
    Map.of("orderId", order.toString(), "specimenId", specimen.toString(), "recipientId", member.staff().toString(), "nurse", "true", "reason", reason));
  }
 }
 private static void ward(Connection c, LabKernel k, TrustedAccessContext a, UUID order, UUID patient, UUID doctor, int version, String type, UUID correlation) throws SQLException {
  for (var member : LabFollowers.of(c, a, order, patient)) {
   if (member.staff().equals(doctor)) continue;
   UUID each = UUID.nameUUIDFromBytes((order + "|" + member.staff()).getBytes(StandardCharsets.UTF_8));
   k.outbox(c, a, "lab_notice", each, version, type, correlation,
    Map.of("orderId", order.toString(), "recipientId", member.staff().toString(), "nurse", String.valueOf(member.nurse())));
  }
 }
}
