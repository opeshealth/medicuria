package org.medicuria.laboratory;

import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.laboratory.LabFixture.*;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.security.TrustedAccessContext;

/** Order-flow setting (V498): a laboratory order is accepted as it is placed unless the hospital turned that off. Synthetic content only. */
final class LabOrderFlowPgIntegrationTest {
 private final LabFixture fx = new LabFixture();
 private final UUID maker = UUID.randomUUID(), checker = UUID.randomUUID(), tech = UUID.randomUUID(), tech2 = UUID.randomUUID();
 private void setting(long version, boolean autoAccept) throws Exception {
  try (var c = admin()) {
   exec(c, "INSERT INTO clinical_order_flow_settings(tenant_id,facility_id,version,command_id,lab_auto_accept,imaging_walk_in,reason_code,changed_by,changed_at) VALUES(?,?,?,gen_random_uuid(),?,true,'HOSPITAL_CHOICE',gen_random_uuid(),now())",
    fx.tenant, fx.fac, version, autoAccept);
  }
 }
 /** A doctor: may order and read, holds no laboratory bench right. */
 private TrustedAccessContext doctor(UUID actor, UUID patient) { return new TrustedAccessContext(fx.tenant, fx.fac, actor, Set.of("lab:order", "lab:read"), Set.of(patient)); }
 private UUID order(UUID doctor, UUID patient) {
  var d = doctor(doctor, patient);
  return new LabOrderService(fx.kernel(d)).createOrder(d, UUID.randomUUID(), new LabOrderService.NewOrder(patient, UUID.randomUUID(), "ROUTINE", List.of("SYN-T1"), null, null), Instant.now()).id();
 }

 @Test void theDoctorsOrderIsReadyToCollectAtOnceAndTheHospitalCanTurnThatOff() throws Exception {
  Assumptions.assumeTrue(LabFixture.enabled());
  fx.seed();
  fx.configure(maker, checker, "TEST", LabFixture.test("SYN-T1", "SYN-SPECIMEN"));
  // The fixture starts with the setting off: the order waits for the laboratory.
  UUID doctor = UUID.randomUUID(), patient = fx.patient();
  UUID waiting = order(doctor, patient);
  assertEquals("REQUESTED", scalar("SELECT status FROM lab_orders WHERE order_id=?", waiting));
  assertEquals(0, count("SELECT count(*) FROM lab_specimens WHERE order_id=?", waiting));

  // The hospital turns it on (the product default when no setting was ever saved).
  setting(2, true);
  UUID cmd = UUID.randomUUID();
  var d = doctor(doctor, patient);
  var svc = new LabOrderService(fx.kernel(d));
  var no = new LabOrderService.NewOrder(patient, UUID.randomUUID(), "STAT", List.of("SYN-T1"), null, null);
  UUID ready = svc.createOrder(d, cmd, no, Instant.now()).id();
  assertEquals("ACCEPTED", scalar("SELECT status FROM lab_orders WHERE order_id=?", ready));
  assertEquals("2", scalar("SELECT version::text FROM lab_orders WHERE order_id=?", ready));
  assertEquals(doctor.toString(), scalar("SELECT accepted_by::text FROM lab_orders WHERE order_id=?", ready));
  assertEquals(1, count("SELECT count(*) FROM lab_specimens WHERE order_id=? AND status='AWAITING_COLLECTION'", ready));
  assertEquals(1, count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='lab.order.accepted'", ready));
  // The same command again is the same order, with no second specimen.
  assertTrue(svc.createOrder(d, cmd, no, Instant.now()).replayed());
  assertEquals(1, count("SELECT count(*) FROM lab_specimens WHERE order_id=?", ready));
  // The laboratory's own Accept on it is refused as already done, and the bench steps are unchanged: collection, then receipt by a second person.
  var t = fx.ctx(tech);
  var lab = new LabOrderService(fx.kernel(t));
  assertEquals("order_state", refusal(() -> lab.accept(t, UUID.randomUUID(), ready, Instant.now())));
  String[] sp = specimenOf(ready);
  lab.collect(t, UUID.randomUUID(), UUID.fromString(sp[0]), new LabOrderService.Collection(List.of("NAME", "BIRTH_DATE"), sp[1], "SYN-CONTAINER", Instant.now()), Instant.now());
  assertEquals("COLLECTED", scalar("SELECT status FROM lab_specimens WHERE specimen_id=?", UUID.fromString(sp[0])));
  // The doctor still cannot accept an order by hand: that right stays with the laboratory.
  assertNotNull(refusal(() -> svc.accept(d, UUID.randomUUID(), waiting, Instant.now())));

  // Off again: the next order waits.
  setting(3, false);
  assertEquals("REQUESTED", scalar("SELECT status FROM lab_orders WHERE order_id=?", order(doctor, patient)));
  // Settings are append-only.
  try (var c = admin()) { assertThrows(java.sql.SQLException.class, () -> exec(c, "UPDATE clinical_order_flow_settings SET lab_auto_accept=true WHERE tenant_id=?", fx.tenant)); }
 }

 /** The laboratory desk enters the paper of an outside doctor, and a doctor says where a request came from: both are saved, and repeated without a second order. */
 @Test void aPaperRequestOfAnOutsideDoctorAndARequestThatNamesItsUnitAreSaved() throws Exception {
  Assumptions.assumeTrue(LabFixture.enabled());
  fx.seed();
  fx.configure(maker, checker, "TEST", LabFixture.test("SYN-T1", "SYN-SPECIMEN"));
  setting(2, true);
  UUID patient = fx.patient();
  var desk = new TrustedAccessContext(fx.tenant, fx.fac, UUID.randomUUID(), Set.of("lab:outside_request", "lab:read"), Set.of(patient));
  var doctor = doctor(UUID.randomUUID(), patient);
  var paper = new LabOrderService.NewOrder(patient, UUID.randomUUID(), "ROUTINE", List.of("SYN-T1"), null, null, null, "SYNTHETIC outside doctor", "+237 600 000 000");
  var unit = new LabOrderService.NewOrder(patient, UUID.randomUUID(), "ROUTINE", List.of("SYN-T1"), null, null, "SYNTHETIC clinic");
  UUID paperCommand = UUID.randomUUID(), unitCommand = UUID.randomUUID();
  UUID first = new LabOrderService(fx.kernel(desk)).createOrder(desk, paperCommand, paper, Instant.now()).id();
  UUID second = new LabOrderService(fx.kernel(doctor)).createOrder(doctor, unitCommand, unit, Instant.now()).id();
  assertEquals("SYNTHETIC outside doctor", scalar("SELECT outside_doctor_name FROM lab_orders WHERE order_id=?", first));
  assertEquals("SYNTHETIC clinic", scalar("SELECT requesting_unit FROM lab_orders WHERE order_id=?", second));
  assertTrue(new LabOrderService(fx.kernel(desk)).createOrder(desk, paperCommand, paper, Instant.now()).replayed());
  assertTrue(new LabOrderService(fx.kernel(doctor)).createOrder(doctor, unitCommand, unit, Instant.now()).replayed());
 }

 @Test void theAdministratorChangesTheSettingsOnTheRestrictedRoleAndEveryChangeIsAVersion() throws Exception {
  Assumptions.assumeTrue(LabFixture.enabled());
  fx.seed();
  UUID adminId = UUID.randomUUID();
  var admin = new TrustedAccessContext(fx.tenant, fx.fac, adminId, Set.of(org.medicuria.orderflow.OrderFlowSettings.CHANGE), Set.of());
  var k = fx.kernel(admin);
  // The fixture stored version 1 (both off).
  assertEquals(1L, k.tx(org.medicuria.orderflow.OrderFlowSettings::view).get("version"));
  UUID cmd = UUID.randomUUID();
  var first = k.tx(c -> org.medicuria.orderflow.OrderFlowSettings.change(c, admin, cmd, 1L, true, false, "HOSPITAL_POLICY", Instant.now()));
  assertEquals(2L, first.version()); assertFalse(first.replayed());
  // The same command again is the same change; with other values it is refused.
  assertTrue(k.tx(c -> org.medicuria.orderflow.OrderFlowSettings.change(c, admin, cmd, 1L, true, false, "HOSPITAL_POLICY", Instant.now())).replayed());
  assertThrows(RuntimeException.class, () -> k.tx(c -> org.medicuria.orderflow.OrderFlowSettings.change(c, admin, cmd, 1L, false, false, "HOSPITAL_POLICY", Instant.now())));
  // A change made from an older view is refused; one made "on top of what is in force" (the settings panel's form) is the next version.
  var stale = assertThrows(org.medicuria.orderflow.OrderFlowSettings.Refused.class, () -> k.tx(c -> org.medicuria.orderflow.OrderFlowSettings.change(c, admin, UUID.randomUUID(), 1L, true, true, "CORRECTION", Instant.now())));
  assertEquals("stale_revision", stale.code());
  assertEquals(3L, k.tx(c -> org.medicuria.orderflow.OrderFlowSettings.change(c, admin, UUID.randomUUID(), null, true, true, "CORRECTION", Instant.now())).version());
  var view = k.tx(org.medicuria.orderflow.OrderFlowSettings::view);
  assertEquals(true, view.get("labAutoAccept")); assertEquals(true, view.get("imagingWalkIn")); assertEquals(adminId.toString(), view.get("changedBy")); assertEquals("CORRECTION", view.get("reasonCode"));
  assertEquals(3, count("SELECT count(*) FROM clinical_order_flow_settings WHERE tenant_id=? AND facility_id=?", fx.tenant, fx.fac));
  // Without the right, nothing is stored; a bad reason is refused.
  var doctor = new TrustedAccessContext(fx.tenant, fx.fac, UUID.randomUUID(), Set.of("lab:order", "lab:read"), Set.of());
  assertEquals("permission_denied", assertThrows(org.medicuria.orderflow.OrderFlowSettings.Refused.class, () -> fx.kernel(doctor).tx(c -> org.medicuria.orderflow.OrderFlowSettings.change(c, doctor, UUID.randomUUID(), null, false, false, "HOSPITAL_POLICY", Instant.now()))).code());
  assertEquals("invalid_settings", assertThrows(org.medicuria.orderflow.OrderFlowSettings.Refused.class, () -> k.tx(c -> org.medicuria.orderflow.OrderFlowSettings.change(c, admin, UUID.randomUUID(), null, false, false, "because", Instant.now()))).code());
  // The other facility of the tenant is untouched (row level security).
  assertEquals(1, count("SELECT count(*) FROM clinical_order_flow_settings WHERE tenant_id=? AND facility_id=?", fx.tenant, fx.fac2));
 }
}
