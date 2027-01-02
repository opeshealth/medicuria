package org.medicuria.operations;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * Taking a stock item, a store or a bin out of use and bringing it back (V1316; drawn "Deactivate" and "Reactivate" on the item page).
 * Retiring is a dated decision with its reason, never a deletion: the item, its lots, prices and documents stay readable.
 *
 * The database refuses to order, request or receive a retired item and to receive or transfer stock into a retired store or bin
 * (triggers m22_retired_guard). What is left on the shelf stays visible and is used up, transferred, returned or written off through the
 * existing steps. Before the decision the screen shows what remains and which requests and orders are still open (position).
 *
 * Runs in OperationsStore.scoped() (FORCE RLS, cell and facility from the verified grant); audit and outbox in the same transaction; a
 * repeated commandId returns the first result.
 */
@Service
public final class StockLifecycleService {
 private static final JsonMapper JSON = JsonMapper.builder().build();
 private static final String S = "medicuria_operations.";
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 public StockLifecycleService(OperationsStore store, JdbcTemplate jdbc) {
  this.store = Objects.requireNonNull(store); this.jdbc = Objects.requireNonNull(jdbc);
 }

 /** confirmOpenWork: the person saw that stock, requests or orders remain and retires the item, store or bin all the same. */
 public record RetireRequest(String reason, Boolean confirmOpenWork, UUID commandId) {}
 public record RestoreRequest(String reason, UUID commandId) {}

 /** What is acted on: an item by its id, a store by the id of its "Add store" form, a bin by its code in capitals. */
 private record Subject(String kind, UUID item, String ref) {
  String key() { return item != null ? item.toString() : ref; }
 }
 /** Finds the item, store or bin named, in this facility only. A bin exists when stock was ever kept in it or a form created it. */
 private Subject subject(OperationWorkflow.Actor a, String kind, String ref) {
  if (ref == null || ref.isBlank()) throw new WorkflowViolation("invalid_reference");
  switch (kind == null ? "" : kind) {
   case "ITEM", "STORE" -> {
    UUID id;
    try { id = UUID.fromString(ref.strip()); } catch (IllegalArgumentException e) { throw new WorkflowViolation("invalid_reference"); }
    boolean item = "ITEM".equals(kind);
    Long n = jdbc.queryForObject(item
      ? "SELECT count(*) FROM " + S + "items WHERE cell_id=? AND facility_id=? AND id=? AND module_id='M22' AND record_type='STOCK_ITEM'"
      : "SELECT count(*) FROM " + S + "stock_office_forms WHERE cell_id=? AND facility_id=? AND form_id=? AND form_kind='STORE'",
      Long.class, a.cell(), a.facility(), id);
    if (n == null || n != 1) throw new WorkflowViolation("not_found");
    return item ? new Subject(kind, id, null) : new Subject(kind, null, id.toString());
   }
   case "BIN" -> {
    String bin = StockOfficeService.code(ref.strip()).toUpperCase(Locale.ROOT);
    Long n = jdbc.queryForObject("SELECT (SELECT count(*) FROM " + S + "stock_balances WHERE cell_id=? AND facility_id=? AND upper(btrim(bin_code))=?)"
      + "+(SELECT count(*) FROM " + S + "stock_office_forms WHERE cell_id=? AND facility_id=? AND form_kind IN('BIN','STORE') AND upper(btrim(fields->>'b'))=?)",
      Long.class, a.cell(), a.facility(), bin, a.cell(), a.facility(), bin);
    if (n == null || n < 1) throw new WorkflowViolation("not_found");
    return new Subject(kind, null, bin);
   }
   default -> throw new WorkflowViolation("invalid_reference");
  }
 }
 /** Items need the right that creates and edits them; stores and bins the right that adds them. */
 private static void requireRight(OperationWorkflow.Actor a, String kind) { a.require("ITEM".equals(kind) ? "m22:reorder" : "m22:configure"); }
 private static String reason(String v) {
  if (v == null || v.strip().length() < 5) throw new WorkflowViolation("reason_required");
  return StockOfficeService.text(v, 500);
 }

 // ---------------------------------------------------------------- reads
 private static final String RETIREMENT = "SELECT r.retirement_id::text AS \"retirementId\",r.subject_kind AS kind,COALESCE(r.item_id::text,r.subject_ref) AS ref,"
   + "r.reason,r.on_hand_left AS \"onHandLeft\",r.retired_by::text AS \"retiredBy\",r.retired_at::text AS \"retiredAt\","
   + "r.restored_by::text AS \"restoredBy\",r.restored_at::text AS \"restoredAt\",r.restore_reason AS \"restoreReason\" FROM " + S + "stock_retirements r";
 private List<Map<String, Object>> history(OperationWorkflow.Actor a, Subject s) {
  return jdbc.queryForList(RETIREMENT + " WHERE r.cell_id=? AND r.facility_id=? AND r.subject_kind=? AND COALESCE(r.item_id::text,r.subject_ref)=?"
    + " ORDER BY r.retired_at DESC LIMIT 50", a.cell(), a.facility(), s.kind(), s.key());
 }
 /** Which balances belong to the subject; the alias of the balance is b. */
 private static String balances(Subject s) {
  return switch (s.kind()) {
   case "ITEM" -> "b.item_id=?::uuid";
   case "BIN" -> "upper(btrim(b.bin_code))=?";
   default -> S + "m22_store_of_bin(b.cell_id,b.facility_id,b.bin_code)=?";
  };
 }
 /** Whether it is in use, what remains by bin and lot, and which open requests, purchases and transfers still name it. */
 public Map<String, Object> position(OperationWorkflow.Actor a, String kind, String ref) {
  a.require("m22:read");
  return store.scoped(a, () -> position(a, subject(a, kind, ref)));
 }
 /**
  * Whether the item, store or bin is out of use, and what still depends on it: stock left, open requests and purchases, par levels, kits and
  * transfers on the way.
  */
 private Map<String, Object> position(OperationWorkflow.Actor a, Subject s) {
  Map<String, Object> out = new LinkedHashMap<>();
  var past = history(a, s);
  var open = past.stream().filter(r -> r.get("restoredAt") == null).findFirst().orElse(null);
  out.put("kind", s.kind()); out.put("ref", s.key()); out.put("retired", open != null); out.put("retirement", open); out.put("history", past);
  var left = jdbc.queryForList("SELECT i.id::text AS \"itemId\",i.fields->>'sku' AS sku,i.fields->>'title' AS title,i.fields->>'unit' AS unit,b.lot_code AS lot,b.bin_code AS bin,"
    + "b.on_hand AS \"onHand\",b.reserved,b.held FROM " + S + "stock_balances b JOIN " + S + "items i ON i.cell_id=b.cell_id AND i.facility_id=b.facility_id AND i.id=b.item_id"
    + " WHERE b.cell_id=? AND b.facility_id=? AND b.on_hand>0 AND " + balances(s) + " ORDER BY b.bin_code,i.fields->>'sku',b.lot_code LIMIT 200", a.cell(), a.facility(), s.key());
  out.put("remaining", left);
  // Counted over every balance, not only over the rows listed.
  out.put("onHand", jdbc.queryForObject("SELECT COALESCE(sum(b.on_hand),0) FROM " + S + "stock_balances b WHERE b.cell_id=? AND b.facility_id=? AND " + balances(s),
    Long.class, a.cell(), a.facility(), s.key()));
  List<Map<String, Object>> requests = List.of(), purchases = List.of();
  long parLevels = 0, kits = 0;
  if (s.item() != null) {
   requests = jdbc.queryForList("SELECT DISTINCT q.request_no AS \"requestNo\",q.unit_code AS \"unitCode\",q.status FROM " + S + "stock_request_lines l JOIN " + S + "stock_requests q ON q.request_id=l.request_id"
     + " WHERE q.cell_id=? AND q.facility_id=? AND l.stock_item_id=? AND q.status IN('DRAFT','HEAD_APPROVAL','SUBMITTED','APPROVED','PICKED','PART_ISSUED') ORDER BY 1 LIMIT 100",
     a.cell(), a.facility(), s.item());
   purchases = jdbc.queryForList("SELECT DISTINCT w.id::text AS \"requisitionId\",w.fields->>'title' AS title,w.status,o.purchase_ref AS \"purchaseRef\" FROM " + S + "procurement_lines pl"
     + " JOIN " + S + "items w ON w.cell_id=pl.cell_id AND w.facility_id=pl.facility_id AND w.id=pl.item_id LEFT JOIN " + S + "procurement_orders o ON o.cell_id=w.cell_id AND o.facility_id=w.facility_id AND o.item_id=w.id"
     + " WHERE pl.cell_id=? AND pl.facility_id=? AND pl.stock_item_id=? AND w.module_id='M21' AND w.record_type='REQUISITION' AND w.status IN('DRAFT','SUBMITTED','APPROVED','ORDERED')"
     + " AND NOT EXISTS(SELECT 1 FROM " + S + "procurement_office_forms f WHERE f.cell_id=w.cell_id AND f.facility_id=w.facility_id AND f.subject_id=w.id AND f.form_kind IN('ORDER_REJECTION','ORDER_CANCEL'))"
     + " ORDER BY 3,2 LIMIT 100", a.cell(), a.facility(), s.item());
   parLevels = count("SELECT count(*) FROM " + S + "stock_par_levels WHERE cell_id=? AND facility_id=? AND item_id=? AND active", a, s.item());
   kits = count("SELECT count(DISTINCT kit_id) FROM " + S + "stock_kit_lines WHERE cell_id=? AND facility_id=? AND item_id=? AND active", a, s.item());
  }
  out.put("openRequests", requests); out.put("openPurchases", purchases); out.put("parLevels", parLevels); out.put("kits", kits);
  String moving = switch (s.kind()) { case "ITEM" -> "b.item_id=?::uuid"; case "BIN" -> "? IN(upper(btrim(b.to_bin)),upper(btrim(b.from_bin)))";
   // What does not arrive goes back to the place it left (V1952), so that place stays in use too.
   default -> "? IN(" + S + "m22_store_of_bin(b.cell_id,b.facility_id,b.to_bin)," + S + "m22_store_of_bin(b.cell_id,b.facility_id,b.from_bin))"; };
  out.put("transfersOnTheWay", jdbc.queryForObject("SELECT count(*) FROM " + S + "stock_transfers b WHERE b.cell_id=? AND b.facility_id=? AND b.state='IN_TRANSIT' AND " + moving,
    Long.class, a.cell(), a.facility(), s.key()));
  return out;
 }
 private long count(String sql, OperationWorkflow.Actor a, UUID item) {
  Long n = jdbc.queryForObject(sql, Long.class, a.cell(), a.facility(), item);
  return n == null ? 0 : n;
 }
 /** Every recorded store with its bins, empty ones too, and which of them are out of use. */
 public List<Map<String, Object>> stores(OperationWorkflow.Actor a) {
  a.require("m22:read");
  return store.scoped(a, () -> jdbc.queryForList("SELECT f.form_id::text AS \"storeId\",f.fields->>'n' AS name,"
    + "COALESCE((SELECT string_agg(x.bin,', ' ORDER BY x.bin) FROM (SELECT DISTINCT upper(btrim(g.fields->>'b')) AS bin FROM " + S + "stock_office_forms g"
    + " WHERE g.cell_id=f.cell_id AND g.facility_id=f.facility_id AND g.form_kind IN('STORE','BIN') AND btrim(COALESCE(g.fields->>'b',''))<>''"
    + " AND " + S + "m22_store_of_bin(g.cell_id,g.facility_id,g.fields->>'b')=f.form_id::text) x),'') AS bins,"
    + "r.reason AS \"retiredReason\",r.retired_at::text AS \"retiredAt\",(r.retirement_id IS NOT NULL) AS retired"
    + " FROM " + S + "stock_office_forms f LEFT JOIN " + S + "stock_retirements r ON r.cell_id=f.cell_id AND r.facility_id=f.facility_id AND r.subject_kind='STORE'"
    + " AND r.subject_ref=f.form_id::text AND r.restored_at IS NULL WHERE f.cell_id=? AND f.facility_id=? AND f.form_kind='STORE' ORDER BY f.fields->>'n',f.recorded_at LIMIT 200",
    a.cell(), a.facility()));
 }

 // ---------------------------------------------------------------- decisions
 public Map<String, Object> retire(OperationWorkflow.Actor a, String kind, String ref, RetireRequest r) {
  requireRight(a, kind);
  if (r == null || r.commandId() == null) throw new WorkflowViolation("idempotency_key_required");
  String why = reason(r.reason());
  return store.scoped(a, () -> {
   Subject s = subject(a, kind, ref);
   var prior = jdbc.queryForList("SELECT subject_kind,COALESCE(item_id::text,subject_ref) AS ref FROM " + S + "stock_retirements"
     + " WHERE cell_id=? AND facility_id=? AND retired_by=? AND command_id=?", a.cell(), a.facility(), a.actor(), r.commandId());
   if (!prior.isEmpty()) {
    if (!s.kind().equals(prior.getFirst().get("subject_kind")) || !s.key().equals(prior.getFirst().get("ref"))) throw new WorkflowViolation("idempotency_collision");
    return position(a, s);
   }
   var now = position(a, s);
   if (Boolean.TRUE.equals(now.get("retired"))) throw new WorkflowViolation("already_retired");
   boolean stockAllowed = FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", "retire_with_stock_allowed") == 1;
   long onHand = StockOfficeService.num(now.get("onHand"));
   if (onHand > 0 && !stockAllowed) throw new WorkflowViolation("item_stock_remains");
   boolean openWork = onHand > 0 || StockOfficeService.num(now.get("transfersOnTheWay")) > 0
     || !((List<?>) now.get("openRequests")).isEmpty() || !((List<?>) now.get("openPurchases")).isEmpty();
   if (openWork && !Boolean.TRUE.equals(r.confirmOpenWork())) throw new WorkflowViolation("open_work_confirm_required");
   jdbc.update("INSERT INTO " + S + "stock_retirements(retirement_id,cell_id,facility_id,subject_kind,item_id,subject_ref,reason,with_stock_allowed,retired_by,command_id)"
     + " VALUES(?,?,?,?,?,?,?,?,?,?)", UUID.randomUUID(), a.cell(), a.facility(), s.kind(), s.item(), s.ref(), why, stockAllowed, a.actor(), r.commandId());
   audit(a, s, "STOCK_" + s.kind() + "_RETIRED", r.commandId(), why);
   return position(a, s);
  });
 }
 /**
  * Brings an item, store or bin back into use, with a reason. Refused when it is not out of use. Writes audit and outbox in the same
  * transaction.
  */
 public Map<String, Object> bringBack(OperationWorkflow.Actor a, String kind, String ref, RestoreRequest r) {
  requireRight(a, kind);
  if (r == null || r.commandId() == null) throw new WorkflowViolation("idempotency_key_required");
  String why = reason(r.reason());
  return store.scoped(a, () -> {
   Subject s = subject(a, kind, ref);
   Long done = jdbc.queryForObject("SELECT count(*) FROM " + S + "stock_retirements WHERE cell_id=? AND facility_id=? AND restored_by=? AND restore_command_id=?"
     + " AND subject_kind=? AND COALESCE(item_id::text,subject_ref)=?", Long.class, a.cell(), a.facility(), a.actor(), r.commandId(), s.kind(), s.key());
   if (done != null && done > 0) return position(a, s);
   int n = jdbc.update("UPDATE " + S + "stock_retirements SET restored_by=?,restored_at=clock_timestamp(),restore_reason=?,restore_command_id=?"
     + " WHERE cell_id=? AND facility_id=? AND subject_kind=? AND COALESCE(item_id::text,subject_ref)=? AND restored_at IS NULL",
     a.actor(), why, r.commandId(), a.cell(), a.facility(), s.kind(), s.key());
   if (n != 1) throw new WorkflowViolation("not_retired");
   audit(a, s, "STOCK_" + s.kind() + "_BROUGHT_BACK", r.commandId(), why);
   return position(a, s);
  });
 }

 /** Audit row and outbox row with one event id, on the item itself or, for a store or bin, on the stock office's register subject. */
 private void audit(OperationWorkflow.Actor a, Subject s, String action, UUID command, String why) {
  UUID subject = s.item();
  if (subject == null) {
   subject = UUID.nameUUIDFromBytes((a.cell() + ":" + a.facility() + ":M22:stock-office-registers").getBytes(java.nio.charset.StandardCharsets.UTF_8));
   jdbc.update("INSERT INTO " + S + "items (id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) VALUES (?,?,?,'M22','STOCK_REGISTER','REGISTERED',1,?,?,"
     + "'{\"title\":\"Stock office registers (audit subject)\"}'::jsonb) ON CONFLICT DO NOTHING", subject, a.cell(), a.facility(), a.actor(), a.actor());
  }
  Long v = jdbc.queryForObject("SELECT version FROM " + S + "items WHERE id=?", Long.class, subject);
  long version = v == null ? 1 : v;
  UUID ev = UUID.randomUUID();
  jdbc.update("INSERT INTO " + S + "audit_events (event_id,cell_id,facility_id,item_id,module_id,action,from_status,to_status,item_version,actor_id,command_id,field_digest)"
    + " VALUES (?,?,?,?,'M22',?,?,?,?,?,?,?)", ev, a.cell(), a.facility(), subject, action, action, action, version, a.actor(), command,
    StockOfficeService.sha(a.cell() + "|" + s.kind() + "|" + s.key() + "|" + why));
  jdbc.update("INSERT INTO " + S + "outbox (event_id,cell_id,facility_id,item_id,module_id,event_type,event_version,payload) VALUES (?,?,?,?,'M22',?,?,?::jsonb)",
    ev, a.cell(), a.facility(), subject, action, version,
    JSON.writeValueAsString(Map.of("itemId", subject.toString(), "module", "M22", "action", action, "subjectKind", s.kind(), "subjectRef", s.key())));
 }
}
