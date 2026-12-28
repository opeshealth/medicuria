package org.medicuria.laboratory;

import static org.medicuria.laboratory.LabKernel.*;

import java.math.BigDecimal;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.security.TrustedAccessContext;

/**
 * Quality-control runs (ISO 15189 style): a control measured on an analyzer before patient samples, recorded append-only
 * (V512 lab_qc_runs). When the measured value, its target and tolerance are all recorded, the outcome is derived here
 * (inside tolerance PASSED, outside FAILED); otherwise the recorder states the outcome (PASSED / WARNING / FAILED).
 * A FAILED run on a REGISTERED analyzer marks it qc_failed and out of service (see LabEquipmentService). That cause is cleared
 * only when every failed control level has a later PASSED run of the same level: later by the time of the measurement, then by
 * the time of recording. The lot is not compared (a new lot is a usual repair) and a run does not name a test. Nothing about a run is ever edited: a repeat control is a new run.
 */
public final class LabQcService {
 private static final Pattern NUM = Pattern.compile("^-?\\d{1,18}(\\.\\d{1,12})?$");
 private final LabKernel k;

 public LabQcService(LabKernel k) { this.k = Objects.requireNonNull(k); }

 public record Run(String analyzerCode, String controlLevel, String controlLot, String measuredValue, String targetValue,
                   String tolerance, String unit, String outcome, Instant observedAt, String note, String actionTaken) {
  /** Without the corrective action (V861 added it; a passed run usually needs none). */
  public Run(String analyzerCode, String controlLevel, String controlLot, String measuredValue, String targetValue,
             String tolerance, String unit, String outcome, Instant observedAt, String note) {
   this(analyzerCode, controlLevel, controlLot, measuredValue, targetValue, tolerance, unit, outcome, observedAt, note, null);
  }
 }

 /** Derived outcome when value, target and tolerance are all known. Package-private for the unit tests. */
 static String outcomeOf(BigDecimal measured, BigDecimal target, BigDecimal tolerance) {
  return measured.subtract(target).abs().compareTo(tolerance) <= 0 ? "PASSED" : "FAILED";
 }

 /** One PASSED or FAILED run, as far as it decides whether its control level is still failed. */
 record Control(String level, String outcome, Instant observedAt, Instant recordedAt) {}

 /** The control levels whose latest PASSED or FAILED run is a failure. The same moment twice counts as failed. Package-private for the unit tests. */
 static SortedSet<String> openLevels(List<Control> runs) {
  Map<String, Control> last = new HashMap<>();
  var order = Comparator.comparing(Control::observedAt).thenComparing(Control::recordedAt).thenComparing(r -> "FAILED".equals(r.outcome()));
  for (Control r : runs) if (!"WARNING".equals(r.outcome())) last.merge(r.level(), r, (x, y) -> order.compare(x, y) >= 0 ? x : y);
  SortedSet<String> open = new TreeSet<>();
  for (Control r : last.values()) if ("FAILED".equals(r.outcome())) open.add(r.level());
  return open;
 }
 /** The failed control levels of one machine that no later pass has cleared. Reads the latest pass and the latest failure of each level only. */
 static SortedSet<String> openLevels(Connection c, String analyzerCode) throws SQLException {
  return openLevels(query(c, "SELECT DISTINCT ON (control_level, outcome) control_level, outcome, observed_at, recorded_at FROM lab_qc_runs WHERE analyzer_code = ? AND outcome IN ('PASSED','FAILED') "
    + "ORDER BY control_level, outcome, observed_at DESC, recorded_at DESC",
   r -> new Control(r.getString(1), r.getString(2), r.getTimestamp(3).toInstant(), r.getTimestamp(4).toInstant()), analyzerCode));
 }

 private static BigDecimal num(String v) {
  if (v == null || v.isBlank()) return null;
  if (!NUM.matcher(v.trim()).matches()) throw new Refused("invalid_qc");
  return new BigDecimal(v.trim());
 }
 private static String opt(String v, int max) {
  if (v == null || v.isBlank()) return null;
  String s = v.strip();
  if (s.length() > max) throw new Refused("invalid_qc");
  return s;
 }

 /**
  * Stores one control run. Needs lab:result_enter. With value, target and tolerance the outcome is worked out here, and a different outcome from the
  * caller is refused.
  */
 public Result record(TrustedAccessContext a, UUID command, Run run, Instant now) {
  String ref = k.guard(a, "lab:result_enter");
  if (run == null || run.analyzerCode() == null || !CODE.matcher(run.analyzerCode()).matches()
   || run.controlLevel() == null || !CODE.matcher(run.controlLevel()).matches() || run.observedAt() == null || run.observedAt().isAfter(now))
   throw new Refused("invalid_qc");
  BigDecimal measured = num(run.measuredValue()), target = num(run.targetValue()), tolerance = num(run.tolerance());
  if (tolerance != null && tolerance.signum() < 0) throw new Refused("invalid_qc");
  if ((measured != null) != (target != null)) throw new Refused("invalid_qc");
  String outcome = run.outcome();
  if (measured != null && target != null && tolerance != null) {
   String derived = outcomeOf(measured, target, tolerance);
   if (outcome != null && !outcome.equals(derived)) throw new Refused("invalid_qc");
   outcome = derived;
  }
  if (!"PASSED".equals(outcome) && !"WARNING".equals(outcome) && !"FAILED".equals(outcome)) throw new Refused("invalid_qc");
  String lot = opt(run.controlLot(), 80), unit = opt(run.unit(), 64), note = opt(run.note(), 300), action = opt(run.actionTaken(), 300);
  if (unit != null && unit.matches("[^\\s]{1,64}") == false) throw new Refused("invalid_qc");
  final String finalOutcome = outcome;
  String d = digest("lab.qc.record", run.analyzerCode(), run.controlLevel(), String.valueOf(measured), String.valueOf(target),
   String.valueOf(tolerance), String.valueOf(unit), finalOutcome, run.observedAt().toString(), String.valueOf(note), String.valueOf(action));
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.qc.record", d);
   if (done != null) return new Result(done, true);
   // The machine is locked before the run is written: two controls saved at the same moment follow each other, and the second one sees the first.
   // A code that is not registered has no machine to stop. A registered machine that cannot be moved refuses the command: a control must never look
   // recorded while the state of its machine was not kept.
   boolean registered = one(c, "SELECT 1 FROM lab_analyzers WHERE analyzer_code = ?", r -> 1, run.analyzerCode()) != null;
   Boolean stopped = registered ? one(c, "SELECT qc_failed FROM lab_analyzers WHERE analyzer_code = ? FOR UPDATE", r -> r.getBoolean(1), run.analyzerCode()) : null;
   if (registered && stopped == null) throw new Refused("unavailable");
   UUID id = UUID.randomUUID();
   exec(c, "INSERT INTO lab_qc_runs (tenant_id,facility_id,qc_run_id,command_id,analyzer_code,control_level,control_lot,measured_value,target_value,tolerance,unit,outcome,note,observed_at,recorded_by,recorded_at,action_taken) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(), a.facilityId(), id, command, run.analyzerCode(), run.controlLevel(), lot, measured, target, tolerance, unit,
    finalOutcome, note, run.observedAt(), a.actorId(), now, action);
   if (registered) {
    var open = openLevels(c, run.analyzerCode());
    int moved = 1;
    if ("FAILED".equals(finalOutcome) && open.contains(run.controlLevel())) {
     moved = exec(c, "UPDATE lab_analyzers SET status='OUT_OF_SERVICE', qc_failed=true, version=version+1 WHERE analyzer_code=?", run.analyzerCode());
    } else if ("PASSED".equals(finalOutcome) && stopped && open.isEmpty()) {
     // Clears the failed control only: a machine also reported unusable stays out of service until it is returned or serviced.
     moved = exec(c, "UPDATE lab_analyzers a SET qc_failed=false, status=CASE WHEN COALESCE((SELECT e.event_kind FROM lab_equipment_events e WHERE e.tenant_id=a.tenant_id AND e.facility_id=a.facility_id AND e.analyzer_id=a.analyzer_id "
      + "AND (e.event_kind IN ('RETURNED_TO_SERVICE','MAINTENANCE_DONE') OR (e.event_kind='FAULT_REPORTED' AND NOT e.usable)) ORDER BY e.performed_at DESC, e.event_id DESC LIMIT 1),'')='FAULT_REPORTED' "
      + "THEN 'OUT_OF_SERVICE' ELSE 'ONLINE' END, version=version+1 WHERE a.analyzer_code=? AND a.qc_failed", run.analyzerCode());
    }
    if (moved != 1) throw new Refused("unavailable");
   }
   k.outbox(c, a, "lab_qc_run", id, 1, "lab.qc.recorded", command, Map.of("qcRunId", id.toString(), "analyzerCode", run.analyzerCode(), "outcome", finalOutcome));
   k.audit(c, a, ref, command, "lab.qc.record", "lab_qc_run", id, id, d);
   return new Result(id, false);
  });
 }

 /** The latest runs of the facility, newest first (at most 200). */
 public List<Map<String, Object>> list(TrustedAccessContext a) {
  k.guard(a, "lab:read");
  return k.tx(c -> query(c,
   "SELECT qc_run_id, analyzer_code, control_level, control_lot, measured_value, target_value, tolerance, unit, outcome, note, observed_at, recorded_by, recorded_at, action_taken FROM lab_qc_runs ORDER BY recorded_at DESC, qc_run_id DESC LIMIT 200",
   LabRows.map("qcRunId", "analyzerCode", "controlLevel", "controlLot", "measuredValue", "targetValue", "tolerance", "unit", "outcome", "note", "observedAt", "recordedBy", "recordedAt", "actionTaken")));
 }
}
