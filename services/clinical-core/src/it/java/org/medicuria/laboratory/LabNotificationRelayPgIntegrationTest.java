package org.medicuria.laboratory;

import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.laboratory.LabFixture.*;

import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.events.ClinicalOutboxRunner;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * M11 writes under the restricted runtime role; the relay reads under the separate restricted dispatcher role. M37 is an in-memory double with the published answer shapes
 * (the real M37 side is covered by M11AlertContractTest and NotificationInboxPgTest in operations-core). Synthetic content only.
 */
final class LabNotificationRelayPgIntegrationTest {
 private final LabFixture fx = new LabFixture();
 private final UUID doctor = UUID.randomUUID(), tech = UUID.randomUUID(), verifier = UUID.randomUUID(), verifier2 = UUID.randomUUID(), maker = UUID.randomUUID(), checker = UUID.randomUUID();
 private final Map<Object, Map<String, Object>> inbox = new LinkedHashMap<>();
 private final List<Map<String, Object>> sent = new ArrayList<>();
 private boolean down, refuse, superseded;
 private Instant now = Instant.now().plusSeconds(1);
 private final ServiceReader m37 = new ServiceReader() {
  @Override public Optional<Object> get(TrustedAccessContext a, String path) { throw new AssertionError("the relay never reads"); }
  @Override public Reply post(TrustedAccessContext a, String path, Map<String, Object> body) {
   assertEquals(body.containsKey("fields") ? "/api/v1/operations/M37/items" : "/api/v1/operations/connectors/M37/compose", path);
   if (down) throw new SafetyRefused("unavailable");
   if (refuse) return new Reply(409, Map.of("error", "idempotency_conflict"));
   sent.add(body);
   if (superseded) return new Reply(409, Map.of("error", "idempotency_result_superseded"));
   inbox.putIfAbsent(body.get("commandId"), body);
   return new Reply(201, Map.of("id", UUID.randomUUID().toString(), "module", "M37", "recordType", "MESSAGE", "facility", a.facilityId().toString(), "fields", body.getOrDefault("fields", Map.of())));
  }
 };
 private static Connection dispatcher() throws SQLException {
  String user = env("MEDICURIA_CC_TEST_DISPATCHER_USER"), password = env("MEDICURIA_CC_TEST_DISPATCHER_PASSWORD");
  Connection c = DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"), user == null ? "medicuria_outbox_dispatcher" : user, password == null ? "cc-ci-only" : password);
  c.setAutoCommit(false);
  return c;
 }
 /** A new instance each time, as after a restart; the clock moves past the back-off. */
 private void round() {
  now = now.plusSeconds(180);
  ClinicalOutboxRunner r = LabNotificationRelay.runner(m37, LabNotificationRelayPgIntegrationTest::dispatcher, Clock.fixed(now, ZoneOffset.UTC));
  r.runOnce();
 }
 private void configured() throws Exception {
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));
  try (var c = admin()) { exec(c, "UPDATE clinical_outbox SET delivered_at=now() WHERE delivered_at IS NULL AND dead_lettered_at IS NULL"); } // events of earlier tests are not ours
  fx.seed();
  fx.qualifyVerifier(fx.fac, verifier); fx.qualifyVerifier(fx.fac, verifier2);
  fx.configure(maker, checker, "TEST", LabFixture.test("SYN-T1", "SYN-SPECIMEN"));
 }
 private UUID verified(Received r, String value) throws Exception {
  var t = fx.ctx(tech); var v = fx.ctx(verifier);
  UUID id = new LabResultService(fx.kernel(t)).enter(t, UUID.randomUUID(), r.specimen(), quantity("SYN-T1", "SYN-A1", value, "SYN-U"), Instant.now()).id();
  new LabResultService(fx.kernel(v)).verify(v, UUID.randomUUID(), id, "VERIFIED", null, Instant.now());
  return id;
 }
 private UUID released(Received r) throws Exception { var v = fx.ctx(verifier); return new LabReportService(fx.kernel(v)).release(v, UUID.randomUUID(), r.order(), null, Instant.now()).id(); }
 private UUID amended(UUID result, UUID report) throws Exception {
  var t = fx.ctx(tech); var v = fx.ctx(verifier2);
  UUID fixed = new LabResultService(fx.kernel(t)).amend(t, UUID.randomUUID(), result, quantity("SYN-T1", "SYN-A1", "6.25", "SYN-U"), "SYN_CORRECTION", Instant.now()).id();
  new LabResultService(fx.kernel(v)).verify(v, UUID.randomUUID(), fixed, "VERIFIED", null, Instant.now());
  return new LabReportService(fx.kernel(v)).amend(v, UUID.randomUUID(), report, "SYN_CORRECTION", null, null, Instant.now()).id();
 }
 @SuppressWarnings("unchecked") private List<Map<String, Object>> fields() { return inbox.values().stream().filter(b -> b.containsKey("fields")).map(b -> (Map<String, Object>) b.get("fields")).toList(); }
 /** The messages about results, in the order they arrived: title and link of each. */
 private List<String> results() { return inbox.values().stream().filter(b -> b.containsKey("link")).map(b -> String.valueOf(b.get("title")).split(" / ")[0] + " " + b.get("link")).toList(); }
 private static String ready(UUID order) { return "Laboratory results ready " + LabNotificationRelay.DOCTOR_PAGE + order; }
 private static String corrected(UUID order) { return "Laboratory report corrected " + LabNotificationRelay.DOCTOR_PAGE + order; }
 private long pending() throws SQLException { return count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND aggregate_type IN ('lab_report','lab_critical','lab_notice') AND delivered_at IS NULL AND dead_lettered_at IS NULL", fx.tenant); }
 private long dead() throws SQLException { return count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND dead_lettered_at IS NOT NULL", fx.tenant); }

 @Test void aReportAndItsAmendmentReachTheOrderingDoctorInOrderAfterAnOutageAndOnlyOnce() throws Exception {
  configured();
  Received r = fx.receivedSpecimen(doctor, tech, "SYN-T1");
  down = true;
  UUID result = verified(r, "5.75"), v1 = released(r);
  round(); // the relay has started in this facility: from here on every event is sent, in order
  UUID v2 = amended(result, v1);
  for (int i = 0; i < 15; i++) round();
  assertEquals(3L, pending()); assertEquals(0L, dead(), "an outage never dead-letters a report");
  assertEquals("M37_UNAVAILABLE", scalar("SELECT last_error_class FROM clinical_outbox WHERE tenant_id=? AND event_type='lab.notice.results_ready'", fx.tenant), "the failure is visible on the event");
  assertEquals("0", scalar("SELECT delivery_attempts::text FROM clinical_outbox WHERE tenant_id=? AND event_type='lab.report.amended'", fx.tenant), "the amendment waits for the first message");
  down = false;
  round();
  assertEquals(List.of(ready(r.order())), results(), "told once, at the validation");
  round(); round(); round();
  assertNotNull(v2);
  assertEquals(List.of(ready(r.order()), corrected(r.order())), results(), "the release is no second message; the newest message is the amendment");
  assertEquals(2, sent.size(), "a delivered event is never sent again"); assertEquals(0L, pending());
  for (var m : sent) assertEquals(doctor.toString(), m.get("recipientRef"));
  String all = sent.toString();
  for (String secret : List.of(r.patient().toString(), "SYN-T1", "SYN-A1", "5.75", "6.25", r.accession())) assertFalse(all.contains(secret), "references only: " + secret);
 }

 @Test void aLostAnswerRepeatsTheSameCommandAndASupersededMessageCountsAsReceived() throws Exception {
  configured();
  Received r = fx.receivedSpecimen(doctor, tech, "SYN-T1"); verified(r, "5");
  var crashed = new ServiceReader() {
   @Override public Optional<Object> get(TrustedAccessContext a, String p) { return Optional.empty(); }
   @Override public Reply post(TrustedAccessContext a, String p, Map<String, Object> b) { m37.post(a, p, b); throw new SafetyRefused("unavailable"); }
  };
  now = now.plusSeconds(180);
  LabNotificationRelay.runner(crashed, LabNotificationRelayPgIntegrationTest::dispatcher, Clock.fixed(now, ZoneOffset.UTC)).runOnce();
  assertEquals(1L, pending());
  superseded = true; round();
  assertEquals(0L, pending()); assertEquals(0L, dead()); assertEquals(2, sent.size()); assertEquals(sent.get(0), sent.get(1), "same command id and body"); assertEquals(1, inbox.size());
 }

 @Test void aCriticalAlertGoesToItsRecipientThenToTheRoleAndAnAcknowledgementSendsNothing() throws Exception {
  configured();
  fx.configure(maker, checker, "CRITICAL_LIMIT", LabFixture.interval("SYN-T1", "SYN-A1", "SYN-U", "2.0", "9.0"));
  fx.configure(maker, checker, "ESCALATION_TIMER", LabFixture.timer(60));
  UUID result = verified(fx.receivedSpecimen(doctor, tech, "SYN-T1"), "1.5");
  String alert = scalar("SELECT notification_id::text FROM lab_critical_notifications WHERE result_id=?", result);
  round();
  assertEquals(1, fields().size());
  assertEquals(Map.of("title", "Critical laboratory result, not yet validated", "recipientRef", doctor.toString(), "templateRef", "M11_CRITICAL_RESULT", "channel", "internal", "severity", "CRITICAL", "escalationRef", "m11:critical/" + alert), fields().getFirst());
  assertEquals(1, results().size(), "the validation of the order is told beside the alert");
  var s = fx.ctx(tech); new LabCriticalService(fx.kernel(s)).sweep(s, UUID.randomUUID(), Instant.now().plusSeconds(120));
  round();
  assertEquals("M11_CRITICAL_ESCALATED", fields().getLast().get("templateRef")); assertTrue(String.valueOf(fields().getLast().get("recipientRef")).startsWith("role:"));
  var d = new TrustedAccessContext(fx.tenant, fx.fac, doctor, Set.of("lab:read", "lab:critical_ack"), Set.of());
  new LabCriticalService(fx.kernel(d)).acknowledge(d, UUID.randomUUID(), UUID.fromString(alert), true, null, Instant.now().plusSeconds(130));
  round();
  assertEquals(3, sent.size()); assertEquals(0L, pending());
  assertEquals("ACKNOWLEDGED", scalar("SELECT status FROM lab_critical_notifications WHERE notification_id=?::uuid", alert));
 }

 @Test void aRefusalIsDeadLetteredAndTheDispatcherRoleReadsNoClinicalTable() throws Exception {
  configured(); refuse = true;
  Received r = fx.receivedSpecimen(doctor, tech, "SYN-T1"); verified(r, "5");
  for (int i = 0; i < 10; i++) round();
  assertEquals(1L, dead()); assertEquals(0, inbox.size());
  // The notice never reached the doctor, so the release does tell them.
  refuse = false; released(r); round();
  assertEquals(List.of(ready(r.order())), results());
  try (Connection c = dispatcher(); Statement s = c.createStatement()) {
   assertEquals("42501", assertThrows(SQLException.class, () -> s.executeQuery("SELECT 1 FROM lab_reports")).getSQLState());
  }
 }

 private String traced(String type) throws SQLException {
  return scalar("SELECT s.reason FROM lab_alert_suppressions s JOIN clinical_outbox o USING(tenant_id,facility_id,event_id) WHERE s.tenant_id=? AND o.event_type=?", fx.tenant, type);
 }
 private void critical() throws Exception {
  fx.configure(maker, checker, "CRITICAL_LIMIT", LabFixture.interval("SYN-T1", "SYN-A1", "SYN-U", "2.0", "9.0"));
  fx.configure(maker, checker, "ESCALATION_TIMER", LabFixture.timer(60));
 }
 private void acknowledge(String alert) throws Exception {
  var d = new TrustedAccessContext(fx.tenant, fx.fac, doctor, Set.of("lab:read", "lab:critical_ack"), Set.of());
  new LabCriticalService(fx.kernel(d)).acknowledge(d, UUID.randomUUID(), UUID.fromString(alert), true, null, Instant.now().plusSeconds(130));
 }

 @Test void theFirstStartSendsOpenCriticalResultsFirstAndOnlyTheCurrentReport() throws Exception {
  configured(); critical();
  Received r = fx.receivedSpecimen(doctor, tech, "SYN-T1");
  UUID result = verified(r, "5.75"), v2 = amended(result, released(r));
  String done = scalar("SELECT notification_id::text FROM lab_critical_notifications WHERE result_id=?", verified(fx.receivedSpecimen(doctor, tech, "SYN-T1"), "1.5"));
  acknowledge(done);
  String open = scalar("SELECT notification_id::text FROM lab_critical_notifications WHERE result_id=?", verified(fx.receivedSpecimen(doctor, tech, "SYN-T1"), "1.4"));
  down = true; round(); down = false;
  for (int i = 0; i < 4; i++) round();
  assertNotNull(v2);
  assertEquals(List.of("m11:critical/" + open), fields().stream().map(f -> f.get("escalationRef")).toList());
  assertTrue(results().contains(corrected(r.order())));
  assertEquals(5, sent.size(), "one open alert, three validated orders, one corrected report"); assertEquals(0L, pending()); assertEquals(0L, dead());
  assertEquals("REPORT_AMENDED_LATER", traced("lab.report.released")); assertEquals("CRITICAL_ALREADY_ACKNOWLEDGED", traced("lab.critical.created"));
  assertEquals(2L, count("SELECT count(*) FROM lab_alert_suppressions WHERE tenant_id=?", fx.tenant), "the open critical result has no trace row: it was sent");
  try (Connection c = dispatcher(); Statement s = c.createStatement()) {
   assertEquals("42501", assertThrows(SQLException.class, () -> s.executeUpdate("DELETE FROM lab_alert_suppressions")).getSQLState());
  }
  // The database itself refuses to close an unacknowledged critical result.
  try (var c = admin()) {
   assertEquals("23514", assertThrows(SQLException.class, () -> exec(c, "INSERT INTO lab_alert_suppressions(tenant_id,facility_id,event_id,reason,superseding_event_id) SELECT o.tenant_id,o.facility_id,o.event_id,'CRITICAL_ALREADY_ACKNOWLEDGED',a.event_id FROM clinical_outbox o JOIN clinical_outbox a ON a.tenant_id=o.tenant_id AND a.event_type='lab.critical.acknowledged' WHERE o.tenant_id=? AND o.event_type='lab.critical.created' AND o.aggregate_id=?::uuid", fx.tenant, open)).getSQLState());
  }
 }

 @Test void aRefusedCriticalAlertIsRetriedUntilTheResultIsAcknowledged() throws Exception {
  configured(); critical(); refuse = true;
  String alert = scalar("SELECT notification_id::text FROM lab_critical_notifications WHERE result_id=?", verified(fx.receivedSpecimen(doctor, tech, "SYN-T1"), "1.5"));
  for (int i = 0; i < 14; i++) round();
  assertEquals(1L, dead(), "the ordinary message about the validation is given up after ten refusals"); assertEquals(1L, pending(), "the alert is not");
  assertEquals("M37_REFUSED", scalar("SELECT last_error_class FROM clinical_outbox WHERE tenant_id=? AND event_type='lab.critical.created'", fx.tenant));
  acknowledge(alert); round();
  assertEquals(2L, dead()); assertEquals(0L, pending());
 }

 /** operations-core checks that M37 accepts this same file (M11AlertContractTest). */
 @Test void theSharedContractFileIsWhatTheRelayBuilds() throws Exception {
  String u = "00000000-0000-4000-8000-00000000000", recipient = "\"recipientId\":\"" + u + "6\"", order = "\"orderId\":\"" + u + "3\",";
  List<Object> built = new ArrayList<>();
  for (String[] e : new String[][] {
    {"lab.critical.created", "1", order + "\"notificationId\":\"" + u + "7\"," + recipient}, {"lab.critical.escalated", "2", "\"notificationId\":\"" + u + "7\",\"escalateToRoleCode\":\"SYNTHETIC_ROLE\""}}) {
   var body = new HashMap<>(LabNotificationRelay.request(event(e[0], Long.parseLong(e[1]), "{" + e[2] + "}")).orElseThrow());
   assertNotNull(body.remove("commandId")); built.add(body);
  }
  assertEquals(ContentJson.parse(java.nio.file.Files.readAllBytes(java.nio.file.Path.of("../../contracts/m11-alerts-m37.json"))), built);
  // Each message about results names one order in its link; a nurse gets the page a nurse may open.
  var doctors = LabNotificationRelay.request(event("lab.report.released", 1, "{" + order + "\"reportId\":\"" + u + "4\"," + recipient + "}")).orElseThrow();
  assertEquals(LabNotificationRelay.DOCTOR_PAGE + u + "3", doctors.get("link")); assertEquals("MEDIUM", doctors.get("severity"));
  assertEquals(LabNotificationRelay.NURSE_PAGE + u + "3", LabNotificationRelay.request(event(LabReadyNotices.WARD, 1, "{" + order + "\"nurse\":\"true\"," + recipient + "}")).orElseThrow().get("link"));
  // The nurse who must draw again reads why, and lands on the samples to take.
  var again = LabNotificationRelay.request(event("lab.notice.specimen_rejected", 1, "{" + order + "\"specimenId\":\"" + u + "5\",\"nurse\":\"true\",\"reason\":\"Clotted\"," + recipient + "}")).orElseThrow();
  assertEquals(LabNotificationRelay.SAMPLES_PAGE, again.get("link")); assertTrue(String.valueOf(again.get("body")).contains("Clotted"));
  assertTrue(LabNotificationRelay.request(event("lab.critical.attempted", 1, "{}")).isEmpty());
  assertThrows(IllegalStateException.class, () -> LabNotificationRelay.request(event("lab.report.withdrawn", 3, "{}")), "an unknown event is never swallowed");
 }
 private static org.medicuria.events.ClinicalOutboxDispatcher.Event event(String type, long revision, String payload) {
  return new org.medicuria.events.ClinicalOutboxDispatcher.Event(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), "lab_report", UUID.randomUUID(), revision, type, 1, UUID.randomUUID(), payload, 1);
 }

 @Test void withoutEverySettingNothingIsClaimed() {
  var warnings = new ArrayList<String>();
  var all = new HashMap<>(Map.of("MEDICURIA_M11_ALERTS_ORIGIN", "https://m37.synthetic.test", "MEDICURIA_M11_ALERTS_ISSUER", "https://issuer.synthetic.test", "MEDICURIA_M11_ALERTS_AUDIENCE", "synth-aud",
   "MEDICURIA_M11_ALERTS_SERVICE_ACTOR_ID", UUID.randomUUID().toString(), "MEDICURIA_M11_ALERTS_TOKEN_DIR", java.nio.file.Path.of("").toAbsolutePath().toString()));
  assertNotNull(LabNotificationRelay.configured(all, () -> { throw new AssertionError(); }, fx.tenant, fx.tenant, Clock.systemUTC(), warnings)); assertTrue(warnings.isEmpty());
  assertNull(LabNotificationRelay.configured(Map.of(), () -> { throw new AssertionError(); }, fx.tenant, fx.tenant, Clock.systemUTC(), warnings));
  for (String k : all.keySet()) { var part = new HashMap<>(all); part.remove(k); assertNull(LabNotificationRelay.configured(part, () -> { throw new AssertionError(); }, fx.tenant, fx.tenant, Clock.systemUTC(), warnings), k); }
  assertEquals(6, warnings.size());
 }
}
