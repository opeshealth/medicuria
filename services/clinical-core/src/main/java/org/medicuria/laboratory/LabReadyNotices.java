package org.medicuria.laboratory;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.api.WardTeamReads;
import org.medicuria.security.TrustedAccessContext;

/**
 * Tells the people who wait for a result that it is there. The ordering doctor hears once, when the whole order is validated: that is the moment the
 * order enters the doctor's lists, whether or not the laboratory presses Release afterwards (LabNotificationRelay then sends nothing more for the release).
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
