package org.medicuria.laboratory;

import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.laboratory.LabFixture.*;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.security.TrustedAccessContext;

/**
 * M11 patient call (V483) and the collector flag on specimens, against real PostgreSQL 18 as the restricted NOBYPASSRLS runtime role: capability, scope,
 * order state, idempotency, append-only storage, audit and outbox, and the latest call shown on the order reads. Synthetic codes only.
 */
final class LabPatientCallPgIntegrationTest {
 private final LabFixture fx = new LabFixture();
 private final UUID clinician = UUID.randomUUID(), tech = UUID.randomUUID(), bench = UUID.randomUUID(), maker = UUID.randomUUID(), checker = UUID.randomUUID();

 private void ready() throws SQLException {
  Assumptions.assumeTrue(LabFixture.enabled(), "MEDICURIA_CC_PG_TEST");
  fx.seed();
  fx.configure(maker, checker, "TEST", LabFixture.test("SYN-T1", "SYN-SPECIMEN"));
 }
 private UUID acceptedOrder(UUID patient) {
  var oc = fx.ctx(clinician);
  UUID order = new LabOrderService(fx.kernel(oc)).createOrder(oc, UUID.randomUUID(), new LabOrderService.NewOrder(patient, UUID.randomUUID(), "ROUTINE", List.of("SYN-T1"), null, null), Instant.now()).id();
  var lc = fx.ctx(tech);
  new LabOrderService(fx.kernel(lc)).accept(lc, UUID.randomUUID(), order, Instant.now());
  return order;
 }
 private String attempt(TrustedAccessContext a, String sql, Object... args) {
  try (Connection c = fx.direct(a); PreparedStatement s = c.prepareStatement(sql)) {
   for (int i = 0; i < args.length; i++) s.setObject(i + 1, args[i]);
   s.executeUpdate();
   c.commit();
   return "OK";
  } catch (SQLException e) { return e.getSQLState() + ":" + e.getMessage(); }
 }

 @Test void aCallIsRecordedAuditedAndShownOnTheOrderWithoutMovingIt() throws Exception {
  ready();
  fx.registerPractitioner(tech);
  UUID patient = fx.patient(), order = acceptedOrder(patient);
  var ta = fx.ctx(tech);
  var svc = new LabOrderService(fx.kernel(ta));
  assertNull(svc.orderDetail(ta, order).get("lastCalledAt"), "never called yet");
  assertEquals("invalid_call", refusal(() -> svc.call(ta, UUID.randomUUID(), order, "SHOUTED", null, Instant.now())));
  assertEquals("stale_version", refusal(() -> svc.call(ta, UUID.randomUUID(), order, "CALLED", 99, Instant.now())));
  UUID cmd = UUID.randomUUID();
  UUID call = svc.call(ta, cmd, order, "NO_ANSWER", null, Instant.now()).id();
  assertTrue(svc.call(ta, cmd, order, "NO_ANSWER", null, Instant.now()).replayed(), "replay answers the original");
  assertEquals("command_id_reused", refusal(() -> svc.call(ta, cmd, order, "CALLED", null, Instant.now())));
  svc.call(ta, UUID.randomUUID(), order, "CALLED", null, Instant.now().plusSeconds(1));
  Map<String, Object> detail = svc.orderDetail(ta, order);
  assertEquals("ACCEPTED", detail.get("status"), "a call never moves the order");
  assertEquals("CALLED", detail.get("lastCallOutcome"), "the latest call is shown");
  assertNotNull(detail.get("lastCalledAt"));
  assertEquals("Synthetic receiving clinician", detail.get("lastCalledByName"), "the caller by registered name, never the staff id");
  Map<String, Object> listed = svc.listOrders(ta, "ACCEPTED", null).stream().filter(o -> order.toString().equals(o.get("orderId"))).findFirst().orElseThrow();
  assertEquals("CALLED", listed.get("lastCallOutcome"));
  assertNotNull(listed.get("testCodes"), "the list keeps its test codes after the call columns");
  assertTrue(listed.containsKey("releasedAt"), "the list says when a report was released");
  assertNull(listed.get("releasedAt"), "no report is released for an accepted order");
  assertEquals(2L, count("SELECT count(*) FROM lab_patient_calls WHERE order_id=?", order));
  assertEquals(1L, count("SELECT count(*) FROM lab_command_audit WHERE result_id=? AND operation='lab.patient.call' AND actor_id=?", call, tech));
  assertEquals(1L, count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND aggregate_type='lab_patient_call' AND event_type='lab.patient.called'", call));
  assertEquals(0L, count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND payload::text LIKE ?", call, "%" + patient + "%"), "the event carries no patient id");
 }

 @Test void callsNeedTheCollectionCapabilityScopeAndAnAwaitedSpecimen() throws Exception {
  ready();
  UUID patient = fx.patient(), order = acceptedOrder(patient);
  var reader = fx.ctx(UUID.randomUUID(), "lab:read");
  assertEquals("permission_denied", refusal(() -> new LabOrderService(fx.kernel(reader)).call(reader, UUID.randomUUID(), order, "CALLED", null, Instant.now())));
  var foreign = fx.ctx(fx.fac2, UUID.randomUUID());
  assertEquals("not_found", refusal(() -> new LabOrderService(fx.kernel(foreign)).call(foreign, UUID.randomUUID(), order, "CALLED", null, Instant.now())));
  var restricted = new TrustedAccessContext(fx.tenant, fx.fac, tech, Set.of("lab:specimen", "lab:read"), Set.of(UUID.randomUUID()));
  assertEquals("not_found", refusal(() -> new LabOrderService(fx.kernel(restricted)).call(restricted, UUID.randomUUID(), order, "CALLED", null, Instant.now())), "another patient's order");
  // once collected nothing is awaited: no call
  var ta = fx.ctx(tech);
  String[] sp = specimenOf(order);
  new LabOrderService(fx.kernel(ta)).collect(ta, UUID.randomUUID(), UUID.fromString(sp[0]), new LabOrderService.Collection(List.of("NAME", "BIRTH_DATE"), sp[1], "SYN-CONTAINER", Instant.now()), Instant.now());
  assertEquals("order_state", refusal(() -> new LabOrderService(fx.kernel(ta)).call(ta, UUID.randomUUID(), order, "CALLED", null, Instant.now())));
 }

 @Test void callsAreAppendOnlyAndTheCallerCannotBeForged() throws Exception {
  ready();
  UUID patient = fx.patient(), order = acceptedOrder(patient);
  var ta = fx.ctx(tech);
  UUID call = new LabOrderService(fx.kernel(ta)).call(ta, UUID.randomUUID(), order, "CALLED", null, Instant.now()).id();
  assertTrue(attempt(ta, "UPDATE lab_patient_calls SET outcome='NO_ANSWER' WHERE call_id=?", call).startsWith("42501"), "no UPDATE grant");
  assertTrue(attempt(ta, "DELETE FROM lab_patient_calls WHERE call_id=?", call).startsWith("42501"), "no DELETE grant");
  assertTrue(attempt(ta, "INSERT INTO lab_patient_calls (tenant_id,facility_id,call_id,command_id,order_id,patient_id,outcome,called_by,called_at) VALUES (?,?,?,?,?,?,'CALLED',?,now())",
    fx.tenant, fx.fac, UUID.randomUUID(), UUID.randomUUID(), order, patient, UUID.randomUUID()).startsWith("42501"), "the caller is always the bound actor");
  assertTrue(attempt(ta, "INSERT INTO lab_patient_calls (tenant_id,facility_id,call_id,command_id,order_id,patient_id,outcome,called_by,called_at) VALUES (?,?,?,?,?,?,'CALLED',?,now())",
    fx.tenant, fx.fac, UUID.randomUUID(), UUID.randomUUID(), order, fx.patient(), tech).startsWith("23514"), "the call patient is the order patient");
  try (Connection c = admin()) { assertThrows(SQLException.class, () -> LabFixture.exec(c, "UPDATE lab_patient_calls SET outcome='NO_ANSWER' WHERE call_id=?", call), "append-only even for the owner"); }
  var foreign = fx.ctx(fx.fac2, UUID.randomUUID());
  try (Connection c = fx.direct(foreign); PreparedStatement s = c.prepareStatement("SELECT count(*) FROM lab_patient_calls"); ResultSet r = s.executeQuery()) { r.next(); assertEquals(0L, r.getLong(1), "RLS hides other facilities"); }
 }

 @Test void theSpecimenSaysWhetherTheReaderCollectedIt() throws Exception {
  ready();
  UUID patient = fx.patient(), order = acceptedOrder(patient);
  var ta = fx.ctx(tech);
  String[] sp = specimenOf(order);
  var svc = new LabOrderService(fx.kernel(ta));
  assertEquals(false, ((List<?>) svc.orderDetail(ta, order).get("specimens")).stream().map(x -> ((Map<?, ?>) x).get("collectedByMe")).findFirst().orElseThrow(), "not collected yet");
  fx.onePerson(UUID.randomUUID(), false, null); // the hospital asks for a second person
  svc.collect(ta, UUID.randomUUID(), UUID.fromString(sp[0]), new LabOrderService.Collection(List.of("NAME", "BIRTH_DATE"), sp[1], "SYN-CONTAINER", Instant.now()), Instant.now());
  assertEquals(true, ((Map<?, ?>) ((List<?>) svc.orderDetail(ta, order).get("specimens")).get(0)).get("collectedByMe"), "the collector sees it is theirs");
  assertEquals("self_receipt_refused", refusal(() -> svc.receive(ta, UUID.randomUUID(), UUID.fromString(sp[0]), sp[1], true, Instant.now())), "and the server still refuses self-receipt");
  var bc = fx.ctx(bench);
  var other = new LabOrderService(fx.kernel(bc));
  assertEquals(false, ((Map<?, ?>) ((List<?>) other.orderDetail(bc, order).get("specimens")).get(0)).get("collectedByMe"), "a second person may receive");
  other.receive(bc, UUID.randomUUID(), UUID.fromString(sp[0]), sp[1], true, Instant.now());
 }
}
