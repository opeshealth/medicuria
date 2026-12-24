package org.medicuria.laboratory;

import static org.medicuria.laboratory.LabKernel.*;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.api.VisitDoctorReads;
import org.medicuria.facility.api.WardTeamReads.Member;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

/**
 * Who hears about an order besides the doctor who asked: the doctor now responsible for the visit, a colleague who accepted to follow the result, and the
 * ward of a patient in a bed. After a handover the doctor who asked may be at home. The message to that doctor is written elsewhere and never replaced.
 */
final class LabFollowers {
 static final String CRITICAL = "lab.notice.critical_team";
 private LabFollowers() {}

 /** Everybody to tell, each person once, the doctors first; never the doctor who asked. */
 static List<Member> of(Connection c, TrustedAccessContext a, UUID order, UUID patient) throws SQLException {
  UUID[] o = one(c, "SELECT ordering_clinician_id, encounter_id FROM lab_orders WHERE order_id = ?", r -> new UUID[]{r.getObject(1, UUID.class), r.getObject(2, UUID.class)}, order);
  Map<UUID, Member> out = new LinkedHashMap<>();
  for (UUID colleague : accepted(c, order)) out.put(colleague, new Member(colleague, false));
  for (Member m : VisitDoctorReads.withWard(c, a.tenantId(), a.facilityId(), patient, o == null ? null : o[1], Instant.now())) out.putIfAbsent(m.staff(), m);
  if (o != null) out.remove(o[0]);
  return List.copyOf(out.values());
 }
 /** The person who follows each test now, from the newest step of its follow-up; an order nobody took over has none. */
 private static List<UUID> accepted(Connection c, UUID order) throws SQLException {
  return query(c, "SELECT DISTINCT h.owner_id FROM lab_order_items i JOIN LATERAL (SELECT x.owner_id FROM lab_expected_result_actions x WHERE x.tenant_id = i.tenant_id AND x.facility_id = i.facility_id AND x.item_id = i.item_id "
   + "ORDER BY x.revision DESC LIMIT 1) h ON true WHERE i.order_id = ? ORDER BY 1", r -> r.getObject(1, UUID.class), order);
 }

 /** The same notice as the ordering doctor's, once more for each other doctor. The nurses are not told here. */
 static void also(Connection c, LabKernel k, TrustedAccessContext a, UUID order, String type, UUID correlation, Map<String, String> payload) throws SQLException {
  UUID patient = one(c, "SELECT patient_id FROM lab_orders WHERE order_id = ?", r -> r.getObject(1, UUID.class), order);
  for (Member m : of(c, a, order, patient)) {
   if (m.nurse()) continue;
   var copy = new HashMap<>(payload);
   copy.put("recipientId", m.staff().toString());
   k.outbox(c, a, "lab_notice", UUID.randomUUID(), 1, type, correlation, Map.copyOf(copy));
  }
 }

 /**
  * A critical value reaches the other doctors and the nurses of the ward at the same moment as the doctor who asked. The hospital chooses with two settings;
  * the doctor who asked is always told. One alert gives each person one message, whatever is repeated.
  */
 static void critical(Connection c, LabKernel k, TrustedAccessContext a, UUID notification, UUID order, UUID patient, boolean validated, UUID correlation) throws SQLException {
  boolean doctors = WorkflowRules.on(c, a, WorkflowRule.LAB_CRITICAL_TELLS_RESPONSIBLE_DOCTOR), nurses = WorkflowRules.on(c, a, WorkflowRule.LAB_CRITICAL_TELLS_WARD_NURSES);
  if (!doctors && !nurses) return;
  for (Member m : of(c, a, order, patient)) {
   if (!(m.nurse() ? nurses : doctors)) continue;
   UUID each = UUID.nameUUIDFromBytes((notification + "|" + m.staff()).getBytes(StandardCharsets.UTF_8));
   k.outbox(c, a, "lab_notice", each, 1, CRITICAL, correlation, Map.of("orderId", order.toString(), "notificationId", notification.toString(), "recipientId", m.staff().toString(),
    "nurse", String.valueOf(m.nurse()), "validated", String.valueOf(validated)));
  }
 }
}
