package org.medicuria.laboratory;

import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.laboratory.LabFixture.*;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.security.TrustedAccessContext;

/** What a doctor holding only lab:read and lab:critical_ack reaches on the restricted role: the patients of the session, never the facility. Synthetic content only. */
final class LabOrderingDoctorPgIntegrationTest {
 private static void ready() { Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST"))); }
 private final LabFixture fx = new LabFixture();
 private final UUID orderer = UUID.randomUUID(), tech = UUID.randomUUID(), verifier = UUID.randomUUID(), maker = UUID.randomUUID(), checker = UUID.randomUUID();

 /** The exact laboratory rights of the synthetic Doctor persona in deploy/synthetic/init/secrets.sh. */
 private TrustedAccessContext doctor(UUID actor, UUID... patients) { return new TrustedAccessContext(fx.tenant, fx.fac, actor, Set.of("lab:read", "lab:critical_ack"), Set.of(patients)); }
 private LabOrderService orders(TrustedAccessContext a) { return new LabOrderService(fx.kernel(a)); }
 private LabCriticalService critical(TrustedAccessContext a) { return new LabCriticalService(fx.kernel(a)); }
 private static Set<String> ids(List<Map<String, Object>> rows, String key) { Set<String> out = new HashSet<>(); for (var r : rows) out.add(String.valueOf(r.get(key))); return out; }
 private void configured() throws Exception {
  fx.seed();
  fx.qualifyVerifier(fx.fac, verifier);
  fx.configure(maker, checker, "TEST", LabFixture.test("SYN-T1", "SYN-SPECIMEN"));
  fx.configure(maker, checker, "CRITICAL_LIMIT", LabFixture.interval("SYN-T1", "SYN-A1", "SYN-U", "2.0", "9.0"));
 }
 /** A verified critical result; returns its open notification. */
 private UUID criticalFor(Received r) throws Exception {
  var t = fx.ctx(tech);
  UUID result = new LabResultService(fx.kernel(t)).enter(t, UUID.randomUUID(), r.specimen(), quantity("SYN-T1", "SYN-A1", "1.5", "SYN-U"), Instant.now()).id();
  var v = fx.ctx(verifier);
  new LabResultService(fx.kernel(v)).verify(v, UUID.randomUUID(), result, "VERIFIED", null, Instant.now());
  return UUID.fromString(scalar("SELECT notification_id::text FROM lab_critical_notifications WHERE result_id=?", result));
 }
 private void newerOrders(UUID patient, int n) throws Exception {
  try (var c = admin()) {
   exec(c, "INSERT INTO lab_orders(tenant_id,facility_id,order_id,command_id,patient_id,encounter_id,ordering_clinician_id,priority,status,requested_at) "
    + "SELECT ?,?,gen_random_uuid(),gen_random_uuid(),?,gen_random_uuid(),?,'ROUTINE','REQUESTED',now()+interval '1 hour' FROM generate_series(1,?)", fx.tenant, fx.fac, patient, orderer, n);
  }
 }

 /** More finished orders than the list holds: the doctor's own unread result is there although it is the oldest; once read, it gives way. */
 @Test void aDoctorsUnreadResultIsNeverCutFromTheFinishedList() throws Exception {
  ready(); configured();
  UUID patient = fx.patient(), mine = UUID.randomUUID();
  try (var c = admin()) {
   exec(c, "SET session_replication_role = replica"); // test only: finished orders without their samples and values
   String row = "INSERT INTO lab_orders(tenant_id,facility_id,order_id,command_id,patient_id,encounter_id,ordering_clinician_id,priority,status,requested_at) ";
   exec(c, row + "VALUES(?,?,?,gen_random_uuid(),?,gen_random_uuid(),?,'ROUTINE','VERIFIED',now()-interval '30 days')", fx.tenant, fx.fac, mine, patient, orderer);
   exec(c, row + "SELECT ?,?,gen_random_uuid(),gen_random_uuid(),?,gen_random_uuid(),?,'ROUTINE','VERIFIED',now()-make_interval(mins => g) FROM generate_series(1,510) g", fx.tenant, fx.fac, patient, tech);
  }
  var d = fx.ctx(orderer); var list = new LabOrderService(fx.kernel(d)).listOrdersPage(d, "VERIFIED", null);
  var rows = (List<?>) list.get("orders");
  assertEquals(500, rows.size()); assertEquals(511L, list.get("total"));
  assertEquals(mine.toString(), ((Map<?, ?>) rows.getFirst()).get("orderId"));
  try (var c = admin()) {
   exec(c, "SET session_replication_role = replica");
   UUID report = UUID.randomUUID();
   exec(c, "INSERT INTO lab_reports(tenant_id,facility_id,report_id,command_id,order_id,patient_id,recipient_id,report_version,released_by,released_at) VALUES(?,?,?,gen_random_uuid(),?,?,?,1,?,now())", fx.tenant, fx.fac, report, mine, patient, orderer, verifier);
   exec(c, "INSERT INTO lab_report_acknowledgements(tenant_id,facility_id,report_id,command_id,patient_id,acknowledged_by,acknowledged_at) VALUES(?,?,?,gen_random_uuid(),?,?,now())", fx.tenant, fx.fac, report, patient, orderer);
  }
  assertTrue(((List<?>) new LabOrderService(fx.kernel(d)).listOrdersPage(d, "VERIFIED", null).get("orders")).stream().noneMatch(x -> mine.toString().equals(((Map<?, ?>) x).get("orderId"))));
 }

 /** More open critical results than the list holds: the longest waiting and the newest are both there, shown oldest first. */
 @Test void theOldestAndTheNewestOpenCriticalResultStayOnTheList() throws Exception {
  ready(); configured();
  UUID oldest = UUID.randomUUID(), newest = UUID.randomUUID(), patient = fx.patient();
  try (var c = admin()) {
   exec(c, "SET session_replication_role = replica"); // test only: alerts without their results
   String cols = "INSERT INTO lab_critical_notifications(tenant_id,facility_id,notification_id,result_id,order_id,patient_id,recipient_id,interpretation,status,created_at) ";
   exec(c, cols + "VALUES(?,?,?,gen_random_uuid(),gen_random_uuid(),?,?,'CRITICAL_LOW','OPEN',now()-interval '9 days')", fx.tenant, fx.fac, oldest, patient, orderer);
   exec(c, cols + "VALUES(?,?,?,gen_random_uuid(),gen_random_uuid(),?,?,'CRITICAL_LOW','OPEN',now())", fx.tenant, fx.fac, newest, patient, orderer);
   exec(c, cols + "SELECT ?,?,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),?,?,'CRITICAL_LOW','OPEN',now()-make_interval(mins => g) FROM generate_series(1,230) g", fx.tenant, fx.fac, patient, orderer);
  }
  var d = fx.ctx(orderer); var ids = critical(d).list(d, true).stream().map(m -> m.get("notificationId")).toList();
  assertEquals(200, ids.size()); assertEquals(oldest.toString(), ids.getFirst()); assertEquals(newest.toString(), ids.getLast());
 }

 /** V1252: somebody alone at night entered the paper request and tells its outside doctor; a hospital that asks for a second person is obeyed. */
 @Test void onePersonMayTellTheDoctorOfAPaperRequestUnlessTheHospitalAsksForTwo() throws Exception {
  ready(); configured();
  Received paper = fx.receivedSpecimen(tech, tech, "SYN-T1"), later = fx.receivedSpecimen(tech, tech, "SYN-T1"), house = fx.receivedSpecimen(tech, tech, "SYN-T1");
  try (var c = admin()) {
   for (Received r : List.of(paper, later)) exec(c, "UPDATE lab_orders SET outside_doctor_name='Dr Synthetic Outside', outside_doctor_phone='+237 600 00 00 00' WHERE order_id=?", r.order());
  }
  UUID alert = criticalFor(paper), second = criticalFor(later), inHouse = criticalFor(house);
  var t = fx.ctx(tech, "lab:read", "lab:critical_call");
  assertEquals("separation_of_duties", refusal(() -> critical(t).recordAttempt(t, UUID.randomUUID(), inHouse, "SYN_PHONE", "REACHED", tech, Instant.now())), "nobody records telling themselves");
  critical(t).acknowledge(t, UUID.randomUUID(), alert, true, null, "SYN_PHONE", tech, Instant.now());
  assertEquals("true", scalar("SELECT (n.same_person_call_allowed AND a.same_person_call_allowed AND n.acknowledged_by=n.recipient_id AND a.attempted_by=n.acknowledged_by)::text FROM lab_critical_notifications n JOIN lab_critical_attempts a USING(tenant_id,facility_id,notification_id) WHERE n.notification_id=?", alert), "the record names who did both");
  var a = fx.ctx(UUID.randomUUID()); var s = new LabSettingsService(fx.kernel(a));
  assertEquals(false, s.view(a).get("paperRequestCallSecondPerson"), "off until the hospital asks");
  s.change(a, UUID.randomUUID(), 60, true, null, null, LabSettingsService.Department.UNCHANGED, null, null, new LabSettingsService.OnePerson(null, null, true), "HOSPITAL_POLICY", (Integer) s.view(a).get("version"), Instant.now());
  assertEquals("separation_of_duties", refusal(() -> critical(t).acknowledge(t, UUID.randomUUID(), second, true, null, "SYN_PHONE", tech, Instant.now())));
  // The database refuses it as well, whatever the caller writes in the stamp.
  assertThrows(java.sql.SQLException.class, () -> { try (var c = fx.direct(t)) {
   exec(c, "INSERT INTO lab_critical_attempts(tenant_id,facility_id,attempt_id,command_id,notification_id,method_code,outcome_code,attempted_by,attempted_at,reached_staff_id,same_person_call_allowed) VALUES(?,?,gen_random_uuid(),gen_random_uuid(),?,'SYN_PHONE','REACHED',?,now(),?,true)", fx.tenant, fx.fac, second, tech, tech);
  } });
  var colleague = fx.ctx(UUID.randomUUID(), "lab:read", "lab:critical_call");
  assertNotNull(critical(colleague).acknowledge(colleague, UUID.randomUUID(), second, true, null, "SYN_PHONE", tech, Instant.now()), "a colleague records it");
 }

 @Test void theDoctorSeesOrderReportAndAlertOfThePatientInScopeAndNothingElse() throws Exception {
  ready(); configured();
  Received mine = fx.receivedSpecimen(orderer, tech, "SYN-T1"), other = fx.receivedSpecimen(orderer, tech, "SYN-T1");
  UUID bench = fx.receivedSpecimen(orderer, tech, "SYN-T1").specimen();
  UUID alert = criticalFor(mine), otherAlert = criticalFor(other);
  var v = fx.ctx(verifier);
  for (Received r : List.of(mine, other)) new LabReportService(fx.kernel(v)).release(v, UUID.randomUUID(), r.order(), null, Instant.now());
  newerOrders(other.patient(), 120); // more than one page of another patient: the filter must run before the limit
  var d = doctor(UUID.randomUUID(), mine.patient());

  assertEquals(Set.of(mine.order().toString()), ids(orders(d).listOrders(d, null, null), "orderId"));
  assertEquals(Set.of(mine.order().toString()), ids(orders(d).listOrders(d, "VERIFIED", null), "orderId"));
  assertTrue(orders(d).listOrders(d, "REQUESTED", null).isEmpty());
  assertTrue(orders(d).listOrders(d, null, other.patient()).isEmpty());
  assertEquals(mine.order().toString(), orders(d).orderDetail(d, mine.order()).get("orderId"));
  assertEquals(1, new LabReportService(fx.kernel(d)).forOrder(d, mine.order()).size(), "the released report");
  assertEquals("not_found", refusal(() -> orders(d).orderDetail(d, other.order())));
  assertEquals("not_found", refusal(() -> new LabReportService(fx.kernel(d)).forOrder(d, other.order())));
  assertEquals("not_found", refusal(() -> new LabResultService(fx.kernel(d)).forOrder(d, other.order())));
  assertFalse(ids(orders(d).worklist(d), "specimenId").contains(bench.toString()), "no bench rows of other patients");
  for (boolean open : new boolean[] {true, false}) assertEquals(Set.of(alert.toString()), ids(critical(d).list(d, open), "notificationId"));
  assertNotNull(critical(d).recordAttempt(d, UUID.randomUUID(), alert, "SYN_PHONE", "SYN_NO_ANSWER", Instant.now()));
  assertEquals("not_found", refusal(() -> critical(d).recordAttempt(d, UUID.randomUUID(), otherAlert, "SYN_PHONE", "SYN_NO_ANSWER", Instant.now())));

  var outside = doctor(UUID.randomUUID(), UUID.randomUUID());
  assertTrue(orders(outside).listOrders(outside, null, null).isEmpty());
  assertTrue(orders(outside).worklist(outside).isEmpty());
  assertTrue(critical(outside).list(outside, false).isEmpty());
  assertEquals("not_found", refusal(() -> orders(outside).orderDetail(outside, mine.order())));
  assertEquals("not_found", refusal(() -> new LabReportService(fx.kernel(outside)).forOrder(outside, mine.order())));
 }

 @Test void theDoctorSeesAReceivedSpecimenOfTheirPatientWhileAnotherOfThatOrderIsAwaited() throws Exception {
  ready(); configured();
  fx.configure(maker, checker, "TEST", LabFixture.test("SYN-T2", "SYN-URINE"));
  UUID patient = fx.patient();
  var oc = fx.ctx(orderer);
  UUID order = orders(oc).createOrder(oc, UUID.randomUUID(), new LabOrderService.NewOrder(patient, UUID.randomUUID(), "ROUTINE", List.of("SYN-T1", "SYN-T2"), null, null), Instant.now()).id();
  var ta = fx.ctx(tech);
  orders(ta).accept(ta, UUID.randomUUID(), order, Instant.now());
  UUID received = UUID.fromString(scalar("SELECT specimen_id::text FROM lab_specimens WHERE order_id=? AND specimen_type_code='SYN-SPECIMEN'", order));
  String label = scalar("SELECT accession_no FROM lab_specimens WHERE specimen_id=?", received);
  orders(ta).collect(ta, UUID.randomUUID(), received, new LabOrderService.Collection(List.of("NAME", "BIRTH_DATE"), label, "SYN-CONTAINER", Instant.now()), Instant.now());
  var bench = fx.ctx(UUID.randomUUID());
  orders(bench).receive(bench, UUID.randomUUID(), received, label, true, Instant.now());
  var d = doctor(UUID.randomUUID(), patient);
  assertEquals(Set.of(received.toString()), ids(orders(d).worklist(d), "specimenId"));
  var outside = doctor(UUID.randomUUID(), UUID.randomUUID());
  assertTrue(orders(outside).worklist(outside).isEmpty());
 }

 /** A result in words is never compared with a limit: the laboratory marks it critical and the doctor has the same alert as for a value (V1356). */
 @Test void theLaboratoryMarksAWordResultCriticalAndTheDoctorIsTold() throws Exception {
  ready(); configured();
  Received r = fx.receivedSpecimen(orderer, tech, "SYN-T1"); var t = fx.ctx(tech);
  UUID result = new LabResultService(fx.kernel(t)).enter(t, UUID.randomUUID(), r.specimen(), new LabResultService.Entry("SYN-T1", "SYN-A1", "TEXT", "synthetic positive", null, null, Instant.now().minusSeconds(1)), Instant.now()).id();
  var reader = doctor(orderer);
  assertEquals("permission_denied", refusal(() -> critical(reader).mark(reader, UUID.randomUUID(), result, "SYN reason", Instant.now())));
  assertEquals("invalid_note", refusal(() -> critical(t).mark(t, UUID.randomUUID(), result, " ", Instant.now())));
  UUID command = UUID.randomUUID();
  critical(t).mark(t, command, result, "SYN reason", Instant.now());
  assertTrue(critical(t).mark(t, command, result, "SYN reason", Instant.now()).replayed(), "a retry after a lost reply makes no second alert");
  assertEquals("already_decided", refusal(() -> critical(t).mark(t, UUID.randomUUID(), result, "SYN again", Instant.now())));
  var seen = critical(reader).list(reader, true);
  assertEquals(1, seen.size()); assertEquals("CRITICAL_MARKED", seen.get(0).get("interpretation")); assertEquals("synthetic positive", seen.get(0).get("value"));
  assertEquals(tech.toString() + "|SYN reason", scalar("SELECT marked_by||'|'||mark_reason FROM lab_critical_notifications WHERE result_id=?", result));
  assertEquals("1", scalar("SELECT count(*)::text FROM clinical_outbox WHERE event_type='lab.critical.created' AND payload->>'resultId'=?", result.toString()));
  try (var c = admin()) { assertEquals("23514", assertThrows(java.sql.SQLException.class, () -> exec(c, "UPDATE lab_critical_notifications SET mark_reason='changed',version=version+1 WHERE result_id=?", result)).getSQLState()); }
 }

 /** Hazard H05: the addressed clinician keeps the alert after the patient left the care list; an escalated alert reaches every holder of lab:critical_ack. */
 @Test void theAddressedClinicianAndAnEscalationStillReachTheAlert() throws Exception {
  ready(); configured();
  fx.configure(maker, checker, "ESCALATION_TIMER", LabFixture.timer(60));
  UUID first = criticalFor(fx.receivedSpecimen(orderer, tech, "SYN-T1")), second = criticalFor(fx.receivedSpecimen(orderer, tech, "SYN-T1"));
  var addressed = doctor(orderer, UUID.randomUUID());
  assertEquals(Set.of(first.toString(), second.toString()), ids(critical(addressed).list(addressed, true), "notificationId"));
  critical(addressed).acknowledge(addressed, UUID.randomUUID(), first, true, null, Instant.now());
  assertEquals("ACKNOWLEDGED", scalar("SELECT status FROM lab_critical_notifications WHERE notification_id=?", first));
  var covering = doctor(UUID.randomUUID(), UUID.randomUUID());
  assertTrue(critical(covering).list(covering, true).isEmpty());
  assertEquals("not_found", refusal(() -> critical(covering).acknowledge(covering, UUID.randomUUID(), second, true, null, Instant.now())));
  var s = fx.ctx(tech);
  critical(s).sweep(s, UUID.randomUUID(), Instant.now().plusSeconds(120));
  assertEquals(Set.of(second.toString()), ids(critical(covering).list(covering, true), "notificationId"));
  var reader = new TrustedAccessContext(fx.tenant, fx.fac, UUID.randomUUID(), Set.of("lab:read"), covering.permittedPatientIds());
  assertTrue(critical(reader).list(reader, true).isEmpty(), "reading alone does not open an escalated alert of another patient");
  critical(covering).acknowledge(covering, UUID.randomUUID(), second, true, null, Instant.now().plusSeconds(130));
  assertEquals("ACKNOWLEDGED", scalar("SELECT status FROM lab_critical_notifications WHERE notification_id=?", second));
 }

 @Test void theDoctorCannotEnterVerifyReleaseCancelOrConfigure() throws Exception {
  ready(); configured();
  Received r = fx.receivedSpecimen(orderer, tech, "SYN-T1");
  var d = doctor(UUID.randomUUID(), r.patient());
  var results = new LabResultService(fx.kernel(d));
  assertEquals("permission_denied", refusal(() -> results.enter(d, UUID.randomUUID(), r.specimen(), quantity("SYN-T1", "SYN-A1", "5", "SYN-U"), Instant.now())));
  assertEquals("permission_denied", refusal(() -> results.verify(d, UUID.randomUUID(), UUID.randomUUID(), "VERIFIED", null, Instant.now())));
  assertEquals("permission_denied", refusal(() -> new LabReportService(fx.kernel(d)).release(d, UUID.randomUUID(), r.order(), null, Instant.now())));
  assertEquals("permission_denied", refusal(() -> orders(d).cancel(d, UUID.randomUUID(), r.order(), "SYN_REASON", Instant.now())));
  assertEquals("permission_denied", refusal(() -> critical(d).sweep(d, UUID.randomUUID(), Instant.now())));
  assertEquals("permission_denied", refusal(() -> new LabConfigService(fx.kernel(d)).propose(d, UUID.randomUUID(), "TEST", LabFixture.test("SYN-T2", "SYN-SPECIMEN"), Instant.now())));
 }
}
