package org.medicuria.laboratory;

import java.time.Clock;
import java.time.Duration;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** M11 (W5-01): the scheduled critical-result sweep acts as the configured service identity, per listed facility, with lab:critical_sweep only. No database. */
final class LabCriticalSweepWorkerTest {
 private final UUID tenant = UUID.randomUUID(), actor = UUID.randomUUID(), f1 = UUID.randomUUID(), f2 = UUID.randomUUID();
 private final LabModuleGate gate = new LabModuleGate(Map.<String, String>of()::get);

 @Test void eachRoundSweepsEveryListedFacilityAsTheServiceIdentity() {
  List<TrustedAccessContext> seen = new ArrayList<>();
  var w = new LabCriticalSweepWorker(tenant, actor, List.of(f1, f2), a -> {
   seen.add(a);
   if (a.facilityId().equals(f1)) throw new LabKernel.Refused("unavailable");
   return new LabKernel.Result(UUID.randomUUID(), false);
  });
  assertEquals(1, w.runOnce(), "a facility that fails does not stop the others");
  assertEquals(List.of(f1, f2), seen.stream().map(TrustedAccessContext::facilityId).toList());
  for (var a : seen) {
   assertEquals(actor, a.actorId());
   assertEquals(tenant, a.tenantId());
   assertEquals(Set.of("lab:critical_sweep"), a.capabilities());
   assertTrue(a.permittedPatientIds().isEmpty(), "the sweep reaches no patient record directly");
  }
 }

 @Test void withoutAServiceIdentityThereIsNoWorkerAndTheOperatorIsWarned() {
  List<String> warnings = new ArrayList<>();
  LabHttpHandler.ScopedConnections none = a -> { throw new AssertionError("not used while configuring"); };
  assertNull(LabCriticalSweepWorker.configured(Map.<String, String>of()::get, tenant, none, gate, Clock.systemUTC(), warnings));
  assertEquals(1, warnings.size(), "no setting at all: the manual-only state is reported");
  String sec = LabCriticalSweepWorker.SECONDS;
  assertNull(LabCriticalSweepWorker.configured(Map.of(LabCriticalSweepWorker.ACTOR, actor.toString(), sec, "60")::get, tenant, none, gate, Clock.systemUTC(), warnings));
  assertNull(LabCriticalSweepWorker.configured(Map.of(LabCriticalSweepWorker.ACTOR, "nobody", LabCriticalSweepWorker.FACILITIES, f1.toString(), sec, "60")::get, tenant, none, gate, Clock.systemUTC(), warnings));
  assertNull(LabCriticalSweepWorker.configured(Map.of(LabCriticalSweepWorker.ACTOR, actor.toString(), LabCriticalSweepWorker.FACILITIES, f1 + "," + f1, sec, "60")::get, tenant, none, gate, Clock.systemUTC(), warnings));
  // identity and facilities valid but no interval: no built-in default, the sweep stays manual and the operator is told
  assertNull(LabCriticalSweepWorker.configured(Map.of(LabCriticalSweepWorker.ACTOR, actor.toString(), LabCriticalSweepWorker.FACILITIES, f1.toString())::get, tenant, none, gate, Clock.systemUTC(), warnings));
  assertEquals(5, warnings.size());
  assertNotNull(LabCriticalSweepWorker.configured(Map.of(LabCriticalSweepWorker.ACTOR, actor.toString(), LabCriticalSweepWorker.FACILITIES, f1 + ", " + f2, sec, "60")::get, tenant, none, gate, Clock.systemUTC(), warnings));
 }

 /** A timer that still names the ordering doctor reaches the hospital's urgent-alert jobs; a role the laboratory chose is kept. */
 @Test void anOverdueAlertNeverEscalatesToTheDoctorWhoDidNotAnswer() {
  assertEquals("HOSPITAL_MANAGEMENT", LabNotificationRelay.escalationRole("ORDERING_CLINICIAN"));
  assertEquals("LAB_HEAD", LabNotificationRelay.escalationRole("LAB_HEAD"));
 }

 @Test void thePeriodDefaultsToOneMinute() {
  // No built-in default: unset, malformed or out-of-range is null (the sweep stays manual, with a warning).
  assertNull(LabCriticalSweepWorker.period(Map.<String, String>of()::get));
  assertEquals(Duration.ofSeconds(120), LabCriticalSweepWorker.period(Map.of(LabCriticalSweepWorker.SECONDS, "120")::get));
  assertNull(LabCriticalSweepWorker.period(Map.of(LabCriticalSweepWorker.SECONDS, "soon")::get));
  assertNull(LabCriticalSweepWorker.period(Map.of(LabCriticalSweepWorker.SECONDS, "5")::get));
  assertNull(LabCriticalSweepWorker.period(Map.of(LabCriticalSweepWorker.SECONDS, "3600")::get));
 }
 /** Independent review 2026-12-09 report 07: with the laboratory switched on, a missing sweep is a startup error in production, never a silent manual-only state. */
 @Test void anEnabledLaboratoryWithoutTheSweepRefusesToStart() {
  var on = new LabModuleGate(Map.of(LabModuleGate.ENABLED_ENV, "true", LabModuleGate.AUTHORIZATION_REF_ENV, "AUTH-REF-0001")::get);
  var e = assertThrows(IllegalStateException.class, () -> LabCriticalSweepWorker.requireForEnabledLaboratory(on, null));
  assertTrue(e.getMessage().contains(LabCriticalSweepWorker.ACTOR) && e.getMessage().contains(LabCriticalSweepWorker.FACILITIES) && e.getMessage().contains(LabCriticalSweepWorker.SECONDS), e.getMessage());
  var w = new LabCriticalSweepWorker(tenant, actor, List.of(f1), a -> null);
  assertDoesNotThrow(() -> LabCriticalSweepWorker.requireForEnabledLaboratory(on, w));
  assertDoesNotThrow(() -> LabCriticalSweepWorker.requireForEnabledLaboratory(gate, null), "laboratory off: nothing to escalate");
 }
}
