package org.medicuria.laboratory;

import static org.medicuria.laboratory.LabKernel.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.security.TrustedAccessContext;

/**
 * Daily control plan (V1178) and the summary of the Quality control page: which control each analyzer runs every day, with its target and tolerance, and how
 * today stands against it, in the hospital's own day. The plan ships EMPTY: no control, target or tolerance is supplied here. A change is a new version.
 */
public final class LabQcPlanService {
 private static final Pattern NUM = Pattern.compile("^-?\\d{1,18}(\\.\\d{1,12})?$");
 private final LabKernel k;

 public LabQcPlanService(LabKernel k) { this.k = Objects.requireNonNull(k); }

 public record Plan(String analyzerCode, String controlLevel, boolean daily, String controlName, String target, String tolerance, String unit) {}

 private static BigDecimal num(String v) {
  if (v == null || v.isBlank()) return null;
  if (!NUM.matcher(v.strip()).matches()) throw new Refused("invalid_qc");
  return new BigDecimal(v.strip());
 }

 /** Sets the control of one analyzer and level. {@code expectedVersion}: the version of the plan row the user saw, 0 when there was none. */
 public Result change(TrustedAccessContext a, UUID command, Plan p, int expectedVersion, Instant now) {
  String ref = k.guard(a, "lab:config_propose");
  if (!CODE.matcher(String.valueOf(p.analyzerCode())).matches() || !CODE.matcher(String.valueOf(p.controlLevel())).matches()) throw new Refused("invalid_qc");
  String name = p.controlName() == null || p.controlName().isBlank() ? null : p.controlName().strip(), unit = p.unit() == null || p.unit().isBlank() ? null : p.unit().strip();
  BigDecimal target = num(p.target()), tolerance = num(p.tolerance());
  if ((name != null && name.length() > 120) || (unit != null && !unit.matches("^[^\\s]{1,64}$")) || (tolerance != null && (tolerance.signum() < 0 || target == null))) throw new Refused("invalid_qc");
  String d = digest("lab.qc_plan.change", p.analyzerCode(), p.controlLevel(), String.valueOf(p.daily()), String.valueOf(name), String.valueOf(target), String.valueOf(tolerance), String.valueOf(unit), String.valueOf(expectedVersion));
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.qc_plan.change", d);
   if (done != null) return new Result(done, true);
   if (one(c, "SELECT 1 FROM lab_analyzers WHERE analyzer_code = ?", r -> 1, p.analyzerCode()) == null) throw new Refused("analyzer_not_registered");
   int version = one(c, "SELECT coalesce(max(version),0) FROM lab_qc_plan_versions WHERE analyzer_code = ? AND control_level = ?", r -> r.getInt(1), p.analyzerCode(), p.controlLevel());
   if (version != expectedVersion) throw new Refused("stale_version");
   UUID id = UUID.randomUUID();
   exec(c, "INSERT INTO lab_qc_plan_versions (tenant_id,facility_id,plan_id,command_id,analyzer_code,control_level,version,daily,control_name,target_value,tolerance,unit,changed_by,changed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(), a.facilityId(), id, command, p.analyzerCode(), p.controlLevel(), version + 1, p.daily(), name, target, tolerance, unit, a.actorId(), now);
   k.outbox(c, a, "lab_qc_plan", id, 1, "lab.qc_plan.changed", command, Map.of("planId", id.toString(), "analyzerCode", p.analyzerCode()));
   k.audit(c, a, ref, command, "lab.qc_plan.change", "lab_qc_plan", id, id, d);
   return new Result(id, false);
  });
 }

 /**
  * Today against the plan. An analyzer counts as done when every daily control of it has a run today; a control without one is due. analyzersPlanned is 0
  * until the hospital writes a plan, so the page can say that no plan is set instead of "0 of 0".
  */
 public Map<String, Object> summary(TrustedAccessContext a, ZoneId zone, Instant now) {
  k.guard(a, "lab:read");
  LocalDate today = now.atZone(zone).toLocalDate();
  Instant day = today.atStartOfDay(zone).toInstant(), week = today.minusDays(today.getDayOfWeek().getValue() - 1).atStartOfDay(zone).toInstant();
  return k.tx(c -> {
   var plan = query(c, "SELECT p.analyzer_code, z.display, p.control_level, p.control_name, p.target_value, p.tolerance, p.unit, p.version, p.daily, run.outcome, run.measured_value, run.observed_at, (p.daily AND run.outcome IS NULL) "
     + "FROM (SELECT DISTINCT ON (analyzer_code, control_level) * FROM lab_qc_plan_versions ORDER BY analyzer_code, control_level, version DESC) p "
     + "JOIN lab_analyzers z ON z.analyzer_code = p.analyzer_code "
     + "LEFT JOIN LATERAL (SELECT q.outcome, q.measured_value, q.observed_at FROM lab_qc_runs q WHERE q.analyzer_code = p.analyzer_code AND q.control_level = p.control_level AND q.observed_at >= ? AND q.observed_at <= ? "
     + "ORDER BY q.observed_at DESC, q.recorded_at DESC, q.qc_run_id LIMIT 1) run ON true ORDER BY z.display, p.control_level",
    LabRows.map("analyzerCode", "analyzerName", "controlLevel", "controlName", "targetValue", "tolerance", "unit", "version", "daily", "todayOutcome", "todayMeasuredValue", "todayObservedAt", "due"), day, now);
   Set<Object> planned = new HashSet<>(), waiting = new HashSet<>();
   int due = 0;
   for (var row : plan) if (Boolean.TRUE.equals(row.get("daily"))) {
    planned.add(row.get("analyzerCode"));
    if (Boolean.TRUE.equals(row.get("due"))) { waiting.add(row.get("analyzerCode")); due++; }
   }
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("timeZone", zone.getId());
   out.put("analyzersPlanned", planned.size());
   out.put("analyzersDone", planned.size() - waiting.size());
   out.put("controlsDue", due);
   out.putAll(one(c, "SELECT (SELECT count(*) FROM lab_analyzers),"
     + "(SELECT count(DISTINCT q.analyzer_code) FROM lab_qc_runs q WHERE q.observed_at >= ? AND q.observed_at <= ?),"
     + "(SELECT count(*) FROM lab_qc_runs q WHERE q.observed_at >= ? AND q.observed_at <= ?),"
     + "(SELECT count(*) FROM lab_qc_runs q WHERE q.observed_at >= ? AND q.observed_at <= ? AND q.outcome = 'FAILED'),"
     + "(SELECT count(*) FROM lab_qc_runs q WHERE q.observed_at >= ? AND q.observed_at <= ? AND q.outcome = 'WARNING')",
    LabRows.map("analyzersRegistered", "analyzersRunToday", "runsToday", "failedToday", "warningsThisWeek"), day, now, day, now, day, now, week, now));
   out.put("plan", plan);
   out.put("canChangePlan", a.capabilities().contains("lab:config_propose"));
   return out;
  });
 }
}
