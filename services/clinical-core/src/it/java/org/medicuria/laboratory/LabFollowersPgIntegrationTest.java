package org.medicuria.laboratory;

import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.laboratory.LabFixture.*;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.imaging.ImagingModuleGate;
import org.medicuria.longitudinal.api.StayWork;
import org.medicuria.nursing.NursingModuleGate;
import org.medicuria.nursing.ShiftAuthority;
import org.medicuria.production.StayWorks;

/** Results and critical values reach the doctor now responsible, a colleague who follows them and the ward, beside the doctor who asked (V1445). Real roles and FORCE RLS; synthetic data. */
final class LabFollowersPgIntegrationTest {
 private final LabFixture fx = new LabFixture();
 private final UUID asked = UUID.randomUUID(), responsible = UUID.randomUUID(), colleague = UUID.randomUUID(), nurse = UUID.randomUUID(), tech = UUID.randomUUID(), verifier = UUID.randomUUID(), maker = UUID.randomUUID(), checker = UUID.randomUUID();
 private static final String TEAM = "SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND event_type='lab.notice.critical_team'";

 private void configured() throws Exception {
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));
  fx.seed(); fx.qualifyVerifier(fx.fac, verifier);
  fx.configure(maker, checker, "TEST", LabFixture.test("SYN-T1", "SYN-SPECIMEN"));
  fx.configure(maker, checker, "CRITICAL_LIMIT", LabFixture.interval("SYN-T1", "SYN-A1", "SYN-U", "2.0", "9.0"));
 }
 /** The visit of the order is now in the hands of another doctor; with a bed also of a nurse on duty. */
 private void handedOver(Received r, UUID doctor, boolean bed) throws Exception {
  UUID visit = UUID.fromString(scalar("SELECT encounter_id::text FROM lab_orders WHERE order_id=?", r.order())), ward = UUID.randomUUID(), b = UUID.randomUUID();
  try (Connection c = admin()) {
   exec(c, "INSERT INTO medicuria_longitudinal_cases_quarantine(tenant_id,facility_id,patient_id,encounter_id,revision,key_id,encrypted_snapshot,audit_head) VALUES(?,?,?,?,0,'test-key',?,?)", fx.tenant, fx.fac, r.patient(), visit, new byte[32], "0".repeat(64));
   exec(c, "INSERT INTO encounter_worklist_index(tenant_id,facility_id,patient_id,encounter_id,stage,revision,updated_at,responsible_clinician) VALUES(?,?,?,?,'ACTIVE',1,now(),?)", fx.tenant, fx.fac, r.patient(), visit, doctor);
   if (!bed) return;
   exec(c, "INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,created_at) VALUES(?,?,?,?,'Synthetic ward','ACTIVE',now())", fx.tenant, fx.fac, ward, "W" + ward.toString().substring(0, 8).toUpperCase(Locale.ROOT));
   exec(c, "INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,created_at) VALUES(?,?,?,?,'B1','IN_SERVICE',now())", fx.tenant, fx.fac, b, ward);
   exec(c, "INSERT INTO bed_assignments(tenant_id,facility_id,assignment_id,command_id,bed_id,encounter_id,patient_id,assigned_at,assigned_by) VALUES(?,?,gen_random_uuid(),gen_random_uuid(),?,?,?,now()-interval '1 hour',?)", fx.tenant, fx.fac, b, visit, r.patient(), tech);
   exec(c, "INSERT INTO nurse_shift_assignments(tenant_id,facility_id,assignment_id,command_id,ward_id,nurse_id,shift_start,shift_end,assigned_by,assigned_at) VALUES(?,?,gen_random_uuid(),gen_random_uuid(),?,?,now()-interval '1 hour',now()+interval '6 hours',?,now())", fx.tenant, fx.fac, ward, nurse, tech);
  }
 }
 private void follows(Received r, UUID who) throws Exception {
  UUID item = UUID.fromString(scalar("SELECT item_id::text FROM lab_order_items WHERE order_id=?", r.order()));
  fx.registerPractitioner(who);
  var from = fx.ctx(asked); var to = fx.ctx(who);
  new LabExpectedResultService(fx.kernel(from)).change(from, UUID.randomUUID(), item, new LabExpectedResultService.Change(LabExpectedResultService.Action.OFFER, 0, who, null, null, null), Instant.now());
  new LabExpectedResultService(fx.kernel(to)).change(to, UUID.randomUUID(), item, new LabExpectedResultService.Change(LabExpectedResultService.Action.ACCEPT, 1, null, null, null, null), Instant.now());
 }
 private UUID entered(Received r, String value) {
  var t = fx.ctx(tech);
  return new LabResultService(fx.kernel(t)).enter(t, UUID.randomUUID(), r.specimen(), quantity("SYN-T1", "SYN-A1", value, "SYN-U"), Instant.now()).id();
 }
 /** Who was told; the same person may hear of two orders, but never twice of one. */
 private static Set<String> told(UUID tenant, String type) throws SQLException {
  assertEquals(0L, count("SELECT count(*) FROM (SELECT 1 FROM clinical_outbox WHERE tenant_id=? AND event_type=? GROUP BY payload::jsonb->>'orderId',payload::jsonb->>'recipientId' HAVING count(*)>1) twice", tenant, type), "one message for each person and order");
  String all = scalar("SELECT string_agg(DISTINCT payload::jsonb->>'recipientId',' ') FROM clinical_outbox WHERE tenant_id=? AND event_type=?", tenant, type);
  return all == null ? Set.of() : Set.of(all.split(" "));
 }
 private void rule(String key, boolean on) throws SQLException {
  try (Connection c = admin()) { exec(c, "INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,?,1,gen_random_uuid(),?,'HOSPITAL_POLICY',?,now())", fx.tenant, fx.fac, key, on, maker); }
 }

 @Test void aCriticalValueReachesTheDoctorWhoAskedTheResponsibleDoctorTheColleagueAndTheWardNurse() throws Exception {
  configured();
  Received r = fx.receivedSpecimen(asked, tech, "SYN-T1");
  handedOver(r, responsible, true); follows(r, colleague);
  entered(r, "1.5");
  assertEquals(Set.of(asked.toString()), told(fx.tenant, "lab.critical.created"), "nobody told before stops being told");
  assertEquals(Set.of(responsible.toString(), colleague.toString(), nurse.toString()), told(fx.tenant, LabFollowers.CRITICAL));
  assertEquals(3L, count(TEAM, fx.tenant), "one message each");
  assertEquals("true", scalar("SELECT payload::jsonb->>'nurse' FROM clinical_outbox WHERE tenant_id=? AND event_type='lab.notice.critical_team' AND payload::jsonb->>'recipientId'=?", fx.tenant, nurse.toString()));
 }
 @Test void theHospitalSwitchesTheNursesOrTheDoctorsOffAndTheDoctorWhoAskedStays() throws Exception {
  configured();
  rule("lab.critical_tells_ward_nurses", false);
  Received r = fx.receivedSpecimen(asked, tech, "SYN-T1"); handedOver(r, responsible, true);
  entered(r, "1.5");
  assertEquals(Set.of(responsible.toString()), told(fx.tenant, LabFollowers.CRITICAL));
  rule("lab.critical_tells_responsible_doctor", false);
  Received s = fx.receivedSpecimen(asked, tech, "SYN-T1"); handedOver(s, responsible, false);
  entered(s, "1.5");
  assertEquals(1L, count(TEAM, fx.tenant));
  assertEquals(2L, count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND event_type='lab.critical.created'", fx.tenant));
 }
 @Test void aReadyResultReachesTheResponsibleDoctorWithoutABedAndADoctorWhoAskedAndIsResponsibleHearsOnce() throws Exception {
  configured();
  Received r = fx.receivedSpecimen(asked, tech, "SYN-T1"); handedOver(r, responsible, false);
  Received own = fx.receivedSpecimen(asked, tech, "SYN-T1"); handedOver(own, asked, false);
  var v = fx.ctx(verifier);
  for (Received x : List.of(r, own)) new LabResultService(fx.kernel(v)).verify(v, UUID.randomUUID(), entered(x, "5"), "VERIFIED", null, Instant.now());
  assertEquals(Set.of(asked.toString()), told(fx.tenant, LabReadyNotices.READY));
  assertEquals(2L, count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND event_type=?", fx.tenant, LabReadyNotices.READY), "one for each of the two orders");
  assertEquals(Set.of(responsible.toString()), told(fx.tenant, LabReadyNotices.WARD));
 }
 @Test void aRejectedSampleIsToldToBothDoctors() throws Exception {
  configured();
  fx.configure(maker, checker, "REJECTION_REASON", LabFixture.reason("SYN_REASON"));
  Received r = fx.receivedSpecimen(asked, tech, "SYN-T1"); handedOver(r, responsible, false);
  var t = fx.ctx(tech);
  new LabOrderService(fx.kernel(t)).reject(t, UUID.randomUUID(), r.specimen(), "SYN_REASON", null, Instant.now());
  assertEquals(Set.of(asked.toString(), responsible.toString()), told(fx.tenant, "lab.notice.specimen_rejected"));
 }
 /** C5: the nurse at the bed takes the sample again, so she is told once, with the hospital's words for the reason; a retry tells nobody twice. */
 @Test void aRejectedSampleIsToldToTheNurseAtTheBedWithTheReason() throws Exception {
  configured();
  fx.configure(maker, checker, "REJECTION_REASON", LabFixture.reason("SYN_REASON"));
  Received r = fx.receivedSpecimen(asked, tech, "SYN-T1"); handedOver(r, responsible, true);
  var t = fx.ctx(tech); UUID command = UUID.randomUUID();
  for (int i = 0; i < 2; i++) new LabOrderService(fx.kernel(t)).reject(t, command, r.specimen(), "SYN_REASON", null, Instant.now());
  assertEquals(scalar("SELECT display FROM lab_config_versions WHERE tenant_id=? AND config_kind='REJECTION_REASON' AND status='ACTIVE'", fx.tenant),
   scalar("SELECT payload::jsonb->>'reason' FROM clinical_outbox WHERE tenant_id=? AND event_type='lab.notice.specimen_rejected' AND payload::jsonb->>'recipientId'=?", fx.tenant, nurse.toString()));
  assertEquals(1L, count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND event_type='lab.notice.specimen_rejected' AND payload::jsonb->>'recipientId'=?", fx.tenant, nurse.toString()));
 }
 /** A reason pasted from a spreadsheet holds a tab: the payload stays valid JSON and keeps it; the message, which M37 refuses with a control character, is one line. */
 @Test void aTabInTheReasonNeitherStopsTheRejectionNorTheMessage() {
  UUID u = UUID.randomUUID();
  Map<String, String> values = Map.of("orderId", u.toString(), "specimenId", u.toString(), "recipientId", u.toString(), "nurse", "true", "reason", "Clotted\t\"SYN\" \\ sample\u000b");
  String json = LabKernel.payload(values);
  assertTrue(json.chars().noneMatch(c -> c < 32), json);
  assertEquals(values, org.medicuria.safety.ContentJson.parse(json.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
  String body = String.valueOf(LabNotificationRelay.request(new ClinicalOutboxDispatcher.Event(u, u, u, "lab_notice", u, 1, "lab.notice.specimen_rejected", 1, u, json, 1)).orElseThrow().get("body"));
  assertEquals("Reason: Clotted \"SYN\" \\ sample. / Motif : Clotted \"SYN\" \\ sample.", body);
 }
 /** The report of an order reads its own critical calls only. */
 @Test void theCriticalCallsOfOneOrderAreReadAlone() throws Exception {
  configured();
  Received one = fx.receivedSpecimen(asked, tech, "SYN-T1"), other = fx.receivedSpecimen(asked, tech, "SYN-T1");
  entered(one, "1.5"); entered(other, "1.5");
  var d = fx.ctx(asked);
  assertEquals(List.of(one.order().toString()), new LabCriticalService(fx.kernel(d)).ofOrder(d, one.order()).stream().map(m -> m.get("orderId")).toList());
 }
 @Test void theMessageOpensTheResultForADoctorAndTheOrderForANurse() {
  UUID u = UUID.randomUUID(), order = UUID.randomUUID();
  Function<String, Map<String, Object>> of = n -> LabNotificationRelay.request(new ClinicalOutboxDispatcher.Event(u, u, u, "lab_notice", u, 1, LabFollowers.CRITICAL, 1, u,
   "{\"orderId\":\"" + order + "\",\"notificationId\":\"" + u + "\",\"recipientId\":\"" + u + "\",\"nurse\":\"" + n + "\",\"validated\":\"false\"}", 1)).orElseThrow();
  assertEquals("CRITICAL", of.apply("false").get("severity"));
  assertEquals(LabNotificationRelay.DOCTOR_PAGE + order, of.apply("false").get("link"));
  assertEquals(LabNotificationRelay.NURSE_PAGE + order, of.apply("true").get("link"));
  assertTrue(String.valueOf(of.apply("true").get("title")).contains("pas encore validé"));
 }
 /** The real laboratory behind the list of open work: an order without a sample is cancelled with STAY_ENDED, a started one is refused in the laboratory's own words. */
 @Test void theOpenWorkOfAStayUsesTheLaboratorysOwnCancellation() throws Exception {
  configured();
  var doctor = fx.ctx(asked);
  StayWork lab = StayWorks.all(fx::scoped, new LabModuleGate(Map.of(LabModuleGate.ENABLED_ENV, "true", LabModuleGate.AUTHORIZATION_REF_ENV, "SYNTH-AUTH-REF-0001")::get), ImagingModuleGate.disabled(), c -> null, new NursingModuleGate(k -> null), a -> ShiftAuthority.UNAVAILABLE).getFirst();
  UUID patient = fx.patient();
  UUID order = new LabOrderService(fx.kernel(doctor)).createOrder(doctor, UUID.randomUUID(), new LabOrderService.NewOrder(patient, UUID.randomUUID(), "ROUTINE", List.of("SYN-T1"), null, null), Instant.now()).id();
  try (Connection c = fx.direct(doctor)) {
   var lines = lab.open(c, doctor, patient, UUID.randomUUID(), 10);
   assertEquals(List.of(order), lines.stream().map(StayWork.Line::id).toList()); assertTrue(lines.getFirst().cancellable());
  }
  UUID command = UUID.randomUUID();
  lab.cancel(doctor, command, order, Instant.now()); lab.cancel(doctor, command, order, Instant.now());
  assertEquals("CANCELLED STAY_ENDED", scalar("SELECT status||' '||cancel_reason_code FROM lab_orders WHERE order_id=?", order));
  Received started = fx.receivedSpecimen(asked, tech, "SYN-T1");
  assertEquals("order_state", assertThrows(StayWork.NotCancelled.class, () -> lab.cancel(doctor, UUID.randomUUID(), started.order(), Instant.now())).code());
 }
}
