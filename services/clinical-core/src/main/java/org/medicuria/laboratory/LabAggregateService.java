package org.medicuria.laboratory;

import static org.medicuria.laboratory.LabKernel.*;

import java.sql.Connection;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * The drawn laboratory Reports (6-laboratory.html), computed from the laboratory's own orders, specimens, results,
 * reports, critical notifications and QC runs over one period (TODAY / WEEK from Monday / MONTH, UTC calendar bounds;
 * the bounds are returned so the page shows the exact window). Facility-wide aggregates: a holder of lab:facility only,
 * so nobody is shown a partial count dressed as a whole. Counts, codes and minutes only - patient ids ride along on the
 * rejected / critical / pending rows because the drawn reports name the patient record to open. Money is NOT here: prices
 * and payments live in billing (M19), so the Money report carries the verified-test counts and says so (available=false).
 * There is no "section" column in the laboratory record, so the daily summary groups by specimen type, never by an
 * invented section.
 */
public final class LabAggregateService {
 private final LabKernel k;

 public LabAggregateService(LabKernel k) { this.k = Objects.requireNonNull(k); }

 private static Instant[] bounds(String period, Instant now) {
  LocalDate today = now.atZone(ZoneOffset.UTC).toLocalDate();
  LocalDate start = switch (period) {
   case "WEEK" -> today.minusDays(today.getDayOfWeek().getValue() - 1);
   case "MONTH" -> today.withDayOfMonth(1);
   default -> today;
  };
  return new Instant[]{start.atStartOfDay(ZoneOffset.UTC).toInstant(), now};
 }

 public Map<String, Object> summary(TrustedAccessContext a, String period, Instant now) {
  k.guard(a, "lab:read");
  if (!facilityWide(a)) throw new Refused("permission_denied");
  if (!"TODAY".equals(period) && !"WEEK".equals(period) && !"MONTH".equals(period)) throw new Refused("invalid_period");
  Instant[] b = bounds(period, now);
  Instant from = b[0], to = b[1];
  return k.tx(c -> {
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("period", period);
   out.put("periodStart", from.toString());
   out.put("periodEnd", to.toString());
   var settings = LabSettingsService.current(c);
   out.put("statTurnaroundMinutes", settings.statTurnaroundMinutes());

   var totals = one(c,
    "SELECT (SELECT count(*) FROM lab_orders o WHERE o.requested_at>=? AND o.requested_at<?) AS requested," +
    "(SELECT count(*) FROM lab_reports r WHERE r.released_at>=? AND r.released_at<?) AS released," +
    "(SELECT count(*) FROM lab_specimens s WHERE s.status='REJECTED' AND s.rejected_at>=? AND s.rejected_at<?) AS rejected," +
    "(SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (r.released_at - s.received_at))/60.0) FROM lab_reports r JOIN lab_specimens s ON s.order_id=r.order_id WHERE s.status='RECEIVED' AND r.released_at>=? AND r.released_at<? AND s.received_at<=r.released_at) AS median_minutes",
    LabRows.map("requested", "released", "rejected", "medianReceiptToReleaseMinutes"),
    from, to, from, to, from, to, from, to);
   out.put("totals", totals);
   // Where the request came from (V862): orders of the window by requesting unit; orders without one are counted as unit null.
   out.put("byRequestingUnit", query(c,
    "SELECT requesting_unit, count(*) AS orders, count(*) FILTER (WHERE status='VERIFIED') AS verified FROM lab_orders WHERE requested_at>=? AND requested_at<? GROUP BY requesting_unit ORDER BY orders DESC LIMIT 50",
    LabRows.map("requestingUnit", "orders", "verified"), from, to));

   out.put("bySpecimenType", query(c,
    "SELECT s.specimen_type_code AS specimen_type, count(*) AS requested," +
    "count(*) FILTER (WHERE s.received_at>=? AND s.received_at<?) AS received," +
    "count(*) FILTER (WHERE s.status='REJECTED' AND s.rejected_at>=? AND s.rejected_at<?) AS rejected," +
    "(SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (r.released_at - s2.received_at))/60.0) FROM lab_reports r JOIN lab_specimens s2 ON s2.order_id=r.order_id AND s2.specimen_type_code=s.specimen_type_code WHERE r.released_at>=? AND r.released_at<? AND s2.received_at IS NOT NULL AND s2.received_at<=r.released_at) AS median_minutes" +
    " FROM lab_specimens s WHERE s.created_at>=? AND s.created_at<? GROUP BY s.specimen_type_code ORDER BY requested DESC, specimen_type LIMIT 50",
    LabRows.map("specimenTypeCode", "requested", "received", "rejected", "medianReceiptToReleaseMinutes"),
    from, to, from, to, from, to, from, to));

   // Tests done: ordered (orders in the window), entered, verified, abnormal, critical, cancelled - merged per test code.
   Map<String, Map<String, Object>> tests = new LinkedHashMap<>();
   var putTest = (java.util.function.Consumer<Map<String, Object>>) row -> tests.computeIfAbsent(String.valueOf(row.get("testCode")), x -> {
    Map<String, Object> m = new LinkedHashMap<>(); m.put("testCode", x);
    m.put("ordered", 0L); m.put("entered", 0L); m.put("verified", 0L); m.put("abnormal", 0L); m.put("critical", 0L); m.put("cancelled", 0L); m.put("notDone", 0L);
    return m; });
   for (var row : query(c, "SELECT i.test_code AS test_code, count(*) AS n FROM lab_order_items i JOIN lab_orders o ON o.order_id=i.order_id WHERE o.requested_at>=? AND o.requested_at<? GROUP BY i.test_code LIMIT 200",
    LabRows.map("testCode", "n"), from, to)) { putTest.accept(row); tests.get(String.valueOf(row.get("testCode"))).put("ordered", row.get("n")); }
   for (var row : query(c, "SELECT r.test_code AS test_code, count(*) FILTER (WHERE r.status<>'SUPERSEDED') AS n FROM lab_results r WHERE r.entered_at>=? AND r.entered_at<? GROUP BY r.test_code LIMIT 200",
    LabRows.map("testCode", "n"), from, to)) { putTest.accept(row); tests.get(String.valueOf(row.get("testCode"))).put("entered", row.get("n")); }
   for (var row : query(c, "SELECT r.test_code AS test_code, count(*) AS verified, count(*) FILTER (WHERE r.interpretation IN ('OUTSIDE_REFERENCE','CRITICAL_LOW','CRITICAL_HIGH')) AS abnormal, count(*) FILTER (WHERE r.interpretation IN ('CRITICAL_LOW','CRITICAL_HIGH')) AS critical FROM lab_results r WHERE r.verified_at>=? AND r.verified_at<? AND r.status IN ('VERIFIED','AMENDED') GROUP BY r.test_code LIMIT 200",
    LabRows.map("testCode", "verified", "abnormal", "critical"), from, to)) {
    putTest.accept(row); var m = tests.get(String.valueOf(row.get("testCode")));
    m.put("verified", row.get("verified")); m.put("abnormal", row.get("abnormal")); m.put("critical", row.get("critical")); }
   for (var row : query(c, "SELECT i.test_code AS test_code, count(*) AS n FROM lab_order_items i JOIN lab_orders o ON o.order_id=i.order_id WHERE o.status='CANCELLED' AND o.requested_at>=? AND o.requested_at<? GROUP BY i.test_code LIMIT 200",
    LabRows.map("testCode", "n"), from, to)) { putTest.accept(row); tests.get(String.valueOf(row.get("testCode"))).put("cancelled", row.get("n")); }
   // Not done (drawn Tests done report): items of orders in the window that were cancelled, or whose specimen was rejected
   // and no replacement specimen was collected. One count per order item.
   for (var row : query(c, "SELECT i.test_code AS test_code, count(*) AS n FROM lab_order_items i JOIN lab_orders o ON o.order_id=i.order_id WHERE o.requested_at>=? AND o.requested_at<? AND ("
    + "o.status='CANCELLED' OR (EXISTS (SELECT 1 FROM lab_specimens s WHERE s.order_id=o.order_id AND s.status='REJECTED') AND NOT EXISTS (SELECT 1 FROM lab_specimens s2 WHERE s2.order_id=o.order_id AND s2.replaces_specimen_id IS NOT NULL AND s2.collected_at IS NOT NULL))"
    + ") GROUP BY i.test_code LIMIT 200",
    LabRows.map("testCode", "n"), from, to)) { putTest.accept(row); tests.get(String.valueOf(row.get("testCode"))).put("notDone", row.get("n")); }
   var byTest = new ArrayList<>(tests.values());
   byTest.sort((x, y) -> {
    long vx = ((Number) x.get("verified")).longValue(), vy = ((Number) y.get("verified")).longValue();
    return vx != vy ? Long.compare(vy, vx) : String.valueOf(x.get("testCode")).compareTo(String.valueOf(y.get("testCode"))); });
   out.put("byTest", byTest);

   out.put("timeByPriority", query(c,
    "WITH per_order AS (SELECT o.order_id, o.priority, o.requested_at, min(s.collected_at) AS collected, min(s.received_at) AS received, " +
    "min(r.entered_at) AS entered, max(r.verified_at) AS verified FROM lab_orders o LEFT JOIN lab_specimens s ON s.order_id=o.order_id " +
    "LEFT JOIN lab_results r ON r.order_id=o.order_id AND r.status IN ('VERIFIED','AMENDED') WHERE o.requested_at>=? AND o.requested_at<? GROUP BY o.order_id, o.priority, o.requested_at), " +
    "rel AS (SELECT p.*, (SELECT min(rp.released_at) FROM lab_reports rp WHERE rp.order_id=p.order_id) AS released FROM per_order p) " +
    "SELECT priority AS priority, count(*) AS orders," +
    "percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (collected-requested_at))/60.0) AS request_to_collect," +
    "percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (received-collected))/60.0) AS collect_to_receive," +
    "percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (entered-received))/60.0) AS receive_to_result," +
    "percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (verified-entered))/60.0) AS result_to_verify," +
    "percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (released-verified))/60.0) AS verify_to_release," +
    "percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (released-requested_at))/60.0) AS total," +
    "CASE WHEN priority='STAT' THEN (100.0*count(*) FILTER (WHERE released IS NOT NULL AND released-requested_at<=make_interval(secs=>?)) / nullif(count(*) FILTER (WHERE released IS NOT NULL),0)) END AS within_target_pct " +
    "FROM rel GROUP BY priority ORDER BY priority LIMIT 10",
    LabRows.map("priority", "orders", "requestToCollectMinutes", "collectToReceiveMinutes", "receiveToResultMinutes", "resultToVerifyMinutes", "verifyToReleaseMinutes", "totalMinutes", "withinTargetPct"),
    from, to, settings.statTurnaroundMinutes() * 60L));

   String pendingSql = "SELECT o.order_id, o.patient_id, o.priority, o.status, o.requested_at," +
    "(SELECT string_agg(DISTINCT i.test_code, ', ') FROM lab_order_items i WHERE i.order_id=o.order_id) AS test_codes," +
    "(SELECT s.accession_no FROM lab_specimens s WHERE s.order_id=o.order_id ORDER BY s.created_at, s.specimen_id LIMIT 1) AS accession_no" +
    " FROM lab_orders o WHERE o.status NOT IN ('VERIFIED','CANCELLED') AND o.requested_at>=? AND o.requested_at<? ORDER BY o.requested_at ASC LIMIT 200";
   var pending = query(c, pendingSql, LabRows.map("orderId", "patientId", "priority", "status", "requestedAt", "testCodes", "accessionNo"), from, to);
   out.put("pending", pending);

   out.put("rejected", query(c,
    "SELECT s.rejected_at, s.accession_no, s.specimen_type_code, s.reject_reason_code, s.patient_id, s.rejected_by," +
    "(SELECT s2.collected_at FROM lab_specimens s2 WHERE s2.replaces_specimen_id=s.specimen_id AND s2.collected_at IS NOT NULL ORDER BY s2.collected_at, s2.specimen_id LIMIT 1) AS recollected_at" +
    " FROM lab_specimens s WHERE s.status='REJECTED' AND s.rejected_at>=? AND s.rejected_at<? ORDER BY s.rejected_at DESC, s.specimen_id DESC LIMIT 100",
    LabRows.map("rejectedAt", "accessionNo", "specimenTypeCode", "reasonCode", "patientId", "rejectedBy", "recollectedAt"), from, to));

   out.put("critical", query(c,
    "SELECT n.created_at, n.patient_id, n.recipient_id, n.interpretation, n.read_back_confirmed, n.acknowledged_at, n.escalated_at," +
    "r.test_code, r.analyte_code, r.value_numeric, r.value_text, r.unit," +
    "(SELECT count(*) FROM lab_critical_attempts a WHERE a.notification_id=n.notification_id) AS attempts" +
    " FROM lab_critical_notifications n JOIN lab_results r ON r.result_id=n.result_id WHERE n.created_at>=? AND n.created_at<? ORDER BY n.created_at DESC, n.notification_id DESC LIMIT 100",
    LabRows.map("criticalAt", "patientId", "recipientId", "interpretation", "readBackConfirmed", "acknowledgedAt", "escalatedAt", "testCode", "analyteCode", "valueNumeric", "valueText", "unit", "attempts"), from, to));

   Map<String, Map<String, Object>> staff = new LinkedHashMap<>();
   String[][] staffQueries = {
    {"entered", "SELECT entered_by AS actor, count(*) AS n FROM lab_results WHERE entered_at>=? AND entered_at<? AND status<>'SUPERSEDED' GROUP BY entered_by LIMIT 200"},
    {"verified", "SELECT verified_by AS actor, count(*) AS n FROM lab_results WHERE verified_at>=? AND verified_at<? AND verified_by IS NOT NULL AND status IN ('VERIFIED','AMENDED') GROUP BY verified_by LIMIT 200"},
    {"collected", "SELECT collected_by AS actor, count(*) AS n FROM lab_specimens WHERE collected_at>=? AND collected_at<? AND collected_by IS NOT NULL GROUP BY collected_by LIMIT 200"},
    {"received", "SELECT received_by AS actor, count(*) AS n FROM lab_specimens WHERE received_at>=? AND received_at<? AND received_by IS NOT NULL GROUP BY received_by LIMIT 200"},
    {"rejected", "SELECT rejected_by AS actor, count(*) AS n FROM lab_specimens WHERE rejected_at>=? AND rejected_at<? AND rejected_by IS NOT NULL GROUP BY rejected_by LIMIT 200"},
    {"criticalCalls", "SELECT attempted_by AS actor, count(*) AS n FROM lab_critical_attempts WHERE attempted_at>=? AND attempted_at<? GROUP BY attempted_by LIMIT 200"}};
   for (String[] sq : staffQueries) {
    for (var row : query(c, sq[1], LabRows.map("actorId", "n"), from, to)) {
     String actor = String.valueOf(row.get("actorId"));
     var m = staff.computeIfAbsent(actor, x -> { Map<String, Object> mm = new LinkedHashMap<>();
      mm.put("actorId", x); for (String key : List.of("entered", "verified", "collected", "received", "rejected", "criticalCalls")) mm.put(key, 0L); return mm; });
     m.put(sq[0], row.get("n"));
    }
   }
   var staffRows = new ArrayList<>(staff.values());
   staffRows.sort((x, y) -> {
    long tx = 0, ty = 0;
    for (var k2 : List.of("entered", "verified", "collected", "received", "rejected", "criticalCalls")) {
     tx += ((Number) x.get(k2)).longValue(); ty += ((Number) y.get(k2)).longValue(); }
    return tx != ty ? Long.compare(ty, tx) : String.valueOf(x.get("actorId")).compareTo(String.valueOf(y.get("actorId"))); });
   out.put("staff", staffRows);

   out.put("qc", query(c,
    "SELECT analyzer_code, count(*) AS runs, count(*) FILTER (WHERE outcome='PASSED') AS passed, count(*) FILTER (WHERE outcome='WARNING') AS warnings, count(*) FILTER (WHERE outcome='FAILED') AS failed, string_agg(DISTINCT action_taken, '; ') FILTER (WHERE action_taken IS NOT NULL) AS action_taken FROM lab_qc_runs WHERE recorded_at>=? AND recorded_at<? GROUP BY analyzer_code ORDER BY analyzer_code LIMIT 100",
    LabRows.map("analyzerCode", "runs", "passed", "warnings", "failed", "actionTaken"), from, to));

   Map<String, Object> money = new LinkedHashMap<>();
   money.put("available", false);
   money.put("reasonCode", "BILLING_NOT_IN_LAB_SERVICE");
   money.put("byTest", byTest);
   out.put("money", money);
   return out;
  });
 }
}
