package org.medicuria.laboratory;

import static org.medicuria.laboratory.LabKernel.*;

import java.sql.Connection;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * The drawn laboratory Reports (6-laboratory.html), computed from the laboratory's own orders, specimens, results,
 * reports, critical notifications and QC runs over one period (TODAY / WEEK from Monday / MONTH, or chosen dates), counted in the
 * hospital's own time zone; the bounds are returned so the page shows the exact window. A section keeps only the orders (or, where
 * the figure is per test, the tests) of that laboratory section; quality control belongs to analyzers and is never cut by section. Facility-wide aggregates: a holder of lab:facility only,
 * so nobody is shown a partial count dressed as a whole. Counts, codes and minutes only - patient ids ride along on the
 * rejected / critical / pending rows because the drawn reports name the patient record to open. Money is NOT here: prices
 * and payments live in billing (M19), so the Money report carries the verified-test counts and says so (available=false).
 * The section of a test is the one its catalogue version carries (sectionCode); a test without one is counted under null, never
 * under an invented section. Every list that can be cut carries its full count beside it.
 */
public final class LabAggregateService {
 private final LabKernel k;

 public LabAggregateService(LabKernel k) { this.k = Objects.requireNonNull(k); }

 private static final int ROWS = 500;

 /** The SQL that keeps one section. The code is a setting of the transaction, never text inside the statement. */
 private record Section(boolean on) {
  private static final String SEL = " AND EXISTS (SELECT 1 FROM lab_order_items si JOIN lab_config_versions sc ON sc.tenant_id=si.tenant_id AND sc.facility_id=si.facility_id AND sc.config_id=si.test_config_id "
   + "WHERE sc.section_code=current_setting('app.lab_report_section',true) AND si.order_id=";
  /** Rows of an order that has at least one test of the section. */
  String order(String alias) { return on ? SEL + alias + ".order_id)" : ""; }
  /** Rows of one test of the section. */
  String test(String alias) { return on ? SEL + alias + ".order_id AND si.test_code=" + alias + ".test_code)" : ""; }
 }

 static Instant[] bounds(String period, ZoneId zone, Instant now) {
  LocalDate today = now.atZone(zone).toLocalDate();
  LocalDate start = switch (period) {
   case "WEEK" -> today.minusDays(today.getDayOfWeek().getValue() - 1);
   case "MONTH" -> today.withDayOfMonth(1);
   default -> today;
  };
  return new Instant[]{start.atStartOfDay(zone).toInstant(), now};
 }

 /** Without a hospital time zone (callers before V1178): UTC days. */
 public Map<String, Object> summary(TrustedAccessContext a, String period, Instant now) { return summary(a, period, ZoneOffset.UTC, now); }
 public Map<String, Object> summary(TrustedAccessContext a, String period, ZoneId zone, Instant now) {
  k.guard(a, "lab:read");
  if (!facilityWide(a)) throw new Refused("permission_denied");
  if (!"TODAY".equals(period) && !"WEEK".equals(period) && !"MONTH".equals(period)) throw new Refused("invalid_period");
  Instant[] b = bounds(period, zone, now);
  return summary(period, b[0], b[1], null, zone, now);
 }

 /** Chosen dates, both included, as {@code yyyy-MM-dd_yyyy-MM-dd}; at most one year. {@code section} null means every section. */
 public Map<String, Object> range(TrustedAccessContext a, String dates, String section, ZoneId zone, Instant now) {
  k.guard(a, "lab:read");
  if (!facilityWide(a)) throw new Refused("permission_denied");
  LocalDate first, last;
  try { first = LocalDate.parse(dates.substring(0, dates.indexOf('_'))); last = LocalDate.parse(dates.substring(dates.indexOf('_') + 1)); }
  catch (DateTimeParseException | IndexOutOfBoundsException e) { throw new Refused("invalid_period"); }
  if (last.isBefore(first) || first.isAfter(now.atZone(zone).toLocalDate()) || ChronoUnit.DAYS.between(first, last) > 366) throw new Refused("invalid_period");
  Instant end = last.plusDays(1).atStartOfDay(zone).toInstant();
  return summary("RANGE", first.atStartOfDay(zone).toInstant(), end.isAfter(now) ? now : end, section, zone, now);
 }

 /**
  * The dashboard tiles: today so far against yesterday up to the same hour, so the difference is fair at any time of day. In progress is
  * exactly the bench worklist its tile opens (LabOrderService.worklist): received samples of orders not validated yet. For yesterday an order validated since
  * then still counts; the validation of a later correction does not bring an order back.
  */
 public Map<String, Object> dayFigures(TrustedAccessContext a, ZoneId zone, Instant now) {
  k.guard(a, "lab:read");
  if (!facilityWide(a)) throw new Refused("permission_denied");
  var local = now.atZone(zone);
  Instant today = local.toLocalDate().atStartOfDay(zone).toInstant(), yesterday = local.toLocalDate().minusDays(1).atStartOfDay(zone).toInstant(), yesterdayNow = local.minusDays(1).toInstant();
  return k.tx(c -> {
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("timeZone", zone.getId());
   out.put("today", figures(c, today, now));
   out.put("previousDay", figures(c, yesterday, yesterdayNow));
   out.put("late", late(c, new Section(false), null, null, now).size());
   return out;
  });
 }
 private static Map<String, Object> figures(Connection c, Instant from, Instant at) throws java.sql.SQLException {
  return one(c, "SELECT (SELECT count(*) FROM lab_specimens s WHERE s.received_at>=? AND s.received_at<?),"
    + "(SELECT count(*) FROM lab_results r WHERE r.verified_at>=? AND r.verified_at<? AND r.amends_result_id IS NULL AND r.status IN ('VERIFIED','AMENDED')),"
    + "(SELECT count(*) FROM lab_specimens s JOIN lab_orders o ON o.order_id=s.order_id WHERE s.received_at<? AND s.status='RECEIVED' AND o.status<>'CANCELLED' AND (o.status<>'VERIFIED' OR EXISTS (SELECT 1 FROM lab_results v WHERE v.order_id=s.order_id AND v.amends_result_id IS NULL AND v.verified_at>=?))),"
    + "(SELECT count(*) FROM lab_orders o WHERE o.requested_at<? AND o.status<>'CANCELLED' AND NOT EXISTS (SELECT 1 FROM lab_results r WHERE r.order_id=o.order_id AND r.entered_at<?)),"
    // A correction of a verified result is a row of its own: counted apart, never as a second result (as in statistics.LaboratoryArea).
    + "(SELECT count(*) FROM lab_results r WHERE r.verified_at>=? AND r.verified_at<? AND r.amends_result_id IS NOT NULL AND r.status IN ('VERIFIED','AMENDED'))",
   LabRows.map("samplesReceived", "resultsVerified", "inProgress", "pending", "corrections"), from, at, from, at, at, at, at, at, from, at);
 }

 /**
  * Orders past their target and not released yet: STAT and urgent against the hospital's targets, a routine order only against the longest "ready in" its
  * tests carry in the catalogue (none set = never called late). The step says where the order waits. {@code from} null: whenever they were requested.
  */
 private static List<Map<String, Object>> late(Connection c, Section s, Instant from, Instant to, Instant now) throws java.sql.SQLException {
  var set = LabSettingsService.current(c);
  return query(c, "SELECT * FROM (SELECT o.order_id, o.patient_id, o.priority, o.status, o.requested_at, o.requesting_unit,"
    + "ARRAY(SELECT i.test_code FROM lab_order_items i WHERE i.order_id=o.order_id ORDER BY i.test_code) AS test_codes,"
    + "(SELECT sp.accession_no FROM lab_specimens sp WHERE sp.order_id=o.order_id AND sp.status<>'REJECTED' ORDER BY sp.created_at, sp.specimen_id LIMIT 1) AS accession_no,"
    + "floor(extract(epoch FROM (?::timestamptz - o.requested_at))/60)::int AS waited_minutes,"
    + "CASE o.priority WHEN 'STAT' THEN ?::int WHEN 'URGENT' THEN ?::int WHEN 'ASAP' THEN ?::int ELSE (SELECT max(cv.ready_in_minutes) FROM lab_order_items i JOIN lab_config_versions cv ON cv.config_id=i.test_config_id WHERE i.order_id=o.order_id) END AS target_minutes "
    + "FROM lab_orders o WHERE o.status<>'CANCELLED' AND NOT EXISTS (SELECT 1 FROM lab_reports p WHERE p.order_id=o.order_id) AND (?::timestamptz IS NULL OR o.requested_at>=?::timestamptz) AND (?::timestamptz IS NULL OR o.requested_at<?::timestamptz)" + s.order("o")
    + ") w WHERE w.waited_minutes > w.target_minutes ORDER BY (w.priority<>'STAT'), w.waited_minutes DESC, w.order_id",
   LabRows.map("orderId", "patientId", "priority", "status", "requestedAt", "requestingUnit", "testCodes", "accessionNo", "waitedMinutes", "targetMinutes"),
   now, set.statTurnaroundMinutes(), set.department().urgentTurnaroundMinutes(), set.department().urgentTurnaroundMinutes(), from, from, to, to);
 }

 /** The body of every report read; the callers above checked the capability and the facility-wide view. */
 private Map<String, Object> summary(String period, Instant from, Instant to, String section, ZoneId zone, Instant now) {
  final Section s = new Section(section != null);
  return k.tx(c -> {
   if (section != null) query(c, "SELECT set_config('app.lab_report_section', ?, true)", r -> r.getString(1), section);
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("period", period);
   out.put("periodStart", from.toString());
   out.put("periodEnd", to.toString());
   out.put("timeZone", zone.getId());
   out.put("sectionCode", section);
   var settings = LabSettingsService.current(c);
   out.put("statTurnaroundMinutes", settings.statTurnaroundMinutes());
   out.put("urgentTurnaroundMinutes", settings.department().urgentTurnaroundMinutes());

   var totals = one(c,
    "SELECT (SELECT count(*) FROM lab_orders o WHERE o.requested_at>=? AND o.requested_at<?" + s.order("o") + ") AS requested," +
    "(SELECT count(*) FROM lab_reports r WHERE r.released_at>=? AND r.released_at<?" + s.order("r") + ") AS released," +
    "(SELECT count(*) FROM lab_specimens s WHERE s.status='REJECTED' AND s.rejected_at>=? AND s.rejected_at<?" + s.order("s") + ") AS rejected," +
    "(SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (r.released_at - s.received_at))/60.0) FROM lab_reports r JOIN lab_specimens s ON s.order_id=r.order_id WHERE s.status='RECEIVED' AND r.released_at>=? AND r.released_at<? AND s.received_at<=r.released_at" + s.order("r") + ") AS median_minutes",
    LabRows.map("requested", "released", "rejected", "medianReceiptToReleaseMinutes"),
    from, to, from, to, from, to, from, to);
   out.put("totals", totals);
   // Where the request came from (V862): orders of the window by requesting unit; orders without one are counted as unit null.
   out.put("byRequestingUnit", query(c,
    "SELECT requesting_unit, count(*) AS orders, count(*) FILTER (WHERE status='VERIFIED') AS verified,"
    + "count(*) FILTER (WHERE priority='STAT') AS stat, count(*) FILTER (WHERE priority IN ('URGENT','ASAP')) AS urgent, count(*) FILTER (WHERE priority='ROUTINE') AS routine "
    + "FROM lab_orders o WHERE requested_at>=? AND requested_at<?" + s.order("o") + " GROUP BY requesting_unit ORDER BY orders DESC, requesting_unit",
    LabRows.map("requestingUnit", "orders", "verified", "stat", "urgent", "routine"), from, to));

   // Daily summary by section (drawing): each ordered test counts once, under the section its catalogue version carries.
   out.put("bySection", query(c,
    "WITH x AS (SELECT cv.section_code, o.status, " +
    "(SELECT min(p.released_at) FROM lab_reports p WHERE p.order_id=o.order_id) AS released_at, " +
    "(SELECT max(sp.received_at) FROM lab_specimens sp WHERE sp.order_id=o.order_id AND sp.specimen_type_code=cv.specimen_type_code AND sp.status='RECEIVED') AS received_at, " +
    "EXISTS (SELECT 1 FROM lab_specimens sp WHERE sp.order_id=o.order_id AND sp.specimen_type_code=cv.specimen_type_code AND sp.status='REJECTED') AS was_rejected " +
    "FROM lab_order_items i JOIN lab_orders o ON o.order_id=i.order_id JOIN lab_config_versions cv ON cv.config_id=i.test_config_id WHERE o.requested_at>=? AND o.requested_at<?" + s.test("i") + ") " +
    "SELECT section_code, count(*), count(*) FILTER (WHERE released_at IS NOT NULL), count(*) FILTER (WHERE released_at IS NULL AND status<>'CANCELLED'), count(*) FILTER (WHERE status='CANCELLED'), count(*) FILTER (WHERE was_rejected), " +
    "percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (released_at-received_at))/60.0) FILTER (WHERE released_at>=received_at) FROM x GROUP BY section_code ORDER BY section_code NULLS LAST",
    LabRows.map("sectionCode", "requested", "released", "waiting", "cancelled", "rejected", "medianReceiptToReleaseMinutes"), from, to));
   // Every section of the active catalogue, for the Section filter.
   out.put("sections", query(c, "SELECT DISTINCT section_code FROM lab_config_versions WHERE config_kind='TEST' AND status='ACTIVE' AND section_code IS NOT NULL ORDER BY section_code", r -> r.getString(1)));

   out.put("bySpecimenType", query(c,
    "SELECT s.specimen_type_code AS specimen_type, count(*) AS requested," +
    "count(*) FILTER (WHERE s.received_at>=? AND s.received_at<?) AS received," +
    "count(*) FILTER (WHERE s.status='REJECTED' AND s.rejected_at>=? AND s.rejected_at<?) AS rejected," +
    "(SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (r.released_at - s2.received_at))/60.0) FROM lab_reports r JOIN lab_specimens s2 ON s2.order_id=r.order_id AND s2.specimen_type_code=s.specimen_type_code WHERE r.released_at>=? AND r.released_at<?" + s.order("s2") + " AND s2.received_at IS NOT NULL AND s2.received_at<=r.released_at) AS median_minutes" +
    " FROM lab_specimens s WHERE s.created_at>=? AND s.created_at<?" + s.order("s") + " GROUP BY s.specimen_type_code ORDER BY requested DESC, specimen_type",
    LabRows.map("specimenTypeCode", "requested", "received", "rejected", "medianReceiptToReleaseMinutes"),
    from, to, from, to, from, to, from, to));

   // Tests done: ordered (orders in the window), entered, verified, abnormal, critical, cancelled - merged per test code.
   Map<String, Map<String, Object>> tests = new LinkedHashMap<>();
   var putTest = (java.util.function.Consumer<Map<String, Object>>) row -> tests.computeIfAbsent(String.valueOf(row.get("testCode")), x -> {
    Map<String, Object> m = new LinkedHashMap<>(); m.put("testCode", x);
    m.put("ordered", 0L); m.put("entered", 0L); m.put("verified", 0L); m.put("abnormal", 0L); m.put("critical", 0L); m.put("cancelled", 0L); m.put("notDone", 0L); m.put("corrections", 0L);
    return m; });
   for (var row : query(c, "SELECT i.test_code AS test_code, count(*) AS n FROM lab_order_items i JOIN lab_orders o ON o.order_id=i.order_id WHERE o.requested_at>=? AND o.requested_at<?" + s.test("i") + " GROUP BY i.test_code",
    LabRows.map("testCode", "n"), from, to)) { putTest.accept(row); tests.get(String.valueOf(row.get("testCode"))).put("ordered", row.get("n")); }
   for (var row : query(c, "SELECT r.test_code AS test_code, count(*) FILTER (WHERE r.status<>'SUPERSEDED') AS n FROM lab_results r WHERE r.entered_at>=? AND r.entered_at<?" + s.test("r") + " GROUP BY r.test_code",
    LabRows.map("testCode", "n"), from, to)) { putTest.accept(row); tests.get(String.valueOf(row.get("testCode"))).put("entered", row.get("n")); }
   for (var row : query(c, "SELECT r.test_code AS test_code, count(*) FILTER (WHERE r.amends_result_id IS NULL) AS verified, count(*) FILTER (WHERE r.amends_result_id IS NULL AND r.interpretation IN ('OUTSIDE_REFERENCE','CRITICAL_LOW','CRITICAL_HIGH')) AS abnormal, count(*) FILTER (WHERE r.amends_result_id IS NULL AND r.interpretation IN ('CRITICAL_LOW','CRITICAL_HIGH')) AS critical, count(*) FILTER (WHERE r.amends_result_id IS NOT NULL) AS corrections FROM lab_results r WHERE r.verified_at>=? AND r.verified_at<? AND r.status IN ('VERIFIED','AMENDED')" + s.test("r") + " GROUP BY r.test_code",
    LabRows.map("testCode", "verified", "abnormal", "critical", "corrections"), from, to)) {
    putTest.accept(row); var m = tests.get(String.valueOf(row.get("testCode")));
    m.put("verified", row.get("verified")); m.put("abnormal", row.get("abnormal")); m.put("critical", row.get("critical")); m.put("corrections", row.get("corrections")); }
   for (var row : query(c, "SELECT i.test_code AS test_code, count(*) AS n FROM lab_order_items i JOIN lab_orders o ON o.order_id=i.order_id WHERE o.status='CANCELLED' AND o.requested_at>=? AND o.requested_at<?" + s.test("i") + " GROUP BY i.test_code",
    LabRows.map("testCode", "n"), from, to)) { putTest.accept(row); tests.get(String.valueOf(row.get("testCode"))).put("cancelled", row.get("n")); }
   // Not done (drawn Tests done report): items of orders in the window that were cancelled, or whose specimen was rejected
   // and no replacement specimen was collected. One count per order item.
   for (var row : query(c, "SELECT i.test_code AS test_code, count(*) AS n FROM lab_order_items i JOIN lab_orders o ON o.order_id=i.order_id WHERE o.requested_at>=? AND o.requested_at<? AND ("
    + "o.status='CANCELLED' OR (EXISTS (SELECT 1 FROM lab_specimens s WHERE s.order_id=o.order_id AND s.status='REJECTED') AND NOT EXISTS (SELECT 1 FROM lab_specimens s2 WHERE s2.order_id=o.order_id AND s2.replaces_specimen_id IS NOT NULL AND s2.collected_at IS NOT NULL))"
    + ")" + s.test("i") + " GROUP BY i.test_code",
    LabRows.map("testCode", "n"), from, to)) { putTest.accept(row); tests.get(String.valueOf(row.get("testCode"))).put("notDone", row.get("n")); }
   // The name and section each code has in the active catalogue; null when the test is no longer in it. Billing totals by test code group by the same section.
   Map<String, String[]> catalogue = new HashMap<>();
   for (String[] row : query(c, "SELECT test_code, display, section_code FROM lab_config_versions WHERE config_kind='TEST' AND status='ACTIVE'", r -> new String[]{r.getString(1), r.getString(2), r.getString(3)})) catalogue.put(row[0], row);
   for (var m : tests.values()) { String[] cat = catalogue.get(String.valueOf(m.get("testCode"))); m.put("testName", cat == null ? null : cat[1]); m.put("sectionCode", cat == null ? null : cat[2]); }
   var byTest = new ArrayList<>(tests.values());
   byTest.sort((x, y) -> {
    long vx = ((Number) x.get("verified")).longValue(), vy = ((Number) y.get("verified")).longValue();
    return vx != vy ? Long.compare(vy, vx) : String.valueOf(x.get("testCode")).compareTo(String.valueOf(y.get("testCode"))); });
   out.put("byTest", byTest);

   out.put("timeByPriority", query(c,
    "WITH per_order AS (SELECT o.order_id, o.priority, o.requested_at, min(s.collected_at) AS collected, min(s.received_at) AS received, " +
    "min(r.entered_at) AS entered, max(r.verified_at) AS verified FROM lab_orders o LEFT JOIN lab_specimens s ON s.order_id=o.order_id " +
    "LEFT JOIN lab_results r ON r.order_id=o.order_id AND r.status IN ('VERIFIED','AMENDED') WHERE o.requested_at>=? AND o.requested_at<?" + s.order("o") + " GROUP BY o.order_id, o.priority, o.requested_at), " +
    "rel AS (SELECT p.*, (SELECT min(rp.released_at) FROM lab_reports rp WHERE rp.order_id=p.order_id) AS released FROM per_order p) " +
    "SELECT priority AS priority, count(*) AS orders," +
    "percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (collected-requested_at))/60.0) AS request_to_collect," +
    "percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (received-collected))/60.0) AS collect_to_receive," +
    "percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (entered-received))/60.0) AS receive_to_result," +
    "percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (verified-entered))/60.0) AS result_to_verify," +
    "percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (released-verified))/60.0) AS verify_to_release," +
    "percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (released-requested_at))/60.0) AS total," +
    "CASE WHEN priority IN ('STAT','URGENT','ASAP') THEN (100.0*count(*) FILTER (WHERE released IS NOT NULL AND released-requested_at<=make_interval(secs=>CASE WHEN priority='STAT' THEN ?::int ELSE ?::int END)) / nullif(count(*) FILTER (WHERE released IS NOT NULL),0)) END AS within_target_pct " +
    "FROM rel GROUP BY priority ORDER BY priority LIMIT 10",
    LabRows.map("priority", "orders", "requestToCollectMinutes", "collectToReceiveMinutes", "receiveToResultMinutes", "resultToVerifyMinutes", "verifyToReleaseMinutes", "totalMinutes", "withinTargetPct"),
    from, to, settings.statTurnaroundMinutes() * 60, settings.department().urgentTurnaroundMinutes() * 60));

   out.put("late", late(c, s, from, to, now));

   String pendingSql = "SELECT o.order_id, o.patient_id, o.priority, o.status, o.requested_at," +
    "(SELECT string_agg(DISTINCT i.test_code, ', ') FROM lab_order_items i WHERE i.order_id=o.order_id) AS test_codes," +
    "(SELECT s.accession_no FROM lab_specimens s WHERE s.order_id=o.order_id ORDER BY s.created_at, s.specimen_id LIMIT 1) AS accession_no" +
    " FROM lab_orders o WHERE o.status NOT IN ('VERIFIED','CANCELLED') AND o.requested_at>=? AND o.requested_at<?" + s.order("o") + " ORDER BY o.requested_at ASC LIMIT " + ROWS;
   var pending = query(c, pendingSql, LabRows.map("orderId", "patientId", "priority", "status", "requestedAt", "testCodes", "accessionNo"), from, to);
   out.put("pending", pending);
   out.put("pendingTotal", one(c, "SELECT count(*) FROM lab_orders o WHERE o.status NOT IN ('VERIFIED','CANCELLED') AND o.requested_at>=? AND o.requested_at<?" + s.order("o"), r -> r.getLong(1), from, to));

   out.put("rejected", query(c,
    "SELECT s.rejected_at, s.accession_no, s.specimen_type_code, s.reject_reason_code, s.patient_id, s.rejected_by," +
    "(SELECT s2.collected_at FROM lab_specimens s2 WHERE s2.replaces_specimen_id=s.specimen_id AND s2.collected_at IS NOT NULL ORDER BY s2.collected_at, s2.specimen_id LIMIT 1) AS recollected_at," +
    "(SELECT o.requesting_unit FROM lab_orders o WHERE o.order_id=s.order_id) AS requesting_unit" +
    " FROM lab_specimens s WHERE s.status='REJECTED' AND s.rejected_at>=? AND s.rejected_at<?" + s.order("s") + " ORDER BY s.rejected_at DESC, s.specimen_id DESC LIMIT " + ROWS,
    LabRows.map("rejectedAt", "accessionNo", "specimenTypeCode", "reasonCode", "patientId", "rejectedBy", "recollectedAt", "requestingUnit"), from, to));
   // Count and share of each reason over the whole window, not over the rows above.
   out.put("rejectedReasons", query(c,
    "SELECT s.reject_reason_code, count(*), round(100.0*count(*)/sum(count(*)) OVER (),1) FROM lab_specimens s WHERE s.status='REJECTED' AND s.rejected_at>=? AND s.rejected_at<?" + s.order("s") + " GROUP BY s.reject_reason_code ORDER BY count(*) DESC, s.reject_reason_code",
    LabRows.map("reasonCode", "samples", "sharePct"), from, to));

   out.put("critical", query(c,
    "SELECT n.created_at, n.patient_id, n.recipient_id, n.interpretation, n.read_back_confirmed, n.acknowledged_at, n.escalated_at," +
    "r.test_code, r.analyte_code, r.value_numeric, r.value_text, r.unit," +
    "(SELECT count(*) FROM lab_critical_attempts a WHERE a.notification_id=n.notification_id) AS attempts" +
    " FROM lab_critical_notifications n JOIN lab_results r ON r.result_id=n.result_id WHERE n.created_at>=? AND n.created_at<?" + s.test("r") + " ORDER BY n.created_at DESC, n.notification_id DESC LIMIT " + ROWS,
    LabRows.map("criticalAt", "patientId", "recipientId", "interpretation", "readBackConfirmed", "acknowledgedAt", "escalatedAt", "testCode", "analyteCode", "valueNumeric", "valueText", "unit", "attempts"), from, to));
   out.put("criticalTotal", one(c, "SELECT count(*) FROM lab_critical_notifications n JOIN lab_results r ON r.result_id=n.result_id WHERE n.created_at>=? AND n.created_at<?" + s.test("r"), r -> r.getLong(1), from, to));

   Map<String, Map<String, Object>> staff = new LinkedHashMap<>();
   String[][] staffQueries = {
    {"entered", "SELECT entered_by AS actor, count(*) AS n FROM lab_results r WHERE entered_at>=? AND entered_at<? AND status<>'SUPERSEDED'" + s.test("r") + " GROUP BY entered_by"},
    {"verified", "SELECT verified_by AS actor, count(*) AS n FROM lab_results r WHERE verified_at>=? AND verified_at<? AND verified_by IS NOT NULL AND amends_result_id IS NULL AND status IN ('VERIFIED','AMENDED')" + s.test("r") + " GROUP BY verified_by"},
    {"corrections", "SELECT verified_by AS actor, count(*) AS n FROM lab_results r WHERE verified_at>=? AND verified_at<? AND verified_by IS NOT NULL AND amends_result_id IS NOT NULL AND status IN ('VERIFIED','AMENDED')" + s.test("r") + " GROUP BY verified_by"},
    {"collected", "SELECT collected_by AS actor, count(*) AS n FROM lab_specimens s WHERE collected_at>=? AND collected_at<? AND collected_by IS NOT NULL" + s.order("s") + " GROUP BY collected_by"},
    {"received", "SELECT received_by AS actor, count(*) AS n FROM lab_specimens s WHERE received_at>=? AND received_at<? AND received_by IS NOT NULL" + s.order("s") + " GROUP BY received_by"},
    {"rejected", "SELECT rejected_by AS actor, count(*) AS n FROM lab_specimens s WHERE rejected_at>=? AND rejected_at<? AND rejected_by IS NOT NULL" + s.order("s") + " GROUP BY rejected_by"},
    {"criticalCalls", "SELECT attempted_by AS actor, count(*) AS n FROM lab_critical_attempts WHERE attempted_at>=? AND attempted_at<? GROUP BY attempted_by"}};
   for (String[] sq : staffQueries) {
    for (var row : query(c, sq[1], LabRows.map("actorId", "n"), from, to)) {
     String actor = String.valueOf(row.get("actorId"));
     var m = staff.computeIfAbsent(actor, x -> { Map<String, Object> mm = new LinkedHashMap<>();
      mm.put("actorId", x); for (String key : List.of("entered", "verified", "corrections", "collected", "received", "rejected", "criticalCalls")) mm.put(key, 0L); return mm; });
     m.put(sq[0], row.get("n"));
    }
   }
   var staffRows = new ArrayList<>(staff.values());
   staffRows.sort((x, y) -> {
    long tx = 0, ty = 0;
    for (var k2 : List.of("entered", "verified", "corrections", "collected", "received", "rejected", "criticalCalls")) {
     tx += ((Number) x.get(k2)).longValue(); ty += ((Number) y.get(k2)).longValue(); }
    return tx != ty ? Long.compare(ty, tx) : String.valueOf(x.get("actorId")).compareTo(String.valueOf(y.get("actorId"))); });
   LabOrderService.putStaffNames(c, staffRows, "actorId", "actorName");
   out.put("staff", staffRows);

   out.put("qc", query(c,
    "SELECT analyzer_code, count(*) AS runs, count(*) FILTER (WHERE outcome='PASSED') AS passed, count(*) FILTER (WHERE outcome='WARNING') AS warnings, count(*) FILTER (WHERE outcome='FAILED') AS failed, string_agg(DISTINCT action_taken, '; ') FILTER (WHERE action_taken IS NOT NULL) AS action_taken FROM lab_qc_runs WHERE recorded_at>=? AND recorded_at<? GROUP BY analyzer_code ORDER BY analyzer_code",
    LabRows.map("analyzerCode", "runs", "passed", "warnings", "failed", "actionTaken"), from, to));
   // The same runs by control level, with the name the daily control plan gives that control (null when it has none).
   out.put("qcByLevel", query(c,
    "SELECT q.analyzer_code, q.control_level, (SELECT p.control_name FROM lab_qc_plan_versions p WHERE p.analyzer_code=q.analyzer_code AND p.control_level=q.control_level ORDER BY p.version DESC LIMIT 1), " +
    "count(*), count(*) FILTER (WHERE q.outcome='PASSED'), count(*) FILTER (WHERE q.outcome='WARNING'), count(*) FILTER (WHERE q.outcome='FAILED'), string_agg(DISTINCT q.action_taken, '; ') FILTER (WHERE q.action_taken IS NOT NULL) " +
    "FROM lab_qc_runs q WHERE q.recorded_at>=? AND q.recorded_at<? GROUP BY q.analyzer_code, q.control_level ORDER BY q.analyzer_code, q.control_level",
    LabRows.map("analyzerCode", "controlLevel", "controlName", "runs", "passed", "warnings", "failed", "actionTaken"), from, to));

   Map<String, Object> money = new LinkedHashMap<>();
   money.put("available", false);
   money.put("reasonCode", "BILLING_NOT_IN_LAB_SERVICE");
   money.put("byTest", byTest);
   out.put("money", money);
   return out;
  });
 }
}
