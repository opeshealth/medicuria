package org.medicuria.operations;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.*;
import org.medicuria.operations.api.FacilitySettingValues;
import org.medicuria.operations.api.LedgerBalances;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Reads behind the drawn stock office pages (7-stock-office.html) whose figures no service gave: see {@link StockOfficeReadsApi}.
 * <ul>
 *  <li>Only recorded rows are used. A second figure nobody entered is null ("Waiting"), never zero; stock without a cost is counted apart.</li>
 *  <li>Money stays in minor units and is never added across currencies.</li>
 *  <li>Months and days are the hospital's (facility time zone), not UTC.</li>
 *  <li>Every list gives the total of all matching records with one page of them, so nothing is cut silently.</li>
 *  <li>Medicines are not here: their stock and controlled register belong to the pharmacy (M13).</li>
 * </ul>
 * Runs in OperationsStore.scoped() (FORCE RLS, cell and facility from the verified grant). M21 and M22 are one module (OPS-ROOT); the finance
 * ledger is read only through its published {@link LedgerBalances}. The one write, a supplier invoice with its lines, goes through the
 * existing invoice command and writes its lines, audit and outbox rows in the same transaction.
 */
@Service
public class StockOfficeReadsService {
 private static final String S = "medicuria_operations.";
 private static final String CLASS = "COALESCE(NULLIF(i.fields->>'stockClass',''),'GENERAL_SUPPLIES')";
 private static final String STOCK_ITEM = "i.module_id='M22' AND i.record_type='STOCK_ITEM'";
 /** Cost of one unit of a balance row: the batch's own cost, else the item's weighted average (aliases l and c). */
 static final String COST = "COALESCE(l.unit_cost_minor::numeric,c.weighted_avg_minor)";
 static final String LOT_COST_JOINS = " LEFT JOIN " + S + "stock_lots l ON l.cell_id=b.cell_id AND l.facility_id=b.facility_id AND l.item_id=b.item_id AND l.lot_code=b.lot_code"
   + " LEFT JOIN " + S + "stock_item_costs c ON c.cell_id=b.cell_id AND c.facility_id=b.facility_id AND c.item_id=b.item_id";
 /** An order that nobody rejected or cancelled (alias o). */
 private static final String ORDER_ALIVE = "NOT EXISTS(SELECT 1 FROM " + S + "procurement_office_forms x WHERE x.cell_id=o.cell_id AND x.facility_id=o.facility_id"
   + " AND x.subject_id=o.item_id AND x.form_kind IN('ORDER_REJECTION','ORDER_CANCEL'))";
 private static final String ORDER_UNDECIDED = "NOT EXISTS(SELECT 1 FROM " + S + "procurement_office_forms x WHERE x.cell_id=o.cell_id AND x.facility_id=o.facility_id"
   + " AND x.subject_id=o.item_id AND x.form_kind IN('ORDER_APPROVAL','ORDER_REJECTION','ORDER_CANCEL'))";

 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 private final ProcurementService procurement;
 private final List<LedgerBalances> ledgers;
 private final FacilityZones zones;
 public StockOfficeReadsService(OperationsStore store, JdbcTemplate jdbc, ProcurementService procurement, List<LedgerBalances> ledgers,
   @Value("${medicuria.ops.facility-zone:}") String facilityZone) {
  this.store = Objects.requireNonNull(store); this.jdbc = Objects.requireNonNull(jdbc); this.procurement = Objects.requireNonNull(procurement);
  this.ledgers = List.copyOf(ledgers); this.zones = FacilityZones.operations(facilityZone);
 }

 // ---------------------------------------------------------------- helpers
 /** Read before the transaction opens: the zone may be asked from M02. */
 private String zone(OperationWorkflow.Actor a) {
  return zones.read(a.cell(), a.facility()).orElseThrow(() -> new WorkflowViolation("facility_zone_not_configured")).getId();
 }
 private static void page(int limit, int offset) {
  if (limit < 1 || limit > 200) throw new WorkflowViolation("invalid_limit");
  if (offset < 0 || offset > 1_000_000) throw new WorkflowViolation("invalid_range");
 }
 private static long num(Object o) { return o instanceof Number n ? n.longValue() : 0; }
 private static BigDecimal dec(Object o) { return o == null ? null : new BigDecimal(String.valueOf(o)); }
 /** A percentage with one decimal; null when there is nothing to divide by. */
 private static Double percent(long part, long whole) { return whole == 0 ? null : Math.round(part * 1000.0 / whole) / 10.0; }
 private static String like(String q) { return "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"; }
 private static Object[] args(Object[] first, Object... more) {
  Object[] out = Arrays.copyOf(first, first.length + more.length);
  System.arraycopy(more, 0, out, first.length, more.length);
  return out;
 }
 private static List<Map<String, Object>> slice(List<Map<String, Object>> rows, int limit, int offset) {
  return new ArrayList<>(rows.subList(Math.min(offset, rows.size()), Math.min(offset + limit, rows.size())));
 }
 private static Map<String, Object> answer(List<Map<String, Object>> items, long total, Map<String, Long> counts, int limit, int offset) {
  Map<String, Object> out = new LinkedHashMap<>();
  out.put("items", items); out.put("total", total); out.put("counts", counts); out.put("limit", limit); out.put("offset", offset);
  return out;
 }
 /** Rows (k, n) as a map from state to number. */
 private Map<String, Long> tally(String sql, Object... args) {
  Map<String, Long> out = new TreeMap<>();
  for (var r : jdbc.queryForList(sql, args)) out.merge(String.valueOf(r.get("k")), num(r.get("n")), Long::sum);
  return out;
 }

 // ---------------------------------------------------------------- S358 batches in every state
 private static final Map<String, String> BATCH_VIEWS = Map.of("ALL", "true", "AVAILABLE", "q.\"lotState\"='AVAILABLE'",
   "QUARANTINE", "q.\"lotState\"='QUARANTINE'", "RECALLED", "q.\"lotState\"='RECALLED'", "HELD", "q.\"lotState\"<>'AVAILABLE'",
   "EXPIRED", "q.\"expiryState\"='EXPIRED'", "EXPIRING", "q.\"expiryState\"='EXPIRING'", "CONTROLLED", "q.controlled");
 /**
  * Every batch still in stock, by bin, with its state: Recalled (an open recall holds it), Quarantine (held for any other reason) or
  * Available, and whether it is expired or expiring within the hospital's warning days. A quarantine is recorded as an open recall by the
  * drawn Quarantine form, so a recall started by that form (same batch, person and moment) is shown as Quarantine.
  */
 private static final String BATCHES = "SELECT i.id::text AS \"itemId\",i.fields->>'sku' AS sku,i.fields->>'title' AS title," + CLASS + " AS \"stockClass\","
   + "b.lot_code AS lot,b.bin_code AS bin,b.on_hand AS \"onHand\",b.reserved,b.held,(b.on_hand-b.reserved-b.held) AS available,"
   + "l.expiry_date AS expiry,l.expiry_date::text AS \"expiryDate\",(l.expiry_date-t.today) AS \"daysToExpiry\",COALESCE(l.use_first,false) AS \"useFirst\","
   + "COALESCE(i.fields->>'controlled','')='true' AS controlled,round(b.on_hand*" + COST + ")::bigint AS \"valueMinor\",trim(c.currency) AS currency,"
   + "h.reason AS \"heldReason\",CASE WHEN b.held>0 AND h.recalled THEN 'RECALLED' WHEN b.held>0 THEN 'QUARANTINE' ELSE 'AVAILABLE' END AS \"lotState\","
   + "CASE WHEN l.expiry_date IS NULL THEN 'NO_EXPIRY' WHEN l.expiry_date<t.today THEN 'EXPIRED' WHEN l.expiry_date<=t.today+?::int THEN 'EXPIRING' ELSE 'IN_DATE' END AS \"expiryState\""
   + " FROM " + S + "stock_balances b CROSS JOIN (SELECT (clock_timestamp() AT TIME ZONE ?)::date AS today) t"
   + " JOIN " + S + "items i ON i.cell_id=b.cell_id AND i.facility_id=b.facility_id AND i.id=b.item_id" + LOT_COST_JOINS
   + " LEFT JOIN LATERAL (SELECT bool_or(r.kind='RECALL' AND NOT EXISTS(SELECT 1 FROM " + S + "stock_office_forms f WHERE f.cell_id=r.cell_id AND f.facility_id=r.facility_id"
   + " AND f.form_kind='QUARANTINE' AND f.subject_ref=r.lot_code AND f.recorded_by=r.started_by"
   + " AND f.recorded_at BETWEEN r.created_at-interval '1 minute' AND r.created_at+interval '1 minute')) AS recalled,"
   + " (array_agg(r.reason ORDER BY r.created_at DESC))[1] AS reason FROM " + S + "stock_recall_holds rh JOIN " + S + "stock_recalls r ON r.recall_id=rh.recall_id"
   + " AND r.status='OPEN' WHERE rh.item_id=b.item_id AND rh.lot_code=b.lot_code AND rh.bin_code=b.bin_code) h ON true"
   + " WHERE b.cell_id=? AND b.facility_id=? AND b.on_hand>0";
 /** Batches in stock by view, with the count of every view and the value at risk. Needs m22:read. The nearest expiry comes first. */
 public Map<String, Object> batches(OperationWorkflow.Actor a, String view, String q, int limit, int offset) {
  a.require("m22:read"); page(limit, offset);
  String where = BATCH_VIEWS.get(view == null ? "ALL" : view);
  if (where == null) throw new WorkflowViolation("invalid_range");
  String zone = zone(a);
  return store.scoped(a, () -> {
   int warn = (int) FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", "expiry_warning_days");
   Object[] base = {warn, zone, a.cell(), a.facility()};
   String cte = "WITH q AS (" + BATCHES + ") ";
   Map<String, Long> counts = new LinkedHashMap<>();
   List<String> views = List.of("ALL", "AVAILABLE", "EXPIRED", "EXPIRING", "QUARANTINE", "RECALLED", "HELD", "CONTROLLED");
   var c = jdbc.queryForMap(cte + "SELECT " + String.join(",", views.stream()
     .map(v -> "count(*) FILTER (WHERE " + BATCH_VIEWS.get(v) + ") AS n_" + v.toLowerCase(Locale.ROOT)).toList()) + " FROM q", base);
   for (String v : views) counts.put(v, num(c.get("n_" + v.toLowerCase(Locale.ROOT))));
   String search = q == null ? "" : " AND (q.sku ILIKE ? OR q.title ILIKE ? OR q.lot ILIKE ? OR q.bin ILIKE ?)";
   Object[] searched = q == null ? base : args(base, like(q), like(q), like(q), like(q));
   Long total = jdbc.queryForObject(cte + "SELECT count(*) FROM q WHERE " + where + search, Long.class, searched);
   var rows = jdbc.queryForList(cte + "SELECT * FROM q WHERE " + where + search + " ORDER BY q.expiry NULLS LAST,q.lot,q.bin,q.\"itemId\" LIMIT ? OFFSET ?",
     args(searched, limit, offset));
   rows.forEach(r -> r.remove("expiry"));
   Map<String, Object> out = answer(rows, total == null ? 0 : total, counts, limit, offset);
   out.put("warningDays", warn);
   // Drawn tile "Value at risk": expired and expiring stock at its recorded cost, per currency.
   out.put("valueAtRisk", jdbc.queryForList(cte + "SELECT q.currency,sum(q.\"valueMinor\")::bigint AS \"valueMinor\" FROM q WHERE q.\"expiryState\" IN('EXPIRED','EXPIRING')"
     + " AND q.\"valueMinor\" IS NOT NULL AND q.currency IS NOT NULL GROUP BY q.currency ORDER BY 1", base));
   // Controlled medicines are listed by the pharmacy's own register; only stores items marked controlled are here.
   out.put("controlledMedicinesFrom", "PHARMACY");
   return out;
  });
 }

 // ---------------------------------------------------------------- S356 reorder
 /**
  * Ordered lines are counted in issue units: a line written in the item's purchase unit is multiplied by its pack factor (as at receipt),
  * a line written in any other unit is taken as it stands.
  */
 private static final String LINE_FACTOR = "(CASE WHEN p.pack_factor IS NOT NULL AND pl.unit=p.purchase_unit AND pl.unit IS DISTINCT FROM p.issue_unit THEN p.pack_factor ELSE 1 END)";
 /** The item of reorder level r is in use: a retired item (V1316) is never bought again. */
 private static final String IN_USE = "NOT EXISTS(SELECT 1 FROM medicuria_operations.stock_retirements z WHERE z.cell_id=r.cell_id AND z.facility_id=r.facility_id AND z.item_id=r.item_id AND z.restored_at IS NULL)";
 /** Also the plan of "Create requisition for all" (StockOfficeCommandsService), so the page and the requisitions never differ. Arguments: time zone, cell, facility. */
 static final String REORDER = "SELECT i.id::text AS \"itemId\",i.fields->>'sku' AS sku,i.fields->>'title' AS title," + CLASS + " AS \"stockClass\","
   + "COALESCE(p.issue_unit,i.fields->>'unit') AS unit,p.purchase_unit AS \"purchaseUnit\",COALESCE(p.pack_factor,1) AS factor,"
   + "r.reorder_point AS \"reorderPoint\",r.reorder_quantity AS \"reorderQuantity\",r.max_level AS \"maxLevel\",r.version,"
   + "av.n AS \"usableAvailable\",oo.n AS \"onOrder\",ar.n AS \"arriving\",(oo.n>0 OR rq.n>0) AS \"beingBought\",rq.n AS \"openRequisitions\","
   // Fills up to the maximum; without a maximum the hospital's own reorder quantity, both less what is already on order or arriving.
   + "GREATEST(CASE WHEN r.max_level IS NULL THEN r.reorder_quantity ELSE r.max_level-av.n END-oo.n-ar.n,0) AS \"suggestedQuantity\",c.weighted_avg_minor AS cost,trim(c.currency) AS currency"
   + " FROM " + S + "stock_reorder_levels r JOIN " + S + "items i ON i.cell_id=r.cell_id AND i.facility_id=r.facility_id AND i.id=r.item_id"
   + " LEFT JOIN " + S + "stock_item_profiles p ON p.cell_id=i.cell_id AND p.facility_id=i.facility_id AND p.item_id=i.id"
   + " LEFT JOIN " + S + "stock_item_costs c ON c.cell_id=i.cell_id AND c.facility_id=i.facility_id AND c.item_id=i.id"
   + " CROSS JOIN LATERAL (SELECT COALESCE(sum(b.on_hand-b.reserved-b.held),0)::bigint AS n FROM " + S + "stock_balances b LEFT JOIN " + S + "stock_lots l"
   + "  ON l.cell_id=b.cell_id AND l.facility_id=b.facility_id AND l.item_id=b.item_id AND l.lot_code=b.lot_code"
   + "  WHERE b.cell_id=i.cell_id AND b.facility_id=i.facility_id AND b.item_id=i.id AND (l.expiry_date IS NULL OR l.expiry_date>=(clock_timestamp() AT TIME ZONE ?)::date)) av"
   + " CROSS JOIN LATERAL (SELECT COALESCE(sum(GREATEST(pl.quantity-COALESCE((SELECT sum(medicuria_operations.m21_receipt_line_accepted(rl.cell_id,rl.facility_id,rl.receipt_id,rl.line_no,rl.quantity_accepted)) FROM " + S + "procurement_receipt_lines rl"
   + "  WHERE rl.cell_id=pl.cell_id AND rl.facility_id=pl.facility_id AND rl.item_id=pl.item_id AND rl.line_no=pl.line_no),0),0)*" + LINE_FACTOR + "),0)::bigint AS n"
   + "  FROM " + S + "procurement_lines pl JOIN " + S + "procurement_orders o ON o.cell_id=pl.cell_id AND o.facility_id=pl.facility_id AND o.item_id=pl.item_id"
   + "  WHERE pl.cell_id=i.cell_id AND pl.facility_id=i.facility_id AND pl.stock_item_id=i.id AND o.state='ORDERED' AND " + ORDER_ALIVE + ") oo"
   // Delivered and waiting for the inspection, or on the way between two places: not usable yet, and not to be bought a second time.
   + " CROSS JOIN LATERAL (SELECT (COALESCE((SELECT sum(h.quantity) FROM " + S + "stock_intake_holds h WHERE h.cell_id=i.cell_id AND h.facility_id=i.facility_id AND h.stock_item_id=i.id AND h.state='HELD'),0)"
   + "+COALESCE((SELECT sum(t.quantity) FROM " + S + "stock_transfers t WHERE t.cell_id=i.cell_id AND t.facility_id=i.facility_id AND t.item_id=i.id AND t.state='IN_TRANSIT'),0))::bigint AS n) ar"
   + " CROSS JOIN LATERAL (SELECT count(DISTINCT w.id) AS n FROM " + S + "procurement_lines pl JOIN " + S + "items w ON w.cell_id=pl.cell_id AND w.facility_id=pl.facility_id AND w.id=pl.item_id"
   + "  WHERE pl.cell_id=i.cell_id AND pl.facility_id=i.facility_id AND pl.stock_item_id=i.id AND w.module_id='M21' AND w.record_type='REQUISITION' AND w.status IN('SUBMITTED','APPROVED')) rq"
   + " WHERE r.cell_id=? AND r.facility_id=? AND av.n<=r.reorder_point AND " + IN_USE;
 /** Drawn Reorder: items at or below their reorder point, what is on order, what is suggested, and whether it is already being bought. */
 public Map<String, Object> reorderSuggestions(OperationWorkflow.Actor a, int limit, int offset) {
  a.require("m22:read"); page(limit, offset);
  String zone = zone(a);
  return store.scoped(a, () -> {
   Object[] base = {zone, a.cell(), a.facility()};
   String cte = "WITH q AS (" + REORDER + ") ";
   var counts = tally(cte + "SELECT CASE WHEN q.\"beingBought\" THEN 'BEING_BOUGHT' ELSE 'NOT_YET_BOUGHT' END AS k,count(*) AS n FROM q GROUP BY 1", base);
   var rows = jdbc.queryForList(cte + "SELECT * FROM q ORDER BY q.\"beingBought\",q.sku,q.\"itemId\" LIMIT ? OFFSET ?", args(base, limit, offset));
   for (var r : rows) {
    BigDecimal factor = dec(r.remove("factor")), cost = dec(r.remove("cost"));
    if (factor == null || factor.signum() <= 0) factor = BigDecimal.ONE;
    // Whole packs only, as drawn.
    BigDecimal packs = dec(r.get("suggestedQuantity")).divide(factor, 0, RoundingMode.CEILING);
    r.put("packFactor", factor); r.put("suggestedPacks", packs.longValue());
    r.put("suggestedValueMinor", cost == null ? null : packs.multiply(factor).multiply(cost).setScale(0, RoundingMode.HALF_UP).longValue());
   }
   return answer(rows, counts.values().stream().mapToLong(Long::longValue).sum(), counts, limit, offset);
  });
 }

 // ---------------------------------------------------------------- S323 to S328 reconciliations
 private static final Set<String> RECONCILIATIONS = Set.of("three-way-match", "ward-consumption", "controlled-register", "supplier-statements", "stock-and-accounts", "batch-trace");
 private static Map<String, Object> line(String key, Object title, Object sub, Object reference, Object first, Object second) {
  Map<String, Object> m = new LinkedHashMap<>();
  m.put("lineKey", key); m.put("title", title); m.put("sub", sub); m.put("reference", reference); m.put("a", dec(first)); m.put("b", dec(second));
  return m;
 }
 /** The form recorded last for each line of a page: an entered figure (drawn "Count the cupboard", "Enter account balance") or a reason. */
 private Map<String, Map<String, Object>> entered(OperationWorkflow.Actor a, String page, String kind) {
  Map<String, Map<String, Object>> out = new HashMap<>();
  for (var r : jdbc.queryForList("SELECT DISTINCT ON (subject_ref) subject_ref,fields->>'v' AS v,fields->>'why' AS why,recorded_by::text AS who,recorded_at::text AS happened,recorded_at AS ts"
    + " FROM " + S + "stock_office_forms WHERE cell_id=? AND facility_id=? AND page_code=? AND form_kind=? AND subject_ref IS NOT NULL ORDER BY subject_ref,recorded_at DESC",
    a.cell(), a.facility(), page, kind)) out.put((String) r.get("subject_ref"), r);
  return out;
 }
 private static BigDecimal figure(Map<String, Object> entry) {
  if (entry == null || entry.get("v") == null) return null;
  try { return new BigDecimal(String.valueOf(entry.get("v")).strip()); } catch (NumberFormatException e) { return null; }
 }
 /**
  * One drawn reconciliation: each line with its first figure (a), its second (b), for the three-way match a third (c), the difference, the
  * reason recorded for it and its state (WAITING while a figure is missing, BALANCED, DIFFERENCE, REASON_RECORDED). lineKey names the
  * line: the forms "enter a figure" and "Record reason" send it as their subject.
  */
 public Map<String, Object> reconciliation(OperationWorkflow.Actor a, String page, String state, String q, int limit, int offset) {
  a.require("m22:read"); page(limit, offset);
  if (page == null || !RECONCILIATIONS.contains(page)) throw new WorkflowViolation("not_found");
  if (state != null && !Set.of("WAITING", "BALANCED", "DIFFERENCE", "REASON_RECORDED").contains(state)) throw new WorkflowViolation("invalid_range");
  if (page.equals("three-way-match") || page.equals("supplier-statements")) a.require("m21:read");
  List<Map<String, Object>> rows = store.scoped(a, () -> switch (page) {
   case "three-way-match" -> threeWay(a);
   case "ward-consumption" -> ward(a);
   case "controlled-register" -> controlled(a);
   case "supplier-statements" -> statements(a, null);
   case "stock-and-accounts" -> stockValue(a);
   default -> batchTrace(a);
  });
  // The ledger is asked outside the stores transaction, through the billing module's published read.
  if (page.equals("stock-and-accounts")) for (Map<String, Object> r : rows) if (r.get("b") == null)
   for (LedgerBalances ledger : ledgers) {
    Optional<Long> v = ledger.balance(a, String.valueOf(r.get("reference")), String.valueOf(r.get("currency")));
    if (v.isPresent()) { r.put("b", BigDecimal.valueOf(v.get())); r.put("source", "LEDGER"); }
   }
  Map<String, Map<String, Object>> reasons = store.scoped(a, () -> entered(a, page, "RECONCILIATION_REASON"));
  Map<String, Long> counts = new LinkedHashMap<>();
  for (String k : List.of("DIFFERENCE", "REASON_RECORDED", "BALANCED", "WAITING")) counts.put(k, 0L);
  List<Map<String, Object>> shown = new ArrayList<>();
  String needle = q == null ? null : q.toLowerCase(Locale.ROOT);
  for (Map<String, Object> r : rows) {
   BigDecimal x = (BigDecimal) r.get("a"), y = (BigDecimal) r.get("b"), z = (BigDecimal) r.get("c");
   // As drawn: second less first; for the three-way match, when those agree, invoiced less received.
   BigDecimal d = y == null || x == null ? null : y.subtract(x);
   if (d != null && d.signum() == 0 && z != null) d = z.subtract(y);
   // Ordered and received agree but no invoice quantity is entered: the match is not finished, so it waits.
   boolean waits = d == null || (page.equals("three-way-match") && z == null && d.signum() == 0);
   Map<String, Object> why = reasons.get(String.valueOf(r.get("lineKey")));
   String st = waits ? "WAITING" : d.signum() == 0 ? "BALANCED" : why == null ? "DIFFERENCE" : "REASON_RECORDED";
   r.put("difference", d); r.put("state", st);
   r.put("reason", why == null ? null : why.get("why")); r.put("reasonBy", why == null ? null : why.get("who"));
   counts.merge(st, 1L, Long::sum);
   if ((state == null || state.equals(st)) && (needle == null || (r.get("title") + " " + r.get("sub") + " " + r.get("reference")).toLowerCase(Locale.ROOT).contains(needle))) shown.add(r);
  }
  Map<String, Object> out = answer(slice(shown, limit, offset), shown.size(), counts, limit, offset);
  out.put("page", page); out.put("lines", rows.size()); out.put("withoutReason", counts.get("DIFFERENCE"));
  if (page.equals("controlled-register")) out.put("controlledMedicinesFrom", "PHARMACY");
  return out;
 }
 /** Quantities ordered, received (accepted) and invoiced, line by line, for orders with a goods receipt. Invoiced is null until lines are entered. */
 private List<Map<String, Object>> threeWay(OperationWorkflow.Actor a) {
  List<Map<String, Object>> out = new ArrayList<>();
  for (var r : jdbc.queryForList("SELECT pl.item_id::text AS item,pl.line_no,pl.description,pl.unit,o.purchase_ref,pl.quantity,g.accepted,vl.quantity AS invoiced,"
    + "s.fields->>'title' AS supplier FROM " + S + "procurement_orders o"
    + " JOIN " + S + "procurement_lines pl ON pl.cell_id=o.cell_id AND pl.facility_id=o.facility_id AND pl.item_id=o.item_id"
    + " LEFT JOIN LATERAL (SELECT COALESCE(sum(medicuria_operations.m21_receipt_line_accepted(rl.cell_id,rl.facility_id,rl.receipt_id,rl.line_no,rl.quantity_accepted)),0)::bigint AS accepted FROM " + S + "procurement_receipt_lines rl WHERE rl.cell_id=pl.cell_id"
    + "  AND rl.facility_id=pl.facility_id AND rl.item_id=pl.item_id AND rl.line_no=pl.line_no) g ON true"
    + " LEFT JOIN " + S + "procurement_invoice_lines vl ON vl.cell_id=pl.cell_id AND vl.facility_id=pl.facility_id AND vl.item_id=pl.item_id AND vl.line_no=pl.line_no"
    + " LEFT JOIN " + S + "items s ON s.cell_id=o.cell_id AND s.facility_id=o.facility_id AND s.id::text=o.supplier_ref AND s.record_type='SUPPLIER'"
    + " WHERE o.cell_id=? AND o.facility_id=? AND EXISTS(SELECT 1 FROM " + S + "procurement_receipts r WHERE r.cell_id=o.cell_id AND r.facility_id=o.facility_id AND r.item_id=o.item_id)"
    + " ORDER BY o.ordered_at DESC,o.purchase_ref,pl.line_no", a.cell(), a.facility())) {
   Map<String, Object> m = line(r.get("item") + ":" + r.get("line_no"), r.get("description"), r.get("supplier"), r.get("purchase_ref"), r.get("quantity"), r.get("accepted"));
   m.put("c", dec(r.get("invoiced"))); m.put("unit", r.get("unit")); m.put("itemId", r.get("item")); m.put("lineNo", r.get("line_no"));
   out.add(m);
  }
  return out;
 }
 /** Par level against what is in the cupboard, with what was issued to the department less what came back. */
 private List<Map<String, Object>> ward(OperationWorkflow.Actor a) {
  List<Map<String, Object>> out = new ArrayList<>();
  for (var r : jdbc.queryForList("SELECT p.par_id::text AS par,p.unit_code,p.item_id::text AS item,p.par_quantity,p.cupboard_quantity,i.fields->>'sku' AS sku,i.fields->>'title' AS title,"
    + "COALESCE((SELECT sum(CASE WHEN c.kind='ISSUE' THEN m.quantity ELSE -m.quantity END) FROM " + S + "stock_custody_records c JOIN " + S + "stock_movements m"
    + "  ON m.movement_id=c.movement_id AND m.cell_id=c.cell_id AND m.facility_id=c.facility_id WHERE c.cell_id=p.cell_id AND c.facility_id=p.facility_id"
    + "  AND c.unit_ref=p.unit_code AND c.item_id=p.item_id),0)::bigint AS issued"
    + " FROM " + S + "stock_par_levels p JOIN " + S + "items i ON i.cell_id=p.cell_id AND i.facility_id=p.facility_id AND i.id=p.item_id"
    + " WHERE p.cell_id=? AND p.facility_id=? AND p.active ORDER BY p.unit_code,i.fields->>'sku',p.par_id", a.cell(), a.facility())) {
   Map<String, Object> m = line((String) r.get("par"), r.get("title"), r.get("sku"), r.get("unit_code"), r.get("par_quantity"), r.get("cupboard_quantity"));
   m.put("unitCode", r.get("unit_code")); m.put("itemId", r.get("item")); m.put("issued", r.get("issued"));
   out.add(m);
  }
  return out;
 }
 /**
  * Register balance against the counted cupboard, for stores items marked controlled. The count is compared with the balance the register
  * had when it was counted, so an issue made after the count is not reported as a missing item. balanceNow is the register today.
  */
 private List<Map<String, Object>> controlled(OperationWorkflow.Actor a) {
  var counted = entered(a, "controlled-register", "RECONCILIATION_ENTRY");
  List<Map<String, Object>> out = new ArrayList<>();
  for (var r : jdbc.queryForList("SELECT i.id,i.fields->>'sku' AS sku,i.fields->>'title' AS title,COALESCE((SELECT sum(b.on_hand) FROM " + S + "stock_balances b WHERE b.cell_id=i.cell_id"
    + " AND b.facility_id=i.facility_id AND b.item_id=i.id),0)::bigint AS on_hand FROM " + S + "items i WHERE i.cell_id=? AND i.facility_id=? AND " + STOCK_ITEM
    + " AND i.fields->>'controlled'='true' ORDER BY i.fields->>'sku',i.id", a.cell(), a.facility())) {
   String key = String.valueOf(r.get("id"));
   Map<String, Object> e = counted.get(key);
   long now = num(r.get("on_hand")), then = now;
   if (figure(e) != null) {
    Long since = jdbc.queryForObject("SELECT COALESCE(sum(" + StockOfficeService.SIGNED + "),0)::bigint FROM " + S + "stock_movements m WHERE m.cell_id=? AND m.facility_id=? AND m.item_id=?"
      + " AND m.occurred_at>?", Long.class, a.cell(), a.facility(), r.get("id"), e.get("ts"));
    then = now - (since == null ? 0 : since);
   }
   Map<String, Object> m = line(key, r.get("title"), r.get("sku"), r.get("sku"), then, figure(e));
   m.put("itemId", key); m.put("balanceNow", now); m.put("countedAt", e == null ? null : e.get("happened")); m.put("countedBy", e == null ? null : e.get("who"));
   out.add(m);
  }
  return out;
 }
 /** What the supplier says we owe against our own figure: invoices, less credit notes received, less payments. One line per currency. */
 private List<Map<String, Object>> statements(OperationWorkflow.Actor a, UUID supplier) {
  var typed = entered(a, "supplier-statements", "RECONCILIATION_ENTRY");
  List<Map<String, Object>> out = new ArrayList<>();
  for (var r : jdbc.queryForList("WITH m AS (SELECT o.supplier_ref AS sr,v.currency AS cur,v.amount_minor::numeric AS inv,0::numeric AS cr,0::numeric AS paid FROM " + S + "procurement_invoices v"
    + "  JOIN " + S + "procurement_orders o ON o.cell_id=v.cell_id AND o.facility_id=v.facility_id AND o.item_id=v.item_id WHERE v.cell_id=? AND v.facility_id=?"
    // A credit note keeps no amount of its own: it is the returned quantity at the ordered price, and only once the note is received.
    + " UNION ALL SELECT o.supplier_ref,o.currency,0,t.quantity::numeric*pl.unit_price_minor,0 FROM " + S + "procurement_returns t"
    + "  JOIN " + S + "procurement_orders o ON o.cell_id=t.cell_id AND o.facility_id=t.facility_id AND o.item_id=t.item_id"
    + "  JOIN " + S + "procurement_lines pl ON pl.cell_id=t.cell_id AND pl.facility_id=t.facility_id AND pl.item_id=t.item_id AND pl.line_no=t.line_no"
    + "  WHERE t.cell_id=? AND t.facility_id=? AND t.credit_state='RECEIVED'"
    + " UNION ALL SELECT y.supplier_ref,y.currency,0,0,y.amount_minor FROM " + S + "procurement_supplier_payments y WHERE y.cell_id=? AND y.facility_id=?)"
    + " SELECT i.id::text AS id,i.fields->>'title' AS title,trim(m.cur) AS cur,COALESCE(sum(m.inv),0) AS inv,COALESCE(sum(m.cr),0) AS cr,COALESCE(sum(m.paid),0) AS paid"
    + " FROM " + S + "items i LEFT JOIN m ON m.sr=i.id::text WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M21' AND i.record_type='SUPPLIER' AND (?::uuid IS NULL OR i.id=?::uuid)"
    + " GROUP BY i.id,i.fields->>'title',trim(m.cur) ORDER BY i.fields->>'title',i.id,trim(m.cur)",
    a.cell(), a.facility(), a.cell(), a.facility(), a.cell(), a.facility(), a.cell(), a.facility(), supplier, supplier)) {
   String id = (String) r.get("id"), cur = (String) r.get("cur");
   // The supplier page's own "Enter statement total" (V980) and the entry on the reconciliation page: the later one counts.
   var total = jdbc.queryForList("SELECT amount_minor AS v,recorded_at AS ts,recorded_at::text AS happened,trim(currency) AS cur FROM " + S + "procurement_office_forms WHERE cell_id=? AND facility_id=?"
     + " AND subject_id=?::uuid AND form_kind='STATEMENT_TOTAL' AND (?::text IS NULL OR trim(currency)=?) ORDER BY recorded_at DESC LIMIT 1", a.cell(), a.facility(), id, cur, cur);
   String key = cur == null ? id : id + ":" + cur;
   Map<String, Object> e = typed.get(key);
   if (figure(e) == null || (!total.isEmpty() && ((java.sql.Timestamp) total.getFirst().get("ts")).after((java.sql.Timestamp) e.get("ts")))) e = total.isEmpty() ? null : total.getFirst();
   BigDecimal inv = dec(r.get("inv")), cr = dec(r.get("cr")), paid = dec(r.get("paid"));
   Map<String, Object> m = line(key, r.get("title"), null, "INVOICES_LESS_CREDIT_NOTES_AND_PAYMENTS", inv.subtract(cr).subtract(paid), figure(e));
   m.put("supplierId", id); m.put("currency", cur == null && !total.isEmpty() ? total.getFirst().get("cur") : cur);
   m.put("invoicedMinor", inv); m.put("creditedMinor", cr); m.put("paidMinor", paid); m.put("statementAt", e == null ? null : e.get("happened"));
   out.add(m);
  }
  return out;
 }
 /**
  * Stock value from the stores (quantity at recorded cost) against the finance account the hospital posts stock to (setting M22
  * stores_journal_inventory_account). A balance typed on the page counts first; otherwise the ledger's own balance fills the second figure.
  */
 private List<Map<String, Object>> stockValue(OperationWorkflow.Actor a) {
  String account = Long.toString(FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", "stores_journal_inventory_account"));
  var typed = entered(a, "stock-and-accounts", "RECONCILIATION_ENTRY");
  Long uncosted = jdbc.queryForObject("SELECT count(*) FROM " + S + "stock_balances b" + LOT_COST_JOINS + " WHERE b.cell_id=? AND b.facility_id=? AND b.on_hand>0"
    + " AND (" + COST + " IS NULL OR c.currency IS NULL)", Long.class, a.cell(), a.facility());
  List<Map<String, Object>> out = new ArrayList<>();
  // Goods on their way between two places still belong to the hospital, so the accounts hold them too.
  String owned = "(SELECT cell_id,facility_id,item_id,lot_code,on_hand FROM " + S + "stock_balances UNION ALL SELECT cell_id,facility_id,item_id,lot_code,quantity FROM " + S + "stock_transfers WHERE state='IN_TRANSIT') b";
  for (var r : jdbc.queryForList("SELECT trim(c.currency) AS cur,round(sum(b.on_hand*" + COST + "))::bigint AS v FROM " + owned + LOT_COST_JOINS
    + " WHERE b.cell_id=? AND b.facility_id=? AND b.on_hand>0 AND c.currency IS NOT NULL AND " + COST + " IS NOT NULL GROUP BY 1 ORDER BY 1", a.cell(), a.facility())) {
   String cur = (String) r.get("cur"), key = account + ":" + cur;
   Map<String, Object> e = typed.get(key);
   Map<String, Object> m = line(key, account, null, account, r.get("v"), figure(e));
   m.put("currency", cur); m.put("source", figure(e) == null ? null : "ENTERED"); m.put("batchesWithoutCost", uncosted == null ? 0 : uncosted);
   out.add(m);
  }
  return out;
 }
 /** Every batch that ever moved: the sum of its ledger against what is on the shelf. Held stock is still on the shelf, so it is not "waiting". */
 private List<Map<String, Object>> batchTrace(OperationWorkflow.Actor a) {
  List<Map<String, Object>> out = new ArrayList<>();
  for (var r : jdbc.queryForList("SELECT b.item_id::text AS item,b.lot_code,b.bin_code,b.on_hand,b.held,i.fields->>'sku' AS sku,i.fields->>'title' AS title," + CLASS + " AS cls,COALESCE(g.net,0) AS net"
    + " FROM " + S + "stock_balances b JOIN " + S + "items i ON i.cell_id=b.cell_id AND i.facility_id=b.facility_id AND i.id=b.item_id"
    + " LEFT JOIN (SELECT m.item_id,m.lot_code,m.bin_code,sum(" + StockOfficeService.SIGNED + ")::bigint AS net FROM " + S + "stock_movements m WHERE m.cell_id=? AND m.facility_id=?"
    + "  GROUP BY 1,2,3) g ON g.item_id=b.item_id AND g.lot_code=b.lot_code AND g.bin_code=b.bin_code"
    + " WHERE b.cell_id=? AND b.facility_id=? AND (g.item_id IS NOT NULL OR b.on_hand<>0) ORDER BY i.fields->>'sku',b.lot_code,b.bin_code", a.cell(), a.facility(), a.cell(), a.facility())) {
   String key = UUID.nameUUIDFromBytes((r.get("item") + "|" + r.get("lot_code") + "|" + r.get("bin_code")).getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();
   Map<String, Object> m = line(key, r.get("title"), r.get("sku"), r.get("lot_code"), r.get("net"), r.get("on_hand"));
   m.put("itemId", r.get("item")); m.put("lot", r.get("lot_code")); m.put("bin", r.get("bin_code")); m.put("held", r.get("held")); m.put("stockClass", r.get("cls"));
   out.add(m);
  }
  return out;
 }

 // ---------------------------------------------------------------- S360 count sheets
 private record Plan(String id, boolean planned, String kind, String store, String storeName, String scope, String by, java.sql.Timestamp at, Map<String, Map<String, Object>> lines) {}
 /** Capital letters without accents, so a category name and an item class code are compared the same way. */
 private static String fold(String s) {
  return s == null ? "" : java.text.Normalizer.normalize(s, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "").toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]+", "_").replaceAll("^_+|_+$", "");
 }
 /**
  * One row per count, as drawn, with its kind, store, category and number of lines. A planned count ("Plan a count") gathers the lines counted
  * in its store and category from the plan until the next plan of the same store and category; the latest plan also has the stock not counted
  * yet. Lines counted without a plan are grouped by day and counter. States: TO_COUNT, WAITING_APPROVAL, CLOSED. System figures are not
  * given here: counters never see them.
  */
 public Map<String, Object> countSheets(OperationWorkflow.Actor a, int limit, int offset) {
  a.require("m22:read"); page(limit, offset);
  ZoneId zone = ZoneId.of(zone(a));
  return store.scoped(a, () -> {
   Map<String, String> names = new HashMap<>(), binStore = new HashMap<>();
   for (var r : jdbc.queryForList("SELECT form_id::text AS id,fields->>'n' AS n FROM " + S + "stock_office_forms WHERE cell_id=? AND facility_id=? AND form_kind IN('STORE','CATEGORY') AND fields->>'n' IS NOT NULL", a.cell(), a.facility()))
    names.put((String) r.get("id"), (String) r.get("n"));
   for (var r : jdbc.queryForList("SELECT DISTINCT ON (upper(fields->>'b')) upper(fields->>'b') AS bin,subject_ref AS store FROM " + S + "stock_office_forms WHERE cell_id=? AND facility_id=? AND form_kind='BIN'"
     + " AND subject_ref IS NOT NULL AND fields->>'b' IS NOT NULL ORDER BY upper(fields->>'b'),recorded_at DESC", a.cell(), a.facility()))
    binStore.put((String) r.get("bin"), (String) r.get("store"));
   List<Plan> plans = new ArrayList<>();
   for (var r : jdbc.queryForList("SELECT form_id::text AS id,fields->>'kind' AS kind,fields->>'store' AS store,fields->>'scope' AS scope,recorded_by::text AS who,recorded_at FROM " + S + "stock_office_forms"
     + " WHERE cell_id=? AND facility_id=? AND form_kind='COUNT_PLAN' ORDER BY recorded_at DESC,form_id", a.cell(), a.facility())) {
    String kind = Set.of("FULL", "COMPLET").contains(fold((String) r.get("kind"))) ? "FULL" : "CYCLE";
    String scope = (String) r.get("scope");
    scope = scope == null ? null : names.getOrDefault(scope, scope);
    // A full count takes every category, whatever was picked (as drawn).
    if (kind.equals("FULL") || Set.of("", "ALL", "ALL_CATEGORIES", "TOUTES_LES_CATEGORIES").contains(fold(scope))) scope = null;
    String st = (String) r.get("store");
    plans.add(new Plan((String) r.get("id"), true, kind, st, st == null ? null : names.getOrDefault(st, st), scope, (String) r.get("who"), (java.sql.Timestamp) r.get("recorded_at"), new LinkedHashMap<>()));
   }
   Map<String, Plan> loose = new LinkedHashMap<>();
   for (var c : jdbc.queryForList("SELECT c.count_id::text AS id,c.item_id::text AS item,c.lot_code,c.bin_code,c.state,c.signed_by,c.requested_by::text AS who,c.requested_at," + CLASS + " AS cls,i.fields->>'category' AS cat"
     + " FROM " + S + "stock_counts c JOIN " + S + "items i ON i.cell_id=c.cell_id AND i.facility_id=c.facility_id AND i.id=c.item_id WHERE c.cell_id=? AND c.facility_id=? ORDER BY c.requested_at,c.count_id", a.cell(), a.facility())) {
    java.sql.Timestamp at = (java.sql.Timestamp) c.get("requested_at");
    String bin = binStore.get(String.valueOf(c.get("bin_code")).toUpperCase(Locale.ROOT));
    // Plans are newest first: the first one made before the count that covers it.
    Plan p = null;
    for (Plan x : plans) if (!x.at().after(at) && covers(x, bin, c)) { p = x; break; }
    if (p == null) {
     String key = at.toInstant().atZone(zone).toLocalDate() + "|" + c.get("who");
     p = loose.get(key);
     if (p == null) { p = new Plan((String) c.get("id"), false, "CYCLE", null, null, null, (String) c.get("who"), at, new LinkedHashMap<>()); loose.put(key, p); }
    }
    // A line counted again keeps its latest count.
    p.lines().put(place(c), c);
   }
   List<Map<String, Object>> stock = plans.isEmpty() ? List.of() : jdbc.queryForList("SELECT b.item_id::text AS item,b.lot_code,b.bin_code," + CLASS + " AS cls,i.fields->>'category' AS cat FROM " + S + "stock_balances b"
     + " JOIN " + S + "items i ON i.cell_id=b.cell_id AND i.facility_id=b.facility_id AND i.id=b.item_id WHERE b.cell_id=? AND b.facility_id=? AND b.on_hand>0", a.cell(), a.facility());
   // Only the latest plan of a store and category still has stock to count; an older one is finished by the plan that follows it.
   Set<String> seen = new HashSet<>(), current = new HashSet<>();
   for (Plan p : plans) if (seen.add(p.store() + "|" + p.scope())) current.add(p.id());
   List<Plan> all = new ArrayList<>(plans);
   all.addAll(loose.values());
   all.sort(Comparator.comparing(Plan::at).reversed().thenComparing(Plan::id));
   Map<String, Long> counts = new LinkedHashMap<>();
   for (String k : List.of("TO_COUNT", "WAITING_APPROVAL", "CLOSED", "CYCLE", "FULL")) counts.put(k, 0L);
   List<Map<String, Object>> rows = new ArrayList<>();
   for (Plan p : all) {
    long again = 0, waiting = 0;
    for (var c : p.lines().values()) {
     if ("REJECTED".equals(c.get("state"))) again++;                                         // sent back: count again
     else if ("PENDING".equals(c.get("state")) || c.get("signed_by") == null) waiting++;     // a second person has still to look or sign
    }
    long counted = p.lines().size() - again, open = 0;
    if (current.contains(p.id())) for (var b : stock)
     if (!p.lines().containsKey(place(b)) && covers(p, binStore.get(String.valueOf(b.get("bin_code")).toUpperCase(Locale.ROOT)), b)) open++;
    String state = again + open > 0 ? "TO_COUNT" : waiting > 0 ? "WAITING_APPROVAL" : "CLOSED";
    counts.merge(state, 1L, Long::sum); counts.merge(p.kind(), 1L, Long::sum);
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("sheetId", p.id()); m.put("reference", ref("SC", p.id())); m.put("planned", p.planned());
    m.put("kind", p.kind()); m.put("storeId", p.store()); m.put("store", p.storeName()); m.put("scope", p.scope());
    m.put("plannedAt", p.at().toInstant().toString()); m.put("plannedBy", p.by()); m.put("lines", p.lines().size() + open); m.put("counted", counted);
    m.put("state", state); m.put("countIds", p.lines().values().stream().map(c -> c.get("id")).toList());
    rows.add(m);
   }
   return answer(slice(rows, limit, offset), rows.size(), counts, limit, offset);
  });
 }
 private static String place(Map<String, Object> row) { return row.get("item") + "|" + row.get("lot_code") + "|" + row.get("bin_code"); }
 private static boolean covers(Plan p, String store, Map<String, Object> row) {
  if (p.store() != null && !p.store().equals(store)) return false;
  return p.scope() == null || fold(p.scope()).equals(fold((String) row.get("cls"))) || fold(p.scope()).equals(fold((String) row.get("cat")));
 }

 // ---------------------------------------------------------------- S340 approvals
 private static Map<String, Object> waiting(String kind, Object id, Object reference, Object what, Object by, Object value, Object currency, Object since, boolean urgent) {
  Map<String, Object> m = new LinkedHashMap<>();
  m.put("kind", kind); m.put("id", String.valueOf(id)); m.put("reference", reference); m.put("what", what); m.put("askedBy", by == null ? null : String.valueOf(by));
  m.put("valueMinor", value); m.put("currency", currency == null ? null : String.valueOf(currency).trim()); m.put("since", since); m.put("urgent", urgent);
  return m;
 }
 private static String ref(String prefix, Object id) { return prefix + "-" + String.valueOf(id).substring(0, 8).toUpperCase(Locale.ROOT); }
 /**
  * Drawn "Approval queue": everything waiting for the viewer's decision, with who asked and the value. The viewer's own records are listed only where the hospital lets one person ask and decide. Each
  * kind appears only when the viewer holds the permission its decision needs; the deciding command checks everything again. askedBy is the
  * staff account: the screen shows the name from the staff directory. A value is null when no cost is recorded.
  */
 public Map<String, Object> approvals(OperationWorkflow.Actor a) {
  a.require("m22:read");
  Set<String> may = Set.copyOf(a.permissions());
  return store.scoped(a, () -> {
   List<Map<String, Object>> out = new ArrayList<>();
   // The decisions of the stores wait for whoever holds a job the hospital picked (M22 stock_decision_approvers), not for one fixed right.
   boolean decides = StockApprovers.job(jdbc, a, StockApprovers.DECISION) != null;
   if (may.contains("m22:approve")) for (var r : jdbc.queryForList("SELECT r.request_no,r.unit_code,r.requested_by,r.priority,COALESCE(r.submitted_at,r.created_at)::text AS since,x.n,x.v,x.cur"
     + " FROM " + S + "stock_requests r CROSS JOIN LATERAL (SELECT count(*) AS n,CASE WHEN count(DISTINCT c.currency)=1 THEN round(sum(l.quantity_requested*c.weighted_avg_minor))::bigint END AS v,min(c.currency) AS cur"
     + "  FROM " + S + "stock_request_lines l LEFT JOIN " + S + "stock_item_costs c ON c.cell_id=l.cell_id AND c.facility_id=l.facility_id AND c.item_id=l.stock_item_id WHERE l.request_id=r.request_id) x"
     + " WHERE r.cell_id=? AND r.facility_id=? AND r.status='SUBMITTED' AND (r.requested_by<>?" + own("r", SecondPerson.REQUEST) + ")", a.cell(), a.facility(), a.actor())) {
    Map<String, Object> m = waiting("REQUEST", r.get("request_no"), r.get("request_no"), r.get("unit_code"), r.get("requested_by"), r.get("v"), r.get("cur"), r.get("since"), !"ROUTINE".equals(r.get("priority")));
    m.put("lines", r.get("n")); out.add(m);
   }
   if (may.contains("m21:approve")) {
    for (var r : jdbc.queryForList("SELECT i.id,i.fields->>'title' AS title,i.fields->>'description' AS why,i.created_by,i.fields->>'amountMinor' AS v,i.fields->>'currency' AS cur,i.updated_at::text AS since"
      + " FROM " + S + "items i LEFT JOIN " + S + "m21_requisition_signatures s ON s.cell_id=i.cell_id AND s.facility_id=i.facility_id AND s.item_id=i.id"
      + " WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M21' AND i.record_type='REQUISITION' AND i.status='SUBMITTED' AND (i.created_by<>? OR medicuria_operations.hospital_setting(i.cell_id,i.facility_id,'M21','" + SecondPerson.APPROVAL + "',1)=0) AND (s.signer IS NULL OR s.signer<>? OR medicuria_operations.hospital_setting(i.cell_id,i.facility_id,'M21','" + SecondPerson.SIGNATURES + "',1)=0)"
      + " AND NOT EXISTS(SELECT 1 FROM " + S + "procurement_conflict_declarations d WHERE d.cell_id=i.cell_id AND d.facility_id=i.facility_id AND d.item_id=i.id AND d.declarant=? AND d.conflict)",
      a.cell(), a.facility(), a.actor(), a.actor(), a.actor())) {
     BigDecimal v;
     try { v = dec(r.get("v")); } catch (NumberFormatException e) { v = null; }   // no usable amount recorded
     out.add(waiting("REQUISITION", r.get("id"), ref("PR", r.get("id")), r.get("why") == null ? r.get("title") : r.get("why"), r.get("created_by"), v, r.get("cur"), r.get("since"), false));
    }
    // The person who placed an order (its ORDER audit row) never sees it here.
    for (var r : jdbc.queryForList("SELECT o.item_id,o.purchase_ref,COALESCE(s.fields->>'title',o.supplier_ref) AS sup,o.amount_minor,o.currency,o.ordered_at::text AS since,e.actor_id FROM " + S + "procurement_orders o"
      + " LEFT JOIN " + S + "items s ON s.cell_id=o.cell_id AND s.facility_id=o.facility_id AND s.id::text=o.supplier_ref AND s.record_type='SUPPLIER'"
      + " LEFT JOIN LATERAL (SELECT y.actor_id FROM " + S + "audit_events y WHERE y.cell_id=o.cell_id AND y.facility_id=o.facility_id AND y.item_id=o.item_id AND y.action='ORDER' ORDER BY y.occurred_at DESC LIMIT 1) e ON true"
      + " WHERE o.cell_id=? AND o.facility_id=? AND o.state='ORDERED' AND " + ORDER_UNDECIDED + " AND e.actor_id IS DISTINCT FROM ?", a.cell(), a.facility(), a.actor()))
     out.add(waiting("ORDER", r.get("item_id"), r.get("purchase_ref"), r.get("sup"), r.get("actor_id"), r.get("amount_minor"), r.get("currency"), r.get("since"), false));
   }
   if (decides) {
    for (var r : jdbc.queryForList("SELECT h.hold_id,g.receipt_ref,h.lot_code,h.quantity,h.received_by,h.created_at::text AS since,i.fields->>'title' AS title,h.stock_item_id::text AS item,round(h.quantity*" + COST + ")::bigint AS v,c.currency"
      + " FROM " + S + "stock_intake_holds h JOIN " + S + "procurement_receipts g ON g.cell_id=h.cell_id AND g.facility_id=h.facility_id AND g.receipt_id=h.receipt_id"
      + " JOIN " + S + "stock_balances b ON b.cell_id=h.cell_id AND b.facility_id=h.facility_id AND b.item_id=h.stock_item_id AND b.lot_code=h.lot_code AND b.bin_code=h.bin_code"
      + " JOIN " + S + "items i ON i.cell_id=h.cell_id AND i.facility_id=h.facility_id AND i.id=h.stock_item_id" + LOT_COST_JOINS
      + " WHERE h.cell_id=? AND h.facility_id=? AND h.state='HELD' AND (h.received_by<>?" + own("h", SecondPerson.CHECK) + ")"
      // Goods that expire soon and wait for one named person are the work of that person only.
      + " AND NOT EXISTS(SELECT 1 FROM " + S + "procurement_receipt_lines l WHERE l.cell_id=h.cell_id AND l.facility_id=h.facility_id AND l.receipt_id=h.receipt_id"
      + " AND l.line_no=h.line_no AND l.short_dated_rule='" + ShortDatedDelivery.CONFIRMS + "' AND l.short_dated_approved_by<>?)", a.cell(), a.facility(), a.actor(), a.actor())) {
     Map<String, Object> m = waiting("INSPECTION", r.get("hold_id"), r.get("receipt_ref"), r.get("title"), r.get("received_by"), r.get("v"), r.get("currency"), r.get("since"), false);
     m.put("itemId", r.get("item")); m.put("lot", r.get("lot_code")); m.put("quantity", r.get("quantity")); out.add(m);
    }
    decisions(a, out, "ADJUSTMENT", "ADJ", "adjustment_id", "stock_adjustments", "x.quantity", "x.reason_code", "x.requested_at", "x.state='PENDING'");
    decisions(a, out, "COUNT", "SC", "count_id", "stock_counts", "abs(x.counted_on_hand-x.expected_on_hand)", "x.state", "x.requested_at", "(x.state='PENDING' OR (x.state='REVIEWED' AND x.signed_by IS NULL))");
    // Gifts and loans wait for the same people. They hold no stock yet, so they are read from their own registers, with the value the gift declared.
    for (var r : jdbc.queryForList("SELECT x.donation_id,x.item_title,x.donor,x.quantity,x.value_minor,x.currency,x.received_by,x.received_at::text AS since FROM " + S + "stock_donations x"
      + " WHERE x.cell_id=? AND x.facility_id=? AND x.status='RECEIVED' AND (x.received_by<>?" + own("x", SecondPerson.EXIT) + ")", a.cell(), a.facility(), a.actor())) {
     Map<String, Object> m = waiting("DONATION", r.get("donation_id"), ref("DON", r.get("donation_id")), r.get("item_title"), r.get("received_by"), r.get("value_minor"), r.get("currency"), r.get("since"), false);
     m.put("quantity", r.get("quantity")); m.put("reason", r.get("donor")); out.add(m);
    }
    for (var r : jdbc.queryForList("SELECT x.loan_id,x.item_title,x.counterparty,x.kind,x.quantity,x.requested_by,x.created_at::text AS since FROM " + S + "stock_loans x"
      + " WHERE x.cell_id=? AND x.facility_id=? AND x.status='PENDING_APPROVAL' AND (x.requested_by<>?" + own("x", SecondPerson.EXIT) + ")", a.cell(), a.facility(), a.actor())) {
     Map<String, Object> m = waiting("LOAN", r.get("loan_id"), ref("LOAN", r.get("loan_id")), r.get("item_title"), r.get("requested_by"), null, null, r.get("since"), false);
     m.put("quantity", r.get("quantity")); m.put("reason", r.get("counterparty")); out.add(m);
    }
   }
   // A closed month waits for the signature of a person the hospital picked for the month (M22 stock_month_approvers), not the one who closed it.
   if (StockApprovers.job(jdbc, a, StockApprovers.MONTH) != null)
    for (var r : jdbc.queryForList("SELECT x.period_id,x.period_month::text AS month,x.closed_by,x.closed_at::text AS since FROM " + S + "stock_periods x"
      + " WHERE x.cell_id=? AND x.facility_id=? AND x.state='CLOSED' AND x.signed_by IS NULL AND (x.closed_by<>?" + own("x", SecondPerson.MONTH) + ")", a.cell(), a.facility(), a.actor()))
     out.add(waiting("PERIOD", r.get("period_id"), String.valueOf(r.get("month")).substring(0, 7), r.get("month"), r.get("closed_by"), null, null, r.get("since"), false));
   // A disposal is decided with m22:adjust or m22:disposal_approve (StockOfficeService): the director sees it here too.
   if (decides || may.contains("m22:disposal_approve")) {
    decisions(a, out, "DISPOSAL", "DSP", "disposal_id", "stock_disposals", "x.quantity", "x.reason", "x.created_at", "x.status='REQUESTED'");
   }
   // Urgent first, then the longest waiting.
   out.sort(Comparator.comparing((Map<String, Object> m) -> !Boolean.TRUE.equals(m.get("urgent"))).thenComparing(m -> String.valueOf(m.get("since"))));
   Map<String, Long> counts = new LinkedHashMap<>();
   for (var m : out) counts.merge((String) m.get("kind"), 1L, Long::sum);
   Map<String, Object> ans = new LinkedHashMap<>();
   ans.put("items", out); ans.put("total", out.size()); ans.put("counts", counts);
   return ans;
  });
 }
 /** Where the hospital lets one person ask and decide (V1662, V1720 to V1724), the own record waits in the queue too, or nobody would find it. */
 private static String own(String row, String key) { return " OR " + S + "hospital_setting(" + row + ".cell_id," + row + ".facility_id,'M22','" + key + "',1)=0"; }
 /** Adjustments, counts and disposals share one shape: an item, a batch, a quantity and the person who asked. The SQL parts are constants above. */
 private void decisions(OperationWorkflow.Actor a, List<Map<String, Object>> out, String kind, String prefix, String id, String table, String quantity, String reason, String at, String where) {
  String own = own("x", switch (kind) { case "ADJUSTMENT" -> "adjustment_needs_second_person"; case "COUNT" -> SecondPerson.COUNT; default -> SecondPerson.EXIT; });
  for (var r : jdbc.queryForList("SELECT x." + id + " AS id,x.item_id::text AS item,x.lot_code,x.bin_code," + quantity + " AS q," + reason + " AS why," + at + "::text AS since,x.requested_by,i.fields->>'title' AS title,"
    + "round(" + quantity + "*" + COST + ")::bigint AS v,c.currency FROM " + S + table + " x"
    + " JOIN " + S + "stock_balances b ON b.cell_id=x.cell_id AND b.facility_id=x.facility_id AND b.item_id=x.item_id AND b.lot_code=x.lot_code AND b.bin_code=x.bin_code"
    + " JOIN " + S + "items i ON i.cell_id=x.cell_id AND i.facility_id=x.facility_id AND i.id=x.item_id" + LOT_COST_JOINS
    + " WHERE x.cell_id=? AND x.facility_id=? AND " + where + " AND (x.requested_by<>?" + own + ")", a.cell(), a.facility(), a.actor())) {
   Map<String, Object> m = waiting(kind, r.get("id"), ref(prefix, r.get("id")), r.get("title"), r.get("requested_by"), r.get("v"), r.get("currency"), r.get("since"), false);
   m.put("itemId", r.get("item")); m.put("lot", r.get("lot_code")); m.put("bin", r.get("bin_code")); m.put("quantity", r.get("q")); m.put("reason", r.get("why"));
   out.add(m);
  }
 }

 // ---------------------------------------------------------------- names of the currencies
 /**
  * The names the hospital shows for its currencies (M19 setting currency_display_names, or the shipped ones). A storekeeper or a buyer may not read
  * the billing settings, so the stores pages wrote the code where the cash desk writes the name. m22:read or m21:read; no amount, no patient.
  */
 public Map<String, Object> currencyNames(OperationWorkflow.Actor a) {
  if (!a.permissions().contains("m21:read")) a.require("m22:read");
  return store.scoped(a, () -> Map.of("items", FacilitySettings.storedOrDefault(jdbc, a.cell(), a.facility(), "M19", "currency_display_names")));
 }

 // ---------------------------------------------------------------- S353 losses of a month
 /** Stock written down (negative adjustments, disposals, destroyed returns) in the hospital's calendar month, at recorded cost, per currency. */
 public Map<String, Object> losses(OperationWorkflow.Actor a, String month) {
  a.require("m22:read");
  String zone = zone(a);
  YearMonth wanted;
  try { wanted = month == null ? YearMonth.now(ZoneId.of(zone)) : YearMonth.parse(month); } catch (java.time.format.DateTimeParseException e) { throw new WorkflowViolation("invalid_range"); }
  YearMonth m = wanted;
  return store.scoped(a, () -> lossesIn(a, m, zone));
 }
 /** Stock written off or disposed of in one month of the hospital's calendar. Movements without a cost are counted apart, never valued at zero. */
 private Map<String, Object> lossesIn(OperationWorkflow.Actor a, YearMonth m, String zone) {
  Map<String, Object> out = new LinkedHashMap<>();
  out.put("month", m.toString()); out.put("timeZone", zone);
  String from = " FROM " + S + "stock_movements m LEFT JOIN " + S + "stock_item_costs c ON c.cell_id=m.cell_id AND c.facility_id=m.facility_id AND c.item_id=m.item_id WHERE m.cell_id=? AND m.facility_id=?"
    + " AND ((m.movement='ADJUST' AND m.direction='DECREASE') OR m.movement='RETURN_DISPOSED')"
    // Goods refused at their inspection and goods sent back to the supplier left the shelf, but the hospital does not lose them.
    + " AND COALESCE(m.reference_code,'') NOT LIKE 'INTAKE-REJECT-%' AND NOT EXISTS(SELECT 1 FROM " + S + "stock_disposals d WHERE d.cell_id=m.cell_id AND d.facility_id=m.facility_id"
    + " AND d.method='RETURN_TO_SUPPLIER' AND m.reference_code='DISPOSAL-'||d.disposal_id::text)"
    + " AND m.occurred_at>=(?::date::timestamp AT TIME ZONE ?) AND m.occurred_at<(?::date::timestamp AT TIME ZONE ?)";
  Object[] p = {a.cell(), a.facility(), m.atDay(1).toString(), zone, m.plusMonths(1).atDay(1).toString(), zone};
  String cost = "COALESCE(m.unit_cost_minor::numeric,c.weighted_avg_minor)";
  out.put("values", jdbc.queryForList("SELECT trim(c.currency) AS currency,round(sum(m.quantity*" + cost + "))::bigint AS \"valueMinor\"" + from + " AND c.currency IS NOT NULL AND " + cost + " IS NOT NULL GROUP BY 1 ORDER BY 1", p));
  var n = jdbc.queryForMap("SELECT count(*) AS movements,COALESCE(sum(m.quantity),0)::bigint AS units,count(*) FILTER (WHERE c.currency IS NULL OR " + cost + " IS NULL) AS unvalued" + from, p);
  out.put("movements", n.get("movements")); out.put("units", n.get("units")); out.put("movementsWithoutCost", n.get("unvalued"));
  return out;
 }

 // ---------------------------------------------------------------- S366 report tabs
 private List<Map<String, Object>> list(String sql, Object... p) { return jdbc.queryForList(sql, p); }
 private long count(String sql, Object... p) { Long n = jdbc.queryForObject(sql, Long.class, p); return n == null ? 0 : n; }
 /** One drawn report tab: its tiles and its charts, all worked out here. A chart row is {label, valueMinor, currency}, {label, count} or {label, percent}. */
 public Map<String, Object> report(OperationWorkflow.Actor a, String tab) { return report(a, tab, null); }
 /** The same, with the month of the Usage tab (YYYY-MM): the issues and the losses of that calendar month. No month: since the first day of last month, as drawn. */
 public Map<String, Object> report(OperationWorkflow.Actor a, String tab, String monthValue) {
  a.require("m22:read");
  if (tab == null || !Set.of("stock", "usage", "expiry", "requests", "buying").contains(tab)) throw new WorkflowViolation("not_found");
  YearMonth month;
  try { month = monthValue == null || monthValue.isBlank() ? null : YearMonth.parse(monthValue.strip()); }
  catch (java.time.DateTimeException e) { throw new WorkflowViolation("invalid_period"); }
  if (tab.equals("buying")) a.require("m21:read");
  String zone = zone(a);
  return store.scoped(a, () -> {
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("tab", tab); out.put("timeZone", zone);
   Object[] scope = {a.cell(), a.facility()};
   switch (tab) {
    case "stock" -> stockReport(a, out, scope);
    case "usage" -> usageReport(a, out, zone, month);
    case "expiry" -> expiryReport(a, out, zone);
    case "requests" -> requestReport(out, scope);
    default -> buyingReport(a, out, scope, zone);
   }
   return out;
  });
 }
 /** Report tab "Stock": value per category and store, low stock, the ABC classes and items never issued. */
 private void stockReport(OperationWorkflow.Actor a, Map<String, Object> out, Object[] scope) {
  String rows = "WITH v AS (SELECT b.item_id,i.fields->>'title' AS title," + CLASS + " AS cls,upper(b.bin_code) AS bin,trim(c.currency) AS cur,b.on_hand*" + COST + " AS worth FROM " + S + "stock_balances b"
    + " JOIN " + S + "items i ON i.cell_id=b.cell_id AND i.facility_id=b.facility_id AND i.id=b.item_id" + LOT_COST_JOINS + " WHERE b.cell_id=? AND b.facility_id=? AND b.on_hand>0) ";
  String valued = " WHERE v.worth IS NOT NULL AND v.cur IS NOT NULL";
  String sum = "round(sum(v.worth))::bigint AS \"valueMinor\"";
  out.put("stockValue", list(rows + "SELECT v.cur AS currency," + sum + " FROM v" + valued + " GROUP BY 1 ORDER BY 1", scope));
  out.put("stockValueInTransit", list("SELECT trim(c.currency) AS currency,round(sum(b.quantity*" + COST + "))::bigint AS \"valueMinor\" FROM " + S + "stock_transfers b" + LOT_COST_JOINS
    + " WHERE b.cell_id=? AND b.facility_id=? AND b.state='IN_TRANSIT' AND c.currency IS NOT NULL AND " + COST + " IS NOT NULL GROUP BY 1 ORDER BY 1", scope));
  out.put("batchesWithoutCost", count(rows + "SELECT count(*) FROM v WHERE v.worth IS NULL OR v.cur IS NULL", scope));
  out.put("items", count("SELECT count(*) FROM " + S + "items i WHERE i.cell_id=? AND i.facility_id=? AND " + STOCK_ITEM + " AND NOT EXISTS(SELECT 1 FROM medicuria_operations.stock_retirements z WHERE z.cell_id=i.cell_id AND z.facility_id=i.facility_id AND z.item_id=i.id AND z.restored_at IS NULL)", scope));
  out.put("lowStock", count("SELECT count(*) FROM " + S + "stock_reorder_levels r WHERE r.cell_id=? AND r.facility_id=? AND COALESCE((SELECT sum(b.on_hand-b.reserved-b.held) FROM " + S + "stock_balances b"
    + " LEFT JOIN " + S + "stock_lots l ON l.cell_id=b.cell_id AND l.facility_id=b.facility_id AND l.item_id=b.item_id AND l.lot_code=b.lot_code"
    + " WHERE b.cell_id=r.cell_id AND b.facility_id=r.facility_id AND b.item_id=r.item_id AND (l.expiry_date IS NULL OR l.expiry_date>=" + S + "hospital_today())),0)<=r.reorder_point AND " + IN_USE, scope));
  out.put("byCategory", list(rows + "SELECT v.cls AS label,v.cur AS currency," + sum + " FROM v" + valued + " GROUP BY 1,2 ORDER BY 3 DESC,1", scope));
  // The store of a bin is its latest "Add bin" form; a bin added before stores were drawn has none and is shown by its own code.
  out.put("byStore", list(rows + ",s AS (SELECT DISTINCT ON (upper(f.fields->>'b')) upper(f.fields->>'b') AS bin,n.fields->>'n' AS store FROM " + S + "stock_office_forms f JOIN " + S + "stock_office_forms n"
    + " ON n.cell_id=f.cell_id AND n.facility_id=f.facility_id AND n.form_kind='STORE' AND n.form_id::text=f.subject_ref WHERE f.cell_id=? AND f.facility_id=? AND f.form_kind='BIN' ORDER BY upper(f.fields->>'b'),f.recorded_at DESC)"
    + " SELECT COALESCE(s.store,v.bin) AS label,v.cur AS currency," + sum + " FROM v LEFT JOIN s ON s.bin=v.bin" + valued + " GROUP BY 1,2 ORDER BY 3 DESC,1", a.cell(), a.facility(), a.cell(), a.facility()));
  // ABC by value: items sorted by value; A while the running share before the item is under 80 %, B under 95 %, then C.
  out.put("abc", list(rows + ",t AS (SELECT v.item_id,v.cur,sum(v.worth) AS worth FROM v" + valued + " GROUP BY 1,2),"
    + "u AS (SELECT t.cur,sum(t.worth) OVER (PARTITION BY t.cur ORDER BY t.worth DESC,t.item_id)-t.worth AS ahead,sum(t.worth) OVER (PARTITION BY t.cur) AS whole FROM t)"
    + " SELECT CASE WHEN u.whole=0 OR u.ahead/u.whole<0.8 THEN 'A' WHEN u.ahead/u.whole<0.95 THEN 'B' ELSE 'C' END AS label,u.cur AS currency,count(*) AS count FROM u GROUP BY 1,2 ORDER BY 1", scope));
  String still = " WHERE NOT EXISTS(SELECT 1 FROM " + S + "stock_movements m WHERE m.item_id=v.item_id AND m.movement='ISSUE')";
  out.put("noIssueYet", count(rows + "SELECT count(DISTINCT v.item_id) FROM v" + still, scope));
  // As drawn: the six highest.
  out.put("highestValueNoIssue", list(rows + "SELECT v.title AS label,v.cur AS currency," + sum + " FROM v" + still + " AND v.worth IS NOT NULL AND v.cur IS NOT NULL GROUP BY v.item_id,1,2 ORDER BY 3 DESC,1 LIMIT 6", scope));
 }
 /** Report tab "Usage": value issued to each department, less what came back, and the losses of the month. */
 private void usageReport(OperationWorkflow.Actor a, Map<String, Object> out, String zone, YearMonth month) {
  YearMonth thisMonth = YearMonth.now(ZoneId.of(zone));
  // A month that has not begun holds nothing to report.
  if (month != null && month.isAfter(thisMonth)) throw new WorkflowViolation("invalid_period");
  // As drawn, since the first day of last month; or the one month that was asked for, from its first day to its last.
  LocalDate since = month == null ? thisMonth.minusMonths(1).atDay(1) : month.atDay(1), before = month == null ? LocalDate.of(9999, 1, 1) : month.plusMonths(1).atDay(1);
  if (month != null) { out.put("month", month.toString()); out.put("until", month.atEndOfMonth().toString()); }
  String cost = "COALESCE(m.unit_cost_minor::numeric,c.weighted_avg_minor)", sign = "(CASE WHEN k.kind='ISSUE' THEN 1 ELSE -1 END)";
  out.put("since", since.toString());
  out.put("byDepartment", list("SELECT k.unit_ref AS label,trim(c.currency) AS currency,round(sum(" + sign + "*m.quantity*" + cost + "))::bigint AS \"valueMinor\",sum(" + sign + "*m.quantity)::bigint AS units"
    + " FROM " + S + "stock_custody_records k JOIN " + S + "stock_movements m ON m.movement_id=k.movement_id AND m.cell_id=k.cell_id AND m.facility_id=k.facility_id"
    + " LEFT JOIN " + S + "stock_item_costs c ON c.cell_id=m.cell_id AND c.facility_id=m.facility_id AND c.item_id=m.item_id"
    + " WHERE k.cell_id=? AND k.facility_id=? AND m.occurred_at>=(?::date::timestamp AT TIME ZONE ?) AND m.occurred_at<(?::date::timestamp AT TIME ZONE ?)"
    + " GROUP BY 1,2 ORDER BY 3 DESC NULLS LAST,1", a.cell(), a.facility(), since.toString(), zone, before.toString(), zone));
  out.put("losses", lossesIn(a, month == null ? thisMonth : month, zone));
 }
 /** Report tab "Expiry": what is expired or soon will be, and what was destroyed this year. */
 private void expiryReport(OperationWorkflow.Actor a, Map<String, Object> out, String zone) {
  int warn = (int) FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", "expiry_warning_days");
  Object[] p = {warn, zone, a.cell(), a.facility()};
  String cte = "WITH q AS (" + BATCHES + ") ";
  out.put("warningDays", warn);
  out.put("batchesAtRisk", count(cte + "SELECT count(*) FROM q WHERE q.\"expiryState\" IN('EXPIRED','EXPIRING')", p));
  out.put("valueAtRisk", list(cte + "SELECT q.currency,sum(q.\"valueMinor\")::bigint AS \"valueMinor\" FROM q WHERE q.\"expiryState\" IN('EXPIRED','EXPIRING') AND q.currency IS NOT NULL AND q.\"valueMinor\" IS NOT NULL GROUP BY 1 ORDER BY 1", p));
  // Expired, then one column for each limit the hospital chose. As shipped these are the drawn columns: 30 days, 31 to 90 days, 91 to 180 days.
  List<Integer> limits = FacilitySettingValues.numbers(jdbc, a.cell(), a.facility(), "M22", "expiry_report_days");
  // Only whole numbers checked by the setting enter this text.
  StringBuilder bands = new StringBuilder("CASE WHEN q.\"daysToExpiry\"<0 THEN 'EXPIRED'");
  int before = 0;
  for (int upTo : limits) {
   bands.append(" WHEN q.\"daysToExpiry\"<=").append(upTo).append(" THEN 'DAYS_").append(before == 0 ? "" : (before + 1) + "_").append(upTo).append("'");
   before = upTo;
  }
  out.put("bandDays", limits);
  out.put("byExpiry", list(cte + "SELECT " + bands + " END AS label,"
    + "q.currency,sum(q.\"valueMinor\")::bigint AS \"valueMinor\",count(*) AS count FROM q WHERE q.\"daysToExpiry\"<=" + before + " GROUP BY 1,2 ORDER BY min(q.\"daysToExpiry\")", p));
  // Valued as the losses are: what the goods cost when they left, otherwise the average cost of the item.
  out.put("destroyedThisYear", list("SELECT trim(c.currency) AS currency,round(sum(m.quantity*COALESCE(m.unit_cost_minor::numeric,c.weighted_avg_minor)))::bigint AS \"valueMinor\",count(DISTINCT x.disposal_id) AS count FROM " + S + "stock_disposals x"
    + " JOIN " + S + "stock_movements m ON m.cell_id=x.cell_id AND m.facility_id=x.facility_id AND m.reference_code='DISPOSAL-'||x.disposal_id::text AND m.movement='ADJUST' AND m.direction='DECREASE'"
    + " LEFT JOIN " + S + "stock_item_costs c ON c.cell_id=m.cell_id AND c.facility_id=m.facility_id AND c.item_id=m.item_id"
    + " WHERE x.cell_id=? AND x.facility_id=? AND x.status='COMPLETED' AND x.method<>'RETURN_TO_SUPPLIER'"
    + " AND date_trunc('year',m.occurred_at AT TIME ZONE ?)=date_trunc('year',clock_timestamp() AT TIME ZONE ?) GROUP BY 1 ORDER BY 1", a.cell(), a.facility(), zone, zone));
 }
 /** Report tab "Requests": how many, how urgent, and how much of what was approved has been issued. */
 private void requestReport(Map<String, Object> out, Object[] scope) {
  // Drafts belong to their department until they are sent.
  String of = " FROM " + S + "stock_requests r WHERE r.cell_id=? AND r.facility_id=? AND r.status<>'DRAFT'";
  var t = jdbc.queryForMap("SELECT count(*) AS total,count(*) FILTER (WHERE r.status IN('SUBMITTED','APPROVED','PICKED')) AS waiting,count(*) FILTER (WHERE r.priority<>'ROUTINE') AS urgent" + of, scope);
  out.put("requests", t.get("total")); out.put("waiting", t.get("waiting")); out.put("urgent", t.get("urgent"));
  var f = jdbc.queryForMap("SELECT COALESCE(sum(l.quantity_issued),0)::bigint AS issued,COALESCE(sum(l.quantity_approved),0)::bigint AS approved FROM " + S + "stock_request_lines l JOIN " + S + "stock_requests r"
    + " ON r.request_id=l.request_id WHERE r.cell_id=? AND r.facility_id=? AND r.status IN('ISSUED','PART_ISSUED','RECEIVED')", scope);
  out.put("fillRatePercent", percent(num(f.get("issued")), num(f.get("approved"))));
  out.put("byStatus", list("SELECT r.status AS label,count(*) AS count" + of + " GROUP BY 1 ORDER BY 2 DESC,1", scope));
  out.put("byDepartment", list("SELECT r.unit_code AS label,count(*) AS count" + of + " GROUP BY 1 ORDER BY 2 DESC,1", scope));
 }
 /** Report tab "Buying": orders, unmatched invoices, suppliers on time and budget used. Orders that were refused or cancelled do not count. */
 private void buyingReport(OperationWorkflow.Actor a, Map<String, Object> out, Object[] scope, String zone) {
  String of = " FROM " + S + "procurement_orders o WHERE o.cell_id=? AND o.facility_id=? AND " + ORDER_ALIVE;
  out.put("orders", count("SELECT count(*)" + of, scope));
  out.put("ordered", list("SELECT trim(o.currency) AS currency,sum(o.amount_minor)::bigint AS \"valueMinor\"" + of + " GROUP BY 1 ORDER BY 1", scope));
  out.put("waitingApproval", count("SELECT count(*) FROM " + S + "procurement_orders o WHERE o.cell_id=? AND o.facility_id=? AND o.state='ORDERED' AND " + ORDER_UNDECIDED, scope));
  out.put("invoicesNotMatched", count("SELECT count(*) FROM " + S + "procurement_invoices v WHERE v.cell_id=? AND v.facility_id=? AND NOT EXISTS(SELECT 1 FROM " + S + "procurement_matches m WHERE m.cell_id=v.cell_id"
    + " AND m.facility_id=v.facility_id AND m.item_id=v.item_id) AND NOT EXISTS(SELECT 1 FROM " + S + "procurement_office_forms f WHERE f.cell_id=v.cell_id AND f.facility_id=v.facility_id AND f.subject_id=v.item_id"
    + " AND f.form_kind='INVOICE_MATCH' AND f.fields->>'outcome'='MATCHED')", scope));
  out.put("bySupplier", list("SELECT COALESCE(s.fields->>'title',o.supplier_ref) AS label,trim(o.currency) AS currency,sum(o.amount_minor)::bigint AS \"valueMinor\" FROM " + S + "procurement_orders o LEFT JOIN " + S + "items s"
    + " ON s.cell_id=o.cell_id AND s.facility_id=o.facility_id AND s.id::text=o.supplier_ref AND s.record_type='SUPPLIER' WHERE o.cell_id=? AND o.facility_id=? AND " + ORDER_ALIVE + " GROUP BY 1,2 ORDER BY 3 DESC,1", scope));
  List<Map<String, Object>> onTime = new ArrayList<>();
  for (var s : scoreRows(a, zone)) if (s.get("onTimePercent") != null) {
   Map<String, Object> m = new LinkedHashMap<>();
   m.put("label", s.get("title")); m.put("percent", s.get("onTimePercent")); onTime.add(m);
  }
  out.put("onTime", onTime);
  // The committed amount already holds what was spent and what is on order (V020); a cancelled order is released (V981).
  out.put("budgetUsed", list("SELECT g.cost_centre AS label,trim(g.currency) AS currency,round((g.committed_minor-g.released_minor)*100.0/g.limit_minor)::bigint AS percent FROM " + S + "procurement_budgets g"
    + " WHERE g.cell_id=? AND g.facility_id=? AND g.limit_minor>0 ORDER BY 1,2", scope));
 }

 // ---------------------------------------------------------------- S315 supplier category and score
 /**
  * Category (the last one entered and in force) and score of each supplier. The score is the mean of on-time deliveries and accepted
  * quality, as drawn; when only one of them is known, that one. A supplier with neither is "Not rated" (null).
  */
 private List<Map<String, Object>> scoreRows(OperationWorkflow.Actor a, String zone) {
  int grace = (int) FacilitySettings.number(jdbc, a.cell(), a.facility(), "M21", "delivery_on_time_grace_days");
  var rows = jdbc.queryForList("SELECT i.id::text AS \"supplierId\",i.fields->>'title' AS title,k.category_id::text AS \"categoryId\","
    + "COALESCE(e.name,k.name_en) AS \"categoryEn\",COALESCE(e.name,k.name_fr) AS \"categoryFr\",d.delivered,d.on_time,g.received,g.accepted FROM " + S + "items i"
    + " LEFT JOIN LATERAL (SELECT f.fields->>'categoryId' AS id FROM " + S + "procurement_office_forms f WHERE f.cell_id=i.cell_id AND f.facility_id=i.facility_id AND f.subject_id=i.id"
    + "  AND f.fields->>'categoryId' IS NOT NULL AND (f.form_kind='SUPPLIER_REGISTRATION' OR (f.form_kind='SUPPLIER_EDIT' AND f.state IN('RECORDED','SIGNED'))) ORDER BY f.recorded_at DESC LIMIT 1) c ON true"
    + " LEFT JOIN " + S + "procurement_supplier_categories k ON k.cell_id=i.cell_id AND k.facility_id=i.facility_id AND k.category_id::text=COALESCE(c.id,i.fields->>'supplierCategory')"
    + " LEFT JOIN LATERAL (SELECT f.fields->>'name' AS name FROM " + S + "procurement_office_forms f WHERE f.cell_id=k.cell_id AND f.facility_id=k.facility_id AND f.subject_id=k.category_id"
    + "  AND f.form_kind='CATEGORY_EDIT' AND f.fields->>'name' IS NOT NULL ORDER BY f.recorded_at DESC LIMIT 1) e ON true"
    + " LEFT JOIN LATERAL (SELECT count(*) AS delivered,count(*) FILTER (WHERE (r.arrived AT TIME ZONE ?)::date<=dd.due_on+?::int) AS on_time FROM " + S + "procurement_orders o"
    + "  JOIN LATERAL (SELECT y.due_on FROM " + S + "procurement_order_delivery_dates y WHERE y.cell_id=o.cell_id AND y.facility_id=o.facility_id AND y.item_id=o.item_id ORDER BY y.recorded_at DESC,y.delivery_date_id DESC LIMIT 1) dd ON true"
    + "  JOIN LATERAL (SELECT min(y.received_at) AS arrived FROM " + S + "procurement_receipts y WHERE y.cell_id=o.cell_id AND y.facility_id=o.facility_id AND y.item_id=o.item_id) r ON r.arrived IS NOT NULL"
    + "  WHERE o.cell_id=i.cell_id AND o.facility_id=i.facility_id AND o.supplier_ref=i.id::text) d ON true"
    + " LEFT JOIN LATERAL (SELECT COALESCE(sum(y.quantity_received),0)::bigint AS received,COALESCE(sum(medicuria_operations.m21_receipt_line_accepted(y.cell_id,y.facility_id,y.receipt_id,y.line_no,y.quantity_accepted)),0)::bigint AS accepted FROM " + S + "procurement_receipt_lines y JOIN " + S + "procurement_orders o"
    + "  ON o.cell_id=y.cell_id AND o.facility_id=y.facility_id AND o.item_id=y.item_id WHERE o.cell_id=i.cell_id AND o.facility_id=i.facility_id AND o.supplier_ref=i.id::text) g ON true"
    + " WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M21' AND i.record_type='SUPPLIER' ORDER BY i.fields->>'title',i.id", zone, grace, a.cell(), a.facility());
  for (var r : rows) {
   Double time = percent(num(r.remove("on_time")), num(r.remove("delivered"))), quality = percent(num(r.remove("accepted")), num(r.remove("received")));
   Long score = null;
   if (time != null && quality != null) score = Math.round((time + quality) / 2);
   else if (time != null) score = Math.round(time);
   else if (quality != null) score = Math.round(quality);
   r.put("onTimePercent", time); r.put("qualityPercent", quality); r.put("scorePercent", score);
  }
  return rows;
 }
 /** Suppliers with their delivery scores. Needs m21:read. */
 public Map<String, Object> supplierScores(OperationWorkflow.Actor a, int limit, int offset) {
  a.require("m21:read"); page(limit, offset);
  String zone = zone(a);
  return store.scoped(a, () -> {
   var rows = scoreRows(a, zone);
   return answer(slice(rows, limit, offset), rows.size(), Map.of(), limit, offset);
  });
 }
 /** S373: what we owe one supplier, per currency, with every payment and payment receipt recorded for it (V620), newest first. */
 public Map<String, Object> supplierBalance(OperationWorkflow.Actor a, UUID supplier) {
  a.require("m21:read");
  if (supplier == null) throw new WorkflowViolation("not_found");
  return store.scoped(a, () -> {
   List<Map<String, Object>> balances = new ArrayList<>();
   for (var l : statements(a, supplier)) {
    BigDecimal owed = (BigDecimal) l.get("a"), said = (BigDecimal) l.get("b");
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("currency", l.get("currency")); m.put("invoicedMinor", l.get("invoicedMinor")); m.put("creditedMinor", l.get("creditedMinor")); m.put("paidMinor", l.get("paidMinor"));
    m.put("owedMinor", owed); m.put("statementMinor", said); m.put("statementAt", l.get("statementAt")); m.put("differenceMinor", said == null ? null : said.subtract(owed));
    balances.add(m);
   }
   if (balances.isEmpty()) throw new WorkflowViolation("not_found");
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("supplierId", supplier.toString()); out.put("balances", balances);
   out.put("payments", jdbc.queryForList("SELECT payment_ref AS \"paymentRef\",invoice_ref AS \"invoiceRef\",amount_minor AS \"amountMinor\",trim(currency) AS currency,method,paid_on::text AS \"paidOn\",receipt_ref AS \"receiptRef\""
     + " FROM " + S + "procurement_supplier_payments WHERE cell_id=? AND facility_id=? AND supplier_ref=? ORDER BY paid_on DESC,recorded_at DESC", a.cell(), a.facility(), supplier.toString()));
   return out;
  });
 }

 // ---------------------------------------------------------------- S377 list totals
 /** The permission of a list and the SQL giving each state (k) with its number of records (n). Names are the drawn pages; the SQL is constant. */
 private record Totals(String permission, String sql) {}
 private static Totals by(String permission, String state, String table) {
  return new Totals(permission, "SELECT " + state + " AS k,count(*) AS n FROM " + S + table + " t WHERE t.cell_id=? AND t.facility_id=? GROUP BY 1");
 }
 private static Totals item(String permission, String module, String type) {
  return new Totals(permission, "SELECT t.status AS k,count(*) AS n FROM " + S + "items t WHERE t.cell_id=? AND t.facility_id=? AND t.module_id='" + module + "' AND t.record_type='" + type + "' GROUP BY 1");
 }
 private static final Map<String, Totals> TOTALS = Map.ofEntries(
  Map.entry("items", item("m22:read", "M22", "STOCK_ITEM")),
  Map.entry("stock-ledger", by("m22:read", "t.movement", "stock_movements")),
  Map.entry("transfers", by("m22:read", "t.state", "stock_transfers")),
  Map.entry("adjustments", by("m22:read", "t.state", "stock_adjustments")),
  Map.entry("count-reconciliation", by("m22:read", "t.state", "stock_counts")),
  Map.entry("loans-and-consignment", by("m22:read", "t.status", "stock_loans")),
  Map.entry("donations", by("m22:read", "t.status", "stock_donations")),
  Map.entry("quality-complaints", by("m22:read", "t.status", "stock_quality_complaints")),
  Map.entry("store-inspections", by("m22:read", "t.result", "stock_store_inspections")),
  Map.entry("disposal", by("m22:read", "t.status", "stock_disposals")),
  Map.entry("cold-chain", by("m22:read", "'ALL'", "stock_temperature_readings")),
  Map.entry("ward-par-levels", by("m22:read", "CASE WHEN NOT t.active THEN 'RETIRED' WHEN t.cupboard_quantity<t.par_quantity THEN 'TO_TOP_UP' ELSE 'AT_PAR' END", "stock_par_levels")),
  Map.entry("request-queue", new Totals("m22:read", "SELECT t.status AS k,count(*) AS n FROM " + S + "stock_requests t WHERE t.cell_id=? AND t.facility_id=? AND t.status<>'DRAFT' GROUP BY 1")),
  Map.entry("audit-trail", new Totals("m22:read", "SELECT t.module_id AS k,count(*) AS n FROM " + S + "audit_events t WHERE t.cell_id=? AND t.facility_id=? AND t.module_id IN('M21','M22') GROUP BY 1")),
  Map.entry("suppliers", item("m21:read", "M21", "SUPPLIER")),
  Map.entry("purchase-requisitions", item("m21:read", "M21", "REQUISITION")),
  Map.entry("purchase-orders", by("m21:read", "t.state", "procurement_orders")),
  Map.entry("goods-received", by("m21:read", "'ALL'", "procurement_receipts")),
  Map.entry("invoice-matching", by("m21:read", "'ALL'", "procurement_invoices")),
  Map.entry("supplier-returns", by("m21:read", "t.credit_state", "procurement_returns")),
  Map.entry("supplier-categories", by("m21:read", "t.state", "procurement_supplier_categories")),
  Map.entry("contracts", by("m21:read", "'ALL'", "procurement_supplier_contracts")),
  Map.entry("budgets", by("m21:read", "'ALL'", "procurement_budgets")));
 /** How many records a list has in all, by recorded state, so a page that shows its first rows can still say how many there are. */
 public Map<String, Object> listTotals(OperationWorkflow.Actor a, String list) {
  Totals t = list == null ? null : TOTALS.get(list);
  if (t == null) throw new WorkflowViolation("not_found");
  a.require(t.permission());
  return store.scoped(a, () -> {
   var counts = tally(t.sql(), a.cell(), a.facility());
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("list", list); out.put("total", counts.values().stream().mapToLong(Long::longValue).sum()); out.put("byState", counts);
   return out;
  });
 }

 // ---------------------------------------------------------------- S326 supplier invoice with its lines
 public record InvoiceLine(int lineNo, long quantity, long unitPriceMinor) {}
 public record InvoiceWithLinesRequest(String invoiceRef, String currency, List<InvoiceLine> lines, UUID commandId) {}
 /**
  * The invoice amount is the sum of its lines, never typed apart. The existing invoice command records the total with its own checks (goods
  * received, one invoice per order, currency); the lines, their audit row and outbox row follow in the same transaction. Sending the same
  * invoice again changes nothing; other lines on a recorded invoice are refused.
  */
 public Map<String, Object> recordInvoiceWithLines(OperationWorkflow.Actor a, UUID itemId, InvoiceWithLinesRequest r) {
  a.require("m21:order");
  if (itemId == null || r == null || r.commandId() == null || r.lines() == null || r.lines().isEmpty() || r.lines().size() > 200) throw new WorkflowViolation("invalid_invoice");
  Map<Integer, InvoiceLine> lines = new TreeMap<>();
  long total = 0;
  try {
   for (InvoiceLine l : r.lines()) {
    if (l == null || l.lineNo() < 1 || l.quantity() < 0 || l.quantity() > 1_000_000 || l.unitPriceMinor() < 0 || l.unitPriceMinor() > 1_000_000_000_000L || lines.put(l.lineNo(), l) != null)
     throw new WorkflowViolation("invalid_invoice");
    total = Math.addExact(total, Math.multiplyExact(l.quantity(), l.unitPriceMinor()));
   }
  } catch (ArithmeticException e) { throw new WorkflowViolation("invalid_invoice"); }
  if (total < 1) throw new WorkflowViolation("invalid_invoice");
  long amount = total;
  return store.scoped(a, () -> {
   var summary = procurement.recordInvoice(a, itemId, new ProcurementService.InvoiceRequest(r.invoiceRef(), amount, r.currency(), r.commandId()));
   Map<Integer, InvoiceLine> kept = new TreeMap<>();
   for (var k : jdbc.queryForList("SELECT line_no,quantity,unit_price_minor FROM " + S + "procurement_invoice_lines WHERE cell_id=? AND facility_id=? AND item_id=?", a.cell(), a.facility(), itemId))
    kept.put((int) num(k.get("line_no")), new InvoiceLine((int) num(k.get("line_no")), num(k.get("quantity")), num(k.get("unit_price_minor"))));
   if (kept.isEmpty()) {
    long known = count("SELECT count(*) FROM " + S + "procurement_lines WHERE cell_id=? AND facility_id=? AND item_id=? AND line_no=ANY(string_to_array(?,',')::int[])",
      a.cell(), a.facility(), itemId, String.join(",", lines.keySet().stream().map(String::valueOf).toList()));
    if (known != lines.size()) throw new WorkflowViolation("invalid_invoice");
    for (InvoiceLine l : lines.values()) jdbc.update("INSERT INTO " + S + "procurement_invoice_lines(cell_id,facility_id,item_id,line_no,quantity,unit_price_minor,recorded_by,command_id) VALUES(?,?,?,?,?,?,?,?)",
      a.cell(), a.facility(), itemId, l.lineNo(), l.quantity(), l.unitPriceMinor(), a.actor(), r.commandId());
    procurement.audit(a, StockOfficeFormsService.stepCommand(r.commandId(), "invoice-lines"), itemId, procurement.requisition(a, itemId), "SUPPLIER_INVOICE_LINES_RECORDED",
      ProcurementService.sha(itemId + "|" + r.invoiceRef() + "|" + lines.values()));
   } else if (!kept.equals(lines)) throw new WorkflowViolation("duplicate_invoice");
   return summary;
  });
 }
}
