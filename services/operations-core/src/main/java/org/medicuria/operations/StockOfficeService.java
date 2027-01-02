package org.medicuria.operations;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Drawn stock-office reads and registers (7-stock-office.html) on the existing M21/M22 evidence:
 * item/balance overviews, the stock ledger and batch reconciliation, transfers, holds and recalls,
 * ward par levels and consumption, kits, cold-chain readings, donations, loans and consignment,
 * quality complaints, store inspections, disposal, period close, the audit trail, and the M21
 * buying lists (requisitions, orders, receipts, invoices, suppliers, quotations, contracts,
 * budgets, supplier statements, three-way match). Everything runs in OperationsStore.scoped()
 * (restricted runtime role, FORCE RLS, cell/facility from the verified grant only). Registers are
 * append-only or status-change only: no reference data is ever deleted, and posted movements are
 * only ever added to. Money stays in minor units as recorded; no figure is computed from a price
 * the service does not hold.
 */
@Service
public final class StockOfficeService {
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 private final org.medicuria.operations.api.SystemMessages messages;
 public StockOfficeService(OperationsStore store, JdbcTemplate jdbc) { this(store, jdbc, null); }
 @org.springframework.beans.factory.annotation.Autowired
 public StockOfficeService(OperationsStore store, JdbcTemplate jdbc, org.medicuria.operations.api.SystemMessages messages) {
  this.store = Objects.requireNonNull(store); this.jdbc = Objects.requireNonNull(jdbc); this.messages = messages;
 }

 // ---------------------------------------------------------------- helpers
 static String code(String v) {
  if (v == null || !v.matches("[A-Za-z0-9_.:/-]{1,160}")) throw new WorkflowViolation("invalid_reference");
  return v;
 }
 static String text(String v, int max) {
  v = OperationWorkflow.oneLine(v);
  if (v == null || v.strip().isEmpty() || v.length() > max || v.chars().anyMatch(c -> c < 32))
   throw new WorkflowViolation("invalid_reference");
  return v.strip();
 }
 static void bounded(int limit) { if (limit < 1 || limit > 200) throw new WorkflowViolation("invalid_limit"); }
 static String sha(String t) {
  try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(t.getBytes(StandardCharsets.UTF_8))); }
  catch (NoSuchAlgorithmException e) { throw new IllegalStateException("sha256_unavailable", e); }
 }
 static long num(Object o) { return ((Number) o).longValue(); }
 static void requireAny(OperationWorkflow.Actor a, String... perms) {
  for (String p : perms) if (a.permissions() != null && a.permissions().contains(p)) return;
  throw new WorkflowViolation("permission_denied");
 }
 static LocalDate date(String s) {
  try { return LocalDate.parse(s); } catch (RuntimeException e) { throw new WorkflowViolation("invalid_date"); }
 }
 /** On-hand effect of one ledger row, for ledger and reconciliation reads. */
 static final String SIGNED = "CASE WHEN m.direction='INCREASE' THEN m.quantity "
   + "WHEN m.direction='DECREASE' THEN -m.quantity "
   + "WHEN m.movement IN ('RECEIVE','RETURN','TRANSFER_IN') THEN m.quantity "
   + "WHEN m.movement IN ('ISSUE','TRANSFER_OUT','RETURN_DISPOSED','RETURN_TO_SUPPLIER') THEN -m.quantity ELSE 0 END";
 /** The readable number of a stock office record (ADJ-0001, SC-0001, DSP-0001...; V1295) as a select column, for the row alias and its id. */
 static String recordNo(String alias, String id) {
  return "(SELECT rn.record_no FROM medicuria_operations.stock_record_numbers rn WHERE rn.cell_id=" + alias + ".cell_id AND rn.facility_id="
    + alias + ".facility_id AND rn.record_id=" + alias + "." + id + ") AS \"recordNo\",";
 }

 private UUID ledgerSubject(OperationWorkflow.Actor a, String module) {
  UUID id = UUID.nameUUIDFromBytes((a.cell() + ":" + a.facility() + ":" + module + ":stock-office-registers")
    .getBytes(StandardCharsets.UTF_8));
  jdbc.update("INSERT INTO medicuria_operations.items (id,cell_id,facility_id,module_id,record_type,status,version,"
    + "created_by,last_actor,fields) VALUES (?,?,?,?, 'STOCK_REGISTER','REGISTERED',1,?,?,"
    + "'{\"title\":\"Stock office registers (audit subject)\"}'::jsonb) ON CONFLICT DO NOTHING",
    id, a.cell(), a.facility(), module, a.actor(), a.actor());
  return id;
 }
 /** One audit (+outbox) row in this transaction for a register change, against the item or the register subject. */
 private void audit(OperationWorkflow.Actor a, String module, UUID itemId, String action, UUID command, String digestSource) {
  UUID subject = itemId;
  if (subject == null) subject = ledgerSubject(a, module);
  Long ver = jdbc.queryForObject("SELECT version FROM medicuria_operations.items WHERE id=?", Long.class, subject);
  UUID ev = UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_operations.audit_events (event_id,cell_id,facility_id,item_id,module_id,"
    + "action,from_status,to_status,item_version,actor_id,command_id,field_digest) VALUES (?,?,?,?,'" + module + "',?,?,?,?"
    + ",?,?,?)", ev, a.cell(), a.facility(), subject, action, action, action, ver == null ? 1 : ver, a.actor(),
    command == null ? UUID.randomUUID() : command, sha(a.cell() + "|" + digestSource));
  jdbc.update("INSERT INTO medicuria_operations.outbox (event_id,cell_id,facility_id,item_id,module_id,event_type,"
    + "event_version,payload) VALUES (?,?,?,?,'" + module + "',?,?,?::jsonb)", ev, a.cell(), a.facility(), subject,
    action, ver == null ? 1 : ver, "{\"itemId\":\"" + subject + "\",\"module\":\"" + module + "\",\"action\":\"" + action + "\"}");
 }

 // ---------------------------------------------------------------- stock movements of the office steps
 /** The general stores item, locked; a medicine is refused here as everywhere in M22. */
 Map<String, Object> stockItemForMove(OperationWorkflow.Actor a, UUID itemId) {
  var rows = itemId == null ? List.<Map<String, Object>>of() : jdbc.queryForList("SELECT fields->>'medication' AS med,fields->>'stockClass' AS cls,"
    + "fields->>'controlled' AS controlled,fields->>'sku' AS sku,fields->>'title' AS title,fields->>'unit' AS unit,status"
    + " FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=? AND module_id='M22' AND record_type='STOCK_ITEM' FOR SHARE",
    a.cell(), a.facility(), itemId);
  if (rows.size() != 1) throw new WorkflowViolation("stock_item_not_found");
  org.medicuria.operations.domain.StockClassGuard.checkStored((String) rows.getFirst().get("med"), (String) rows.getFirst().get("cls"));
  return rows.getFirst();
 }
 /** The item a typed name or code stands for: exactly one item of this facility, or null. */
 private UUID itemByName(OperationWorkflow.Actor a, String name) {
  var rows = jdbc.queryForList("SELECT id FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND module_id='M22' AND record_type='STOCK_ITEM'"
    + " AND (fields->>'sku'=? OR lower(btrim(fields->>'title'))=lower(?)) LIMIT 2", a.cell(), a.facility(), name, name);
  return rows.size() == 1 ? (UUID) rows.getFirst().get("id") : null;
 }
 /** Where incoming stock goes: the bin given, else the item's default bin, else the bin that already holds it. Never invented. */
 private String binFor(OperationWorkflow.Actor a, UUID itemId, String bin) {
  if (bin != null && !bin.isBlank()) return code(bin.strip());
  var rows = jdbc.queryForList("SELECT COALESCE((SELECT p.default_bin FROM medicuria_operations.stock_item_profiles p WHERE p.cell_id=? AND p.facility_id=?"
    + " AND p.item_id=? AND p.default_bin ~ '^[A-Za-z0-9_.:/-]{1,160}$'),(SELECT b.bin_code FROM medicuria_operations.stock_balances b WHERE b.cell_id=?"
    + " AND b.facility_id=? AND b.item_id=? ORDER BY b.on_hand DESC,b.bin_code LIMIT 1)) AS bin", a.cell(), a.facility(), itemId, a.cell(), a.facility(), itemId);
  Object found = rows.getFirst().get("bin");
  if (found == null) throw new WorkflowViolation("default_bin_required");
  return found.toString();
 }
 UUID movement(OperationWorkflow.Actor a, UUID item, String lot, String bin, String kind, String direction, long qty, UUID command, String ref, UUID id) {
  UUID mv = id == null ? UUID.randomUUID() : id;
  jdbc.update("INSERT INTO medicuria_operations.stock_movements (movement_id,cell_id,facility_id,item_id,lot_code,"
    + "bin_code,movement,quantity,actor_id,command_id,reference_code,direction) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    mv, a.cell(), a.facility(), item, lot, bin, kind, qty, a.actor(), command, ref, direction);
  return mv;
 }
 /**
  * Puts incoming stock on hand with its ledger row. While a recall of the batch is open the stock is held with it: a recalled batch that
  * comes back is never usable because it was away when the recall started.
  */
 private void bringIn(OperationWorkflow.Actor a, UUID item, String lot, String bin, long qty, LocalDate expiry, String kind, UUID command, String ref) {
  jdbc.update("INSERT INTO medicuria_operations.stock_lots (cell_id,facility_id,item_id,lot_code,expiry_date,recorded_by) VALUES (?,?,?,?,?,?)"
    + " ON CONFLICT (cell_id,facility_id,item_id,lot_code) DO NOTHING", a.cell(), a.facility(), item, lot,
    expiry == null ? null : java.sql.Date.valueOf(expiry), a.actor());
  var known = jdbc.queryForList("SELECT expiry_date::text AS exp FROM medicuria_operations.stock_lots WHERE item_id=? AND lot_code=?", item, lot);
  // The expiry of a batch is recorded once. A different date for the same batch number is a mistake to correct, not to overwrite.
  if (expiry != null && !expiry.toString().equals(known.isEmpty() ? null : known.getFirst().get("exp"))) throw new WorkflowViolation("lot_metadata_immutable");
  jdbc.update("INSERT INTO medicuria_operations.stock_balances (cell_id,facility_id,item_id,lot_code,bin_code,on_hand,reserved,version)"
    + " VALUES (?,?,?,?,?,0,0,1) ON CONFLICT (cell_id,facility_id,item_id,lot_code,bin_code) DO NOTHING", a.cell(), a.facility(), item, lot, bin);
  var recall = jdbc.queryForList("SELECT recall_id FROM medicuria_operations.stock_recalls WHERE cell_id=? AND facility_id=? AND lot_code=? AND status='OPEN'"
    + " ORDER BY created_at LIMIT 1 FOR UPDATE", a.cell(), a.facility(), lot);
  jdbc.update("UPDATE medicuria_operations.stock_balances SET on_hand=on_hand+?,held=held+?,version=version+1"
    + " WHERE cell_id=? AND facility_id=? AND item_id=? AND lot_code=? AND bin_code=?", qty, recall.isEmpty() ? 0L : qty,
    a.cell(), a.facility(), item, lot, bin);
  if (!recall.isEmpty()) {
   UUID id = (UUID) recall.getFirst().get("recall_id");
   jdbc.update("INSERT INTO medicuria_operations.stock_recall_holds AS h (recall_id,cell_id,facility_id,item_id,lot_code,bin_code,quantity)"
     + " VALUES (?,?,?,?,?,?,?) ON CONFLICT (recall_id,item_id,lot_code,bin_code) DO UPDATE SET quantity=h.quantity+EXCLUDED.quantity",
     id, a.cell(), a.facility(), item, lot, bin, qty);
   jdbc.update("UPDATE medicuria_operations.stock_recalls SET held_quantity=held_quantity+? WHERE recall_id=?", qty, id);
  }
  movement(a, item, lot, bin, kind, "INCREASE", qty, command, ref, null);
 }
 record Taken(String lot, String bin, long quantity, LocalDate expiry, UUID movementId) {}
 /** Takes usable stock out, the batch that expires first first (never expired, reserved or held stock), one ledger row per batch and bin. */
 List<Taken> takeFirstExpiring(OperationWorkflow.Actor a, UUID item, long qty, String kind, UUID command, String ref) {
  var lots = jdbc.queryForList("SELECT b.lot_code,b.bin_code,b.on_hand-b.reserved-b.held AS free,l.expiry_date FROM medicuria_operations.stock_balances b"
    + " LEFT JOIN medicuria_operations.stock_lots l ON l.cell_id=b.cell_id AND l.facility_id=b.facility_id AND l.item_id=b.item_id AND l.lot_code=b.lot_code"
    + " WHERE b.cell_id=? AND b.facility_id=? AND b.item_id=? AND b.on_hand-b.reserved-b.held>0 AND (l.expiry_date IS NULL OR l.expiry_date>=medicuria_operations.hospital_today())"
    + " ORDER BY COALESCE(l.use_first,false) DESC,l.expiry_date NULLS LAST,b.lot_code,b.bin_code FOR UPDATE OF b", a.cell(), a.facility(), item);
  List<Taken> out = new ArrayList<>();
  long left = qty;
  for (var l : lots) {
   if (left == 0) break;
   long take = Math.min(left, num(l.get("free")));
   String lot = (String) l.get("lot_code"), bin = (String) l.get("bin_code");
   jdbc.update("UPDATE medicuria_operations.stock_balances SET on_hand=on_hand-?,version=version+1"
     + " WHERE cell_id=? AND facility_id=? AND item_id=? AND lot_code=? AND bin_code=?", take, a.cell(), a.facility(), item, lot, bin);
   UUID mv = movement(a, item, lot, bin, kind, "ISSUE".equals(kind) ? null : "DECREASE", take, command, ref, null);
   out.add(new Taken(lot, bin, take, l.get("expiry_date") == null ? null : ((java.sql.Date) l.get("expiry_date")).toLocalDate(), mv));
   left -= take;
  }
  if (left > 0) throw new WorkflowViolation("insufficient_available_stock");
  return out;
 }
 /**
  * Takes a quantity of one batch and bin out of the store for good (destruction, return to the supplier). Stock held by an open recall or
  * quarantine goes first and that hold shrinks with it, because held stock is what these steps are for; then usable stock. Deliveries and
  * returns still waiting for their own inspection are not touched.
  */
 void takeOutOfBatch(OperationWorkflow.Actor a, UUID item, String lot, String bin, long qty, String kind, UUID command, String ref) {
  // The recall row is locked before the balance, in the same order as closing a recall, so the two steps cannot block each other.
  jdbc.queryForList("SELECT recall_id FROM medicuria_operations.stock_recalls WHERE cell_id=? AND facility_id=? AND lot_code=? AND status='OPEN' ORDER BY recall_id FOR UPDATE",
    a.cell(), a.facility(), lot);
  var bal = jdbc.queryForList("SELECT on_hand,reserved,held,version FROM medicuria_operations.stock_balances"
    + " WHERE cell_id=? AND facility_id=? AND item_id=? AND lot_code=? AND bin_code=? FOR UPDATE", a.cell(), a.facility(), item, lot, bin);
  if (bal.size() != 1) throw new WorkflowViolation("stock_balance_not_found");
  long free = num(bal.getFirst().get("on_hand")) - num(bal.getFirst().get("reserved")) - num(bal.getFirst().get("held"));
  var holds = jdbc.queryForList("SELECT h.recall_id,h.quantity-h.disposed_quantity AS remaining FROM medicuria_operations.stock_recall_holds h"
    + " JOIN medicuria_operations.stock_recalls r ON r.recall_id=h.recall_id AND r.status='OPEN' WHERE h.cell_id=? AND h.facility_id=?"
    + " AND h.item_id=? AND h.lot_code=? AND h.bin_code=? AND h.quantity>h.disposed_quantity ORDER BY r.created_at,h.recall_id FOR UPDATE OF h",
    a.cell(), a.facility(), item, lot, bin);
  long fromHeld = 0;
  for (var h : holds) {
   long take = Math.min(qty - fromHeld, num(h.get("remaining")));
   if (take <= 0) break;
   jdbc.update("UPDATE medicuria_operations.stock_recall_holds SET disposed_quantity=disposed_quantity+? WHERE recall_id=? AND item_id=? AND lot_code=? AND bin_code=?",
     take, h.get("recall_id"), item, lot, bin);
   jdbc.update("UPDATE medicuria_operations.stock_recalls SET held_quantity=GREATEST(held_quantity-?,0) WHERE recall_id=?", take, h.get("recall_id"));
   fromHeld += take;
  }
  if (qty - fromHeld > free) throw new WorkflowViolation("insufficient_available_stock");
  if (jdbc.update("UPDATE medicuria_operations.stock_balances SET on_hand=on_hand-?,held=held-?,version=version+1"
    + " WHERE cell_id=? AND facility_id=? AND item_id=? AND lot_code=? AND bin_code=? AND version=?", qty, fromHeld, a.cell(), a.facility(), item, lot, bin,
    num(bal.getFirst().get("version"))) != 1) throw new WorkflowViolation("stale_stock_balance");
  movement(a, item, lot, bin, kind, "DECREASE", qty, command, ref, null);
 }

 // ---------------------------------------------------------------- M22 overviews (existing balances/ledger)
 /** The batch of a balance row (alias b), and whether it may still be used by the hospital's date. A batch without an expiry date never expires. */
 private static final String LOT = " LEFT JOIN medicuria_operations.stock_lots l ON l.cell_id=b.cell_id AND l.facility_id=b.facility_id AND l.item_id=b.item_id AND l.lot_code=b.lot_code";
 private static final String IN_DATE = "(l.expiry_date IS NULL OR l.expiry_date>=medicuria_operations.hospital_today())";
 /** One row per stock item with summed positions and its reorder level, for the drawn Items page. */
 public List<Map<String,Object>> itemsOverview(OperationWorkflow.Actor a, int limit) { return itemsOverview(a, ListPage.first(limit)); }
 public List<Map<String, Object>> itemsOverview(OperationWorkflow.Actor a, ListPage page) {
  a.require("m22:read");
  return store.scoped(a, () -> jdbc.queryForList(
    page.sql("sku,title,titleFr,barcode,stockClass", "SELECT i.id::text AS \"itemId\",i.fields->>'sku' AS sku,i.fields->>'title' AS title,i.fields->>'unit' AS unit,"
    + "i.fields->>'stockClass' AS \"stockClass\",i.fields->>'coldChain' AS \"coldChain\","
    + "i.fields->>'controlled' AS controlled,i.status,"
    // A retired item (V1316) stays in the list with its reason; it is no longer offered for a new order, request or receipt.
    + "(z.retirement_id IS NOT NULL) AS retired,z.reason AS \"retiredReason\",z.retired_at::text AS \"retiredAt\","
    + "COALESCE((SELECT sum(b.on_hand) FROM medicuria_operations.stock_balances b WHERE b.cell_id=i.cell_id AND b.facility_id=i.facility_id AND b.item_id=i.id),0) AS \"onHand\","
    + "COALESCE((SELECT sum(b.reserved) FROM medicuria_operations.stock_balances b WHERE b.cell_id=i.cell_id AND b.facility_id=i.facility_id AND b.item_id=i.id),0) AS reserved,"
    + "COALESCE((SELECT sum(b.held) FROM medicuria_operations.stock_balances b WHERE b.cell_id=i.cell_id AND b.facility_id=i.facility_id AND b.item_id=i.id),0) AS held,"
    // Expired batches are on the shelf but cannot be given out: they are in onHand and in expiredOnHand, never in available.
    + "COALESCE((SELECT sum(b.on_hand-b.reserved-b.held) FROM medicuria_operations.stock_balances b" + LOT + " WHERE b.cell_id=i.cell_id AND b.facility_id=i.facility_id AND b.item_id=i.id AND " + IN_DATE + "),0) AS available,"
    + "COALESCE((SELECT sum(b.on_hand) FROM medicuria_operations.stock_balances b" + LOT + " WHERE b.cell_id=i.cell_id AND b.facility_id=i.facility_id AND b.item_id=i.id AND NOT " + IN_DATE + "),0) AS \"expiredOnHand\","
    // Drawn "Stock in the cold room": the batches on the shelf, the first to expire first. Null for an item that is not cold-chain or has none.
    + "CASE WHEN i.fields->>'coldChain'='true' THEN (SELECT string_agg(y.lot_code,', ' ORDER BY y.expiry NULLS LAST,y.lot_code) FROM (SELECT b.lot_code,min(t.expiry_date) AS expiry"
    + " FROM medicuria_operations.stock_balances b LEFT JOIN medicuria_operations.stock_lots t ON t.cell_id=b.cell_id AND t.facility_id=b.facility_id AND t.item_id=b.item_id AND t.lot_code=b.lot_code"
    + " WHERE b.cell_id=i.cell_id AND b.facility_id=i.facility_id AND b.item_id=i.id AND b.on_hand>0 GROUP BY b.lot_code) y) END AS lot,"
    + "r.reorder_point AS \"reorderPoint\",r.max_level AS \"maxLevel\",r.version AS \"reorderVersion\",i.version AS \"itemVersion\","
    + "p.title_fr AS \"titleFr\",p.purchase_unit AS \"purchaseUnit\",p.issue_unit AS \"issueUnit\","
    + "p.pack_factor::text AS \"packFactor\",p.lot_tracked AS \"lotTracked\",p.expiry_tracked AS \"expiryTracked\","
    + "p.sterile,p.hazardous,p.asset_flag AS \"assetFlag\",p.freeze_sensitive AS \"freezeSensitive\","
    + "p.ven_class AS \"venClass\",p.abc_class AS \"abcClass\",p.barcode,p.storage_condition AS \"storageCondition\","
    + "p.default_store AS \"defaultStore\",p.default_zone AS \"defaultZone\",p.default_rack AS \"defaultRack\","
    + "p.default_shelf AS \"defaultShelf\",p.default_bin AS \"defaultBin\","
    + "COALESCE(p.preferred_supplier_ref,(SELECT o.supplier_ref FROM medicuria_operations.procurement_orders o "
    + " WHERE o.cell_id=i.cell_id AND o.facility_id=i.facility_id AND o.item_id IN "
    + " (SELECT pl.item_id FROM medicuria_operations.procurement_lines pl WHERE pl.cell_id=i.cell_id AND pl.facility_id=i.facility_id AND pl.stock_item_id=i.id) "
    + " ORDER BY o.ordered_at DESC LIMIT 1)) AS \"preferredSupplierRef\","
    + "(SELECT pl.unit_price_minor FROM medicuria_operations.procurement_lines pl WHERE pl.cell_id=i.cell_id "
    + " AND pl.facility_id=i.facility_id AND pl.stock_item_id=i.id ORDER BY pl.recorded_at DESC LIMIT 1) AS \"lastPriceMinor\","
    + "coalesce(p.lead_time_days,0) AS \"leadTimeDays\",coalesce(p.safety_stock,0) AS \"safetyStock\","
    + "p.minimum_level AS \"minimumLevel\",c.weighted_avg_minor::text AS \"weightedAvgMinor\",c.currency AS \"costCurrency\","
    // As in the report tab "Stock": what is on hand, at the cost of the batch, else the average. Null when nothing on hand has a cost.
    + "(SELECT round(sum(b.on_hand*" + StockOfficeReadsService.COST + "))::text FROM medicuria_operations.stock_balances b" + StockOfficeReadsService.LOT_COST_JOINS
    + " WHERE b.cell_id=i.cell_id AND b.facility_id=i.facility_id AND b.item_id=i.id AND b.on_hand>0 AND c.currency IS NOT NULL) AS \"stockValueMinor\","
    + "(SELECT count(*) FROM medicuria_operations.stock_balances b" + StockOfficeReadsService.LOT_COST_JOINS
    + " WHERE b.cell_id=i.cell_id AND b.facility_id=i.facility_id AND b.item_id=i.id AND b.on_hand>0 AND (" + StockOfficeReadsService.COST + " IS NULL OR c.currency IS NULL)) AS \"batchesWithoutCost\""
    + " FROM medicuria_operations.items i LEFT JOIN medicuria_operations.stock_reorder_levels r"
    + "  ON r.cell_id=i.cell_id AND r.facility_id=i.facility_id AND r.item_id=i.id"
    + " LEFT JOIN medicuria_operations.stock_item_profiles p"
    + "  ON p.cell_id=i.cell_id AND p.facility_id=i.facility_id AND p.item_id=i.id"
    + " LEFT JOIN medicuria_operations.stock_item_costs c"
    + "  ON c.cell_id=i.cell_id AND c.facility_id=i.facility_id AND c.item_id=i.id"
    + " LEFT JOIN medicuria_operations.stock_retirements z ON z.cell_id=i.cell_id AND z.facility_id=i.facility_id AND z.item_id=i.id AND z.restored_at IS NULL"
    + " WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M22' AND i.record_type='STOCK_ITEM'"
    + " ORDER BY i.fields->>'sku',i.fields->>'title',i.id"), page.args(a.cell(), a.facility())));
 }
 /** Every bin that holds stock or was recorded with "Add bin" / "Add store", with its store and whether it is out of use (V1316). */
 public List<Map<String,Object>> storesAndBins(OperationWorkflow.Actor a, int limit) { return storesAndBins(a, ListPage.first(limit)); }
 public List<Map<String, Object>> storesAndBins(OperationWorkflow.Actor a, ListPage page) {
  a.require("m22:read");
  return store.scoped(a, () -> jdbc.queryForList(
    page.sql("bin,store", "SELECT q.*,s.fields->>'n' AS store,(z.retirement_id IS NOT NULL) AS retired,z.reason AS \"retiredReason\",(y.retirement_id IS NOT NULL) AS \"storeRetired\" FROM ("
    + "SELECT b.bin_code AS bin,count(DISTINCT (b.item_id,b.lot_code)) AS batches,count(DISTINCT b.item_id) AS items,"
    + "sum(b.on_hand) AS \"onHand\",sum(b.reserved) AS reserved,sum(b.held) AS held,sum(b.on_hand-b.reserved-b.held) AS available,"
    + "medicuria_operations.m22_store_of_bin(b.cell_id,b.facility_id,b.bin_code) AS \"storeId\""
    + " FROM medicuria_operations.stock_balances b WHERE b.cell_id=? AND b.facility_id=? GROUP BY b.cell_id,b.facility_id,b.bin_code"
    // A bin that was added and is still empty.
    + " UNION ALL SELECT DISTINCT ON (upper(btrim(f.fields->>'b'))) btrim(f.fields->>'b'),0,0,0,0,0,0,medicuria_operations.m22_store_of_bin(f.cell_id,f.facility_id,f.fields->>'b')"
    + " FROM medicuria_operations.stock_office_forms f WHERE f.cell_id=? AND f.facility_id=? AND f.form_kind IN('BIN','STORE') AND btrim(COALESCE(f.fields->>'b',''))<>''"
    + " AND NOT EXISTS(SELECT 1 FROM medicuria_operations.stock_balances b WHERE b.cell_id=f.cell_id AND b.facility_id=f.facility_id AND upper(btrim(b.bin_code))=upper(btrim(f.fields->>'b')))"
    + ") q LEFT JOIN medicuria_operations.stock_office_forms s ON s.cell_id=? AND s.facility_id=? AND s.form_kind='STORE' AND s.form_id::text=q.\"storeId\""
    + " LEFT JOIN medicuria_operations.stock_retirements z ON z.cell_id=? AND z.facility_id=? AND z.subject_kind='BIN' AND z.subject_ref=upper(btrim(q.bin)) AND z.restored_at IS NULL"
    + " LEFT JOIN medicuria_operations.stock_retirements y ON y.cell_id=? AND y.facility_id=? AND y.subject_kind='STORE' AND y.subject_ref=q.\"storeId\" AND y.restored_at IS NULL"
    + " ORDER BY q.bin"), page.args(a.cell(), a.facility(), a.cell(), a.facility(), a.cell(), a.facility(), a.cell(), a.facility(), a.cell(), a.facility())));
 }
 /** Append-only ledger, newest first, with the running on-hand balance of its item/lot/bin. */
 public List<Map<String,Object>> ledger(OperationWorkflow.Actor a, int limit, UUID itemId, String lot) { return ledger(a, ListPage.first(limit), itemId, lot); }
 public List<Map<String, Object>> ledger(OperationWorkflow.Actor a, ListPage page, UUID itemId, String lot) {
  a.require("m22:read");
  String lotCode = lot == null || lot.isBlank() ? null : code(lot);
  return store.scoped(a, () -> jdbc.queryForList(
    page.sql("sku,title,lot,bin,referenceCode,movement", "SELECT * FROM (SELECT m.movement_id::text AS \"movementId\",m.occurred_at::text AS \"occurredAt\",COALESCE(NULLIF(i.fields->>'stockClass',''),'GENERAL_SUPPLIES') AS \"stockClass\","
    + "i.fields->>'sku' AS sku,i.fields->>'title' AS title,m.lot_code AS lot,m.bin_code AS bin,m.movement,m.quantity,"
    + "m.direction,m.reference_code AS \"referenceCode\",m.actor_id::text AS actor,m.unit_cost_minor AS \"unitCostMinor\","
    + "m.cost_centre AS \"costCentre\","
    + "(" + SIGNED + ") AS signed,"
    + "sum(" + SIGNED + ") OVER (PARTITION BY m.item_id,m.lot_code,m.bin_code ORDER BY m.occurred_at,m.movement_id) AS balance"
    + " FROM medicuria_operations.stock_movements m JOIN medicuria_operations.items i"
    + "  ON i.cell_id=m.cell_id AND i.facility_id=m.facility_id AND i.id=m.item_id"
    + " WHERE m.cell_id=? AND m.facility_id=? AND (?::uuid IS NULL OR m.item_id=?) AND (?::text IS NULL OR m.lot_code=?)) q"
    + " ORDER BY q.\"occurredAt\" DESC,q.\"movementId\" DESC"), page.args(a.cell(), a.facility(), itemId, itemId, lotCode, lotCode)));
 }
 /** Per item/lot reconciliation: ledger net against what is on the shelf (balances). */
 public List<Map<String,Object>> batchReconciliation(OperationWorkflow.Actor a, int limit) { return batchReconciliation(a, ListPage.first(limit)); }
 public List<Map<String, Object>> batchReconciliation(OperationWorkflow.Actor a, ListPage page) {
  a.require("m22:read");
  return store.scoped(a, () -> jdbc.queryForList(
    page.sql("sku,title,lot,bin", "SELECT i.fields->>'sku' AS sku,i.fields->>'title' AS title,COALESCE(NULLIF(i.fields->>'stockClass',''),'GENERAL_SUPPLIES') AS \"stockClass\",b.item_id::text AS \"itemId\",b.lot_code AS lot,"
    + "b.bin_code AS bin,b.on_hand AS \"onShelf\",b.reserved,b.held,"
    + "COALESCE((SELECT sum(" + SIGNED.replace("m.movement", "m.movement") + ") FROM medicuria_operations.stock_movements m"
    + " WHERE m.cell_id=b.cell_id AND m.facility_id=b.facility_id AND m.item_id=b.item_id AND m.lot_code=b.lot_code AND m.bin_code=b.bin_code),0) AS \"ledgerNet\","
    + "l.expiry_date::text AS \"expiryDate\""
    + " FROM medicuria_operations.stock_balances b JOIN medicuria_operations.items i"
    + "  ON i.cell_id=b.cell_id AND i.facility_id=b.facility_id AND i.id=b.item_id"
    + " LEFT JOIN medicuria_operations.stock_lots l ON l.cell_id=b.cell_id AND l.facility_id=b.facility_id"
    + "  AND l.item_id=b.item_id AND l.lot_code=b.lot_code"
    + " WHERE b.cell_id=? AND b.facility_id=? ORDER BY l.expiry_date NULLS LAST,b.lot_code,b.item_id,b.bin_code"), page.args(a.cell(), a.facility())));
 }
 /** Which store each bin belongs to, by the store's name: the latest "Add bin" or "Add store" form that names the bin (m22_store_of_bin, V1316).
  *  Read by the drawn Store filters (round 3, 2026-12-19). */
 public List<Map<String, Object>> binStores(OperationWorkflow.Actor a) {
  a.require("m22:read");
  return store.scoped(a, () -> jdbc.queryForList(
    "SELECT q.bin,COALESCE(s.fields->>'n',q.store) AS store FROM (SELECT DISTINCT f.cell_id,f.facility_id,upper(btrim(f.fields->>'b')) AS bin,"
    + "medicuria_operations.m22_store_of_bin(f.cell_id,f.facility_id,f.fields->>'b') AS store FROM medicuria_operations.stock_office_forms f"
    + " WHERE f.cell_id=? AND f.facility_id=? AND f.form_kind IN('BIN','STORE') AND btrim(COALESCE(f.fields->>'b',''))<>'') q"
    + " LEFT JOIN medicuria_operations.stock_office_forms s ON s.cell_id=q.cell_id AND s.facility_id=q.facility_id AND s.form_kind='STORE' AND s.form_id::text=q.store"
    + " WHERE q.store IS NOT NULL ORDER BY q.bin LIMIT 2000",
    a.cell(), a.facility()));
 }
 /** Bin-to-bin transfers, newest first. */
 public List<Map<String,Object>> transfers(OperationWorkflow.Actor a, int limit) { return transfers(a, ListPage.first(limit)); }
 public List<Map<String, Object>> transfers(OperationWorkflow.Actor a, ListPage page) {
  a.require("m22:read");
  return store.scoped(a, () -> jdbc.queryForList(
    page.sql("sku,title,lot,fromBin,toBin,referenceCode", "SELECT t.transfer_id::text AS \"transferId\"," + recordNo("t", "transfer_id") + "COALESCE(NULLIF(i.fields->>'stockClass',''),'GENERAL_SUPPLIES') AS \"stockClass\",i.fields->>'sku' AS sku,i.fields->>'title' AS title,t.lot_code AS lot,"
    + "t.from_bin AS \"fromBin\",t.to_bin AS \"toBin\",t.quantity,t.reference_code AS \"referenceCode\","
    + "t.state,t.dispatched_by::text AS \"dispatchedBy\",t.dispatched_at::text AS \"dispatchedAt\","
    + "t.received_by::text AS \"receivedBy\",t.received_at::text AS \"receivedAt\",t.received_quantity AS \"receivedQuantity\",t.receive_note AS \"receiveNote\","
    + "t.transferred_at::text AS \"transferredAt\" FROM medicuria_operations.stock_transfers t"
    + " JOIN medicuria_operations.items i ON i.cell_id=t.cell_id AND i.facility_id=t.facility_id AND i.id=t.item_id"
    + " WHERE t.cell_id=? AND t.facility_id=? ORDER BY t.transferred_at DESC,t.transfer_id"), page.args(a.cell(), a.facility())));
 }
 /** Held (quarantined) stock by lot/bin, plus the open recalls covering it. */
 public List<Map<String,Object>> heldBatches(OperationWorkflow.Actor a, int limit) { return heldBatches(a, ListPage.first(limit)); }
 public List<Map<String, Object>> heldBatches(OperationWorkflow.Actor a, ListPage page) {
  a.require("m22:read");
  return store.scoped(a, () -> jdbc.queryForList(
    page.sql("sku,title,lot,bin", "SELECT i.fields->>'sku' AS sku,i.fields->>'title' AS title,COALESCE(NULLIF(i.fields->>'stockClass',''),'GENERAL_SUPPLIES') AS \"stockClass\",b.item_id::text AS \"itemId\",b.lot_code AS lot,"
    + "b.bin_code AS bin,b.on_hand AS \"onHand\",b.reserved,b.held,"
    + "EXISTS(SELECT 1 FROM medicuria_operations.stock_recall_holds rh JOIN medicuria_operations.stock_recalls r"
    + " ON r.recall_id=rh.recall_id AND r.status='OPEN' WHERE rh.item_id=b.item_id AND rh.lot_code=b.lot_code AND rh.bin_code=b.bin_code) AS recalled,"
    + "l.expiry_date::text AS \"expiryDate\" FROM medicuria_operations.stock_balances b"
    + " JOIN medicuria_operations.items i ON i.cell_id=b.cell_id AND i.facility_id=b.facility_id AND i.id=b.item_id"
    + " LEFT JOIN medicuria_operations.stock_lots l ON l.cell_id=b.cell_id AND l.facility_id=b.facility_id"
    + "  AND l.item_id=b.item_id AND l.lot_code=b.lot_code"
    + " WHERE b.cell_id=? AND b.facility_id=? AND b.held>0 ORDER BY b.held DESC,b.lot_code,b.item_id,b.bin_code"), page.args(a.cell(), a.facility())));
 }
 /** Counts for the reconciliation pages: ledger expected against counted, every state. */
 public List<Map<String,Object>> allCounts(OperationWorkflow.Actor a, int limit) { return allCounts(a, ListPage.first(limit)); }
 public List<Map<String, Object>> allCounts(OperationWorkflow.Actor a, ListPage page) {
  a.require("m22:read");
   return store.scoped(a, () -> {
    var rows=jdbc.queryForList(
    page.sql("sku,title,lot,bin", "SELECT c.count_id::text AS \"countId\"," + recordNo("c", "count_id") + "c.requested_by::text AS \"requestedBy\",i.fields->>'sku' AS sku,i.fields->>'title' AS title,c.lot_code AS lot,"
    + "c.bin_code AS bin,c.expected_on_hand AS \"expectedOnHand\",c.counted_on_hand AS \"countedOnHand\","
    + "(c.counted_on_hand-c.expected_on_hand) AS variance,c.state,c.requested_at::text AS \"requestedAt\","
    + "EXISTS(SELECT 1 FROM medicuria_operations.stock_adjustments adj WHERE adj.count_id=c.count_id) AS adjusted,"
    + "c.signed_by::text AS \"signedBy\",c.signed_at::text AS \"signedAt\","
    + "ci.weighted_avg_minor::text AS \"unitCostMinor\",ci.currency AS \"costCurrency\","
    + "round((c.counted_on_hand-c.expected_on_hand)*COALESCE(ci.weighted_avg_minor,0))::text AS \"varianceValueMinor\","
    + "p.ven_class AS \"venClass\",p.abc_class AS \"abcClass\""
    + " FROM medicuria_operations.stock_counts c JOIN medicuria_operations.items i"
    + "  ON i.cell_id=c.cell_id AND i.facility_id=c.facility_id AND i.id=c.item_id"
    + " LEFT JOIN medicuria_operations.stock_item_costs ci ON ci.cell_id=c.cell_id AND ci.facility_id=c.facility_id AND ci.item_id=c.item_id"
    + " LEFT JOIN medicuria_operations.stock_item_profiles p ON p.cell_id=c.cell_id AND p.facility_id=c.facility_id AND p.item_id=c.item_id"
    + " WHERE c.cell_id=? AND c.facility_id=? ORDER BY c.requested_at DESC,c.count_id"), page.args(a.cell(), a.facility()));
    // A recount is suggested when the variance passes the hospital's threshold (drawn stock office stock take). It never stops the signature.
    long recountPct=FacilitySettings.number(jdbc,a.cell(),a.facility(),"M22","recount_variance_percent");
    for(var row:rows){
     boolean recount=false;
     try{
      java.math.BigDecimal variance=new java.math.BigDecimal(String.valueOf(row.get("variance")));
      java.math.BigDecimal expected=new java.math.BigDecimal(String.valueOf(row.get("expectedOnHand")));
      if(expected.signum()==0)recount=variance.signum()!=0;
      else recount=variance.abs().multiply(java.math.BigDecimal.valueOf(100))
       .compareTo(expected.abs().multiply(java.math.BigDecimal.valueOf(recountPct)))>0;
     }catch(RuntimeException ignored){recount=false;}
     row.put("recountSuggested",recount);
    }
    return rows;
   });
 }
 /** What was issued to each unit (custody destinations) and what came back, by unit. */
 public List<Map<String, Object>> wardConsumption(OperationWorkflow.Actor a, int limit) {
  a.require("m22:read"); bounded(limit);
  return store.scoped(a, () -> jdbc.queryForList(
    "SELECT c.unit_ref AS \"unitCode\",c.kind,"
    + "COALESCE(sum(m.quantity) FILTER (WHERE c.kind='ISSUE'),0) AS issued,"
    + "COALESCE(sum(m.quantity) FILTER (WHERE c.kind='RETURN'),0) AS returned,"
    + "count(DISTINCT m.item_id) AS items,count(*) AS entries,max(m.occurred_at)::text AS \"lastAt\""
    + " FROM medicuria_operations.stock_custody_records c JOIN medicuria_operations.stock_movements m"
    + "  ON m.movement_id=c.movement_id AND m.cell_id=c.cell_id AND m.facility_id=c.facility_id"
    + " WHERE c.cell_id=? AND c.facility_id=? GROUP BY c.unit_ref,c.kind ORDER BY c.unit_ref,c.kind LIMIT ?",
    a.cell(), a.facility(), limit));
 }
 /** Controlled-flagged M22 items (medicines themselves live in pharmacy M13 and are refused here). */
 public List<Map<String,Object>> controlledSummary(OperationWorkflow.Actor a, int limit) { return controlledSummary(a, ListPage.first(limit)); }
 public List<Map<String, Object>> controlledSummary(OperationWorkflow.Actor a, ListPage page) {
  a.require("m22:read");
  return store.scoped(a, () -> jdbc.queryForList(
    page.sql("sku,title", "SELECT i.id::text AS \"itemId\",i.fields->>'sku' AS sku,i.fields->>'title' AS title,i.status,"
    + "COALESCE((SELECT sum(b.on_hand-b.reserved-b.held) FROM medicuria_operations.stock_balances b"
    + " WHERE b.cell_id=i.cell_id AND b.facility_id=i.facility_id AND b.item_id=i.id),0) AS available,"
    + "COALESCE((SELECT sum(b.on_hand) FROM medicuria_operations.stock_balances b"
    + " WHERE b.cell_id=i.cell_id AND b.facility_id=i.facility_id AND b.item_id=i.id),0) AS \"onHand\""
    + " FROM medicuria_operations.items i WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M22'"
    + " AND i.record_type='STOCK_ITEM' AND i.fields->>'controlled'='true' ORDER BY i.fields->>'sku',i.id"), page.args(a.cell(), a.facility())));
 }
 /** Audit trail of M21/M22 events in the caller's facility (the signed-in person's own scope). */
 public List<Map<String,Object>> auditTrail(OperationWorkflow.Actor a, int limit) { return auditTrail(a, ListPage.first(limit)); }
 public List<Map<String, Object>> auditTrail(OperationWorkflow.Actor a, ListPage page) {
  requireAny(a, "m22:read", "m21:read");
  return store.scoped(a, () -> jdbc.queryForList(
    page.sql("action,itemTitle,actorRef,module", "SELECT e.occurred_at::text AS \"occurredAt\",e.actor_id::text AS actor,e.action,e.module_id AS module,"
    + "e.from_status AS \"fromStatus\",e.to_status AS \"toStatus\",e.item_id::text AS \"itemId\","
    + "i.fields->>'title' AS \"itemTitle\","
    // S351: the staff reference of the person who acted (as granted in this facility), so the screen can show a name or at
    // least the staff ID when the name list cannot be read. Names themselves stay in identity.
    + "(SELECT g.source_ref FROM medicuria_operations.workforce_grants g WHERE g.cell_id=e.cell_id AND g.facility_id=e.facility_id"
    + " AND g.actor_id=e.actor_id ORDER BY g.active DESC,g.valid_until DESC LIMIT 1) AS \"actorRef\""
    + " FROM medicuria_operations.audit_events e"
    + " LEFT JOIN medicuria_operations.items i ON i.id=e.item_id"
    + " WHERE e.cell_id=? AND e.facility_id=? AND e.module_id IN ('M21','M22')"
    + " ORDER BY e.occurred_at DESC,e.event_id DESC"), page.args(a.cell(), a.facility())));
 }
 /** Scan lookup: typed or scanned code matched against SKU or lot across balances. */
 public List<Map<String, Object>> barcodeLookup(OperationWorkflow.Actor a, String codeValue) {
  a.require("m22:read"); String c = code(codeValue);
  return store.scoped(a, () -> jdbc.queryForList(
    "SELECT DISTINCT i.id::text AS \"itemId\",i.fields->>'sku' AS sku,i.fields->>'title' AS title,"
    + "b.lot_code AS lot,b.bin_code AS bin,b.on_hand AS \"onHand\",b.reserved,b.held,"
    + "(b.on_hand-b.reserved-b.held) AS available,l.expiry_date::text AS \"expiryDate\""
    + " FROM medicuria_operations.items i LEFT JOIN medicuria_operations.stock_balances b"
    + "  ON b.cell_id=i.cell_id AND b.facility_id=i.facility_id AND b.item_id=i.id"
    + " LEFT JOIN medicuria_operations.stock_lots l ON l.cell_id=b.cell_id AND l.facility_id=b.facility_id"
    + "  AND l.item_id=b.item_id AND l.lot_code=b.lot_code"
    + " WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M22' AND i.record_type='STOCK_ITEM'"
    + " AND (i.fields->>'sku'=? OR b.lot_code=?) ORDER BY i.fields->>'sku',b.lot_code,b.bin_code LIMIT 50",
    a.cell(), a.facility(), c, c));
 }

 // ---------------------------------------------------------------- cold chain
 public record TemperatureRequest(String unitCode, BigDecimal temperatureCelsius, boolean freezer, UUID commandId) {}
 public Map<String, Object> recordTemperature(OperationWorkflow.Actor a, TemperatureRequest r) {
  a.require("m22:receive");
  if (r == null || r.commandId() == null || r.temperatureCelsius() == null
      || r.temperatureCelsius().compareTo(new BigDecimal("-60")) < 0
      || r.temperatureCelsius().compareTo(new BigDecimal("60")) > 0) throw new WorkflowViolation("invalid_temperature");
  // The name of a fridge or a room as staff write it ("Fridge 2"), so spaces and accents are allowed.
  String unit = text(r.unitCode(), 160);
  return store.scoped(a, () -> {
   var prev = jdbc.queryForList("SELECT reading_id FROM medicuria_operations.stock_temperature_readings"
     + " WHERE recorded_by=? AND command_id=?", a.actor(), r.commandId());
   if (!prev.isEmpty()) return temperatureView((UUID) prev.getFirst().get("reading_id"), a);
   UUID id = UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.stock_temperature_readings (reading_id,cell_id,facility_id,"
     + "unit_code,temperature_c,freezer,recorded_by,command_id) VALUES (?,?,?,?,?,?,?,?)",
     id, a.cell(), a.facility(), unit, r.temperatureCelsius(), r.freezer(), a.actor(), r.commandId());
   audit(a, "M22", null, "TEMPERATURE_RECORDED", r.commandId(), "temp|" + id);
   return temperatureView(id, a);
  });
 }
 /** Every change of the cold chain limits in this hospital, oldest first. */
 private List<Map<String, Object>> coldChanges(OperationWorkflow.Actor a) {
  return jdbc.queryForList("SELECT setting_key,previous_value::text AS was,value::text AS now,occurred_at"
    + " FROM medicuria_operations.facility_setting_history WHERE cell_id=? AND facility_id=? AND module_id='M22'"
    + " AND setting_key IN('cold_chain_min_celsius','cold_chain_max_celsius','cold_chain_freezer_celsius') ORDER BY setting_key,version",
    a.cell(), a.facility());
 }
 /** The limit that was in force when a reading was taken, so that a later change neither hides an old alarm nor makes a new one. */
 private long coldLimit(OperationWorkflow.Actor a, List<Map<String, Object>> changes, String key, java.sql.Timestamp at, Map<String, Long> inForce) {
  Long limit = null;
  for (var c : changes) {
   if (!key.equals(c.get("setting_key"))) continue;
   if (!((java.sql.Timestamp) c.get("occurred_at")).after(at)) limit = new BigDecimal((String) c.get("now")).longValue();
   else {
    // The first change came after the reading: the value it replaced was in force, or the shipped one when there was none.
    if (limit == null) limit = c.get("was") == null ? FacilitySettings.shipped("M22", key) : new BigDecimal((String) c.get("was")).longValue();
    break;
   }
  }
  return limit != null ? limit : inForce.computeIfAbsent(key, k -> FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", k));
 }
 private static final String TEMPERATURE = "SELECT reading_id::text AS \"readingId\",unit_code AS \"unitCode\",temperature_c::text AS \"temperatureCelsius\","
   + "freezer,recorded_by::text AS \"recordedBy\",recorded_at::text AS \"recordedAt\",recorded_at AS taken"
   + " FROM medicuria_operations.stock_temperature_readings";
 private Map<String, Object> temperatureView(UUID id, OperationWorkflow.Actor a) {
  return temperatureView(jdbc.queryForMap(TEMPERATURE + " WHERE reading_id=?", id), a, coldChanges(a), new HashMap<>());
 }
 /** One reading with its result. inForce keeps the limits of today for the other readings of the same list. */
 private Map<String, Object> temperatureView(Map<String, Object> read, OperationWorkflow.Actor a, List<Map<String, Object>> changes, Map<String, Long> inForce) {
  Map<String, Object> row = new LinkedHashMap<>(read);
  var taken = (java.sql.Timestamp) row.remove("taken");
  long min = coldLimit(a, changes, "cold_chain_min_celsius", taken, inForce);
  long max = coldLimit(a, changes, "cold_chain_max_celsius", taken, inForce);
  long frz = coldLimit(a, changes, "cold_chain_freezer_celsius", taken, inForce);
  BigDecimal t = new BigDecimal(String.valueOf(row.get("temperatureCelsius")));
  boolean ok = Boolean.TRUE.equals(row.get("freezer")) ? t.compareTo(BigDecimal.valueOf(frz)) <= 0
    : t.compareTo(BigDecimal.valueOf(min)) >= 0 && t.compareTo(BigDecimal.valueOf(max)) <= 0;
  row.put("result", ok ? "OK" : "ALARM");
  row.put("limits", Boolean.TRUE.equals(row.get("freezer")) ? ("<=" + frz) : (min + ".." + max));
  return row;
 }
 public List<Map<String, Object>> temperatures(OperationWorkflow.Actor a, int limit) {
  a.require("m22:read"); bounded(limit);
  return store.scoped(a, () -> {
   // One read for the whole list, not one for each reading and three more for its limits.
   var readings = jdbc.queryForList(TEMPERATURE + " WHERE cell_id=? AND facility_id=? ORDER BY stock_temperature_readings.recorded_at DESC LIMIT ?", a.cell(), a.facility(), limit);
   List<Map<String, Object>> out = new ArrayList<>();
   var changes = coldChanges(a);
   Map<String, Long> inForce = new HashMap<>();
   for (var r : readings) out.add(temperatureView(r, a, changes, inForce));
   return out;
  });
 }

 // ---------------------------------------------------------------- ward par levels
 public record ParRequest(String unitCode, UUID itemId, long parQuantity, String topupDay, UUID commandId) {}
 public Map<String, Object> setParLevel(OperationWorkflow.Actor a, ParRequest r) {
  a.require("m22:reorder");
  if (r == null || r.commandId() == null || r.itemId() == null || r.parQuantity() < 0 || r.parQuantity() > 1_000_000_000)
   throw new WorkflowViolation("invalid_par_level");
  String unit = code(r.unitCode()), day = r.topupDay() == null ? "" : text(r.topupDay(), 32);
  return store.scoped(a, () -> {
   Long n = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.items WHERE cell_id=? AND facility_id=?"
     + " AND id=? AND module_id='M22' AND record_type='STOCK_ITEM'", Long.class, a.cell(), a.facility(), r.itemId());
   if (n == null || n != 1) throw new WorkflowViolation("not_found");
   jdbc.update("INSERT INTO medicuria_operations.stock_par_levels (par_id,cell_id,facility_id,unit_code,item_id,"
     + "par_quantity,topup_day,updated_by) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT (cell_id,facility_id,unit_code,item_id)"
     + " DO UPDATE SET par_quantity=EXCLUDED.par_quantity,topup_day=EXCLUDED.topup_day,active=true,"
     + "updated_by=EXCLUDED.updated_by,updated_at=clock_timestamp()",
     UUID.randomUUID(), a.cell(), a.facility(), unit, r.itemId(), r.parQuantity(), day, a.actor());
   audit(a, "M22", r.itemId(), "PAR_LEVEL_SET", r.commandId(), "par|" + unit + "|" + r.itemId());
   return parView(a, unit, r.itemId());
  });
 }
 private Map<String, Object> parView(OperationWorkflow.Actor a, String unit, UUID itemId) {
  return jdbc.queryForMap("SELECT p.par_id::text AS \"parId\",p.unit_code AS \"unitCode\",p.item_id::text AS \"itemId\",COALESCE(NULLIF(i.fields->>'stockClass',''),'GENERAL_SUPPLIES') AS \"stockClass\","
    + "(SELECT string_agg(DISTINCT b.bin_code,',') FROM medicuria_operations.stock_balances b WHERE b.cell_id=p.cell_id AND b.facility_id=p.facility_id"
    + " AND b.item_id=p.item_id AND b.on_hand>0) AS bins,"
    + "i.fields->>'sku' AS sku,i.fields->>'title' AS title,p.par_quantity AS \"parQuantity\",p.cupboard_quantity AS \"cupboardQuantity\","
    + "GREATEST(p.par_quantity-p.cupboard_quantity,0) AS \"toTopUp\",p.topup_day AS \"topupDay\",p.active,p.updated_at::text AS \"updatedAt\""
    + " FROM medicuria_operations.stock_par_levels p JOIN medicuria_operations.items i"
    + "  ON i.cell_id=p.cell_id AND i.facility_id=p.facility_id AND i.id=p.item_id"
    + " WHERE p.cell_id=? AND p.facility_id=? AND p.unit_code=? AND p.item_id=?", a.cell(), a.facility(), unit, itemId);
 }
 public List<Map<String,Object>> parLevels(OperationWorkflow.Actor a, int limit) { return parLevels(a, ListPage.first(limit)); }
 public List<Map<String, Object>> parLevels(OperationWorkflow.Actor a, ListPage page) {
  a.require("m22:read");
  return store.scoped(a, () -> jdbc.queryForList(
    page.sql("sku,title,unitCode", "SELECT p.par_id::text AS \"parId\",p.unit_code AS \"unitCode\",p.item_id::text AS \"itemId\",COALESCE(NULLIF(i.fields->>'stockClass',''),'GENERAL_SUPPLIES') AS \"stockClass\","
    + "(SELECT string_agg(DISTINCT b.bin_code,',') FROM medicuria_operations.stock_balances b WHERE b.cell_id=p.cell_id AND b.facility_id=p.facility_id"
    + " AND b.item_id=p.item_id AND b.on_hand>0) AS bins,"
    + "i.fields->>'sku' AS sku,i.fields->>'title' AS title,p.par_quantity AS \"parQuantity\","
    + "p.cupboard_quantity AS \"cupboardQuantity\",GREATEST(p.par_quantity-p.cupboard_quantity,0) AS \"toTopUp\","
    + "p.topup_day AS \"topupDay\",p.active,COALESCE((SELECT sum(b.on_hand-b.reserved-b.held)"
    + " FROM medicuria_operations.stock_balances b WHERE b.cell_id=p.cell_id AND b.facility_id=p.facility_id AND b.item_id=p.item_id),0) AS \"centralAvailable\""
    + " FROM medicuria_operations.stock_par_levels p JOIN medicuria_operations.items i"
    + "  ON i.cell_id=p.cell_id AND i.facility_id=p.facility_id AND i.id=p.item_id"
    + " WHERE p.cell_id=? AND p.facility_id=? ORDER BY p.unit_code,i.fields->>'sku',p.par_id"), page.args(a.cell(), a.facility())));
 }
 public record CupboardRequest(long quantity, UUID commandId) {}
 /** The ward reports what its cupboard holds; the top-up figure follows. Never below zero input. Someone who may only request stock
  *  (m22:request) reports the cupboard of their own department, never another's. */
 public Map<String, Object> setCupboard(OperationWorkflow.Actor a, UUID parId, CupboardRequest r) {
  requireAny(a, "m22:count", "m22:request", "m22:receive");
  if (parId == null || r == null || r.commandId() == null || r.quantity() < 0 || r.quantity() > 1_000_000_000)
   throw new WorkflowViolation("invalid_par_level");
  return store.scoped(a, () -> {
   var rows = jdbc.queryForList("SELECT unit_code,item_id FROM medicuria_operations.stock_par_levels WHERE par_id=? FOR UPDATE", parId);
   if (rows.size() != 1) throw new WorkflowViolation("not_found");
   if (!a.permissions().contains("m22:count") && !a.permissions().contains("m22:receive")) {
    Long member = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_request_unit_members WHERE cell_id=? AND facility_id=? AND unit_code=? AND actor_id=?",
      Long.class, a.cell(), a.facility(), rows.getFirst().get("unit_code"), a.actor());
    if (member == null || member == 0) throw new WorkflowViolation("not_unit_member");
   }
   // The count goes into the stock book of the department (V1850), which says who counted and by how much the figure changed; PostgreSQL then sets the
   // cupboard figure of the par level to the quantity the book holds.
   DepartmentStockService.countedItem(jdbc, a, (String) rows.getFirst().get("unit_code"), (UUID) rows.getFirst().get("item_id"), r.quantity());
   audit(a, "M22", (UUID) rows.getFirst().get("item_id"), "PAR_CUPBOARD_REPORTED", r.commandId(), "cupboard|" + parId + "|" + r.quantity());
   return parView(a, (String) rows.getFirst().get("unit_code"), (UUID) rows.getFirst().get("item_id"));
  });
 }
 public Map<String, Object> retireParLevel(OperationWorkflow.Actor a, UUID parId, UUID commandId) {
  a.require("m22:reorder");
  if (parId == null || commandId == null) throw new WorkflowViolation("invalid_par_level");
  return store.scoped(a, () -> {
   var rows = jdbc.queryForList("SELECT unit_code,item_id,active FROM medicuria_operations.stock_par_levels WHERE par_id=? FOR UPDATE", parId);
   if (rows.size() != 1) throw new WorkflowViolation("not_found");
   if (Boolean.TRUE.equals(rows.getFirst().get("active"))) {
    jdbc.update("UPDATE medicuria_operations.stock_par_levels SET active=false,updated_by=?,updated_at=clock_timestamp() WHERE par_id=?", a.actor(), parId);
    audit(a, "M22", (UUID) rows.getFirst().get("item_id"), "PAR_LEVEL_RETIRED", commandId, "par-retire|" + parId);
   }
   return parView(a, (String) rows.getFirst().get("unit_code"), (UUID) rows.getFirst().get("item_id"));
  });
 }
 /** Top-up days per unit, drawn as its own small list. */
 public List<Map<String, Object>> topupDays(OperationWorkflow.Actor a) {
  a.require("m22:read");
  return store.scoped(a, () -> jdbc.queryForList(
    "SELECT unit_code AS \"unitCode\",max(topup_day) AS \"topupDay\",count(*) AS lines FROM medicuria_operations.stock_par_levels"
    + " WHERE cell_id=? AND facility_id=? AND active GROUP BY unit_code ORDER BY unit_code", a.cell(), a.facility()));
 }

 // ---------------------------------------------------------------- kits
 public record KitLineInput(UUID itemId, long quantityPerKit) {}
 public record KitRequest(String nameEn, String nameFr, List<KitLineInput> lines, UUID commandId) {}
 public Map<String, Object> createKit(OperationWorkflow.Actor a, KitRequest r) {
  a.require("m22:reorder");
  if (r == null || r.commandId() == null || r.lines() == null || r.lines().isEmpty() || r.lines().size() > 100)
   throw new WorkflowViolation("invalid_kit");
  String en = text(r.nameEn(), 240), fr = text(r.nameFr(), 240);
  Set<UUID> seen = new HashSet<>();
  for (KitLineInput l : r.lines()) {
   if (l == null || l.itemId() == null || !seen.add(l.itemId()) || l.quantityPerKit() < 1 || l.quantityPerKit() > 1_000_000)
    throw new WorkflowViolation("invalid_kit");
  }
  return store.scoped(a, () -> {
   var prev = jdbc.queryForList("SELECT kit_id FROM medicuria_operations.stock_kits WHERE created_by=? AND command_id=?", a.actor(), r.commandId());
   UUID kit = prev.isEmpty() ? UUID.randomUUID() : (UUID) prev.getFirst().get("kit_id");
   if (prev.isEmpty()) {
    jdbc.update("INSERT INTO medicuria_operations.stock_kits (kit_id,cell_id,facility_id,name_en,name_fr,created_by,command_id)"
      + " VALUES (?,?,?,?,?,?,?)", kit, a.cell(), a.facility(), en, fr, a.actor(), r.commandId());
    for (KitLineInput l : r.lines()) {
     Long n = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.items WHERE cell_id=? AND facility_id=?"
       + " AND id=? AND module_id='M22' AND record_type='STOCK_ITEM'", Long.class, a.cell(), a.facility(), l.itemId());
     if (n == null || n != 1) throw new WorkflowViolation("not_found");
     jdbc.update("INSERT INTO medicuria_operations.stock_kit_lines (kit_id,cell_id,facility_id,item_id,quantity_per_kit)"
       + " VALUES (?,?,?,?,?)", kit, a.cell(), a.facility(), l.itemId(), l.quantityPerKit());
    }
    audit(a, "M22", r.lines().getFirst().itemId(), "KIT_CREATED", r.commandId(), "kit|" + kit);
   }
   return kitView(a, kit);
  });
 }
 private Map<String, Object> kitView(OperationWorkflow.Actor a, UUID kitId) {
  Map<String, Object> k = new LinkedHashMap<>(jdbc.queryForMap(
    "SELECT kit_id::text AS \"kitId\",name_en AS \"nameEn\",name_fr AS \"nameFr\",active FROM medicuria_operations.stock_kits WHERE kit_id=?", kitId));
  var lines = jdbc.queryForList("SELECT l.item_id::text AS \"itemId\",i.fields->>'sku' AS sku,i.fields->>'title' AS title,"
    + "l.quantity_per_kit AS \"quantityPerKit\",COALESCE((SELECT sum(b.on_hand-b.reserved-b.held)"
    + " FROM medicuria_operations.stock_balances b WHERE b.cell_id=l.cell_id AND b.facility_id=l.facility_id AND b.item_id=l.item_id),0) AS available"
    + " FROM medicuria_operations.stock_kit_lines l JOIN medicuria_operations.items i"
    + "  ON i.cell_id=l.cell_id AND i.facility_id=l.facility_id AND i.id=l.item_id WHERE l.kit_id=? AND l.active ORDER BY i.fields->>'sku'", kitId);
  k.put("lines", lines);
  long possible = Long.MAX_VALUE;
  for (var l : lines) possible = Math.min(possible, num(l.get("available")) / Math.max(1, num(l.get("quantityPerKit"))));
  k.put("availableKits", lines.isEmpty() ? 0 : possible);
  return k;
 }
 public List<Map<String, Object>> kits(OperationWorkflow.Actor a, int limit) {
  a.require("m22:read"); bounded(limit);
  return store.scoped(a, () -> {
   var ids = jdbc.queryForList("SELECT kit_id FROM medicuria_operations.stock_kits WHERE cell_id=? AND facility_id=?"
     + " ORDER BY name_en,kit_id LIMIT ?", a.cell(), a.facility(), limit);
   List<Map<String, Object>> out = new ArrayList<>();
   for (var r : ids) out.add(kitView(a, (UUID) r.get("kit_id")));
   return out;
  });
 }
 public Map<String, Object> retireKit(OperationWorkflow.Actor a, UUID kitId, UUID commandId) {
  a.require("m22:reorder");
  if (kitId == null || commandId == null) throw new WorkflowViolation("invalid_kit");
  return store.scoped(a, () -> {
   var rows = jdbc.queryForList("SELECT active FROM medicuria_operations.stock_kits WHERE kit_id=? FOR UPDATE", kitId);
   if (rows.size() != 1) throw new WorkflowViolation("not_found");
   if (Boolean.TRUE.equals(rows.getFirst().get("active"))) {
    jdbc.update("UPDATE medicuria_operations.stock_kits SET active=false WHERE kit_id=?", kitId);
    audit(a, "M22", null, "KIT_RETIRED", commandId, "kit-retire|" + kitId);
   }
   return kitView(a, kitId);
  });
 }

 /** The readable number a record received when it was written (V1295). */
 String numberOf(UUID recordId) {
  return jdbc.queryForObject("SELECT record_no FROM medicuria_operations.stock_record_numbers WHERE record_id=?", String.class, recordId);
 }

 // ---------------------------------------------------------------- donations
 public record DonationRequest(String donor, String programme, UUID itemId, String itemTitle, long quantity,
   String unit, Long valueMinor, String currency, String restriction, String expiryDate, UUID commandId, String lot, String bin) {}
 public Map<String, Object> recordDonation(OperationWorkflow.Actor a, DonationRequest r) {
  a.require("m22:receive");
  if (r == null || r.commandId() == null || r.quantity() < 1 || r.quantity() > 1_000_000_000) throw new WorkflowViolation("invalid_donation");
  String donor = text(r.donor(), 160), title = text(r.itemTitle(), 240);
  String programme = r.programme() == null || r.programme().isBlank() ? null : text(r.programme(), 160);
  String unit = r.unit() == null || r.unit().isBlank() ? null : text(r.unit(), 40);
  String restriction = r.restriction() == null || r.restriction().isBlank() ? null : text(r.restriction(), 500);
  if (r.valueMinor() != null && r.valueMinor() < 0) throw new WorkflowViolation("invalid_donation");
  String currency = r.currency() == null || r.currency().isBlank() ? null : r.currency().trim().toUpperCase(Locale.ROOT);
  if (currency != null && !currency.matches("[A-Z]{3}")) throw new WorkflowViolation("invalid_donation");
  LocalDate expiry = r.expiryDate() == null || r.expiryDate().isBlank() ? null : date(r.expiryDate());
  String lot = r.lot() == null || r.lot().isBlank() ? null : code(r.lot().strip()), bin = r.bin() == null || r.bin().isBlank() ? null : code(r.bin().strip());
  return store.scoped(a, () -> {
   // The gift is one of the hospital's items, so that its release can put it on the shelf; the name alone is enough when it is unique.
   UUID item = r.itemId() != null ? r.itemId() : itemByName(a, title);
   if (item != null) stockItemForMove(a, item);
   if (expiry != null) {
    if (!expiry.isAfter(store.hospitalToday())) throw new WorkflowViolation("lot_expired");
    long days = FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", "donation_min_shelf_life_days");
    if (expiry.isBefore(store.hospitalToday().plusDays(days)) && restriction == null)
     throw new WorkflowViolation("donation_short_dated");
   }
   var prev = jdbc.queryForList("SELECT donation_id FROM medicuria_operations.stock_donations WHERE received_by=? AND command_id=?", a.actor(), r.commandId());
   if (!prev.isEmpty()) return donationView((UUID) prev.getFirst().get("donation_id"));
   UUID id = UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.stock_donations (donation_id,cell_id,facility_id,donor,programme,"
     + "item_id,item_title,quantity,unit,value_minor,currency,restriction,expiry_date,received_by,command_id,lot_code,bin_code)"
     + " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", id, a.cell(), a.facility(), donor, programme, item, title,
     r.quantity(), unit, r.valueMinor(), currency, restriction, expiry == null ? null : java.sql.Date.valueOf(expiry),
     a.actor(), r.commandId(), lot, bin);
   audit(a, "M22", item, "DONATION_RECEIVED", r.commandId(), "donation|" + id);
   return donationView(id);
  });
 }
 private Map<String, Object> donationView(UUID id) {
  return jdbc.queryForMap("SELECT donation_id::text AS \"donationId\"," + recordNo("stock_donations", "donation_id") + SecondPerson.own("stock_donations", SecondPerson.EXIT) + "lot_code AS lot,bin_code AS bin,donor,programme,item_id::text AS \"itemId\","
    + "item_title AS \"itemTitle\",quantity,unit,value_minor AS \"valueMinor\",currency,restriction,"
    + "expiry_date::text AS \"expiryDate\",status,received_by::text AS \"receivedBy\",decided_by::text AS \"decidedBy\","
    + "received_at::text AS \"receivedAt\" FROM medicuria_operations.stock_donations WHERE donation_id=?", id);
 }
 public List<Map<String, Object>> donations(OperationWorkflow.Actor a, int limit) {
  a.require("m22:read"); bounded(limit);
  return store.scoped(a, () -> jdbc.queryForList("SELECT donation_id::text AS \"donationId\"," + recordNo("stock_donations", "donation_id") + SecondPerson.own("stock_donations", SecondPerson.EXIT) + "received_by::text AS \"receivedBy\",lot_code AS lot,bin_code AS bin,donor,programme,"
    + "item_id::text AS \"itemId\",item_title AS \"itemTitle\",quantity,unit,value_minor AS \"valueMinor\",currency,"
    + "restriction,expiry_date::text AS \"expiryDate\",status,received_at::text AS \"receivedAt\""
    + " FROM medicuria_operations.stock_donations WHERE cell_id=? AND facility_id=? ORDER BY received_at DESC LIMIT ?",
    a.cell(), a.facility(), limit));
 }
 /**
  * A second person releases or refuses a donation (one person where the hospital allows it, stock_exit_needs_second_person). It waits outside the usable stock until then; the release puts it on the shelf with one
  * RECEIVE ledger row under the donation's batch (or its own number when the gift had none), in this transaction.
  */
 public Map<String, Object> decideDonation(OperationWorkflow.Actor who, UUID id, boolean accept, UUID commandId) {
  // Who may decide is the hospital's pick of jobs (M22 stock_decision_approvers), no longer the one right m22:adjust.
  var a = StockApprovers.decider(store, jdbc, who, StockApprovers.DECISION);
  if (id == null || commandId == null) throw new WorkflowViolation("invalid_donation");
  return store.scoped(a, () -> {
   var rows = jdbc.queryForList("SELECT status,received_by,item_id,item_title,quantity,lot_code,bin_code,expiry_date"
     + " FROM medicuria_operations.stock_donations WHERE donation_id=? FOR UPDATE", id);
   if (rows.size() != 1) throw new WorkflowViolation("not_found");
   if (!"RECEIVED".equals(rows.getFirst().get("status"))) throw new WorkflowViolation("donation_already_decided");
   boolean alone = a.actor().equals(rows.getFirst().get("received_by"));
   if (alone && !SecondPerson.oneMay(jdbc, a, "M22", SecondPerson.EXIT)) throw new WorkflowViolation("maker_checker_denied");
   jdbc.update("UPDATE medicuria_operations.stock_donations SET status=?,decided_by=?,decided_at=clock_timestamp() WHERE donation_id=?",
     accept ? "APPROVED" : "REFUSED", a.actor(), id);
   if (accept) {
    var d = rows.getFirst();
    StockControlService.requireNotFrozen(jdbc, a);
    // A gift recorded by name only is matched to the item list now; without an item there is no stock to add, so it cannot be released.
    UUID item = d.get("item_id") != null ? (UUID) d.get("item_id") : itemByName(a, String.valueOf(d.get("item_title")));
    stockItemForMove(a, item);
    LocalDate expiry = d.get("expiry_date") == null ? null : ((java.sql.Date) d.get("expiry_date")).toLocalDate();
    if (expiry != null && !expiry.isAfter(store.hospitalToday())) throw new WorkflowViolation("lot_expired");
    String no = numberOf(id);
    String lot = d.get("lot_code") == null ? no : (String) d.get("lot_code"), bin = binFor(a, item, (String) d.get("bin_code"));
    bringIn(a, item, lot, bin, num(d.get("quantity")), expiry, "RECEIVE", commandId, no);
    jdbc.update("UPDATE medicuria_operations.stock_donations SET item_id=?,lot_code=?,bin_code=? WHERE donation_id=?", item, lot, bin, id);
   }
   audit(a, "M22", (UUID) rows.getFirst().get("item_id"), accept ? "DONATION_APPROVED" : "DONATION_REFUSED", commandId, "donation-decision|" + id + "|" + accept);
   if (alone) SecondPerson.audit(jdbc, a, "M22", (UUID) rows.getFirst().get("item_id"), "DONATION_DECIDED_WITHOUT_SECOND_PERSON", commandId, "donation|" + id + "|" + accept);
   return donationView(id);
  });
 }

 // ---------------------------------------------------------------- loans and consignment
 public record LoanRequest(String kind, String counterparty, UUID itemId, String itemTitle, long quantity,
   String unit, String dueDate, UUID commandId, String lot, String bin, String expiryDate) {}
 public Map<String, Object> recordLoan(OperationWorkflow.Actor a, LoanRequest r) {
  requireAny(a, "m22:create", "m22:receive", "m22:issue");
  if (r == null || r.commandId() == null || r.quantity() < 1 || r.quantity() > 1_000_000_000) throw new WorkflowViolation("invalid_loan");
  if (!Set.of("LEND", "BORROW", "CONSIGNMENT").contains(r.kind())) throw new WorkflowViolation("invalid_loan");
  String cp = text(r.counterparty(), 160), title = text(r.itemTitle(), 240);
  String unit = r.unit() == null || r.unit().isBlank() ? null : text(r.unit(), 40);
  LocalDate due = r.dueDate() == null || r.dueDate().isBlank() ? null : date(r.dueDate());
  // Batch and expiry describe stock that comes in (we borrow, consignment); what we lend is chosen from the shelf at approval.
  LocalDate expiry = r.expiryDate() == null || r.expiryDate().isBlank() ? null : date(r.expiryDate());
  String lot = r.lot() == null || r.lot().isBlank() ? null : code(r.lot().strip()), bin = r.bin() == null || r.bin().isBlank() ? null : code(r.bin().strip());
  return store.scoped(a, () -> {
   var prev = jdbc.queryForList("SELECT loan_id FROM medicuria_operations.stock_loans WHERE requested_by=? AND command_id=?", a.actor(), r.commandId());
   if (!prev.isEmpty()) return loanView((UUID) prev.getFirst().get("loan_id"));
   UUID item = r.itemId() != null ? r.itemId() : itemByName(a, title);
   if (item != null) stockItemForMove(a, item);
   UUID id = UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.stock_loans (loan_id,cell_id,facility_id,kind,counterparty,item_id,"
     + "item_title,quantity,unit,due_date,requested_by,command_id,lot_code,bin_code,expiry_date) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
     id, a.cell(), a.facility(), r.kind(), cp, item, title, r.quantity(), unit,
     due == null ? null : java.sql.Date.valueOf(due), a.actor(), r.commandId(), lot, bin, expiry == null ? null : java.sql.Date.valueOf(expiry));
   audit(a, "M22", item, "LOAN_REQUESTED", r.commandId(), "loan|" + id);
   return loanView(id);
  });
 }
 private Map<String, Object> loanView(UUID id) {
  return jdbc.queryForMap("SELECT loan_id::text AS \"loanId\"," + recordNo("stock_loans", "loan_id") + SecondPerson.own("stock_loans", SecondPerson.EXIT) + "lot_code AS lot,bin_code AS bin,expiry_date::text AS \"expiryDate\",kind,counterparty,item_id::text AS \"itemId\","
    + "item_title AS \"itemTitle\",quantity,unit,due_date::text AS \"dueDate\",status,"
    + "requested_by::text AS \"requestedBy\",approved_by::text AS \"approvedBy\",returned_by::text AS \"returnedBy\","
    + "returned_at::text AS \"returnedAt\",created_at::text AS \"createdAt\""
    + " FROM medicuria_operations.stock_loans WHERE loan_id=?", id);
 }
 public List<Map<String, Object>> loans(OperationWorkflow.Actor a, int limit) {
  a.require("m22:read"); bounded(limit);
  return store.scoped(a, () -> jdbc.queryForList("SELECT loan_id::text AS \"loanId\"," + recordNo("stock_loans", "loan_id") + SecondPerson.own("stock_loans", SecondPerson.EXIT) + "requested_by::text AS \"requestedBy\",lot_code AS lot,bin_code AS bin,kind,counterparty,"
    + "item_id::text AS \"itemId\",item_title AS \"itemTitle\",quantity,unit,due_date::text AS \"dueDate\",status,"
    + "created_at::text AS \"createdAt\" FROM medicuria_operations.stock_loans WHERE cell_id=? AND facility_id=?"
    + " ORDER BY (status='OPEN') DESC,due_date NULLS LAST,created_at DESC LIMIT ?", a.cell(), a.facility(), limit));
 }
 /**
  * "Approve and move stock": a second person (or the same one, stock_exit_needs_second_person = 0) approves and the stock moves in the same transaction. What we lend leaves the shelf, the batch
  * that expires first first; what we borrow or hold on consignment comes in under its own batch. The ledger rows are transfers in and out
  * (a loan is neither a purchase nor a loss) and carry the loan's number.
  */
 public Map<String, Object> approveLoan(OperationWorkflow.Actor who, UUID id, UUID commandId) {
  // Who may decide is the hospital's pick of jobs (M22 stock_decision_approvers), no longer the one right m22:adjust.
  var a = StockApprovers.decider(store, jdbc, who, StockApprovers.DECISION);
  if (id == null || commandId == null) throw new WorkflowViolation("invalid_loan");
  return store.scoped(a, () -> {
   var rows = jdbc.queryForList("SELECT status,requested_by,item_id,item_title,kind,quantity,lot_code,bin_code,expiry_date"
     + " FROM medicuria_operations.stock_loans WHERE loan_id=? FOR UPDATE", id);
   if (rows.size() != 1) throw new WorkflowViolation("not_found");
   if (!"PENDING_APPROVAL".equals(rows.getFirst().get("status"))) throw new WorkflowViolation("loan_already_decided");
   boolean alone = a.actor().equals(rows.getFirst().get("requested_by"));
   if (alone && !SecondPerson.oneMay(jdbc, a, "M22", SecondPerson.EXIT)) throw new WorkflowViolation("maker_checker_denied");
   StockControlService.requireNotFrozen(jdbc, a);
   var l = rows.getFirst();
   UUID item = l.get("item_id") != null ? (UUID) l.get("item_id") : itemByName(a, String.valueOf(l.get("item_title")));
   stockItemForMove(a, item);
   String no = numberOf(id);
   if ("LEND".equals(l.get("kind"))) {
    takeFirstExpiring(a, item, num(l.get("quantity")), "TRANSFER_OUT", commandId, no);
    jdbc.update("UPDATE medicuria_operations.stock_loans SET status='OPEN',approved_by=?,item_id=? WHERE loan_id=?", a.actor(), item, id);
   } else {
    LocalDate expiry = l.get("expiry_date") == null ? null : ((java.sql.Date) l.get("expiry_date")).toLocalDate();
    if (expiry != null && !expiry.isAfter(store.hospitalToday())) throw new WorkflowViolation("lot_expired");
    // The partner's goods keep their own batch so that exactly what came in can be handed back.
    String lot = l.get("lot_code") == null ? no : (String) l.get("lot_code"), bin = binFor(a, item, (String) l.get("bin_code"));
    bringIn(a, item, lot, bin, num(l.get("quantity")), expiry, "TRANSFER_IN", commandId, no);
    jdbc.update("UPDATE medicuria_operations.stock_loans SET status='OPEN',approved_by=?,item_id=?,lot_code=?,bin_code=? WHERE loan_id=?",
      a.actor(), item, lot, bin, id);
   }
   audit(a, "M22", (UUID) rows.getFirst().get("item_id"), "LOAN_APPROVED", commandId, "loan-approve|" + id);
   if (alone) SecondPerson.audit(jdbc, a, "M22", (UUID) rows.getFirst().get("item_id"), "LOAN_APPROVED_WITHOUT_SECOND_PERSON", commandId, "loan|" + id);
   return loanView(id);
  });
 }
 /** Settles a loan: every ledger row of its approval is answered by the opposite one. A loan approved before stock moved (V1294) has none. */
 public Map<String, Object> returnLoan(OperationWorkflow.Actor a, UUID id, UUID commandId) {
  requireAny(a, "m22:receive", "m22:return", "m22:create");
  if (id == null || commandId == null) throw new WorkflowViolation("invalid_loan");
  return store.scoped(a, () -> {
   var rows = jdbc.queryForList("SELECT status,item_id FROM medicuria_operations.stock_loans WHERE loan_id=? FOR UPDATE", id);
   if (rows.size() != 1) throw new WorkflowViolation("not_found");
   if (!"OPEN".equals(rows.getFirst().get("status"))) throw new WorkflowViolation("loan_not_open");
   String no = numberOf(id);
   var moved = jdbc.queryForList("SELECT item_id,lot_code,bin_code,movement,quantity FROM medicuria_operations.stock_movements WHERE cell_id=? AND facility_id=?"
     + " AND reference_code=? AND movement IN('TRANSFER_IN','TRANSFER_OUT') AND transfer_id IS NULL ORDER BY lot_code,bin_code", a.cell(), a.facility(), no);
   if (!moved.isEmpty()) StockControlService.requireNotFrozen(jdbc, a);
   for (var m : moved) {
    UUID item = (UUID) m.get("item_id");
    String lot = (String) m.get("lot_code"), bin = (String) m.get("bin_code");
    long qty = num(m.get("quantity"));
    if ("TRANSFER_OUT".equals(m.get("movement"))) { bringIn(a, item, lot, bin, qty, null, "TRANSFER_IN", commandId, no + "-BACK"); continue; }
    try { takeOutOfBatch(a, item, lot, bin, qty, "TRANSFER_OUT", commandId, no + "-BACK"); }
    catch (WorkflowViolation v) {
     // Part of the partner's goods was used: they are settled with the partner, not handed back.
     throw new WorkflowViolation("insufficient_available_stock".equals(v.getMessage()) ? "loan_stock_already_used" : v.getMessage());
    }
   }
   jdbc.update("UPDATE medicuria_operations.stock_loans SET status='RETURNED',returned_by=?,returned_at=clock_timestamp() WHERE loan_id=?", a.actor(), id);
   audit(a, "M22", (UUID) rows.getFirst().get("item_id"), "LOAN_RETURNED", commandId, "loan-return|" + id);
   return loanView(id);
  });
 }
 public Map<String, Object> cancelLoan(OperationWorkflow.Actor a, UUID id, UUID commandId) {
   requireAny(a, "m22:create", "m22:receive", "m22:issue");
  if (id == null || commandId == null) throw new WorkflowViolation("invalid_loan");
  return store.scoped(a, () -> {
   var rows = jdbc.queryForList("SELECT status,requested_by,item_id FROM medicuria_operations.stock_loans WHERE loan_id=? FOR UPDATE", id);
   if (rows.size() != 1) throw new WorkflowViolation("not_found");
   if (!a.actor().equals(rows.getFirst().get("requested_by"))) throw new WorkflowViolation("requester_only");
   if (!"PENDING_APPROVAL".equals(rows.getFirst().get("status"))) throw new WorkflowViolation("loan_already_decided");
   jdbc.update("UPDATE medicuria_operations.stock_loans SET status='CANCELLED' WHERE loan_id=?", id);
   audit(a, "M22", (UUID) rows.getFirst().get("item_id"), "LOAN_CANCELLED", commandId, "loan-cancel|" + id);
   return loanView(id);
  });
 }

 // ---------------------------------------------------------------- quality complaints
 public record ComplaintRequest(UUID itemId, String itemTitle, String lot, String description, UUID commandId) {}
 public Map<String, Object> recordComplaint(OperationWorkflow.Actor a, ComplaintRequest r) {
  a.require("m22:read");
  if (r == null || r.commandId() == null) throw new WorkflowViolation("invalid_complaint");
  String title = text(r.itemTitle(), 240), desc = text(r.description(), 1000);
  String lot = r.lot() == null || r.lot().isBlank() ? null : code(r.lot());
  return store.scoped(a, () -> {
   var prev = jdbc.queryForList("SELECT complaint_id FROM medicuria_operations.stock_quality_complaints WHERE created_by=? AND command_id=?", a.actor(), r.commandId());
   if (!prev.isEmpty()) return complaintView((UUID) prev.getFirst().get("complaint_id"));
   UUID id = UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.stock_quality_complaints (complaint_id,cell_id,facility_id,item_id,"
     + "item_title,lot_code,description,created_by,command_id) VALUES (?,?,?,?,?,?,?,?,?)",
     id, a.cell(), a.facility(), r.itemId(), title, lot, desc, a.actor(), r.commandId());
   audit(a, "M22", r.itemId(), "QUALITY_COMPLAINT_RECORDED", r.commandId(), "complaint|" + id);
   return complaintView(id);
  });
 }
 private Map<String, Object> complaintView(UUID id) {
  return jdbc.queryForMap("SELECT complaint_id::text AS \"complaintId\"," + recordNo("stock_quality_complaints", "complaint_id") + SecondPerson.own("stock_quality_complaints", SecondPerson.HOLD) + "item_id::text AS \"itemId\","
    + "item_title AS \"itemTitle\",lot_code AS lot,description,status,reported_to AS \"reportedTo\",outcome,"
    + "created_by::text AS \"createdBy\",closed_by::text AS \"closedBy\",created_at::text AS \"createdAt\""
    + " FROM medicuria_operations.stock_quality_complaints WHERE complaint_id=?", id);
 }
 public List<Map<String, Object>> complaints(OperationWorkflow.Actor a, int limit) {
  a.require("m22:read"); bounded(limit);
  return store.scoped(a, () -> jdbc.queryForList("SELECT complaint_id::text AS \"complaintId\"," + recordNo("q", "complaint_id") /* the table is aliased q here, so its own name cannot qualify the column */ + SecondPerson.own("q", SecondPerson.HOLD) + "created_by::text AS \"createdBy\",item_id::text AS \"itemId\","
    + "item_title AS \"itemTitle\",lot_code AS lot,description,status,reported_to AS \"reportedTo\",outcome,"
    // The drawn "Supplier" column (S305): the supplier recorded on the complained-of batch, by its register name when known.
    + "(SELECT COALESCE(s.fields->>'title',l.supplier_ref) FROM medicuria_operations.stock_lots l LEFT JOIN medicuria_operations.items s"
    + " ON s.cell_id=l.cell_id AND s.facility_id=l.facility_id AND s.id::text=l.supplier_ref AND s.record_type='SUPPLIER'"
    + " WHERE l.cell_id=q.cell_id AND l.facility_id=q.facility_id AND l.item_id=q.item_id AND l.lot_code=q.lot_code) AS \"supplierName\","
    + "created_at::text AS \"createdAt\" FROM medicuria_operations.stock_quality_complaints q"
    + " WHERE cell_id=? AND facility_id=? ORDER BY created_at DESC LIMIT ?", a.cell(), a.facility(), limit));
 }
 public Map<String, Object> reportComplaint(OperationWorkflow.Actor who, UUID id, String reportedTo, UUID commandId) {
  // Who may decide is the hospital's pick of jobs (M22 stock_decision_approvers), no longer the one right m22:adjust.
  var a = StockApprovers.decider(store, jdbc, who, StockApprovers.DECISION);
  if (id == null || commandId == null) throw new WorkflowViolation("invalid_complaint");
  String to = text(reportedTo, 160);
  return store.scoped(a, () -> {
   var rows = jdbc.queryForList("SELECT status,item_id FROM medicuria_operations.stock_quality_complaints WHERE complaint_id=? FOR UPDATE", id);
   if (rows.size() != 1) throw new WorkflowViolation("not_found");
   if (!"OPEN".equals(rows.getFirst().get("status"))) throw new WorkflowViolation("complaint_not_open");
   jdbc.update("UPDATE medicuria_operations.stock_quality_complaints SET status='REPORTED',reported_to=? WHERE complaint_id=?", to, id);
   audit(a, "M22", (UUID) rows.getFirst().get("item_id"), "QUALITY_COMPLAINT_REPORTED", commandId, "complaint-report|" + id);
   return complaintView(id);
  });
 }
 public Map<String, Object> closeComplaint(OperationWorkflow.Actor who, UUID id, String outcome, UUID commandId) {
  // Who may decide is the hospital's pick of jobs (M22 stock_decision_approvers), no longer the one right m22:adjust.
  var a = StockApprovers.decider(store, jdbc, who, StockApprovers.DECISION);
  if (id == null || commandId == null) throw new WorkflowViolation("invalid_complaint");
  String out = text(outcome, 500);
  return store.scoped(a, () -> {
   var rows = jdbc.queryForList("SELECT status,created_by,item_id FROM medicuria_operations.stock_quality_complaints WHERE complaint_id=? FOR UPDATE", id);
   if (rows.size() != 1) throw new WorkflowViolation("not_found");
   if ("CLOSED".equals(rows.getFirst().get("status"))) throw new WorkflowViolation("complaint_already_closed");
   boolean alone = a.actor().equals(rows.getFirst().get("created_by"));
   if (alone && !SecondPerson.oneMay(jdbc, a, "M22", SecondPerson.HOLD)) throw new WorkflowViolation("maker_checker_denied");
   jdbc.update("UPDATE medicuria_operations.stock_quality_complaints SET status='CLOSED',outcome=?,closed_by=?,closed_at=clock_timestamp() WHERE complaint_id=?",
     out, a.actor(), id);
   audit(a, "M22", (UUID) rows.getFirst().get("item_id"), "QUALITY_COMPLAINT_CLOSED", commandId, "complaint-close|" + id);
   if (alone) SecondPerson.audit(jdbc, a, "M22", (UUID) rows.getFirst().get("item_id"), "QUALITY_COMPLAINT_CLOSED_WITHOUT_SECOND_PERSON", commandId, "complaint|" + id);
   return complaintView(id);
  });
 }

 // ---------------------------------------------------------------- store inspections
 public record InspectionRequest(String storeCode, String kind, String result, String note, UUID commandId) {}
 public Map<String, Object> recordInspection(OperationWorkflow.Actor a, InspectionRequest r) {
  a.require("m22:count");
  if (r == null || r.commandId() == null) throw new WorkflowViolation("invalid_inspection");
  if (!Set.of("HOUSEKEEPING", "PEST_CONTROL", "TEMPERATURE_MAPPING", "GENERAL").contains(r.kind())
      || !Set.of("PASS", "ACTION_NEEDED").contains(r.result())) throw new WorkflowViolation("invalid_inspection");
  String storeCode = text(r.storeCode(), 160);
  String note = r.note() == null || r.note().isBlank() ? null : text(r.note(), 500);
  return store.scoped(a, () -> {
   var prev = jdbc.queryForList("SELECT inspection_id FROM medicuria_operations.stock_store_inspections WHERE inspected_by=? AND command_id=?", a.actor(), r.commandId());
   if (!prev.isEmpty()) return inspectionView((UUID) prev.getFirst().get("inspection_id"));
   UUID id = UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.stock_store_inspections (inspection_id,cell_id,facility_id,"
     + "store_code,kind,result,note,inspected_by,command_id) VALUES (?,?,?,?,?,?,?,?,?)",
     id, a.cell(), a.facility(), storeCode, r.kind(), r.result(), note, a.actor(), r.commandId());
   audit(a, "M22", null, "STORE_INSPECTION_RECORDED", r.commandId(), "inspection|" + id);
   return inspectionView(id);
  });
 }
 private Map<String, Object> inspectionView(UUID id) {
  return jdbc.queryForMap("SELECT inspection_id::text AS \"inspectionId\",store_code AS \"storeCode\",kind,result,note,"
    + "inspected_by::text AS \"inspectedBy\",inspected_at::text AS \"inspectedAt\""
    + " FROM medicuria_operations.stock_store_inspections WHERE inspection_id=?", id);
 }
 public List<Map<String, Object>> inspections(OperationWorkflow.Actor a, int limit) {
  a.require("m22:read"); bounded(limit);
  // inspectedBy is the staff id; the web turns it into the inspector's name from the staff directory (S306).
  return store.scoped(a, () -> jdbc.queryForList("SELECT inspection_id::text AS \"inspectionId\",store_code AS \"storeCode\","
    + "inspected_by::text AS \"inspectedBy\",kind,result,note,inspected_at::text AS \"inspectedAt\" FROM medicuria_operations.stock_store_inspections"
    + " WHERE cell_id=? AND facility_id=? ORDER BY inspected_at DESC LIMIT ?", a.cell(), a.facility(), limit));
 }

 // ---------------------------------------------------------------- disposal (status changes; stock moves only on completion)
 public record DisposalRequest(UUID itemId, String lot, String bin, long quantity, String reason, String method, UUID commandId) {}
 public Map<String, Object> requestDisposal(OperationWorkflow.Actor a, DisposalRequest r) {
  a.require("m22:count");
  if (r == null || !"RETURN_TO_SUPPLIER".equals(r.method())) return openDisposal(a, r);
  return store.scoped(a, () -> {
   Long before = r.commandId() == null ? Long.valueOf(0) : jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_disposals WHERE requested_by=? AND command_id=?",
     Long.class, a.actor(), r.commandId());
   Map<String, Object> asked = new LinkedHashMap<>(openDisposal(a, r));
   // A repeat of the same request holds nothing again: the hold may have been ended since.
   if (before == null || before == 0) holdForReturn(a, r);
   asked.put("batchHeld", openHolds(a, code(r.lot())) > 0);
   return asked;
  });
 }
 private long openHolds(OperationWorkflow.Actor a, String lot) {
  Long n = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_recalls WHERE cell_id=? AND facility_id=? AND lot_code=? AND status='OPEN'",
    Long.class, a.cell(), a.facility(), lot);
  return n == null ? 0 : n;
 }
 /**
  * Goods asked to go back to the supplier are held at once, as with the return form, so nobody issues them while the request waits. Holding needs the right
  * of every hold (requireHold): the request of a person without it is kept, and its answer says that the batch is not held. A batch that is already
  * held keeps the hold it has. A refused request leaves the hold: another person ends it, as with every hold.
  */
 private void holdForReturn(OperationWorkflow.Actor a, DisposalRequest r) {
  String lot = code(r.lot());
  if ((a.permissions().contains("m22:receive") || a.permissions().contains("m22:adjust")) && openHolds(a, lot) == 0) {
   String why = "Return to supplier: " + OperationWorkflow.oneLine(r.reason());
   startQuarantine(a, new RecallRequest(lot, why.length() > 500 ? why.substring(0, 500) : why, StockOfficeFormsService.stepCommand(r.commandId(), "recall")));
  }
  var there = jdbc.queryForList("SELECT on_hand FROM medicuria_operations.stock_balances WHERE cell_id=? AND facility_id=? AND item_id=? AND lot_code=? AND bin_code=? FOR UPDATE",
    a.cell(), a.facility(), r.itemId(), lot, code(r.bin()));
  if (there.size() != 1) throw new WorkflowViolation("stock_balance_not_found");
  if (num(there.getFirst().get("on_hand")) < r.quantity()) throw new WorkflowViolation("insufficient_available_stock");
 }
 /** The same request for a form that asked its own right first (a return to the supplier). Another person still approves it before stock leaves. */
 Map<String, Object> openDisposal(OperationWorkflow.Actor a, DisposalRequest r) {
  if (r == null || r.commandId() == null || r.itemId() == null || r.quantity() < 1 || r.quantity() > 1_000_000_000)
   throw new WorkflowViolation("invalid_disposal");
  if (!Set.of("RETURN_TO_SUPPLIER", "INCINERATION", "ENCAPSULATION", "OTHER").contains(r.method()))
   throw new WorkflowViolation("invalid_disposal");
  String lot = code(r.lot()), bin = code(r.bin()), reason = text(r.reason(), 500);
  return store.scoped(a, () -> {
   var prev = jdbc.queryForList("SELECT disposal_id FROM medicuria_operations.stock_disposals WHERE requested_by=? AND command_id=?", a.actor(), r.commandId());
   if (!prev.isEmpty()) return disposalView((UUID) prev.getFirst().get("disposal_id"));
   // As drawn: one open disposal per batch and bin, so the same stock is never destroyed twice on paper.
   Long open = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_disposals WHERE cell_id=? AND facility_id=? AND item_id=? AND lot_code=?"
     + " AND bin_code=? AND status IN('REQUESTED','APPROVED')", Long.class, a.cell(), a.facility(), r.itemId(), lot, bin);
   if (open != null && open > 0) throw new WorkflowViolation("disposal_already_open");
   UUID id = UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.stock_disposals (disposal_id,cell_id,facility_id,item_id,lot_code,"
     + "bin_code,quantity,reason,method,requested_by,command_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
     id, a.cell(), a.facility(), r.itemId(), lot, bin, r.quantity(), reason, r.method(), a.actor(), r.commandId());
   audit(a, "M22", r.itemId(), "DISPOSAL_REQUESTED", r.commandId(), "disposal|" + id);
   return disposalView(id);
  });
 }
 private Map<String, Object> disposalView(UUID id) {
  return jdbc.queryForMap("SELECT d.disposal_id::text AS \"disposalId\"," + recordNo("d", "disposal_id") + "i.fields->>'sku' AS sku,i.fields->>'title' AS title,"
    + "d.item_id::text AS \"itemId\",d.lot_code AS lot,d.bin_code AS bin,d.quantity,d.reason,d.method,d.status,"
    + "d.requested_by::text AS \"requestedBy\",d.approved_by::text AS \"approvedBy\",d.completed_by::text AS \"completedBy\","
    + "d.certificate_ref AS \"certificateRef\",d.created_at::text AS \"createdAt\",d.decision_note AS \"decisionNote\",d.decided_at::text AS \"decidedAt\""
    + " FROM medicuria_operations.stock_disposals d JOIN medicuria_operations.items i"
    + "  ON i.cell_id=d.cell_id AND i.facility_id=d.facility_id AND i.id=d.item_id WHERE d.disposal_id=?", id);
 }
 public List<Map<String,Object>> disposals(OperationWorkflow.Actor a, int limit) { return disposals(a, ListPage.first(limit)); }
 public List<Map<String, Object>> disposals(OperationWorkflow.Actor a, ListPage page) {
  a.require("m22:read");
  return store.scoped(a, () -> jdbc.queryForList(page.sql("sku,title,lot,bin", "SELECT d.disposal_id::text AS \"disposalId\"," + recordNo("d", "disposal_id") + SecondPerson.own("d", SecondPerson.EXIT) + "d.requested_by::text AS \"requestedBy\","
    + "i.fields->>'sku' AS sku,i.fields->>'title' AS title,d.item_id::text AS \"itemId\",d.lot_code AS lot,"
    + "d.bin_code AS bin,d.quantity,d.reason,d.method,d.status,d.created_at::text AS \"createdAt\",d.approved_by::text AS \"approvedBy\",d.decision_note AS \"decisionNote\",d.decided_at::text AS \"decidedAt\","
    // The drawn "Value" column (S307): quantity times the batch cost, else the item's weighted average; empty when neither is known.
    + "round(d.quantity*COALESCE(l.unit_cost_minor::numeric,c.weighted_avg_minor))::bigint AS \"valueMinor\",trim(COALESCE(l.currency,c.currency)) AS currency"
    + " FROM medicuria_operations.stock_disposals d JOIN medicuria_operations.items i"
    + "  ON i.cell_id=d.cell_id AND i.facility_id=d.facility_id AND i.id=d.item_id"
    + " LEFT JOIN medicuria_operations.stock_lots l ON l.cell_id=d.cell_id AND l.facility_id=d.facility_id AND l.item_id=d.item_id AND l.lot_code=d.lot_code"
    + " LEFT JOIN medicuria_operations.stock_item_costs c ON c.cell_id=d.cell_id AND c.facility_id=d.facility_id AND c.item_id=d.item_id"
    + " WHERE d.cell_id=? AND d.facility_id=? ORDER BY d.created_at DESC,d.disposal_id"), page.args(a.cell(), a.facility())));
 }
 public Map<String, Object> decideDisposal(OperationWorkflow.Actor a, UUID id, boolean accept, UUID commandId) { return decideDisposal(a, id, accept, null, commandId); }
 /**
  * Allows or refuses a disposal somebody else asked for (or the same person, stock_exit_needs_second_person = 0), with an optional reason. m22:disposal_approve decides only: destroying the stock afterwards
  * and every other correction still need m22:adjust.
  */
 public Map<String, Object> decideDisposal(OperationWorkflow.Actor who, UUID id, boolean accept, String note, UUID commandId) {
  // The director's own right to allow a disposal stays; anybody else decides under a job the hospital picked (M22 stock_decision_approvers).
  var a = who.permissions().contains("m22:disposal_approve") ? who : StockApprovers.decider(store, jdbc, who, StockApprovers.DECISION);
  if (id == null || commandId == null) throw new WorkflowViolation("invalid_disposal");
  String why = note == null || note.isBlank() ? null : text(note, 500);
  return store.scoped(a, () -> {
   var rows = jdbc.queryForList("SELECT d.status,d.requested_by,d.item_id,d.lot_code,d.quantity,(SELECT i.fields->>'title' FROM medicuria_operations.items i WHERE i.id=d.item_id) AS title"
     + " FROM medicuria_operations.stock_disposals d WHERE d.disposal_id=? FOR UPDATE OF d", id);
   if (rows.size() != 1) throw new WorkflowViolation("not_found");
   if (!"REQUESTED".equals(rows.getFirst().get("status"))) throw new WorkflowViolation("disposal_already_decided");
   boolean alone = a.actor().equals(rows.getFirst().get("requested_by"));
   if (alone && !SecondPerson.oneMay(jdbc, a, "M22", SecondPerson.EXIT)) throw new WorkflowViolation("maker_checker_denied");
   jdbc.update("UPDATE medicuria_operations.stock_disposals SET status=?,approved_by=?,decision_note=?,decided_at=clock_timestamp() WHERE disposal_id=?",
     accept ? "APPROVED" : "REJECTED", a.actor(), why, id);
   audit(a, "M22", (UUID) rows.getFirst().get("item_id"), accept ? "DISPOSAL_APPROVED" : "DISPOSAL_REJECTED", commandId, "disposal-decision|" + id);
   if (alone) SecondPerson.audit(jdbc, a, "M22", (UUID) rows.getFirst().get("item_id"), "DISPOSAL_DECIDED_WITHOUT_SECOND_PERSON", commandId, "disposal|" + id + "|" + accept);
   var d = rows.getFirst();
   DecisionNotices.tell(messages, a, "M22", commandId, (UUID) d.get("requested_by"), accept,
     "Stock to destroy / Stock à détruire: " + d.get("title") + ", " + d.get("lot_code") + ", " + d.get("quantity"), why);
   return disposalView(id);
  });
 }
 /** Completion is the only stock movement: on-hand falls by the disposed quantity, held stock of the batch first, with one ADJUST ledger row. */
 public Map<String, Object> completeDisposal(OperationWorkflow.Actor who, UUID id, String certificateRef, UUID commandId) {
  // Who may decide is the hospital's pick of jobs (M22 stock_decision_approvers), no longer the one right m22:adjust.
  var a = StockApprovers.decider(store, jdbc, who, StockApprovers.DECISION);
  if (id == null || commandId == null) throw new WorkflowViolation("invalid_disposal");
  String cert = text(certificateRef, 160);
  return store.scoped(a, () -> {
   StockControlService.requireNotFrozen(jdbc, a);
   var rows = jdbc.queryForList("SELECT status,approved_by,item_id,lot_code,bin_code,quantity FROM medicuria_operations.stock_disposals WHERE disposal_id=? FOR UPDATE", id);
   if (rows.size() != 1) throw new WorkflowViolation("not_found");
   var d = rows.getFirst();
   if (!"APPROVED".equals(d.get("status"))) throw new WorkflowViolation("disposal_not_approved");
   boolean alone = a.actor().equals(d.get("approved_by"));
   if (alone && !SecondPerson.oneMay(jdbc, a, "M22", SecondPerson.EXIT)) throw new WorkflowViolation("maker_checker_denied");
   UUID item = (UUID) d.get("item_id"); String lot = (String) d.get("lot_code"), bin = (String) d.get("bin_code");
   long qty = num(d.get("quantity"));
   // Held stock is what is destroyed: the recall or quarantine hold shrinks with it, so closing that record never gives it back.
   takeOutOfBatch(a, item, lot, bin, qty, "ADJUST", commandId, "DISPOSAL-" + id);
   jdbc.update("UPDATE medicuria_operations.stock_disposals SET status='COMPLETED',completed_by=?,certificate_ref=? WHERE disposal_id=?",
     a.actor(), cert, id);
   audit(a, "M22", item, "DISPOSAL_COMPLETED", commandId, "disposal-complete|" + id + "|" + cert);
   if (alone) SecondPerson.audit(jdbc, a, "M22", item, "DISPOSAL_COMPLETED_WITHOUT_SECOND_PERSON", commandId, "disposal-complete|" + id);
   return disposalView(id);
  });
 }

 // ---------------------------------------------------------------- recalls
 public record RecallRequest(String lot, String reason, UUID commandId) {}
 /**
  * Who may stop the use of a batch: the storekeeper who receives and stores the goods (m22:receive), as well as those who correct the stock. A hold only takes
  * the batch out of the usable stock: quantity and value stay. Ending it, the decision on it, destruction and every correction still need m22:adjust, and
  * another person than the one who started it unless the hospital lets one person do both (SecondPerson.HOLD and EXIT).
  */
 static void requireHold(OperationWorkflow.Actor a) { requireAny(a, "m22:receive", "m22:adjust"); }
 /** Holds every available unit of the lot (on_hand-reserved-held moves to held); V144+V520 keep held reconciled. */
 public Map<String, Object> startRecall(OperationWorkflow.Actor a, RecallRequest r) {
  requireHold(a);
  if (r == null || r.commandId() == null) throw new WorkflowViolation("invalid_recall");
  String lot = code(r.lot()), reason = text(r.reason(), 500);
  try { return recallOnce(a, lot, reason, "RECALL", r.commandId()); }
  catch (DataIntegrityViolationException e) { throw new WorkflowViolation("concurrent_conflict"); }
 }
 /** Quarantine holds a batch in the same way, but is not a recall: departments are not asked, and closing it releases the stock. */
 public Map<String, Object> startQuarantine(OperationWorkflow.Actor a, RecallRequest r) {
  requireHold(a);
  if (r == null || r.commandId() == null) throw new WorkflowViolation("invalid_recall");
  String lot = code(r.lot()), reason = text(r.reason(), 500);
  try { return recallOnce(a, lot, reason, "QUARANTINE", r.commandId()); }
  catch (DataIntegrityViolationException e) { throw new WorkflowViolation("concurrent_conflict"); }
 }
 private Map<String, Object> recallOnce(OperationWorkflow.Actor a, String lot, String reason, String kind, UUID command) {
  return store.scoped(a, () -> {
   var prev = jdbc.queryForList("SELECT recall_id FROM medicuria_operations.stock_recalls WHERE started_by=? AND command_id=?", a.actor(), command);
   if (!prev.isEmpty()) return recallView((UUID) prev.getFirst().get("recall_id"));
   var stillOpen = jdbc.queryForList("SELECT recall_id FROM medicuria_operations.stock_recalls WHERE lot_code=? AND status='OPEN'", lot);
   if (!stillOpen.isEmpty()) throw new WorkflowViolation("recall_already_open");
   var bals = jdbc.queryForList("SELECT item_id,bin_code,on_hand,reserved,held,version FROM medicuria_operations.stock_balances"
     + " WHERE cell_id=? AND facility_id=? AND lot_code=? ORDER BY item_id,bin_code FOR UPDATE", a.cell(), a.facility(), lot);
   UUID id = UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.stock_recalls (recall_id,cell_id,facility_id,lot_code,reason,kind,started_by,command_id)"
     + " VALUES (?,?,?,?,?,?,?,?)", id, a.cell(), a.facility(), lot, reason, kind, a.actor(), command);
   long total = 0;
   for (var b : bals) {
    long avail = num(b.get("on_hand")) - num(b.get("reserved")) - num(b.get("held"));
    if (avail <= 0) continue;
    jdbc.update("UPDATE medicuria_operations.stock_balances SET held=held+?,version=version+1"
      + " WHERE item_id=? AND lot_code=? AND bin_code=? AND version=?", avail, b.get("item_id"), lot, b.get("bin_code"), num(b.get("version")));
    jdbc.update("INSERT INTO medicuria_operations.stock_recall_holds (recall_id,cell_id,facility_id,item_id,lot_code,bin_code,quantity)"
      + " VALUES (?,?,?,?,?,?,?)", id, a.cell(), a.facility(), b.get("item_id"), lot, b.get("bin_code"), avail);
    total += avail;
   }
   jdbc.update("UPDATE medicuria_operations.stock_recalls SET held_quantity=? WHERE recall_id=?", total, id);
   audit(a, "M22", null, "QUARANTINE".equals(kind) ? "QUARANTINE_STARTED" : "RECALL_STARTED", command, "recall|" + id + "|" + lot);
   return recallView(id);
  });
 }
 private Map<String, Object> recallView(UUID id) {
  Map<String, Object> r = new LinkedHashMap<>(jdbc.queryForMap(
    "SELECT recall_id::text AS \"recallId\"," + recordNo("stock_recalls", "recall_id") + SecondPerson.own("stock_recalls", SecondPerson.HOLD) + SecondPerson.own("stock_recalls", SecondPerson.EXCURSION).replace("ownDecisionAllowed", "ownExcursionAllowed") + "lot_code AS lot,reason,kind,status,held_quantity AS \"heldQuantity\","
    + "started_by::text AS \"startedBy\",closed_by::text AS \"closedBy\",created_at::text AS \"createdAt\","
    + "pharmacist_decision AS \"pharmacistDecision\",pharmacist_decided_by::text AS \"pharmacistDecidedBy\","
    + "pharmacist_decided_at::text AS \"pharmacistDecidedAt\""
    + " FROM medicuria_operations.stock_recalls WHERE recall_id=?", id));
  r.put("lines", jdbc.queryForList("SELECT i.fields->>'sku' AS sku,i.fields->>'title' AS title,rh.bin_code AS bin,rh.quantity,rh.disposed_quantity AS \"disposedQuantity\""
    + " FROM medicuria_operations.stock_recall_holds rh JOIN medicuria_operations.items i"
    + "  ON i.cell_id=rh.cell_id AND i.facility_id=rh.facility_id AND i.id=rh.item_id WHERE rh.recall_id=? ORDER BY rh.bin_code", id));
  // Departments that received this batch, what they sent back, and what each answered to the recall.
  r.put("destinations", destinations(id, (String) r.get("lot"), null));
  // An excursion has its own setting: it covers the decision and the closure.
  Object excursion = r.remove("ownExcursionAllowed");
  if ("EXCURSION".equals(r.get("kind"))) r.put("ownDecisionAllowed", excursion);
  return r;
 }
 /** One row per department that received the batch: received, returned, and its recall answer (null while awaited). unit narrows to one. */
 private List<Map<String, Object>> destinations(UUID recallId, String lot, String unit) {
  return jdbc.queryForList(
    "SELECT c.unit_ref AS \"unitRef\",sum(m.quantity) FILTER(WHERE c.kind='ISSUE') AS quantity,count(*) FILTER(WHERE c.kind='ISSUE') AS issues,"
    + "COALESCE(sum(m.quantity) FILTER(WHERE c.kind='RETURN'),0) AS returned,max(m.occurred_at)::text AS \"lastAt\",max(u.name_en) AS \"unitEn\",max(u.name_fr) AS \"unitFr\","
    + "max(w.quantity_found) AS \"quantityFound\",max(w.answered_at)::text AS \"answeredAt\",max(w.answered_by::text) AS \"answeredBy\""
    + " FROM medicuria_operations.stock_movements m JOIN medicuria_operations.stock_custody_records c ON c.movement_id=m.movement_id"
    + " LEFT JOIN medicuria_operations.stock_recall_answers w ON w.recall_id=? AND w.unit_code=c.unit_ref"
    + " LEFT JOIN medicuria_operations.stock_request_units u ON u.cell_id=c.cell_id AND u.facility_id=c.facility_id AND u.unit_code=c.unit_ref"
    + " WHERE m.lot_code=? AND (?::text IS NULL OR c.unit_ref=?) GROUP BY c.unit_ref HAVING bool_or(c.kind='ISSUE') ORDER BY c.unit_ref",
    recallId, lot, unit, unit);
 }
 /** Open recalls of batches the caller's own departments received, for staff who may only request stock ("Recalled stock your department received"). */
 public List<Map<String, Object>> departmentRecalls(OperationWorkflow.Actor a) {
  a.require("m22:request");
  return store.scoped(a, () -> {
   var units = jdbc.queryForList("SELECT unit_code FROM medicuria_operations.stock_request_unit_members WHERE cell_id=? AND facility_id=? AND actor_id=?",
     String.class, a.cell(), a.facility(), a.actor());
   List<Map<String, Object>> out = new ArrayList<>();
   if (units.isEmpty()) return out;
   for (var r : jdbc.queryForList("SELECT recall_id," + recordNo("stock_recalls", "recall_id") + "lot_code AS lot,reason,status,"
     + "created_at::text AS \"createdAt\",(SELECT string_agg(DISTINCT i.fields->>'title',', ') FROM medicuria_operations.stock_lots l JOIN medicuria_operations.items i"
     + " ON i.id=l.item_id WHERE l.cell_id=stock_recalls.cell_id AND l.facility_id=stock_recalls.facility_id AND l.lot_code=stock_recalls.lot_code) AS title"
     + " FROM medicuria_operations.stock_recalls WHERE cell_id=? AND facility_id=? AND kind='RECALL' AND status='OPEN' ORDER BY created_at DESC", a.cell(), a.facility()))
    for (String unit : units)
     for (var d : destinations((UUID) r.get("recall_id"), (String) r.get("lot"), unit)) {
      Map<String, Object> row = new LinkedHashMap<>(r);
      row.put("recallId", String.valueOf(row.remove("recall_id")));
      row.putAll(d);
      out.add(row);
     }
   return out;
  });
 }
 public record RecallAnswerRequest(String unitCode, Long quantityFound, UUID commandId) {}
 /**
  * "Report what is left": a department tells the quantity it found and set aside, once per recall and never more than it received. A member of
  * the department answers; the stock office (m22:adjust) may write down the answer of a department that has no member.
  */
 public Map<String, Object> answerRecall(OperationWorkflow.Actor a, UUID recallId, RecallAnswerRequest r) {
  requireAny(a, "m22:request", "m22:adjust");
  if (recallId == null || r == null || r.commandId() == null || r.quantityFound() == null || r.quantityFound() < 0) throw new WorkflowViolation("invalid_recall_answer");
  String unit = code(r.unitCode());
  return store.scoped(a, () -> {
   var rows = jdbc.queryForList("SELECT status,kind,lot_code FROM medicuria_operations.stock_recalls WHERE recall_id=? FOR UPDATE", recallId);
   if (rows.size() != 1) throw new WorkflowViolation("not_found");
   Long member = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_request_unit_members WHERE cell_id=? AND facility_id=? AND unit_code=? AND actor_id=?",
     Long.class, a.cell(), a.facility(), unit, a.actor());
   if ((member == null || member == 0) && !a.permissions().contains("m22:adjust")) throw new WorkflowViolation("not_unit_member");
   String lot = (String) rows.getFirst().get("lot_code");
   var got = destinations(recallId, lot, unit);
   if (got.isEmpty()) throw new WorkflowViolation("not_found");
   var prior = jdbc.queryForList("SELECT answered_by,command_id FROM medicuria_operations.stock_recall_answers WHERE recall_id=? AND unit_code=?", recallId, unit);
   if (!prior.isEmpty()) {
    if (a.actor().equals(prior.getFirst().get("answered_by")) && r.commandId().equals(prior.getFirst().get("command_id"))) return got.getFirst();
    throw new WorkflowViolation("recall_already_answered");
   }
   if (!"OPEN".equals(rows.getFirst().get("status")) || !"RECALL".equals(rows.getFirst().get("kind"))) throw new WorkflowViolation("recall_already_closed");
   long received = num(got.getFirst().get("quantity"));
   if (r.quantityFound() > received) throw new WorkflowViolation("recall_answer_above_received");
   jdbc.update("INSERT INTO medicuria_operations.stock_recall_answers(recall_id,cell_id,facility_id,unit_code,quantity_received,quantity_found,answered_by,command_id)"
     + " VALUES(?,?,?,?,?,?,?,?)", recallId, a.cell(), a.facility(), unit, received, r.quantityFound(), a.actor(), r.commandId());
   audit(a, "M22", null, "RECALL_ANSWERED", r.commandId(), "recall-answer|" + recallId + "|" + unit + "|" + r.quantityFound());
   return destinations(recallId, lot, unit).getFirst();
  });
 }
 public List<Map<String, Object>> recalls(OperationWorkflow.Actor a, int limit) {
  a.require("m22:read"); bounded(limit);
  return store.scoped(a, () -> {
   var ids = jdbc.queryForList("SELECT recall_id FROM medicuria_operations.stock_recalls WHERE cell_id=? AND facility_id=?"
     + " ORDER BY created_at DESC LIMIT ?", a.cell(), a.facility(), limit);
   List<Map<String, Object>> out = new ArrayList<>();
   for (var r : ids) out.add(recallView((UUID) r.get("recall_id")));
   return out;
  });
 }
 /**
  * Closes a hold by a second person, or by the same one where the hospital allows it (stock_hold_needs_second_person; an excursion: stock_excursion_needs_second_person). A quarantine or an excursion releases its stock (the excursion after the pharmacist's decision). A recall
  * closes when every department has answered, and its stock is not given back: it must have left by disposal or return to the supplier. A
  * hospital that wants otherwise changes M22 recall_answers_required_to_close and recall_close_releases_stock.
  */
 public Map<String, Object> closeRecall(OperationWorkflow.Actor who, UUID id, UUID commandId) {
  // Who may decide is the hospital's pick of jobs (M22 stock_decision_approvers), no longer the one right m22:adjust.
  var a = StockApprovers.decider(store, jdbc, who, StockApprovers.DECISION);
  if (id == null || commandId == null) throw new WorkflowViolation("invalid_recall");
  return store.scoped(a, () -> {
   var rows = jdbc.queryForList("SELECT status,lot_code,started_by,kind,pharmacist_decided_by,closed_by FROM medicuria_operations.stock_recalls WHERE recall_id=? FOR UPDATE", id);
   if (rows.size() != 1) throw new WorkflowViolation("not_found");
   // The answer to the first try was lost: the same person gets the closed recall again, and nothing is written twice.
   if ("CLOSED".equals(rows.getFirst().get("status")) && a.actor().equals(rows.getFirst().get("closed_by"))) return recallView(id);
   if (!"OPEN".equals(rows.getFirst().get("status"))) throw new WorkflowViolation("recall_already_closed");
   boolean alone = a.actor().equals(rows.getFirst().get("started_by"));
   // A temperature excursion has its own setting: its batch was out of its cold chain, and a mistake reaches a patient.
   if (alone && !SecondPerson.oneMay(jdbc, a, "M22", "EXCURSION".equals(rows.getFirst().get("kind")) ? SecondPerson.EXCURSION : SecondPerson.HOLD))
    throw new WorkflowViolation("maker_checker_denied");
   // Only what was not destroyed or sent back is still held.
   var holds = jdbc.queryForList("SELECT item_id,bin_code,quantity-disposed_quantity AS quantity FROM medicuria_operations.stock_recall_holds"
     + " WHERE recall_id=? AND quantity>disposed_quantity ORDER BY item_id,bin_code FOR UPDATE", id);
   String lot = (String) rows.getFirst().get("lot_code"), kind = (String) rows.getFirst().get("kind");
   if ("EXCURSION".equals(kind) && rows.getFirst().get("pharmacist_decided_by") == null) throw new WorkflowViolation("pharmacist_decision_required");
   if ("RECALL".equals(kind)) {
    if (FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", "recall_answers_required_to_close") == 1
      && destinations(id, lot, null).stream().anyMatch(d -> d.get("quantityFound") == null)) throw new WorkflowViolation("recall_answers_waiting");
    if (!holds.isEmpty() && FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", "recall_close_releases_stock") != 1)
     throw new WorkflowViolation("recall_stock_still_held");
   }
   // Stock on its way to destruction is never put back on the shelf under it.
   Long waiting = holds.isEmpty() ? Long.valueOf(0) : jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_disposals WHERE cell_id=? AND facility_id=?"
     + " AND lot_code=? AND status IN('REQUESTED','APPROVED')", Long.class, a.cell(), a.facility(), lot);
   if (waiting != null && waiting > 0) throw new WorkflowViolation("disposal_already_open");
   for (var h : holds) {
    var bal = jdbc.queryForList("SELECT held,version FROM medicuria_operations.stock_balances WHERE item_id=? AND lot_code=? AND bin_code=? FOR UPDATE",
      h.get("item_id"), lot, h.get("bin_code"));
    if (bal.size() != 1) throw new WorkflowViolation("stock_balance_not_found");
    long heldQty = num(h.get("quantity"));
    if (num(bal.getFirst().get("held")) < heldQty) throw new WorkflowViolation("held_quantity_mismatch");
    jdbc.update("UPDATE medicuria_operations.stock_balances SET held=held-?,version=version+1 WHERE item_id=? AND lot_code=? AND bin_code=? AND version=?",
      heldQty, h.get("item_id"), lot, h.get("bin_code"), num(bal.getFirst().get("version")));
   }
   jdbc.update("UPDATE medicuria_operations.stock_recalls SET status='CLOSED',closed_by=?,closed_at=clock_timestamp(),held_quantity=0 WHERE recall_id=?", a.actor(), id);
   audit(a, "M22", null, "RECALL_CLOSED", commandId, "recall-close|" + id);
   if (alone) SecondPerson.audit(jdbc, a, "M22", null, "EXCURSION".equals(kind) ? "EXCURSION_CLOSED_WITHOUT_SECOND_PERSON" : "RECALL_CLOSED_WITHOUT_SECOND_PERSON", commandId, "recall|" + id);
   return recallView(id);
  });
 }

 // ---------------------------------------------------------------- period close
 public record PeriodRequest(String month, UUID commandId) {}
 public Map<String, Object> closePeriod(OperationWorkflow.Actor who, PeriodRequest r) {
  // Who may decide is the hospital's pick of jobs (M22 stock_month_approvers), no longer the one right m22:adjust.
  var a = StockApprovers.decider(store, jdbc, who, StockApprovers.MONTH);
  if (r == null || r.commandId() == null) throw new WorkflowViolation("invalid_period");
  LocalDate month = date(r.month()).withDayOfMonth(1);
  return store.scoped(a, () -> {
   java.sql.Date monthEnd = java.sql.Date.valueOf(month.plusMonths(1));
   Long waiting = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_counts c WHERE c.cell_id=? AND c.facility_id=?"
     + " AND (c.state='PENDING' OR (c.state='REVIEWED' AND c.counted_on_hand<>c.expected_on_hand"
     + " AND NOT EXISTS(SELECT 1 FROM medicuria_operations.stock_adjustments adj WHERE adj.count_id=c.count_id)))"
     + " AND c.requested_at<?", Long.class, a.cell(), a.facility(), monthEnd);
   Long pendingAdj = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_adjustments"
     + " WHERE cell_id=? AND facility_id=? AND state='PENDING' AND requested_at<?",
     Long.class, a.cell(), a.facility(), monthEnd);
   if ((waiting != null && waiting > 0) || (pendingAdj != null && pendingAdj > 0))
    throw new WorkflowViolation("period_close_blocked");
   var rows = jdbc.queryForList("SELECT period_id,state FROM medicuria_operations.stock_periods WHERE period_month=? FOR UPDATE", java.sql.Date.valueOf(month));
   UUID id;
   if (rows.isEmpty()) {
    id = UUID.randomUUID();
    jdbc.update("INSERT INTO medicuria_operations.stock_periods (period_id,cell_id,facility_id,period_month,state,closed_by,closed_at)"
      + " VALUES (?,?,?,?,'CLOSED',?,clock_timestamp())", id, a.cell(), a.facility(), java.sql.Date.valueOf(month), a.actor());
   } else {
    if ("CLOSED".equals(rows.getFirst().get("state"))) return periodView(month);
    id = (UUID) rows.getFirst().get("period_id");
    jdbc.update("UPDATE medicuria_operations.stock_periods SET state='CLOSED',closed_by=?,closed_at=clock_timestamp() WHERE period_id=?", a.actor(), id);
   }
   audit(a, "M22", null, "PERIOD_CLOSED", r.commandId(), "period-close|" + month);
   return periodView(month);
  });
 }
 public Map<String, Object> signPeriod(OperationWorkflow.Actor who, String monthValue, UUID commandId) {
  // Who may decide is the hospital's pick of jobs (M22 stock_month_approvers), no longer the one right m22:adjust.
  var a = StockApprovers.decider(store, jdbc, who, StockApprovers.MONTH);
  if (monthValue == null || commandId == null) throw new WorkflowViolation("invalid_period");
  LocalDate month = date(monthValue).withDayOfMonth(1);
  return store.scoped(a, () -> {
   var rows = jdbc.queryForList("SELECT period_id,state,closed_by,signed_by FROM medicuria_operations.stock_periods WHERE period_month=? FOR UPDATE", java.sql.Date.valueOf(month));
   if (rows.size() != 1 || !"CLOSED".equals(rows.getFirst().get("state"))) throw new WorkflowViolation("period_not_closed");
   boolean alone = a.actor().equals(rows.getFirst().get("closed_by")), again = a.actor().equals(rows.getFirst().get("signed_by"));
   // One person closed and signed, and the answer was lost: the signed month again, nothing written twice.
   if (alone && again) return periodView(month);
   if (again || (alone && !SecondPerson.oneMay(jdbc, a, "M22", SecondPerson.MONTH)))
    throw new WorkflowViolation("maker_checker_denied");
   jdbc.update("UPDATE medicuria_operations.stock_periods SET signed_by=?,signed_at=clock_timestamp() WHERE period_id=?", a.actor(), rows.getFirst().get("period_id"));
   audit(a, "M22", null, "PERIOD_SIGNED", commandId, "period-sign|" + month);
   if (alone) SecondPerson.audit(jdbc, a, "M22", null, "PERIOD_SIGNED_WITHOUT_SECOND_PERSON", commandId, "period-sign|" + month);
   return periodView(month);
  });
 }
 private Map<String, Object> periodView(LocalDate month) {
  return jdbc.queryForMap("SELECT " + SecondPerson.own("stock_periods", SecondPerson.MONTH) + "period_month::text AS month,state,closed_by::text AS \"closedBy\","
    + "closed_at::text AS \"closedAt\",signed_by::text AS \"signedBy\",signed_at::text AS \"signedAt\""
    + " FROM medicuria_operations.stock_periods WHERE period_month=?", java.sql.Date.valueOf(month));
 }
 /** Stocked periods plus the current open month (derived, never stored until closed). */
 public List<Map<String, Object>> periods(OperationWorkflow.Actor a) {
  a.require("m22:read");
  return store.scoped(a, () -> {
   var rows = jdbc.queryForList("SELECT " + SecondPerson.own("stock_periods", SecondPerson.MONTH) + "period_month::text AS month,state,closed_by::text AS \"closedBy\","
     + "closed_at::text AS \"closedAt\",signed_by::text AS \"signedBy\",signed_at::text AS \"signedAt\""
     + " FROM medicuria_operations.stock_periods WHERE cell_id=? AND facility_id=? ORDER BY period_month DESC LIMIT 36",
     a.cell(), a.facility());
   List<Map<String, Object>> out = new ArrayList<>(rows);
   String current = store.hospitalToday().withDayOfMonth(1).toString();
   if (out.stream().noneMatch(r -> current.equals(r.get("month")))) {
    Map<String, Object> cur = new LinkedHashMap<>();
    cur.put("month", current); cur.put("state", "OPEN");
    cur.put("closedBy", null); cur.put("closedAt", null); cur.put("signedBy", null); cur.put("signedAt", null);
    out.add(0, cur);
   }
   return out;
  });
 }
 /** Checklist figures behind a close: waiting counts and pending adjustments up to the month. */
 public Map<String, Object> periodChecklist(OperationWorkflow.Actor a, String monthValue) {
  a.require("m22:read");
  LocalDate month = date(monthValue).withDayOfMonth(1);
  return store.scoped(a, () -> {
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("month", month.toString());
   java.sql.Date monthEnd = java.sql.Date.valueOf(month.plusMonths(1));
   out.put("waitingCounts", jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_counts c WHERE c.cell_id=? AND c.facility_id=?"
     + " AND (c.state='PENDING' OR (c.state='REVIEWED' AND c.counted_on_hand<>c.expected_on_hand"
     + " AND NOT EXISTS(SELECT 1 FROM medicuria_operations.stock_adjustments adj WHERE adj.count_id=c.count_id)))"
     + " AND c.requested_at<?", Long.class, a.cell(), a.facility(), monthEnd));
   out.put("pendingAdjustments", jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_adjustments"
     + " WHERE cell_id=? AND facility_id=? AND state='PENDING' AND requested_at<?",
     Long.class, a.cell(), a.facility(), monthEnd));
   out.put("openRecalls", jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_recalls"
     + " WHERE cell_id=? AND facility_id=? AND status='OPEN'", Long.class, a.cell(), a.facility()));
   out.put("returnsAwaitingDecision", jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_return_holds h"
     + " WHERE h.cell_id=? AND h.facility_id=? AND h.state='HELD'", Long.class, a.cell(), a.facility()));
   return out;
  });
 }

 // ---------------------------------------------------------------- item master profile (V524)
 public record ItemProfileRequest(String titleFr,String purchaseUnit,String issueUnit,BigDecimal packFactor,
  Boolean lotTracked,Boolean expiryTracked,Boolean sterile,Boolean hazardous,Boolean assetFlag,Boolean freezeSensitive,
  String venClass,String abcClass,String barcode,String storageCondition,String defaultStore,String defaultZone,
  String defaultRack,String defaultShelf,String defaultBin,String preferredSupplierRef,Long leadTimeDays,
  Long safetyStock,Long minimumLevel,UUID commandId) {}
 private static String optText(String v,int max){
  if(v==null||v.isBlank())return null;
  String t=v.strip();
  if(t.length()>max||t.chars().anyMatch(c->c<32))throw new WorkflowViolation("invalid_item_profile");
  return t;
 }
 /** Upserts the drawn item-master extras for one M22 stock item. Item identity (sku/title/unit/class) stays
  *  on the generic items record; this profile never deletes and never duplicates an item. The response
  *  carries duplicate warnings (same SKU, or a very similar title) — a warning, not a block. */
 public Map<String,Object> saveItemProfile(OperationWorkflow.Actor a,UUID itemId,ItemProfileRequest r){
  a.require("m22:reorder");
  if(itemId==null||r==null||r.commandId()==null)throw new WorkflowViolation("invalid_item_profile");
  if(r.packFactor()!=null&&(r.packFactor().signum()<=0||r.packFactor().compareTo(new BigDecimal("1000000000"))>0))
   throw new WorkflowViolation("invalid_item_profile");
  if(r.venClass()!=null&&!Set.of("V","E","N").contains(r.venClass()))throw new WorkflowViolation("invalid_item_profile");
  if(r.abcClass()!=null&&!Set.of("A","B","C").contains(r.abcClass()))throw new WorkflowViolation("invalid_item_profile");
  if(r.leadTimeDays()!=null&&(r.leadTimeDays()<0||r.leadTimeDays()>3650))throw new WorkflowViolation("invalid_item_profile");
  if(r.safetyStock()!=null&&r.safetyStock()<0)throw new WorkflowViolation("invalid_item_profile");
  if(r.minimumLevel()!=null&&r.minimumLevel()<0)throw new WorkflowViolation("invalid_item_profile");
  String titleFr=optText(r.titleFr(),240),purchaseUnit=optText(r.purchaseUnit(),40),issueUnit=optText(r.issueUnit(),40);
  String barcode=optText(r.barcode(),160),storageCondition=optText(r.storageCondition(),160);
  String dStore=optText(r.defaultStore(),160),dZone=optText(r.defaultZone(),160),dRack=optText(r.defaultRack(),160);
  String dShelf=optText(r.defaultShelf(),160),dBin=optText(r.defaultBin(),160),prefSup=optText(r.preferredSupplierRef(),160);
  return store.scoped(a,()->{
   Long n=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.items WHERE cell_id=? AND facility_id=?"
    +" AND id=? AND module_id='M22' AND record_type='STOCK_ITEM'",Long.class,a.cell(),a.facility(),itemId);
   if(n==null||n!=1)throw new WorkflowViolation("not_found");
   var item=jdbc.queryForMap("SELECT fields->>'sku' AS sku,fields->>'title' AS title FROM medicuria_operations.items WHERE id=?",itemId);
   var existing=jdbc.queryForList("SELECT item_id FROM medicuria_operations.stock_item_profiles WHERE item_id=?",itemId);
   if(existing.isEmpty()){
    jdbc.update("INSERT INTO medicuria_operations.stock_item_profiles (cell_id,facility_id,item_id,title_fr,purchase_unit,"
     +"issue_unit,pack_factor,lot_tracked,expiry_tracked,sterile,hazardous,asset_flag,freeze_sensitive,ven_class,abc_class,"
     +"barcode,storage_condition,default_store,default_zone,default_rack,default_shelf,default_bin,"
     +"preferred_supplier_ref,lead_time_days,safety_stock,minimum_level,updated_by) "
     +"VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
     a.cell(),a.facility(),itemId,titleFr,purchaseUnit,issueUnit,r.packFactor(),
     r.lotTracked()==null||r.lotTracked(),r.expiryTracked()==null||r.expiryTracked(),
     Boolean.TRUE.equals(r.sterile()),Boolean.TRUE.equals(r.hazardous()),Boolean.TRUE.equals(r.assetFlag()),
     Boolean.TRUE.equals(r.freezeSensitive()),r.venClass(),r.abcClass(),barcode,storageCondition,
     dStore,dZone,dRack,dShelf,dBin,prefSup,r.leadTimeDays(),r.safetyStock(),r.minimumLevel(),a.actor());
   }else{
    jdbc.update("UPDATE medicuria_operations.stock_item_profiles SET title_fr=?,purchase_unit=?,issue_unit=?,pack_factor=?,"
     +"lot_tracked=?,expiry_tracked=?,sterile=?,hazardous=?,asset_flag=?,freeze_sensitive=?,ven_class=?,abc_class=?,barcode=?,"
     +"storage_condition=?,default_store=?,default_zone=?,default_rack=?,default_shelf=?,default_bin=?,"
     +"preferred_supplier_ref=?,lead_time_days=?,safety_stock=?,minimum_level=?,updated_by=?,updated_at=clock_timestamp() "
     +"WHERE item_id=?",
     titleFr,purchaseUnit,issueUnit,r.packFactor(),
     r.lotTracked()==null||r.lotTracked(),r.expiryTracked()==null||r.expiryTracked(),
     Boolean.TRUE.equals(r.sterile()),Boolean.TRUE.equals(r.hazardous()),Boolean.TRUE.equals(r.assetFlag()),
     Boolean.TRUE.equals(r.freezeSensitive()),r.venClass(),r.abcClass(),barcode,storageCondition,
     dStore,dZone,dRack,dShelf,dBin,prefSup,r.leadTimeDays(),r.safetyStock(),r.minimumLevel(),a.actor(),itemId);
   }
   audit(a,"M22",itemId,"ITEM_PROFILE_SAVED",r.commandId(),"profile|"+itemId);
   Map<String,Object> out=new LinkedHashMap<>(jdbc.queryForMap(
    "SELECT item_id::text AS \"itemId\",title_fr AS \"titleFr\",purchase_unit AS \"purchaseUnit\",issue_unit AS \"issueUnit\","
    +"pack_factor::text AS \"packFactor\",lot_tracked AS \"lotTracked\",expiry_tracked AS \"expiryTracked\",sterile,hazardous,"
    +"asset_flag AS \"assetFlag\",freeze_sensitive AS \"freezeSensitive\",ven_class AS \"venClass\",abc_class AS \"abcClass\","
    +"barcode,storage_condition AS \"storageCondition\",default_store AS \"defaultStore\",default_zone AS \"defaultZone\","
    +"default_rack AS \"defaultRack\",default_shelf AS \"defaultShelf\",default_bin AS \"defaultBin\","
    +"preferred_supplier_ref AS \"preferredSupplierRef\",lead_time_days AS \"leadTimeDays\",safety_stock AS \"safetyStock\","
    +"minimum_level AS \"minimumLevel\",updated_at::text AS \"updatedAt\" "
    +"FROM medicuria_operations.stock_item_profiles WHERE item_id=?",itemId));
   out.put("warnings",duplicateWarnings(a,itemId,String.valueOf(item.get("sku")),String.valueOf(item.get("title"))));
   return out;
  });
 }
 /** standardCostMinor (with its currency) is the value used until the first delivery gives the real weighted average. */
 public record NewItemRequest(String sku,String title,String unit,String stockClass,Long reorderPoint,Long maximum,Long reorderQuantity,
  Boolean confirmSimilarName,Boolean coldChain,Boolean controlled,Long standardCostMinor,String currency,ItemProfileRequest profile,UUID commandId){}
 /**
  * "New item": creates the item master record with its profile and reorder levels in one transaction. It holds no stock, so there is nothing
  * to inspect and it is open for use at once; every delivery still waits in intake quarantine. A code that exists is refused; an item of the
  * same name is refused until the person confirms it is another one. Medicines belong to the pharmacy and are refused.
  */
 public Map<String,Object> createItem(OperationWorkflow.Actor a,NewItemRequest r){
  a.require("m22:reorder");
  if(r==null||r.commandId()==null)throw new WorkflowViolation("invalid_item_profile");
  String sku=code(r.sku()==null?null:r.sku().strip().toUpperCase(Locale.ROOT)),title=text(r.title(),240),unit=text(r.unit(),40);
  org.medicuria.operations.domain.StockClassGuard.check(r.stockClass()==null?Map.of():Map.of("stockClass",r.stockClass()),true);
  long rop=r.reorderPoint()==null?0:r.reorderPoint(),min=r.profile()==null||r.profile().minimumLevel()==null?0:r.profile().minimumLevel();
  // Minimum, reorder point and maximum are kept in order, as drawn.
  if(rop<0||rop>1_000_000_000||min>rop||(r.maximum()!=null&&(r.maximum()<rop||r.maximum()>1_000_000_000)))throw new WorkflowViolation("invalid_reorder_level");
  long lot=r.reorderQuantity()!=null?r.reorderQuantity():r.maximum()!=null&&r.maximum()>rop?r.maximum()-rop:1;
  if(lot<1||lot>1_000_000_000)throw new WorkflowViolation("invalid_reorder_level");
  Long cost=r.standardCostMinor();String cur=r.currency()==null?"":r.currency().strip().toUpperCase(Locale.ROOT);
  if(cost!=null&&(cost<0||cost>1_000_000_000_000L))throw new WorkflowViolation("invalid_amount");
  if(cost!=null&&!cur.matches("[A-Z]{3}"))throw new WorkflowViolation("invalid_currency");
  // The id comes from the person and the command, so a retry after a lost reply is the same item.
  UUID id=UUID.nameUUIDFromBytes((a.cell()+":"+a.facility()+":"+a.actor()+":"+r.commandId()+":stock-item").getBytes(StandardCharsets.UTF_8));
  return store.scoped(a,()->{
   if(jdbc.queryForList("SELECT 1 FROM medicuria_operations.items WHERE id=?",id).isEmpty()){
    // One item is created at a time per facility, so two people cannot create the same code together.
    jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,0))::text",a.cell()+":"+a.facility()+":m22-new-item");
    var same=duplicateWarnings(a,id,sku,title);
    if(same.stream().anyMatch(d->"SAME_SKU".equals(d.get("kind"))))throw new WorkflowViolation("item_code_exists");
    if(!same.isEmpty()&&!Boolean.TRUE.equals(r.confirmSimilarName()))throw new WorkflowViolation("item_name_exists");
    jdbc.update("INSERT INTO medicuria_operations.items (id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields)"
     +" VALUES (?,?,?,'M22','STOCK_ITEM','AVAILABLE',1,?,?,jsonb_build_object('sku',?::text,'title',?::text,'unit',?::text,'stockClass',?::text)"
     +"||CASE WHEN ? THEN '{\"coldChain\":true}'::jsonb ELSE '{}'::jsonb END||CASE WHEN ? THEN '{\"controlled\":true}'::jsonb ELSE '{}'::jsonb END)",
     id,a.cell(),a.facility(),a.actor(),a.actor(),sku,title,unit,r.stockClass(),Boolean.TRUE.equals(r.coldChain()),Boolean.TRUE.equals(r.controlled()));
    if(cost!=null)jdbc.update("INSERT INTO medicuria_operations.stock_item_costs (cell_id,facility_id,item_id,weighted_avg_minor,currency) VALUES (?,?,?,?,?)",
     a.cell(),a.facility(),id,cost,cur);
    jdbc.update("INSERT INTO medicuria_operations.stock_reorder_levels (cell_id,facility_id,item_id,reorder_point,reorder_quantity,max_level,updated_by)"
     +" VALUES (?,?,?,?,?,?,?)",a.cell(),a.facility(),id,rop,lot,r.maximum(),a.actor());
    audit(a,"M22",id,"ITEM_CREATED",r.commandId(),"item|"+id+"|"+sku);
    if(r.profile()!=null){
     var p=r.profile();
     saveItemProfile(a,id,new ItemProfileRequest(p.titleFr(),p.purchaseUnit(),p.issueUnit()==null?unit:p.issueUnit(),p.packFactor(),p.lotTracked(),
      p.expiryTracked(),p.sterile(),p.hazardous(),p.assetFlag(),p.freezeSensitive(),p.venClass(),p.abcClass(),p.barcode(),p.storageCondition(),
      p.defaultStore(),p.defaultZone(),p.defaultRack(),p.defaultShelf(),p.defaultBin(),p.preferredSupplierRef(),p.leadTimeDays(),p.safetyStock(),
      p.minimumLevel(),UUID.nameUUIDFromBytes((r.commandId()+":profile").getBytes(StandardCharsets.UTF_8))));
    }
   }
   return jdbc.queryForMap("SELECT id::text AS \"itemId\",fields->>'sku' AS sku,fields->>'title' AS title,fields->>'unit' AS unit,"
    +"fields->>'stockClass' AS \"stockClass\",status FROM medicuria_operations.items WHERE id=?",id);
  });
 }
 public record ItemIdentityRequest(String title,String stockClass,Long expectedVersion,Boolean confirmSimilarName,UUID commandId){}
 /**
  * "Edit item": corrects the name and the category of an item. The code never changes. The change is refused when somebody else changed the
  * item since it was read (stale_version), when the category is not one the stores keep (medicines belong to the pharmacy), and, until the
  * person confirms it is another item, when another item already has the new name. The stock, its batches and its history are not touched.
  * The audit record is written in the same transaction. A repeated command answers the item as it stands.
  */
 public Map<String,Object> setItemIdentity(OperationWorkflow.Actor a,UUID itemId,ItemIdentityRequest r){
  a.require("m22:reorder");
  if(itemId==null||r==null||r.commandId()==null||r.expectedVersion()==null)throw new WorkflowViolation("invalid_item_profile");
  String title=text(r.title(),240);
  if(title==null||title.isBlank()||r.stockClass()==null||r.stockClass().isBlank())throw new WorkflowViolation("invalid_item_profile");
  org.medicuria.operations.domain.StockClassGuard.check(Map.of("stockClass",r.stockClass()),true);
  return store.scoped(a,()->{
   // The same lock as a new item: two people cannot give two items the same name together.
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,0))::text",a.cell()+":"+a.facility()+":m22-new-item");
   var rows=jdbc.queryForList("SELECT version,fields->>'sku' AS sku,fields->>'title' AS title,fields->>'stockClass' AS cls FROM medicuria_operations.items"
    +" WHERE cell_id=? AND facility_id=? AND id=? AND module_id='M22' AND record_type='STOCK_ITEM' FOR UPDATE",a.cell(),a.facility(),itemId);
   if(rows.size()!=1)throw new WorkflowViolation("not_found");
   var now=rows.getFirst();
   boolean same=title.equals(now.get("title"))&&r.stockClass().equals(now.get("cls"));
   // Already as asked (the same command again, or nothing to change): nothing is written.
   if(!same){
    if(num(now.get("version"))!=r.expectedVersion())throw new WorkflowViolation("stale_version");
    if(!title.equals(now.get("title"))&&!Boolean.TRUE.equals(r.confirmSimilarName())
      &&duplicateWarnings(a,itemId,String.valueOf(now.get("sku")),title).stream().anyMatch(d->"SIMILAR_TITLE".equals(d.get("kind"))))throw new WorkflowViolation("item_name_exists");
    if(jdbc.update("UPDATE medicuria_operations.items SET version=version+1,last_actor=?,updated_at=clock_timestamp(),"
      +"fields=fields||jsonb_build_object('title',?::text,'stockClass',?::text) WHERE cell_id=? AND facility_id=? AND id=? AND version=?",
      a.actor(),title,r.stockClass(),a.cell(),a.facility(),itemId,r.expectedVersion())!=1)throw new WorkflowViolation("stale_version");
    audit(a,"M22",itemId,"ITEM_IDENTITY_CHANGED",r.commandId(),"item-identity|"+itemId+"|"+now.get("title")+"|"+now.get("cls")+"|"+title+"|"+r.stockClass());
   }
   return jdbc.queryForMap("SELECT id::text AS \"itemId\",fields->>'sku' AS sku,fields->>'title' AS title,fields->>'stockClass' AS \"stockClass\","
    +"version AS \"itemVersion\" FROM medicuria_operations.items WHERE id=?",itemId);
  });
 }
 /** Possible duplicates of an item (another item with the same SKU, or a title that differs only by
  *  case/accents/spacing). Warning data only; nothing is blocked or merged here. */
 private List<Map<String,Object>> duplicateWarnings(OperationWorkflow.Actor a,UUID excludeId,String sku,String title){
  String normTitle=title==null?"":title.strip().toLowerCase(Locale.ROOT);
  return jdbc.queryForList("SELECT id::text AS \"itemId\",fields->>'sku' AS sku,fields->>'title' AS title,"
   +"CASE WHEN fields->>'sku'=? THEN 'SAME_SKU' ELSE 'SIMILAR_TITLE' END AS kind "
   +"FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND module_id='M22' AND record_type='STOCK_ITEM' "
   +"AND id<>? AND (fields->>'sku'=? OR lower(btrim(fields->>'title',' '))=?) ORDER BY kind,sku LIMIT 10",
   sku,a.cell(),a.facility(),excludeId,sku,normTitle);
 }
 public List<Map<String,Object>> duplicateCheck(OperationWorkflow.Actor a,String sku,String title){
  a.require("m22:read");
  String s=sku==null||sku.isBlank()?null:code(sku.strip());
  String t=title==null||title.isBlank()?null:title.strip().toLowerCase(Locale.ROOT);
  if(s==null&&t==null)throw new WorkflowViolation("invalid_reference");
  return store.scoped(a,()->jdbc.queryForList(
   "SELECT id::text AS \"itemId\",fields->>'sku' AS sku,fields->>'title' AS title,"
   +"CASE WHEN ?::text IS NOT NULL AND fields->>'sku'=? THEN 'SAME_SKU' ELSE 'SIMILAR_TITLE' END AS kind "
   +"FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND module_id='M22' AND record_type='STOCK_ITEM' "
   +"AND ((?::text IS NOT NULL AND fields->>'sku'=?) OR (?::text IS NOT NULL AND lower(btrim(fields->>'title',' '))=?)) "
   +"ORDER BY kind,sku LIMIT 10",s,s,a.cell(),a.facility(),s,s,t,t));
 }

 // ---------------------------------------------------------------- intake quarantine decisions (GRN stock)
 /** The record that holds the batch besides the inspection (RECALL, QUARANTINE or EXCURSION) and its reason; null when there is none. */
 private static final String OPEN_RECALL="(SELECT r.kind FROM medicuria_operations.stock_recalls r WHERE r.cell_id=h.cell_id AND r.facility_id=h.facility_id"
  +" AND r.lot_code=h.lot_code AND r.status='OPEN' ORDER BY r.created_at LIMIT 1) AS \"openRecallKind\",(SELECT r.reason FROM medicuria_operations.stock_recalls r"
  +" WHERE r.cell_id=h.cell_id AND r.facility_id=h.facility_id AND r.lot_code=h.lot_code AND r.status='OPEN' ORDER BY r.created_at LIMIT 1) AS \"openRecallReason\" ";
 /** Set while the goods expire soon and wait for one named person: that person, and the receiver's reason. */
 private static final String CONFIRMATION="(SELECT l.short_dated_approved_by::text FROM medicuria_operations.procurement_receipt_lines l WHERE l.cell_id=h.cell_id"
  +" AND l.facility_id=h.facility_id AND l.receipt_id=h.receipt_id AND l.line_no=h.line_no AND l.short_dated_rule='"+ShortDatedDelivery.CONFIRMS+"') AS \"confirmBy\","
  +"(SELECT l.short_dated_reason FROM medicuria_operations.procurement_receipt_lines l WHERE l.cell_id=h.cell_id AND l.facility_id=h.facility_id"
  +" AND l.receipt_id=h.receipt_id AND l.line_no=h.line_no AND l.short_dated_rule IS NOT NULL) AS \"shortDatedReason\",";
 public List<Map<String,Object>> intakeHolds(OperationWorkflow.Actor a,int limit){
  a.require("m22:read"); bounded(limit);
  return store.scoped(a,()->jdbc.queryForList(
   "SELECT h.hold_id::text AS \"holdId\",r.receipt_ref AS \"receiptRef\",h.line_no AS \"lineNo\",i.fields->>'sku' AS sku,"
   +"i.fields->>'title' AS title,h.stock_item_id::text AS \"itemId\",h.lot_code AS lot,h.bin_code AS bin,h.quantity,h.state,"
   +"h.received_by::text AS \"receivedBy\",h.released_by::text AS \"releasedBy\",h.released_at::text AS \"releasedAt\","
   +"h.decision_note AS \"decisionNote\",h.created_at::text AS \"createdAt\","+SecondPerson.own("h",SecondPerson.CHECK)+CONFIRMATION+OPEN_RECALL
   +"FROM medicuria_operations.stock_intake_holds h "
   +"JOIN medicuria_operations.procurement_receipts r ON r.receipt_id=h.receipt_id "
   +"JOIN medicuria_operations.items i ON i.cell_id=h.cell_id AND i.facility_id=h.facility_id AND i.id=h.stock_item_id "
   +"WHERE h.cell_id=? AND h.facility_id=? ORDER BY (h.state='HELD') DESC,h.created_at DESC,h.hold_id LIMIT ?",
   a.cell(),a.facility(),limit));
 }
 public record IntakeDecisionRequest(String decisionNote,UUID commandId){}
 /** Second-person inspection of quarantined GRN stock: release makes it available (or leaves it with an open recall of the batch), reject removes it
  *  with an offsetting RECEIVE/DECREASE ledger row. The receiver decides their own intake only where the hospital allows it (stock_check_needs_second_person = 0). */
 public Map<String,Object> decideIntake(OperationWorkflow.Actor who,UUID holdId,boolean release,IntakeDecisionRequest r){
  // Who may decide is the hospital's pick of jobs (M22 stock_decision_approvers), no longer the one right m22:adjust.
  var a = StockApprovers.decider(store, jdbc, who, StockApprovers.DECISION);
  if(holdId==null||r==null||r.commandId()==null)throw new WorkflowViolation("invalid_intake_decision");
  String note=r.decisionNote()==null||r.decisionNote().isBlank()?null:r.decisionNote().strip();
  if(note!=null&&note.length()>500)throw new WorkflowViolation("invalid_intake_decision");
  return store.scoped(a,()->{
   var rows=jdbc.queryForList("SELECT stock_item_id,lot_code,bin_code,quantity,state,received_by,release_command_id,receipt_id,line_no,cost_counted "
    +"FROM medicuria_operations.stock_intake_holds WHERE hold_id=? FOR UPDATE",holdId);
   if(rows.size()!=1)throw new WorkflowViolation("not_found");
   var h=rows.getFirst();
   if(!"HELD".equals(h.get("state"))){
    if(r.commandId().equals(h.get("release_command_id")))return intakeView(holdId);
    throw new WorkflowViolation("intake_already_decided");
   }
   boolean alone=a.actor().equals(h.get("received_by"));
   if(alone&&!SecondPerson.oneMay(jdbc,a,"M22",SecondPerson.CHECK))throw new WorkflowViolation("maker_checker_denied");
   var line=jdbc.queryForList("SELECT short_dated_rule,short_dated_approved_by FROM medicuria_operations.procurement_receipt_lines "
    +"WHERE cell_id=? AND facility_id=? AND receipt_id=? AND line_no=?",a.cell(),a.facility(),h.get("receipt_id"),h.get("line_no"));
   boolean confirms=release&&!line.isEmpty()&&ShortDatedDelivery.CONFIRMS.equals(line.getFirst().get("short_dated_rule"));
   if(confirms)ShortDatedDelivery.release(ShortDatedDelivery.CONFIRMS,(UUID)line.getFirst().get("short_dated_approved_by"),a.actor());
   UUID item=(UUID)h.get("stock_item_id");String lot=(String)h.get("lot_code"),bin=(String)h.get("bin_code");
   long qty=num(h.get("quantity"));
   AverageCost.lock(jdbc,a.cell(),a.facility(),item); // before the balance, as a delivery does
   var bal=jdbc.queryForList("SELECT on_hand,held,version FROM medicuria_operations.stock_balances "
    +"WHERE item_id=? AND lot_code=? AND bin_code=? FOR UPDATE",item,lot,bin);
   if(bal.size()!=1)throw new WorkflowViolation("stock_balance_not_found");
   long held=num(bal.getFirst().get("held"));
   if(held<qty)throw new WorkflowViolation("held_quantity_mismatch");
   // The average cost counts accepted goods only (V1954): a release brings these in, a refusal takes out what an older delivery had already counted.
   boolean counted=Boolean.TRUE.equals(h.get("cost_counted"));
   if(release!=counted){
    var paid=jdbc.queryForMap("SELECT r.quantity_accepted::numeric*l.unit_price_minor AS worth,trim(o.currency) AS currency FROM medicuria_operations.procurement_receipt_lines r "
     +"JOIN medicuria_operations.procurement_lines l ON l.cell_id=r.cell_id AND l.facility_id=r.facility_id AND l.item_id=r.item_id AND l.line_no=r.line_no "
     +"LEFT JOIN medicuria_operations.procurement_orders o ON o.cell_id=r.cell_id AND o.facility_id=r.facility_id AND o.item_id=r.item_id "
     +"WHERE r.cell_id=? AND r.facility_id=? AND r.receipt_id=? AND r.line_no=?",a.cell(),a.facility(),h.get("receipt_id"),h.get("line_no"));
    java.math.BigDecimal worth=(java.math.BigDecimal)paid.get("worth");
    if(release)AverageCost.add(jdbc,a.cell(),a.facility(),item,qty,worth,(String)paid.get("currency"));
    else AverageCost.takeOut(jdbc,a.cell(),a.facility(),item,qty,worth);
   }
   if(release){
    if(jdbc.update("UPDATE medicuria_operations.stock_balances SET held=held-?,version=version+1 "
     +"WHERE item_id=? AND lot_code=? AND bin_code=? AND version=?",qty,item,lot,bin,num(bal.getFirst().get("version")))!=1)
     throw new WorkflowViolation("stale_stock_balance");
    // The inspection passed, but a recall of the batch is open: the recall holds it from now on, until the recall is closed.
    StockControlService.keepHeldByRecall(jdbc,a,item,lot,bin,qty);
   }else{
    if(jdbc.update("UPDATE medicuria_operations.stock_balances SET on_hand=on_hand-?,held=held-?,version=version+1 "
     +"WHERE item_id=? AND lot_code=? AND bin_code=? AND version=?",qty,qty,item,lot,bin,num(bal.getFirst().get("version")))!=1)
     throw new WorkflowViolation("stale_stock_balance");
    jdbc.update("INSERT INTO medicuria_operations.stock_movements (movement_id,cell_id,facility_id,item_id,lot_code,bin_code,"
     +"movement,quantity,actor_id,command_id,reference_code,direction) VALUES (?,?,?,?,?,?,'RECEIVE',?,?,?,?,?)",
     UUID.randomUUID(),a.cell(),a.facility(),item,lot,bin,qty,a.actor(),
     UUID.nameUUIDFromBytes((r.commandId()+":REJECT").getBytes(StandardCharsets.UTF_8)),"INTAKE-REJECT-"+holdId,"DECREASE");
   }
   jdbc.update("UPDATE medicuria_operations.stock_intake_holds SET state=?,released_by=?,released_at=clock_timestamp(),"
    +"decision_note=?,release_command_id=?,cost_counted=? WHERE hold_id=?",
    release?"RELEASED":"REJECTED",a.actor(),note,r.commandId(),release,holdId);
   audit(a,"M22",item,release?"INTAKE_RELEASED":"INTAKE_REJECTED",r.commandId(),"intake|"+holdId+"|"+release);
   if(alone)SecondPerson.audit(jdbc,a,"M22",item,"INTAKE_DECIDED_WITHOUT_SECOND_PERSON",r.commandId(),"intake|"+holdId+"|"+release);
   if(confirms)audit(a,"M22",item,"SHORT_DATED_CONFIRMED",r.commandId(),"short-dated|"+holdId);
   return intakeView(holdId);
  });
 }
 private Map<String,Object> intakeView(UUID holdId){
  return jdbc.queryForMap("SELECT h.hold_id::text AS \"holdId\",h.stock_item_id::text AS \"itemId\",h.lot_code AS lot,"
   +"h.bin_code AS bin,h.quantity,h.state,h.received_by::text AS \"receivedBy\",h.released_by::text AS \"releasedBy\","
   +"h.released_at::text AS \"releasedAt\",h.decision_note AS \"decisionNote\","+SecondPerson.own("h",SecondPerson.CHECK)+CONFIRMATION+OPEN_RECALL
   +"FROM medicuria_operations.stock_intake_holds h WHERE h.hold_id=?",holdId);
 }

 // ---------------------------------------------------------------- stock card, count plan, sign-off, freezes
 /** Per-item stock card: every movement with running balance, reference and person (append-only ledger). */
 public Map<String,Object> stockCard(OperationWorkflow.Actor a,UUID itemId,int limit){return stockCard(a,itemId,ListPage.first(limit));}
 /** The page counts the movements; everything else on the card is the same on every page. */
 public Map<String,Object> stockCard(OperationWorkflow.Actor a,UUID itemId,ListPage page){
  a.require("m22:read");
  if(itemId==null)throw new WorkflowViolation("not_found");
  return store.scoped(a,()->{
   var itemRows=jdbc.queryForList("SELECT id::text AS \"itemId\",fields->>'sku' AS sku,fields->>'title' AS title,"
    +"fields->>'unit' AS unit,status FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=? "
    +"AND module_id='M22' AND record_type='STOCK_ITEM'",a.cell(),a.facility(),itemId);
   if(itemRows.size()!=1)throw new WorkflowViolation("not_found");
   Map<String,Object> out=new LinkedHashMap<>(itemRows.getFirst());
   out.put("movements",ledger(a,page,itemId,null));
   out.put("balances",jdbc.queryForList("SELECT lot_code AS lot,bin_code AS bin,on_hand AS \"onHand\",reserved,held,"
    +"on_hand-reserved-held AS available,version FROM medicuria_operations.stock_balances "
    +"WHERE cell_id=? AND facility_id=? AND item_id=? ORDER BY lot_code,bin_code",a.cell(),a.facility(),itemId));
   // Item 360 Overview and Price tabs (round 3, 2026-12-19): this item's settings (reorder levels and profile), its batches with
   // expiry and recorded unit cost (Cost by batch) and its weighted-average cost. Facts from M22 tables only.
   var settings=jdbc.queryForList("SELECT r.reorder_point AS \"reorderPoint\",r.reorder_quantity AS \"reorderQuantity\",r.max_level AS \"maxLevel\",r.version AS \"levelVersion\","
    +"p.ven_class AS \"venClass\",p.abc_class AS \"abcClass\",p.default_store AS \"defaultStore\",p.default_bin AS \"defaultBin\","
    +"p.lead_time_days AS \"leadTimeDays\",p.safety_stock AS \"safetyStock\",p.minimum_level AS \"minimumLevel\",p.storage_condition AS \"storageCondition\","
    +"p.purchase_unit AS \"purchaseUnit\",p.issue_unit AS \"issueUnit\",p.pack_factor AS \"packFactor\","
    +"c.weighted_avg_minor AS \"weightedAvgMinor\",c.currency AS \"costCurrency\""
    +" FROM medicuria_operations.items i"
    +" LEFT JOIN medicuria_operations.stock_reorder_levels r ON r.cell_id=i.cell_id AND r.facility_id=i.facility_id AND r.item_id=i.id"
    +" LEFT JOIN medicuria_operations.stock_item_profiles p ON p.cell_id=i.cell_id AND p.facility_id=i.facility_id AND p.item_id=i.id"
    +" LEFT JOIN medicuria_operations.stock_item_costs c ON c.cell_id=i.cell_id AND c.facility_id=i.facility_id AND c.item_id=i.id"
    +" WHERE i.cell_id=? AND i.facility_id=? AND i.id=?",a.cell(),a.facility(),itemId);
   out.put("settings",settings.isEmpty()?Map.of():settings.getFirst());
   out.put("lots",jdbc.queryForList("SELECT lot_code AS lot,expiry_date::text AS \"expiryDate\",unit_cost_minor AS \"unitCostMinor\",currency"
    +" FROM medicuria_operations.stock_lots WHERE cell_id=? AND facility_id=? AND item_id=? ORDER BY expiry_date NULLS LAST,lot_code LIMIT 200",
    a.cell(),a.facility(),itemId));
   // Price tab "Pack prices ordered" (2026-12-19): the M21 order lines of this item through M21's api package, and only for a viewer
   // who holds the M21 money permission (m21:match), the same rule as the money tabs; anyone else gets no prices, never zeros.
   if(a.permissions().contains("m21:match"))
    out.put("orderPrices",org.medicuria.operations.api.ProcurementOrderPrices.forStockItem(jdbc,a.cell(),a.facility(),itemId,50));
   return out;
  });
 }
 private static final String COUNT_DAY="(max(c.requested_at) AT TIME ZONE COALESCE(NULLIF(current_setting('medicuria.zone',true),''),current_setting('TimeZone')))::date";
 /** Cycle-count due list: every item with its ABC/VEN class, last counted date, the hospital's days between two counts of its class
  *  (count_frequency_a/b/c_days; an item without a class counts as C) and whether it is due. What is due longest comes first, never counted before all. */
 public List<Map<String,Object>> countPlan(OperationWorkflow.Actor a,int limit){
  a.require("m22:read"); bounded(limit);
  return store.scoped(a,()->{
   // Cycle-count due dates from the hospital's ABC frequency settings (drawn stock office stock take).
   long freqA=FacilitySettings.number(jdbc,a.cell(),a.facility(),"M22","count_frequency_a_days");
   long freqB=FacilitySettings.number(jdbc,a.cell(),a.facility(),"M22","count_frequency_b_days");
   long freqC=FacilitySettings.number(jdbc,a.cell(),a.facility(),"M22","count_frequency_c_days");
   var rows=jdbc.queryForList(
   "SELECT i.id::text AS \"itemId\",i.fields->>'sku' AS sku,i.fields->>'title' AS title,p.ven_class AS \"venClass\","
   +"p.abc_class AS \"abcClass\",p.default_bin AS \"defaultBin\","
   +"(SELECT max(c.requested_at)::text FROM medicuria_operations.stock_counts c WHERE c.cell_id=i.cell_id "
   +" AND c.facility_id=i.facility_id AND c.item_id=i.id) AS \"lastCountedAt\","
   // The hospital's own day of that count, by the same time zone as hospital_today() (V1327).
   +"(SELECT ("+COUNT_DAY+")::text FROM medicuria_operations.stock_counts c WHERE c.cell_id=i.cell_id "
   +" AND c.facility_id=i.facility_id AND c.item_id=i.id) AS \"lastCountedOn\","
   +"EXISTS(SELECT 1 FROM medicuria_operations.stock_counts c WHERE c.cell_id=i.cell_id AND c.facility_id=i.facility_id "
   +" AND c.item_id=i.id) AS \"everCounted\","
   +"COALESCE((SELECT sum(b.on_hand-b.reserved-b.held) FROM medicuria_operations.stock_balances b "
   +" WHERE b.cell_id=i.cell_id AND b.facility_id=i.facility_id AND b.item_id=i.id),0) AS available "
   +"FROM medicuria_operations.items i LEFT JOIN medicuria_operations.stock_item_profiles p "
   +" ON p.cell_id=i.cell_id AND p.facility_id=i.facility_id AND p.item_id=i.id "
   +"WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M22' AND i.record_type='STOCK_ITEM' "
   +"ORDER BY COALESCE((SELECT "+COUNT_DAY+" FROM medicuria_operations.stock_counts c WHERE c.cell_id=i.cell_id "
   +" AND c.facility_id=i.facility_id AND c.item_id=i.id),'-infinity'::date)"
   +"+CASE p.abc_class WHEN 'A' THEN ?::int WHEN 'B' THEN ?::int ELSE ?::int END,p.ven_class NULLS LAST,i.fields->>'sku' LIMIT ?",
   a.cell(),a.facility(),freqA,freqB,freqC,limit);
   java.time.LocalDate today=store.hospitalToday();
   for(var row:rows){
    long freq="A".equals(row.get("abcClass"))?freqA:"B".equals(row.get("abcClass"))?freqB:freqC;
    row.put("frequencyDays",freq);
    Object last=row.get("lastCountedOn");
    boolean due=true;
    if(last!=null&&last.toString().length()>=10){
     try{java.time.LocalDate lastDay=java.time.LocalDate.parse(last.toString().substring(0,10));
      due=!today.isBefore(lastDay.plusDays(freq));}catch(RuntimeException ignored){due=true;}
    }
    row.put("due",due);
   }
   return rows;
  });
 }
 /** Signed count report: a second person approves a count and stock is adjusted; the counter signs only where the hospital allows it (stock_count_needs_second_person = 0). */
 public Map<String,Object> signCount(OperationWorkflow.Actor a,UUID countId,UUID commandId){return signCount(a,countId,null,null,commandId);}
 /**
  * "Approve and adjust" (V900 keeps the reason with the signature). A person other than the counter approves: a count still waiting is
  * reviewed by the same signature, and its difference changes the stock through one approved COUNT_VARIANCE adjustment and its ledger row, in
  * this transaction. A difference that already has its adjustment is left to that adjustment. Asking for a recount stays the review step
  * (stock-counts/{countId}/review with accept=false).
  */
 public Map<String,Object> signCount(OperationWorkflow.Actor who,UUID countId,String reasonCode,String reason,UUID commandId){
  // Who may decide is the hospital's pick of jobs (M22 stock_decision_approvers), no longer the one right m22:adjust.
  var a = StockApprovers.decider(store, jdbc, who, StockApprovers.DECISION);
  String rc=reasonCode==null||reasonCode.isBlank()?null:reasonCode.strip();
  if(rc!=null&&!rc.matches("[A-Z0-9_]{1,40}"))throw new WorkflowViolation("invalid_count_signoff");
  String rs=reason==null||reason.isBlank()?null:reason.strip();
  if(rs!=null&&(rs.length()>2000||rs.chars().anyMatch(ch->ch<32&&ch!='\n')))throw new WorkflowViolation("invalid_count_signoff");
  if(countId==null||commandId==null)throw new WorkflowViolation("invalid_count_signoff");
  return store.scoped(a,()->{
   var rows=jdbc.queryForList("SELECT state,requested_by,signed_by,requested_at,item_id,lot_code,bin_code,expected_on_hand,counted_on_hand FROM medicuria_operations.stock_counts "
    +"WHERE count_id=? FOR UPDATE",countId);
   if(rows.size()!=1)throw new WorkflowViolation("not_found");
   var c=rows.getFirst();
   if(c.get("signed_by")!=null){
    if(a.actor().equals(c.get("signed_by")))return countSignView(countId);
    throw new WorkflowViolation("count_already_signed");
   }
   if("REJECTED".equals(c.get("state")))throw new WorkflowViolation("count_already_reviewed");
   // The hospital's own reasons decide once it has saved a list; until then the page offers the drawn ones, and "no difference" always stands.
   if(rc!=null&&!"NO_DIFFERENCE".equals(rc)&&FacilitySettings.stored(jdbc,a.cell(),a.facility(),"M22","adjustment_reasons")!=null)
    FacilitySettings.requireCode(jdbc,a.cell(),a.facility(),"M22","adjustment_reasons",rc,"adjustment_reason_required");
   boolean alone=a.actor().equals(c.get("requested_by"));
   if(alone&&!SecondPerson.oneMay(jdbc,a,"M22",SecondPerson.COUNT))throw new WorkflowViolation("maker_checker_denied");
   if("PENDING".equals(c.get("state")))
    jdbc.update("UPDATE medicuria_operations.stock_counts SET state='REVIEWED',reviewed_by=?,reviewed_at=clock_timestamp(),"
     +"signed_by=?,signed_at=clock_timestamp(),sign_reason_code=?,sign_reason=? WHERE count_id=?",a.actor(),a.actor(),rc,rs,countId);
   else jdbc.update("UPDATE medicuria_operations.stock_counts SET signed_by=?,signed_at=clock_timestamp(),sign_reason_code=?,sign_reason=? WHERE count_id=?",
    a.actor(),rc,rs,countId);
   applyCountDifference(a,countId,c,rs==null?rc:rs,commandId);
   audit(a,"M22",null,"COUNT_SIGNED",commandId,"count-sign|"+countId);
   if(alone)SecondPerson.audit(jdbc,a,"M22",(UUID)c.get("item_id"),"COUNT_SIGNED_WITHOUT_SECOND_PERSON",commandId,"count-sign|"+countId);
   return countSignView(countId);
  });
 }
 /** Posts the difference of an approved count: the counter is the maker of the adjustment, the signer its checker. */
 private void applyCountDifference(OperationWorkflow.Actor a,UUID countId,Map<String,Object> c,String why,UUID commandId){
  long variance=num(c.get("counted_on_hand"))-num(c.get("expected_on_hand"));
  if(variance==0)return;
  Long already=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_adjustments WHERE count_id=?",Long.class,countId);
  if(already!=null&&already>0)return;
  UUID item=(UUID)c.get("item_id");String lot=(String)c.get("lot_code"),bin=(String)c.get("bin_code");
  var bal=jdbc.queryForList("SELECT on_hand,reserved,held,version FROM medicuria_operations.stock_balances "
   +"WHERE item_id=? AND lot_code=? AND bin_code=? FOR UPDATE",item,lot,bin);
  if(bal.size()!=1)throw new WorkflowViolation("stock_balance_not_found");
  // Ordinary receipts and issues since the count do not change its difference. Another correction of the same batch and bin may be the
  // same difference counted twice, so a recount is asked for.
  Long corrected=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_adjustments WHERE item_id=? AND lot_code=? AND bin_code=?"
   +" AND state='APPROVED' AND reviewed_at>?",Long.class,item,lot,bin,c.get("requested_at"));
  long next=num(bal.getFirst().get("on_hand"))+variance;
  if((corrected!=null&&corrected>0)||next<num(bal.getFirst().get("reserved"))+num(bal.getFirst().get("held")))
   throw new WorkflowViolation("stock_changed_since_count");
  UUID adj=UUID.randomUUID();
  String direction=variance>0?"INCREASE":"DECREASE";
  String narrative="Count difference approved"+(why==null?"":": "+why.replace('\n',' '));
  // The counter asked for this by counting; the command is the approval's, so a repeated approval cannot post it twice.
  jdbc.update("INSERT INTO medicuria_operations.stock_adjustments (adjustment_id,cell_id,facility_id,item_id,lot_code,bin_code,"
   +"direction,quantity,reason_code,narrative,count_id,stock_version,requested_by,command_id) VALUES (?,?,?,?,?,?,?,?,'COUNT_VARIANCE',?,?,?,?,?)",
   adj,a.cell(),a.facility(),item,lot,bin,direction,Math.abs(variance),narrative.length()>500?narrative.substring(0,500):narrative,countId,
   num(bal.getFirst().get("version")),c.get("requested_by"),commandId);
  jdbc.update("UPDATE medicuria_operations.stock_balances SET on_hand=?,version=version+1 WHERE item_id=? AND lot_code=? AND bin_code=?",next,item,lot,bin);
  if(variance>0)StockControlService.keepHeldByRecall(jdbc,a,item,lot,bin,variance);
  jdbc.update("INSERT INTO medicuria_operations.stock_movements (movement_id,cell_id,facility_id,item_id,lot_code,bin_code,"
   +"movement,quantity,actor_id,command_id,reference_code,adjustment_id,direction) VALUES (?,?,?,?,?,?,'ADJUST',?,?,?,?,?,?)",
   UUID.randomUUID(),a.cell(),a.facility(),item,lot,bin,Math.abs(variance),a.actor(),commandId,"ADJ-"+adj,adj,direction);
  jdbc.update("UPDATE medicuria_operations.stock_adjustments SET state='APPROVED',reviewed_by=?,reviewed_at=clock_timestamp() WHERE adjustment_id=?",a.actor(),adj);
  audit(a,"M22",item,"STOCK_ADJUSTMENT_APPROVED",adj,"count-adjust|"+countId+"|"+adj+"|"+direction+"|"+Math.abs(variance));
 }
 private Map<String,Object> countSignView(UUID countId){
  return jdbc.queryForMap("SELECT count_id::text AS \"countId\","+SecondPerson.own("stock_counts",SecondPerson.COUNT)+"state,expected_on_hand AS \"expectedOnHand\","
   +"counted_on_hand AS \"countedOnHand\",requested_by::text AS \"requestedBy\",reviewed_by::text AS \"reviewedBy\","
   +"signed_by::text AS \"signedBy\",signed_at::text AS \"signedAt\" FROM medicuria_operations.stock_counts WHERE count_id=?",countId);
 }
 public record FreezeRequest(String reason,UUID commandId){}
 /** Starts the count freeze: dispatch and GRN stock creation in the owned paths refuse while it is open. */
 public Map<String,Object> startFreeze(OperationWorkflow.Actor a,FreezeRequest r){
  a.require("m22:count");
  if(r==null||r.commandId()==null)throw new WorkflowViolation("invalid_count_freeze");
  String reason=text(r.reason(),500);
  if(reason.length()<5)throw new WorkflowViolation("invalid_count_freeze");
  try{return startFreezeOnce(a,reason,r.commandId());}
  catch(DataIntegrityViolationException e){throw new WorkflowViolation("count_freeze_already_active");}
 }
 private Map<String,Object> startFreezeOnce(OperationWorkflow.Actor a,String reason,UUID command){
  return store.scoped(a,()->{
   var prev=jdbc.queryForList("SELECT freeze_id FROM medicuria_operations.stock_count_freezes "
    +"WHERE started_by=? AND command_id=?",a.actor(),command);
   if(!prev.isEmpty())return freezeView((UUID)prev.getFirst().get("freeze_id"));
   var active=jdbc.queryForList("SELECT freeze_id FROM medicuria_operations.stock_count_freezes "
    +"WHERE cell_id=? AND facility_id=? AND ended_at IS NULL",a.cell(),a.facility());
   if(!active.isEmpty())throw new WorkflowViolation("count_freeze_already_active");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.stock_count_freezes (freeze_id,cell_id,facility_id,reason,started_by,command_id) "
    +"VALUES (?,?,?,?,?,?)",id,a.cell(),a.facility(),reason,a.actor(),command);
   audit(a,"M22",null,"COUNT_FREEZE_STARTED",command,"freeze|"+id);
   return freezeView(id);
  });
 }
 public Map<String,Object> endFreeze(OperationWorkflow.Actor a,UUID freezeId,UUID commandId){
  a.require("m22:count");
  if(freezeId==null||commandId==null)throw new WorkflowViolation("invalid_count_freeze");
  return store.scoped(a,()->{
   var rows=jdbc.queryForList("SELECT started_by,ended_by FROM medicuria_operations.stock_count_freezes "
    +"WHERE freeze_id=? FOR UPDATE",freezeId);
   if(rows.size()!=1)throw new WorkflowViolation("not_found");
   if(rows.getFirst().get("ended_by")!=null){
    if(a.actor().equals(rows.getFirst().get("ended_by")))return freezeView(freezeId);
    throw new WorkflowViolation("count_freeze_already_ended");
   }
   boolean alone=a.actor().equals(rows.getFirst().get("started_by"));
   if(alone&&!SecondPerson.oneMay(jdbc,a,"M22",SecondPerson.HOLD))throw new WorkflowViolation("maker_checker_denied");
   jdbc.update("UPDATE medicuria_operations.stock_count_freezes SET ended_by=?,ended_at=clock_timestamp() WHERE freeze_id=?",
    a.actor(),freezeId);
   audit(a,"M22",null,"COUNT_FREEZE_ENDED",commandId,"freeze-end|"+freezeId);
   if(alone)SecondPerson.audit(jdbc,a,"M22",null,"COUNT_FREEZE_ENDED_WITHOUT_SECOND_PERSON",commandId,"freeze-end|"+freezeId);
   return freezeView(freezeId);
  });
 }
 private Map<String,Object> freezeView(UUID id){
  return jdbc.queryForMap("SELECT freeze_id::text AS \"freezeId\","+SecondPerson.own("stock_count_freezes",SecondPerson.HOLD)+"reason,started_by::text AS \"startedBy\","
   +"started_at::text AS \"startedAt\",ended_by::text AS \"endedBy\",ended_at::text AS \"endedAt\" "
   +"FROM medicuria_operations.stock_count_freezes WHERE freeze_id=?",id);
 }
 public List<Map<String,Object>> freezes(OperationWorkflow.Actor a,int limit){
  a.require("m22:read"); bounded(limit);
  return store.scoped(a,()->jdbc.queryForList(
   "SELECT freeze_id::text AS \"freezeId\","+SecondPerson.own("stock_count_freezes",SecondPerson.HOLD)+"reason,started_by::text AS \"startedBy\",started_at::text AS \"startedAt\","
   +"ended_by::text AS \"endedBy\",ended_at::text AS \"endedAt\" FROM medicuria_operations.stock_count_freezes "
   +"WHERE cell_id=? AND facility_id=? ORDER BY started_at DESC LIMIT ?",a.cell(),a.facility(),limit));
 }

 // ---------------------------------------------------------------- use-first flag, KPIs, period export, excursions, prints
 public record UseFirstRequest(UUID commandId){}
 /** Flags one lot "use first" (expiry action); FEFO consumers read the flag. Set-once per command replay. */
 public Map<String,Object> setUseFirst(OperationWorkflow.Actor a,UUID itemId,String lot,UseFirstRequest r){
  a.require("m22:receive");
  if(itemId==null||r==null||r.commandId()==null)throw new WorkflowViolation("invalid_lot");
  String lotCode=code(lot);
  return store.scoped(a,()->{
   var rows=jdbc.queryForList("SELECT use_first FROM medicuria_operations.stock_lots WHERE item_id=? AND lot_code=? FOR UPDATE",
    itemId,lotCode);
   if(rows.size()!=1)throw new WorkflowViolation("not_found");
   jdbc.update("UPDATE medicuria_operations.stock_lots SET use_first=true WHERE item_id=? AND lot_code=?",itemId,lotCode);
   audit(a,"M22",itemId,"LOT_USE_FIRST",r.commandId(),"use-first|"+itemId+"|"+lotCode);
   return jdbc.queryForMap("SELECT item_id::text AS \"itemId\",lot_code AS lot,use_first AS \"useFirst\" "
    +"FROM medicuria_operations.stock_lots WHERE item_id=? AND lot_code=?",itemId,lotCode);
  });
 }
 /** Honest KPIs from recorded rows only. Order fill = supplier accepted of received (no due dates are
  *  recorded, so on-time and historical stock-out days stay null with the reason named). */
 public Map<String,Object> kpis(OperationWorkflow.Actor a){
  a.require("m22:read");
  return store.scoped(a,()->{
   Map<String,Object> out=new LinkedHashMap<>();
   var counts=jdbc.queryForMap("SELECT count(*) AS total,count(*) FILTER(WHERE counted_on_hand=expected_on_hand) AS exact "
    +"FROM medicuria_operations.stock_counts WHERE cell_id=? AND facility_id=?",a.cell(),a.facility());
   long total=num(counts.get("total")),exact=num(counts.get("exact"));
   out.put("countAccuracyPercent",total==0?null:Math.round(exact*10000.0/total)/100.0);
   out.put("countsTotal",total);
   var fill=jdbc.queryForMap("SELECT COALESCE(sum(l.quantity_received),0) AS received,COALESCE(sum(l.quantity_accepted),0) AS accepted "
    +"FROM medicuria_operations.procurement_receipt_lines l WHERE l.cell_id=? AND l.facility_id=?",a.cell(),a.facility());
   long received=num(fill.get("received")),acceptedQty=num(fill.get("accepted"));
   out.put("orderFillPercent",received==0?null:Math.round(acceptedQty*10000.0/received)/100.0);
   var expiry=jdbc.queryForMap("SELECT COALESCE((SELECT sum(quantity) FROM medicuria_operations.stock_adjustments "
    +"WHERE cell_id=? AND facility_id=? AND reason_code='EXPIRED_WRITE_OFF' AND state='APPROVED'),0) AS written,"
    +"COALESCE((SELECT sum(quantity) FROM medicuria_operations.stock_movements WHERE cell_id=? AND facility_id=? "
    +"AND movement='RECEIVE' AND direction='INCREASE'),0) AS receivedQty",a.cell(),a.facility(),a.cell(),a.facility());
   long written=num(expiry.get("written")),receivedQty=num(expiry.get("receivedQty"));
   out.put("expiryLossPercentByQuantity",receivedQty==0?null:Math.round(written*10000.0/receivedQty)/100.0);
   out.put("expiredWrittenOffQuantity",written);
   out.put("stockOutDaysVital",null);
   out.put("stockOutDaysBasis","NOT_RECORDED_HISTORICALLY");
   out.put("leadTimeBasis","NO_DUE_DATES_RECORDED");
   // Stock value at weighted-average cost (stock_item_costs, V524): on-hand x cost, per category (stockClass, else category).
   // Items out of stock now, and the vital ones by name: counted over every item in use, not over one page of the list.
   String left="WITH s AS(SELECT i.id,COALESCE(NULLIF(i.fields->>'title',''),i.fields->>'sku') AS title,p.ven_class AS ven,"
    +"COALESCE((SELECT sum(b.on_hand-b.reserved-b.held) FROM medicuria_operations.stock_balances b"+LOT
    +" WHERE b.cell_id=i.cell_id AND b.facility_id=i.facility_id AND b.item_id=i.id AND "+IN_DATE+"),0) AS available"
    +" FROM medicuria_operations.items i LEFT JOIN medicuria_operations.stock_item_profiles p"
    +" ON p.cell_id=i.cell_id AND p.facility_id=i.facility_id AND p.item_id=i.id"
    +" WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M22' AND i.record_type='STOCK_ITEM' AND NOT EXISTS("
    +"SELECT 1 FROM medicuria_operations.stock_retirements z WHERE z.cell_id=i.cell_id AND z.facility_id=i.facility_id AND z.item_id=i.id AND z.restored_at IS NULL)) ";
   var outNow=jdbc.queryForMap(left+"SELECT count(*) AS items,count(*) FILTER(WHERE available<=0) AS out FROM s",a.cell(),a.facility());
   out.put("itemsInUse",num(outNow.get("items")));
   out.put("outOfStockItems",num(outNow.get("out")));
   out.put("vitalOut",jdbc.queryForList(left+"SELECT id::text AS \"itemId\",title FROM s WHERE available<=0 AND ven='V' ORDER BY title,id",a.cell(),a.facility()));
   // One line for each batch on hand, valued as in the report tab "Stock": the cost of the batch, else the average.
   String onHand="SELECT i.id,COALESCE(NULLIF(i.fields->>'stockClass',''),NULLIF(i.fields->>'category',''),'UNCATEGORISED') AS category,"
    +"trim(c.currency) AS currency,CASE WHEN c.currency IS NOT NULL THEN b.on_hand*"+StockOfficeReadsService.COST+" END AS worth"
    +" FROM medicuria_operations.stock_balances b JOIN medicuria_operations.items i ON i.cell_id=b.cell_id AND i.facility_id=b.facility_id AND i.id=b.item_id"+StockOfficeReadsService.LOT_COST_JOINS
    +" WHERE b.cell_id=? AND b.facility_id=? AND b.on_hand>0 AND i.module_id='M22' AND i.record_type='STOCK_ITEM'";
   var val=jdbc.queryForMap("WITH s AS("+onHand+") SELECT round(sum(worth)) AS total,"
    +"count(DISTINCT id) FILTER(WHERE worth IS NULL) AS uncosted,count(DISTINCT currency) FILTER(WHERE worth IS NOT NULL) AS currencies,"
    +"min(currency) FILTER(WHERE worth IS NOT NULL) AS currency FROM s",a.cell(),a.facility());
   out.put("stockValueMinor",val.get("total")==null?null:num(val.get("total")));
   out.put("stockValueCurrency",num(val.get("currencies"))==1?val.get("currency"):null);
   out.put("stockValueUncostedItems",num(val.get("uncosted")));
   // Goods on their way between two places are in neither, and still the hospital's: shown beside the value on hand, never lost from sight.
   var moving=jdbc.queryForMap("SELECT count(*) AS n,round(sum(b.quantity*"+StockOfficeReadsService.COST+") FILTER(WHERE c.currency IS NOT NULL)) AS total FROM medicuria_operations.stock_transfers b"
    +StockOfficeReadsService.LOT_COST_JOINS+" WHERE b.cell_id=? AND b.facility_id=? AND b.state='IN_TRANSIT'",a.cell(),a.facility());
   out.put("inTransitTransfers",num(moving.get("n")));
   out.put("stockValueInTransitMinor",moving.get("total")==null?null:num(moving.get("total")));
   out.put("stockValueByCategory",jdbc.queryForList("WITH s AS("+onHand+") SELECT category,round(sum(worth)) AS \"valueMinor\" FROM s"
    +" WHERE worth IS NOT NULL GROUP BY category ORDER BY 2 DESC,1",a.cell(),a.facility()));
   return out;
  });
 }
 /** Period-close journal export data: every movement of the month with its unit cost, for finance to
  *  post outside. No posting happens here; finance stays NOT_CONNECTED. */
 public List<Map<String,Object>> periodExport(OperationWorkflow.Actor a,String monthValue){
  a.require("m22:read");
  java.time.LocalDate month=date(monthValue).withDayOfMonth(1);
  java.sql.Date from=java.sql.Date.valueOf(month),to=java.sql.Date.valueOf(month.plusMonths(1));
  return store.scoped(a,()->jdbc.queryForList(
   "SELECT m.occurred_at::text AS \"occurredAt\",i.fields->>'sku' AS sku,i.fields->>'title' AS title,m.lot_code AS lot,"
   +"m.bin_code AS bin,m.movement,m.direction,m.quantity,m.unit_cost_minor AS \"unitCostMinor\","
   +"round(m.quantity*COALESCE(m.unit_cost_minor,0))::text AS \"lineValueMinor\",m.cost_centre AS \"costCentre\","
   +"m.reference_code AS \"referenceCode\",m.actor_id::text AS actor "
   +"FROM medicuria_operations.stock_movements m JOIN medicuria_operations.items i "
   +" ON i.cell_id=m.cell_id AND i.facility_id=m.facility_id AND i.id=m.item_id "
   +"WHERE m.cell_id=? AND m.facility_id=? AND m.occurred_at>=? AND m.occurred_at<? "
   +"ORDER BY m.occurred_at,m.movement_id LIMIT 5000",a.cell(),a.facility(),from,to));
 }
 public record ExcursionRequest(String lot,String reason,UUID commandId){}
 /** Cold-chain excursion: holds every available unit of the lot like a recall (kind=EXCURSION) until the
  *  pharmacist records a decision and the hold is closed, by another person unless M22 stock_excursion_needs_second_person is 0. */
 public Map<String,Object> startExcursion(OperationWorkflow.Actor a,ExcursionRequest r){
  requireHold(a);
  if(r==null||r.commandId()==null)throw new WorkflowViolation("invalid_excursion");
  String lot=code(r.lot()),reason=text(r.reason(),500);
  try{return excursionOnce(a,lot,reason,r.commandId());}
  catch(DataIntegrityViolationException e){throw new WorkflowViolation("concurrent_conflict");}
 }
 private Map<String,Object> excursionOnce(OperationWorkflow.Actor a,String lot,String reason,UUID command){
  return store.scoped(a,()->{
   var prev=jdbc.queryForList("SELECT recall_id FROM medicuria_operations.stock_recalls WHERE started_by=? AND command_id=?",
    a.actor(),command);
   if(!prev.isEmpty())return recallView((UUID)prev.getFirst().get("recall_id"));
   var stillOpen=jdbc.queryForList("SELECT recall_id FROM medicuria_operations.stock_recalls WHERE lot_code=? AND status='OPEN'",lot);
   if(!stillOpen.isEmpty())throw new WorkflowViolation("recall_already_open");
   var bals=jdbc.queryForList("SELECT item_id,bin_code,on_hand,reserved,held,version FROM medicuria_operations.stock_balances "
    +"WHERE cell_id=? AND facility_id=? AND lot_code=? ORDER BY item_id,bin_code FOR UPDATE",a.cell(),a.facility(),lot);
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.stock_recalls (recall_id,cell_id,facility_id,lot_code,reason,kind,started_by,command_id)"
    +" VALUES (?,?,?,?,?,'EXCURSION',?,?)",id,a.cell(),a.facility(),lot,reason,a.actor(),command);
   long total=0;
   for(var b:bals){
    long avail=num(b.get("on_hand"))-num(b.get("reserved"))-num(b.get("held"));
    if(avail<=0)continue;
    jdbc.update("UPDATE medicuria_operations.stock_balances SET held=held+?,version=version+1 "
     +"WHERE item_id=? AND lot_code=? AND bin_code=? AND version=?",avail,b.get("item_id"),lot,b.get("bin_code"),num(b.get("version")));
    jdbc.update("INSERT INTO medicuria_operations.stock_recall_holds (recall_id,cell_id,facility_id,item_id,lot_code,bin_code,quantity)"
     +" VALUES (?,?,?,?,?,?,?)",id,a.cell(),a.facility(),b.get("item_id"),lot,b.get("bin_code"),avail);
    total+=avail;
   }
   jdbc.update("UPDATE medicuria_operations.stock_recalls SET held_quantity=? WHERE recall_id=?",total,id);
   audit(a,"M22",null,"EXCURSION_QUARANTINED",command,"excursion|"+id+"|"+lot);
   return recallView(id);
  });
 }
 public record ExcursionDecisionRequest(String decision,UUID commandId){}
 /** The pharmacist's recorded decision on an excursion hold; the hold is released by closing the recall. */
 public Map<String,Object> decideExcursion(OperationWorkflow.Actor who,UUID recallId,ExcursionDecisionRequest r){
  // Who may decide is the hospital's pick of jobs (M22 stock_decision_approvers), no longer the one right m22:adjust.
  var a = StockApprovers.decider(store, jdbc, who, StockApprovers.DECISION);
  if(recallId==null||r==null||r.commandId()==null)throw new WorkflowViolation("invalid_excursion");
  String decision=text(r.decision(),500);
  return store.scoped(a,()->{
   var rows=jdbc.queryForList("SELECT status,kind,started_by,pharmacist_decided_by FROM medicuria_operations.stock_recalls "
    +"WHERE recall_id=? FOR UPDATE",recallId);
   if(rows.size()!=1)throw new WorkflowViolation("not_found");
   var row=rows.getFirst();
   if(!"EXCURSION".equals(row.get("kind")))throw new WorkflowViolation("not_an_excursion");
   if(!"OPEN".equals(row.get("status")))throw new WorkflowViolation("recall_already_closed");
   boolean alone=a.actor().equals(row.get("started_by"));
   if(alone&&!SecondPerson.oneMay(jdbc,a,"M22",SecondPerson.EXCURSION))throw new WorkflowViolation("maker_checker_denied");
   jdbc.update("UPDATE medicuria_operations.stock_recalls SET pharmacist_decision=?,pharmacist_decided_by=?,"
    +"pharmacist_decided_at=clock_timestamp() WHERE recall_id=?",decision,a.actor(),recallId);
   audit(a,"M22",null,"EXCURSION_DECIDED",r.commandId(),"excursion-decision|"+recallId);
   if(alone)SecondPerson.audit(jdbc,a,"M22",null,"EXCURSION_DECIDED_WITHOUT_SECOND_PERSON",r.commandId(),"excursion-decision|"+recallId);
   return recallView(recallId);
  });
 }
 /** Printable data models for the drawn stock documents (checklist 68), rendered on the web letterhead.
  *  Template approval is a hospital decision: releaseStatus stays NOT_APPROVED_FOR_RELEASE for all. */
 public Map<String,Object> printDocument(OperationWorkflow.Actor a,String kind,String key){
  a.require("m22:read");
  if(kind==null||!Set.of("STOCK_CARD","TEMPERATURE_LOG","RECALL_NOTICE","TRANSFER_NOTE","RETURN_NOTE",
   "ADJUSTMENT","DISPOSAL_CERTIFICATE").contains(kind))throw new WorkflowViolation("unknown_document");
  String k=code(key);
  return store.scoped(a,()->{
   Map<String,Object> doc=new LinkedHashMap<>();
   doc.put("kind",kind);doc.put("key",k);
   doc.put("templateStatus","BLANK_SPECIMEN_UNAPPROVED");
   doc.put("releaseStatus","NOT_APPROVED_FOR_RELEASE");
   doc.put("validAsOriginal",false);
   switch(kind){
    case "STOCK_CARD"->{
     UUID itemId;
     try{itemId=UUID.fromString(k);}catch(RuntimeException e){throw new WorkflowViolation("invalid_reference");}
     doc.put("card",stockCard(a,itemId,200));
    }
    case "TEMPERATURE_LOG"->doc.put("readings",temperatures(a,200));
    case "RECALL_NOTICE"->{
     UUID id;
     try{id=UUID.fromString(k);}catch(RuntimeException e){throw new WorkflowViolation("invalid_reference");}
     doc.put("recall",recallView(id));
    }
    case "TRANSFER_NOTE"->doc.put("lines",jdbc.queryForList(
     "SELECT t.transfer_id::text AS \"transferId\",COALESCE(NULLIF(i.fields->>'stockClass',''),'GENERAL_SUPPLIES') AS \"stockClass\",i.fields->>'sku' AS sku,i.fields->>'title' AS title,t.lot_code AS lot,"
     +"t.from_bin AS \"fromBin\",t.to_bin AS \"toBin\",t.quantity,t.reference_code AS \"referenceCode\",t.state,"
     +"t.transferred_at::text AS \"transferredAt\",t.dispatched_by::text AS \"dispatchedBy\",t.received_by::text AS \"receivedBy\" "
     +"FROM medicuria_operations.stock_transfers t JOIN medicuria_operations.items i "
     +" ON i.cell_id=t.cell_id AND i.facility_id=t.facility_id AND i.id=t.item_id "
     +"WHERE t.cell_id=? AND t.facility_id=? AND (t.transfer_id::text=? OR t.reference_code=?) ORDER BY t.transferred_at",
     a.cell(),a.facility(),k,k));
    case "RETURN_NOTE"->doc.put("lines",jdbc.queryForList(
     "SELECT m.movement_id::text AS \"movementId\",i.fields->>'sku' AS sku,i.fields->>'title' AS title,m.lot_code AS lot,"
     +"m.bin_code AS bin,m.quantity,m.reference_code AS \"referenceCode\",c.unit_ref AS \"unitRef\","
     +"c.condition_code AS \"conditionCode\",h.state AS disposition,m.occurred_at::text AS \"occurredAt\" "
     +"FROM medicuria_operations.stock_movements m JOIN medicuria_operations.items i "
     +" ON i.cell_id=m.cell_id AND i.facility_id=m.facility_id AND i.id=m.item_id "
     +"LEFT JOIN medicuria_operations.stock_custody_records c ON c.movement_id=m.movement_id "
     +"LEFT JOIN medicuria_operations.stock_return_holds h ON h.movement_id=m.movement_id "
     +"WHERE m.cell_id=? AND m.facility_id=? AND m.movement IN ('RETURN','RETURN_RESTOCKED','RETURN_DISPOSED','RETURN_TO_SUPPLIER') "
     +"AND (m.reference_code=? OR m.movement_id::text=?) ORDER BY m.occurred_at",
     a.cell(),a.facility(),k,k));
    case "ADJUSTMENT"->{
     UUID id;
     try{id=UUID.fromString(k);}catch(RuntimeException e){throw new WorkflowViolation("invalid_reference");}
     doc.put("adjustment",jdbc.queryForList(
      "SELECT adj.adjustment_id::text AS \"adjustmentId\",i.fields->>'sku' AS sku,i.fields->>'title' AS title,"
      +"adj.lot_code AS lot,adj.bin_code AS bin,adj.direction,adj.quantity,adj.reason_code AS \"reasonCode\","
      +"adj.narrative,adj.state,adj.requested_by::text AS \"requestedBy\",adj.reviewed_by::text AS \"reviewedBy\","
      +"adj.requested_at::text AS \"requestedAt\" FROM medicuria_operations.stock_adjustments adj "
      +"JOIN medicuria_operations.items i ON i.cell_id=adj.cell_id AND i.facility_id=adj.facility_id AND i.id=adj.item_id "
      +"WHERE adj.cell_id=? AND adj.facility_id=? AND adj.adjustment_id=?",a.cell(),a.facility(),id));
    }
    case "DISPOSAL_CERTIFICATE"->doc.put("disposals",jdbc.queryForList(
     "SELECT d.disposal_id::text AS \"disposalId\",i.fields->>'sku' AS sku,i.fields->>'title' AS title,d.lot_code AS lot,"
     +"d.bin_code AS bin,d.quantity,d.reason,d.method,d.status,d.certificate_ref AS \"certificateRef\","
     +"d.requested_by::text AS \"requestedBy\",d.approved_by::text AS \"approvedBy\",d.completed_by::text AS \"completedBy\","
     // The witness named on the record of the destruction (stock_office_forms, V900).
     +"(SELECT f.witness_id::text FROM medicuria_operations.stock_office_forms f WHERE f.cell_id=d.cell_id AND f.facility_id=d.facility_id "
     +"AND f.form_kind='DESTRUCTION' AND f.subject_id=d.disposal_id ORDER BY f.recorded_at DESC LIMIT 1) AS \"witnessId\","
     +"d.created_at::text AS \"createdAt\" FROM medicuria_operations.stock_disposals d "
     +"JOIN medicuria_operations.items i ON i.cell_id=d.cell_id AND i.facility_id=d.facility_id AND i.id=d.item_id "
     +"WHERE d.cell_id=? AND d.facility_id=? AND (d.disposal_id::text=? OR d.certificate_ref=?) ORDER BY d.created_at",
     a.cell(),a.facility(),k,k));
    default->throw new WorkflowViolation("unknown_document");
   }
   doc.put("contentDigest",sha(doc.toString()));
   return doc;
  });
 }
}
