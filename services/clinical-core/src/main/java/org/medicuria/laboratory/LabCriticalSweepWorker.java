package org.medicuria.laboratory;

import java.time.Clock;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Function;
import org.medicuria.events.BackgroundTimers;
import org.medicuria.security.TrustedAccessContext;

/**
 * M11 scheduled overdue critical-result sweep (audit W5-01, hazard H05). Before this, escalation of an unacknowledged critical result happened only when a
 * person pressed the sweep button. The worker runs the SAME sweep as the button ({@link LabCriticalService#sweep}) on a fixed delay, as the approved M11 service
 * identity (MEDICURIA_M11_CRITICAL_SWEEP_ACTOR_ID) for the listed facilities (MEDICURIA_M11_CRITICAL_SWEEP_FACILITIES). The identity holds
 * lab:critical_sweep only; its id must be registered and approved in M33 as a service principal like any other. Each round is one audited command with
 * a fresh command id, so the last run is visible to staff (GET critical/sweep/last). The sweep only records escalation; it never closes a notification.
 * Without both settings the worker does not start and a warning is reported; in production an enabled laboratory then refuses to start
 * ({@link #requireForEnabledLaboratory}).
 */
public final class LabCriticalSweepWorker {
 static final String CAPABILITY = "lab:critical_sweep";
 public static final String ACTOR = "MEDICURIA_M11_CRITICAL_SWEEP_ACTOR_ID", FACILITIES = "MEDICURIA_M11_CRITICAL_SWEEP_FACILITIES", SECONDS = "MEDICURIA_M11_CRITICAL_SWEEP_SECONDS";
 private static final System.Logger LOG = System.getLogger(LabCriticalSweepWorker.class.getName());
 private final List<TrustedAccessContext> identities;
 private final Function<TrustedAccessContext, LabKernel.Result> sweep;
 /** Set when the loop starts; a single round run by a test has none. */
 private volatile Duration period;
 private volatile java.util.function.Consumer<TrustedAccessContext> also;
 /** Something more in each round that ran for a facility, after the sweep. Its failure is a warning and never stops the sweep. Call it before {@link #start}. */
 public LabCriticalSweepWorker alsoEachRound(java.util.function.Consumer<TrustedAccessContext> work) { this.also = Objects.requireNonNull(work); return this; }

 LabCriticalSweepWorker(UUID tenant, UUID actor, List<UUID> facilities, Function<TrustedAccessContext, LabKernel.Result> sweep) {
  if (facilities.isEmpty() || facilities.size() > 64 || new HashSet<>(facilities).size() != facilities.size()) throw new IllegalArgumentException("facilities");
  List<TrustedAccessContext> out = new ArrayList<>();
  for (UUID f : facilities) out.add(new TrustedAccessContext(tenant, f, actor, Set.of(CAPABILITY), Set.of()));
  identities = List.copyOf(out);
  this.sweep = Objects.requireNonNull(sweep);
 }

 /**
  * Null when the deployment named neither setting (a warning tells the operator the sweep is manual only). A half or malformed configuration is a warning too,
  * never a guess.
  */
 public static LabCriticalSweepWorker configured(Function<String, String> env, UUID tenant, LabHttpHandler.ScopedConnections connections, LabModuleGate gate, Clock clock, List<String> warnings) {
  String actor = env.apply(ACTOR), facilities = env.apply(FACILITIES);
  if (blank(actor) && blank(facilities)) {
   warnings.add(ACTOR + " and " + FACILITIES + " are not set: overdue critical laboratory results are escalated only when a person runs the check.");
   return null;
  }
  // The interval is the hospital's setting, never a built-in default (source-safety rule: no literal timers in the laboratory services).
  if (period(env) == null) {
   warnings.add(SECONDS + " is not set to a whole number of seconds between " + MIN_SECONDS + " and " + MAX_SECONDS + ": overdue critical laboratory results are escalated only when a person runs the check.");
   return null;
  }
  try {
   List<UUID> ids = new ArrayList<>();
   for (String f : facilities.split(",", -1)) ids.add(UUID.fromString(f.strip()));
   Objects.requireNonNull(connections);
   Objects.requireNonNull(gate);
   Objects.requireNonNull(clock);
   return new LabCriticalSweepWorker(tenant, UUID.fromString(actor.strip()), ids,
    a -> gate.enabled() ? new LabCriticalService(new LabKernel(connections.forActor(a), gate)).sweep(a, UUID.randomUUID(), clock.instant()) : null);
  } catch (RuntimeException e) {
   warnings.add(ACTOR + " and " + FACILITIES + " must both be set and valid: overdue critical laboratory results are escalated only when a person runs the check.");
   return null;
  }
 }
 private static boolean blank(String s) { return s == null || s.isBlank(); }

 /**
  * Production rule (independent review 2026-12-09, report 07): with the laboratory switched on, overdue critical results must be escalated on a schedule.
  * A missing or invalid sweep configuration is therefore a startup error naming the settings, never a silent manual-only state. The interval stays the
  * hospital's setting; nothing here supplies a default.
  */
 public static void requireForEnabledLaboratory(LabModuleGate gate, LabCriticalSweepWorker worker) {
  if (gate.enabled() && worker == null)
   throw new IllegalStateException("M11 is enabled but the scheduled critical-result sweep is not configured: set " + ACTOR + ", " + FACILITIES + " and " + SECONDS
    + " (the approved M11 service identity, the facilities it sweeps, and the hospital's interval in seconds between " + MIN_SECONDS + " and " + MAX_SECONDS + ").");
 }

 /** One round over every facility. A facility that fails (module dark, database down, identity not approved) does not stop the others. Returns the rounds that ran. */
 public int runOnce() {
  int ran = 0;
  for (TrustedAccessContext a : identities) {
   // A module that is switched off (Issue #71 gate) answers null: nothing to do, nothing to report.
   try { if (sweep.apply(a) != null) { ran++; BackgroundTimers.done(BackgroundTimers.LAB, a.facilityId()); more(a); } else waiting(a); }
   catch (RuntimeException e) { LOG.log(System.Logger.Level.WARNING, "M11 critical-result sweep failed for one facility; it is tried again on the next round"); }
  }
  return ran;
 }
 private void more(TrustedAccessContext a) {
  var work = also;
  if (work == null) return;
  try { work.accept(a); }
  catch (RuntimeException e) { LOG.log(System.Logger.Level.WARNING, "M11 picked jobs not copied for one facility (" + e.getClass().getSimpleName() + "); they are copied again on the next round"); }
 }

 /** Accepted range of the configured interval, in seconds: a value outside it is refused (a warning), never clamped or replaced. */
 static final int MIN_SECONDS = 30, MAX_SECONDS = 900;

 /** The interval configured in MEDICURIA_M11_CRITICAL_SWEEP_SECONDS; null when absent, malformed or outside the accepted range. */
 public static Duration period(Function<String, String> env) {
  String v = env.apply(SECONDS);
  if (v == null || !v.strip().matches("[0-9]{1,4}")) return null;
  int n = Integer.parseInt(v.strip());
  return n < MIN_SECONDS || n > MAX_SECONDS ? null : Duration.ofMillis(TimeUnit.SECONDS.toMillis(n));
 }

 /** While the module is off, or another copy does the work, the time of this timer has not begun. */
 private void waiting(TrustedAccessContext a) { if (period != null) BackgroundTimers.waiting(BackgroundTimers.LAB, period, a.facilityId()); }

 /** Daemon loop on the configured interval; closing the result stops it. The first round runs after one interval. */
 public AutoCloseable start(Duration period) {
  long ms = Objects.requireNonNull(period, "period").toMillis();
  this.period = period;
  identities.forEach(this::waiting);
  var pool = Executors.newSingleThreadScheduledExecutor(r -> { Thread t = new Thread(r, "m11-critical-sweep"); t.setDaemon(true); return t; });
  pool.scheduleWithFixedDelay(()->{if(org.medicuria.events.BackgroundWorkGate.active())runOnce();else identities.forEach(this::waiting);}, ms, ms, TimeUnit.MILLISECONDS);
  return pool::shutdownNow;
 }

 /** For tests: the identities the worker acts as. */
 List<TrustedAccessContext> identities() { return identities; }
}
