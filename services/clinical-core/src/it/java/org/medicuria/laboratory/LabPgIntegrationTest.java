package org.medicuria.laboratory;

import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.laboratory.LabFixture.*;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.security.TrustedAccessContext;

/**
 * M11 laboratory against real PostgreSQL 18 as the restricted NOBYPASSRLS runtime role: configuration governance, specimen identity, raw-versus-flagged
 * results, two-step verification (service and direct SQL), critical results (H05), amendments and report lineage, RLS / IDOR, replay, concurrency, crash
 * atomicity and the audit chain. Synthetic, obviously non-clinical codes only; nothing here is a default shipped by the module.
 */
final class LabPgIntegrationTest {
 private static final String FLAG = "MEDICURIA_CC_PG_TEST";
 private final LabFixture fx = new LabFixture();
 private final UUID clinician = UUID.randomUUID(), tech = UUID.randomUUID(), verifier = UUID.randomUUID(), verifier2 = UUID.randomUUID(), maker = UUID.randomUUID(), checker = UUID.randomUUID(), unqualified = UUID.randomUUID();

 private void ready() throws SQLException {
  Assumptions.assumeTrue(LabFixture.enabled(), FLAG);
  fx.seed();
  fx.qualifyVerifier(fx.fac, verifier);
  fx.qualifyVerifier(fx.fac, verifier2);
 }
 private LabOrderService orders(UUID actor) { var a = fx.ctx(actor); return new LabOrderService(fx.kernel(a)); }
 private LabResultService results(UUID actor) { var a = fx.ctx(actor); return new LabResultService(fx.kernel(a)); }
 private LabCriticalService critical(UUID actor) { var a = fx.ctx(actor); return new LabCriticalService(fx.kernel(a)); }
 private LabReportService reports(UUID actor) { var a = fx.ctx(actor); return new LabReportService(fx.kernel(a)); }
 private void setUpTest(String code) { fx.configure(maker, checker, "TEST", LabFixture.test(code, "SYN-SPECIMEN")); }
 private String attempt(TrustedAccessContext a, String sql, Object... args) {
  try (Connection c = fx.direct(a); PreparedStatement s = c.prepareStatement(sql)) {
   for (int i = 0; i < args.length; i++) s.setObject(i + 1, args[i]);
   if (sql.trim().toUpperCase(Locale.ROOT).startsWith("SELECT")) s.executeQuery(); else s.executeUpdate();
   c.commit();
   return "OK";
  } catch (SQLException e) { return e.getSQLState() + ":" + e.getMessage(); }
 }
 private UUID enter(UUID actor, Received r, String analyte, String value, String unit) {
  var a = fx.ctx(actor);
  return new LabResultService(fx.kernel(a)).enter(a, UUID.randomUUID(), r.specimen(), quantity("SYN-T1", analyte, value, unit), Instant.now()).id();
 }
 private void verify(UUID actor, UUID result) {
  var a = fx.ctx(actor);
  new LabResultService(fx.kernel(a)).verify(a, UUID.randomUUID(), result, "VERIFIED", null, Instant.now());
 }

 // ------------------------------------------------------------------ governance: empty configuration refuses, maker-checker
 @Test void emptyConfigurationRefusesAndMakerCheckerIsEnforced() throws Exception {
  ready();
  var ca = fx.ctx(clinician);
  assertEquals("configuration_empty", refusal(() -> orders(clinician).createOrder(ca, UUID.randomUUID(), new LabOrderService.NewOrder(fx.patient(), UUID.randomUUID(), "ROUTINE", List.of("SYN-T1"), null, null), Instant.now())));
  assertTrue(new LabConfigService(fx.kernel(ca)).list(ca, "TEST").isEmpty(), "ships empty");
  // Whoever proposes or approves the set-up reads it without lab:read; another right does not open it.
  for (String right : List.of("lab:config_propose", "lab:config_review")) {
   var setup = fx.ctx(UUID.randomUUID(), right);
   assertTrue(new LabConfigService(fx.kernel(setup)).list(setup, "TEST").isEmpty(), right);
   assertNotNull(new LabSettingsService(fx.kernel(setup)).view(setup).get("version"), right);
  }
  var other = fx.ctx(UUID.randomUUID(), "clinical:workflow_rules");
  assertEquals("permission_denied", refusal(() -> new LabConfigService(fx.kernel(other)).list(other, "TEST")));
  var m = fx.ctx(maker);
  // the hospital asks for a second person (lab.managerMayApproveOwnProposal off)
  fx.onePerson(maker, null, false);
  UUID id = new LabConfigService(fx.kernel(m)).propose(m, UUID.randomUUID(), "TEST", LabFixture.test("SYN-T1", "SYN-SPECIMEN"), Instant.now()).id();
  assertEquals("self_review_refused", refusal(() -> new LabConfigService(fx.kernel(m)).review(m, UUID.randomUUID(), id, true, null, Instant.now())));
  assertEquals("configuration_empty", refusal(() -> orders(clinician).createOrder(ca, UUID.randomUUID(), new LabOrderService.NewOrder(fx.patient(), UUID.randomUUID(), "ROUTINE", List.of("SYN-T1"), null, null), Instant.now())), "a PROPOSED test is not usable");
  // the database repeats the maker-checker rule for direct SQL (checker column forged to the proposer is refused by CHECK)
  assertTrue(attempt(m, "UPDATE lab_config_versions SET status='ACTIVE', reviewed_by=?, reviewed_at=now() WHERE config_id=?", maker, id).startsWith("23514"), "reviewed_by <> proposed_by");
  var k = fx.ctx(checker);
  new LabConfigService(fx.kernel(k)).review(k, UUID.randomUUID(), id, true, null, Instant.now());
  assertEquals("test_not_configured", refusal(() -> orders(clinician).createOrder(ca, UUID.randomUUID(), new LabOrderService.NewOrder(fx.patient(), UUID.randomUUID(), "ROUTINE", List.of("SYN-T1", "SYN-OTHER"), null, null), Instant.now())));
  assertNotNull(orders(clinician).createOrder(ca, UUID.randomUUID(), new LabOrderService.NewOrder(fx.patient(), UUID.randomUUID(), "STAT", List.of("SYN-T1"), "synthetic indication", null), Instant.now()));
  // configuration content is not updatable by the runtime role (column-level grants) and never deletable
  assertTrue(attempt(k, "UPDATE lab_config_versions SET display = 'x' WHERE config_id=?", id).startsWith("42501"));
  assertTrue(attempt(fx.ctx(maker), "DELETE FROM lab_config_versions WHERE config_id=?", id).startsWith("42501"), "no DELETE privilege");
  assertEquals("module_not_authorized", refusalWithGate(fx, () -> orders(clinician).createOrder(ca, UUID.randomUUID(), new LabOrderService.NewOrder(UUID.randomUUID(), UUID.randomUUID(), "ROUTINE", List.of("SYN-T1"), null, null), Instant.now())));
 }
 private static String refusalWithGate(LabFixture fx, Runnable r) {
  fx.env.remove(LabModuleGate.AUTHORIZATION_REF_ENV);
  try { return refusal(r); } finally { fx.env.put(LabModuleGate.AUTHORIZATION_REF_ENV, AUTH_REF); }
 }

 // ------------------------------------------------------------------ slice 1+2: positive specimen identification, receipt, rejection
 @Test void positiveIdentificationReceiptAndRejectionWithRecollection() throws Exception {
  ready();
  setUpTest("SYN-T1");
  UUID patient = fx.patient();
  var ca = fx.ctx(clinician);
  UUID order = orders(clinician).createOrder(ca, UUID.randomUUID(), new LabOrderService.NewOrder(patient, UUID.randomUUID(), "ROUTINE", List.of("SYN-T1"), null, null), Instant.now()).id();
  assertEquals("REQUESTED", scalar("SELECT status FROM lab_orders WHERE order_id=?", order));
  var svc = orders(tech);
  var ta = fx.ctx(tech);
  UUID acceptCmd = UUID.randomUUID();
  svc.accept(ta, acceptCmd, order, Instant.now());
  assertTrue(svc.accept(ta, acceptCmd, order, Instant.now()).replayed(), "replay of the same command returns the original");
  assertEquals("command_id_reused", refusal(() -> svc.cancel(ta, acceptCmd, order, "SYN_CANCEL", Instant.now())), "same id, different command");
  String[] sp = specimenOf(order);
  UUID specimen = UUID.fromString(sp[0]);
  assertTrue(sp[1].matches("^LAB[A-HJ-NP-Z2-9]{10}$"));
  var good = new LabOrderService.Collection(List.of("NAME", "BIRTH_DATE"), sp[1], "SYN-CONTAINER", Instant.now());
  assertEquals("invalid_collection", refusal(() -> svc.collect(ta, UUID.randomUUID(), specimen, new LabOrderService.Collection(List.of("NAME"), sp[1], "SYN-CONTAINER", Instant.now()), Instant.now())), "one identifier is not positive identification");
  assertEquals("invalid_collection", refusal(() -> svc.collect(ta, UUID.randomUUID(), specimen, new LabOrderService.Collection(List.of("NAME", "NAME"), sp[1], "SYN-CONTAINER", Instant.now()), Instant.now())), "two identical identifiers are one identifier");
  assertEquals("label_mismatch", refusal(() -> svc.collect(ta, UUID.randomUUID(), specimen, new LabOrderService.Collection(List.of("NAME", "BIRTH_DATE"), "LABAAAAAAAAAA", "SYN-CONTAINER", Instant.now()), Instant.now())));
  assertEquals("invalid_collection_time", refusal(() -> svc.collect(ta, UUID.randomUUID(), specimen, new LabOrderService.Collection(List.of("NAME", "BIRTH_DATE"), sp[1], "SYN-CONTAINER", Instant.now().plusSeconds(3600)), Instant.now())));
  assertEquals("specimen_state", refusal(() -> svc.receive(ta, UUID.randomUUID(), specimen, sp[1], true, Instant.now())), "cannot receive before collection");
  svc.collect(ta, UUID.randomUUID(), specimen, good, Instant.now());
  assertEquals("COLLECTED", scalar("SELECT status FROM lab_orders WHERE order_id=?", order));
  assertEquals("specimen_state", refusal(() -> svc.collect(ta, UUID.randomUUID(), specimen, good, Instant.now())), "collected once");
  // the hospital asks for a second person (lab.samePersonMayReceive off): the collector cannot receive their own specimen
  fx.onePerson(maker, false, null);
  assertEquals("self_receipt_refused", refusal(() -> svc.receive(ta, UUID.randomUUID(), specimen, sp[1], true, Instant.now())));
  var bench = fx.ctx(UUID.randomUUID());
  var benchSvc = new LabOrderService(fx.kernel(bench));
  assertEquals("label_mismatch", refusal(() -> benchSvc.receive(bench, UUID.randomUUID(), specimen, "LABAAAAAAAAAA", true, Instant.now())));
  assertEquals("condition_not_acceptable", refusal(() -> benchSvc.receive(bench, UUID.randomUUID(), specimen, sp[1], false, Instant.now())));
  // rejection needs a reason from the governed set, which is empty
  assertEquals("configuration_empty", refusal(() -> svc.reject(ta, UUID.randomUUID(), specimen, "SYN_HEMOLYZED", null, Instant.now())));
  fx.configure(maker, checker, "REJECTION_REASON", LabFixture.reason("SYN_HEMOLYZED"));
  assertEquals("reason_not_configured", refusal(() -> svc.reject(ta, UUID.randomUUID(), specimen, "SYN_OTHER", null, Instant.now())));
  UUID replacement = svc.reject(ta, UUID.randomUUID(), specimen, "SYN_HEMOLYZED", "synthetic note", Instant.now()).id();
  assertEquals("REJECTED", scalar("SELECT status FROM lab_specimens WHERE specimen_id=?", specimen));
  assertEquals("AWAITING_COLLECTION", scalar("SELECT status FROM lab_specimens WHERE specimen_id=?", replacement));
  assertEquals(specimen.toString(), scalar("SELECT replaces_specimen_id::text FROM lab_specimens WHERE specimen_id=?", replacement));
  assertEquals("RECOLLECT_REQUIRED", scalar("SELECT status FROM lab_orders WHERE order_id=?", order));
  assertEquals("specimen_state", refusal(() -> svc.receive(ta, UUID.randomUUID(), specimen, sp[1], true, Instant.now())), "a rejected specimen is final");
  String acc2 = scalar("SELECT accession_no FROM lab_specimens WHERE specimen_id=?", replacement);
  assertNotEquals(sp[1], acc2, "the recollected specimen has its own accession");
  svc.collect(ta, UUID.randomUUID(), replacement, new LabOrderService.Collection(List.of("NAME", "BIRTH_DATE"), acc2, "SYN-CONTAINER", Instant.now()), Instant.now());
  // database-level positive identification: a COLLECTED row cannot be changed to a label read-back that differs from the accession (direct SQL as the runtime role)
  assertTrue(attempt(ta, "UPDATE lab_specimens SET collect_label_readback='LABAAAAAAAAAA' WHERE specimen_id=?", replacement).startsWith("23514"));
  assertTrue(attempt(ta, "UPDATE lab_specimens SET status='RECEIVED', version=version+1, received_by=?, received_at=now(), receive_label_readback='LABAAAAAAAAAA', condition_acceptable=true WHERE specimen_id=?", tech, replacement).startsWith("23514"), "a wrong label read-back cannot be received through SQL either");
  benchSvc.receive(bench, UUID.randomUUID(), replacement, acc2, true, Instant.now());
  assertEquals("RECEIVED", scalar("SELECT status FROM lab_orders WHERE order_id=?", order));
  assertTrue(count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND event_type IN ('lab.specimen.rejected','lab.specimen.received','lab.specimen.collected','lab.order.recollect_required')", fx.tenant) >= 4);
  assertEquals(0L, count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND payload::text ~* '(name|birth|value)'", fx.tenant), "payloads carry identifiers only");
 }

 // ------------------------------------------------------------------ slice 3: never infer, two-step verification
 @Test void resultsAreRawUnlessAGovernedPolicyMatchesExactly() throws Exception {
  ready();
  fx.configure(maker, checker, "TEST", LabFixture.test("SYN-T1", "SYN-SPECIMEN", List.of("SYN-A1","SYN-A2","SYN-A3")));
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID raw = enter(tech, r, "SYN-A1", "5.0", "SYN-U");
  assertNull(scalar("SELECT interpretation FROM lab_results WHERE result_id=?", raw), "no configuration: raw, never normal/abnormal/critical");
  assertNull(scalar("SELECT reference_policy_id::text FROM lab_results WHERE result_id=?", raw));
  assertEquals("NOT_EVALUATED", ((List<Map<String, Object>>) results(clinician).forOrder(fx.ctx(clinician), r.order()).get("results")).get(0).get("interpretation"));
  // direct SQL cannot fabricate a normal flag: the policy that would justify it must be pinned
  assertTrue(attempt(fx.ctx(tech), "INSERT INTO lab_results (tenant_id,facility_id,result_id,command_id,order_id,specimen_id,patient_id,test_code,analyte_code,value_kind,value_numeric,unit,observed_at,source,payload_digest,interpretation,status,entered_by,entered_at) VALUES (?,?,?,?,?,?,?,'SYN-T1','SYN-A2','QUANTITY',1,'SYN-U',now(),'MANUAL_ENTRY',repeat('a',64),'WITHIN_REFERENCE','ENTERED',?,now())",
    fx.tenant, fx.fac, UUID.randomUUID(), UUID.randomUUID(), r.order(), r.specimen(), r.patient(), tech).startsWith("23514"), "flag without policy refused by CHECK");
  fx.configure(maker, checker, "REFERENCE_INTERVAL", LabFixture.interval("SYN-T1", "SYN-A2", "SYN-U", "3.0", "8.0"));
  var rr = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID within = enter(tech, rr, "SYN-A2", "3.0", "SYN-U");
  assertEquals("WITHIN_REFERENCE", scalar("SELECT interpretation FROM lab_results WHERE result_id=?", within), "bounds are inclusive");
  assertNotNull(scalar("SELECT reference_policy_id::text FROM lab_results WHERE result_id=?", within));
  UUID outside = enter(tech, fx.receivedSpecimen(clinician, tech, "SYN-T1"), "SYN-A2", "8.5", "SYN-U");
  assertEquals("OUTSIDE_REFERENCE", scalar("SELECT interpretation FROM lab_results WHERE result_id=?", outside));
  UUID otherUnit = enter(tech, fx.receivedSpecimen(clinician, tech, "SYN-T1"), "SYN-A2", "5.0", "SYN-OTHER-UNIT");
  assertNull(scalar("SELECT interpretation FROM lab_results WHERE result_id=?", otherUnit), "no unit conversion, no nearest match");
  var tr = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  var ta = fx.ctx(tech);
  UUID text = results(tech).enter(ta, UUID.randomUUID(), tr.specimen(), new LabResultService.Entry("SYN-T1", "SYN-A3", "TEXT", "synthetic text", null, null, Instant.now().minusSeconds(1)), Instant.now()).id();
  assertNull(scalar("SELECT interpretation FROM lab_results WHERE result_id=?", text));
  // no critical limit was compared with these: the validator and the doctor are told why (HAZ-13)
  assertEquals("NOT_EVALUATED|NO_LIMIT", criticalCheck(rr.order()), "no critical limit is set for the line");
  assertEquals("NOT_EVALUATED|WORD_RESULT", criticalCheck(tr.order()));
  fx.configure(maker, checker, "CRITICAL_LIMIT", LabFixture.interval("SYN-T1", "SYN-A2", "SYN-U", "1.0", "20.0"));
  var checked = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  enter(tech, checked, "SYN-A2", "5.0", "SYN-U");
  assertEquals("CHECKED|null", criticalCheck(checked.order()));
  var unitOrder = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  enter(tech, unitOrder, "SYN-A2", "500", "SYN-OTHER-UNIT");
  assertEquals("NOT_EVALUATED|OTHER_UNIT", criticalCheck(unitOrder.order()), "the limit in force is in another unit");
  // closed value shapes and ordering rules
  assertEquals("test_not_ordered", refusal(() -> results(tech).enter(ta, UUID.randomUUID(), tr.specimen(), quantity("SYN-NOT-ORDERED", "SYN-A1", "1", "SYN-U"), Instant.now())));
  assertEquals("invalid_result", refusal(() -> results(tech).enter(ta, UUID.randomUUID(), tr.specimen(), quantity("SYN-T1", "SYN-A1", "1e5", "SYN-U"), Instant.now())));
  assertEquals("result_already_entered", refusal(() -> results(tech).enter(ta, UUID.randomUUID(), tr.specimen(), new LabResultService.Entry("SYN-T1", "SYN-A3", "TEXT", "again", null, null, Instant.now().minusSeconds(1)), Instant.now())));
  UUID corrected = results(tech).supersede(ta, UUID.randomUUID(), text, new LabResultService.Entry("SYN-T1", "SYN-A3", "TEXT", "synthetic corrected", null, null, Instant.now().minusSeconds(1)), Instant.now()).id();
  assertEquals("SUPERSEDED", scalar("SELECT status FROM lab_results WHERE result_id=?", text));
  assertEquals(text.toString(), scalar("SELECT supersedes_id::text FROM lab_results WHERE result_id=?", corrected));
  // a specimen that is not RECEIVED takes no result
  UUID patient = fx.patient();
  var ca = fx.ctx(clinician);
  UUID order = orders(clinician).createOrder(ca, UUID.randomUUID(), new LabOrderService.NewOrder(patient, UUID.randomUUID(), "ROUTINE", List.of("SYN-T1"), null, null), Instant.now()).id();
  orders(tech).accept(ta, UUID.randomUUID(), order, Instant.now());
  UUID unreceived = UUID.fromString(specimenOf(order)[0]);
  assertEquals("specimen_not_received", refusal(() -> results(tech).enter(ta, UUID.randomUUID(), unreceived, quantity("SYN-T1", "SYN-A1", "1", "SYN-U"), Instant.now())));
 }

 /** criticalCheck and its reason, as the read of an order gives them; the waiting list must say the same. */
 @SuppressWarnings("unchecked") private String criticalCheck(UUID order) throws Exception {
  var a = fx.ctx(clinician);
  var row = ((List<Map<String, Object>>) results(clinician).forOrder(a, order).get("results")).get(0);
  var waiting = results(clinician).pending(a).stream().filter(m -> row.get("resultId").equals(m.get("resultId"))).findFirst().orElseThrow();
  assertEquals(row.get("criticalCheck"), waiting.get("criticalCheck"));
  assertEquals(row.get("criticalCheckReason"), waiting.get("criticalCheckReason"));
  assertFalse(row.containsKey("criticalCompared") || row.containsKey("criticalOtherUnit"), "working columns are not sent");
  return row.get("criticalCheck") + "|" + row.get("criticalCheckReason");
 }

 /** V1214: with the hospital setting on, the lab:verify job right stands in for a missing LAB_RESULT_VERIFIER entry; the second person and a revoked entry do not change. */
 @Test void workByJobVerifiesWithoutAnEntryButNeverTheOwnResult() throws Exception {
  ready();
  setUpTest("SYN-T1");
  UUID res = enter(tech, fx.receivedSpecimen(clinician, tech, "SYN-T1"), "SYN-A1", "5.0", "SYN-U");
  assertEquals("verifier_not_qualified", refusal(() -> verify(unqualified, res)), "off until switched on");
  try (Connection c = admin()) {
   LabFixture.exec(c, "INSERT INTO professional_authority_settings(tenant_id,facility_id,version,command_id,work_by_job,reason_code,changed_by) VALUES (?,?,1,?,true,'HOSPITAL_POLICY',?)", fx.tenant, fx.fac, UUID.randomUUID(), UUID.randomUUID());
   LabFixture.exec(c, "UPDATE professional_authority_grants SET revoked_at=now(), revoked_by=?, revoke_reason='SYNTHETIC_REVOKED' WHERE practitioner_id=? AND tenant_id=?", UUID.randomUUID(), verifier2, fx.tenant);
  }
  assertEquals("separation_of_duties", refusal(() -> verify(tech, res)), "the enterer still cannot verify");
  assertEquals("verifier_not_qualified", refusal(() -> verify(verifier2, res)), "a revoked entry still refuses");
  verify(unqualified, res);
  assertEquals("VERIFIED", scalar("SELECT status FROM lab_results WHERE result_id=?", res));
  assertEquals("1", scalar("SELECT by_job_setting_version::text FROM lab_result_verifications WHERE result_id=?", res));
  assertEquals(1L, count("SELECT count(*) FROM professional_authority_job_uses WHERE practitioner_id=? AND basis='JOB_REGISTRATION_NOT_VERIFIED'", unqualified));
 }
 @Test void verificationIsSeparateQualifiedAndEnforcedInTheDatabase() throws Exception {
  ready();
  setUpTest("SYN-T1");
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID res = enter(tech, r, "SYN-A1", "5.0", "SYN-U");
  var tcx = fx.ctx(tech);
  assertEquals("separation_of_duties", refusal(() -> verify(tech, res)), "the enterer cannot verify (service)");
  assertEquals("permission_denied", refusal(() -> new LabResultService(fx.kernel(fx.ctx(verifier, "lab:read"))).verify(fx.ctx(verifier, "lab:read"), UUID.randomUUID(), res, "VERIFIED", null, Instant.now())));
  // direct SQL as the enterer: the verification ledger trigger refuses it
  assertTrue(attempt(tcx, "INSERT INTO lab_result_verifications(tenant_id,facility_id,verification_id,command_id,result_id,decision,verifier_id,verified_at) VALUES (?,?,?,?,?,'VERIFIED',?,now())",
    fx.tenant, fx.fac, UUID.randomUUID(), UUID.randomUUID(), res, tech).contains("separation of duties"), "direct SQL by the enterer");
  // direct SQL: flipping the status without a verification decision, with and without forging the verifier
  assertTrue(attempt(tcx, "UPDATE lab_results SET status='VERIFIED', verified_by=?, verified_at=now() WHERE result_id=?", tech, res).startsWith("23514"));
  String forged = attempt(fx.ctx(verifier), "UPDATE lab_results SET status='VERIFIED', verified_by=?, verified_at=now() WHERE result_id=?", tech, res);
  assertTrue(forged.startsWith("23514") || forged.startsWith("42501"), "forged verified_by is refused: " + forged);
  assertTrue(attempt(fx.ctx(verifier), "UPDATE lab_results SET status='VERIFIED', verified_by=?, verified_at=now() WHERE result_id=?", verifier, res).contains("recorded verification decision"), "no ledger row, no verification");
  assertTrue(attempt(fx.ctx(verifier), "UPDATE lab_results SET value_numeric=99 WHERE result_id=?", res).startsWith("42501"), "column-level grants: content is not updatable");
  // an unqualified person (no LAB_RESULT_VERIFIER grant) cannot verify, service or SQL
  assertEquals("verifier_not_qualified", refusal(() -> verify(unqualified, res)));
  assertTrue(attempt(fx.ctx(unqualified), "INSERT INTO lab_result_verifications(tenant_id,facility_id,verification_id,command_id,result_id,decision,verifier_id,verified_at) VALUES (?,?,?,?,?,'VERIFIED',?,now())",
    fx.tenant, fx.fac, UUID.randomUUID(), UUID.randomUUID(), res, unqualified).contains("LAB_RESULT_VERIFIER"));
  assertEquals("ENTERED", scalar("SELECT status FROM lab_results WHERE result_id=?", res), "nothing changed while all of that was refused");
  assertEquals(0L, count("SELECT count(*) FROM lab_result_verifications WHERE result_id=?", res));
  // the legitimate path
  verify(verifier, res);
  assertEquals("VERIFIED", scalar("SELECT status FROM lab_results WHERE result_id=?", res));
  assertEquals(verifier.toString(), scalar("SELECT verified_by::text FROM lab_results WHERE result_id=?", res));
  assertEquals("VERIFIED", scalar("SELECT status FROM lab_orders WHERE order_id=?", r.order()), "every ordered test verified");
  assertEquals("result_state", refusal(() -> verify(verifier2, res)), "decided once");
  // a revoked qualification stops verification
  var r2 = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID res2 = enter(tech, r2, "SYN-A1", "1", "SYN-U");
  try (Connection c = admin()) { LabFixture.exec(c, "UPDATE professional_authority_grants SET revoked_at=now(), revoked_by=?, revoke_reason='SYNTHETIC_REVOKED' WHERE practitioner_id=? AND tenant_id=?", UUID.randomUUID(), verifier2, fx.tenant); }
  assertEquals("verifier_not_qualified", refusal(() -> verify(verifier2, res2)));
  // return for re-entry needs a note
  assertEquals("invalid_decision", refusal(() -> results(verifier).verify(fx.ctx(verifier), UUID.randomUUID(), res2, "RETURNED", null, Instant.now())));
  results(verifier).verify(fx.ctx(verifier), UUID.randomUUID(), res2, "RETURNED", "synthetic reason", Instant.now());
  assertEquals("RETURNED", scalar("SELECT status FROM lab_results WHERE result_id=?", res2));
  assertNotNull(results(tech).enter(fx.ctx(tech), UUID.randomUUID(), r2.specimen(), quantity("SYN-T1", "SYN-A1", "2", "SYN-U"), Instant.now()), "re-entry after a return");
 }

 // ------------------------------------------------------------------ slice 4: critical results (H05)
 @Test void criticalResultNotificationAndEscalationTimerAreConfigurationGoverned() throws Exception {
  ready();
  setUpTest("SYN-T1");
  fx.configure(maker, checker, "CRITICAL_LIMIT", LabFixture.interval("SYN-T1", "SYN-A1", "SYN-U", "2.0", "9.0"));
  // no timer configured yet
  var r1 = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID crit1 = enter(tech, r1, "SYN-A1", "1.5", "SYN-U");
  assertEquals("CRITICAL_LOW", scalar("SELECT interpretation FROM lab_results WHERE result_id=?", crit1));
  assertNull(scalar("SELECT interpretation FROM lab_results WHERE result_id=?", enter(tech, fx.receivedSpecimen(clinician, tech, "SYN-T1"), "SYN-A1", "5", "SYN-U")), "critical limit only: inside is still not 'normal'");
  String n1 = scalar("SELECT notification_id::text FROM lab_critical_notifications WHERE result_id=?", crit1);
  assertNotNull(n1, "entering a critical value creates its notification in the same transaction");
  assertEquals("NOT_VALIDATED", alert(n1).get("resultState"));
  verify(verifier, crit1);
  assertEquals(1L, count("SELECT count(*) FROM lab_critical_notifications WHERE tenant_id=?", fx.tenant), "the validation writes no second alert");
  assertEquals("VALIDATED", alert(n1).get("resultState"));
  assertEquals("OPEN", scalar("SELECT status FROM lab_critical_notifications WHERE result_id=?", crit1));
  assertEquals(clinician.toString(), scalar("SELECT recipient_id::text FROM lab_critical_notifications WHERE result_id=?", crit1));
  assertEquals("1800|DOCTOR_ON_DUTY", scalar("SELECT timer_seconds||'|'||escalate_to_role_code FROM lab_critical_notifications WHERE result_id=? AND timer_config_id IS NULL", crit1), "no laboratory timer: the hospital setting and the doctors on duty");
  var sweeper = fx.ctx(tech);
  critical(tech).sweep(sweeper, UUID.randomUUID(), Instant.now());
  assertNull(scalar("SELECT escalated_at::text FROM lab_critical_notifications WHERE result_id=?", crit1), "not yet due");
  for (String notAStatus : new String[] {"CLOSED", "EXPIRED", "RESOLVED"}) assertTrue(attempt(sweeper, "UPDATE lab_critical_notifications SET status='" + notAStatus + "', version=version+1, acknowledged_at=now() WHERE notification_id=?", UUID.fromString(n1)).startsWith("23514"), "OPEN and ACKNOWLEDGED are the only statuses: direct SQL cannot close by time");
  assertEquals("OPEN", scalar("SELECT status FROM lab_critical_notifications WHERE result_id=?", crit1), "a refused close leaves the notification unacknowledged");
  assertEquals("not_recipient", refusal(() -> critical(tech).acknowledge(sweeper, UUID.randomUUID(), UUID.fromString(n1), true, null, Instant.now())), "only the addressed recipient before escalation");
  var cca = fx.ctx(clinician);
  assertEquals("read_back_required", refusal(() -> critical(clinician).acknowledge(cca, UUID.randomUUID(), UUID.fromString(n1), false, null, Instant.now())));
  assertNotNull(critical(tech).recordAttempt(sweeper, UUID.randomUUID(), UUID.fromString(n1), "SYN_PHONE", "SYN_NO_ANSWER", Instant.now()));
  // AC-05: a call that reached someone names who received the result; any other outcome names nobody
  assertEquals("receiver_required", refusal(() -> critical(tech).recordAttempt(sweeper, UUID.randomUUID(), UUID.fromString(n1), "SYN_PHONE", "REACHED", null, Instant.now())));
  assertEquals("receiver_required", refusal(() -> critical(tech).recordAttempt(sweeper, UUID.randomUUID(), UUID.fromString(n1), "SYN_PHONE", "SYN_NO_ANSWER", UUID.randomUUID(), Instant.now())));
  UUID reachedClinician = UUID.randomUUID();
  UUID reachedAttempt = critical(tech).recordAttempt(sweeper, UUID.randomUUID(), UUID.fromString(n1), "SYN_PHONE", "REACHED", reachedClinician, Instant.now()).id();
  assertEquals(reachedClinician.toString(), scalar("SELECT reached_staff_id::text FROM lab_critical_attempts WHERE attempt_id=?", reachedAttempt));
  critical(clinician).acknowledge(cca, UUID.randomUUID(), UUID.fromString(n1), true, "synthetic note", Instant.now());
  assertEquals("ACKNOWLEDGED", scalar("SELECT status FROM lab_critical_notifications WHERE result_id=?", crit1));
  assertEquals(clinician.toString(), scalar("SELECT acknowledged_by::text FROM lab_critical_notifications WHERE result_id=?", crit1));
  assertEquals("notification_closed", refusal(() -> critical(clinician).acknowledge(cca, UUID.randomUUID(), UUID.fromString(n1), true, null, Instant.now())));
  assertEquals(1L, count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND event_type='lab.critical.created' AND payload->>'recipientId' IS NOT NULL AND payload::text !~* '(value|1[.]5)'", fx.tenant), "event for M37, no value inside");
  // timer configured: copied at creation; sweep escalates only after the due time; escalated notifications can be acknowledged by any holder
  fx.configure(maker, checker, "ESCALATION_TIMER", LabFixture.timer(60));
  assertEquals("1800", scalar("SELECT timer_seconds::text FROM lab_critical_notifications WHERE result_id=?", crit1), "an existing notification keeps the time it was given");
  UUID crit2 = enter(tech, fx.receivedSpecimen(clinician, tech, "SYN-T1"), "SYN-A1", "9.5", "SYN-U");
  verify(verifier, crit2);
  String n2 = scalar("SELECT notification_id::text FROM lab_critical_notifications WHERE result_id=?", crit2);
  assertEquals("CRITICAL_HIGH", scalar("SELECT interpretation FROM lab_critical_notifications WHERE result_id=?", crit2));
  assertEquals("60", scalar("SELECT timer_seconds::text FROM lab_critical_notifications WHERE result_id=?", crit2));
  critical(tech).sweep(sweeper, UUID.randomUUID(), Instant.now());
  assertEquals("OPEN", scalar("SELECT status FROM lab_critical_notifications WHERE result_id=?", crit2), "not yet due");
  critical(tech).sweep(sweeper, UUID.randomUUID(), Instant.now().plusSeconds(120));
  assertEquals("OPEN", scalar("SELECT status FROM lab_critical_notifications WHERE result_id=?", crit2), "an elapsed timer never changes the status");
  assertNotNull(scalar("SELECT escalated_at::text FROM lab_critical_notifications WHERE result_id=?", crit2), "the escalation is recorded");
  assertNull(scalar("SELECT acknowledged_at::text FROM lab_critical_notifications WHERE result_id=?", crit2), "still unacknowledged");
  critical(tech).sweep(sweeper, UUID.randomUUID(), Instant.now().plusSeconds(300));
  assertEquals(1L, count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND event_type='lab.critical.escalated' AND aggregate_id=?", fx.tenant, UUID.fromString(n2)), "escalation is emitted once");
  assertEquals(1L, count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND event_type='lab.critical.escalated' AND payload->>'escalateToRoleCode'='SYNTHETIC_ROLE'", fx.tenant));
  critical(tech).acknowledge(sweeper, UUID.randomUUID(), UUID.fromString(n2), true, null, Instant.now().plusSeconds(130));
  assertEquals("ACKNOWLEDGED", scalar("SELECT status FROM lab_critical_notifications WHERE result_id=?", crit2));
  var r3 = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID crit3 = enter(tech, r3, "SYN-A1", "0.5", "SYN-U");
  verify(verifier, crit3);
  String n3 = scalar("SELECT notification_id::text FROM lab_critical_notifications WHERE result_id=?", crit3);
  critical(tech).sweep(sweeper, UUID.randomUUID(), Instant.now().plusSeconds(200));
  assertEquals(1L, count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND event_type='lab.critical.escalated' AND aggregate_id=?", fx.tenant, UUID.fromString(n3)), "timer elapsed => escalation event emitted");
  assertEquals("OPEN", scalar("SELECT status FROM lab_critical_notifications WHERE result_id=?", crit3), "status unchanged: time never acknowledges");
  assertNull(scalar("SELECT acknowledged_at::text FROM lab_critical_notifications WHERE result_id=?", crit3), "still unacknowledged");
  assertEquals(3, ((List<?>) critical(tech).list(sweeper, false)).size());
  assertEquals(1, critical(tech).list(sweeper, true).size(), "the time-escalated notification is still in the open set");
  var scoped = new TrustedAccessContext(fx.tenant, fx.fac, tech, Set.of("lab:read"), Set.of(r1.patient(),r3.patient()));
  var scopedService = new LabCriticalService(fx.kernel(scoped));
  assertEquals(Set.of(n1,n3), scopedService.list(scoped,false).stream().map(row -> row.get("notificationId")).collect(java.util.stream.Collectors.toSet()));
  assertEquals(List.of(n3), scopedService.list(scoped,true).stream().map(row -> row.get("notificationId")).toList());
  var unrelated = new TrustedAccessContext(fx.tenant, fx.fac, tech, Set.of("lab:read"), Set.of(UUID.randomUUID()));
  var unrelatedService = new LabCriticalService(fx.kernel(unrelated));
  assertTrue(unrelatedService.list(unrelated,true).isEmpty());
  assertTrue(unrelatedService.list(unrelated,false).isEmpty());
 }

 /** V1386: the service version before V1246 alerts at the validation and says nothing at the entry. It is played here by its own statements. */
 @Test void theEarlierServiceVersionEntersAndValidatesACriticalValue() throws Exception {
  ready();
  setUpTest("SYN-T1");
  fx.configure(maker, checker, "CRITICAL_LIMIT", LabFixture.interval("SYN-T1", "SYN-A1", "SYN-U", "2.0", "9.0"));
  String copy = "INSERT INTO lab_results (tenant_id,facility_id,result_id,command_id,order_id,specimen_id,patient_id,test_code,analyte_code,value_kind,value_numeric,unit,observed_at,source,payload_digest,critical_policy_id,interpretation,status,entered_by,entered_at%s) "
   + "SELECT p.tenant_id,p.facility_id,?,gen_random_uuid(),s.order_id,s.specimen_id,s.patient_id,p.test_code,p.analyte_code,p.value_kind,p.value_numeric,p.unit,p.observed_at,p.source,p.payload_digest,p.critical_policy_id,p.interpretation,'ENTERED',p.entered_by,p.entered_at%s "
   + "FROM lab_results p, lab_specimens s WHERE p.result_id=? AND s.specimen_id=?";
  UUID pattern = enter(tech, fx.receivedSpecimen(clinician, tech, "SYN-T1"), "SYN-A1", "1.0", "SYN-U");
  assertEquals("true", scalar("SELECT critical_alert_at_entry::text FROM lab_results WHERE result_id=?", pattern), "this service states that it alerts at the entry");
  // this service: a critical value without its alert is refused, as before
  var strict = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  assertTrue(attempt(fx.ctx(tech), copy.formatted(",critical_alert_at_entry", ",true"), UUID.randomUUID(), pattern, strict.specimen()).contains("(H05)"));
  // the earlier version: entered without an alert, never validated without one, validated with the alert it writes then
  var early = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID old = UUID.randomUUID();
  try (Connection c = fx.direct(fx.ctx(tech))) { LabFixture.exec(c, copy.formatted("", ""), old, pattern, early.specimen()); c.commit(); }
  SQLException missing = assertThrows(SQLException.class, () -> validateAsBefore(old, false));
  assertTrue(missing.getMessage().contains("(H05)"), missing.getMessage());
  validateAsBefore(old, true);
  assertEquals("VERIFIED", scalar("SELECT status FROM lab_results WHERE result_id=?", old));
  assertEquals(1L, count("SELECT count(*) FROM lab_critical_notifications WHERE result_id=?", old));
  // a value this service entered and alerted, validated by the earlier version: the first alert stays the only one
  String first = scalar("SELECT notification_id::text FROM lab_critical_notifications WHERE result_id=?", pattern);
  validateAsBefore(pattern, true);
  assertEquals("VERIFIED", scalar("SELECT status FROM lab_results WHERE result_id=?", pattern));
  assertEquals(first, scalar("SELECT notification_id::text FROM lab_critical_notifications WHERE result_id=?", pattern));
 }
 private void validateAsBefore(UUID result, boolean alert) throws Exception {
  try (Connection c = fx.direct(fx.ctx(verifier))) {
   LabFixture.exec(c, "INSERT INTO lab_result_verifications(tenant_id,facility_id,verification_id,command_id,result_id,decision,verifier_id,verified_at) VALUES (?,?,gen_random_uuid(),gen_random_uuid(),?,'VERIFIED',?,now())", fx.tenant, fx.fac, result, verifier);
   LabFixture.exec(c, "UPDATE lab_results SET status='VERIFIED', verified_by=?, verified_at=now() WHERE result_id=?", verifier, result);
   if (alert) LabFixture.exec(c, "INSERT INTO lab_critical_notifications (tenant_id,facility_id,notification_id,result_id,order_id,patient_id,recipient_id,interpretation,status,created_at) SELECT r.tenant_id,r.facility_id,gen_random_uuid(),r.result_id,r.order_id,r.patient_id,o.ordering_clinician_id,r.interpretation,'OPEN',now() FROM lab_results r JOIN lab_orders o USING (tenant_id,facility_id,order_id) WHERE r.result_id=?", result);
   c.commit();
  }
 }

 @Test void aVerifiedCriticalResultCannotCommitWithoutItsNotificationEvenThroughDirectSql() throws Exception {
  ready();
  setUpTest("SYN-T1");
  fx.configure(maker, checker, "CRITICAL_LIMIT", LabFixture.interval("SYN-T1", "SYN-A1", "SYN-U", "2.0", "9.0"));
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID res = enter(tech, r, "SYN-A1", "1.0", "SYN-U");
  // A value entered before V1246 has no alert yet: its validation must bring one.
  try (Connection a = admin()) { LabFixture.exec(a, "SET session_replication_role = replica"); LabFixture.exec(a, "DELETE FROM lab_critical_notifications WHERE result_id=?", res); }
  try (Connection c = fx.direct(fx.ctx(verifier)); PreparedStatement s1 = c.prepareStatement("INSERT INTO lab_result_verifications(tenant_id,facility_id,verification_id,command_id,result_id,decision,verifier_id,verified_at) VALUES (?,?,?,?,?,'VERIFIED',?,now())");
       PreparedStatement s2 = c.prepareStatement("UPDATE lab_results SET status='VERIFIED', verified_by=?, verified_at=now() WHERE result_id=?")) {
   s1.setObject(1, fx.tenant); s1.setObject(2, fx.fac); s1.setObject(3, UUID.randomUUID()); s1.setObject(4, UUID.randomUUID()); s1.setObject(5, res); s1.setObject(6, verifier); s1.executeUpdate();
   s2.setObject(1, verifier); s2.setObject(2, res); s2.executeUpdate();
   SQLException e = assertThrows(SQLException.class, c::commit);
   assertTrue(e.getMessage().contains("(H05)"), e.getMessage());
  }
  assertEquals("ENTERED", scalar("SELECT status FROM lab_results WHERE result_id=?", res));
  // atomicity: if the notification cannot be written the verification does not happen either
  try (Connection a = admin()) { LabFixture.exec(a, "REVOKE INSERT ON lab_critical_notifications FROM medicuria_clinical_runtime"); }
  try {
   assertEquals("forbidden", refusal(() -> verify(verifier, res)));
  } finally {
   try (Connection a = admin()) { LabFixture.exec(a, "GRANT INSERT ON lab_critical_notifications TO medicuria_clinical_runtime"); }
  }
  assertEquals("ENTERED", scalar("SELECT status FROM lab_results WHERE result_id=?", res));
  assertEquals(0L, count("SELECT count(*) FROM lab_result_verifications WHERE result_id=?", res));
  verify(verifier, res);
  assertEquals(1L, count("SELECT count(*) FROM lab_critical_notifications WHERE result_id=?", res));
 }

 private Map<String, Object> alert(String notification) {
  return critical(tech).list(fx.ctx(tech), false).stream().filter(m -> notification.equals(m.get("notificationId"))).findFirst().orElseThrow();
 }
 private void resultSafety(Boolean ownResult, Integer minutes) {
  // One person may then do both: a second person makes the same change (V1590).
  if (Boolean.TRUE.equals(ownResult)) assertTrue(resultSafety(maker, true, minutes).waiting());
  assertFalse(resultSafety(checker, ownResult, minutes).waiting());
 }
 private LabSettingsService.Changed resultSafety(UUID who, Boolean ownResult, Integer minutes) {
  var a = fx.ctx(who);
  var s = new LabSettingsService(fx.kernel(a));
  return s.change(a, UUID.randomUUID(), 60, true, null, null, LabSettingsService.Department.UNCHANGED, null, null, LabSettingsService.OnePerson.UNCHANGED, new LabSettingsService.ResultSafety(ownResult, minutes), "HOSPITAL_POLICY",
   (Integer) s.view(a).get("version"), Instant.now());
 }
 /** Taking a check away takes two people, in the service and in the database; adding one takes one person (V1590). */
 @Test void aCheckIsTakenAwayByTwoPeopleAndAddedByOne() throws Exception {
  ready(); // the wish names its hospital, so the hospital must exist
  var first = fx.ctx(maker);
  var settings = new LabSettingsService(fx.kernel(first));
  Object version = settings.view(first).get("version");
  assertEquals(true, settings.view(first).get("ownResultValidationAllowed_waits"));
  UUID command = UUID.randomUUID();
  for (int i = 0; i < 2; i++) assertTrue(settings.change(first, command, 60, true, null, null, LabSettingsService.Department.UNCHANGED, null, null, LabSettingsService.OnePerson.UNCHANGED,
   new LabSettingsService.ResultSafety(true, null), "HOSPITAL_POLICY", (Integer) version, Instant.now()).waiting(), "the same person again: still waiting");
  var now = settings.view(first);
  assertEquals(version, now.get("version"));
  assertEquals(false, now.get("ownResultValidationAllowed"));
  var asked = (List<?>) now.get("choicesAsked");
  assertEquals(1, asked.size());
  assertEquals("ownResultValidationAllowed", ((Map<?, ?>) asked.get(0)).get("field"));
  // Another change does not travel with one that waits.
  assertEquals("send_change_alone", refusal(() -> resultSafety(maker, true, 45)));
  String direct = attempt(first, "INSERT INTO lab_settings_versions (tenant_id,facility_id,settings_id,command_id,version,stat_turnaround_minutes,qc_stop_on_fail,reason_code,changed_by,changed_at,own_result_validation_allowed) VALUES (?,?,?,?,?,60,true,'HOSPITAL_POLICY',?,now(),true)",
   first.tenantId(), first.facilityId(), UUID.randomUUID(), UUID.randomUUID(), (Integer) version + 1, maker);
  assertTrue(direct.startsWith("23514"), direct);
  assertEquals(false, new LabSettingsService(fx.kernel(fx.ctx(checker))).view(fx.ctx(checker)).get("ownResultValidationAllowed_waits"));
  assertFalse(resultSafety(checker, true, null).waiting());
  assertEquals(true, settings.view(first).get("ownResultValidationAllowed"));
  assertEquals(List.of(), settings.view(first).get("choicesAsked"));
  assertFalse(resultSafety(maker, false, null).waiting(), "adding the check takes one person");
  assertEquals(false, settings.view(first).get("ownResultValidationAllowed"));
 }

 /** lab.ownResultValidationAllowed (V1246): off by default; on, the row, the decision and the order say that one person did both. The qualification still counts. */
 @Test void onePersonValidatesTheirOwnResultOnlyWhenTheHospitalAllowsIt() throws Exception {
  ready();
  setUpTest("SYN-T1");
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID res = enter(verifier, r, "SYN-A1", "5.0", "SYN-U");
  assertEquals("separation_of_duties", refusal(() -> verify(verifier, res)), "off until switched on");
  resultSafety(true, null);
  assertEquals("separation_of_duties", refusal(() -> results(verifier).verify(fx.ctx(verifier), UUID.randomUUID(), res, "RETURNED", "synthetic reason", Instant.now())), "a person corrects their own value, they do not return it");
  verify(verifier, res);
  assertEquals("true|true", scalar("SELECT r.own_validation_allowed||'|'||v.own_result FROM lab_results r JOIN lab_result_verifications v USING(tenant_id,facility_id,result_id) WHERE r.result_id=?", res));
  assertTrue(results(clinician).forOrder(fx.ctx(clinician), r.order()).toString().contains("validatedBySamePerson=true"));
  UUID other = enter(unqualified, fx.receivedSpecimen(clinician, tech, "SYN-T1"), "SYN-A1", "5.0", "SYN-U");
  assertEquals("verifier_not_qualified", refusal(() -> verify(unqualified, other)));
  resultSafety(false, null);
  assertEquals("VERIFIED", scalar("SELECT status FROM lab_results WHERE result_id=?", res), "a value validated while it was allowed stays valid");
 }
 @Test void aClinicianWithThePatientInCareAcknowledgesInTheirOwnName() throws Exception {
  ready();
  setUpTest("SYN-T1");
  fx.configure(maker, checker, "CRITICAL_LIMIT", LabFixture.interval("SYN-T1", "SYN-A1", "SYN-U", "2.0", "9.0"));
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  enter(tech, r, "SYN-A1", "1.0", "SYN-U");
  UUID n = UUID.fromString(scalar("SELECT notification_id::text FROM lab_critical_notifications WHERE order_id=?", r.order())), covering = UUID.randomUUID();
  var a = new TrustedAccessContext(fx.tenant, fx.fac, covering, Set.of("lab:read", "lab:critical_ack"), Set.of(r.patient()));
  var svc = new LabCriticalService(fx.kernel(a));
  assertEquals(true, svc.list(a, true).getFirst().get("canAcknowledge"));
  svc.acknowledge(a, UUID.randomUUID(), n, true, null, Instant.now());
  assertEquals(covering + "|CARE_TEAM", scalar("SELECT acknowledged_by||'|'||ack_channel FROM lab_critical_notifications WHERE notification_id=?", n));
 }
 /** "Withdraw, not valid" on a released value: the doctor is told at once; the first value stays in the record. */
 @Test void aWithdrawnResultTellsTheDoctorAtOnce() throws Exception {
  ready();
  setUpTest("SYN-T1");
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID res = enter(tech, r, "SYN-A1", "5.0", "SYN-U");
  verify(verifier, res);
  results(tech).amend(fx.ctx(tech), UUID.randomUUID(), res, new LabResultService.Entry("SYN-T1", "SYN-A1", "NOT_PERFORMED", "WRONG_PATIENT", null, null, Instant.now().minusSeconds(1)), "WRONG_PATIENT", Instant.now());
  assertEquals(1L, count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND event_type='lab.notice.result_withdrawn' AND payload->>'recipientId'=?", fx.tenant, clinician.toString()));
  assertEquals("VERIFIED|5.0", scalar("SELECT status||'|'||value_numeric FROM lab_results WHERE result_id=?", res));
 }
 @Test void aReceivedSampleWithoutAValidatedValueCanStillBeRejected() throws Exception {
  ready();
  setUpTest("SYN-T1");
  fx.configure(maker, checker, "REJECTION_REASON", LabFixture.reason("SYN_CLOTTED"));
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID waiting = enter(tech, r, "SYN-A1", "5.0", "SYN-U");
  orders(tech).reject(fx.ctx(tech), UUID.randomUUID(), r.specimen(), "SYN_CLOTTED", null, Instant.now());
  assertEquals("REJECTED", scalar("SELECT status FROM lab_specimens WHERE specimen_id=?", r.specimen()));
  assertEquals("SUPERSEDED", scalar("SELECT status FROM lab_results WHERE result_id=?", waiting));
  assertEquals("RECOLLECT_REQUIRED", scalar("SELECT status FROM lab_orders WHERE order_id=?", r.order()));
  var done = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  verify(verifier, enter(tech, done, "SYN-A1", "5.0", "SYN-U"));
  assertEquals("specimen_has_results", refusal(() -> orders(tech).reject(fx.ctx(tech), UUID.randomUUID(), done.specimen(), "SYN_CLOTTED", null, Instant.now())), "a validated value is corrected, its sample is not rejected");
 }
 /** A range for one age band is used only for a patient whose recorded age is in it; otherwise the general range. */
 @Test void aRangeForAnAgeBandIsNotUsedForAPatientWithoutAnAge() throws Exception {
  ready();
  setUpTest("SYN-T1");
  fx.configure(maker, checker, "REFERENCE_INTERVAL", LabFixture.interval("SYN-T1", "SYN-A1", "SYN-U", "4", "6"));
  fx.configure(maker, checker, "REFERENCE_INTERVAL", new LabConfigService.Proposal("SYN-T1", "SYN-A1", "SYN-U", null, null, null, null, null, "1", "2", null, null, "SYNTHETIC-SOURCE-0002", null, null, null, null, null, null, null, 0, 28));
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  try (Connection c = admin()) {
   LabFixture.exec(c, "SET session_replication_role = replica");
   LabFixture.exec(c, "DELETE FROM patient_registration_demographics WHERE patient_id=?", r.patient());
  }
  assertEquals("WITHIN_REFERENCE", scalar("SELECT interpretation FROM lab_results WHERE result_id=?", enter(tech, r, "SYN-A1", "5", "SYN-U")));
  var baby = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  try (Connection c = admin()) {
   LabFixture.exec(c, "SET session_replication_role = replica");
   LabFixture.exec(c, "DELETE FROM patient_registration_demographics WHERE patient_id=?", baby.patient());
   LabFixture.exec(c, "INSERT INTO patient_registration_demographics(tenant_id,patient_id,facility_id,date_of_birth,birth_information_status,recorded_at) VALUES (?,?,?,current_date-3,'KNOWN',now())", fx.tenant, baby.patient(), fx.fac);
  }
  assertEquals("OUTSIDE_REFERENCE", scalar("SELECT interpretation FROM lab_results WHERE result_id=?", enter(tech, baby, "SYN-A1", "5", "SYN-U")));
 }

 private UUID acceptedOrder(UUID patient) {
  var oc = fx.ctx(clinician);
  UUID order = orders(clinician).createOrder(oc, UUID.randomUUID(), new LabOrderService.NewOrder(patient, UUID.randomUUID(), "ROUTINE", List.of("SYN-T1"), null, null), Instant.now()).id();
  var lc = fx.ctx(tech);
  orders(tech).accept(lc, UUID.randomUUID(), order, Instant.now());
  return order;
 }

 /** An administrator or a director holds both settings rights and does no laboratory work: the manager's own-approval default is not theirs. */
 @Test void bothSettingsRightsWithoutLaboratoryWorkNeverApproveTheirOwnProposal() throws Exception {
  ready();
  var admin = fx.ctx(UUID.randomUUID(), "lab:config_propose", "lab:config_review");
  var config = new LabConfigService(fx.kernel(admin));
  UUID test = config.propose(admin, UUID.randomUUID(), "TEST", LabFixture.test("SYN-T1", "SYN-SPECIMEN"), Instant.now()).id();
  assertEquals("self_review_refused", refusal(() -> config.review(admin, UUID.randomUUID(), test, true, null, Instant.now())));
  var second = fx.ctx(UUID.randomUUID(), "lab:config_propose", "lab:config_review");
  new LabConfigService(fx.kernel(second)).review(second, UUID.randomUUID(), test, true, null, Instant.now());
  assertEquals("ACTIVE", scalar("SELECT status FROM lab_config_versions WHERE config_id=?", test));
 }

 /** V1221 defaults: the collector receives, and the manager approves their own proposal and their own retirement; each is stamped, checked and audited. */
 @Test void oneLaboratoryPersonCollectsReceivesAndApprovesByDefault() throws Exception {
  ready();
  var m = fx.ctx(maker);
  var config = new LabConfigService(fx.kernel(m));
  UUID test = config.propose(m, UUID.randomUUID(), "TEST", LabFixture.test("SYN-T1", "SYN-SPECIMEN"), Instant.now()).id();
  assertEquals(true, config.list(m, "TEST").get(0).get("ownProposalAllowed"));
  config.review(m, UUID.randomUUID(), test, true, null, Instant.now());
  assertEquals("ACTIVE|true", scalar("SELECT status||'|'||self_review_allowed FROM lab_config_versions WHERE config_id=?", test));
  assertEquals(2L, count("SELECT count(*) FROM lab_command_audit WHERE aggregate_id=?", test), "proposal and approval are both audited");

  UUID order = acceptedOrder(fx.patient());
  var ta = fx.ctx(tech);
  var svc = orders(tech);
  String[] sp = specimenOf(order);
  UUID specimen = UUID.fromString(sp[0]);
  svc.collect(ta, UUID.randomUUID(), specimen, new LabOrderService.Collection(List.of("NAME", "BIRTH_DATE"), sp[1], "EDTA_TUBE", Instant.now()), Instant.now());
  assertEquals(true, svc.orderDetail(ta, order).get("mayReceiveOwn"));
  assertEquals("label_mismatch", refusal(() -> svc.receive(ta, UUID.randomUUID(), specimen, "LABAAAAAAAAAA", true, Instant.now())), "the label check stays");
  svc.receive(ta, UUID.randomUUID(), specimen, sp[1], true, Instant.now());
  assertEquals("RECEIVED|true", scalar("SELECT status||'|'||same_person_receipt_allowed FROM lab_specimens WHERE specimen_id=?", specimen));
  UUID result = enter(tech, new LabFixture.Received(null, order, specimen, sp[1]), "SYN-A1", "5.4", "SYN-U");
  assertEquals("separation_of_duties", refusal(() -> verify(tech, result)), "nobody validates their own result");

  UUID retirement = config.proposeRetirement(m, UUID.randomUUID(), test, "SYNTHETIC-SOURCE-0009", null, Instant.now()).id();
  config.reviewRetirement(m, UUID.randomUUID(), retirement, true, null, Instant.now());
  assertEquals("RETIRED", scalar("SELECT status FROM lab_config_versions WHERE config_id=?", test));
 }

 /** The database holds the setting too: direct SQL by the runtime role cannot receive one's own sample, nor set the stamp. */
 @Test void theDatabaseRefusesOnesOwnReceiptWhenTheHospitalWantsASecondPerson() throws Exception {
  ready();
  setUpTest("SYN-T1");
  fx.onePerson(maker, false, null);
  UUID order = acceptedOrder(fx.patient());
  var ta = fx.ctx(tech);
  String[] sp = specimenOf(order);
  UUID specimen = UUID.fromString(sp[0]);
  orders(tech).collect(ta, UUID.randomUUID(), specimen, new LabOrderService.Collection(List.of("NAME", "BIRTH_DATE"), sp[1], "EDTA_TUBE", Instant.now()), Instant.now());
  assertEquals(false, orders(tech).orderDetail(ta, order).get("mayReceiveOwn"));
  String own = attempt(ta, "UPDATE lab_specimens SET status='RECEIVED', version=version+1, received_by=?, received_at=now(), receive_label_readback=accession_no, condition_acceptable=true WHERE specimen_id=?", tech, specimen);
  assertTrue(own.startsWith("23514") && own.contains("lab_specimens_receipt_two_people"), own);
  assertTrue(attempt(ta, "UPDATE lab_specimens SET same_person_receipt_allowed=true WHERE specimen_id=?", specimen).startsWith("42501"), "the stamp is written by the database only");
 }

 /** lab.emptyResultLinesAllowed, changed through the settings service as an administrator does. */
 private void emptyLines(boolean allowed) {
  var a = fx.ctx(maker);
  var service = new LabSettingsService(fx.kernel(a));
  service.change(a, UUID.randomUUID(), 60, true, null, null, LabSettingsService.Department.UNCHANGED, null, allowed, "HOSPITAL_POLICY",
   (Integer) service.view(a).get("version"), Instant.now());
  assertEquals(allowed, service.view(a).get("emptyLinesAllowed"));
 }

 @Test void emptyLinesAreReleasedAsNotReportedUnlessTheHospitalWantsEveryLine() throws Exception {
  ready();
  fx.configure(maker, checker, "TEST", LabFixture.test("SYN-T1", "SYN-SPECIMEN", List.of("SYN-A1", "SYN-A2", "SYN-A3")));
  // default, before any settings row: one verified line is enough, but nothing at all is not, and an unvalidated value still blocks
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  assertEquals(true, orders(clinician).orderDetail(fx.ctx(clinician), r.order()).get("emptyLinesAllowed"));
  assertEquals("results_incomplete", refusal(() -> reports(verifier).release(fx.ctx(verifier), UUID.randomUUID(), r.order(), null, Instant.now())), "no line has a value");
  UUID first = enter(tech, r, "SYN-A1", "1", "SYN-U");
  assertEquals("separation_of_duties", refusal(() -> verify(tech, first)), "the second person is still needed");
  verify(verifier, first);
  assertEquals("VERIFIED", scalar("SELECT status FROM lab_orders WHERE order_id=?", r.order()));
  UUID late = enter(tech, r, "SYN-A3", "3", "SYN-U"); // a line measured later is still accepted before the release
  assertEquals("results_incomplete", refusal(() -> reports(verifier).release(fx.ctx(verifier), UUID.randomUUID(), r.order(), null, Instant.now())), "a value waits for validation");
  verify(verifier, late);
  UUID report = reports(verifier).release(fx.ctx(verifier), UUID.randomUUID(), r.order(), null, Instant.now()).id();
  assertEquals(2L, count("SELECT count(*) FROM lab_report_results WHERE report_id=?", report));
  assertEquals(List.of(Map.of("testCode", "SYN-T1", "analyteCode", "SYN-A2", "state", "NOT_REPORTED")), reports(clinician).forOrder(fx.ctx(clinician), r.order()).get(0).get("notReported"));
  // an unchanged report is not issued again; a line measured after the release goes out in a new version, so it is never lost
  assertEquals("no_verified_amendment", refusal(() -> reports(verifier).amend(fx.ctx(verifier), UUID.randomUUID(), report, "SYN_CORRECTION", null, null, Instant.now())));
  verify(verifier, enter(tech, r, "SYN-A2", "2", "SYN-U"));
  UUID second = reports(verifier).amend(fx.ctx(verifier), UUID.randomUUID(), report, "SYN_CORRECTION", null, null, Instant.now()).id();
  assertEquals(3L, count("SELECT count(*) FROM lab_report_results WHERE report_id=?", second));
  assertEquals(2L, count("SELECT count(*) FROM lab_report_results WHERE report_id=?", report), "the first version is untouched");
  // the strict choice applies to orders requested after it; an earlier order keeps its own rule, and the caller cannot change or choose the stamp
  var before = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  emptyLines(false);
  var strict = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  verify(verifier, enter(tech, before, "SYN-A1", "1", "SYN-U"));
  verify(verifier, enter(tech, strict, "SYN-A1", "1", "SYN-U"));
  assertEquals("VERIFIED", scalar("SELECT status FROM lab_orders WHERE order_id=?", before.order()));
  assertEquals("PROCESSED", scalar("SELECT status FROM lab_orders WHERE order_id=?", strict.order()));
  assertEquals("results_incomplete", refusal(() -> reports(verifier).release(fx.ctx(verifier), UUID.randomUUID(), strict.order(), null, Instant.now())));
  assertTrue(attempt(fx.ctx(tech), "UPDATE lab_orders SET empty_lines_allowed=true WHERE order_id=?", strict.order()).startsWith("42501"), "the service role cannot change the stamp");
  try (Connection c = admin()) {
   SQLException e = assertThrows(SQLException.class, () -> LabFixture.exec(c, "UPDATE lab_orders SET empty_lines_allowed=true WHERE order_id=?", strict.order()));
   assertEquals("23514", e.getSQLState());
  }
 }

 @Test void everyOrderedTestNeedsItsOwnVerifiedLine() throws Exception {
  ready();
  setUpTest("SYN-T1");
  setUpTest("SYN-T2");
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1", "SYN-T2");
  verify(verifier, results(tech).enter(fx.ctx(tech), UUID.randomUUID(), r.specimen(), quantity("SYN-T1", "SYN-A1", "1", "SYN-U"), Instant.now()).id());
  assertEquals("PROCESSED", scalar("SELECT status FROM lab_orders WHERE order_id=?", r.order()), "a one-line test still needs its result");
  assertEquals("results_incomplete", refusal(() -> reports(verifier).release(fx.ctx(verifier), UUID.randomUUID(), r.order(), null, Instant.now())));
 }

 private void collectAndReceive(UUID order, String specimenType) throws SQLException {
  UUID specimen = UUID.fromString(scalar("SELECT specimen_id::text FROM lab_specimens WHERE order_id=? AND specimen_type_code='" + specimenType + "'", order));
  String label = scalar("SELECT accession_no FROM lab_specimens WHERE specimen_id=?", specimen);
  orders(tech).collect(fx.ctx(tech), UUID.randomUUID(), specimen, new LabOrderService.Collection(List.of("NAME", "BIRTH_DATE"), label, "SYN-CONTAINER", Instant.now()), Instant.now());
  UUID bench = UUID.randomUUID();
  orders(bench).receive(fx.ctx(bench), UUID.randomUUID(), specimen, label, true, Instant.now());
 }
 private UUID specimenOfType(UUID order, String specimenType) throws SQLException {
  return UUID.fromString(scalar("SELECT specimen_id::text FROM lab_specimens WHERE order_id=? AND specimen_type_code='" + specimenType + "'", order));
 }
 /** What the order has on the waiting list, with the next step of each value. */
 private List<String> waiting(UUID order) throws SQLException {
  return results(verifier).pending(fx.ctx(verifier)).stream().filter(m -> order.toString().equals(String.valueOf(m.get("orderId")))).map(m -> m.get("resultId") + " " + m.get("waitingFor")).toList();
 }
 /** The newer report of an order than the one a doctor read, by order id; empty while the reading is still about the latest one. */
 private Map<UUID, UUID> laterReport(UUID order, UUID version, Instant at) throws SQLException {
  var a = fx.ctx(clinician);
  try (Connection c = fx.direct(a)) { return org.medicuria.laboratory.api.LabOrderReads.laterReports(c, a.tenantId(), a.facilityId(), List.of(order), List.of(order), java.util.Collections.singletonList(version), List.of(at)); }
 }
 /** V1510: a test may follow later only while its sample is missing. Once the sample is in the laboratory, the first report waits for its verified line. */
 @Test void onlyATestWhoseSampleIsMissingMayFollowLater() throws Exception {
  ready();
  setUpTest("SYN-T1");
  fx.configure(maker, checker, "TEST", LabFixture.test("SYN-T2", "SYN-SPECIMEN-2"));
  var va = fx.ctx(verifier);
  for (boolean secondArrives : List.of(false, true)) {
   var lc = fx.ctx(tech);
   UUID order = orders(clinician).createOrder(fx.ctx(clinician), UUID.randomUUID(), new LabOrderService.NewOrder(fx.patient(), UUID.randomUUID(), "ROUTINE", List.of("SYN-T1", "SYN-T2"), null, null), Instant.now()).id();
   orders(tech).accept(lc, UUID.randomUUID(), order, Instant.now());
   collectAndReceive(order, "SYN-SPECIMEN");
   verify(verifier, results(tech).enter(lc, UUID.randomUUID(), specimenOfType(order, "SYN-SPECIMEN"), quantity("SYN-T1", "SYN-A1", "1", "SYN-U"), Instant.now()).id());
   if (secondArrives) {
    collectAndReceive(order, "SYN-SPECIMEN-2");
    assertEquals(false, orders(clinician).orderDetail(fx.ctx(clinician), order).get("reportable"));
    assertEquals("results_incomplete", refusal(() -> reports(verifier).release(va, UUID.randomUUID(), order, null, Instant.now())), "the sample is here: its test is not left behind");
    continue;
   }
   UUID report = reports(verifier).release(va, UUID.randomUUID(), order, null, Instant.now()).id();
   assertEquals(List.of(Map.of("testCode", "SYN-T2", "analyteCode", "SYN-A1", "state", "TO_FOLLOW")), reports(clinician).forOrder(fx.ctx(clinician), order).get(0).get("notReported"), "the report says what is missing");
   Instant read = Instant.now();
   assertEquals(Map.of(), laterReport(order, report, read), "the doctor read the latest report");
   assertEquals(List.of(), waiting(order), "everything validated is in the report");
   collectAndReceive(order, "SYN-SPECIMEN-2");
   UUID late = results(tech).enter(lc, UUID.randomUUID(), specimenOfType(order, "SYN-SPECIMEN-2"), quantity("SYN-T2", "SYN-A1", "2", "SYN-U"), Instant.now()).id();
   assertEquals(List.of(late + " VALIDATION"), waiting(order));
   verify(verifier, late);
   assertEquals(List.of(late + " CORRECTED_REPORT"), waiting(order), "validated after the report: the new version waits to be released");
   assertEquals(1L, count("SELECT count(*) FROM lab_reports WHERE order_id=?", order), "nothing is released by itself");
   assertEquals(Map.of(), laterReport(order, report, read), "still the latest released report");
   Instant readLate = Instant.now();
   UUID second = reports(verifier).amend(va, UUID.randomUUID(), report, "SYN_CORRECTION", null, null, readLate.plusSeconds(1)).id();
   assertEquals(2L, count("SELECT count(*) FROM lab_report_results WHERE report_id=?", second));
   assertEquals(List.of(), waiting(order));
   assertEquals(second, laterReport(order, report, read).get(order), "the first sample's reading is not about the new report");
   assertEquals(second, laterReport(order, report, readLate.plusSeconds(5)).get(order), "an earlier report read after the new one came out");
   assertEquals(second, laterReport(order, null, read).get(order));
   assertEquals(Map.of(), laterReport(order, second, readLate.plusSeconds(5)));
  }
 }

 @Test void panelReleaseUsesEveryAnalyteOfTheOrderedRevision() throws Exception {
  ready();
  emptyLines(false); // the strict choice: every line of the ordered revision
  var makerContext = fx.ctx(maker);
  var catalogue = new LabConfigService(fx.kernel(makerContext));
  var historical = LabFixture.test("SYN-T1", "SYN-SPECIMEN", null);
  String oldWire = "Proposal[testCode=SYN-T1, analyteCode=null, unit=null, reasonCode=null, display=Synthetic test SYN-T1, " +
   "terminologySystem=urn:synthetic:terminology, terminologyCode=SYN-SYN-T1, specimenTypeCode=SYN-SPECIMEN, lowerBound=null, " +
   "upperBound=null, timerSeconds=null, escalateToRoleCode=null, sourceRef=SYNTHETIC-SOURCE-0001]";
  var historicKey = UUID.randomUUID();
  var historicId = UUID.randomUUID();
  var kernel = fx.kernel(makerContext);
  kernel.tx(c -> {
   kernel.audit(c, makerContext, AUTH_REF, historicKey, "lab.config.propose", "lab_config", historicId, historicId,
    LabKernel.digest("lab.config.propose", "TEST", oldWire));
   return true;
  });
  assertEquals(historicId, catalogue.propose(makerContext, historicKey, "TEST", historical, Instant.now()).id());
  assertEquals("panel_definition_required", refusal(() -> catalogue.propose(makerContext, UUID.randomUUID(), "TEST", historical, Instant.now())));
  for (List<String> invalid : List.of(List.<String>of(), List.of("A","A"), List.of("!"))) {
   assertEquals("panel_definition_required", refusal(() -> catalogue.propose(makerContext, UUID.randomUUID(), "TEST",
    LabFixture.test("SYN-T1", "SYN-SPECIMEN", invalid), Instant.now())));
  }
  fx.configure(maker, checker, "TEST", LabFixture.test("SYN-T1", "SYN-SPECIMEN", List.of("SYN-A1","SYN-A2")));
  var ordered = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  setUpTest("SYN-T1"); // New orders only require A1. The old order retains both members.
  verify(verifier, enter(tech, ordered, "SYN-A1", "1", "SYN-U"));
  assertEquals("analyte_not_in_panel", refusal(() -> enter(tech, ordered, "SYN-OTHER", "1", "SYN-U")));
  assertEquals("PROCESSED", scalar("SELECT status FROM lab_orders WHERE order_id=?", ordered.order()));
  var command = UUID.randomUUID();
  assertEquals("results_incomplete", refusal(() -> reports(verifier).release(fx.ctx(verifier), command, ordered.order(), null, Instant.now())));
  assertEquals(0L, count("SELECT count(*) FROM lab_reports WHERE order_id=?", ordered.order()));
  UUID second = enter(tech, ordered, "SYN-A2", "2", "SYN-U");
  assertEquals("results_incomplete", refusal(() -> reports(verifier).release(fx.ctx(verifier), command, ordered.order(), null, Instant.now())));
  verify(verifier, second);
  var released = reports(verifier).release(fx.ctx(verifier), command, ordered.order(), null, Instant.now());
  assertEquals(2L, count("SELECT count(*) FROM lab_report_results WHERE report_id=?", released.id()));
  assertTrue(reports(verifier).release(fx.ctx(verifier), command, ordered.order(), null, Instant.now()).replayed());
  var newer = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  verify(verifier, enter(tech, newer, "SYN-A1", "1", "SYN-U"));
  assertEquals("VERIFIED", scalar("SELECT status FROM lab_orders WHERE order_id=?", newer.order()));
 }

 // ------------------------------------------------------------------ slice 5: amendments, report lineage
 /** The laboratory home shows the released value, marked while a correction waits, and the correction once it is released. */
 private void shownOnTheHome(org.medicuria.security.TrustedAccessContext who, UUID order, UUID result, boolean beingCorrected) {
  var rows = results(tech).firstOfOrders(who, order.toString());
  assertEquals(1, rows.size());
  assertEquals(result.toString(), String.valueOf(rows.get(0).get("resultId")));
  assertEquals(beingCorrected, rows.get(0).get("beingCorrected"));
 }
 /** The laboratory reports and the hospital statistics give the same figures: one verified result and one correction. */
 private void oneResultOneCorrection() throws Exception {
  var head = fx.ctx(verifier); var now = Instant.now().plusSeconds(1); var utc = java.time.ZoneOffset.UTC;
  var service = new LabAggregateService(fx.kernel(head));
  var day = (Map<?, ?>) service.dayFigures(head, utc, now).get("today");
  assertEquals("1|1", day.get("resultsVerified") + "|" + day.get("corrections"));
  var report = service.summary(head, "TODAY", utc, now);
  var test = (Map<?, ?>) ((List<?>) report.get("byTest")).get(0);
  assertEquals("1|1", test.get("verified") + "|" + test.get("corrections"));
  long verified = 0, corrections = 0;
  for (var row : (List<?>) report.get("staff")) { verified += ((Number) ((Map<?, ?>) row).get("verified")).longValue(); corrections += ((Number) ((Map<?, ?>) row).get("corrections")).longValue(); }
  assertEquals("1|1", verified + "|" + corrections);
 }
 @Test void amendmentKeepsTheOriginalAndLinksTheReportLineage() throws Exception {
  ready();
  setUpTest("SYN-T1");
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID res = enter(tech, r, "SYN-A1", "5.0", "SYN-U");
  assertEquals("results_incomplete", refusal(() -> reports(verifier).release(fx.ctx(verifier), UUID.randomUUID(), r.order(), null, Instant.now())), "nothing verified yet");
  verify(verifier, res);
  var va = fx.ctx(verifier);
  String digest = "a".repeat(64);
  UUID doc = UUID.randomUUID();
  assertEquals("invalid_lineage", refusal(() -> reports(verifier).release(va, UUID.randomUUID(), r.order(), new LabReportService.Lineage(doc, null, digest), Instant.now())));
  UUID v1 = reports(verifier).release(va, UUID.randomUUID(), r.order(), new LabReportService.Lineage(doc, 1, digest), Instant.now()).id();
  assertEquals("report_already_exists", refusal(() -> reports(verifier).release(va, UUID.randomUUID(), r.order(), null, Instant.now())));
  assertEquals(1L, count("SELECT count(*) FROM lab_report_results WHERE report_id=?", v1));
  assertEquals("no_verified_amendment", refusal(() -> reports(verifier).amend(va, UUID.randomUUID(), v1, "SYN_CORRECTION", null, null, Instant.now())), "needs a verified amendment of a result first");
  var ta = fx.ctx(tech);
  assertEquals("invalid_reason", refusal(() -> results(tech).amend(ta, UUID.randomUUID(), res, quantity("SYN-T1", "SYN-A1", "6.0", "SYN-U"), "lower", Instant.now())));
  UUID amend = results(tech).amend(ta, UUID.randomUUID(), res, quantity("SYN-T1", "SYN-A1", "6.0", "SYN-U"), "SYN_CORRECTION", Instant.now()).id();
  assertEquals("VERIFIED", scalar("SELECT status FROM lab_results WHERE result_id=?", res), "the original stays until the amendment is verified");
  shownOnTheHome(ta, r.order(), res, true);
  assertEquals("amendment_pending", refusal(() -> results(tech).amend(ta, UUID.randomUUID(), res, quantity("SYN-T1", "SYN-A1", "7.0", "SYN-U"), "SYN_CORRECTION", Instant.now())));
  assertEquals("separation_of_duties", refusal(() -> verify(tech, amend)), "the amendment is entered and verified by different people");
  assertEquals("no_verified_amendment", refusal(() -> reports(verifier).amend(va, UUID.randomUUID(), v1, "SYN_CORRECTION", null, null, Instant.now())), "an unverified amendment does not count");
  verify(verifier2Qualified(), amend);
  assertEquals("AMENDED", scalar("SELECT status FROM lab_results WHERE result_id=?", res));
  assertEquals("VERIFIED", scalar("SELECT status FROM lab_results WHERE result_id=?", amend));
  assertEquals(res.toString(), scalar("SELECT amends_result_id::text FROM lab_results WHERE result_id=?", amend));
  shownOnTheHome(ta, r.order(), res, true);
  oneResultOneCorrection();
  UUID v2 = reports(verifier).amend(va, UUID.randomUUID(), v1, "SYN_CORRECTION", "synthetic note", new LabReportService.Lineage(doc, 2, "b".repeat(64)), Instant.now()).id();
  assertEquals("2", scalar("SELECT report_version::text FROM lab_reports WHERE report_id=?", v2));
  shownOnTheHome(ta, r.order(), amend, false);
  assertEquals(v1.toString(), scalar("SELECT amends_report_id::text FROM lab_reports WHERE report_id=?", v2));
  assertEquals(res.toString(), scalar("SELECT result_id::text FROM lab_report_results WHERE report_id=?", v1), "the original report still points at the original result");
  assertEquals(amend.toString(), scalar("SELECT result_id::text FROM lab_report_results WHERE report_id=?", v2));
  assertEquals("report_already_exists", refusal(() -> reports(verifier).amend(va, UUID.randomUUID(), v1, "SYN_CORRECTION", null, null, Instant.now())), "linear lineage");
  assertEquals(1L, count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND event_type='lab.report.amended' AND payload->>'recipientId' IS NOT NULL", fx.tenant), "recipients are re-notified through M37");
  // reports are immutable: no UPDATE/DELETE privilege for the runtime role, and the trigger stops even the owner
  assertTrue(attempt(va, "UPDATE lab_reports SET amendment_note='x' WHERE report_id=?", v1).startsWith("42501"));
  assertTrue(attempt(va, "DELETE FROM lab_report_results WHERE report_id=?", v1).startsWith("42501"));
  try (Connection c = admin()) { assertThrows(SQLException.class, () -> LabFixture.exec(c, "UPDATE lab_reports SET recipient_id=gen_random_uuid() WHERE report_id=?", v1)); }
  assertEquals(2, reports(clinician).forOrder(fx.ctx(clinician), r.order()).size());
 }
 /** What the doctor's list asks (LabOrderReads): the report released with the values they already read, or nothing when something changed. */
 private Map<UUID, UUID> readBefore(UUID reading, UUID order, Instant at) throws SQLException {
  var a = fx.ctx(clinician);
  try (Connection c = fx.direct(a)) { return org.medicuria.laboratory.api.LabOrderReads.unchangedReports(c, a.tenantId(), a.facilityId(), List.of(reading), List.of(order), List.of(at)); }
 }
 @Test void aResultReadBeforeItsReleaseStaysReadOnlyWhenNothingChanged() throws Exception {
  ready();
  setUpTest("SYN-T1");
  var va = fx.ctx(verifier);
  UUID reading = UUID.randomUUID();
  // Validated, read by the doctor, released as it was.
  var same = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  Instant beforeValidation = Instant.now();
  verify(verifier, enter(tech, same, "SYN-A1", "5.0", "SYN-U"));
  Instant read = Instant.now();
  assertEquals(Map.of(), readBefore(reading, same.order(), read), "no report yet");
  UUID report = reports(verifier).release(va, UUID.randomUUID(), same.order(), null, read.plusSeconds(1)).id();
  assertEquals(Map.of(reading, report), readBefore(reading, same.order(), read));
  assertEquals(Map.of(), readBefore(reading, same.order(), beforeValidation), "a value validated after the reading was not read");
  assertEquals(Map.of(), readBefore(reading, same.order(), read.plusSeconds(2)), "a reading after the release names the report itself");
  // Validated, read, corrected, then released: new again.
  var changed = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID first = enter(tech, changed, "SYN-A1", "5.0", "SYN-U");
  verify(verifier, first);
  Instant readFirst = Instant.now();
  verify(verifier2Qualified(), results(tech).amend(fx.ctx(tech), UUID.randomUUID(), first, quantity("SYN-T1", "SYN-A1", "6.0", "SYN-U"), "SYN_CORRECTION", Instant.now()).id());
  reports(verifier).release(va, UUID.randomUUID(), changed.order(), null, Instant.now().plusSeconds(1));
  assertEquals(Map.of(), readBefore(reading, changed.order(), readFirst));
 }
 private UUID verifier2Qualified() throws SQLException { fx.qualifyVerifier(fx.fac, verifier2); return verifier2; }

 // ------------------------------------------------------------------ inbound submission contract (M36 gateway side; no device code here)
 @Test void inboundSubmissionIsIdempotentAttributedAndHeldForVerification() throws Exception {
  ready();
  setUpTest("SYN-T1");
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID integration = UUID.randomUUID();
  var ia = fx.ctx(integration, "lab:result_submit");
  var svc = new LabResultService(fx.kernel(ia));
  var sub = new LabResultService.Submission("SYN-ANALYZER-GW", "MSG-0001", r.accession(), quantity("SYN-T1", "SYN-A1", "5.0", "SYN-U"));
  var first = svc.submit(ia, sub, Instant.now());
  assertFalse(first.replayed());
  var again = svc.submit(ia, sub, Instant.now());
  assertTrue(again.replayed());
  assertEquals(first.id(), again.id());
  assertEquals(1L, count("SELECT count(*) FROM lab_results WHERE order_id=?", r.order()), "replay creates nothing");
  assertEquals("command_id_reused", refusal(() -> svc.submit(ia, new LabResultService.Submission("SYN-ANALYZER-GW", "MSG-0001", r.accession(), quantity("SYN-T1", "SYN-A1", "6.0", "SYN-U")), Instant.now())), "same message id, different content");
  assertEquals("ENTERED", scalar("SELECT status FROM lab_results WHERE result_id=?", first.id()), "held for verification");
  assertEquals("INBOUND_SUBMISSION", scalar("SELECT source FROM lab_results WHERE result_id=?", first.id()));
  assertEquals("SYN-ANALYZER-GW", scalar("SELECT source_system FROM lab_results WHERE result_id=?", first.id()));
  assertEquals(integration.toString(), scalar("SELECT entered_by::text FROM lab_results WHERE result_id=?", first.id()));
  assertEquals("not_found", refusal(() -> svc.submit(ia, new LabResultService.Submission("SYN-ANALYZER-GW", "MSG-0002", "LABAAAAAAAAAA", quantity("SYN-T1", "SYN-A1", "5.0", "SYN-U")), Instant.now())));
  assertEquals("permission_denied", refusal(() -> new LabResultService(fx.kernel(fx.ctx(tech, "lab:read"))).submit(fx.ctx(tech, "lab:read"), sub, Instant.now())));
  var both = fx.ctx(integration, "lab:result_submit", "lab:verify");
  assertEquals("separation_of_duties", refusal(() -> new LabResultService(fx.kernel(both)).verify(both, UUID.randomUUID(), first.id(), "VERIFIED", null, Instant.now())), "the integration cannot verify its own submission");
  // V1167: one person accepts the analyser value, another verifies it
  var second = fx.ctx(verifier);
  assertEquals("acceptance_required", refusal(() -> new LabResultService(fx.kernel(second)).verify(second, UUID.randomUUID(), first.id(), "VERIFIED", null, Instant.now())));
  var bench = fx.ctx(tech, "lab:result_enter");
  new LabResultService(fx.kernel(bench)).accept(bench, UUID.randomUUID(), first.id(), null, null, Instant.now());
  verify(verifier, first.id());
  assertEquals("VERIFIED", scalar("SELECT status FROM lab_results WHERE result_id=?", first.id()));
 }

 // ------------------------------------------------------------------ concurrency
 private static <T> List<Object> race(int n, java.util.function.IntFunction<Callable<T>> work) throws Exception {
  ExecutorService pool = Executors.newFixedThreadPool(n);
  CountDownLatch go = new CountDownLatch(1);
  List<Future<Object>> fs = new ArrayList<>();
  for (int i = 0; i < n; i++) {
   Callable<T> w = work.apply(i);
   fs.add(pool.submit(() -> { go.await(); try { return (Object) w.call(); } catch (LabKernel.Refused e) { return e.code(); } }));
  }
  go.countDown();
  List<Object> out = new ArrayList<>();
  for (var f : fs) out.add(f.get(60, TimeUnit.SECONDS));
  pool.shutdown();
  return out;
 }

 @Test void concurrentSpecimenReceiptHasExactlyOneWinner() throws Exception {
  ready();
  setUpTest("SYN-T1");
  fx.configure(maker, checker, "REJECTION_REASON", LabFixture.reason("SYN_HEMOLYZED"));
  UUID patient = fx.patient();
  var ca = fx.ctx(clinician);
  UUID order = orders(clinician).createOrder(ca, UUID.randomUUID(), new LabOrderService.NewOrder(patient, UUID.randomUUID(), "ROUTINE", List.of("SYN-T1"), null, null), Instant.now()).id();
  var ta = fx.ctx(tech);
  orders(tech).accept(ta, UUID.randomUUID(), order, Instant.now());
  String[] sp = specimenOf(order);
  UUID specimen = UUID.fromString(sp[0]);
  orders(tech).collect(ta, UUID.randomUUID(), specimen, new LabOrderService.Collection(List.of("NAME", "BIRTH_DATE"), sp[1], "SYN-CONTAINER", Instant.now()), Instant.now());
  // six receivers (different people, different commands) plus one rejecter race for the same COLLECTED specimen
  List<UUID> people = new ArrayList<>();
  for (int i = 0; i < 7; i++) people.add(UUID.randomUUID());
  List<Object> out = race(7, i -> () -> {
   var a = fx.ctx(people.get(i));
   var svc = new LabOrderService(fx.kernel(a));
   return i < 6 ? svc.receive(a, UUID.randomUUID(), specimen, sp[1], true, Instant.now()) : svc.reject(a, UUID.randomUUID(), specimen, "SYN_HEMOLYZED", null, 2, Instant.now()); // version 2 = the collected sample the rejecter saw
  });
  long winners = out.stream().filter(o -> o instanceof LabKernel.Result).count();
  assertEquals(1L, winners, out.toString());
  assertTrue(out.stream().filter(o -> o instanceof String).allMatch(o -> o.equals("specimen_state") || o.equals("stale_version")), out.toString());
  String status = scalar("SELECT status FROM lab_specimens WHERE specimen_id=?", specimen);
  assertTrue(status.equals("RECEIVED") || status.equals("REJECTED"));
  assertEquals(1L, count("SELECT count(*) FROM lab_command_audit WHERE tenant_id=? AND operation IN ('lab.specimen.receive','lab.specimen.reject')", fx.tenant), "exactly one decision was audited");
  assertEquals(status.equals("REJECTED") ? 2L : 1L, count("SELECT count(*) FROM lab_specimens WHERE order_id=?", order));
 }

 @Test void concurrentVerificationHasExactlyOneWinnerAndReplayedCommandsExecuteOnce() throws Exception {
  ready();
  setUpTest("SYN-T1");
  List<UUID> verifiers = new ArrayList<>();
  for (int i = 0; i < 5; i++) { UUID v = UUID.randomUUID(); fx.qualifyVerifier(fx.fac, v); verifiers.add(v); }
  // the losing window is narrow (a loser must read ENTERED just before the winner commits), so one race proves little: every round is a fresh result
  int rounds = Integer.getInteger("lab.verify.race.rounds", 50);
  Set<String> refusals = new TreeSet<>();
  for (int round = 0; round < rounds; round++) {
   var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
   UUID res = enter(tech, r, "SYN-A1", "5.0", "SYN-U");
   List<Object> out = race(5, i -> () -> {
    Thread.sleep(ThreadLocalRandom.current().nextLong(20)); // staggered arrivals land losers inside the winner's commit window, which simultaneous starts rarely do
    var a = fx.ctx(verifiers.get(i));
    return new LabResultService(fx.kernel(a)).verify(a, UUID.randomUUID(), res, "VERIFIED", null, Instant.now());
   });
   assertEquals(1L, out.stream().filter(o -> o instanceof LabKernel.Result).count(), "round " + round + ": " + out);
   for (Object o : out) if (!(o instanceof LabKernel.Result)) refusals.add(String.valueOf(o));
   assertTrue(Set.of("already_decided", "result_state").containsAll(refusals), "round " + round + ": " + out);
   assertEquals(1L, count("SELECT count(*) FROM lab_result_verifications WHERE result_id=?", res), "round " + round);
   assertEquals("VERIFIED", scalar("SELECT status FROM lab_results WHERE result_id=?", res), "round " + round);
  }
  assertFalse(refusals.isEmpty(), "four of five racers must lose in every round");
  // the same command id from many threads creates exactly one order
  UUID command = UUID.randomUUID(), patient = fx.patient(), enc = UUID.randomUUID();
  var ca = fx.ctx(clinician);
  List<Object> same = race(5, i -> () -> orders(clinician).createOrder(ca, command, new LabOrderService.NewOrder(patient, enc, "ROUTINE", List.of("SYN-T1"), null, null), Instant.now()));
  assertTrue(same.stream().filter(o -> o instanceof LabKernel.Result).count() >= 1, same.toString());
  assertTrue(same.stream().filter(o -> o instanceof String).allMatch(o -> o.equals("command_in_progress") || o.equals("conflict")), same.toString());
  assertEquals(1L, count("SELECT count(*) FROM lab_orders WHERE command_id=?", command));
  assertEquals(1L, count("SELECT count(*) FROM lab_command_audit WHERE command_id=?", command));
 }

 @Test void aDecisionLosingTheCommitRaceAtTheDatabaseGuardIsAlreadyDecided() throws Exception {
  ready();
  setUpTest("SYN-T1");
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID res = enter(tech, r, "SYN-A1", "5.0", "SYN-U");
  verify(verifier, res);
  // the exact interleaving of the race, without the timing: the service-level ENTERED read is past, so the INSERT meets the real guard on a decided result
  var a = fx.ctx(verifier2);
  assertEquals("already_decided", refusal(() -> fx.kernel(a).tx(c -> LabKernel.exec(c, "INSERT INTO lab_result_verifications (tenant_id,facility_id,verification_id,command_id,result_id,decision,verifier_id,note,verified_at) VALUES (?,?,?,?,?,'VERIFIED',?,NULL,?)",
   a.tenantId(), a.facilityId(), UUID.randomUUID(), UUID.randomUUID(), res, verifier2, Instant.now()))));
  assertEquals(1L, count("SELECT count(*) FROM lab_result_verifications WHERE result_id=?", res));
 }

 // ------------------------------------------------------------------ crash / atomicity, audit chain, outbox
 @Test void aCrashMidCommandLeavesNothingBehind() throws Exception {
  ready();
  setUpTest("SYN-T1");
  UUID patient = fx.patient(), order = UUID.randomUUID();
  var ca = fx.ctx(clinician);
  var k = fx.kernel(ca);
  assertThrows(IllegalStateException.class, () -> k.tx(c -> {
   LabKernel.exec(c, "INSERT INTO lab_orders (tenant_id,facility_id,order_id,command_id,patient_id,encounter_id,ordering_clinician_id,priority,status,requested_at) VALUES (?,?,?,?,?,?,?,'ROUTINE','REQUESTED',now())",
    fx.tenant, fx.fac, order, UUID.randomUUID(), patient, UUID.randomUUID(), clinician);
   k.outbox(c, ca, "lab_order", order, 1, "lab.order.requested", UUID.randomUUID(), Map.of("orderId", order.toString()));
   throw new IllegalStateException("process crashed before commit");
  }));
  assertEquals(0L, count("SELECT count(*) FROM lab_orders WHERE order_id=?", order));
  assertEquals(0L, count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=?", order));
  // the audit insert is part of the command transaction: if it cannot be written the command does not happen
  try (Connection a = admin()) { LabFixture.exec(a, "REVOKE INSERT ON lab_command_audit FROM medicuria_clinical_runtime"); }
  try {
   assertEquals("forbidden", refusal(() -> orders(clinician).createOrder(ca, UUID.randomUUID(), new LabOrderService.NewOrder(patient, UUID.randomUUID(), "ROUTINE", List.of("SYN-T1"), null, null), Instant.now())));
  } finally {
   try (Connection a = admin()) { LabFixture.exec(a, "GRANT INSERT ON lab_command_audit TO medicuria_clinical_runtime"); }
  }
  assertEquals(0L, count("SELECT count(*) FROM lab_orders WHERE tenant_id=?", fx.tenant));
  assertEquals(0L, count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND aggregate_type='lab_order'", fx.tenant));
 }

 @Test void commandAuditIsAHashChainRecordingTheAuthorizationReferenceAndIsAppendOnly() throws Exception {
  ready();
  setUpTest("SYN-T1");
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  verify(verifier, enter(tech, r, "SYN-A1", "5", "SYN-U"));
  long n = count("SELECT count(*) FROM lab_command_audit WHERE tenant_id=?", fx.tenant);
  assertTrue(n >= 8, "one row per command, got " + n);
  assertEquals(n, count("SELECT max(audit_seq) FROM lab_command_audit WHERE tenant_id=? AND facility_id=?", fx.tenant, fx.fac), "gap-free sequence");
  assertEquals(0L, count("SELECT count(*) FROM lab_command_audit WHERE tenant_id=? AND authorization_ref <> ?", fx.tenant, AUTH_REF));
  assertEquals(0L, count("SELECT count(*) FROM lab_command_audit a LEFT JOIN lab_command_audit p ON p.tenant_id=a.tenant_id AND p.facility_id=a.facility_id AND p.audit_seq=a.audit_seq-1 WHERE a.tenant_id=? AND a.audit_seq>1 AND a.previous_digest IS DISTINCT FROM p.audit_digest", fx.tenant), "chained");
  assertEquals(0L, count("SELECT count(*) FROM lab_command_audit WHERE tenant_id=? AND audit_digest <> encode(sha256(convert_to(concat_ws('|', previous_digest, audit_seq, audit_id, command_id, operation, aggregate_type, aggregate_id, result_id, request_digest, actor_id, authorization_ref, occurred_at),'UTF8')),'hex')", fx.tenant), "digests recompute");
  assertTrue(attempt(fx.ctx(tech), "UPDATE lab_command_audit SET operation='lab.x.y.z' WHERE tenant_id=?", fx.tenant).startsWith("42501"));
  try (Connection c = admin()) { assertThrows(SQLException.class, () -> LabFixture.exec(c, "DELETE FROM lab_command_audit WHERE tenant_id=?", fx.tenant)); }
  // a caller cannot forge the chain position or the actor of an audit row
  assertTrue(attempt(fx.ctx(tech), "INSERT INTO lab_command_audit (tenant_id,facility_id,audit_id,command_id,operation,aggregate_type,aggregate_id,result_id,request_digest,actor_id,authorization_ref) VALUES (?,?,?,?,'lab.fake.op','lab_order',?,?,repeat('a',64),?,'FORGED-REF-0001')",
    fx.tenant, fx.fac, UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), verifier).startsWith("42501"), "actor must be the bound actor");
 }

 // ------------------------------------------------------------------ RLS, IDOR, stale identity
 @Test void facilityAndTenantIsolationAndStaleIdentity() throws Exception {
  ready();
  setUpTest("SYN-T1");
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID res = enter(tech, r, "SYN-A1", "5", "SYN-U");
  UUID other = UUID.randomUUID();
  var foreign = fx.ctx(fx.fac2, other);
  assertEquals("not_found", refusal(() -> new LabOrderService(fx.kernel(foreign)).orderDetail(foreign, r.order())));
  assertEquals("not_found", refusal(() -> new LabOrderService(fx.kernel(foreign)).accept(foreign, UUID.randomUUID(), r.order(), Instant.now())));
  assertEquals("not_found", refusal(() -> new LabOrderService(fx.kernel(foreign)).collect(foreign, UUID.randomUUID(), r.specimen(), new LabOrderService.Collection(List.of("NAME", "BIRTH_DATE"), r.accession(), "SYN-CONTAINER", Instant.now()), Instant.now())));
  assertEquals("not_found", refusal(() -> new LabResultService(fx.kernel(foreign)).verify(foreign, UUID.randomUUID(), res, "VERIFIED", null, Instant.now())));
  assertEquals("not_found", refusal(() -> new LabResultService(fx.kernel(foreign)).forOrder(foreign, r.order())));
  assertEquals("not_found", refusal(() -> new LabReportService(fx.kernel(foreign)).forOrder(foreign, r.order())));
  assertTrue(new LabOrderService(fx.kernel(foreign)).listOrders(foreign, null, null).isEmpty());
  assertTrue(new LabOrderService(fx.kernel(foreign)).worklist(foreign).isEmpty());
  assertTrue(new LabCriticalService(fx.kernel(foreign)).list(foreign, false).isEmpty());
  assertTrue(new LabConfigService(fx.kernel(foreign)).list(foreign, "TEST").isEmpty(), "configuration is per facility");
  // direct SQL in the wrong facility / tenant sees and writes nothing
  for (String table : List.of("lab_orders", "lab_specimens", "lab_results", "lab_config_versions", "lab_command_audit", "lab_order_items"))
   assertEquals(0L, directCount(foreign, "SELECT count(*) FROM " + table), table);
  var foreignTenant = new TrustedAccessContext(UUID.randomUUID(), fx.fac, other, LabFixture.ALL, Set.of());
  assertEquals(0L, directCount(foreignTenant, "SELECT count(*) FROM lab_orders"));
  assertTrue(attempt(foreign, "INSERT INTO lab_orders (tenant_id,facility_id,order_id,command_id,patient_id,encounter_id,ordering_clinician_id,priority,status,requested_at) VALUES (?,?,?,?,?,?,?,'ROUTINE','REQUESTED',now())",
    fx.tenant, fx.fac, UUID.randomUUID(), UUID.randomUUID(), r.patient(), UUID.randomUUID(), other).startsWith("42501"), "cannot write into another facility's scope");
  assertTrue(attempt(foreign, "UPDATE lab_results SET status='RETURNED', closed_by=?, closed_at=now() WHERE result_id=?", other, res).equals("OK"), "RLS hides the row: zero rows updated, no error");
  assertEquals("ENTERED", scalar("SELECT status FROM lab_results WHERE result_id=?", res));
  // per-patient session restriction: a colleague of the same facility who neither has the patient in care nor placed the order reaches nothing of it
  var restricted = new TrustedAccessContext(fx.tenant, fx.fac, UUID.randomUUID(), LabFixture.ALL, Set.of(UUID.randomUUID()));
  assertEquals("not_found", refusal(() -> new LabOrderService(fx.kernel(restricted)).orderDetail(restricted, r.order())));
  assertEquals("not_found", refusal(() -> new LabResultService(fx.kernel(restricted)).forOrder(restricted, r.order())));
  assertEquals("not_found", refusal(() -> new LabReportService(fx.kernel(restricted)).forOrder(restricted, r.order())));
  assertTrue(new LabOrderService(fx.kernel(restricted)).listOrders(restricted, null, null).isEmpty());
  // The doctor who asked still reads the answer after the patient left their care (LabKernel.mayReadOrder): reading only, and never from another facility.
  var asked = new TrustedAccessContext(fx.tenant, fx.fac, clinician, LabFixture.ALL, Set.of(UUID.randomUUID()));
  assertEquals(r.order().toString(), new LabOrderService(fx.kernel(asked)).orderDetail(asked, r.order()).get("orderId"));
  assertEquals("not_found", refusal(() -> new LabResultService(fx.kernel(asked)).verify(asked, UUID.randomUUID(), res, "VERIFIED", null, Instant.now())));
  var askedElsewhere = fx.ctx(fx.fac2, clinician);
  assertEquals("not_found", refusal(() -> new LabOrderService(fx.kernel(askedElsewhere)).orderDetail(askedElsewhere, r.order())));
  // stale identity: a patient merged after the order was placed stops every further step
  UUID survivor = fx.patient();
  // the M01 merge workflow (approved merge request) is out of scope here: the superuser sets the merged state directly, bypassing M01's triggers
  try (Connection c = admin()) { LabFixture.exec(c, "SET session_replication_role = replica"); LabFixture.exec(c, "UPDATE patient_master_index SET identity_status='MERGED', merged_into_patient_id=?, revision=revision+1 WHERE patient_id=? AND tenant_id=?", survivor, r.patient(), fx.tenant); }
  assertEquals("patient_merged", refusal(() -> verify(verifier, res)));
  assertEquals("patient_merged", refusal(() -> results(tech).supersede(fx.ctx(tech), UUID.randomUUID(), res, quantity("SYN-T1", "SYN-A1", "6", "SYN-U"), Instant.now())));
 }
 private long directCount(TrustedAccessContext a, String sql) throws SQLException {
  try (Connection c = fx.direct(a); PreparedStatement s = c.prepareStatement(sql); ResultSet rs = s.executeQuery()) { rs.next(); return rs.getLong(1); }
 }

 @Test void patientRestrictedQueuesFilterBeforeBothPageLimits() throws Exception {
  ready();
  setUpTest("SYN-T1");
  var allowed = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID otherPatient = fx.patient();
  // Give the other patient a full page strictly ahead of the allowed order in both sort directions.
  // Clone the shape of the real workflow row at a time between its request and receipt.
  try (Connection c = LabFixture.admin()) {
   LabFixture.exec(c, """
    WITH anchor AS (
      SELECT o.requested_at + (sp.received_at - o.requested_at)/2 AS at
      FROM lab_orders o JOIN lab_specimens sp USING (tenant_id,facility_id,order_id)
      WHERE sp.specimen_id=?
    ), queued AS (
      INSERT INTO lab_orders (tenant_id,facility_id,order_id,command_id,patient_id,encounter_id,
        ordering_clinician_id,priority,status,requested_at,accepted_at,accepted_by)
      SELECT ?,?,gen_random_uuid(),gen_random_uuid(),?,gen_random_uuid(),?,'ROUTINE','RECEIVED',at,at,?
      FROM anchor CROSS JOIN generate_series(1,500)
      RETURNING *
    ), specimens AS (
      SELECT q.*, 'LAB' || lpad(translate(upper(to_hex((row_number() OVER ())::int)), '01','GH'),10,'Z') AS label
      FROM queued q
    )
    INSERT INTO lab_specimens (tenant_id,facility_id,specimen_id,order_id,patient_id,accession_no,
      specimen_type_code,status,created_by,created_at,container_code,collected_by,collected_at,
      identifiers_verified,collect_label_readback,received_by,received_at,receive_label_readback,condition_acceptable)
    SELECT tenant_id,facility_id,gen_random_uuid(),order_id,patient_id,label,'SYN-SPECIMEN','RECEIVED',
      accepted_by,accepted_at,'SYN-CONTAINER',accepted_by,accepted_at,ARRAY['NAME','BIRTH_DATE'],label,
      gen_random_uuid(),accepted_at,label,true FROM specimens
    """, allowed.specimen(), fx.tenant, fx.fac, otherPatient, clinician, tech);
  }
  var facilityReader = fx.ctx(tech, "lab:read");
  var facilityQueues = new LabOrderService(fx.kernel(facilityReader));
  var facilityOrders = facilityQueues.listOrders(facilityReader, "RECEIVED", null);
  var facilityBench = facilityQueues.worklist(facilityReader);
  // Both lists are cut at 500 rows; the order list also says how many match (the 500 seeded orders and the allowed one).
  assertEquals(500, facilityOrders.size());
  assertEquals(500, facilityBench.size());
  assertEquals(501L, ((Number) facilityQueues.listOrdersPage(facilityReader, "RECEIVED", null).get("total")).longValue());
  assertFalse(facilityOrders.stream().anyMatch(row -> allowed.order().toString().equals(row.get("orderId"))));
  assertFalse(facilityBench.stream().anyMatch(row -> allowed.specimen().toString().equals(row.get("specimenId"))));

  var admitted = new TrustedAccessContext(fx.tenant, fx.fac, tech, Set.of("lab:read"), Set.of(allowed.patient()));
  var queues = new LabOrderService(fx.kernel(admitted));
  var expectedOrder = List.of(allowed.order().toString());
  assertEquals(expectedOrder, queues.listOrders(admitted, null, null).stream().map(row -> row.get("orderId")).toList());
  assertEquals(expectedOrder, queues.listOrders(admitted, "RECEIVED", null).stream().map(row -> row.get("orderId")).toList());
  assertEquals(List.of(allowed.specimen().toString()), queues.worklist(admitted).stream().map(row -> row.get("specimenId")).toList());
  assertEquals(1L, ((Number) queues.listOrdersPage(admitted, null, null).get("total")).longValue(), "the total never counts patients the reader may not see");
  assertTrue(queues.listOrders(admitted, "CANCELLED", null).isEmpty());
  assertTrue(queues.listOrders(admitted, null, otherPatient).isEmpty());
  assertEquals(expectedOrder, queues.listOrders(admitted, null, allowed.patient()).stream().map(row -> row.get("orderId")).toList());

  var absent = new TrustedAccessContext(fx.tenant, fx.fac, tech, Set.of("lab:read"), Set.of(UUID.randomUUID()));
  var absentQueues = new LabOrderService(fx.kernel(absent));
  assertTrue(absentQueues.listOrders(absent, null, null).isEmpty());
  assertTrue(absentQueues.worklist(absent).isEmpty());
  var noRead = new TrustedAccessContext(fx.tenant, fx.fac, tech, Set.of(), Set.of(allowed.patient()));
  var denied = new LabOrderService(fx.kernel(noRead));
  assertEquals("permission_denied", refusal(() -> denied.listOrders(noRead, null, null)));
  assertEquals("permission_denied", refusal(() -> denied.worklist(noRead)));
 }

 @Test void worklistAndOrderQueueReflectTheDerivedStatuses() throws Exception {
  ready();
  setUpTest("SYN-T1");
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  var ta = fx.ctx(tech);
  assertEquals(1, orders(tech).worklist(ta).size());
  assertEquals(1, orders(tech).listOrders(ta, "RECEIVED", null).size());
  assertEquals("invalid_filter", refusal(() -> orders(tech).listOrders(ta, "BOGUS", null)));
  UUID res = enter(tech, r, "SYN-A1", "5", "SYN-U");
  assertEquals("PROCESSED", scalar("SELECT status FROM lab_orders WHERE order_id=?", r.order()));
  assertEquals(1, orders(tech).listOrders(ta, "PROCESSED", null).size());
  assertEquals(1, orders(tech).listOrders(ta, null, r.patient()).size());
  verify(verifier, res);
  assertEquals(0, orders(tech).worklist(ta).size());
  assertEquals("VERIFIED", scalar("SELECT status FROM lab_orders WHERE order_id=?", r.order()));
  // direct SQL cannot walk the order status backwards or skip steps
  assertEquals("OK", attempt(ta, "UPDATE lab_orders SET status='REQUESTED', version=version+1 WHERE order_id=?", r.order()), "a VERIFIED order is invisible to UPDATE: zero rows");
  assertEquals("VERIFIED", scalar("SELECT status FROM lab_orders WHERE order_id=?", r.order()));
  var live = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  assertTrue(attempt(ta, "UPDATE lab_orders SET status='REQUESTED', version=version+1 WHERE order_id=?", live.order()).startsWith("23514"), "no backward or skipped transition");
  assertTrue(attempt(ta, "UPDATE lab_orders SET status='VERIFIED', version=version+1 WHERE order_id=?", live.order()).startsWith("23514"), "RECEIVED cannot jump to VERIFIED");
  assertEquals("module_not_authorized", refusalWithGate(fx, () -> orders(tech).worklist(ta)));
 }

 // ------------------------------------------------------------------ repairs found in review of V143
 private TrustedAccessContext scoped(UUID actor, Set<UUID> patients, String... caps) { return new TrustedAccessContext(fx.tenant, fx.fac, actor, Set.of(caps), patients); }
 /** Simulates a TEST revision recorded before V143: its panel membership is unknown. */
 private void forgetPanel(UUID order) throws SQLException {
  try (Connection c = admin()) {
   LabFixture.exec(c, "SET session_replication_role = replica");
   LabFixture.exec(c, "UPDATE lab_config_versions SET required_analytes=NULL WHERE config_id IN (SELECT test_config_id FROM lab_order_items WHERE order_id=?)", order);
  }
 }

 @Test void aResultReleasedBeforePanelsExistedCanStillBeCorrected() throws Exception {
  ready();
  setUpTest("SYN-T1");
  var old = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID wrong = enter(tech, old, "SYN-A1", "5.0", "SYN-U");
  verify(verifier, wrong);
  UUID v1 = reports(verifier).release(fx.ctx(verifier), UUID.randomUUID(), old.order(), null, Instant.now()).id();
  var pending = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  forgetPanel(old.order());
  UUID amended = results(tech).amend(fx.ctx(tech), UUID.randomUUID(), wrong, quantity("SYN-T1", "SYN-A1", "6.0", "SYN-U"), "SYN_CORRECTION", Instant.now()).id();
  verify(verifier, amended);
  UUID v2 = reports(verifier).amend(fx.ctx(verifier), UUID.randomUUID(), v1, "SYN_CORRECTION", null, null, Instant.now()).id();
  assertEquals(amended.toString(), scalar("SELECT result_id::text FROM lab_report_results WHERE report_id=?", v2));
  assertEquals("AMENDED", scalar("SELECT status FROM lab_results WHERE result_id=?", wrong));
  // work in progress can be recorded and verified, but an unknown panel never produces a first release
  verify(verifier, enter(tech, pending, "SYN-A1", "1", "SYN-U"));
  assertEquals("PROCESSED", scalar("SELECT status FROM lab_orders WHERE order_id=?", pending.order()));
  assertEquals("results_incomplete", refusal(() -> reports(verifier).release(fx.ctx(verifier), UUID.randomUUID(), pending.order(), null, Instant.now())));
  var panel = (Map<?, ?>) ((List<?>) orders(clinician).orderDetail(fx.ctx(clinician), old.order()).get("panels")).get(0);
  assertNull(panel.get("requiredAnalytes"));
  assertNull(panel.get("missingAnalytes"), "an unknown panel is never shown as having nothing missing");
  // a new order item cannot take that exemption, also through direct SQL
  setUpTest("SYN-T2");
  UUID fresh = orders(clinician).createOrder(fx.ctx(clinician), UUID.randomUUID(), new LabOrderService.NewOrder(fx.patient(), UUID.randomUUID(), "ROUTINE", List.of("SYN-T2"), null, null), Instant.now()).id();
  String direct = attempt(fx.ctx(clinician), "INSERT INTO lab_order_items (tenant_id,facility_id,item_id,order_id,test_code,test_config_id) SELECT tenant_id,facility_id,gen_random_uuid(),?,test_code,test_config_id FROM lab_order_items WHERE order_id=?", fresh, old.order());
  assertTrue(direct.contains("panel_definition_required"), direct);
 }

 @Test void anEmptyPatientListGivesNoAccessAndOnlyTheFacilityCapabilityOpensTheBench() throws Exception {
  ready();
  setUpTest("SYN-T1");
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID res = enter(tech, r, "SYN-A1", "5", "SYN-U");
  var none = scoped(verifier, Set.of(), ALL.toArray(String[]::new));
  var o = new LabOrderService(fx.kernel(none));
  assertTrue(o.listOrders(none, null, null).isEmpty());
  assertTrue(o.listOrders(none, null, r.patient()).isEmpty());
  assertTrue(o.worklist(none).isEmpty());
  assertEquals("not_found", refusal(() -> o.orderDetail(none, r.order())));
  assertEquals("not_found", refusal(() -> new LabResultService(fx.kernel(none)).forOrder(none, r.order())));
  assertEquals("not_found", refusal(() -> new LabReportService(fx.kernel(none)).forOrder(none, r.order())));
  assertEquals("not_found", refusal(() -> new LabResultService(fx.kernel(none)).verify(none, UUID.randomUUID(), res, "VERIFIED", null, Instant.now())));
  assertEquals("not_found", refusal(() -> o.createOrder(none, UUID.randomUUID(), new LabOrderService.NewOrder(r.patient(), UUID.randomUUID(), "ROUTINE", List.of("SYN-T1"), null, null), Instant.now())));
  assertEquals("ENTERED", scalar("SELECT status FROM lab_results WHERE result_id=?", res));
  var bench = scoped(tech, Set.of(), "lab:read", "lab:facility");
  assertEquals(1, new LabOrderService(fx.kernel(bench)).worklist(bench).size());
  assertEquals(1, new LabOrderService(fx.kernel(bench)).listOrders(bench, null, null).size());
  assertNotNull(new LabOrderService(fx.kernel(bench)).orderDetail(bench, r.order()));
  var facilityOnly = scoped(tech, Set.of(), "lab:facility");
  assertEquals("permission_denied", refusal(() -> new LabOrderService(fx.kernel(facilityOnly)).worklist(facilityOnly)), "facility scope is not a read permission");
  var treating = scoped(clinician, Set.of(r.patient()), "lab:read");
  assertTrue(new LabOrderService(fx.kernel(treating)).listOrders(treating, "CANCELLED", r.patient()).isEmpty(), "the status filter also applies to one patient");
 }

 @Test void cancellingAnotherPatientsOrderIsRefused() throws Exception {
  ready();
  setUpTest("SYN-T1");
  UUID order = orders(clinician).createOrder(fx.ctx(clinician), UUID.randomUUID(), new LabOrderService.NewOrder(fx.patient(), UUID.randomUUID(), "ROUTINE", List.of("SYN-T1"), null, null), Instant.now()).id();
  var other = scoped(UUID.randomUUID(), Set.of(UUID.randomUUID()), "lab:order", "lab:read");
  assertEquals("not_found", refusal(() -> new LabOrderService(fx.kernel(other)).cancel(other, UUID.randomUUID(), order, "SYN_CANCEL", Instant.now())));
  assertEquals("REQUESTED", scalar("SELECT status FROM lab_orders WHERE order_id=?", order));
 }

 @Test void theResponsibleClinicianAlwaysSeesACriticalAlertAndEscalationOpensIt() throws Exception {
  ready();
  setUpTest("SYN-T1");
  fx.configure(maker, checker, "CRITICAL_LIMIT", LabFixture.interval("SYN-T1", "SYN-A1", "SYN-U", "2.0", "9.0"));
  fx.configure(maker, checker, "ESCALATION_TIMER", LabFixture.timer(60));
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  verify(verifier, enter(tech, r, "SYN-A1", "1.0", "SYN-U"));
  UUID n = UUID.fromString(scalar("SELECT notification_id::text FROM lab_critical_notifications WHERE order_id=?", r.order()));
  // the patient left the recipient's care list, or the care list is unavailable: the alert stays visible to the recipient
  for (Set<UUID> patients : List.of(Set.<UUID>of(), Set.of(UUID.randomUUID()))) {
   var recipient = scoped(clinician, patients, "lab:read", "lab:critical_ack");
   assertEquals(List.of(n.toString()), new LabCriticalService(fx.kernel(recipient)).list(recipient, true).stream().map(x -> x.get("notificationId")).toList());
  }
  var duty = scoped(UUID.randomUUID(), Set.of(), "lab:read", "lab:critical_ack");
  var dutyService = new LabCriticalService(fx.kernel(duty));
  assertTrue(dutyService.list(duty, true).isEmpty(), "not escalated: not visible to an unrelated holder");
  assertEquals("not_found", refusal(() -> dutyService.recordAttempt(duty, UUID.randomUUID(), n, "SYN_PHONE", "SYN_NO_ANSWER", Instant.now())));
  assertEquals("not_found", refusal(() -> dutyService.acknowledge(duty, UUID.randomUUID(), n, true, null, Instant.now())));
  critical(tech).sweep(fx.ctx(tech), UUID.randomUUID(), Instant.now().plusSeconds(120));
  assertEquals(1, dutyService.list(duty, true).size(), "escalated: visible to everyone who may acknowledge it");
  var readOnly = scoped(UUID.randomUUID(), Set.of(), "lab:read");
  assertTrue(new LabCriticalService(fx.kernel(readOnly)).list(readOnly, true).isEmpty(), "reading alone does not open it");
  // a merged patient identity must not block the acknowledgement of a live alert
  UUID survivor = fx.patient();
  try (Connection c = admin()) { LabFixture.exec(c, "SET session_replication_role = replica"); LabFixture.exec(c, "UPDATE patient_master_index SET identity_status='MERGED', merged_into_patient_id=?, revision=revision+1 WHERE patient_id=? AND tenant_id=?", survivor, r.patient(), fx.tenant); }
  dutyService.acknowledge(duty, UUID.randomUUID(), n, true, null, Instant.now().plusSeconds(130));
  assertEquals("ACKNOWLEDGED", scalar("SELECT status FROM lab_critical_notifications WHERE notification_id=?", n));
 }

 @Test void thereIsExactlyOneCurrentVerifiedValuePerAnalyte() throws Exception {
  ready();
  setUpTest("SYN-T1");
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID first = enter(tech, r, "SYN-A1", "5", "SYN-U");
  verify(verifier, first);
  UUID amended = results(tech).amend(fx.ctx(tech), UUID.randomUUID(), first, quantity("SYN-T1", "SYN-A1", "6", "SYN-U"), "SYN_CORRECTION", Instant.now()).id();
  assertEquals("result_already_verified", refusal(() -> results(tech).supersede(fx.ctx(tech), UUID.randomUUID(), amended, quantity("SYN-T1", "SYN-A1", "7", "SYN-U"), Instant.now())), "a pending amendment is returned and amended again, so its link to the original is never lost");
  verify(verifier, amended);
  assertEquals("result_already_verified", refusal(() -> enter(tech, r, "SYN-A1", "7", "SYN-U")), "a verified value is amended, never entered twice");
  assertEquals(1L, count("SELECT count(*) FROM lab_results WHERE order_id=? AND status='VERIFIED'", r.order()));
  // an entry that predates the rule still cannot become a second verified value
  UUID stray = UUID.randomUUID();
  try (Connection c = admin()) {
   LabFixture.exec(c, "SET session_replication_role = replica");
   LabFixture.exec(c, "INSERT INTO lab_results (tenant_id,facility_id,result_id,command_id,order_id,specimen_id,patient_id,test_code,analyte_code,value_kind,value_numeric,unit,observed_at,source,payload_digest,status,entered_by,entered_at) SELECT tenant_id,facility_id,?,gen_random_uuid(),order_id,specimen_id,patient_id,test_code,analyte_code,value_kind,8,unit,observed_at,source,payload_digest,'ENTERED',entered_by,entered_at FROM lab_results WHERE result_id=?", stray, amended);
  }
  assertEquals("result_already_verified", refusal(() -> verify(verifier, stray)));
  assertEquals("ENTERED", scalar("SELECT status FROM lab_results WHERE result_id=?", stray));
 }

 @Test void anOrderWithTwoSpecimenTypesIsWorkedAsEachSpecimenArrives() throws Exception {
  ready();
  fx.configure(maker, checker, "TEST", LabFixture.test("SYN-T1", "SYN-BLOOD"));
  fx.configure(maker, checker, "TEST", LabFixture.test("SYN-T2", "SYN-URINE"));
  UUID order = orders(clinician).createOrder(fx.ctx(clinician), UUID.randomUUID(), new LabOrderService.NewOrder(fx.patient(), UUID.randomUUID(), "ROUTINE", List.of("SYN-T1", "SYN-T2"), null, null), Instant.now()).id();
  var ta = fx.ctx(tech);
  orders(tech).accept(ta, UUID.randomUUID(), order, Instant.now());
  UUID blood = receiveType(ta, order, "SYN-BLOOD");
  verify(verifier, results(tech).enter(ta, UUID.randomUUID(), blood, quantity("SYN-T1", "SYN-A1", "1", "SYN-U"), Instant.now()).id());
  UUID urine = receiveType(ta, order, "SYN-URINE");
  assertEquals("PROCESSED", scalar("SELECT status FROM lab_orders WHERE order_id=?", order));
  verify(verifier, results(tech).enter(ta, UUID.randomUUID(), urine, quantity("SYN-T2", "SYN-A1", "2", "SYN-U"), Instant.now()).id());
  assertEquals("VERIFIED", scalar("SELECT status FROM lab_orders WHERE order_id=?", order));
  assertNotNull(reports(verifier).release(fx.ctx(verifier), UUID.randomUUID(), order, null, Instant.now()));
 }
 @Test void theBenchListShowsASpecimenWhileAnotherOfItsOrderIsStillAwaited() throws Exception {
  ready();
  fx.configure(maker, checker, "TEST", LabFixture.test("SYN-T1", "SYN-BLOOD"));
  fx.configure(maker, checker, "TEST", LabFixture.test("SYN-T2", "SYN-URINE"));
  UUID order = orders(clinician).createOrder(fx.ctx(clinician), UUID.randomUUID(), new LabOrderService.NewOrder(fx.patient(), UUID.randomUUID(), "ROUTINE", List.of("SYN-T1", "SYN-T2"), null, null), Instant.now()).id();
  orders(tech).accept(fx.ctx(tech), UUID.randomUUID(), order, Instant.now());
  UUID blood = receiveType(fx.ctx(tech), order, "SYN-BLOOD");
  assertEquals(List.of(blood.toString()), orders(tech).worklist(fx.ctx(tech)).stream().map(x -> x.get("specimenId")).toList());
 }
 private UUID receiveType(TrustedAccessContext a, UUID order, String type) throws SQLException {
  UUID specimen = UUID.fromString(scalar("SELECT specimen_id::text FROM lab_specimens WHERE order_id=? AND specimen_type_code=?", order, type));
  String label = scalar("SELECT accession_no FROM lab_specimens WHERE specimen_id=?", specimen);
  var svc = new LabOrderService(fx.kernel(a));
  svc.collect(a, UUID.randomUUID(), specimen, new LabOrderService.Collection(List.of("NAME", "BIRTH_DATE"), label, "SYN-CONTAINER", Instant.now()), Instant.now());
  var bench = fx.ctx(UUID.randomUUID());
  new LabOrderService(fx.kernel(bench)).receive(bench, UUID.randomUUID(), specimen, label, true, Instant.now());
  return specimen;
 }

 /** HND-16: a value copied from a paper sheet keeps the real time and the number of the sheet, and nobody changes the number afterwards. */
 @Test void aResultCopiedFromPaperKeepsItsSheetAndItsRealTime() throws Exception {
  ready();
  fx.configure(maker, checker, "TEST", LabFixture.test("SYN-T1", "SYN-SPECIMEN", List.of("SYN-A1")));
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  var ta = fx.ctx(tech);
  Instant real = Instant.now().minusSeconds(7200).truncatedTo(java.time.temporal.ChronoUnit.SECONDS);
  for (String bad : List.of(" ", "9".repeat(61)))
   assertEquals("invalid_result", refusal(() -> results(tech).enter(ta, UUID.randomUUID(), r.specimen(), new LabResultService.Entry("SYN-T1", "SYN-A1", "QUANTITY", "5", "SYN-U", null, real, null, bad), Instant.now())));
  UUID command = UUID.randomUUID();
  var entry = new LabResultService.Entry("SYN-T1", "SYN-A1", "QUANTITY", "5", "SYN-U", null, real, null, "PAPLAB-7");
  UUID id = results(tech).enter(ta, command, r.specimen(), entry, Instant.now()).id();
  assertEquals("PAPLAB-7", scalar("SELECT paper_sheet FROM lab_results WHERE result_id=?", id));
  assertEquals(id, results(tech).enter(ta, command, r.specimen(), entry, Instant.now()).id(), "a repeat after a lost reply is the same result");
  @SuppressWarnings("unchecked") var rows = (List<Map<String, Object>>) results(tech).forOrder(ta, r.order()).get("results");
  assertEquals("PAPLAB-7", rows.get(0).get("paperSheet"));
  assertEquals(1L, count("SELECT count(*) FROM lab_results WHERE result_id=? AND observed_at < entered_at - interval '1 hour'", id), "real time and time of typing are both kept");
  String changed = attempt(ta, "UPDATE lab_results SET paper_sheet='OTHER'");
  assertTrue(changed.startsWith("42501"), changed);
 }

 @Test void anAnalyteThatCouldNotBeMeasuredIsReportedWithItsReasonAndVerified() throws Exception {
  ready();
  emptyLines(false);
  fx.configure(maker, checker, "TEST", LabFixture.test("SYN-T1", "SYN-SPECIMEN", List.of("SYN-A1", "SYN-A2")));
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  verify(verifier, enter(tech, r, "SYN-A1", "5", "SYN-U"));
  var ta = fx.ctx(tech);
  for (String bad : List.of("quantity short", "lower_case", " "))
   assertEquals("invalid_result", refusal(() -> results(tech).enter(ta, UUID.randomUUID(), r.specimen(), new LabResultService.Entry("SYN-T1", "SYN-A2", "NOT_PERFORMED", bad, null, null, Instant.now().minusSeconds(1)), Instant.now())), bad);
  assertEquals("invalid_result", refusal(() -> results(tech).enter(ta, UUID.randomUUID(), r.specimen(), new LabResultService.Entry("SYN-T1", "SYN-A2", "NOT_PERFORMED", "QUANTITY_NOT_SUFFICIENT", "SYN-U", null, Instant.now().minusSeconds(1)), Instant.now())), "no unit");
  UUID absent = results(tech).enter(ta, UUID.randomUUID(), r.specimen(), new LabResultService.Entry("SYN-T1", "SYN-A2", "NOT_PERFORMED", "QUANTITY_NOT_SUFFICIENT", null, null, Instant.now().minusSeconds(1)), Instant.now()).id();
  assertNull(scalar("SELECT value_numeric::text FROM lab_results WHERE result_id=?", absent));
  assertNull(scalar("SELECT interpretation FROM lab_results WHERE result_id=?", absent));
  assertEquals("PROCESSED", scalar("SELECT status FROM lab_orders WHERE order_id=?", r.order()), "it still needs a second person");
  assertEquals("separation_of_duties", refusal(() -> verify(tech, absent)));
  verify(verifier, absent);
  assertEquals("VERIFIED", scalar("SELECT status FROM lab_orders WHERE order_id=?", r.order()));
  UUID report = reports(verifier).release(fx.ctx(verifier), UUID.randomUUID(), r.order(), null, Instant.now()).id();
  assertEquals(2L, count("SELECT count(*) FROM lab_report_results WHERE report_id=?", report));
  assertTrue(attempt(ta, "INSERT INTO lab_results (tenant_id,facility_id,result_id,command_id,order_id,specimen_id,patient_id,test_code,analyte_code,value_kind,value_text,observed_at,source,payload_digest,status,entered_by,entered_at) SELECT tenant_id,facility_id,gen_random_uuid(),gen_random_uuid(),order_id,specimen_id,patient_id,test_code,'SYN-A9','NOT_PERFORMED','free text reason',observed_at,source,payload_digest,'ENTERED',entered_by,entered_at FROM lab_results WHERE result_id=?", absent).startsWith("23514"), "the database also requires a reason code");
 }

 @Test void verificationReleaseAndCorrectionsCannotOvertakeEachOther() throws Exception {
  ready();
  fx.configure(maker, checker, "TEST", LabFixture.test("SYN-T1", "SYN-SPECIMEN", List.of("SYN-A1", "SYN-A2")));
  for (int n = 0; n < 15; n++) {
   String round = "round " + n + ": ";
   var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
   UUID a1 = enter(tech, r, "SYN-A1", "1", "SYN-U"), a2 = enter(tech, r, "SYN-A2", "2", "SYN-U");
   // two people verify the last two analytes at once: the order must end VERIFIED
   List<Object> both = race(2, i -> () -> { verify(i == 0 ? verifier : verifier2, i == 0 ? a1 : a2); return "OK"; });
   assertEquals(List.of("OK", "OK"), both, round);
   assertEquals("VERIFIED", scalar("SELECT status FROM lab_orders WHERE order_id=?", r.order()), round);
   // release against an amendment: the report holds every current value, and is never issued over a pending one
   List<Object> out = race(2, i -> () -> i == 0 ? reports(verifier).release(fx.ctx(verifier), UUID.randomUUID(), r.order(), null, Instant.now())
     : results(tech).amend(fx.ctx(tech), UUID.randomUUID(), a1, quantity("SYN-T1", "SYN-A1", "3", "SYN-U"), "SYN_CORRECTION", Instant.now()));
   assertTrue(out.get(1) instanceof LabKernel.Result, round + out);
   assertTrue(out.get(0) instanceof LabKernel.Result || "results_incomplete".equals(out.get(0)), round + out);
   assertEquals(out.get(0) instanceof LabKernel.Result ? 2L : 0L, count("SELECT count(*) FROM lab_report_results rr JOIN lab_reports p USING (tenant_id,facility_id,report_id) WHERE p.order_id=?", r.order()));
   // correcting an unverified entry against its verification: one wins and no deadlock reaches the caller
   var s = fx.receivedSpecimen(clinician, tech, "SYN-T1");
   UUID entered = enter(tech, s, "SYN-A1", "1", "SYN-U");
   List<Object> duel = race(2, i -> () -> { if (i == 0) verify(verifier, entered); else results(tech).supersede(fx.ctx(tech), UUID.randomUUID(), entered, quantity("SYN-T1", "SYN-A1", "4", "SYN-U"), Instant.now()); return "OK"; });
   assertEquals(1L, duel.stream().filter("OK"::equals).count(), round + duel);
   assertTrue(duel.stream().allMatch(x -> Set.of("OK", "result_state", "already_decided").contains(x)), round + duel);
  }
 }

 // ------------------------------------------------------------------ payment before the sample (V1249)
 @Test void anOutpatientsSampleWaitsForThePaymentAndAnUrgentOrderNever() throws Exception {
  ready();
  setUpTest("SYN-T1");
  var state = new java.util.concurrent.atomic.AtomicReference<>("NOT_PAID");
  org.medicuria.workflowrules.ServicePayment.Billing billing = (a, kind, refs, patients) -> {
   if (state.get() == null) return null; // billing does not answer
   Map<UUID, String> said = new HashMap<>();
   refs.forEach(r -> said.put(r, state.get()));
   return new org.medicuria.workflowrules.ServicePayment.Answer(said, Set.of());
  };
  var ta = fx.ctx(tech);
  var svc = new LabOrderService(fx.kernel(ta), billing);
  String[] unpaid = awaiting("ROUTINE");
  assertEquals("payment_required", refusal(() -> take(svc, ta, unpaid, null)));
  state.set("NOT_CHARGED");
  assertEquals("payment_price_missing", refusal(() -> take(svc, ta, unpaid, null)));
  // the database refuses the same change without the recorded ground
  assertTrue(attempt(ta, "UPDATE lab_specimens SET status='COLLECTED', version=version+1 WHERE specimen_id=?", UUID.fromString(unpaid[0])).startsWith("23514"));
  state.set("PAID");
  take(svc, ta, unpaid, null);
  assertEquals("SETTLED", ground(unpaid));
  state.set("NOT_PAID");
  String[] urgent = awaiting("STAT"), excused = awaiting("ROUTINE"), silent = awaiting("ROUTINE");
  take(svc, ta, urgent, null);
  assertEquals("PAYS_LATER", ground(urgent));
  take(svc, ta, excused, "Synthetic reason of the laboratory");
  assertEquals("OVERRIDE", ground(excused));
  state.set(null);
  take(svc, ta, silent, null);
  assertEquals("BILLING_SILENT", ground(silent));
  assertTrue(attempt(ta, "DELETE FROM service_payment_checks WHERE subject_id=?", UUID.randomUUID()).startsWith("42501"), "what was decided is only added to");
 }
 /** An ordinary outpatient, seconds after the order: only a billing service that is down lets the sample be taken. */
 @Test void aSampleIsHeldUnlessBillingIsReallyDown() throws Exception {
  ready();
  setUpTest("SYN-T1");
  var answer = new java.util.concurrent.atomic.AtomicReference<java.util.function.Supplier<Object>>();
  var billing = org.medicuria.workflowrules.ServicePayment.over((a, path) -> Optional.of(answer.get().get()));
  var ta = fx.ctx(tech);
  var svc = new LabOrderService(fx.kernel(ta), billing);
  String[] order = awaiting("ROUTINE");
  String item = scalar("SELECT item_id::text FROM lab_order_items WHERE order_id=(SELECT order_id FROM lab_specimens WHERE specimen_id=?)", UUID.fromString(order[0]));
  // not on the bill yet, also when billing cannot say who is an emergency: this service knows that itself
  answer.set(() -> Map.of("items", List.of(Map.of("ref", item, "paymentState", "NOT_CHARGED")), "paysLater", List.of(), "paysLaterKnown", false));
  assertEquals("payment_price_missing", refusal(() -> take(svc, ta, order, null)));
  answer.set(() -> Map.of("items", List.of(Map.of("ref", item, "paymentState", "NOT_PAID")), "paysLater", List.of(), "paysLaterKnown", true));
  assertEquals("payment_required", refusal(() -> take(svc, ta, order, null)));
  // up, but refusing the question or answering something else: not paid
  answer.set(() -> { throw new org.medicuria.safety.ServiceReader.Answered(403); });
  assertEquals("payment_price_missing", refusal(() -> take(svc, ta, order, null)));
  answer.set(() -> Map.of("other", "x"));
  assertEquals("payment_price_missing", refusal(() -> take(svc, ta, order, null)));
  // down: the care goes on and the ground is recorded
  answer.set(() -> { throw new org.medicuria.safety.SafetyRefused("unavailable"); });
  take(svc, ta, order, null);
  assertEquals("BILLING_SILENT", ground(order));
 }
 /** The one rule of who is treated before paying (V1249): how an emergency begins, and how it ends. */
 @Test void anEmergencyIsTreatedBeforePayingUntilItsVisitEndsOrTheTimeIsOver() throws Exception {
  ready();
  UUID walkIn = fx.patient();
  assertFalse(later(walkIn, null));
  arrival(walkIn, "EMERGENCY", null, 1);
  assertTrue(later(walkIn, null), "the visit type alone is enough");
  UUID old = fx.patient();
  arrival(old, "EMERGENCY", null, 80);
  assertFalse(later(old, null), "after 72 hours a new order is paid first");
  assertTrue(later(old, 70), "what was ordered during the emergency keeps the rule");
  UUID ordinary = fx.patient();
  arrival(ordinary, "NEW_PROBLEM", "SEND_TO_CASHIER", 1);
  assertFalse(later(ordinary, null));
  UUID caseOnly = fx.patient(), kase = UUID.randomUUID();
  try (Connection c = admin()) { LabFixture.exec(c, "INSERT INTO m03_emergency_intakes(tenant_id,facility_id,command_id,patient_id,case_id,arrival_mode,request_fingerprint,registered_by,created_at) VALUES(?,?,?,?,?,'WALK_IN',?,?,now()-interval '3 hours')", fx.tenant, fx.fac, UUID.randomUUID(), caseOnly, kase, new byte[32], tech); }
  assertTrue(later(caseOnly, null), "an emergency case without a reception arrival");
  outcome(kase, caseOnly, "DISCHARGED", 2);
  assertFalse(later(caseOnly, null), "the visit has ended");
  assertTrue(later(caseOnly, 3), "ordered before the end");
  outcome(kase, caseOnly, "ADMITTED", 1);
  assertTrue(later(caseOnly, null), "the corrected outcome counts: waiting for a bed");
  // the hospital's own time limit
  try (Connection c = admin()) { LabFixture.exec(c, "INSERT INTO consultation_arrival_settings(tenant_id,facility_id,version,command_id,reason_code,changed_by,changed_at,options) VALUES(?,?,1,?,'HOSPITAL_POLICY',?,now(),'{\"emergencyPaysLaterHours\":100}'::jsonb)", fx.tenant, fx.fac, UUID.randomUUID(), tech); }
  assertTrue(later(old, null));
 }
 /** V1388: the triage nurse's mark counts, with or without a ticket; the case store itself is filled here by hand, its writer is tested with triage. */
 @Test void anEmergencyMarkedAtTriageIsTreatedBeforePaying() throws Exception {
  ready();
  UUID marked = fx.patient(), kase = triageCase(marked);
  arrival(marked, "NEW_PROBLEM", "SEND_TO_CASHIER", 2);
  assertFalse(later(marked, null), "an ordinary outpatient pays first");
  mark(marked, kase, 2, true);
  assertTrue(later(marked, null), "marked at triage, no ticket");
  mark(marked, kase, 3, false);
  assertFalse(later(marked, null), "the nurse withdrew the mark");
  mark(marked, kase, 4, true);
  assertTrue(later(marked, null));
  outcome(kase, marked, "DISCHARGED", 0);
  assertFalse(later(marked, null), "the visit has ended");
  UUID ticket = fx.patient(), other = fx.patient();
  arrival(ticket, "NEW_PROBLEM", "SEND_TO_CASHIER", 1);
  queued(ticket, true);
  queued(other, false);
  assertTrue(later(ticket, null), "the ticket says emergency");
  assertFalse(later(other, null), "an ordinary ticket pays first");
 }
 /** V1395: the ticket for coming back does not start the emergency again, and some hours after the doctor finished the patient pays first. */
 @Test void anEmergencyEndsWithItsVisit() throws Exception {
  ready();
  UUID back = fx.patient(), first = ticket(back, null, 100, 99);
  ticket(back, first, 1, null);
  assertFalse(later(back, null), "back with results days later");
  UUID home = fx.patient(), tonight = fx.patient(), sentOn = fx.patient();
  ticket(home, null, 20, 13);
  assertFalse(later(home, null), "finished longer ago than the hospital's hours");
  assertTrue(later(home, 15), "ordered during the emergency");
  ticket(tonight, null, 20, 11);
  assertTrue(later(tonight, null));
  UUID before = ticket(sentOn, null, 20, 13);
  ticket(sentOn, before, 13, null);
  assertTrue(later(sentOn, null), "still with the next doctor");
  // the emergency file still has the patient
  UUID kept = fx.patient(), kase = UUID.randomUUID();
  ticket(kept, null, 20, 13);
  try (Connection c = admin()) {
   LabFixture.exec(c, "UPDATE consultation_queue_entries SET triage_case_id=? WHERE patient_id=?", kase, kept);
   LabFixture.exec(c, "INSERT INTO emergency_case_events(tenant_id,facility_id,event_id,command_id,case_id,patient_id,kind,code,content_digest,recorded_by,recorded_at) VALUES(?,?,gen_random_uuid(),gen_random_uuid(),?,?,'STAGE','OBSERVATION',repeat('0',64),?,now()-interval '14 hours')", fx.tenant, fx.fac, kase, kept, tech);
  }
  assertTrue(later(kept, null), "under observation");
 }
 /** V1394 with V1395: the bed and the emergency of the record that was merged away count for the record that was kept, and that emergency still ends with its visit. */
 @Test void mergedRecordsOfOnePersonCountTogetherAndTheEmergencyStillEnds() throws Exception {
  ready();
  UUID kept = fx.patient(), old = fx.patient(), done = fx.patient(), doneOld = fx.patient(), admitted = fx.patient(), admittedOld = fx.patient(), stranger = fx.patient();
  ticket(old, null, 20, 11);
  ticket(doneOld, null, 20, 13);
  bed(admittedOld);
  assertFalse(later(kept, null), "two people until somebody merges them");
  assertFalse(later(admitted, null));
  merged(old, kept);
  merged(doneOld, done);
  merged(admittedOld, admitted);
  assertTrue(later(kept, null), "the emergency was written on the other record");
  assertTrue(later(old, null), "an order that still names the other record");
  assertFalse(later(done, null), "that visit ended longer ago than the hospital's hours");
  assertTrue(later(done, 15), "ordered during that emergency");
  assertTrue(later(admitted, null), "the bed is held by the other record");
  assertFalse(later(stranger, null));
 }
 /** REG-01: the chart of the record in use lists the orders filed under the record that was merged into it, and opens their results; a stranger's stay closed. */
 @Test void theChartListsTheOrdersOfAMergedRecord() throws Exception {
  ready();
  fx.configure(maker, checker, "TEST", LabFixture.test("SYN-T1", "SYN-SPECIMEN", List.of("SYN-A1")));
  var filed = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID kept = fx.patient(), stranger = fx.patient();
  var reader = new TrustedAccessContext(fx.tenant, fx.fac, tech, Set.of("lab:read"), Set.of(kept, stranger));
  var orders = new LabOrderService(fx.kernel(reader));
  assertTrue(orders.listOrders(reader, null, kept).isEmpty(), "two people until somebody merges them");
  merged(filed.patient(), kept);
  var row = orders.listOrders(reader, null, kept).get(0);
  assertEquals(filed.order().toString(), row.get("orderId"));
  assertEquals(filed.patient().toString(), row.get("patientId"));
  assertEquals(kept.toString(), row.get("chartPatientId"));
  assertTrue(orders.listOrders(reader, null, stranger).isEmpty());
  assertNotNull(new LabResultService(fx.kernel(reader)).forOrder(reader, filed.order()));
 }
 /** Sets the merged state directly, as the superuser: the merge workflow of M01 is not what is tested here. */
 private void merged(UUID from, UUID into) throws Exception {
  try (Connection c = admin()) {
   LabFixture.exec(c, "SET session_replication_role = replica");
   LabFixture.exec(c, "UPDATE patient_master_index SET identity_status='MERGED', merged_into_patient_id=?, revision=revision+1 WHERE patient_id=? AND tenant_id=?", into, from, fx.tenant);
  }
 }
 /** An emergency ticket queued and, when given, finished that many hours ago; all tickets of a patient belong to one visit. */
 private UUID ticket(UUID patient, UUID returnOf, int queued, Integer finished) throws Exception {
  UUID id = UUID.randomUUID(), point = UUID.randomUUID();
  try (Connection c = admin()) {
   LabFixture.exec(c, "INSERT INTO consultation_points(tenant_id,facility_id,point_id,command_id,code,name_en,name_fr,qr_token,created_by,created_at,updated_by,updated_at) VALUES(?,?,?,gen_random_uuid(),?,'Synthetic','Synthetic',substr(md5(random()::text)||md5(random()::text),1,43),?,now(),?,now())", fx.tenant, fx.fac, point, "P" + point.toString().substring(0, 8).toUpperCase(java.util.Locale.ROOT), tech, tech);
   LabFixture.exec(c, "INSERT INTO consultation_queue_entries(tenant_id,facility_id,entry_id,patient_id,point_id,source,encounter_id,emergency,state,queued_at,started_at,started_by,ended_at,return_of,created_by,updated_by,updated_at) VALUES(?,?,?,?,?,'TRIAGE',?,true,?,now()-make_interval(hours=>?),now()-make_interval(hours=>?::integer),?::uuid,now()-make_interval(hours=>?::integer),?::uuid,?,?,now())",
    fx.tenant, fx.fac, id, patient, point, patient, finished == null ? "WAITING" : "COMPLETED", queued, finished, finished == null ? null : tech.toString(), finished, returnOf == null ? null : returnOf.toString(), tech, tech);
  }
  return id;
 }
 /** V1388: a newborn is treated like its mother while she holds a bed; an older child of an admitted mother pays first. */
 @Test void anAdmittedPatientAndHerNewbornAreTreatedBeforePaying() throws Exception {
  ready();
  UUID mother = fx.patient(), baby = fx.patient(), older = fx.patient(), otherMother = fx.patient(), otherBaby = fx.patient();
  newborn(baby, mother, 1);
  newborn(older, mother, 24 * 400);
  newborn(otherBaby, otherMother, 1);
  assertFalse(later(baby, null), "nobody is admitted yet");
  UUID stay = bed(mother);
  assertTrue(later(mother, null));
  assertTrue(later(baby, null));
  assertFalse(later(older, null), "born long before this stay");
  assertFalse(later(otherBaby, null), "its own mother is not admitted");
  try (Connection c = admin()) { LabFixture.exec(c, "UPDATE bed_assignments SET released_at=now(),released_by=?,release_reason='ASSIGNED_IN_ERROR',release_command_id=? WHERE assignment_id=?", tech, UUID.randomUUID(), stay); }
  assertFalse(later(mother, null));
  assertFalse(later(baby, null), "the mother has left the bed");
 }
 /** V1388: 23:30 UTC is already the next day in Douala. An ordinary visit registered later that same hospital day does not end the emergency. */
 @Test void theDayThatEndsAnEmergencyIsTheDayOfTheHospital() throws Exception {
  ready();
  UUID patient = fx.patient();
  try (Connection c = admin()) {
   LabFixture.exec(c, "INSERT INTO m03_emergency_intakes(tenant_id,facility_id,command_id,patient_id,case_id,arrival_mode,request_fingerprint,registered_by,created_at) VALUES(?,?,?,?,?,'WALK_IN',?,?,timestamptz '2026-12-01 23:30:00+00')", fx.tenant, fx.fac, UUID.randomUUID(), patient, UUID.randomUUID(), new byte[32], tech);
  }
  arrival(patient, "NEW_PROBLEM", "SEND_TO_CASHIER", 0);
  try (Connection c = admin()) { LabFixture.exec(c, "UPDATE consultation_arrivals SET service_day=date '2026-12-02',recorded_at=timestamptz '2026-12-02 08:00:00+00' WHERE patient_id=?", patient); }
  assertTrue(inEmergency(patient, "Africa/Douala"));
  assertFalse(inEmergency(patient, "UTC"), "the same rows on the UTC day");
 }
 private boolean inEmergency(UUID patient, String zone) throws Exception {
  try (Connection c = admin()) {
   c.setAutoCommit(false);
   try (PreparedStatement z = c.prepareStatement("SELECT set_config('medicuria.zone',?,true)")) { z.setString(1, zone); z.execute(); }
   try (PreparedStatement s = c.prepareStatement("SELECT patient_in_emergency(?,?,?,timestamptz '2026-12-02 09:00:00+00')")) {
    s.setObject(1, fx.tenant); s.setObject(2, fx.fac); s.setObject(3, patient);
    try (ResultSet r = s.executeQuery()) { r.next(); return r.getBoolean(1); }
   } finally { c.rollback(); }
  }
 }
 private UUID triageCase(UUID patient) throws Exception {
  UUID kase = UUID.randomUUID();
  try (Connection c = admin()) { LabFixture.exec(c, "INSERT INTO medicuria_triage_secure_cases_quarantine(tenant_id,facility_id,patient_id,case_id,revision,encryption_key_id,encrypted_snapshot,state_digest,updated_at) VALUES(?,?,?,?,1,'synthetic',?,repeat('0',64),now())", fx.tenant, fx.fac, patient, kase, new byte[64]); }
  return kase;
 }
 private void mark(UUID patient, UUID kase, int revision, boolean emergency) throws Exception {
  try (Connection c = admin()) { LabFixture.exec(c, "INSERT INTO triage_emergency_changes(tenant_id,facility_id,patient_id,case_id,revision,emergency) VALUES(?,?,?,?,?,?)", fx.tenant, fx.fac, patient, kase, revision, emergency); }
 }
 private void queued(UUID patient, boolean emergency) throws Exception {
  UUID point = UUID.randomUUID();
  try (Connection c = admin()) {
   LabFixture.exec(c, "INSERT INTO consultation_points(tenant_id,facility_id,point_id,command_id,code,name_en,name_fr,qr_token,created_by,created_at,updated_by,updated_at) VALUES(?,?,?,gen_random_uuid(),?,'Synthetic','Synthetic',substr(md5(random()::text)||md5(random()::text),1,43),?,now(),?,now())", fx.tenant, fx.fac, point, "P" + point.toString().substring(0, 8).toUpperCase(java.util.Locale.ROOT), tech, tech);
   LabFixture.exec(c, "INSERT INTO consultation_queue_entries(tenant_id,facility_id,entry_id,patient_id,point_id,source,emergency,queued_at,created_by,updated_by,updated_at) VALUES(?,?,?,?,?,'TRIAGE',?,now(),?,?,now())", fx.tenant, fx.fac, UUID.randomUUID(), patient, point, emergency, tech, tech);
  }
 }
 private void newborn(UUID baby, UUID mother, int hoursAgo) throws Exception {
  try (Connection c = admin()) { LabFixture.exec(c, "INSERT INTO patient_provisional_reasons(tenant_id,facility_id,patient_id,reason,mother_patient_id,recorded_by,recorded_at) VALUES(?,?,?,'NEWBORN',?,?,now()-make_interval(hours=>?))", fx.tenant, fx.fac, baby, mother, tech, hoursAgo); }
 }
 private UUID bed(UUID patient) throws Exception {
  UUID ward = UUID.randomUUID(), bed = UUID.randomUUID(), stay = UUID.randomUUID();
  try (Connection c = admin()) {
   LabFixture.exec(c, "INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,created_at) VALUES(?,?,?,?,'Synthetic ward','ACTIVE',now())", fx.tenant, fx.fac, ward, "W" + ward.toString().substring(0, 8).toUpperCase(java.util.Locale.ROOT));
   LabFixture.exec(c, "INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,created_at) VALUES(?,?,?,?,'B1','IN_SERVICE',now())", fx.tenant, fx.fac, bed, ward);
   LabFixture.exec(c, "INSERT INTO bed_assignments(tenant_id,facility_id,assignment_id,command_id,bed_id,encounter_id,patient_id,assigned_at,assigned_by) VALUES(?,?,?,gen_random_uuid(),?,gen_random_uuid(),?,now()-interval '1 hour',?)", fx.tenant, fx.fac, stay, bed, patient, tech);
  }
  return stay;
 }
 private boolean later(UUID patient, Integer orderedHoursAgo) throws Exception {
  return "true".equals(scalar("SELECT patient_pays_later(?,?,?,now()-make_interval(hours=>?::integer))::text", fx.tenant, fx.fac, patient, orderedHoursAgo));
 }
 private void arrival(UUID patient, String visitType, String intent, int hoursAgo) throws Exception {
  try (Connection c = admin()) {
   UUID point = UUID.randomUUID();
   LabFixture.exec(c, "INSERT INTO consultation_points(tenant_id,facility_id,point_id,command_id,code,name_en,name_fr,qr_token,created_by,created_at,updated_by,updated_at) VALUES(?,?,?,gen_random_uuid(),?,'Synthetic','Synthetic',substr(md5(random()::text)||md5(random()::text),1,43),?,now(),?,now())", fx.tenant, fx.fac, point, "P" + point.toString().substring(0, 8).toUpperCase(java.util.Locale.ROOT), tech, tech);
   LabFixture.exec(c, "INSERT INTO consultation_arrivals(tenant_id,facility_id,arrival_id,command_id,point_id,service_day,queue_number,channel,patient_id,state,visit_type,payment_intent,recorded_by,recorded_at,updated_by,updated_at) VALUES(?,?,?,?,?,(now()-make_interval(hours=>?))::date,(SELECT COALESCE(max(queue_number),0)+1 FROM consultation_arrivals WHERE facility_id=?),'GATE',?,'REGISTERED',?,?,?,now()-make_interval(hours=>?),?,now())",
     fx.tenant, fx.fac, UUID.randomUUID(), UUID.randomUUID(), point, hoursAgo, fx.fac, patient, visitType, intent, tech, hoursAgo, tech);
  }
 }
 private void outcome(UUID kase, UUID patient, String code, int hoursAgo) throws Exception {
  try (Connection c = admin()) { LabFixture.exec(c, "INSERT INTO emergency_case_events(tenant_id,facility_id,event_id,command_id,case_id,patient_id,kind,code,content_digest,recorded_by,recorded_at) VALUES(?,?,?,?,?,?,'OUTCOME',?,repeat('0',64),?,now()-make_interval(hours=>?))", fx.tenant, fx.fac, UUID.randomUUID(), UUID.randomUUID(), kase, patient, code, tech, hoursAgo); }
 }
 private String[] awaiting(String priority) throws Exception {
  var ca = fx.ctx(clinician);
  UUID order = orders(clinician).createOrder(ca, UUID.randomUUID(), new LabOrderService.NewOrder(fx.patient(), UUID.randomUUID(), priority, List.of("SYN-T1"), null, null), Instant.now()).id();
  orders(tech).accept(fx.ctx(tech), UUID.randomUUID(), order, Instant.now());
  String[] sp = specimenOf(order);
  return new String[]{sp[0], sp[1], order.toString()};
 }
 private static void take(LabOrderService svc, TrustedAccessContext a, String[] sample, String reason) {
  svc.collect(a, UUID.randomUUID(), UUID.fromString(sample[0]), new LabOrderService.Collection(List.of("NAME", "BIRTH_DATE"), sample[1], "SYN-CONTAINER", Instant.now()), null, reason, Instant.now());
 }
 private static String ground(String[] sample) throws Exception {
  return scalar("SELECT basis FROM service_payment_checks WHERE service='LAB_TEST' AND subject_id=?", UUID.fromString(sample[2]));
 }

 /** R1399: the runtime role may move the machine's row. Before, a failed control was kept but the machine stayed in use. */
 @Test void aFailedControlBlocksTheMachineUntilAControlPassesAndAFaultIsKeptApart() throws Exception {
  ready();
  setUpTest("SYN-T1");
  var ta = fx.ctx(tech);
  var machines = new LabEquipmentService(fx.kernel(ta));
  var qc = new LabQcService(fx.kernel(ta));
  UUID machine = machines.register(ta, UUID.randomUUID(), "SYN-M1", "Synthetic analyser", null, null, Instant.now()).id();
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  java.util.function.Supplier<String> use = () -> refusal(() -> results(tech).enter(ta, UUID.randomUUID(), r.specimen(),
    new LabResultService.Entry("SYN-T1", "SYN-A1", "QUANTITY", "5", "SYN-U", null, Instant.now().minusSeconds(1), "SYN-M1"), Instant.now()));
  qc.record(ta, UUID.randomUUID(), control("FAILED"), Instant.now());
  assertEquals("OUT_OF_SERVICE|true", machine(machine));
  assertEquals("qc_failed", use.get(), "stop on failed control has an effect");
  machines.returnToService(ta, UUID.randomUUID(), machine, null, Instant.now());
  assertEquals("OUT_OF_SERVICE|true", machine(machine), "a failed control is cleared by a passing control only");
  machines.fault(ta, UUID.randomUUID(), machine, false, "synthetic fault", Instant.now());
  qc.record(ta, UUID.randomUUID(), control("PASSED"), Instant.now());
  assertEquals("OUT_OF_SERVICE|false", machine(machine), "the reported fault still holds the machine");
  assertEquals("analyzer_out_of_service", use.get());
  machines.returnToService(ta, UUID.randomUUID(), machine, null, Instant.now());
  assertEquals("ONLINE|false", machine(machine));
  machines.serviceDone(ta, UUID.randomUUID(), machine, null, "2030-01-01", Instant.now());
  assertEquals("2030-01-01", scalar("SELECT next_service_on::text FROM lab_analyzers WHERE analyzer_id=?", machine));
  assertEquals("NO_REFUSAL", use.get());
  // Another hospital neither sees nor blocks this machine; the same code there is simply not registered.
  var there = fx.ctx(fx.fac2, tech);
  assertEquals("not_found", refusal(() -> new LabEquipmentService(fx.kernel(there)).fault(there, UUID.randomUUID(), machine, false, null, Instant.now())));
  new LabQcService(fx.kernel(there)).record(there, UUID.randomUUID(), control("FAILED"), Instant.now());
  assertEquals("ONLINE|false", machine(machine));
 }
 /** A machine that cannot be blocked refuses the failed control, instead of keeping it while the machine stays in use. */
 @Test void aFailedControlThatCannotBlockTheMachineIsRefused() throws Exception {
  ready();
  var ta = fx.ctx(tech);
  UUID machine = new LabEquipmentService(fx.kernel(ta)).register(ta, UUID.randomUUID(), "SYN-M2", "Synthetic analyser", null, null, Instant.now()).id();
  // A restrictive policy for this one hospital hides the row from UPDATE only, as the missing policy did.
  String name = "syn_no_update_" + fx.fac.toString().replace("-", "");
  try (Connection c = admin()) { LabFixture.exec(c, "CREATE POLICY " + name + " ON lab_analyzers AS RESTRICTIVE FOR UPDATE TO medicuria_clinical_runtime USING (facility_id <> '" + fx.fac + "'::uuid)"); }
  try {
   UUID command = UUID.randomUUID();
   var run = new LabQcService.Run("SYN-M2", "L1", null, null, null, null, null, "FAILED", Instant.now().minusSeconds(1), null);
   assertEquals("unavailable", refusal(() -> new LabQcService(fx.kernel(ta)).record(ta, command, run, Instant.now())));
   assertEquals(0L, count("SELECT count(*) FROM lab_qc_runs WHERE command_id=?", command), "nothing half recorded");
  } finally {
   try (Connection c = admin()) { LabFixture.exec(c, "DROP POLICY " + name + " ON lab_analyzers"); }
  }
  assertEquals("ONLINE|false", machine(machine));
 }
 // ------------------------------------------------------------------ V1643: a value typed by hand after a failed control
 private LabSettingsService.Changed settingsChange(UUID who, boolean qcStop, String manualQc) {
  var a = fx.ctx(who);
  var s = new LabSettingsService(fx.kernel(a));
  return s.change(a, UUID.randomUUID(), 60, qcStop, null, null, LabSettingsService.Department.UNCHANGED, null, null, LabSettingsService.OnePerson.UNCHANGED, new LabSettingsService.ResultSafety(null, null, manualQc), "HOSPITAL_POLICY",
   (Integer) s.view(a).get("version"), Instant.now());
 }
 private static LabResultService.Entry typed(String analyte, String reason) {
  return new LabResultService.Entry("SYN-T1", analyte, "QUANTITY", "5.0", "SYN-U", null, Instant.now().minusSeconds(1), null, null, reason);
 }
 private static final String COPY_AS_A2 = "INSERT INTO lab_results (tenant_id,facility_id,result_id,command_id,order_id,specimen_id,patient_id,test_code,analyte_code,value_kind,value_numeric,unit,observed_at,source,payload_digest,status,entered_by,entered_at,critical_alert_at_entry,manual_qc_reason) "
  + "SELECT tenant_id,facility_id,?,?,order_id,specimen_id,patient_id,test_code,'SYN-A2',value_kind,value_numeric,unit,observed_at,source,payload_digest,'ENTERED',entered_by,entered_at,critical_alert_at_entry,NULLIF(?::text,'') FROM lab_results WHERE result_id=?";
 /** lab.manualEntryWhenQcFailed: by default a written reason and another person; ALLOWED by two people; REFUSED refuses. The database stamps and checks the same. */
 @Test void aValueTypedByHandAfterAFailedControlFollowsTheHospitalsChoice() throws Exception {
  ready();
  // Two measurements, so that the same row can be tried a second time under the other one.
  fx.configure(maker, checker, "TEST", LabFixture.test("SYN-T1", "SYN-SPECIMEN", List.of("SYN-A1", "SYN-A2")));
  var ta = fx.ctx(tech);
  var va = fx.ctx(verifier);
  new LabEquipmentService(fx.kernel(ta)).register(ta, UUID.randomUUID(), "SYN-M1", "Synthetic analyser", null, null, Instant.now());
  // The analyser runs SYN-T1: a result of that test was entered on it while its control was good. The analyser is kept on the row.
  var before = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID onMachine = results(tech).enter(ta, UUID.randomUUID(), before.specimen(), new LabResultService.Entry("SYN-T1", "SYN-A1", "QUANTITY", "5", "SYN-U", null, Instant.now().minusSeconds(1), "SYN-M1"), Instant.now()).id();
  assertEquals("SYN-M1", scalar("SELECT analyzer_code FROM lab_results WHERE result_id=?", onMachine));
  // No failed control: a typed value carries no rule, and a reason sent with it is not kept.
  var calm = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID free = results(verifier).enter(va, UUID.randomUUID(), calm.specimen(), typed("SYN-A1", "synthetic reason not needed"), Instant.now()).id();
  assertEquals("none", scalar("SELECT coalesce(manual_qc_setting, manual_qc_reason, 'none') FROM lab_results WHERE result_id=?", free));
  assertEquals("REASON_AND_SECOND_PERSON", new LabSettingsService(fx.kernel(va)).view(va).get("manualEntryWhenQcFailed"));

  new LabQcService(fx.kernel(ta)).record(ta, UUID.randomUUID(), control("FAILED"), Instant.now());
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  assertEquals("manual_entry_reason_required", refusal(() -> enter(verifier, r, "SYN-A1", "5.0", "SYN-U")));
  assertEquals("manual_entry_reason_required", refusal(() -> results(verifier).enter(va, UUID.randomUUID(), r.specimen(), typed("SYN-A1", "  x "), Instant.now())), "two letters are no reason");
  UUID res = results(verifier).enter(va, UUID.randomUUID(), r.specimen(), typed("SYN-A1", "  read on the bench method  "), Instant.now()).id();
  assertEquals("SYN-M1|REASON_AND_SECOND_PERSON|read on the bench method", scalar("SELECT manual_qc_analyzer_code||'|'||manual_qc_setting||'|'||manual_qc_reason FROM lab_results WHERE result_id=?", res));
  String read = results(clinician).forOrder(fx.ctx(clinician), r.order()).toString();
  assertTrue(read.contains("manualQcReason=read on the bench method") && read.contains("manualQcRule=REASON_AND_SECOND_PERSON") && read.contains("manualQcAnalyzerCode=SYN-M1"), read);
  // The database on its own: the same row without its reason is refused by the check that reads the stamped rule.
  String noReason = attempt(va, COPY_AS_A2, UUID.randomUUID(), UUID.randomUUID(), "", res);
  assertTrue(noReason.startsWith("23514") && noReason.contains("lab_results_manual_qc_reason"), noReason);
  // Another person validates, also where the hospital lets one person validate their own entry.
  resultSafety(true, null);
  assertTrue(results(clinician).forOrder(fx.ctx(clinician), r.order()).toString().contains("ownValidationAllowed=false"), "not offered to the person who typed it");
  assertEquals("separation_of_duties", refusal(() -> verify(verifier, res)));
  verify(verifier2, res);
  assertEquals("VERIFIED", scalar("SELECT status FROM lab_results WHERE result_id=?", res));
  assertTrue(attempt(va, "UPDATE lab_results SET manual_qc_reason='another reason' WHERE result_id=?", res).length() > 2, "the reason never changes");
  assertEquals("read on the bench method", scalar("SELECT manual_qc_reason FROM lab_results WHERE result_id=?", res));

  // REFUSED: between the two strict choices no check is taken away, one person changes it.
  assertFalse(settingsChange(maker, true, "REFUSED").waiting());
  var r2 = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  assertEquals("manual_entry_qc_refused", refusal(() -> results(verifier).enter(va, UUID.randomUUID(), r2.specimen(), typed("SYN-A1", "synthetic reason"), Instant.now())));
  String refused = attempt(va, COPY_AS_A2, UUID.randomUUID(), UUID.randomUUID(), "synthetic reason", res);
  assertTrue(refused.startsWith("23514") && refused.contains("manual_entry_qc_refused"), refused);
  assertEquals("invalid_settings", refusal(() -> settingsChange(maker, true, "SOMETIMES")));

  // ALLOWED takes the check away: two people, in the service and in the database.
  assertTrue(settingsChange(maker, true, "ALLOWED").waiting());
  assertEquals("REFUSED", new LabSettingsService(fx.kernel(va)).view(va).get("manualEntryWhenQcFailed"));
  assertFalse(settingsChange(checker, true, "ALLOWED").waiting());
  UUID typedFreely = enter(verifier, r2, "SYN-A1", "5.0", "SYN-U");
  assertEquals("SYN-M1|ALLOWED|none", scalar("SELECT manual_qc_analyzer_code||'|'||manual_qc_setting||'|'||coalesce(manual_qc_reason,'none') FROM lab_results WHERE result_id=?", typedFreely));
  verify(verifier, typedFreely); // lab.ownResultValidationAllowed is on since above: ALLOWED asks for nothing more
  // A control that passes again ends it.
  assertFalse(settingsChange(maker, true, "REASON_AND_SECOND_PERSON").waiting(), "adding the check takes one person");
  new LabQcService(fx.kernel(ta)).record(ta, UUID.randomUUID(), control("PASSED"), Instant.now());
  UUID after = enter(verifier, fx.receivedSpecimen(clinician, tech, "SYN-T1"), "SYN-A1", "5.0", "SYN-U");
  assertEquals("none", scalar("SELECT coalesce(manual_qc_setting,'none') FROM lab_results WHERE result_id=?", after));
 }
 // ------------------------------------------------------------------ V1644: the jobs that may validate
 private static final String SCIENTIST = "JOB_LABORATORY_SCIENTIST", DOCTOR = "JOB_MEDICAL_DIRECTOR";
 /** A person with these jobs; without named rights every right of the laboratory. */
 private TrustedAccessContext holding(UUID who, Set<String> jobs, String... caps) {
  var a = fx.ctx(who, caps);
  return new TrustedAccessContext(a.tenantId(), a.facilityId(), a.actorId(), a.capabilities(), a.permittedPatientIds(), jobs);
 }
 private LabSettingsService.Changed pick(TrustedAccessContext a, List<String> jobs) {
  var s = new LabSettingsService(fx.kernel(a));
  return s.change(a, UUID.randomUUID(), 60, true, null, null, LabSettingsService.Department.UNCHANGED, null, null, LabSettingsService.OnePerson.UNCHANGED, LabSettingsService.ResultSafety.UNCHANGED, jobs, "HOSPITAL_POLICY",
   (Integer) s.view(a).get("version"), Instant.now());
 }
 private String verifyAs(TrustedAccessContext a, UUID result) {
  return refusal(() -> new LabResultService(fx.kernel(a)).verify(a, UUID.randomUUID(), result, "VERIFIED", null, Instant.now()));
 }
 private String releaseAs(TrustedAccessContext a, UUID order) {
  return refusal(() -> new LabReportService(fx.kernel(a)).release(a, UUID.randomUUID(), order, null, Instant.now()));
 }
 private static final String VERIFY_SQL = "INSERT INTO lab_result_verifications(tenant_id,facility_id,verification_id,command_id,result_id,decision,verifier_id,verified_at,as_supervisor,validator_job) VALUES (?,?,?,?,?,'VERIFIED',?,now(),true,?)";
 /** lab.validatorJobs: nobody picked is the rule of before; a list lets its holders validate and release, without lab:verify, and nobody else. */
 @Test void theJobsTheHospitalPicksValidateAndReleaseAndNobodyElse() throws Exception {
  ready();
  setUpTest("SYN-T1");
  UUID physician = UUID.randomUUID();
  fx.qualifyVerifier(fx.fac, physician);
  var doctor = holding(physician, Set.of(DOCTOR), "lab:read"); // no lab:verify, no lab:release
  // The default: by rights, and a job alone opens nothing.
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID first = enter(tech, r, "SYN-A1", "5.0", "SYN-U");
  assertEquals(List.of(), new LabSettingsService(fx.kernel(doctor)).view(doctor).get("validatorJobs"));
  assertEquals("permission_denied", verifyAs(doctor, first));
  verify(verifier, first);
  assertEquals("NO_REFUSAL", releaseAs(fx.ctx(verifier), r.order()));
  assertEquals("none|none", scalar("SELECT coalesce(validator_job,'none')||'|'||coalesce(validator_jobs_in_force::text,'none') FROM lab_result_verifications WHERE result_id=?", first));

  assertFalse(pick(fx.ctx(maker), List.of(DOCTOR)).waiting(), "one person picks, the rules for the validator stay");
  var seen = new LabSettingsService(fx.kernel(doctor)).view(doctor);
  assertEquals(List.of(DOCTOR), seen.get("validatorJobs"));
  assertEquals(List.of(true, true), List.of(seen.get("readerMayRelease"), seen.get("readerIsPickedValidator")));
  var r2 = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID second = enter(tech, r2, "SYN-A1", "5.0", "SYN-U");
  // Not picked: refused with every right, with another job, and by the database on its own, whatever job the row claims.
  assertEquals("validator_job_required", verifyAs(fx.ctx(verifier), second));
  assertEquals("validator_job_required", verifyAs(holding(verifier, Set.of(SCIENTIST)), second));
  assertEquals("permission_denied", verifyAs(holding(physician, Set.of(SCIENTIST), "lab:read"), second));
  for (String claimed : new String[]{null, SCIENTIST}) {
   String direct = attempt(fx.ctx(verifier), VERIFY_SQL, fx.tenant, fx.fac, UUID.randomUUID(), UUID.randomUUID(), second, verifier, claimed);
   assertTrue(direct.startsWith("23514") && direct.contains("validator_job_required"), direct);
  }
  // Picked: validates and releases, and gains nothing else.
  assertEquals("permission_denied", refusal(() -> new LabResultService(fx.kernel(doctor)).enter(doctor, UUID.randomUUID(), r2.specimen(), quantity("SYN-T1", "SYN-A1", "5", "SYN-U"), Instant.now())));
  assertEquals("permission_denied", verifyAs(holding(physician, Set.of(DOCTOR), "patient:read"), second), "without the right to read the laboratory (a switched-off module) the job opens nothing");
  assertEquals("NO_REFUSAL", verifyAs(doctor, second));
  assertEquals("validator_job_required", releaseAs(fx.ctx(verifier), r2.order()));
  assertEquals("NO_REFUSAL", releaseAs(doctor, r2.order()));
  assertEquals(DOCTOR + "|{" + DOCTOR + "}", scalar("SELECT validator_job||'|'||validator_jobs_in_force::text FROM lab_result_verifications WHERE result_id=?", second));
  assertEquals(DOCTOR, scalar("SELECT validator_job FROM lab_reports WHERE order_id=?", r2.order()));
  // The qualification stays: a picked job without it does not validate.
  var r3 = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID third = enter(tech, r3, "SYN-A1", "5.0", "SYN-U");
  assertEquals("verifier_not_qualified", verifyAs(holding(unqualified, Set.of(DOCTOR), "lab:read"), third));
  // The list takes the place of lab.resultReleaseRoles, and an empty list gives the old rule back.
  // Whoever would validate again through it cannot empty the list: that is letting oneself in. Somebody without the right to validate can.
  assertEquals("self_grant_refused", refusal(() -> pick(fx.ctx(maker), List.of())));
  assertFalse(pick(fx.ctx(maker, "lab:config_propose", "lab:read"), List.of()).waiting());
  assertEquals("permission_denied", verifyAs(doctor, third));
  verify(verifier, third);
 }
 /** A picked job never validates its own entry unless the hospital allows it, and never a value typed after a failed control. */
 @Test void aPickedJobKeepsTheSecondPerson() throws Exception {
  ready();
  setUpTest("SYN-T1");
  pick(fx.ctx(maker), List.of(SCIENTIST));
  var own = holding(verifier, Set.of(SCIENTIST));
  UUID mine = enter(verifier, fx.receivedSpecimen(clinician, tech, "SYN-T1"), "SYN-A1", "5.0", "SYN-U");
  assertEquals("separation_of_duties", verifyAs(own, mine));
  resultSafety(true, null);
  assertEquals("NO_REFUSAL", verifyAs(own, mine), "lab.ownResultValidationAllowed");
  var ta = fx.ctx(tech);
  new LabEquipmentService(fx.kernel(ta)).register(ta, UUID.randomUUID(), "SYN-M1", "Synthetic analyser", null, null, Instant.now());
  new LabQcService(fx.kernel(ta)).record(ta, UUID.randomUUID(), control("FAILED"), Instant.now());
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  UUID typed = results(verifier).enter(fx.ctx(verifier), UUID.randomUUID(), r.specimen(), typed("SYN-A1", "synthetic reason"), Instant.now()).id();
  assertEquals("separation_of_duties", verifyAs(own, typed), "the rule after a failed control stands above it");
  assertEquals("NO_REFUSAL", verifyAs(holding(verifier2, Set.of(SCIENTIST)), typed));
 }
 /** The setting itself: a strict list, versioned, kept when not sent, and nobody lets themselves in. */
 @Test void theJobsThatValidateAreChangedWithAVersionAndNeverForOneself() throws Exception {
  ready();
  var outsider = holding(maker, Set.of("JOB_IT_ADMINISTRATOR"), "lab:config_propose", "lab:read");
  assertEquals("self_grant_refused", refusal(() -> pick(outsider, List.of("JOB_IT_ADMINISTRATOR", SCIENTIST))));
  for (List<String> bad : List.of(List.of("lower_case"), List.of(SCIENTIST, SCIENTIST), List.of("JOB_A B")))
   assertEquals("invalid_settings", refusal(() -> pick(outsider, bad)), bad.toString());
  pick(outsider, List.of(SCIENTIST, DOCTOR));
  assertEquals("false|{}", scalar("SELECT validator_changer_could::text||'|'||validator_changer_jobs::text FROM lab_settings_versions WHERE facility_id=? ORDER BY version DESC LIMIT 1", fx.fac));
  // Another change of the same form keeps the list.
  settingsChange(checker, true, "REFUSED");
  assertEquals(List.of(SCIENTIST, DOCTOR).stream().sorted().toList(), new LabSettingsService(fx.kernel(outsider)).view(outsider).get("validatorJobs"));
  // The same command again changes nothing; on an old version it is refused.
  var s = new LabSettingsService(fx.kernel(outsider));
  assertEquals("stale_version", refusal(() -> s.change(outsider, UUID.randomUUID(), 60, true, null, null, LabSettingsService.Department.UNCHANGED, null, null, LabSettingsService.OnePerson.UNCHANGED, LabSettingsService.ResultSafety.UNCHANGED, List.of(), "HOSPITAL_POLICY", 1, Instant.now())));
  // The database on its own refuses a list that lets its author in, and a change that does not say so.
  String copy = "INSERT INTO lab_settings_versions (tenant_id,facility_id,settings_id,version,command_id,stat_turnaround_minutes,qc_stop_on_fail,reason_code,changed_by,changed_at,validator_jobs,validator_changer_jobs,validator_changer_could) "
   + "SELECT tenant_id,facility_id,gen_random_uuid(),version+1,?,stat_turnaround_minutes,qc_stop_on_fail,reason_code,'" + maker + "'::uuid,now(),ARRAY['JOB_IT_ADMINISTRATOR'],ARRAY['JOB_IT_ADMINISTRATOR'],?::boolean FROM lab_settings_versions ORDER BY version DESC LIMIT 1";
  String self = attempt(outsider, copy, UUID.randomUUID(), "false");
  assertTrue(self.startsWith("23514") && self.contains("lab_settings_versions_validator_self_grant"), self);
  assertTrue(attempt(outsider, copy, UUID.randomUUID(), null).startsWith("23514"));
 }
 /** Jobs nobody holds are not picked: the laboratory would have no validator. */
 @Test void aListOfJobsNobodyHoldsIsRefusedWhereThatCanBeKnown() throws Exception {
  ready();
  var a = fx.ctx(maker, "lab:config_propose", "lab:read"); // may not validate, so neither a list nor its removal lets them in
  var held = new java.util.concurrent.atomic.AtomicReference<Set<String>>(Set.of(SCIENTIST));
  LabSettingsService.JobHolders holders = (who, jobs) -> { if (held.get() == null) throw new IllegalStateException("identity database down"); return jobs.stream().anyMatch(held.get()::contains); };
  var s = new LabSettingsService(fx.kernel(a), holders);
  assertEquals(true, s.view(a).get("validatorJobHoldersChecked"));
  assertEquals(false, new LabSettingsService(fx.kernel(a)).view(a).get("validatorJobHoldersChecked"));
  java.util.function.Function<List<String>, String> save = jobs -> refusal(() -> s.change(a, UUID.randomUUID(), 60, true, null, null, LabSettingsService.Department.UNCHANGED, null, null,
   LabSettingsService.OnePerson.UNCHANGED, LabSettingsService.ResultSafety.UNCHANGED, jobs, "HOSPITAL_POLICY", ((Number) s.view(a).get("version")).intValue(), Instant.now()));
  assertEquals("validator_jobs_without_holder", save.apply(List.of(DOCTOR)));
  assertEquals(List.of(), s.view(a).get("validatorJobs"));
  assertEquals("NO_REFUSAL", save.apply(List.of(DOCTOR, SCIENTIST)), "one held job is enough");
  // Nothing readable: nothing saved. The same list, or no job at all, asks nobody.
  held.set(null);
  assertEquals("unavailable", save.apply(List.of(DOCTOR)));
  assertEquals("NO_REFUSAL", save.apply(List.of(DOCTOR, SCIENTIST)));
  assertEquals("NO_REFUSAL", save.apply(List.of()));
 }
 /** Attaching the answer of an outside laboratory is a validation too. */
 @Test void aPickedJobAttachesAnOutsideResultAndAnUnpickedOneDoesNot() throws Exception {
  ready();
  setUpTest("SYN-T1");
  pick(fx.ctx(maker), List.of(DOCTOR));
  var ma = fx.ctx(maker);
  var ca = fx.ctx(checker);
  UUID lab = new LabSendoutService(fx.kernel(ma)).proposeLab(ma, UUID.randomUUID(), "Synthetic outside laboratory", "Synthetic tests", null, Instant.now()).id();
  new LabSendoutService(fx.kernel(ca)).approveLab(ca, UUID.randomUUID(), lab, Instant.now());
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  var ta = fx.ctx(tech);
  var bench = new LabSendoutService(fx.kernel(ta));
  String due = java.time.LocalDate.now().plusDays(3).toString();
  UUID sent = bench.create(ta, UUID.randomUUID(), r.order(), "SYN-T1", lab, "NOT_DONE_ON_SITE", due, null, Instant.now()).id();
  bench.dispatch(ta, UUID.randomUUID(), sent, "Synthetic courier", "ROOM", 1, Instant.now());
  bench.recordResult(ta, UUID.randomUUID(), sent, "5.0 SYN-U", "SYN-REPORT-1", Instant.now());
  var va = fx.ctx(verifier);
  assertEquals("validator_job_required", refusal(() -> new LabSendoutService(fx.kernel(va)).review(va, UUID.randomUUID(), sent, true, null, Instant.now())));
  var doctor = holding(UUID.randomUUID(), Set.of(DOCTOR), "lab:read");
  assertEquals("NO_REFUSAL", refusal(() -> new LabSendoutService(fx.kernel(doctor)).review(doctor, UUID.randomUUID(), sent, true, null, Instant.now())));
  assertEquals(DOCTOR, scalar("SELECT validator_job FROM lab_sendout_events WHERE sendout_id=? AND event_kind='REVIEWED'", sent));
 }
 /** V1695: who typed the outside answer does not attach it, unless the hospital lets one person validate their own results. */
 @Test void anOutsideResultIsAttachedByAnotherPerson() throws Exception {
  ready();
  setUpTest("SYN-T1");
  var ma = fx.ctx(maker);
  var ca = fx.ctx(checker);
  UUID lab = new LabSendoutService(fx.kernel(ma)).proposeLab(ma, UUID.randomUUID(), "Synthetic outside laboratory", "Synthetic tests", null, Instant.now()).id();
  new LabSendoutService(fx.kernel(ca)).approveLab(ca, UUID.randomUUID(), lab, Instant.now());
  var ta = fx.ctx(tech);
  var bench = new LabSendoutService(fx.kernel(ta));
  List<UUID> out = new ArrayList<>();
  for (int i = 0; i < 2; i++) {
   UUID sent = bench.create(ta, UUID.randomUUID(), fx.receivedSpecimen(clinician, tech, "SYN-T1").order(), "SYN-T1", lab, "NOT_DONE_ON_SITE", java.time.LocalDate.now().plusDays(3).toString(), null, Instant.now()).id();
   bench.dispatch(ta, UUID.randomUUID(), sent, "Synthetic courier", "ROOM", 1, Instant.now());
   bench.recordResult(ta, UUID.randomUUID(), sent, "5.0 SYN-U", "SYN-REPORT-" + i, Instant.now());
   out.add(sent);
  }
  assertEquals("separation_of_duties", refusal(() -> bench.review(ta, UUID.randomUUID(), out.get(0), true, null, Instant.now())));
  assertTrue(attempt(ta, "INSERT INTO lab_sendout_events (tenant_id,facility_id,event_id,command_id,sendout_id,event_kind,report_matches,performed_by,performed_at) SELECT tenant_id,facility_id,gen_random_uuid(),gen_random_uuid(),sendout_id,'REVIEWED',true,performed_by,now() "
   + "FROM lab_sendout_events WHERE sendout_id=? AND event_kind='RESULT_RECEIVED'", out.get(0)).startsWith("23514"));
  var va = fx.ctx(verifier);
  assertEquals("NO_REFUSAL", refusal(() -> new LabSendoutService(fx.kernel(va)).review(va, UUID.randomUUID(), out.get(0), true, null, Instant.now())));
  // An answer sent back may be sent back by the person who typed it.
  assertEquals("NO_REFUSAL", refusal(() -> bench.returnAnswer(ta, UUID.randomUUID(), out.get(1), "Synthetic other patient", Instant.now())));
 }
 /** The setting lab.qcStopOnFail lifts the stop of the failed control only: an analyser also reported unusable stays refused. */
 @Test void withTheControlStopOffAnAnalyserReportedUnusableIsStillRefused() throws Exception {
  ready();
  setUpTest("SYN-T1");
  var ta = fx.ctx(tech);
  var machines = new LabEquipmentService(fx.kernel(ta));
  UUID machine = machines.register(ta, UUID.randomUUID(), "SYN-M1", "Synthetic analyser", null, null, Instant.now()).id();
  var r = fx.receivedSpecimen(clinician, tech, "SYN-T1");
  java.util.function.Supplier<String> use = () -> refusal(() -> results(tech).enter(ta, UUID.randomUUID(), r.specimen(),
    new LabResultService.Entry("SYN-T1", "SYN-A1", "QUANTITY", "5", "SYN-U", null, Instant.now().minusSeconds(1), "SYN-M1"), Instant.now()));
  new LabQcService(fx.kernel(ta)).record(ta, UUID.randomUUID(), control("FAILED"), Instant.now());
  assertTrue(settingsChange(maker, false, null).waiting());
  assertFalse(settingsChange(checker, false, null).waiting());
  machines.fault(ta, UUID.randomUUID(), machine, false, "synthetic fault", Instant.now());
  assertEquals("OUT_OF_SERVICE|true", machine(machine));
  assertEquals("analyzer_out_of_service", use.get(), "the stop of the control is off, the fault is not");
  machines.returnToService(ta, UUID.randomUUID(), machine, null, Instant.now());
  assertEquals("NO_REFUSAL", use.get(), "with the fault repaired the hospital's choice lets the failed control pass");
 }
 /** V1691: one passing level does not put a machine back in use while another level fails; a level that is no longer used is retired with a reason. */
 @Test void anAnalyserReturnsOnlyWhenEveryControlLevelPasses() throws Exception {
  ready();
  var ta = fx.ctx(tech);
  var boss = fx.ctx(maker);
  var qc = new LabQcService(fx.kernel(ta));
  UUID machine = new LabEquipmentService(fx.kernel(ta)).register(ta, UUID.randomUUID(), "SYN-M1", "Synthetic analyser", null, null, Instant.now()).id();
  qc.record(ta, UUID.randomUUID(), control("FAILED"), Instant.now());
  qc.record(ta, UUID.randomUUID(), level("L2", "FAILED"), Instant.now());
  qc.record(ta, UUID.randomUUID(), control("PASSED"), Instant.now());
  assertEquals("OUT_OF_SERVICE|true", machine(machine), "level 2 still fails");
  assertEquals("L2", new LabEquipmentService(fx.kernel(ta)).list(ta).get(0).get("failedControlLevels"));
  // The database refuses the same whatever the application does.
  String forced = scalar("SELECT coalesce(lab_qc_failed_levels(tenant_id,facility_id,analyzer_code),'none') FROM lab_analyzers WHERE analyzer_id=?", machine);
  assertEquals("L2", forced);
  attempt(ta, "UPDATE lab_analyzers SET qc_failed=false, status='ONLINE', version=version+1 WHERE analyzer_id=?", machine);
  assertEquals("OUT_OF_SERVICE|true", machine(machine), "the machine stays stopped, and the passed control of a service of before is still recorded");
  qc.record(ta, UUID.randomUUID(), level("L2", "WARNING"), Instant.now());
  assertEquals("OUT_OF_SERVICE|true", machine(machine), "a warning repairs nothing");
  qc.record(ta, UUID.randomUUID(), level("L2", "PASSED"), Instant.now());
  assertEquals("ONLINE|false", machine(machine));

  // A level that is not used any more: with the supervisor's reason it holds the machine no longer, but a control must pass afterwards.
  qc.record(ta, UUID.randomUUID(), level("L3", "FAILED"), Instant.now());
  var bossQc = new LabQcService(fx.kernel(boss));
  assertEquals("invalid_qc", refusal(() -> bossQc.retireLevel(boss, UUID.randomUUID(), "SYN-M1", "L3", " ", Instant.now())));
  assertEquals("invalid_qc", refusal(() -> bossQc.retireLevel(boss, UUID.randomUUID(), "SYN-M1", "L9", "synthetic reason", Instant.now())));
  UUID command = UUID.randomUUID();
  assertFalse(bossQc.retireLevel(boss, command, "SYN-M1", "L3", "synthetic reason", Instant.now()).replayed());
  assertTrue(bossQc.retireLevel(boss, command, "SYN-M1", "L3", "synthetic reason", Instant.now()).replayed());
  assertEquals("OUT_OF_SERVICE|true", machine(machine), "retiring a level returns no machine by itself");
  String early = attempt(ta, "UPDATE lab_analyzers SET qc_failed=false, status='ONLINE', version=version+1 WHERE analyzer_id=?", machine);
  assertTrue(early.startsWith("23514") && early.contains("no control of this analyser passed"), early);
  qc.record(ta, UUID.randomUUID(), control("PASSED"), Instant.now());
  assertEquals("ONLINE|false", machine(machine));
  qc.record(ta, UUID.randomUUID(), level("L3", "FAILED"), Instant.now());
  assertEquals("OUT_OF_SERVICE|true", machine(machine), "a level that is run again counts again");
 }
 /** V1693: published limits are offered for the hospital's own tests, raise nothing until approved, and never touch a line the hospital filled itself. */
 @Test void standardCriticalLimitsWaitForAPerson() throws Exception {
  ready();
  var boss = fx.ctx(maker);
  for (String test : List.of("SYN-K", "SYN-NA")) fx.configure(maker, checker, "TEST", new LabConfigService.Proposal(test, null, null, null, "Synthetic " + test, "urn:synthetic:terminology", test, "SERUM", null, null, null, null, "SYNTHETIC-SOURCE-0001", List.of(test.substring(4))));
  fx.configure(maker, checker, "REFERENCE_INTERVAL", interval("SYN-K", "K", "3.5", "5.1"));
  fx.configure(maker, checker, "REFERENCE_INTERVAL", interval("SYN-NA", "NA", "135", "145"));
  fx.configure(maker, checker, "CRITICAL_LIMIT", interval("SYN-NA", "NA", "110", "170"));
  var limits = new LabStandardLimits(fx.kernel(boss));
  var offered = offered(limits, boss);
  assertEquals(3, offered.size(), "potassium for adults, infants and children; sodium has the hospital's own limit");
  assertTrue(offered.stream().allMatch(m -> "SYN-K".equals(m.get("testCode")) && "mmol/L".equals(m.get("unit"))));
  assertNull(critical("6.5", 12000), "a value that nobody confirmed raises nothing");
  var adult = offered.stream().filter(m -> m.get("ageToDays") == null).findFirst().orElseThrow();
  fx.configure(maker, checker, "CRITICAL_LIMIT", new LabConfigService.Proposal("SYN-K", "K", "mmol/L", null, null, null, null, null, (String) adult.get("lowerBound"), (String) adult.get("upperBound"), null, null,
   (String) adult.get("sourceRef"), null, null, null, null, null, null, null, (Integer) adult.get("ageFromDays"), null, (Boolean) adult.get("includesLower"), (Boolean) adult.get("includesUpper")));
  assertEquals("CRITICAL_HIGH", critical("6.5", 12000), "6.5 or more");
  assertEquals("CRITICAL_LOW", critical("2.5", 12000), "2.5 or less");
  assertNull(critical("6.4", 12000));
  assertEquals(2, offered(limits, boss).size(), "the two lines for children still wait");
  String edited = scalar("SELECT includes_upper::text FROM lab_config_versions WHERE config_kind='CRITICAL_LIMIT' AND test_code='SYN-K'");
  assertEquals("true", edited);
  assertTrue(attempt(boss, "UPDATE lab_config_versions SET includes_upper=false WHERE test_code=?", "SYN-K").matches("(23514|42501).*"));
  assertEquals("invalid_config", refusal(() -> new LabConfigService(fx.kernel(boss)).propose(boss, UUID.randomUUID(), "CRITICAL_LIMIT", new LabConfigService.Proposal("SYN-K", "K", "mmol/L", null, null, null, null, null, "2", null, null, null,
   "SYNTHETIC-SOURCE-0003", null, null, null, null, null, null, null, null, null, null, true), Instant.now())));
 }
 private static LabConfigService.Proposal interval(String test, String analyte, String low, String high) {
  return new LabConfigService.Proposal(test, analyte, "mmol/L", null, null, null, null, null, low, high, null, null, "SYNTHETIC-SOURCE-0002", null);
 }
 @SuppressWarnings("unchecked") private static List<Map<String, Object>> offered(LabStandardLimits limits, TrustedAccessContext a) { return (List<Map<String, Object>>) limits.offer(a).get("limits"); }
 /** The critical word for a potassium value at an age in days, or null. */
 private String critical(String value, int ageDays) throws Exception {
  var a = fx.ctx(tech);
  return fx.kernel(a).tx(c -> {
   String said = LabResultService.evaluate(c, new LabResultService.Entry("SYN-K", "K", "QUANTITY", value, "mmol/L", "SYN-METHOD", Instant.now()), null, ageDays).interpretation();
   return LabResultService.critical(said) ? said : null;
  });
 }
 private static LabQcService.Run level(String level, String outcome) {
  return new LabQcService.Run("SYN-M1", level, null, null, null, null, null, outcome, Instant.now().minusSeconds(1), null);
 }
 private static LabQcService.Run control(String outcome) {
  return new LabQcService.Run("SYN-M1", "L1", null, null, null, null, null, outcome, Instant.now().minusSeconds(1), null);
 }
 private static String machine(UUID id) throws Exception { return scalar("SELECT status||'|'||qc_failed::text FROM lab_analyzers WHERE analyzer_id=?", id); }
}
