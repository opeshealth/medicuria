package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Drawn buying lists of the stock office (7-stock-office.html) over the existing M21 evidence:
 * requisitions, purchase orders, goods receipts, supplier invoices, quotations overview, contracts,
 * supplier returns, supplier statements, budgets (with provisioning, V521) and the three-way match
 * read model. Reads only join recorded rows; the three-way state uses the hospital's
 * match_tolerance_percent setting against the recorded order/accepted/invoice amounts. Supplier
 * categories are a register that is retired, never deleted. Runs in OperationsStore.scoped()
 * (FORCE RLS, scope from the verified grant). No external finance system is contacted.
 */
@Service
public final class ProcurementOfficeService {
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 /** The facility time zone: M02's setting, else medicuria.ops.facility-zone (install default in application.yml). */
 private final FacilityZones zones;
 /** Direct construction (tests): the deployment zone is MEDICURIA_OPERATIONS_FACILITY_ZONE when set. */
 public ProcurementOfficeService(OperationsStore store, JdbcTemplate jdbc) {
  this(store, jdbc, System.getenv().getOrDefault("MEDICURIA_OPERATIONS_FACILITY_ZONE", ""));
 }
 /** Spring: the install default of the facility time zone comes from application.yml, never from a Java constant. */
 @org.springframework.beans.factory.annotation.Autowired
 public ProcurementOfficeService(OperationsStore store, JdbcTemplate jdbc,
   @org.springframework.beans.factory.annotation.Value("${medicuria.ops.facility-zone:}") String facilityZone) {
  this.zones = FacilityZones.operations(facilityZone);
  this.store = Objects.requireNonNull(store); this.jdbc = Objects.requireNonNull(jdbc);
 }
 /** Finance's part of the supplier debt. Spring fills it; a test that does not need it leaves it out. */
 private org.medicuria.operations.api.MoneyFigures money;
 @org.springframework.beans.factory.annotation.Autowired(required = false)
 public void setMoneyFigures(org.medicuria.operations.api.MoneyFigures money) { this.money = money; }

 /**
  * What the hospital owes its suppliers now, in two parts: "purchasing" (bills for M21 orders, less payments and credit notes received) and "finance"
  * (bills finance recorded itself in M19). They are not added up: nothing stops one paper bill from being recorded in both places, and a sum would then
  * count it twice. A part that cannot be read is null and named in "unavailable". Needs m21:read, or gov:read for the hospital's figures.
  */
 public Map<String, Object> supplierDebts(OperationWorkflow.Actor a) {
  if (!a.permissions().contains("gov:read")) a.require("m21:read");
  List<Map<String, Object>> rows = q(a, "WITH moved AS ("
    + "SELECT o.supplier_ref,v.currency,v.amount_minor AS billed,0::bigint AS paid,0::bigint AS credited FROM medicuria_operations.procurement_invoices v JOIN medicuria_operations.procurement_orders o"
    + " ON o.cell_id=v.cell_id AND o.facility_id=v.facility_id AND o.item_id=v.item_id WHERE v.cell_id=? AND v.facility_id=?"
    + " UNION ALL SELECT p.supplier_ref,p.currency,0,p.amount_minor,0 FROM medicuria_operations.procurement_supplier_payments p WHERE p.cell_id=? AND p.facility_id=?"
    // Only a credit note that was received lowers the debt; an expected one is still a promise.
    + " UNION ALL SELECT o.supplier_ref,o.currency,0,0,r.quantity*l.unit_price_minor FROM medicuria_operations.procurement_returns r JOIN medicuria_operations.procurement_orders o"
    + " ON o.cell_id=r.cell_id AND o.facility_id=r.facility_id AND o.item_id=r.item_id JOIN medicuria_operations.procurement_lines l ON l.cell_id=r.cell_id AND l.facility_id=r.facility_id"
    + " AND l.item_id=r.item_id AND l.line_no=r.line_no WHERE r.cell_id=? AND r.facility_id=? AND r.credit_state='RECEIVED')"
    + " SELECT m.supplier_ref AS \"supplierId\",max(s.fields->>'title') AS supplier,m.currency::text AS currency,sum(m.billed)::bigint AS \"billedMinor\",sum(m.paid)::bigint AS \"paidMinor\","
    + "sum(m.credited)::bigint AS \"creditedMinor\",sum(m.billed-m.paid-m.credited)::bigint AS \"owedMinor\" FROM moved m"
    + " LEFT JOIN medicuria_operations.items s ON s.cell_id=? AND s.facility_id=? AND s.id::text=m.supplier_ref AND s.record_type='SUPPLIER'"
    + " GROUP BY m.supplier_ref,m.currency HAVING sum(m.billed-m.paid-m.credited)<>0 ORDER BY \"owedMinor\" DESC,m.supplier_ref",
    a.cell(), a.facility(), a.cell(), a.facility(), a.cell(), a.facility(), a.cell(), a.facility());
  Map<String, Long> owed = new TreeMap<>();
  // A supplier we paid too much does not make the debt to the others smaller, so an amount below zero stays out of the total.
  for (var r : rows) owed.merge(String.valueOf(r.get("currency")).trim(), Math.max(0L, ((Number) r.get("owedMinor")).longValue()), Long::sum);
  List<Map<String, Object>> finance = null;
  // Finance's figures are for those who may read them; a buyer sees the purchasing part only, and is told so.
  boolean mayReadFinance = a.permissions().contains("gov:read") || a.permissions().contains("m19:read");
  if (money != null && mayReadFinance) {
   try { finance = money.supplierBillsToPay(a); } catch (RuntimeException e) { finance = null; }
  }
  Map<String, Object> out = new LinkedHashMap<>();
  out.put("purchasing", owed.entrySet().stream().map(e -> Map.of("currency", e.getKey(), "owedMinor", e.getValue())).toList());
  out.put("suppliers", rows); out.put("finance", finance); out.put("unavailable", finance == null ? List.of("M19") : List.of());
  return out;
 }
 static void bounded(int limit) { if (limit < 1 || limit > 200) throw new WorkflowViolation("invalid_limit"); }

 private List<Map<String, Object>> q(OperationWorkflow.Actor a, String sql, Object... args) {
  return store.scoped(a, () -> jdbc.queryForList(sql, args));
 }

 /** Requisitions with their order (when placed) and recorded line estimate. */
 public List<Map<String,Object>> requisitions(OperationWorkflow.Actor a, int limit) { return requisitions(a, ListPage.first(limit)); }
 /** Requisitions with their lines, estimate and order. Needs m21:read. */
 public List<Map<String, Object>> requisitions(OperationWorkflow.Actor a, ListPage page) {
  a.require("m21:read");
  return q(a, page.sql("title,purchaseRef,supplierRef,costCentre", "SELECT i.id::text AS \"itemId\",i.status,i.fields->>'title' AS title,i.fields->>'currency' AS currency,"
    + "i.fields->>'costCentre' AS \"costCentre\",i.fields->>'urgencyCode' AS urgency,i.fields->>'description' AS reason,"
    + "COALESCE((SELECT count(*) FROM medicuria_operations.procurement_lines l WHERE l.cell_id=i.cell_id AND l.facility_id=i.facility_id AND l.item_id=i.id),0) AS lines,"
    + "COALESCE((SELECT sum(l.quantity*l.unit_price_minor) FROM medicuria_operations.procurement_lines l WHERE l.cell_id=i.cell_id AND l.facility_id=i.facility_id AND l.item_id=i.id),0) AS \"estimateMinor\","
    + "o.purchase_ref AS \"purchaseRef\",o.supplier_ref AS \"supplierRef\",o.state AS \"orderState\",o.amount_minor AS \"orderAmountMinor\","
    + "o.ordered_at::text AS \"orderedAt\""
    + " FROM medicuria_operations.items i LEFT JOIN medicuria_operations.procurement_orders o"
    + "  ON o.cell_id=i.cell_id AND o.facility_id=i.facility_id AND o.item_id=i.id"
    + " WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M21' AND i.record_type='REQUISITION'"
    + " ORDER BY i.updated_at DESC,i.id"), page.args(a.cell(), a.facility()));
 }
 /** Purchase orders joined to their requisition title and supplier name (when the supplier is a recorded supplier). */
 public List<Map<String,Object>> orders(OperationWorkflow.Actor a, int limit) { return orders(a, ListPage.first(limit)); }
 /** Purchase orders with their supplier and latest decision. Needs m21:read. */
 public List<Map<String, Object>> orders(OperationWorkflow.Actor a, ListPage page) {
  a.require("m21:read");
  return q(a, page.sql("title,purchaseRef,supplierTitle,supplierRef", "SELECT o.item_id::text AS \"itemId\",i.status,i.fields->>'title' AS title,o.purchase_ref AS \"purchaseRef\","
    + "o.supplier_ref AS \"supplierRef\",s.fields->>'title' AS \"supplierTitle\",o.state,o.amount_minor AS \"amountMinor\","
    + "o.currency,o.receipt_ref AS \"receiptRef\",o.invoice_ref AS \"invoiceRef\",o.ordered_at::text AS \"orderedAt\",i.created_by::text AS \"askedBy\","
    // V980 drawn forms: approval, rejection or cancellation of the order (latest first); the order row stays as recorded.
    + "(SELECT f.form_kind FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=o.cell_id AND f.facility_id=o.facility_id AND f.subject_id=o.item_id"
    + " AND f.form_kind IN('ORDER_APPROVAL','ORDER_REJECTION','ORDER_CANCEL') ORDER BY f.recorded_at DESC LIMIT 1) AS \"decision\","
    // Refused goods the supplier may still replace, also after the order was closed (V1953); 0 on an order that was refused or cancelled.
    + "CASE WHEN i.status NOT IN('RECEIVED','MATCHED','CLOSED') OR EXISTS(SELECT 1 FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=o.cell_id AND f.facility_id=o.facility_id"
    + " AND f.subject_id=o.item_id AND f.form_kind IN('ORDER_REJECTION','ORDER_CANCEL')) THEN 0 ELSE COALESCE((SELECT sum(medicuria_operations.m21_line_to_receive(l.cell_id,l.facility_id,l.item_id,l.line_no))"
    + " FROM medicuria_operations.procurement_lines l WHERE l.cell_id=o.cell_id AND l.facility_id=o.facility_id AND l.item_id=o.item_id),0) END AS \"replacementLeft\","
    + ORDER_EXTRA
    + " FROM medicuria_operations.procurement_orders o JOIN medicuria_operations.items i"
    + "  ON i.cell_id=o.cell_id AND i.facility_id=o.facility_id AND i.id=o.item_id"
    + " LEFT JOIN medicuria_operations.items s ON s.cell_id=o.cell_id AND s.facility_id=o.facility_id"
    + "  AND s.id::text=o.supplier_ref AND s.record_type='SUPPLIER'"
    + ORDER_JOINS
    + " WHERE o.cell_id=? AND o.facility_id=? ORDER BY o.ordered_at DESC,o.purchase_ref"), page.args(a.cell(), a.facility()));
 }
 /** Budget category (the cost centre the order committed against, V020), the latest due delivery date (V660) and the first goods receipt. */
 private static final String ORDER_EXTRA = "COALESCE(c.cost_centre,i.fields->>'costCentre') AS \"costCentre\",(c.item_id IS NULL) AS \"withoutBudget\",d.due_on::text AS \"dueDeliveryOn\","
   + "fr.first_received_at::text AS \"firstReceivedAt\"";
 private static final String ORDER_JOINS =
   " LEFT JOIN medicuria_operations.procurement_budget_commitments c ON c.cell_id=o.cell_id AND c.facility_id=o.facility_id AND c.item_id=o.item_id"
   + " LEFT JOIN LATERAL (SELECT dd.due_on FROM medicuria_operations.procurement_order_delivery_dates dd WHERE dd.cell_id=o.cell_id"
   + "  AND dd.facility_id=o.facility_id AND dd.item_id=o.item_id ORDER BY dd.recorded_at DESC,dd.delivery_date_id DESC LIMIT 1) d ON true"
   + " LEFT JOIN LATERAL (SELECT min(r.received_at) AS first_received_at FROM medicuria_operations.procurement_receipts r WHERE r.cell_id=o.cell_id"
   + "  AND r.facility_id=o.facility_id AND r.item_id=o.item_id) fr ON true";
 /** Orders committed against one budget category (cost centre and currency), for the drawn budget detail. */
 public List<Map<String, Object>> budgetOrders(OperationWorkflow.Actor a, String costCentre, String currency, int limit) {
  a.require("m21:read"); bounded(limit);
  String centre = StockOfficeService.text(costCentre, 160);
  String cur = currency == null ? "" : currency.strip().toUpperCase(Locale.ROOT);
  if (!cur.matches("[A-Z]{3}")) throw new WorkflowViolation("invalid_budget");
  return q(a, "SELECT o.item_id::text AS \"itemId\",o.purchase_ref AS \"purchaseRef\",o.supplier_ref AS \"supplierRef\","
    + "s.fields->>'title' AS \"supplierTitle\",c.amount_minor AS \"committedMinor\",o.amount_minor AS \"amountMinor\",o.currency,o.state,"
    + "o.ordered_at::text AS \"orderedAt\""
    + " FROM medicuria_operations.procurement_budget_commitments c JOIN medicuria_operations.procurement_orders o"
    + "  ON o.cell_id=c.cell_id AND o.facility_id=c.facility_id AND o.item_id=c.item_id"
    + " LEFT JOIN medicuria_operations.items s ON s.cell_id=o.cell_id AND s.facility_id=o.facility_id"
    + "  AND s.id::text=o.supplier_ref AND s.record_type='SUPPLIER'"
    + " WHERE c.cell_id=? AND c.facility_id=? AND c.cost_centre=? AND c.currency=?"
    + " ORDER BY o.ordered_at DESC,o.purchase_ref LIMIT ?", a.cell(), a.facility(), centre, cur, limit);
 }

 // ---------------------------------------------------------------- due delivery dates (V660)
 public record DueDeliveryRequest(String dueOn, String reason, UUID commandId) {}
 /** Records the due delivery date of a placed order. A later change is a new row with a reason; earlier dates stay. */
 public Map<String, Object> setDueDelivery(OperationWorkflow.Actor a, UUID itemId, DueDeliveryRequest r) {
  a.require("m21:order");
  if (itemId == null || r == null || r.commandId() == null) throw new WorkflowViolation("invalid_delivery_date");
  var due = date(r.dueOn(), true, "invalid_delivery_date");
  String reason = r.reason() == null || r.reason().isBlank() ? null : ref(r.reason(), 500, "invalid_delivery_date");
  return store.scoped(a, () -> {
   var prev = jdbc.queryForList("SELECT item_id FROM medicuria_operations.procurement_order_delivery_dates WHERE recorded_by=? AND command_id=?",
     a.actor(), r.commandId());
   if (!prev.isEmpty()) {
    if (!itemId.equals(prev.getFirst().get("item_id"))) throw new WorkflowViolation("idempotency_collision");
    return deliveryView(a, itemId);
   }
   var order = jdbc.queryForList("SELECT state,ordered_at::date AS day FROM medicuria_operations.procurement_orders"
     + " WHERE cell_id=? AND facility_id=? AND item_id=? FOR UPDATE", a.cell(), a.facility(), itemId);
   if (order.isEmpty()) throw new WorkflowViolation("order_not_found");
   if ("CLOSED".equals(order.getFirst().get("state"))) throw new WorkflowViolation("order_closed");
   if (due.isBefore(((java.sql.Date) order.getFirst().get("day")).toLocalDate())) throw new WorkflowViolation("delivery_date_before_order");
   Long earlier = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.procurement_order_delivery_dates"
     + " WHERE cell_id=? AND facility_id=? AND item_id=?", Long.class, a.cell(), a.facility(), itemId);
   if (earlier != null && earlier > 0 && reason == null) throw new WorkflowViolation("delivery_date_change_reason_required");
   UUID id = UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.procurement_order_delivery_dates (delivery_date_id,cell_id,facility_id,item_id,due_on,"
     + "reason,recorded_by,command_id) VALUES (?,?,?,?,?,?,?,?)", id, a.cell(), a.facility(), itemId, java.sql.Date.valueOf(due),
     reason, a.actor(), r.commandId());
   registerAudit(a, earlier != null && earlier > 0 ? "ORDER_DELIVERY_DATE_CHANGED" : "ORDER_DELIVERY_DATE_SET", r.commandId(),
     "delivery-date|" + itemId + "|" + due + "|" + id);
   return deliveryView(a, itemId);
  });
 }
 private Map<String, Object> deliveryView(OperationWorkflow.Actor a, UUID itemId) {
  Map<String, Object> out = new LinkedHashMap<>();
  out.put("itemId", itemId.toString());
  out.put("dates", jdbc.queryForList("SELECT delivery_date_id::text AS \"deliveryDateId\",due_on::text AS \"dueOn\",reason,"
    + "recorded_by::text AS \"recordedBy\",recorded_at::text AS \"recordedAt\" FROM medicuria_operations.procurement_order_delivery_dates"
    + " WHERE cell_id=? AND facility_id=? AND item_id=? ORDER BY recorded_at DESC,delivery_date_id DESC", a.cell(), a.facility(), itemId));
  return out;
 }
 /** The delivery dates agreed for one order. Needs m21:read. */
 public Map<String, Object> deliveryDates(OperationWorkflow.Actor a, UUID itemId) {
  a.require("m21:read");
  if (itemId == null) throw new WorkflowViolation("invalid_delivery_date");
  return store.scoped(a, () -> deliveryView(a, itemId));
 }
 /** On-time delivery: orders with a due date and a goods receipt, on time when the first receipt is no later than the due date plus the
  * hospital's grace days (M21 delivery_on_time_grace_days). Orders without a due date are counted apart, never guessed. */
 public Map<String, Object> deliveryPerformance(OperationWorkflow.Actor a) {
  a.require("m21:read");
  String zone = zones.read(a.cell(), a.facility()).orElseThrow(() -> new WorkflowViolation("facility_zone_not_configured")).getId(); // read before the transaction: it may ask M02
  return store.scoped(a, () -> {
   long grace = FacilitySettings.number(jdbc, a.cell(), a.facility(), "M21", "delivery_on_time_grace_days");
   var rows = jdbc.queryForList("SELECT o.supplier_ref AS \"supplierRef\",s.fields->>'title' AS \"supplierTitle\","
     + "count(*) FILTER (WHERE d.due_on IS NOT NULL AND fr.first_received_at IS NOT NULL) AS delivered,"
     + "count(*) FILTER (WHERE d.due_on IS NOT NULL AND fr.first_received_at IS NOT NULL"
     + "  AND (fr.first_received_at AT TIME ZONE ?)::date <= d.due_on + ?::int) AS \"onTime\","
     + "count(*) FILTER (WHERE d.due_on IS NOT NULL AND fr.first_received_at IS NULL AND d.due_on + ?::int < (clock_timestamp() AT TIME ZONE ?)::date) AS overdue,"
     + "count(*) FILTER (WHERE d.due_on IS NULL) AS \"noDueDate\""
     + " FROM medicuria_operations.procurement_orders o"
     + " LEFT JOIN medicuria_operations.items s ON s.cell_id=o.cell_id AND s.facility_id=o.facility_id"
     + "  AND s.id::text=o.supplier_ref AND s.record_type='SUPPLIER'"
     + ORDER_JOINS
     + " WHERE o.cell_id=? AND o.facility_id=? GROUP BY o.supplier_ref,s.fields->>'title' ORDER BY o.supplier_ref",
     zone, (int) grace, (int) grace, zone, a.cell(), a.facility());
   long delivered = 0, onTime = 0;
   for (var r : rows) {
    long d = StockOfficeService.num(r.get("delivered")), t = StockOfficeService.num(r.get("onTime"));
    delivered += d; onTime += t;
    r.put("onTimePercent", d == 0 ? null : Math.round(t * 1000.0 / d) / 10.0);
   }
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("graceDays", grace);
   out.put("timeZone", zone);
   out.put("delivered", delivered);
   out.put("onTime", onTime);
   out.put("onTimePercent", delivered == 0 ? null : Math.round(onTime * 1000.0 / delivered) / 10.0);
   out.put("bySupplier", rows);
   return out;
  });
 }
 /** Goods receipts (GRN headers) with their order and supplier. */
 public List<Map<String,Object>> receipts(OperationWorkflow.Actor a, int limit) { return receipts(a, ListPage.first(limit)); }
 /** Goods receipts with the quantities accepted and refused. Needs m21:read. */
 public List<Map<String, Object>> receipts(OperationWorkflow.Actor a, ListPage page) {
  a.require("m21:read");
  return q(a, page.sql("receiptRef,purchaseRef", "SELECT r.receipt_ref AS \"receiptRef\",r.item_id::text AS \"itemId\",i.fields->>'title' AS title,"
    + "o.purchase_ref AS \"purchaseRef\",o.supplier_ref AS \"supplierRef\",s.fields->>'title' AS \"supplierTitle\","
    + "r.received_by::text AS \"receivedBy\",r.received_at::text AS \"receivedAt\","
    + "(SELECT count(*) FROM medicuria_operations.procurement_receipt_lines l WHERE l.receipt_id=r.receipt_id) AS lines,"
    + "(SELECT sum(l.quantity_accepted) FROM medicuria_operations.procurement_receipt_lines l WHERE l.receipt_id=r.receipt_id) AS accepted,"
    + "(SELECT sum(l.quantity_received-l.quantity_accepted) FROM medicuria_operations.procurement_receipt_lines l WHERE l.receipt_id=r.receipt_id) AS refused"
    + " FROM medicuria_operations.procurement_receipts r JOIN medicuria_operations.items i"
    + "  ON i.cell_id=r.cell_id AND i.facility_id=r.facility_id AND i.id=r.item_id"
    + " LEFT JOIN medicuria_operations.procurement_orders o ON o.cell_id=r.cell_id AND o.facility_id=r.facility_id AND o.item_id=r.item_id"
    + " LEFT JOIN medicuria_operations.items s ON s.cell_id=o.cell_id AND s.facility_id=o.facility_id"
    + "  AND s.id::text=o.supplier_ref AND s.record_type='SUPPLIER'"
    + " WHERE r.cell_id=? AND r.facility_id=? ORDER BY r.received_at DESC,r.receipt_ref"), page.args(a.cell(), a.facility()));
 }
 /** Supplier invoices with the recorded three-way position of their order. */
 public List<Map<String,Object>> invoices(OperationWorkflow.Actor a, int limit) { return invoices(a, ListPage.first(limit)); }
 /** Supplier invoices with their match state and the amount paid. Needs m21:read. */
 public List<Map<String, Object>> invoices(OperationWorkflow.Actor a, ListPage page) {
  a.require("m21:read");
  return q(a, page.sql("invoiceRef,purchaseRef,supplierTitle", "SELECT v.invoice_ref AS \"invoiceRef\",v.item_id::text AS \"itemId\",i.fields->>'title' AS title,"
    + "o.purchase_ref AS \"purchaseRef\",o.supplier_ref AS \"supplierRef\",s.fields->>'title' AS \"supplierTitle\","
    + "v.amount_minor AS \"amountMinor\",v.currency,v.recorded_at::text AS \"recordedAt\","
    // Received value: the goods accepted less those refused later, at the order price, also after the match. Only a match without receipt lines (an older
    // order) gives its own figure; empty while nothing arrived.
    + "o.amount_minor AS \"orderedMinor\",COALESCE((SELECT sum(medicuria_operations.m21_receipt_line_accepted(rl.cell_id,rl.facility_id,rl.receipt_id,rl.line_no,rl.quantity_accepted)::numeric*l.unit_price_minor)::bigint"
    + " FROM medicuria_operations.procurement_receipt_lines rl JOIN medicuria_operations.procurement_lines l"
    + " ON l.cell_id=rl.cell_id AND l.facility_id=rl.facility_id AND l.item_id=rl.item_id AND l.line_no=rl.line_no"
    + " WHERE rl.cell_id=v.cell_id AND rl.facility_id=v.facility_id AND rl.item_id=v.item_id),m.accepted_minor) AS \"acceptedMinor\",m.invoice_minor AS \"invoiceMinor\","
    + "CASE WHEN m.match_id IS NOT NULL OR EXISTS(SELECT 1 FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=v.cell_id AND f.facility_id=v.facility_id"
    + " AND f.subject_id=v.item_id AND f.form_kind='INVOICE_MATCH' AND f.fields->>'outcome'='MATCHED') THEN 'MATCHED'"
    + " WHEN EXISTS(SELECT 1 FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=v.cell_id AND f.facility_id=v.facility_id"
    + " AND f.subject_id=v.item_id AND f.form_kind='INVOICE_MATCH') THEN 'DIFFERENCE' ELSE 'WAITING' END AS matchState,"
    + "COALESCE((SELECT sum(p.amount_minor) FROM medicuria_operations.procurement_supplier_payments p WHERE p.cell_id=v.cell_id"
    + " AND p.facility_id=v.facility_id AND p.invoice_ref=v.invoice_ref),0) AS \"paidMinor\""
    + " FROM medicuria_operations.procurement_invoices v JOIN medicuria_operations.items i"
    + "  ON i.cell_id=v.cell_id AND i.facility_id=v.facility_id AND i.id=v.item_id"
    + " LEFT JOIN medicuria_operations.procurement_orders o ON o.cell_id=v.cell_id AND o.facility_id=v.facility_id AND o.item_id=v.item_id"
    + " LEFT JOIN medicuria_operations.procurement_matches m ON m.cell_id=v.cell_id AND m.facility_id=v.facility_id AND m.item_id=v.item_id"
    + " LEFT JOIN medicuria_operations.items s ON s.cell_id=o.cell_id AND s.facility_id=o.facility_id"
    + "  AND s.id::text=o.supplier_ref AND s.record_type='SUPPLIER'"
    + " WHERE v.cell_id=? AND v.facility_id=? ORDER BY v.recorded_at DESC,v.invoice_ref"), page.args(a.cell(), a.facility()));
 }
 /** Suppliers with recorded position: documents (expired count), contracts, spend and returns. */
 public List<Map<String,Object>> suppliers(OperationWorkflow.Actor a, int limit) { return suppliers(a, ListPage.first(limit)); }
 /** Suppliers with their documents, contracts, orders and spending. Needs m21:read. */
 public List<Map<String, Object>> suppliers(OperationWorkflow.Actor a, ListPage page) {
  a.require("m21:read");
  return store.scoped(a, () -> {
  long soon = FacilitySettings.number(jdbc, a.cell(), a.facility(), "M21", "contract_ending_soon_days");
  return jdbc.queryForList(page.sql("title", "SELECT i.id::text AS \"supplierId\",i.fields->>'title' AS title,i.status,"
    + CONTRACT_STATE
    + "i.fields->>'phone' AS phone,i.fields->>'email' AS email,"
    + "COALESCE((SELECT count(*) FROM medicuria_operations.procurement_supplier_documents d WHERE d.cell_id=i.cell_id AND d.facility_id=i.facility_id AND d.supplier_id=i.id),0) AS documents,"
    + "COALESCE((SELECT count(*) FROM medicuria_operations.procurement_supplier_documents d WHERE d.cell_id=i.cell_id AND d.facility_id=i.facility_id AND d.supplier_id=i.id AND d.valid_until<medicuria_operations.hospital_today()),0) AS \"expiredDocuments\","
    + "COALESCE((SELECT count(*) FROM medicuria_operations.procurement_supplier_contracts c WHERE c.cell_id=i.cell_id AND c.facility_id=i.facility_id AND c.supplier_id=i.id),0) AS contracts,"
    + "COALESCE((SELECT count(*) FROM medicuria_operations.procurement_orders o WHERE o.cell_id=i.cell_id AND o.facility_id=i.facility_id AND o.supplier_ref=i.id::text),0) AS orders,"
    + "COALESCE((SELECT sum(o.amount_minor) FROM medicuria_operations.procurement_orders o WHERE o.cell_id=i.cell_id AND o.facility_id=i.facility_id AND o.supplier_ref=i.id::text AND NOT EXISTS(SELECT 1 FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=o.cell_id AND f.facility_id=o.facility_id AND f.subject_id=o.item_id AND f.form_kind IN('ORDER_REJECTION','ORDER_CANCEL'))),0) AS \"spendMinor\","
    // V980 drawn forms: registration approval (PENDING until a second person approves) and a supplier change waiting confirmation.
    + "(SELECT f.state FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=i.cell_id AND f.facility_id=i.facility_id AND f.subject_id=i.id AND f.form_kind='SUPPLIER_REGISTRATION') AS \"approvalState\","
    + "EXISTS(SELECT 1 FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=i.cell_id AND f.facility_id=i.facility_id AND f.subject_id=i.id AND f.form_kind='SUPPLIER_EDIT' AND f.state='PENDING') AS \"changePending\","
    + "(SELECT f.fields->>'to' FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=i.cell_id AND f.facility_id=i.facility_id AND f.subject_id=i.id AND f.form_kind='SUPPLIER_STATUS' AND f.state='PENDING') AS \"statusRequested\","
    + "(SELECT f.fields->>'reason' FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=i.cell_id AND f.facility_id=i.facility_id AND f.subject_id=i.id AND f.form_kind='SUPPLIER_STATUS' AND f.state<>'REFUSED' ORDER BY f.recorded_at DESC LIMIT 1) AS \"statusReason\","
    + "(SELECT count(*) FROM medicuria_operations.procurement_orders o JOIN medicuria_operations.items w ON w.cell_id=o.cell_id AND w.facility_id=o.facility_id AND w.id=o.item_id WHERE o.cell_id=i.cell_id AND o.facility_id=i.facility_id AND o.supplier_ref=i.id::text AND w.status='ORDERED') AS \"openOrders\","
    + "(SELECT f.amount_minor FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=i.cell_id AND f.facility_id=i.facility_id AND f.subject_id=i.id AND f.form_kind='STATEMENT_TOTAL' ORDER BY f.recorded_at DESC LIMIT 1) AS \"statementTotalMinor\""
    + " FROM medicuria_operations.items i WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M21' AND i.record_type='SUPPLIER'"
    + " ORDER BY i.fields->>'title',i.id"), page.args(soon, a.cell(), a.facility()));
  });
 }
 /** One row per requisition that has quotations: count, lowest recorded amount, expiry reach. */
 public List<Map<String, Object>> quotationsOverview(OperationWorkflow.Actor a, int limit) {
  a.require("m21:read"); bounded(limit);
  return q(a, "SELECT i.id::text AS \"itemId\",i.fields->>'title' AS title,i.status,"
    + "count(q.quote_id) AS quotations,(SELECT count(*) FROM medicuria_operations.procurement_lines l WHERE l.cell_id=i.cell_id AND l.facility_id=i.facility_id AND l.item_id=i.id) AS lines,min(q.amount_minor) AS \"lowestMinor\",min(q.currency) AS currency,"
    + "bool_and(q.valid_until<medicuria_operations.hospital_today()) AS \"allExpired\",max(q.valid_until)::text AS \"lastValidUntil\""
    + " FROM medicuria_operations.items i JOIN medicuria_operations.procurement_quotations q"
    + "  ON q.cell_id=i.cell_id AND q.facility_id=i.facility_id AND q.item_id=i.id"
    + " WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M21' AND i.record_type='REQUISITION'"
    + " GROUP BY i.id,i.cell_id,i.facility_id,i.fields->>'title',i.status ORDER BY min(q.amount_minor),i.id LIMIT ?", a.cell(), a.facility(), limit);
 }
 /** All framework contracts of the facility, joined to the supplier name. */
 public List<Map<String, Object>> contracts(OperationWorkflow.Actor a, int limit) {
  a.require("m21:read"); bounded(limit);
  return store.scoped(a, () -> jdbc.queryForList("SELECT c.contract_id::text AS \"contractId\",c.supplier_id::text AS \"supplierId\","
    + "s.fields->>'title' AS \"supplierTitle\",c.contract_ref AS \"contractRef\",c.currency,"
    + "c.ceiling_minor AS \"ceilingMinor\",c.valid_from::text AS \"validFrom\",c.valid_until::text AS \"validUntil\","
    + "CASE WHEN e.ended_on IS NOT NULL OR COALESCE(x.new_end,c.valid_until)<medicuria_operations.hospital_today() THEN 'ENDED' WHEN COALESCE(x.new_end,c.valid_until)<=medicuria_operations.hospital_today()+?::int THEN 'ENDING_SOON' ELSE 'RUNNING' END AS state,"
    // V980 drawn forms: an extension moves the end date forward, an end closes the contract; the signed row stays as recorded.
    + "COALESCE(e.ended_on,x.new_end,c.valid_until)::text AS \"effectiveUntil\",e.ended_on IS NOT NULL AS ended"
    + " FROM medicuria_operations.procurement_supplier_contracts c"
    + " LEFT JOIN LATERAL (SELECT max((f.fields->>'newEnd')::date) AS new_end FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=c.cell_id AND f.facility_id=c.facility_id"
    + "  AND f.subject_id=c.contract_id AND f.form_kind='CONTRACT_EXTEND') x ON true"
    + " LEFT JOIN LATERAL (SELECT min(f.recorded_at)::date AS ended_on FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=c.cell_id AND f.facility_id=c.facility_id"
    + "  AND f.subject_id=c.contract_id AND f.form_kind='CONTRACT_END') e ON true"
    + " LEFT JOIN medicuria_operations.items s"
    + "  ON s.cell_id=c.cell_id AND s.facility_id=c.facility_id AND s.id=c.supplier_id"
    + " WHERE c.cell_id=? AND c.facility_id=? ORDER BY c.valid_until,c.contract_ref LIMIT ?", (int) FacilitySettings.number(jdbc, a.cell(), a.facility(), "M21", "contract_ending_soon_days"), a.cell(), a.facility(), limit));
 }
 /** Returns to suppliers across orders. A credit note is expected; none is claimed (finance not connected). */
 public List<Map<String, Object>> supplierReturns(OperationWorkflow.Actor a, int limit) {
  a.require("m21:read"); bounded(limit);
  return q(a, "SELECT r.return_ref AS \"returnRef\",r.item_id::text AS \"itemId\",i.fields->>'title' AS title,"
    + "o.purchase_ref AS \"purchaseRef\",o.supplier_ref AS \"supplierRef\",s.fields->>'title' AS \"supplierTitle\","
    + "r.line_no AS \"lineNo\",r.quantity,r.reason_code AS \"reasonCode\",r.returned_at::text AS \"returnedAt\""
    + " FROM medicuria_operations.procurement_returns r JOIN medicuria_operations.items i"
    + "  ON i.cell_id=r.cell_id AND i.facility_id=r.facility_id AND i.id=r.item_id"
    + " LEFT JOIN medicuria_operations.procurement_orders o ON o.cell_id=r.cell_id AND o.facility_id=r.facility_id AND o.item_id=r.item_id"
    + " LEFT JOIN medicuria_operations.items s ON s.cell_id=o.cell_id AND s.facility_id=o.facility_id"
    + "  AND s.id::text=o.supplier_ref AND s.record_type='SUPPLIER'"
    + " WHERE r.cell_id=? AND r.facility_id=? ORDER BY r.returned_at DESC,r.return_ref LIMIT ?", a.cell(), a.facility(), limit);
 }
 /**
  * Supplier contract state (drawn Contract filter: Under contract, Contract ending soon, No contract) from the recorded contracts
  * valid today; "ending soon" when the latest valid contract ends within the M21 setting contract_ending_soon_days (bound first).
  */
 static final String CONTRACT_STATE =
  "(SELECT CASE WHEN max(c.until) IS NULL THEN 'NO_CONTRACT' WHEN max(c.until)<=medicuria_operations.hospital_today()+?::int THEN 'ENDING_SOON' ELSE 'UNDER_CONTRACT' END"
  // The end as it stands now: an extension moves it, and a contract that was ended does not count from that day on.
  + " FROM (SELECT c.cell_id,c.facility_id,c.supplier_id,c.valid_from,LEAST(COALESCE((SELECT max((f.fields->>'newEnd')::date) FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=c.cell_id AND f.facility_id=c.facility_id AND f.subject_id=c.contract_id AND f.form_kind='CONTRACT_EXTEND'),c.valid_until),"
  + "(SELECT min(f.recorded_at)::date-1 FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=c.cell_id AND f.facility_id=c.facility_id AND f.subject_id=c.contract_id AND f.form_kind='CONTRACT_END')) AS until"
  + "  FROM medicuria_operations.procurement_supplier_contracts c) c WHERE c.cell_id=i.cell_id AND c.facility_id=i.facility_id AND c.supplier_id=i.id"
  + " AND c.valid_from<=medicuria_operations.hospital_today() AND c.until>=medicuria_operations.hospital_today()) AS \"contractState\",";
 /** Per-supplier statement figures from recorded orders, invoices, receipts and returns. */
 public List<Map<String, Object>> supplierStatements(OperationWorkflow.Actor a, int limit) {
  a.require("m21:read"); bounded(limit);
  return store.scoped(a, () -> {
  long soon = FacilitySettings.number(jdbc, a.cell(), a.facility(), "M21", "contract_ending_soon_days");
  return jdbc.queryForList("SELECT i.id::text AS \"supplierId\",i.fields->>'title' AS title,i.status,"
    + CONTRACT_STATE
    + "COALESCE((SELECT count(*) FROM medicuria_operations.procurement_orders o WHERE o.cell_id=i.cell_id AND o.facility_id=i.facility_id AND o.supplier_ref=i.id::text),0) AS orders,"
    + "COALESCE((SELECT sum(o.amount_minor) FROM medicuria_operations.procurement_orders o WHERE o.cell_id=i.cell_id AND o.facility_id=i.facility_id AND o.supplier_ref=i.id::text AND NOT EXISTS(SELECT 1 FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=o.cell_id AND f.facility_id=o.facility_id AND f.subject_id=o.item_id AND f.form_kind IN('ORDER_REJECTION','ORDER_CANCEL'))),0) AS \"orderedMinor\","
    + "COALESCE((SELECT sum(v.amount_minor) FROM medicuria_operations.procurement_invoices v JOIN medicuria_operations.procurement_orders o ON o.cell_id=v.cell_id AND o.facility_id=v.facility_id AND o.item_id=v.item_id WHERE v.cell_id=i.cell_id AND v.facility_id=i.facility_id AND o.supplier_ref=i.id::text),0) AS \"invoicedMinor\","
    + "COALESCE((SELECT count(*) FROM medicuria_operations.procurement_returns r JOIN medicuria_operations.procurement_orders o ON o.cell_id=r.cell_id AND o.facility_id=r.facility_id AND o.item_id=r.item_id WHERE r.cell_id=i.cell_id AND r.facility_id=i.facility_id AND o.supplier_ref=i.id::text),0) AS returns,"
    + "min(o.currency) AS currency"
    + " FROM medicuria_operations.items i LEFT JOIN medicuria_operations.procurement_orders o"
    + "  ON o.cell_id=i.cell_id AND o.facility_id=i.facility_id AND o.supplier_ref=i.id::text"
    + " WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M21' AND i.record_type='SUPPLIER'"
    + " GROUP BY i.id,i.fields->>'title',i.status ORDER BY i.fields->>'title' LIMIT ?", soon, a.cell(), a.facility(), limit);
  });
 }
 /** Three-way position per ordered requisition, judged against the match_tolerance_percent setting. A match counts whether it was made on the invoice page or on the order. */
 public List<Map<String, Object>> threeWay(OperationWorkflow.Actor a, int limit) {
  a.require("m21:read"); bounded(limit);
  return store.scoped(a, () -> {
   long tol = FacilitySettings.number(jdbc, a.cell(), a.facility(), "M21", "match_tolerance_percent");
   var rows = jdbc.queryForList("SELECT i.id::text AS \"itemId\",i.fields->>'title' AS title,i.status,"
     + "o.purchase_ref AS \"purchaseRef\",o.supplier_ref AS \"supplierRef\",o.amount_minor AS \"orderedMinor\","
     + "COALESCE((SELECT sum(medicuria_operations.m21_receipt_line_accepted(rl.cell_id,rl.facility_id,rl.receipt_id,rl.line_no,rl.quantity_accepted)*l.unit_price_minor) FROM medicuria_operations.procurement_receipt_lines rl"
     + " JOIN medicuria_operations.procurement_lines l ON l.cell_id=rl.cell_id AND l.facility_id=rl.facility_id AND l.item_id=rl.item_id AND l.line_no=rl.line_no"
     + " WHERE rl.cell_id=i.cell_id AND rl.facility_id=i.facility_id AND rl.item_id=i.id),0) AS \"acceptedMinor\","
     + "v.amount_minor AS \"invoiceMinor\",v.currency,"
     + "CASE WHEN m.match_id IS NOT NULL OR EXISTS(SELECT 1 FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=o.cell_id AND f.facility_id=o.facility_id"
     + " AND f.subject_id=o.item_id AND f.form_kind='INVOICE_MATCH' AND f.fields->>'outcome'='MATCHED') THEN 'MATCHED'"
     + " WHEN EXISTS(SELECT 1 FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=o.cell_id AND f.facility_id=o.facility_id"
     + " AND f.subject_id=o.item_id AND f.form_kind='INVOICE_MATCH') THEN 'DIFFERENCE' ELSE 'WAITING' END AS matchState"
     + " FROM medicuria_operations.procurement_orders o JOIN medicuria_operations.items i"
     + "  ON i.cell_id=o.cell_id AND i.facility_id=o.facility_id AND i.id=o.item_id"
     + " LEFT JOIN medicuria_operations.procurement_invoices v ON v.cell_id=o.cell_id AND v.facility_id=o.facility_id AND v.item_id=o.item_id"
     + " LEFT JOIN medicuria_operations.procurement_matches m ON m.cell_id=o.cell_id AND m.facility_id=o.facility_id AND m.item_id=o.item_id"
     + " WHERE o.cell_id=? AND o.facility_id=? ORDER BY o.ordered_at DESC LIMIT ?", a.cell(), a.facility(), limit);
   for (var row : rows) {
    long ordered = ((Number) row.get("orderedMinor")).longValue();
    long accepted = ((Number) row.get("acceptedMinor")).longValue();
    Object inv = row.get("invoiceMinor");
    long invoiced = inv == null ? 0 : ((Number) inv).longValue();
    long diff = Math.abs(invoiced - accepted);
    row.put("differenceMinor", diff);
    boolean within = inv != null && (ordered == 0 ? diff == 0 : diff * 100 <= ordered * tol);
    row.put("state", "MATCHED".equals(row.get("matchState")) ? "BALANCED" : inv == null ? "WAITING" : within ? "BALANCED" : "DIFFERENCE");
    row.put("tolerancePercent", tol);
   }
   return rows;
  });
 }

 // ---------------------------------------------------------------- budgets
 public List<Map<String, Object>> budgets(OperationWorkflow.Actor a, int limit) {
  a.require("m21:read"); bounded(limit);
  return q(a, "SELECT u.cost_centre AS \"costCentre\",u.currency,u.limit_minor AS \"limitMinor\",u.committed_minor AS \"committedMinor\","
    // V981: a cancelled order's release makes its amount available again.
    + "u.released_minor AS \"releasedMinor\",(u.limit_minor-u.committed_minor+u.released_minor) AS \"remainingMinor\","
    // As drawn: an order counts as spent when its goods are accepted (goods receipts, order price); until then its amount is on order.
    // Spent is null while nothing was received, never 0.
    + "t.spent AS \"spentMinor\",t.waiting AS \"onOrderMinor\" FROM medicuria_operations.procurement_budgets u LEFT JOIN LATERAL ("
    + "SELECT sum(x.spent)::bigint AS spent,sum(CASE WHEN x.released THEN 0 ELSE GREATEST(x.amount-COALESCE(x.spent,0),0) END)::bigint AS waiting FROM ("
    + "SELECT c.amount_minor AS amount,EXISTS(SELECT 1 FROM medicuria_operations.procurement_budget_releases z WHERE z.cell_id=c.cell_id AND z.facility_id=c.facility_id AND z.item_id=c.item_id) AS released,"
    + "(SELECT sum(medicuria_operations.m21_receipt_line_accepted(rl.cell_id,rl.facility_id,rl.receipt_id,rl.line_no,rl.quantity_accepted)::numeric*l.unit_price_minor) FROM medicuria_operations.procurement_receipt_lines rl JOIN medicuria_operations.procurement_lines l"
    + " ON l.cell_id=rl.cell_id AND l.facility_id=rl.facility_id AND l.item_id=rl.item_id AND l.line_no=rl.line_no"
    + " WHERE rl.cell_id=c.cell_id AND rl.facility_id=c.facility_id AND rl.item_id=c.item_id AND rl.quantity_accepted>0) AS spent"
    + " FROM medicuria_operations.procurement_budget_commitments c WHERE c.cell_id=u.cell_id AND c.facility_id=u.facility_id AND c.cost_centre=u.cost_centre AND c.currency=u.currency) x) t ON true"
    + " WHERE u.cell_id=? AND u.facility_id=? ORDER BY u.cost_centre,u.currency LIMIT ?", a.cell(), a.facility(), limit);
 }
 public record BudgetRequest(String costCentre, String currency, long limitMinor, UUID commandId) {}
 /** Provisioning (V521): creates the unconmitted budget row; the limit can never be edited afterwards. */
 public Map<String, Object> provisionBudget(OperationWorkflow.Actor a, BudgetRequest r) {
  a.require("m21:configure");
  if (r == null || r.commandId() == null || r.limitMinor() < 0 || r.limitMinor() > 1_000_000_000_000L)
   throw new WorkflowViolation("invalid_budget");
  String centre = StockOfficeService.text(r.costCentre(), 160);
  String currency = r.currency() == null ? "" : r.currency().trim().toUpperCase(Locale.ROOT);
  if (!currency.matches("[A-Z]{3}")) throw new WorkflowViolation("invalid_budget");
  return store.scoped(a, () -> {
   var prev = jdbc.queryForList("SELECT limit_minor FROM medicuria_operations.procurement_budgets WHERE cell_id=? AND facility_id=?"
     + " AND cost_centre=? AND currency=?", a.cell(), a.facility(), centre, currency);
   // The limit of a budget is never changed: another amount is refused, not silently answered with the old one.
   if (!prev.isEmpty() && StockOfficeService.num(prev.getFirst().get("limit_minor")) != r.limitMinor()) throw new WorkflowViolation("budget_already_set");
   if (prev.isEmpty()) {
    jdbc.update("INSERT INTO medicuria_operations.procurement_budgets (cell_id,facility_id,cost_centre,currency,limit_minor,committed_minor)"
      + " VALUES (?,?,?,?,?,0)", a.cell(), a.facility(), centre, currency, r.limitMinor());
    registerAudit(a, "BUDGET_PROVISIONED", r.commandId(), "budget|" + centre + "|" + currency + "|" + r.limitMinor());
   }
   return jdbc.queryForMap("SELECT cost_centre AS \"costCentre\",currency,limit_minor AS \"limitMinor\","
     + "committed_minor AS \"committedMinor\",released_minor AS \"releasedMinor\",(limit_minor-committed_minor+released_minor) AS \"remainingMinor\""
     + " FROM medicuria_operations.procurement_budgets WHERE cell_id=? AND facility_id=? AND cost_centre=? AND currency=?",
     a.cell(), a.facility(), centre, currency);
  });
 }

 // ---------------------------------------------------------------- supplier categories
 public record SupplierCategoryRequest(String nameEn, String nameFr, String itemCategories, UUID commandId) {}
 /** Creates a supplier category in both languages. Needs m21:configure. A repeated command returns the category already created. */
 public Map<String, Object> createSupplierCategory(OperationWorkflow.Actor a, SupplierCategoryRequest r) {
  a.require("m21:configure");
  if (r == null || r.commandId() == null) throw new WorkflowViolation("invalid_supplier_category");
  String en = StockOfficeService.text(r.nameEn(), 160), fr = StockOfficeService.text(r.nameFr(), 160);
  String cats = r.itemCategories() == null ? "" : r.itemCategories().strip();
  if (cats.length() > 1000 || cats.chars().anyMatch(c -> c < 32)) throw new WorkflowViolation("invalid_supplier_category");
  return store.scoped(a, () -> {
   var prev = jdbc.queryForList("SELECT category_id FROM medicuria_operations.procurement_supplier_categories"
     + " WHERE created_by=? AND command_id=?", a.actor(), r.commandId());
   UUID id = prev.isEmpty() ? UUID.randomUUID() : (UUID) prev.getFirst().get("category_id");
   if (prev.isEmpty()) {
    jdbc.update("INSERT INTO medicuria_operations.procurement_supplier_categories (category_id,cell_id,facility_id,"
      + "name_en,name_fr,item_categories,created_by,command_id) VALUES (?,?,?,?,?,?,?,?)",
      id, a.cell(), a.facility(), en, fr, cats, a.actor(), r.commandId());
    UUID subject = UUID.nameUUIDFromBytes((a.cell() + ":" + a.facility() + ":M21:stock-office-registers").getBytes(StandardCharsets.UTF_8));
    jdbc.update("INSERT INTO medicuria_operations.items (id,cell_id,facility_id,module_id,record_type,status,version,"
      + "created_by,last_actor,fields) VALUES (?,?,?,?, 'STOCK_REGISTER','REGISTERED',1,?,?,"
      + "'{\"title\":\"Stock office registers (audit subject)\"}'::jsonb) ON CONFLICT DO NOTHING",
      subject, a.cell(), a.facility(), "M21", a.actor(), a.actor());
    Long ver = jdbc.queryForObject("SELECT version FROM medicuria_operations.items WHERE id=?", Long.class, subject);
    jdbc.update("INSERT INTO medicuria_operations.audit_events (event_id,cell_id,facility_id,item_id,module_id,"
      + "action,from_status,to_status,item_version,actor_id,command_id,field_digest) VALUES (?,?,?,?,'M21',"
      + "'SUPPLIER_CATEGORY_CREATED','SUPPLIER_CATEGORY_CREATED','CREATED',?,?,?,?)",
      UUID.randomUUID(), a.cell(), a.facility(), subject, ver == null ? 1 : ver, a.actor(), r.commandId(),
      StockOfficeService.sha("supplier-category|" + id));
   }
   return supplierCategoryView(id);
  });
 }
 // ---------------------------------------------------------------- supplier payments (V620) and documents (V021 register)
 public record SupplierPaymentRequest(String invoiceRef, String paymentRef, long amountMinor, String method, String paidOn,
   String receiptRef, UUID reversesPaymentId, UUID commandId) {}
 public record SupplierDocumentRequest(String supplierRef, String kind, String title, String documentRef, String validUntil, UUID commandId) {}
 private static final java.util.Set<String> PAY_METHODS = java.util.Set.of("BANK_TRANSFER", "CHEQUE", "CASH", "MOBILE_MONEY");
 private static String ref(String v, int max, String code) {
  String s = v == null ? "" : v.strip();
  if (s.isEmpty() || s.length() > max || s.chars().anyMatch(c -> c < 32)) throw new WorkflowViolation(code);
  return s;
 }
 private static java.time.LocalDate date(String v, boolean required, String code) {
  if (v == null || v.isBlank()) { if (required) throw new WorkflowViolation(code); return null; }
  try { return java.time.LocalDate.parse(v.strip()); } catch (RuntimeException e) { throw new WorkflowViolation(code); }
 }
 /** Audit row of a register change. Registers are not items of their own, so their audit hangs on one fixed item per facility. */
 private void registerAudit(OperationWorkflow.Actor a, String action, UUID commandId, String digest) {
  UUID subject = UUID.nameUUIDFromBytes((a.cell() + ":" + a.facility() + ":M21:stock-office-registers").getBytes(StandardCharsets.UTF_8));
  jdbc.update("INSERT INTO medicuria_operations.items (id,cell_id,facility_id,module_id,record_type,status,version,"
    + "created_by,last_actor,fields) VALUES (?,?,?,?, 'STOCK_REGISTER','REGISTERED',1,?,?,"
    + "'{\"title\":\"Stock office registers (audit subject)\"}'::jsonb) ON CONFLICT DO NOTHING",
    subject, a.cell(), a.facility(), "M21", a.actor(), a.actor());
  Long ver = jdbc.queryForObject("SELECT version FROM medicuria_operations.items WHERE id=?", Long.class, subject);
  jdbc.update("INSERT INTO medicuria_operations.audit_events (event_id,cell_id,facility_id,item_id,module_id,"
    + "action,from_status,to_status,item_version,actor_id,command_id,field_digest) VALUES (?,?,?,?,'M21',?,?,'RECORDED',?,?,?,?)",
    UUID.randomUUID(), a.cell(), a.facility(), subject, action, action, ver == null ? 1 : ver, a.actor(), commandId,
    StockOfficeService.sha(digest));
 }
 /** Records a payment made to a supplier against one of its invoices (append-only; a correction is a reversal line).
  * Never more than what is still owed; the person who recorded the invoice may not record its payment. The hospital settings decide whether the
  * order, delivery and invoice must be matched first (supplier_payment_needs_match) and whether the person who asked for or received the goods may
  * record it (supplier_payment_separate_people). The database checks the same (V1327). This is the payment register: it posts nothing to the ledger. */
 public Map<String, Object> recordSupplierPayment(OperationWorkflow.Actor a, SupplierPaymentRequest r) {
  a.require("m21:match");
  if (r == null || r.commandId() == null) throw new WorkflowViolation("invalid_supplier_payment");
  String invoice = ref(r.invoiceRef(), 80, "invalid_supplier_payment"), pref = ref(r.paymentRef(), 80, "invalid_supplier_payment");
  String method = r.method() == null ? "" : r.method().strip().toUpperCase(Locale.ROOT);
  if (!PAY_METHODS.contains(method)) throw new WorkflowViolation("invalid_supplier_payment");
  var paidOn = date(r.paidOn(), true, "invalid_supplier_payment");
  String receipt = r.receiptRef() == null || r.receiptRef().isBlank() ? null : ref(r.receiptRef(), 80, "invalid_supplier_payment");
  boolean reversal = r.reversesPaymentId() != null;
  if (reversal ? r.amountMinor() >= 0 : r.amountMinor() <= 0) throw new WorkflowViolation("invalid_supplier_payment");
  if (Math.abs(r.amountMinor()) > 1_000_000_000_000L) throw new WorkflowViolation("invalid_supplier_payment");
  return store.scoped(a, () -> {
   var prev = jdbc.queryForList("SELECT payment_id FROM medicuria_operations.procurement_supplier_payments WHERE recorded_by=? AND command_id=?",
     a.actor(), r.commandId());
   if (!prev.isEmpty()) return supplierPaymentView((UUID) prev.getFirst().get("payment_id"));
   // One payment per invoice at a time: the balance still owed is read after this lock.
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtext('m21-pay:'||?::text||':'||?))", a.facility().toString(), invoice);
   var inv = jdbc.queryForList("SELECT v.item_id,v.amount_minor,v.currency,v.recorded_by,o.supplier_ref FROM medicuria_operations.procurement_invoices v"
     + " LEFT JOIN medicuria_operations.procurement_orders o ON o.cell_id=v.cell_id AND o.facility_id=v.facility_id AND o.item_id=v.item_id"
     + " WHERE v.cell_id=? AND v.facility_id=? AND v.invoice_ref=?", a.cell(), a.facility(), invoice);
   if (inv.isEmpty() || inv.getFirst().get("supplier_ref") == null) throw new WorkflowViolation("supplier_invoice_not_found");
   var v = inv.getFirst();
   boolean alone = a.actor().equals(v.get("recorded_by"));
   if (alone && !SecondPerson.oneMay(jdbc, a, "M21", SecondPerson.INVOICE)) throw new WorkflowViolation("supplier_payment_same_person");
   if (!reversal && FacilitySettings.number(jdbc, a.cell(), a.facility(), "M21", "supplier_payment_needs_match") == 1
     && !ProcurementGuards.matchStands(jdbc, a.cell(), a.facility(), (UUID) v.get("item_id"))) throw new WorkflowViolation("supplier_payment_needs_match");
   if (!reversal && FacilitySettings.number(jdbc, a.cell(), a.facility(), "M21", "supplier_payment_separate_people") == 1
     && Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.items i WHERE i.id=? AND i.created_by=?)"
       + " OR EXISTS(SELECT 1 FROM medicuria_operations.procurement_receipts r WHERE r.cell_id=? AND r.facility_id=? AND r.item_id=? AND r.received_by=?)",
      Boolean.class, v.get("item_id"), a.actor(), a.cell(), a.facility(), v.get("item_id"), a.actor())))
    throw new WorkflowViolation("supplier_payment_same_person");
   long amount = StockOfficeService.num(v.get("amount_minor"));
   // Reversals are negative, so this sum is what has really been paid.
   Long paid = jdbc.queryForObject("SELECT COALESCE(sum(amount_minor),0) FROM medicuria_operations.procurement_supplier_payments"
     + " WHERE cell_id=? AND facility_id=? AND invoice_ref=?", Long.class, a.cell(), a.facility(), invoice);
   if (!reversal && (paid == null ? 0 : paid) + r.amountMinor() > amount) throw new WorkflowViolation("supplier_payment_exceeds_balance");
   // Goods refused after the invoice was matched are not paid until their replacement is accepted (V1953).
   if (!reversal && FacilitySettings.number(jdbc, a.cell(), a.facility(), "M21", "supplier_payment_needs_match") == 1) {
    Long most = jdbc.queryForObject("SELECT medicuria_operations.m21_payment_limit(?,?,?)", Long.class, a.cell(), a.facility(), v.get("item_id"));
    if (most != null && (paid == null ? 0 : paid) + r.amountMinor() > most) throw new WorkflowViolation("supplier_payment_goods_refused");
   }
   if (!jdbc.queryForList("SELECT 1 FROM medicuria_operations.procurement_supplier_payments WHERE cell_id=? AND facility_id=? AND payment_ref=?",
     a.cell(), a.facility(), pref).isEmpty()) throw new WorkflowViolation("supplier_payment_ref_taken");
   UUID id = UUID.randomUUID();
   try {
    jdbc.update("INSERT INTO medicuria_operations.procurement_supplier_payments (payment_id,cell_id,facility_id,supplier_ref,invoice_ref,payment_ref,"
      + "amount_minor,currency,method,paid_on,receipt_ref,reverses_payment_id,recorded_by,command_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      id, a.cell(), a.facility(), v.get("supplier_ref"), invoice, pref, r.amountMinor(), String.valueOf(v.get("currency")).trim(), method,
      paidOn, receipt, r.reversesPaymentId(), a.actor(), r.commandId());
   } catch (org.springframework.dao.DataIntegrityViolationException e) { throw new WorkflowViolation("supplier_payment_reversal_invalid"); }
   registerAudit(a, reversal ? "SUPPLIER_PAYMENT_REVERSED" : "SUPPLIER_PAYMENT_RECORDED", r.commandId(), "supplier-payment|" + id);
   if (alone) SecondPerson.audit(jdbc, a, "M21", (UUID) v.get("item_id"), "INVOICE_PAID_WITHOUT_SECOND_PERSON", r.commandId(), "supplier-payment|" + id);
   return supplierPaymentView(id);
  });
 }
 private Map<String, Object> supplierPaymentView(UUID id) {
  return jdbc.queryForMap("SELECT payment_id::text AS \"paymentId\",supplier_ref AS \"supplierRef\",invoice_ref AS \"invoiceRef\","
    + "payment_ref AS \"paymentRef\",amount_minor AS \"amountMinor\",currency,method,paid_on::text AS \"paidOn\",receipt_ref AS \"receiptRef\","
    + "reverses_payment_id::text AS \"reversesPaymentId\",recorded_at::text AS \"recordedAt\""
    + " FROM medicuria_operations.procurement_supplier_payments WHERE payment_id=?", id);
 }
 /** Payments made to suppliers, or to one of them. Needs m21:read. A reversal is its own line and names the payment it reverses. */
 public List<Map<String, Object>> supplierPayments(OperationWorkflow.Actor a, String supplierRef, int limit) {
  a.require("m21:read"); bounded(limit);
  return q(a, "SELECT payment_id::text AS \"paymentId\",supplier_ref AS \"supplierRef\",invoice_ref AS \"invoiceRef\","
    + "payment_ref AS \"paymentRef\",amount_minor AS \"amountMinor\",currency,method,paid_on::text AS \"paidOn\",receipt_ref AS \"receiptRef\","
    + "reverses_payment_id::text AS \"reversesPaymentId\",recorded_at::text AS \"recordedAt\""
    + " FROM medicuria_operations.procurement_supplier_payments WHERE cell_id=? AND facility_id=? AND (?::text IS NULL OR supplier_ref=?)"
    + " ORDER BY paid_on DESC,recorded_at DESC LIMIT ?", a.cell(), a.facility(), supplierRef, supplierRef, limit);
 }
 private static UUID supplierId(String v) {
  try { return UUID.fromString(ref(v, 80, "invalid_supplier_document")); }
  catch (IllegalArgumentException e) { throw new WorkflowViolation("supplier_not_found"); }
 }
 /**
  * Maps the office kinds onto the V021 register kinds. Any other word is a kind of the hospital: the hospital's list (supplier_document_kinds) decides
  * on it, in recordSupplierDocument.
  */
 private static String registerKind(String kind) {
  String k = kind == null ? "" : kind.strip().toUpperCase(Locale.ROOT);
  return switch (k) {
   case "LICENCE", "QUALITY_CERTIFICATE" -> "QUALIFICATION";
   case "TAX_CERTIFICATE" -> "TAX";
   case "CONTRACT" -> "OTHER";
   default -> k;
  };
 }
 /** A word of the hospital's own list stays as it is, also when an office kind has the same name (LICENCE); else the office kind is mapped. */
 private String documentKind(OperationWorkflow.Actor a, String kind) {
  String k = kind == null ? "" : kind.strip().toUpperCase(Locale.ROOT);
  try { FacilitySettings.requireCode(jdbc, a.cell(), a.facility(), "M21", "supplier_document_kinds", k, "invalid_supplier_document"); return k; }
  catch (WorkflowViolation e) { return registerKind(k); }
 }
 /**
  * Records a supplier document in the existing M21 register (V021 procurement_supplier_documents, shared with
  * ProcurementExtService). One row per supplier and documentRef, never edited; the same send again returns that row.
  */
 public Map<String, Object> recordSupplierDocument(OperationWorkflow.Actor a, SupplierDocumentRequest r) {
  a.require("m21:qualify");
  if (r == null || r.commandId() == null) throw new WorkflowViolation("invalid_supplier_document");
  final UUID sup = supplierId(r.supplierRef());
  String dref = ref(r.documentRef(), 160, "invalid_supplier_document");
  if (!dref.matches("[A-Za-z0-9_.:/-]{1,160}")) throw new WorkflowViolation("invalid_supplier_document");
  var until = date(r.validUntil(), true, "invalid_supplier_document");
  try {
   return store.scoped(a, () -> {
    String kind = documentKind(a, r.kind());
    var items = jdbc.queryForList("SELECT status,version FROM medicuria_operations.items WHERE cell_id=? AND facility_id=?"
      + " AND module_id='M21' AND record_type='SUPPLIER' AND id=?", a.cell(), a.facility(), sup);
    if (items.isEmpty()) throw new WorkflowViolation("supplier_not_found");
    var prev = jdbc.queryForList("SELECT doc_id,doc_kind,valid_until::text AS vu FROM medicuria_operations.procurement_supplier_documents"
      + " WHERE cell_id=? AND facility_id=? AND supplier_id=? AND doc_ref=?", a.cell(), a.facility(), sup, dref);
    if (!prev.isEmpty()) {
     var p = prev.getFirst();
     if (kind.equals(p.get("doc_kind")) && until.toString().equals(p.get("vu"))) return supplierDocumentView((UUID) p.get("doc_id"));
     throw new WorkflowViolation("document_conflict");
    }
    FacilitySettings.requireCode(jdbc, a.cell(), a.facility(), "M21", "supplier_document_kinds", kind, "invalid_supplier_document");
    UUID id = UUID.randomUUID();
    jdbc.update("INSERT INTO medicuria_operations.procurement_supplier_documents (doc_id,cell_id,facility_id,supplier_id,"
      + "doc_kind,doc_ref,valid_until,recorded_by) VALUES (?,?,?,?,?,?,?,?)",
      id, a.cell(), a.facility(), sup, kind, dref, java.sql.Date.valueOf(until), a.actor());
    var s = items.getFirst();
    jdbc.update("INSERT INTO medicuria_operations.audit_events (event_id,cell_id,facility_id,item_id,module_id,action,from_status,"
      + "to_status,item_version,actor_id,command_id,field_digest) VALUES (?,?,?,?,'M21','SUPPLIER_DOCUMENT_RECORDED',?,?,?,?,?,?)",
      UUID.randomUUID(), a.cell(), a.facility(), sup, s.get("status"), s.get("status"), s.get("version"), a.actor(),
      r.commandId(), ProcurementService.sha(sup + "|" + kind + "|" + dref + "|" + until));
    return supplierDocumentView(id);
   });
  } catch (org.springframework.dao.DataIntegrityViolationException e) {
   throw new WorkflowViolation("concurrent_conflict");
  }
 }
 private static final String DOC_COLS = "doc_id::text AS \"documentId\",supplier_id::text AS \"supplierRef\",doc_kind AS kind,"
   + "NULL::text AS title,doc_ref AS \"documentRef\",valid_until::text AS \"validUntil\",recorded_at::text AS \"recordedAt\","
   + "CASE WHEN valid_until<medicuria_operations.hospital_today() THEN 'EXPIRED' WHEN valid_until<=medicuria_operations.hospital_today()+30 THEN 'EXPIRING_SOON' ELSE 'VALID' END AS state";
 private Map<String, Object> supplierDocumentView(UUID id) {
  return jdbc.queryForMap("SELECT " + DOC_COLS + " FROM medicuria_operations.procurement_supplier_documents WHERE doc_id=?", id);
 }
 /** The documents of all suppliers, or of one of them. Needs m21:read. */
 public List<Map<String, Object>> supplierDocuments(OperationWorkflow.Actor a, String supplierRef, int limit) {
  a.require("m21:read"); bounded(limit);
  return q(a, "SELECT " + DOC_COLS + " FROM medicuria_operations.procurement_supplier_documents WHERE cell_id=? AND facility_id=?"
    + " AND (?::text IS NULL OR supplier_id::text=?) ORDER BY recorded_at DESC LIMIT ?", a.cell(), a.facility(), supplierRef, supplierRef, limit);
 }
 /** What one supplier supplied: products with their latest order and price, its quotations and the batches received from it. Each list
  * gives its latest 200 rows. Needs m21:read. */
 public Map<String, Object> suppliedBy(OperationWorkflow.Actor a, UUID supplierId) {
  a.require("m21:read");
  if (supplierId == null) throw new WorkflowViolation("supplier_not_found");
  return store.scoped(a, () -> {
   String s = supplierId.toString();
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("supplierId", s);
   // A product is its stock item, or its written description where the order line names no item. One row per currency.
   out.put("products", jdbc.queryForList("SELECT x.\"stockItemId\",x.description,x.unit,x.quantity AS \"lastQuantity\",x.price AS \"lastPriceMinor\",x.currency,"
     + "x.\"orderedAt\",x.\"purchaseRef\",x.\"itemId\",x.orders FROM (SELECT l.stock_item_id::text AS \"stockItemId\",l.description,l.unit,l.quantity,"
     + "l.unit_price_minor AS price,trim(o.currency) AS currency,o.ordered_at::text AS \"orderedAt\",o.ordered_at AS placed_at,o.purchase_ref AS \"purchaseRef\",o.item_id::text AS \"itemId\","
     + "count(*) OVER (PARTITION BY COALESCE(l.stock_item_id::text,lower(l.description)),o.currency) AS orders,"
     + "row_number() OVER (PARTITION BY COALESCE(l.stock_item_id::text,lower(l.description)),o.currency ORDER BY o.ordered_at DESC,o.item_id,l.line_no) AS n"
     + " FROM medicuria_operations.procurement_lines l JOIN medicuria_operations.procurement_orders o"
     + "  ON o.cell_id=l.cell_id AND o.facility_id=l.facility_id AND o.item_id=l.item_id"
     + " WHERE l.cell_id=? AND l.facility_id=? AND o.supplier_ref=? AND NOT EXISTS(SELECT 1 FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=o.cell_id AND f.facility_id=o.facility_id AND f.subject_id=o.item_id AND f.form_kind IN('ORDER_REJECTION','ORDER_CANCEL'))) x WHERE x.n=1 ORDER BY x.placed_at DESC,x.description LIMIT 200", a.cell(), a.facility(), s));
   out.put("quotations", jdbc.queryForList("SELECT q.item_id::text AS \"itemId\",q.quote_ref AS \"quoteRef\",i.fields->>'title' AS title,q.amount_minor AS \"amountMinor\","
     + "trim(q.currency) AS currency,q.valid_until::text AS \"validUntil\",q.valid_until<medicuria_operations.hospital_today() AS expired,q.recorded_at::text AS \"recordedAt\","
     + "EXISTS(SELECT 1 FROM medicuria_operations.procurement_orders o WHERE o.cell_id=q.cell_id AND o.facility_id=q.facility_id AND o.item_id=q.item_id AND o.supplier_ref=q.supplier_ref::text) AS ordered"
     + " FROM medicuria_operations.procurement_quotations q JOIN medicuria_operations.items i ON i.cell_id=q.cell_id AND i.facility_id=q.facility_id AND i.id=q.item_id"
     + " WHERE q.cell_id=? AND q.facility_id=? AND q.supplier_ref=? ORDER BY q.recorded_at DESC,q.quote_ref LIMIT 200", a.cell(), a.facility(), supplierId));
   out.put("batches", jdbc.queryForList("SELECT rl.lot_code AS lot,l.description,rl.stock_item_id::text AS \"stockItemId\",rl.expiry_date::text AS \"expiryDate\","
     + "rl.quantity_accepted AS accepted,r.receipt_ref AS \"receiptRef\",r.item_id::text AS \"itemId\",r.received_at::text AS \"receivedAt\""
     + " FROM medicuria_operations.procurement_receipt_lines rl"
     + " JOIN medicuria_operations.procurement_receipts r ON r.cell_id=rl.cell_id AND r.facility_id=rl.facility_id AND r.receipt_id=rl.receipt_id"
     + " JOIN medicuria_operations.procurement_orders o ON o.cell_id=r.cell_id AND o.facility_id=r.facility_id AND o.item_id=r.item_id"
     + " JOIN medicuria_operations.procurement_lines l ON l.cell_id=rl.cell_id AND l.facility_id=rl.facility_id AND l.item_id=rl.item_id AND l.line_no=rl.line_no"
     + " WHERE rl.cell_id=? AND rl.facility_id=? AND o.supplier_ref=? AND rl.lot_code IS NOT NULL"
     + " ORDER BY r.received_at DESC,r.receipt_ref,rl.line_no LIMIT 200", a.cell(), a.facility(), s));
   return out;
  });
 }
 private Map<String, Object> supplierCategoryView(UUID id) {
  return jdbc.queryForMap("SELECT c.category_id::text AS \"categoryId\",c.name_en AS \"nameEn\",c.name_fr AS \"nameFr\","
    + "c.item_categories AS \"itemCategories\",c.state,"
    + "(SELECT count(*) FROM medicuria_operations.items i WHERE i.cell_id=c.cell_id AND i.facility_id=c.facility_id"
    + " AND i.module_id='M21' AND i.record_type='SUPPLIER' AND i.fields->>'supplierCategory'=c.category_id::text) AS suppliers"
    + " FROM medicuria_operations.procurement_supplier_categories c WHERE c.category_id=?", id);
 }
 /** Supplier categories with the number of suppliers in each. Needs m21:read. */
 public List<Map<String, Object>> supplierCategories(OperationWorkflow.Actor a, int limit) {
  a.require("m21:read"); bounded(limit);
  return q(a, "SELECT c.category_id::text AS \"categoryId\",c.name_en AS \"nameEn\",c.name_fr AS \"nameFr\","
    + "c.item_categories AS \"itemCategories\",c.state,"
    + "(SELECT count(*) FROM medicuria_operations.items i WHERE i.cell_id=c.cell_id AND i.facility_id=c.facility_id"
    + " AND i.module_id='M21' AND i.record_type='SUPPLIER' AND (i.fields->>'supplierCategory'=c.category_id::text"
    + " OR (SELECT f.fields->>'categoryId' FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=i.cell_id AND f.facility_id=i.facility_id"
    + " AND f.subject_id=i.id AND f.form_kind IN('SUPPLIER_REGISTRATION','SUPPLIER_EDIT') AND f.state IN('RECORDED','SIGNED','PENDING')"
    + " AND f.fields->>'categoryId' IS NOT NULL AND (f.form_kind='SUPPLIER_REGISTRATION' OR f.state<>'PENDING')"
    + " ORDER BY f.recorded_at DESC LIMIT 1)=c.category_id::text)) AS suppliers"
    // V980 drawn "Edit" form: the latest name and coverage entered; the category row keeps what it was created with.
    + ",(SELECT f.fields->>'name' FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=c.cell_id AND f.facility_id=c.facility_id"
    + " AND f.subject_id=c.category_id AND f.form_kind='CATEGORY_EDIT' AND f.fields->>'name' IS NOT NULL ORDER BY f.recorded_at DESC LIMIT 1) AS \"editedName\""
    + ",(SELECT f.fields->>'covers' FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=c.cell_id AND f.facility_id=c.facility_id"
    + " AND f.subject_id=c.category_id AND f.form_kind='CATEGORY_EDIT' AND f.fields->>'covers' IS NOT NULL ORDER BY f.recorded_at DESC LIMIT 1) AS \"editedCovers\""
    + " FROM medicuria_operations.procurement_supplier_categories c WHERE c.cell_id=? AND c.facility_id=?"
    + " ORDER BY c.name_en LIMIT ?", a.cell(), a.facility(), limit);
 }
 /** Retire is a status change: the category and its history stay. */
 public Map<String, Object> retireSupplierCategory(OperationWorkflow.Actor a, UUID id, boolean retire, UUID commandId) {
  a.require("m21:configure");
  if (id == null || commandId == null) throw new WorkflowViolation("invalid_supplier_category");
  return store.scoped(a, () -> {
   var rows = jdbc.queryForList("SELECT state FROM medicuria_operations.procurement_supplier_categories WHERE category_id=? FOR UPDATE", id);
   if (rows.size() != 1) throw new WorkflowViolation("not_found");
   String to = retire ? "RETIRED" : "ACTIVE";
   if (!to.equals(rows.getFirst().get("state"))) {
    jdbc.update("UPDATE medicuria_operations.procurement_supplier_categories SET state=? WHERE category_id=?", to, id);
    registerAudit(a, retire ? "SUPPLIER_CATEGORY_RETIRED" : "SUPPLIER_CATEGORY_RESTORED", commandId, "supplier-category|" + id + "|" + to);
   }
   return supplierCategoryView(id);
  });
 }
}
