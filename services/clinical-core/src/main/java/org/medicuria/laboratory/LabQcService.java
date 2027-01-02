package org.medicuria.laboratory;

import static org.medicuria.laboratory.LabKernel.*;

import java.math.BigDecimal;
import java.sql.Connection;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.security.TrustedAccessContext;

/**
 * Quality-control runs (ISO 15189 style): a control measured on an analyzer before patient samples, recorded append-only
 * (V512 lab_qc_runs). When the measured value, its target and tolerance are all recorded, the outcome is derived here
 * (inside tolerance PASSED, outside FAILED); otherwise the recorder states the outcome (PASSED / WARNING / FAILED).
 * A FAILED run on a REGISTERED analyzer marks it qc_failed and out of service (see LabEquipmentService); a later PASSED
 * run clears exactly that cause. Nothing about a run is ever edited: a repeat control is a new run.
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
   UUID id = UUID.randomUUID();
   exec(c, "INSERT INTO lab_qc_runs (tenant_id,facility_id,qc_run_id,command_id,analyzer_code,control_level,control_lot,measured_value,target_value,tolerance,unit,outcome,note,observed_at,recorded_by,recorded_at,action_taken) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(), a.facilityId(), id, command, run.analyzerCode(), run.controlLevel(), lot, measured, target, tolerance, unit,
    finalOutcome, note, run.observedAt(), a.actorId(), now, action);
   if ("FAILED".equals(finalOutcome)) {
    // Always written, also on a machine that is blocked already: the update waits for a passing control saved at the same moment, so this failure is not lost.
    // A registered machine that could not be blocked refuses the command: a failed control must never look recorded while the machine stays in use.
    boolean registered = one(c, "SELECT 1 FROM lab_analyzers WHERE analyzer_code = ?", r -> 1, run.analyzerCode()) != null;
    int blocked = exec(c, "UPDATE lab_analyzers SET status='OUT_OF_SERVICE', qc_failed=true, version=version+1 WHERE analyzer_code=?", run.analyzerCode());
    if (registered && blocked != 1) throw new Refused("unavailable");
   } else if ("PASSED".equals(finalOutcome)) {
    // The machine returns only when the latest control of every level passes (V1691; the database checks it again). The row is locked first, so a failure
    // saved at the same moment is seen. Clears the failed control only: a machine also reported unusable stays out of service until it is returned or serviced. No row = nothing to clear.
    one(c, "SELECT 1 FROM lab_analyzers WHERE analyzer_code = ? FOR UPDATE", r -> 1, run.analyzerCode());
    exec(c, "UPDATE lab_analyzers a SET qc_failed=false, status=CASE WHEN COALESCE((SELECT e.event_kind FROM lab_equipment_events e WHERE e.tenant_id=a.tenant_id AND e.facility_id=a.facility_id AND e.analyzer_id=a.analyzer_id "
     + "AND (e.event_kind IN ('RETURNED_TO_SERVICE','MAINTENANCE_DONE') OR (e.event_kind='FAULT_REPORTED' AND NOT e.usable)) ORDER BY e.performed_at DESC, e.event_id DESC LIMIT 1),'')='FAULT_REPORTED' "
     + "THEN 'OUT_OF_SERVICE' ELSE 'ONLINE' END, version=version+1 WHERE a.analyzer_code=? AND a.qc_failed AND lab_qc_failed_levels(a.tenant_id,a.facility_id,a.analyzer_code) IS NULL", run.analyzerCode());
   }
   k.outbox(c, a, "lab_qc_run", id, 1, "lab.qc.recorded", command, Map.of("qcRunId", id.toString(), "analyzerCode", run.analyzerCode(), "outcome", finalOutcome));
   k.audit(c, a, ref, command, "lab.qc.record", "lab_qc_run", id, id, d);
   return new Result(id, false);
  });
 }

 /**
  * A control level this analyser does not use any more: its runs up to now no longer hold the machine (V1691). Needs lab:config_propose and a reason.
  * It never returns the machine by itself: a control must pass afterwards. A level that is still in the daily plan is taken out of the plan first.
  */
 public Result retireLevel(TrustedAccessContext a, UUID command, String analyzerCode, String controlLevel, String reason, Instant now) {
  String ref = k.guard(a, "lab:config_propose");
  String why = opt(reason, 300);
  if (analyzerCode == null || !CODE.matcher(analyzerCode).matches() || controlLevel == null || !CODE.matcher(controlLevel).matches() || why == null || why.length() < 3) throw new Refused("invalid_qc");
  String d = digest("lab.qc.level_retire", analyzerCode, controlLevel, why);
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.qc.level_retire", d);
   if (done != null) return new Result(done, true);
   if (one(c, "SELECT 1 FROM lab_analyzers WHERE analyzer_code = ? FOR UPDATE", r -> 1, analyzerCode) == null) throw new Refused("analyzer_not_registered");
   if (one(c, "SELECT 1 FROM lab_qc_runs WHERE analyzer_code = ? AND control_level = ? LIMIT 1", r -> 1, analyzerCode, controlLevel) == null) throw new Refused("invalid_qc");
   if (Boolean.TRUE.equals(one(c, "SELECT daily FROM lab_qc_plan_versions WHERE analyzer_code = ? AND control_level = ? ORDER BY version DESC LIMIT 1", r -> r.getBoolean(1), analyzerCode, controlLevel)))
    throw new Refused("qc_level_planned");
   UUID id = UUID.randomUUID();
   exec(c, "INSERT INTO lab_qc_level_retirements (tenant_id,facility_id,retirement_id,command_id,analyzer_code,control_level,reason,retired_by,retired_at) VALUES (?,?,?,?,?,?,?,?,?)",
    a.tenantId(), a.facilityId(), id, command, analyzerCode, controlLevel, why, a.actorId(), now);
   k.audit(c, a, ref, command, "lab.qc.level_retire", "lab_qc_level", id, id, d);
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
