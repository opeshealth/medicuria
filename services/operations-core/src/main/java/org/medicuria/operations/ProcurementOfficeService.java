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
 public ProcurementOfficeService(OperationsStore store, JdbcTemplate jdbc) {
  this.store = Objects.requireNonNull(store); this.jdbc = Objects.requireNonNull(jdbc);
 }
 static void bounded(int limit) { if (limit < 1 || limit > 200) throw new WorkflowViolation("invalid_limit"); }

 private List<Map<String, Object>> q(OperationWorkflow.Actor a, String sql, Object... args) {
  return store.scoped(a, () -> jdbc.queryForList(sql, args));
 }

 /** Requisitions with their order (when placed) and recorded line estimate. */
 public List<Map<String, Object>> requisitions(OperationWorkflow.Actor a, int limit) {
  a.require("m21:read"); bounded(limit);
  return q(a, "SELECT i.id::text AS \"itemId\",i.status,i.fields->>'title' AS title,i.fields->>'currency' AS currency,"
    + "i.fields->>'costCentre' AS \"costCentre\",i.fields->>'urgencyCode' AS urgency,"
    + "COALESCE((SELECT count(*) FROM medicuria_operations.procurement_lines l WHERE l.cell_id=i.cell_id AND l.facility_id=i.facility_id AND l.item_id=i.id),0) AS lines,"
    + "COALESCE((SELECT sum(l.quantity*l.unit_price_minor) FROM medicuria_operations.procurement_lines l WHERE l.cell_id=i.cell_id AND l.facility_id=i.facility_id AND l.item_id=i.id),0) AS \"estimateMinor\","
    + "o.purchase_ref AS \"purchaseRef\",o.supplier_ref AS \"supplierRef\",o.state AS \"orderState\",o.amount_minor AS \"orderAmountMinor\","
    + "o.ordered_at::text AS \"orderedAt\""
    + " FROM medicuria_operations.items i LEFT JOIN medicuria_operations.procurement_orders o"
    + "  ON o.cell_id=i.cell_id AND o.facility_id=i.facility_id AND o.item_id=i.id"
    + " WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M21' AND i.record_type='REQUISITION'"
    + " ORDER BY i.updated_at DESC,i.id LIMIT ?", a.cell(), a.facility(), limit);
 }
 /** Purchase orders joined to their requisition title and supplier name (when the supplier is a recorded supplier). */
 public List<Map<String, Object>> orders(OperationWorkflow.Actor a, int limit) {
  a.require("m21:read"); bounded(limit);
  return q(a, "SELECT o.item_id::text AS \"itemId\",i.status,i.fields->>'title' AS title,o.purchase_ref AS \"purchaseRef\","
    + "o.supplier_ref AS \"supplierRef\",s.fields->>'title' AS \"supplierTitle\",o.state,o.amount_minor AS \"amountMinor\","
    + "o.currency,o.receipt_ref AS \"receiptRef\",o.invoice_ref AS \"invoiceRef\",o.ordered_at::text AS \"orderedAt\""
    + " FROM medicuria_operations.procurement_orders o JOIN medicuria_operations.items i"
    + "  ON i.cell_id=o.cell_id AND i.facility_id=o.facility_id AND i.id=o.item_id"
    + " LEFT JOIN medicuria_operations.items s ON s.cell_id=o.cell_id AND s.facility_id=o.facility_id"
    + "  AND s.id::text=o.supplier_ref AND s.record_type='SUPPLIER'"
    + " WHERE o.cell_id=? AND o.facility_id=? ORDER BY o.ordered_at DESC,o.purchase_ref LIMIT ?", a.cell(), a.facility(), limit);
 }
 /** Goods receipts (GRN headers) with their order and supplier. */
 public List<Map<String, Object>> receipts(OperationWorkflow.Actor a, int limit) {
  a.require("m21:read"); bounded(limit);
  return q(a, "SELECT r.receipt_ref AS \"receiptRef\",r.item_id::text AS \"itemId\",i.fields->>'title' AS title,"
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
    + " WHERE r.cell_id=? AND r.facility_id=? ORDER BY r.received_at DESC,r.receipt_ref LIMIT ?", a.cell(), a.facility(), limit);
 }
 /** Supplier invoices with the recorded three-way position of their order. */
 public List<Map<String, Object>> invoices(OperationWorkflow.Actor a, int limit) {
  a.require("m21:read"); bounded(limit);
  return q(a, "SELECT v.invoice_ref AS \"invoiceRef\",v.item_id::text AS \"itemId\",i.fields->>'title' AS title,"
    + "o.purchase_ref AS \"purchaseRef\",o.supplier_ref AS \"supplierRef\",s.fields->>'title' AS \"supplierTitle\","
    + "v.amount_minor AS \"amountMinor\",v.currency,v.recorded_at::text AS \"recordedAt\","
    + "o.amount_minor AS \"orderedMinor\",m.accepted_minor AS \"acceptedMinor\",m.invoice_minor AS \"invoiceMinor\","
    + "CASE WHEN m.match_id IS NULL THEN 'WAITING' ELSE 'MATCHED' END AS matchState,"
    + "COALESCE((SELECT sum(p.amount_minor) FROM medicuria_operations.procurement_supplier_payments p WHERE p.cell_id=v.cell_id"
    + " AND p.facility_id=v.facility_id AND p.invoice_ref=v.invoice_ref),0) AS \"paidMinor\""
    + " FROM medicuria_operations.procurement_invoices v JOIN medicuria_operations.items i"
    + "  ON i.cell_id=v.cell_id AND i.facility_id=v.facility_id AND i.id=v.item_id"
    + " LEFT JOIN medicuria_operations.procurement_orders o ON o.cell_id=v.cell_id AND o.facility_id=v.facility_id AND o.item_id=v.item_id"
    + " LEFT JOIN medicuria_operations.procurement_matches m ON m.cell_id=v.cell_id AND m.facility_id=v.facility_id AND m.item_id=v.item_id"
    + " LEFT JOIN medicuria_operations.items s ON s.cell_id=o.cell_id AND s.facility_id=o.facility_id"
    + "  AND s.id::text=o.supplier_ref AND s.record_type='SUPPLIER'"
    + " WHERE v.cell_id=? AND v.facility_id=? ORDER BY v.recorded_at DESC,v.invoice_ref LIMIT ?", a.cell(), a.facility(), limit);
 }
 /** Suppliers with recorded position: documents (expired count), contracts, spend and returns. */
 public List<Map<String, Object>> suppliers(OperationWorkflow.Actor a, int limit) {
  a.require("m21:read"); bounded(limit);
  return q(a, "SELECT i.id::text AS \"supplierId\",i.fields->>'title' AS title,i.status,"
    + "i.fields->>'phone' AS phone,i.fields->>'email' AS email,"
    + "COALESCE((SELECT count(*) FROM medicuria_operations.procurement_supplier_documents d WHERE d.cell_id=i.cell_id AND d.facility_id=i.facility_id AND d.supplier_id=i.id),0) AS documents,"
    + "COALESCE((SELECT count(*) FROM medicuria_operations.procurement_supplier_documents d WHERE d.cell_id=i.cell_id AND d.facility_id=i.facility_id AND d.supplier_id=i.id AND d.valid_until<current_date),0) AS \"expiredDocuments\","
    + "COALESCE((SELECT count(*) FROM medicuria_operations.procurement_supplier_contracts c WHERE c.cell_id=i.cell_id AND c.facility_id=i.facility_id AND c.supplier_id=i.id),0) AS contracts,"
    + "COALESCE((SELECT count(*) FROM medicuria_operations.procurement_orders o WHERE o.cell_id=i.cell_id AND o.facility_id=i.facility_id AND o.supplier_ref=i.id::text),0) AS orders,"
    + "COALESCE((SELECT sum(o.amount_minor) FROM medicuria_operations.procurement_orders o WHERE o.cell_id=i.cell_id AND o.facility_id=i.facility_id AND o.supplier_ref=i.id::text),0) AS \"spendMinor\""
    + " FROM medicuria_operations.items i WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M21' AND i.record_type='SUPPLIER'"
    + " ORDER BY i.fields->>'title',i.id LIMIT ?", a.cell(), a.facility(), limit);
 }
 /** One row per requisition that has quotations: count, lowest recorded amount, expiry reach. */
 public List<Map<String, Object>> quotationsOverview(OperationWorkflow.Actor a, int limit) {
  a.require("m21:read"); bounded(limit);
  return q(a, "SELECT i.id::text AS \"itemId\",i.fields->>'title' AS title,i.status,"
    + "count(q.quote_id) AS quotations,min(q.amount_minor) AS \"lowestMinor\",min(q.currency) AS currency,"
    + "bool_and(q.valid_until<current_date) AS \"allExpired\",max(q.valid_until)::text AS \"lastValidUntil\""
    + " FROM medicuria_operations.items i JOIN medicuria_operations.procurement_quotations q"
    + "  ON q.cell_id=i.cell_id AND q.facility_id=i.facility_id AND q.item_id=i.id"
    + " WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M21' AND i.record_type='REQUISITION'"
    + " GROUP BY i.id,i.fields->>'title',i.status ORDER BY min(q.amount_minor),i.id LIMIT ?", a.cell(), a.facility(), limit);
 }
 /** All framework contracts of the facility, joined to the supplier name. */
 public List<Map<String, Object>> contracts(OperationWorkflow.Actor a, int limit) {
  a.require("m21:read"); bounded(limit);
  return q(a, "SELECT c.contract_id::text AS \"contractId\",c.supplier_id::text AS \"supplierId\","
    + "s.fields->>'title' AS \"supplierTitle\",c.contract_ref AS \"contractRef\",c.currency,"
    + "c.ceiling_minor AS \"ceilingMinor\",c.valid_from::text AS \"validFrom\",c.valid_until::text AS \"validUntil\","
    + "CASE WHEN c.valid_until<current_date THEN 'ENDED' WHEN c.valid_until<=current_date+30 THEN 'ENDING_SOON' ELSE 'RUNNING' END AS state"
    + " FROM medicuria_operations.procurement_supplier_contracts c LEFT JOIN medicuria_operations.items s"
    + "  ON s.cell_id=c.cell_id AND s.facility_id=c.facility_id AND s.id=c.supplier_id"
    + " WHERE c.cell_id=? AND c.facility_id=? ORDER BY c.valid_until,c.contract_ref LIMIT ?", a.cell(), a.facility(), limit);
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
 /** Per-supplier statement figures from recorded orders, invoices, receipts and returns. */
 public List<Map<String, Object>> supplierStatements(OperationWorkflow.Actor a, int limit) {
  a.require("m21:read"); bounded(limit);
  return q(a, "SELECT i.id::text AS \"supplierId\",i.fields->>'title' AS title,i.status,"
    + "COALESCE((SELECT count(*) FROM medicuria_operations.procurement_orders o WHERE o.cell_id=i.cell_id AND o.facility_id=i.facility_id AND o.supplier_ref=i.id::text),0) AS orders,"
    + "COALESCE((SELECT sum(o.amount_minor) FROM medicuria_operations.procurement_orders o WHERE o.cell_id=i.cell_id AND o.facility_id=i.facility_id AND o.supplier_ref=i.id::text),0) AS \"orderedMinor\","
    + "COALESCE((SELECT sum(v.amount_minor) FROM medicuria_operations.procurement_invoices v JOIN medicuria_operations.procurement_orders o ON o.cell_id=v.cell_id AND o.facility_id=v.facility_id AND o.item_id=v.item_id WHERE v.cell_id=i.cell_id AND v.facility_id=i.facility_id AND o.supplier_ref=i.id::text),0) AS \"invoicedMinor\","
    + "COALESCE((SELECT count(*) FROM medicuria_operations.procurement_returns r JOIN medicuria_operations.procurement_orders o ON o.cell_id=r.cell_id AND o.facility_id=r.facility_id AND o.item_id=r.item_id WHERE r.cell_id=i.cell_id AND r.facility_id=i.facility_id AND o.supplier_ref=i.id::text),0) AS returns,"
    + "min(o.currency) AS currency"
    + " FROM medicuria_operations.items i LEFT JOIN medicuria_operations.procurement_orders o"
    + "  ON o.cell_id=i.cell_id AND o.facility_id=i.facility_id AND o.supplier_ref=i.id::text"
    + " WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M21' AND i.record_type='SUPPLIER'"
    + " GROUP BY i.id,i.fields->>'title',i.status ORDER BY i.fields->>'title' LIMIT ?", a.cell(), a.facility(), limit);
 }
 /** Three-way position per ordered requisition, judged against the match_tolerance_percent setting. */
 public List<Map<String, Object>> threeWay(OperationWorkflow.Actor a, int limit) {
  a.require("m21:read"); bounded(limit);
  return store.scoped(a, () -> {
   long tol = FacilitySettings.number(jdbc, a.cell(), a.facility(), "M21", "match_tolerance_percent");
   var rows = jdbc.queryForList("SELECT i.id::text AS \"itemId\",i.fields->>'title' AS title,i.status,"
     + "o.purchase_ref AS \"purchaseRef\",o.supplier_ref AS \"supplierRef\",o.amount_minor AS \"orderedMinor\","
     + "COALESCE((SELECT sum(rl.quantity_accepted*l.unit_price_minor) FROM medicuria_operations.procurement_receipt_lines rl"
     + " JOIN medicuria_operations.procurement_lines l ON l.cell_id=rl.cell_id AND l.facility_id=rl.facility_id AND l.item_id=rl.item_id AND l.line_no=rl.line_no"
     + " WHERE rl.cell_id=i.cell_id AND rl.facility_id=i.facility_id AND rl.item_id=i.id),0) AS \"acceptedMinor\","
     + "v.amount_minor AS \"invoiceMinor\",v.currency,"
     + "CASE WHEN m.match_id IS NULL THEN 'WAITING' ELSE 'MATCHED' END AS matchState"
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
  return q(a, "SELECT cost_centre AS \"costCentre\",currency,limit_minor AS \"limitMinor\",committed_minor AS \"committedMinor\","
    + "(limit_minor-committed_minor) AS \"remainingMinor\" FROM medicuria_operations.procurement_budgets"
    + " WHERE cell_id=? AND facility_id=? ORDER BY cost_centre,currency LIMIT ?", a.cell(), a.facility(), limit);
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
   var prev = jdbc.queryForList("SELECT cost_centre FROM medicuria_operations.procurement_budgets WHERE cell_id=? AND facility_id=?"
     + " AND cost_centre=? AND currency=?", a.cell(), a.facility(), centre, currency);
   if (prev.isEmpty())
    jdbc.update("INSERT INTO medicuria_operations.procurement_budgets (cell_id,facility_id,cost_centre,currency,limit_minor,committed_minor)"
      + " VALUES (?,?,?,?,?,0)", a.cell(), a.facility(), centre, currency, r.limitMinor());
   return jdbc.queryForMap("SELECT cost_centre AS \"costCentre\",currency,limit_minor AS \"limitMinor\","
     + "committed_minor AS \"committedMinor\",(limit_minor-committed_minor) AS \"remainingMinor\""
     + " FROM medicuria_operations.procurement_budgets WHERE cell_id=? AND facility_id=? AND cost_centre=? AND currency=?",
     a.cell(), a.facility(), centre, currency);
  });
 }

 // ---------------------------------------------------------------- supplier categories
 public record SupplierCategoryRequest(String nameEn, String nameFr, String itemCategories, UUID commandId) {}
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
      + "'SUPPLIER_CATEGORY_CREATED','SUPPLIER_CATEGORY_CREATED','CREATED',?,?,?,?,?)",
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
  * Never more than what is still owed; the person who recorded the invoice may not record its payment. */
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
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtext('m21-pay:'||?::text||':'||?))", a.facility().toString(), invoice);
   var inv = jdbc.queryForList("SELECT v.amount_minor,v.currency,v.recorded_by,o.supplier_ref FROM medicuria_operations.procurement_invoices v"
     + " LEFT JOIN medicuria_operations.procurement_orders o ON o.cell_id=v.cell_id AND o.facility_id=v.facility_id AND o.item_id=v.item_id"
     + " WHERE v.cell_id=? AND v.facility_id=? AND v.invoice_ref=?", a.cell(), a.facility(), invoice);
   if (inv.isEmpty() || inv.getFirst().get("supplier_ref") == null) throw new WorkflowViolation("supplier_invoice_not_found");
   var v = inv.getFirst();
   if (a.actor().equals(v.get("recorded_by"))) throw new WorkflowViolation("supplier_payment_same_person");
   long amount = StockOfficeService.num(v.get("amount_minor"));
   Long paid = jdbc.queryForObject("SELECT COALESCE(sum(amount_minor),0) FROM medicuria_operations.procurement_supplier_payments"
     + " WHERE cell_id=? AND facility_id=? AND invoice_ref=?", Long.class, a.cell(), a.facility(), invoice);
   if (!reversal && (paid == null ? 0 : paid) + r.amountMinor() > amount) throw new WorkflowViolation("supplier_payment_exceeds_balance");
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
   return supplierPaymentView(id);
  });
 }
 private Map<String, Object> supplierPaymentView(UUID id) {
  return jdbc.queryForMap("SELECT payment_id::text AS \"paymentId\",supplier_ref AS \"supplierRef\",invoice_ref AS \"invoiceRef\","
    + "payment_ref AS \"paymentRef\",amount_minor AS \"amountMinor\",currency,method,paid_on::text AS \"paidOn\",receipt_ref AS \"receiptRef\","
    + "reverses_payment_id::text AS \"reversesPaymentId\",recorded_at::text AS \"recordedAt\""
    + " FROM medicuria_operations.procurement_supplier_payments WHERE payment_id=?", id);
 }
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
 /** Maps the office kinds onto the V021 register kinds; register kinds pass through. */
 private static String registerKind(String kind) {
  String k = kind == null ? "" : kind.strip().toUpperCase(Locale.ROOT);
  return switch (k) {
   case "LICENCE", "QUALITY_CERTIFICATE" -> "QUALIFICATION";
   case "TAX_CERTIFICATE" -> "TAX";
   case "CONTRACT" -> "OTHER";
   case "REGISTRATION", "TAX", "QUALIFICATION", "INSURANCE", "CONTACT", "OTHER" -> k;
   default -> throw new WorkflowViolation("invalid_supplier_document");
  };
 }
 /**
  * Records a supplier document in the existing M21 register (V021 procurement_supplier_documents, shared with
  * ProcurementExtService). One row per supplier and documentRef, never edited; the same send again returns that row.
  */
 public Map<String, Object> recordSupplierDocument(OperationWorkflow.Actor a, SupplierDocumentRequest r) {
  a.require("m21:qualify");
  if (r == null || r.commandId() == null) throw new WorkflowViolation("invalid_supplier_document");
  final UUID sup = supplierId(r.supplierRef());
  String kind = registerKind(r.kind());
  String dref = ref(r.documentRef(), 160, "invalid_supplier_document");
  if (!dref.matches("[A-Za-z0-9_.:/-]{1,160}")) throw new WorkflowViolation("invalid_supplier_document");
  var until = date(r.validUntil(), true, "invalid_supplier_document");
  try {
   return store.scoped(a, () -> {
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
   + "CASE WHEN valid_until<current_date THEN 'EXPIRED' WHEN valid_until<=current_date+30 THEN 'EXPIRING_SOON' ELSE 'VALID' END AS state";
 private Map<String, Object> supplierDocumentView(UUID id) {
  return jdbc.queryForMap("SELECT " + DOC_COLS + " FROM medicuria_operations.procurement_supplier_documents WHERE doc_id=?", id);
 }
 public List<Map<String, Object>> supplierDocuments(OperationWorkflow.Actor a, String supplierRef, int limit) {
  a.require("m21:read"); bounded(limit);
  return q(a, "SELECT " + DOC_COLS + " FROM medicuria_operations.procurement_supplier_documents WHERE cell_id=? AND facility_id=?"
    + " AND (?::text IS NULL OR supplier_id::text=?) ORDER BY recorded_at DESC LIMIT ?", a.cell(), a.facility(), supplierRef, supplierRef, limit);
 }
 private Map<String, Object> supplierCategoryView(UUID id) {
  return jdbc.queryForMap("SELECT c.category_id::text AS \"categoryId\",c.name_en AS \"nameEn\",c.name_fr AS \"nameFr\","
    + "c.item_categories AS \"itemCategories\",c.state,"
    + "(SELECT count(*) FROM medicuria_operations.items i WHERE i.cell_id=c.cell_id AND i.facility_id=c.facility_id"
    + " AND i.module_id='M21' AND i.record_type='SUPPLIER' AND i.fields->>'supplierCategory'=c.category_id::text) AS suppliers"
    + " FROM medicuria_operations.procurement_supplier_categories c WHERE c.category_id=?", id);
 }
 public List<Map<String, Object>> supplierCategories(OperationWorkflow.Actor a, int limit) {
  a.require("m21:read"); bounded(limit);
  return q(a, "SELECT c.category_id::text AS \"categoryId\",c.name_en AS \"nameEn\",c.name_fr AS \"nameFr\","
    + "c.item_categories AS \"itemCategories\",c.state,"
    + "(SELECT count(*) FROM medicuria_operations.items i WHERE i.cell_id=c.cell_id AND i.facility_id=c.facility_id"
    + " AND i.module_id='M21' AND i.record_type='SUPPLIER' AND i.fields->>'supplierCategory'=c.category_id::text) AS suppliers"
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
   jdbc.update("UPDATE medicuria_operations.procurement_supplier_categories SET state=? WHERE category_id=?",
     retire ? "RETIRED" : "ACTIVE", id);
   return supplierCategoryView(id);
  });
 }
}
