package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.StockClassGuard;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M22 department stock requests (drawn workflow, contract
 * contracts/openapi/medicuria-operations-m22-stock-requests-v1.json): a unit member raises a request
 * from the store catalogue (draft or submitted), the unit head decides first when the facility setting
 * says so, the stock office approves or reduces per line or rejects, picks first-expiry-first-out by
 * writing RESERVE movements against the existing M22 ledger, issues (ISSUE movements + custody to the
 * unit; a short issue leaves a back-order on the same record), and the department confirms receipt.
 * Nothing here keeps a parallel stock: balances, lots, movements and custody are the M22 tables the
 * generic movements use. Every write runs in OperationsStore.scoped() (restricted runtime role, FORCE
 * RLS, cell/facility from the verified actor), bumps the request version under expectedVersion, claims
 * its commandId exactly once (stock_request_commands; a retry after a lost reply replays, a reused
 * command with other details is an idempotency_collision), and writes audit + outbox + history in the
 * same transaction. Nobody approves or rejects their own request (service check and V522 CHECK).
 * Capabilities: m22:request for department work (plus server-side unit membership), m22:approve for
 * the office decision, m22:reserve for picking and undoing a pick, m22:issue for issuing, and any of
 * m22:read/approve/reserve/issue/configure marks a stock-office caller (the office queue and the
 * office view of a request, with picks and available figures; department callers never see those).
 */
@Service
public final class StockRequestService {
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 private final org.medicuria.operations.api.SystemMessages messages;
 public StockRequestService(OperationsStore store, JdbcTemplate jdbc) { this(store, jdbc, null); }
 @org.springframework.beans.factory.annotation.Autowired
 public StockRequestService(OperationsStore store, JdbcTemplate jdbc, org.medicuria.operations.api.SystemMessages messages) {
  this.store = Objects.requireNonNull(store); this.jdbc = Objects.requireNonNull(jdbc); this.messages = messages;
 }

 static final Set<String> STATUSES = Set.of("DRAFT", "HEAD_APPROVAL", "SUBMITTED", "APPROVED", "REJECTED",
   "PICKED", "ISSUED", "PART_ISSUED", "RECEIVED", "CANCELLED");
 static final Set<String> PRIORITIES = Set.of("ROUTINE", "URGENT", "EMERGENCY");
 static final List<String> OFFICE_CAPS = List.of("m22:read", "m22:approve", "m22:reserve", "m22:issue", "m22:configure");
 /** The drawn departments, seeded as data rows (V522 seeds them too; this repeats the seed for a facility created later). */
 static final String[][] DRAWN_UNITS = {
   {"PHARMACY", "Pharmacy", "Pharmacie"},
   {"LABORATORY", "Laboratory", "Laboratoire"},
   {"NURSING_WARD", "Nursing ward", "Service infirmier"},
   {"OUTPATIENTS", "Outpatients / doctor", "Consultations externes / médecin"},
   {"RECEPTION", "Reception", "Accueil"},
   {"CASHIER", "Cashier", "Caisse"}};
 static final String CLASSES_SQL = "'" + String.join("','", new TreeSet<>(StockClassGuard.NON_MEDICATION_CLASSES)) + "'";
 static final String SETTING_HEAD = "request_head_approval_required";
 static final String SETTING_OFFICE = "request_office_approval_required";
 static final String SETTING_RECEIPT_OTHER = "request_receipt_by_other_required";
 /** Owner decision 21 Dec 2026: laboratory staff (technicians, scientists, laboratory manager) may raise stock requests for the
  *  LABORATORY unit; an administrator can switch this off (1 = allowed, the drawn default; 0 = refused even with m22:request). */
 static final String SETTING_LAB_MAY_REQUEST = "laboratory_may_request_stock";
 static final String LAB_UNIT = "LABORATORY";
 /** 1 = the department HR recorded for a person gives their request unit (default); 0 = only people added by the stock office may request. */
 static final String SETTING_UNIT_FROM_DEPARTMENT = "request_unit_from_department";

 // ---------------------------------------------------------------- helpers
 private static String code(String v) {
  if (v == null || !v.matches("[A-Za-z0-9_.:/-]{1,160}")) throw new WorkflowViolation("invalid_reference");
  return v;
 }
 private static String unitCode(String v) {
  if (v == null || !v.matches("[A-Z0-9_]{2,32}")) throw new WorkflowViolation("invalid_reference");
  return v;
 }
 private static String requestNo(String v) {
  if (v == null || !v.matches("REQ-[0-9]{4,9}")) throw new WorkflowViolation("invalid_reference");
  return v;
 }
 /** The size and the start of one page: a reader takes page after page until one comes back short, so no list is cut in silence. */
 static void paged(int limit, int offset) {
  if (limit < 1 || limit > 200) throw new WorkflowViolation("invalid_limit");
  if (offset < 0 || offset > 100_000) throw new WorkflowViolation("invalid_range");
 }
 static String sha(String t) {
  try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(t.getBytes(StandardCharsets.UTF_8))); }
  catch (NoSuchAlgorithmException e) { throw new IllegalStateException("sha256_unavailable", e); }
 }
 private static long num(Object o) { return ((Number) o).longValue(); }
 private static String str(Map<String, Object> r, String c) { Object v = r.get(c); return v == null ? null : v.toString(); }
 private static boolean flag(Map<String, Object> r, String c) { return Boolean.TRUE.equals(r.get(c)); }
 private static void requireCommand(UUID command) {
  if (command == null) throw new WorkflowViolation("idempotency_key_required");
 }
 private static void requireVersion(long expected) {
  if (expected < 1) throw new WorkflowViolation("invalid_stock_request");
 }
 /** A required reason: real words, not a blank. The database CHECK repeats the length rule. */
 static String reason(String v, String refusal) {
  if (v == null) throw new WorkflowViolation(refusal);
  String t = OperationWorkflow.oneLine(v).strip();
  if (t.length() < 5 || t.length() > 500 || t.chars().anyMatch(c -> c < 32)) throw new WorkflowViolation(refusal);
  return t;
 }
 /** An optional note: blank becomes null. */
 static String note(String v) {
  if (v == null) return null;
  String t = OperationWorkflow.oneLine(v).strip();
  if (t.isEmpty()) return null;
  if (t.length() > 500 || t.chars().anyMatch(c -> c < 32)) throw new WorkflowViolation("invalid_stock_request");
  return t;
 }
 private static String priority(String v) {
  if (v == null || !PRIORITIES.contains(v)) throw new WorkflowViolation("invalid_stock_request");
  return v;
 }
 private LocalDate today() { return LocalDate.parse(jdbc.queryForObject("SELECT medicuria_operations.hospital_today()::text", String.class)); }
 private LocalDate neededBy(String v) {
  final LocalDate d;
  try { d = LocalDate.parse(v); } catch (DateTimeParseException | NullPointerException e) { throw new WorkflowViolation("invalid_stock_request"); }
  if (d.getYear() < 2000 || d.getYear() > 2200) throw new WorkflowViolation("invalid_stock_request");
  return d;
 }
 private static boolean officeCaller(OperationWorkflow.Actor a) {
  for (String p : OFFICE_CAPS) if (a.permissions().contains(p)) return true;
  return false;
 }
 static void requireOffice(OperationWorkflow.Actor a) {
  if (!officeCaller(a)) throw new WorkflowViolation("permission_denied");
 }
 /** The hospital's choice (stock_request_needs_second_person = 0): the person who asked may also decide. PostgreSQL reads the same setting (V1724). */
 private boolean oneMayDecide(OperationWorkflow.Actor a) { return SecondPerson.oneMay(jdbc, a, "M22", SecondPerson.REQUEST); }
 private boolean settingOn(OperationWorkflow.Actor a, String key) {
  return FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", key) == 1;
 }
 private static String route(boolean headRequired, boolean officeRequired, boolean headDone) {
  if (headRequired && !headDone) return "HEAD_APPROVAL";
  return officeRequired ? "SUBMITTED" : "APPROVED";
 }
 private static String like(String q) {
  return "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
 }

 /** Seeds the drawn departments for a facility that has none yet (data rows an administrator then manages). */
 void ensureUnits(OperationWorkflow.Actor a) {
  Long n = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_request_units WHERE cell_id=? AND facility_id=?",
    Long.class, a.cell(), a.facility());
  if (n != null && n > 0) return;
  for (String[] u : DRAWN_UNITS)
   jdbc.update("INSERT INTO medicuria_operations.stock_request_units (cell_id,facility_id,unit_code,name_en,name_fr,active) "
     + "VALUES (?,?,?,?,?,true) ON CONFLICT DO NOTHING", a.cell(), a.facility(), u[0], u[1], u[2]);
 }
 /** The actor's role in the unit, or null when not a member. */
 private String memberRole(OperationWorkflow.Actor a, String unit) {
  var rows = jdbc.queryForList("SELECT role FROM medicuria_operations.stock_request_unit_members "
    + "WHERE cell_id=? AND facility_id=? AND unit_code=? AND actor_id=?", a.cell(), a.facility(), unit, a.actor());
  return rows.isEmpty() ? null : (String) rows.getFirst().get("role");
 }
 void requireMember(OperationWorkflow.Actor a, String unit, boolean headOnly) {
  String role = memberRole(a, unit);
  if (role == null || (headOnly && !"HEAD".equals(role))) throw new WorkflowViolation("not_unit_member");
 }
 /** Refuses a laboratory department request when the hospital switched laboratory stock requests off (setting
  *  laboratory_may_request_stock = 0), even though the person holds m22:request and is a unit member. */
 private void requireLaboratoryAllowed(OperationWorkflow.Actor a, String unit) {
  if (LAB_UNIT.equals(unit) && !settingOn(a, SETTING_LAB_MAY_REQUEST)) throw new WorkflowViolation("laboratory_stock_requests_off");
 }
 private boolean isMember(OperationWorkflow.Actor a, String unit) { return memberRole(a, unit) != null; }

 /** Exactly-once claim: returns the existing request number on an exact replay, refuses a reused command. */
 String replayNo(OperationWorkflow.Actor a, UUID command, String hash) {
  var rows = jdbc.queryForList("SELECT request_hash,request_no FROM medicuria_operations.stock_request_commands "
    + "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?", a.cell(), a.facility(), a.actor(), command);
  if (rows.isEmpty()) return null;
  if (!hash.equals(String.valueOf(rows.getFirst().get("request_hash")).strip()))
   throw new WorkflowViolation("idempotency_collision");
  Object no = rows.getFirst().get("request_no");
  return no == null ? "" : no.toString();
 }
 void claimCommand(OperationWorkflow.Actor a, UUID command, String hash, String requestNo, String action) {
  jdbc.update("INSERT INTO medicuria_operations.stock_request_commands (cell_id,facility_id,actor_id,command_id,request_hash,request_no,action) "
    + "VALUES (?,?,?,?,?,?,?)", a.cell(), a.facility(), a.actor(), command, hash, requestNo, action);
 }
 private void event(OperationWorkflow.Actor a, UUID requestId, String action, String from, String to, String note, UUID command) {
  jdbc.update("INSERT INTO medicuria_operations.stock_request_events (event_id,cell_id,facility_id,request_id,action,from_status,to_status,actor_id,note,command_id) "
    + "VALUES (?,?,?,?,?,?,?,?,?,?)", UUID.randomUUID(), a.cell(), a.facility(), requestId, action, from, to, a.actor(), note, command);
 }
 private Map<String, Object> loadRaw(OperationWorkflow.Actor a, String no, boolean lock) {
  var rows = jdbc.queryForList("SELECT * FROM medicuria_operations.stock_requests WHERE cell_id=? AND facility_id=? AND request_no=?"
    + (lock ? " FOR UPDATE" : ""), a.cell(), a.facility(), no);
  if (rows.size() != 1) throw new WorkflowViolation("not_found");
  return rows.getFirst();
 }
 private List<Map<String, Object>> loadLines(UUID requestId) {
  return jdbc.queryForList("SELECT * FROM medicuria_operations.stock_request_lines WHERE request_id=? ORDER BY line_no", requestId);
 }
 private Map<String, Object> loadItem(UUID id, boolean lock) {
  var rows = jdbc.queryForList("SELECT id,status,version,record_type,fields->>'medication' AS med,fields->>'stockClass' AS cls,"
    + "fields->>'sku' AS sku,fields->>'title' AS title,fields->>'unit' AS unit FROM medicuria_operations.items "
    + "WHERE id=? AND module_id='M22'" + (lock ? " FOR UPDATE" : ""), id);
  return rows.isEmpty() ? null : rows.getFirst();
 }
 private void guardItem(Map<String, Object> item) {
  if (item == null || !"STOCK_ITEM".equals(item.get("record_type"))) throw new WorkflowViolation("invalid_stock_request");
  StockClassGuard.checkStored((String) item.get("med"), (String) item.get("cls"));
 }
 private void requireReleased(Map<String, Object> item) {
  if (!Set.of("AVAILABLE", "RESERVED").contains(item.get("status"))) throw new WorkflowViolation("stock_not_released");
 }
 private LocalDate lotExpiry(UUID item, String lot) {
  var rows = jdbc.queryForList("SELECT expiry_date FROM medicuria_operations.stock_lots WHERE item_id=? AND lot_code=?", item, lot);
  if (rows.isEmpty() || rows.getFirst().get("expiry_date") == null) return null;
  return ((java.sql.Date) rows.getFirst().get("expiry_date")).toLocalDate();
 }
 private Map<String, Object> lockBalance(UUID item, String lot, String bin) {
  var rows = jdbc.queryForList("SELECT on_hand,reserved,held,version FROM medicuria_operations.stock_balances "
    + "WHERE item_id=? AND lot_code=? AND bin_code=? FOR UPDATE", item, lot, bin);
  return rows.isEmpty() ? null : rows.getFirst();
 }
 private void bumpItem(OperationWorkflow.Actor a, UUID item) {
  jdbc.update("UPDATE medicuria_operations.items SET version=version+1,last_actor=?,updated_at=clock_timestamp() WHERE id=?",
    a.actor(), item);
 }
 private UUID movement(OperationWorkflow.Actor a, UUID item, String lot, String bin, String kind, long qty, UUID command, String ref) {
  UUID id = UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_operations.stock_movements (movement_id,cell_id,facility_id,item_id,lot_code,bin_code,movement,"
    + "quantity,actor_id,command_id,reference_code) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    id, a.cell(), a.facility(), item, lot, bin, kind, qty, a.actor(), command, ref);
  return id;
 }
 /** Custody of one issue leg to the requesting unit (command ids derived per leg: custody is one leg per command). */
 private void custody(OperationWorkflow.Actor a, UUID movementId, UUID item, String ref, String unit, UUID command) {
  UUID leg = UUID.nameUUIDFromBytes((command + ":" + movementId).getBytes(StandardCharsets.UTF_8));
  jdbc.update("INSERT INTO medicuria_operations.stock_custody_records (custody_id,cell_id,facility_id,movement_id,item_id,kind,"
    + "reference_code,unit_ref,condition_code,note,actor_id,command_id,request_hash) VALUES (?,?,?,?,?,'ISSUE',?,?,NULL,NULL,?,?,?)",
    UUID.randomUUID(), a.cell(), a.facility(), movementId, item, ref, unit, a.actor(), leg,
    sha("custody|" + movementId + "|" + ref + "|" + unit));
 }
 private UUID registerSubject(OperationWorkflow.Actor a) {
  UUID id = UUID.nameUUIDFromBytes((a.cell() + ":" + a.facility() + ":M22:department-stock-requests")
    .getBytes(StandardCharsets.UTF_8));
  jdbc.update("INSERT INTO medicuria_operations.items (id,cell_id,facility_id,module_id,record_type,status,version,"
    + "created_by,last_actor,fields) VALUES (?,?,?,?, 'STOCK_REGISTER','REGISTERED',1,?,?,"
    + "'{\"title\":\"Department stock requests (audit subject)\"}'::jsonb) ON CONFLICT DO NOTHING",
    id, a.cell(), a.facility(), "M22", a.actor(), a.actor());
  return id;
 }
 /** The audit row alone, against the register subject: a fact for the audit that no other service is told. The id of the row. */
 UUID auditRow(OperationWorkflow.Actor a, String action, String from, String to, UUID command, String requestNo, String digestSource) {
  UUID subject = registerSubject(a);
  Long ver = jdbc.queryForObject("SELECT version FROM medicuria_operations.items WHERE id=?", Long.class, subject);
  UUID ev = UUID.randomUUID();
  long v = ver == null ? 1 : ver;
  jdbc.update("INSERT INTO medicuria_operations.audit_events (event_id,cell_id,facility_id,item_id,module_id,"
    + "action,from_status,to_status,item_version,actor_id,command_id,field_digest) VALUES (?,?,?,?,'M22',?,?,?,?,?,?,?)",
    ev, a.cell(), a.facility(), subject, action, from, to == null ? action : to, v, a.actor(), command,
    sha(a.cell() + "|" + action + "|" + (requestNo == null ? "" : requestNo) + "|" + digestSource));
  return ev;
 }
 /** One audit (+outbox) row in this transaction, against the register subject (the StockOfficeService pattern). */
 void audit(OperationWorkflow.Actor a, String action, String from, String to, UUID command, String requestNo, String digestSource) {
  UUID ev = auditRow(a, action, from, to, command, requestNo, digestSource), subject = registerSubject(a);
  Long ver = jdbc.queryForObject("SELECT version FROM medicuria_operations.items WHERE id=?", Long.class, subject);
  long v = ver == null ? 1 : ver;
  String payload = requestNo == null
    ? "{\"itemId\":\"" + subject + "\",\"module\":\"M22\",\"action\":\"" + action + "\"}"
    : "{\"itemId\":\"" + subject + "\",\"module\":\"M22\",\"action\":\"" + action + "\",\"requestNo\":\"" + requestNo + "\"}";
  jdbc.update("INSERT INTO medicuria_operations.outbox (event_id,cell_id,facility_id,item_id,module_id,event_type,"
    + "event_version,payload) VALUES (?,?,?,?,'M22',?,?,?::jsonb)", ev, a.cell(), a.facility(), subject, action, v, payload);
 }
 /** The audit row and an outbox row with its own contents, for an event another service is told (MedicineSupplyRelay). */
 void auditWithBody(OperationWorkflow.Actor a, String event, UUID command, String requestNo, Map<String, Object> body) {
  String json = tools.jackson.databind.json.JsonMapper.builder().build().writeValueAsString(body);
  UUID ev = auditRow(a, event, null, event, command, requestNo, json);
  jdbc.update("INSERT INTO medicuria_operations.outbox (event_id,cell_id,facility_id,item_id,module_id,event_type,event_version,payload) VALUES (?,?,?,?,'M22',?,1,?::jsonb)",
    ev, a.cell(), a.facility(), registerSubject(a), event, json);
 }
 // ---------------------------------------------------------------- view
 private Map<String, Object> view(OperationWorkflow.Actor a, String no, boolean office) {
  var r = jdbc.queryForMap("SELECT request_id::text AS \"requestId\",request_no AS \"requestNo\",unit_code AS \"unitCode\",status,"
    + "priority,needed_by::text AS \"neededBy\",reason,approval_required AS \"approvalRequired\","
    + "head_approval_required AS \"headApprovalRequired\",receipt_by_other_required AS \"receiptByOtherRequired\","
    + "requested_by::text AS \"requestedBy\",created_at::text AS \"createdAt\",submitted_at::text AS \"submittedAt\","
    + "head_approved_by::text AS \"headApprovedBy\",head_approved_at::text AS \"headApprovedAt\",approved_by::text AS \"approvedBy\","
    + "approved_at::text AS \"approvedAt\",approval_note AS \"approvalNote\",rejected_by::text AS \"rejectedBy\","
    + "rejected_at::text AS \"rejectedAt\",rejection_reason AS \"rejectionReason\",picked_by::text AS \"pickedBy\","
    + "picked_at::text AS \"pickedAt\",issue_ref AS \"issueRef\",issued_by::text AS \"issuedBy\",issued_at::text AS \"issuedAt\","
    + "carried_by AS \"carriedBy\",received_by::text AS \"receivedBy\",received_at::text AS \"receivedAt\",short_reason AS \"shortReason\","
    + "cancelled_by::text AS \"cancelledBy\",cancelled_at::text AS \"cancelledAt\",cancel_reason AS \"cancelReason\",version,"
    // The drawn "Back-order" line of the record: the request this one completes, and the request that completes this one (V1288).
    + "back_order_of AS \"backOrderOf\",(SELECT n.request_no FROM medicuria_operations.stock_requests n WHERE n.cell_id=r.cell_id "
    + " AND n.facility_id=r.facility_id AND n.back_order_of=r.request_no) AS \"followedBy\" "
    + "FROM medicuria_operations.stock_requests r WHERE cell_id=? AND facility_id=? AND request_no=?",
    a.cell(), a.facility(), no);
  Map<String, Object> out = new LinkedHashMap<>();
  for (String k : List.of("requestId", "requestNo", "unitCode", "status", "priority", "neededBy", "reason", "approvalRequired",
      "headApprovalRequired", "receiptByOtherRequired", "requestedBy", "createdAt", "submittedAt", "headApprovedBy", "headApprovedAt",
      "approvedBy", "approvedAt", "approvalNote", "rejectedBy", "rejectedAt", "rejectionReason", "pickedBy", "pickedAt", "issueRef",
      "issuedBy", "issuedAt", "carriedBy", "receivedBy", "receivedAt", "shortReason", "cancelledBy", "cancelledAt", "cancelReason",
      "backOrderOf", "followedBy"))
   out.put(k, r.get(k));
  UUID requestId = UUID.fromString((String) r.get("requestId"));
  var lines = jdbc.queryForList("SELECT l.line_no AS \"lineNo\",l.stock_item_id::text AS \"stockItemId\",l.sku,l.title,l.unit,"
    + "l.quantity_requested AS \"quantityRequested\",l.quantity_approved AS \"quantityApproved\",l.quantity_picked AS \"quantityPicked\","
    + "l.quantity_issued AS \"quantityIssued\",l.quantity_received AS \"quantityReceived\",l.approval_note AS \"approvalNote\","
    + "COALESCE((SELECT sum(b.on_hand-b.reserved-b.held) FROM medicuria_operations.stock_balances b "
    + "LEFT JOIN medicuria_operations.stock_lots x ON x.cell_id=b.cell_id AND x.facility_id=b.facility_id AND x.item_id=b.item_id AND x.lot_code=b.lot_code "
    + "WHERE b.cell_id=l.cell_id AND b.facility_id=l.facility_id AND b.item_id=l.stock_item_id "
    + "AND (x.expiry_date IS NULL OR x.expiry_date>=medicuria_operations.hospital_today())),0) AS available "
    + "FROM medicuria_operations.stock_request_lines l WHERE l.request_id=? ORDER BY l.line_no", requestId);
  List<Map<String, Object>> lineViews = new ArrayList<>();
  for (var l : lines) {
   Map<String, Object> m = new LinkedHashMap<>();
   for (String k : List.of("lineNo", "stockItemId", "sku", "title", "unit", "quantityRequested", "quantityApproved",
       "quantityPicked", "quantityIssued", "quantityReceived", "approvalNote")) m.put(k, l.get(k));
   m.put("available", office ? l.get("available") : null);
   lineViews.add(m);
  }
  out.put("lines", lineViews);
  if (office) {
   var picks = jdbc.queryForList("SELECT pick_id::text AS \"pickId\",line_no AS \"lineNo\",lot_code AS lot,bin_code AS bin,"
     + "expiry_date::text AS \"expiryDate\",quantity,state,issue_ref AS \"issueRef\",picked_by::text AS \"pickedBy\","
     + "picked_at::text AS \"pickedAt\" FROM medicuria_operations.stock_request_picks WHERE request_id=? "
     + "ORDER BY picked_at,pick_id", requestId);
   List<Map<String, Object>> pickViews = new ArrayList<>();
   for (var p : picks) {
    Map<String, Object> m = new LinkedHashMap<>();
    for (String k : List.of("pickId", "lineNo", "lot", "bin", "expiryDate", "quantity", "state", "issueRef", "pickedBy", "pickedAt"))
     m.put(k, p.get(k));
    pickViews.add(m);
   }
   out.put("picks", pickViews);
  } else out.put("picks", List.of());
  var history = jdbc.queryForList("SELECT occurred_at::text AS \"at\",actor_id::text AS \"actorId\",action,from_status AS \"fromStatus\","
    + "to_status AS \"toStatus\",note FROM medicuria_operations.stock_request_events WHERE request_id=? ORDER BY occurred_at,event_id",
    requestId);
  List<Map<String, Object>> historyViews = new ArrayList<>();
  for (var h : history) {
   Map<String, Object> m = new LinkedHashMap<>();
   m.put("at", h.get("at")); m.put("actorId", h.get("actorId")); m.put("actorName", null);
   m.put("action", h.get("action")); m.put("fromStatus", h.get("fromStatus")); m.put("toStatus", h.get("toStatus"));
   m.put("note", h.get("note"));
   historyViews.add(m);
  }
  out.put("history", historyViews);
  // True when the hospital lets the person who asked also decide; the pages then offer the buttons on their own request.
  out.put("ownDecisionAllowed", oneMayDecide(a));
  out.put("version", r.get("version"));
  return out;
 }

 // ---------------------------------------------------------------- request DTOs
 public record LineInput(UUID stockItemId, long quantity) {}
 public record CreateRequest(String unitCode, String neededBy, String priority, String reason,
                             List<LineInput> lines, boolean submit, UUID commandId) {}
 public record DraftRequest(String neededBy, String priority, String reason, List<LineInput> lines,
                            long expectedVersion, UUID commandId) {}
 public record VersionedCommand(long expectedVersion, UUID commandId) {}
 public record CancelRequest(String reason, long expectedVersion, UUID commandId) {}
 public record ReceiptLine(long lineNo, long quantityReceived) {}
 public record ReceiptRequest(List<ReceiptLine> lines, String shortReason, long expectedVersion, UUID commandId) {}
 public record HeadDecisionRequest(String decision, String reason, long expectedVersion, UUID commandId) {}
 public record ApproveLine(long lineNo, long approvedQuantity, String note) {}
 public record ApproveRequest(List<ApproveLine> lines, String note, long expectedVersion, UUID commandId) {}
 public record RejectRequest(String reason, long expectedVersion, UUID commandId) {}
 public record PickLine(long lineNo, String lot, String bin, long quantity) {}
 public record PickRequest(List<PickLine> picks, long expectedVersion, UUID commandId) {}
 public record IssueRequest(String carriedBy, long expectedVersion, UUID commandId) {}
 public record MemberRequest(UUID actorId, String role, UUID commandId) {}

 /** Validates dept line inputs (syntax only; item existence and the medication guard run inside the transaction). */
 private List<LineInput> checkedLines(List<LineInput> lines) {
  if (lines == null || lines.isEmpty() || lines.size() > 100) throw new WorkflowViolation("invalid_stock_request");
  Set<UUID> seen = new HashSet<>();
  for (LineInput l : lines) {
   if (l == null || l.stockItemId() == null || l.quantity() < 1 || l.quantity() > 1_000_000_000L
       || !seen.add(l.stockItemId())) throw new WorkflowViolation("invalid_stock_request");
  }
  return lines;
 }
 private Map<UUID, Map<String, Object>> guardLines(List<LineInput> lines) {
  Map<UUID, Map<String, Object>> items = new LinkedHashMap<>();
  for (LineInput l : lines) {
   var item = loadItem(l.stockItemId(), false);
   guardItem(item);
   items.put(l.stockItemId(), item);
  }
  return items;
 }
 private void insertLines(OperationWorkflow.Actor a, UUID requestId, List<LineInput> lines, Map<UUID, Map<String, Object>> items) {
  int n = 1;
  for (LineInput l : lines) {
   var item = items.get(l.stockItemId());
   jdbc.update("INSERT INTO medicuria_operations.stock_request_lines (cell_id,facility_id,request_id,line_no,stock_item_id,sku,title,unit,"
     + "quantity_requested) VALUES (?,?,?,?,?,?,?,?,?)", a.cell(), a.facility(), requestId, n++, l.stockItemId(),
     str(item, "sku"), str(item, "title"), str(item, "unit"), l.quantity());
  }
 }
 private String linesHash(List<LineInput> lines) {
  var sorted = new ArrayList<>(lines);
  sorted.sort(Comparator.comparing(l -> l.stockItemId().toString()));
  StringBuilder sb = new StringBuilder();
  for (LineInput l : sorted) sb.append(l.stockItemId()).append(':').append(l.quantity()).append(';');
  return sb.toString();
 }
 /** Approval not required by setting: a request that goes straight to APPROVED is approved as asked. */
 private void approveAllLines(UUID requestId) {
  jdbc.update("UPDATE medicuria_operations.stock_request_lines SET quantity_approved=quantity_requested "
    + "WHERE request_id=? AND quantity_approved IS NULL", requestId);
 }
 /** The next request number of the facility. The counter row stays locked until the transaction ends, so numbers are never given twice. */
 private String nextRequestNo(OperationWorkflow.Actor a) {
  jdbc.update("INSERT INTO medicuria_operations.stock_request_counters (cell_id,facility_id,next_number) VALUES (?,?,1) "
    + "ON CONFLICT (cell_id,facility_id) DO NOTHING", a.cell(), a.facility());
  var rows = jdbc.queryForList("SELECT next_number FROM medicuria_operations.stock_request_counters "
    + "WHERE cell_id=? AND facility_id=? FOR UPDATE", a.cell(), a.facility());
  long n = num(rows.getFirst().get("next_number"));
  jdbc.update("UPDATE medicuria_operations.stock_request_counters SET next_number=? WHERE cell_id=? AND facility_id=?",
    n + 1, a.cell(), a.facility());
  return "REQ-" + String.format("%04d", n);
 }

 // ---------------------------------------------------------------- reads: units, catalogue, lists, one request
 /** One department of the signed-in person as the staff register names it; head: HR recorded them as its head. */
 public record Department(String code, String name, String nameFr, boolean head) {
  public Department(String code, String name, boolean head) { this(code, name, null, head); }
 }
 /** A department name or code in the form of a unit code: capitals without accents, anything else an underscore. */
 static String unitKey(String v) {
  if (v == null) return "";
  String s = java.text.Normalizer.normalize(v, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "").toUpperCase(Locale.ROOT)
    .replaceAll("[^A-Z0-9]+", "_").replaceAll("^_+|_+$", "");
  return s.length() > 32 ? s.substring(0, 32).replaceAll("_+$", "") : s;
 }
 /** The unit a department asks for: the one with its code, else the one with its name in either language, else null. */
 static String unitOfDepartment(Department d, List<Map<String, Object>> units) {
  String code = unitKey(d.code()), name = unitKey(d.name());
  for (var u : units) if (!code.isEmpty() && code.equals(u.get("unit_code"))) return (String) u.get("unit_code");
  for (var u : units)
   if (!name.isEmpty() && (name.equals(u.get("unit_code")) || name.equals(unitKey((String) u.get("name_en"))) || name.equals(unitKey((String) u.get("name_fr")))))
    return (String) u.get("unit_code");
  return null;
 }
 /**
  * Keeps the memberships the staff register gives this person (setting request_unit_from_department). A department without a request unit
  * gets one, with the department's own code and name. A membership an administrator gave is never touched. HR decides who is in which
  * department, so nobody gives themselves a unit here. {@code null}: HR could not be read, nothing changes.
  */
 private void followDepartment(OperationWorkflow.Actor a, List<Department> departments) {
  boolean on = settingOn(a, SETTING_UNIT_FROM_DEPARTMENT);
  if (on && departments == null) return;
  Map<String, String> wanted = new LinkedHashMap<>();
  if (on) {
   String units = "SELECT unit_code,name_en,name_fr,active FROM medicuria_operations.stock_request_units WHERE cell_id=? AND facility_id=? ORDER BY unit_code";
   for (Department d : departments) {
    var all = jdbc.queryForList(units, a.cell(), a.facility());
    String unit = unitOfDepartment(d, all);
    if (unit == null) {
     unit = unitKey(d.code()).length() >= 2 ? unitKey(d.code()) : unitKey(d.name());
     if (unit.length() < 2 || d.name() == null || d.name().isBlank()) continue;
     String title = d.name().strip(), french = d.nameFr() == null || d.nameFr().isBlank() ? title : d.nameFr().strip();
     if (jdbc.update("INSERT INTO medicuria_operations.stock_request_units (cell_id,facility_id,unit_code,name_en,name_fr,active) "
       + "VALUES (?,?,?,?,?,true) ON CONFLICT DO NOTHING", a.cell(), a.facility(), unit, title, french) == 1)
      audit(a, "STOCK_UNIT_FROM_DEPARTMENT", null, null, UUID.randomUUID(), null, unit);
    }
    // A name that was only copied (both languages alike) follows the French name of the department; one the hospital wrote itself is never changed.
    if (d.nameFr() != null && !d.nameFr().isBlank() && jdbc.update("UPDATE medicuria_operations.stock_request_units SET name_fr=? "
      + "WHERE cell_id=? AND facility_id=? AND unit_code=? AND name_fr=name_en AND name_fr<>?", d.nameFr().strip(), a.cell(), a.facility(), unit, d.nameFr().strip()) == 1)
     audit(a, "STOCK_UNIT_FRENCH_NAME", null, null, UUID.randomUUID(), null, unit);
    wanted.merge(unit, d.head() ? "HEAD" : "REQUESTER", (x, y) -> "HEAD".equals(x) ? x : y);
   }
  }
  for (var m : jdbc.queryForList("SELECT unit_code,role FROM medicuria_operations.stock_request_unit_members "
    + "WHERE cell_id=? AND facility_id=? AND actor_id=? AND source='DEPARTMENT'", a.cell(), a.facility(), a.actor())) {
   String unit = (String) m.get("unit_code");
   if (m.get("role").equals(wanted.get(unit))) continue;
   if (jdbc.update("DELETE FROM medicuria_operations.stock_request_unit_members WHERE cell_id=? AND facility_id=? AND unit_code=? "
     + "AND actor_id=? AND source='DEPARTMENT'", a.cell(), a.facility(), unit, a.actor()) == 1)
    audit(a, "STOCK_UNIT_MEMBER_LEFT_DEPARTMENT", null, null, UUID.randomUUID(), null, unit);
  }
  for (var w : wanted.entrySet())
   if (jdbc.update("INSERT INTO medicuria_operations.stock_request_unit_members (cell_id,facility_id,unit_code,actor_id,role,source) "
     + "VALUES (?,?,?,?,?,'DEPARTMENT') ON CONFLICT DO NOTHING", a.cell(), a.facility(), w.getKey(), a.actor(), w.getValue()) == 1)
    audit(a, "STOCK_UNIT_MEMBER_FROM_DEPARTMENT", null, null, UUID.randomUUID(), null, w.getKey() + "|" + w.getValue());
 }
 /** The same list when the staff register was not asked. */
 public List<Map<String, Object>> requestUnits(OperationWorkflow.Actor a) { return requestUnits(a, null); }
 /** The person's own request units. {@code departments}: what the staff register says about them, null when it could not be read. */
 public List<Map<String, Object>> requestUnits(OperationWorkflow.Actor a, List<Department> departments) {
  a.require("m22:request");
  return store.scoped(a, () -> {
   ensureUnits(a);
   followDepartment(a, departments);
   Map<String, String> roles = new HashMap<>();
   for (var m : jdbc.queryForList("SELECT unit_code,role FROM medicuria_operations.stock_request_unit_members "
     + "WHERE cell_id=? AND facility_id=? AND actor_id=?", a.cell(), a.facility(), a.actor()))
    roles.put((String) m.get("unit_code"), (String) m.get("role"));
   Set<String> medicines = FacilitySettings.codes(jdbc, a.cell(), a.facility(), "M22", MedicineRequestService.SETTING_UNITS);
   boolean everyUnit = FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", MedicineRequestService.SETTING_EVERY_UNIT) == 1;
   List<Map<String, Object>> out = new ArrayList<>();
   for (var u : jdbc.queryForList("SELECT unit_code AS \"unitCode\",name_en AS en,name_fr AS fr "
     + "FROM medicuria_operations.stock_request_units WHERE cell_id=? AND facility_id=? AND active ORDER BY unit_code",
     a.cell(), a.facility())) {
    String role = roles.get(u.get("unitCode"));
    if (role == null) continue;
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("unitCode", u.get("unitCode")); m.put("en", u.get("en")); m.put("fr", u.get("fr"));
    m.put("roles", List.of(role));
    // Setting laboratory_may_request_stock = 0: the unit is still shown, so its earlier requests can be read, but the forms offer no new request.
    m.put("requestsOff", LAB_UNIT.equals(u.get("unitCode")) && !settingOn(a, SETTING_LAB_MAY_REQUEST));
    // Setting medicine_request_units: the pages offer the medicine request to the units it names.
    m.put("mayRequestMedicines", everyUnit || medicines.contains((String) u.get("unitCode")));
    out.add(m);
   }
   return out;
  });
 }
 /** Every active request unit with its members, for the stock office's "Who may ask" list (requestUnits returns only one's own units). */
 public List<Map<String, Object>> unitDirectory(OperationWorkflow.Actor a) {
  requireOffice(a);
  return store.scoped(a, () -> {
   ensureUnits(a);
   List<Map<String, Object>> out = new ArrayList<>();
   for (var u : jdbc.queryForList("SELECT unit_code AS \"unitCode\",name_en AS en,name_fr AS fr FROM medicuria_operations.stock_request_units "
     + "WHERE cell_id=? AND facility_id=? AND active ORDER BY unit_code", a.cell(), a.facility())) {
    Map<String, Object> m = new LinkedHashMap<>(u);
    m.put("members", memberRows(a, (String) u.get("unitCode")));
    out.add(m);
   }
   return out;
  });
 }
 /** The members of one unit. Stock office only. */
 public List<Map<String, Object>> members(OperationWorkflow.Actor a, String unitCode) {
  requireOffice(a);
  String unit = unitCode(unitCode);
  return store.scoped(a, () -> {
   Long units = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_request_units "
     + "WHERE cell_id=? AND facility_id=? AND unit_code=?", Long.class, a.cell(), a.facility(), unit);
   if (units == null || units != 1) throw new WorkflowViolation("not_found");
   return memberRows(a, unit);
  });
 }
 private List<Map<String, Object>> memberRows(OperationWorkflow.Actor a, String unit) {
  var rows = jdbc.queryForList("SELECT actor_id::text AS \"actorId\",role,source,added_by::text AS \"addedBy\",added_at::text AS \"addedAt\" "
    + "FROM medicuria_operations.stock_request_unit_members WHERE cell_id=? AND facility_id=? AND unit_code=? ORDER BY added_at,actor_id",
    a.cell(), a.facility(), unit);
  List<Map<String, Object>> out = new ArrayList<>();
  for (var r : rows) {
   Map<String, Object> m = new LinkedHashMap<>();
   m.put("actorId", r.get("actorId")); m.put("role", r.get("role")); m.put("source", r.get("source"));
   m.put("addedBy", r.get("addedBy")); m.put("addedAt", r.get("addedAt"));
   out.add(m);
  }
  return out;
 }
 /** Gives a person a role in a unit: requester or head. Needs m22:configure. A second call changes the role. */
 public List<Map<String, Object>> assignMember(OperationWorkflow.Actor a, String unitCode, MemberRequest req) {
  a.require("m22:configure");
  String unit = unitCode(unitCode);
  if (req == null || req.actorId() == null || req.role() == null || !Set.of("REQUESTER", "HEAD").contains(req.role()))
   throw new WorkflowViolation("invalid_stock_request");
  requireCommand(req.commandId());
  // Nobody gives themselves access (AGENTS section 5): another person with the permission adds them.
  if (a.actor().equals(req.actorId())) throw new WorkflowViolation("self_membership_denied");
  String hash = sha("member|" + unit + "|" + req.actorId() + "|" + req.role());
  return store.scoped(a, () -> {
   ensureUnits(a);
   Long units = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_request_units "
     + "WHERE cell_id=? AND facility_id=? AND unit_code=?", Long.class, a.cell(), a.facility(), unit);
   if (units == null || units != 1) throw new WorkflowViolation("not_found");
   String replay = replayNo(a, req.commandId(), hash);
   if (replay != null) return memberRows(a, unit);
   jdbc.update("INSERT INTO medicuria_operations.stock_request_unit_members (cell_id,facility_id,unit_code,actor_id,role,added_by) "
     + "VALUES (?,?,?,?,?,?) ON CONFLICT (cell_id,facility_id,unit_code,actor_id) "
     + "DO UPDATE SET role=EXCLUDED.role,source='ADMINISTRATOR',added_by=EXCLUDED.added_by,added_at=clock_timestamp()",
     a.cell(), a.facility(), unit, req.actorId(), req.role(), a.actor());
   claimCommand(a, req.commandId(), hash, null, "UNIT_MEMBER_ASSIGNED");
   audit(a, "STOCK_UNIT_MEMBER_ASSIGNED", null, null, req.commandId(), null, hash);
   return memberRows(a, unit);
  });
 }
 /** Helpers for the drawn "New request" page of one department (round 3, 2026-12-19): what its cupboard holds per item (par
  *  levels), the lines below par (par minus cupboard), and the active kits with their lines. Only items of the stores classes
  *  (medicines are refused in M22) are returned. Department staff read their own unit; the stock office any unit. Read only. */
 public Map<String, Object> unitHelpers(OperationWorkflow.Actor a, String unit) {
  a.require("m22:request");
  String code = unitCode(unit);
  return store.scoped(a, () -> {
   if (!officeCaller(a)) requireMember(a, code, false);
   String classOk = " AND (i.fields->>'stockClass' IS NULL OR i.fields->>'stockClass' IN (" + CLASSES_SQL + "))";
   var cupboard = jdbc.queryForList("SELECT p.item_id::text AS \"stockItemId\",i.fields->>'sku' AS sku,i.fields->>'title' AS title,i.fields->>'unit' AS unit,"
     + "COALESCE((SELECT sum(b.on_hand-b.reserved-b.held) FROM medicuria_operations.stock_balances b WHERE b.cell_id=i.cell_id"
     + " AND b.facility_id=i.facility_id AND b.item_id=i.id),0) AS available,"
     + "p.par_quantity AS \"parQuantity\","
     + "p.cupboard_quantity AS \"cupboardQuantity\",GREATEST(p.par_quantity-p.cupboard_quantity,0) AS \"belowPar\""
     + " FROM medicuria_operations.stock_par_levels p JOIN medicuria_operations.items i"
     + "  ON i.cell_id=p.cell_id AND i.facility_id=p.facility_id AND i.id=p.item_id"
     + " WHERE p.cell_id=? AND p.facility_id=? AND p.unit_code=? AND p.active" + classOk + " ORDER BY p.item_id LIMIT 500",
     a.cell(), a.facility(), code);
   var kits = jdbc.queryForList("SELECT k.kit_id::text AS \"kitId\",k.name_en AS \"nameEn\",k.name_fr AS \"nameFr\""
     + " FROM medicuria_operations.stock_kits k WHERE k.cell_id=? AND k.facility_id=? AND k.active ORDER BY k.name_en LIMIT 100",
     a.cell(), a.facility());
   List<Map<String, Object>> kitOut = new ArrayList<>();
   for (var k : kits) {
    Map<String, Object> m = new LinkedHashMap<>(k);
    m.put("lines", jdbc.queryForList("SELECT l.item_id::text AS \"stockItemId\",i.fields->>'sku' AS sku,i.fields->>'title' AS title,i.fields->>'unit' AS unit,"
     + "COALESCE((SELECT sum(b.on_hand-b.reserved-b.held) FROM medicuria_operations.stock_balances b WHERE b.cell_id=i.cell_id"
     + " AND b.facility_id=i.facility_id AND b.item_id=i.id),0) AS available,"
      + "l.quantity_per_kit AS quantity"
      + " FROM medicuria_operations.stock_kit_lines l JOIN medicuria_operations.items i"
      + "  ON i.cell_id=l.cell_id AND i.facility_id=l.facility_id AND i.id=l.item_id"
      + " WHERE l.kit_id=?::uuid" + classOk + " ORDER BY l.item_id", k.get("kitId")));
    kitOut.add(m);
   }
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("unitCode", code); out.put("cupboard", cupboard); out.put("kits", kitOut);
   return out;
  });
 }
 /** The request unit the Reception stock page uses: facility setting M22 reception_stock_unit (first code; default RECEPTION).
  *  Read with m22:request so front-desk staff need no stock office permission. */
 public Map<String, Object> receptionUnit(OperationWorkflow.Actor a) {
  a.require("m22:request");
  return store.scoped(a, () -> {
   var codes = FacilitySettings.codes(jdbc, a.cell(), a.facility(), "M22", "reception_stock_unit");
   return Map.<String, Object>of("unitCode", codes.isEmpty() ? "RECEPTION" : codes.iterator().next());
  });
 }
 public List<Map<String, Object>> catalogue(OperationWorkflow.Actor a, String q, int limit) { return catalogue(a, q, limit, 0); }
 /**
  * Items a department may ask for, with the quantity free to give. Needs m22:request. Medicines are left out: they are asked for through the
  * pharmacy.
  */
 public List<Map<String, Object>> catalogue(OperationWorkflow.Actor a, String q, int limit, int offset) {
  a.require("m22:request");
  paged(limit, offset);
  String pattern = q == null || q.isBlank() ? null : like(q.strip());
  return store.scoped(a, () -> jdbc.queryForList(
    "SELECT i.id::text AS \"stockItemId\",i.fields->>'sku' AS sku,i.fields->>'title' AS title,i.fields->>'unit' AS unit,"
    + "COALESCE(i.fields->>'stockClass','GENERAL_SUPPLIES') AS \"stockClass\","
    + "COALESCE((SELECT sum(b.on_hand-b.reserved-b.held) FROM medicuria_operations.stock_balances b "
    + " LEFT JOIN medicuria_operations.stock_lots l ON l.cell_id=b.cell_id AND l.facility_id=b.facility_id AND l.item_id=b.item_id AND l.lot_code=b.lot_code "
    + " WHERE b.cell_id=i.cell_id AND b.facility_id=i.facility_id AND b.item_id=i.id AND (l.expiry_date IS NULL OR l.expiry_date>=medicuria_operations.hospital_today())),0) AS available "
    + "FROM medicuria_operations.items i "
    + "WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M22' AND i.record_type='STOCK_ITEM' "
    + "AND (i.fields->>'medication' IS NULL OR i.fields->>'medication'='false') "
    + "AND (i.fields->>'stockClass' IS NULL OR i.fields->>'stockClass' IN (" + CLASSES_SQL + ")) "
    // An item out of use (V1316) is not offered for a new request.
    + "AND NOT EXISTS(SELECT 1 FROM medicuria_operations.stock_retirements z WHERE z.cell_id=i.cell_id AND z.facility_id=i.facility_id AND z.item_id=i.id AND z.restored_at IS NULL) "
    + "AND (?::text IS NULL OR i.fields->>'sku' ILIKE ? OR i.fields->>'title' ILIKE ?) "
    + "ORDER BY i.fields->>'sku',i.fields->>'title',i.id LIMIT ? OFFSET ?",
    a.cell(), a.facility(), pattern, pattern, pattern, limit, offset));
 }
 public List<Map<String, Object>> listRequests(OperationWorkflow.Actor a, String scope, String unit, String status, String q, int limit) { return listRequests(a, scope, unit, status, q, limit, 0); }
 /**
  * Requests of the caller's own units ("mine", m22:request) or of every unit ("queue", stock office only). Costs are shown to the stock office
  * only.
  */
 public List<Map<String, Object>> listRequests(OperationWorkflow.Actor a, String scope, String unit, String status, String q, int limit, int offset) {
  if (!"mine".equals(scope) && !"queue".equals(scope)) throw new WorkflowViolation("invalid_stock_request");
  if ("queue".equals(scope)) requireOffice(a); else a.require("m22:request");
  paged(limit, offset);
  if (status != null && !STATUSES.contains(status)) throw new WorkflowViolation("invalid_stock_request");
  String unitFilter = unit == null || unit.isBlank() ? null : unitCode(unit);
  String pattern = q == null || q.isBlank() ? null : like(q.strip());
  return store.scoped(a, () -> {
   StringBuilder sql = new StringBuilder(
     "SELECT r.request_no AS \"requestNo\",r.unit_code AS \"unitCode\",r.status,r.priority,r.needed_by::text AS \"neededBy\","
     + "r.requested_by::text AS \"requestedBy\",r.created_at::text AS \"createdAt\",r.submitted_at::text AS \"submittedAt\","
     + "(SELECT count(*) FROM medicuria_operations.stock_request_lines l WHERE l.request_id=r.request_id) AS \"lineCount\","
     // The drawn Items cell names the first line and counts the others ("and N more").
     + "(SELECT l.title FROM medicuria_operations.stock_request_lines l WHERE l.request_id=r.request_id ORDER BY l.line_no LIMIT 1) AS \"firstTitle\","
     // Still owed after the first issue, received or not; a line of which nothing was issued counts too. Once a back-order request
     // carries the rest (V1288) this request owes nothing more.
     + "CASE WHEN n.request_no IS NOT NULL THEN 0 ELSE COALESCE((SELECT sum(GREATEST(l.quantity_approved-l.quantity_issued,0)) FROM medicuria_operations.stock_request_lines l "
     + " WHERE l.request_id=r.request_id AND l.quantity_approved IS NOT NULL AND r.issue_ref IS NOT NULL),0) END AS \"backOrderQuantity\","
     + "r.issue_ref AS \"issueRef\",n.request_no AS \"followedBy\",r.back_order_of AS \"backOrderOf\","
     // Drawn state "Part received": confirmed, but less arrived than was approved.
     + "(r.status='RECEIVED' AND EXISTS(SELECT 1 FROM medicuria_operations.stock_request_lines l WHERE l.request_id=r.request_id "
     + " AND l.quantity_received<COALESCE(l.quantity_approved,l.quantity_requested))) AS \"partReceived\","
     + "COALESCE((SELECT string_agg(DISTINCT COALESCE(i.fields->>'stockClass','GENERAL_SUPPLIES'),',') FROM medicuria_operations.stock_request_lines l "
     + " JOIN medicuria_operations.items i ON i.id=l.stock_item_id WHERE l.request_id=r.request_id),'') AS \"stockClasses\","
     // Drawn "Value" of an issue note: the batches handed out at the batch cost, else the item's weighted average. Null when a cost is
     // missing or currencies differ (never a part of the value), and for a department, whose pages show no cost.
     + ("queue".equals(scope) ? "v.value AS \"issuedValueMinor\",v.currency," : "NULL::bigint AS \"issuedValueMinor\",NULL::text AS currency,")
     + "r.version FROM medicuria_operations.stock_requests r LEFT JOIN medicuria_operations.stock_requests n "
     + " ON n.cell_id=r.cell_id AND n.facility_id=r.facility_id AND n.back_order_of=r.request_no "
     + ("queue".equals(scope) ? "LEFT JOIN LATERAL (SELECT CASE WHEN count(*)=count(x.cost) AND count(*)=count(x.currency) AND count(DISTINCT x.currency)=1 THEN round(sum(x.quantity*x.cost))::bigint END AS value,"
      + "CASE WHEN count(*)=count(x.cost) AND count(*)=count(x.currency) AND count(DISTINCT x.currency)=1 THEN min(x.currency) END AS currency FROM ("
      + "SELECT p.quantity,COALESCE(b.unit_cost_minor::numeric,c.weighted_avg_minor) AS cost,trim(COALESCE(b.currency,c.currency)) AS currency"
      + " FROM medicuria_operations.stock_request_picks p JOIN medicuria_operations.stock_request_lines l ON l.request_id=p.request_id AND l.line_no=p.line_no"
      + " LEFT JOIN medicuria_operations.stock_lots b ON b.cell_id=p.cell_id AND b.facility_id=p.facility_id AND b.item_id=l.stock_item_id AND b.lot_code=p.lot_code"
      + " LEFT JOIN medicuria_operations.stock_item_costs c ON c.cell_id=p.cell_id AND c.facility_id=p.facility_id AND c.item_id=l.stock_item_id"
      + " WHERE p.cell_id=r.cell_id AND p.facility_id=r.facility_id AND p.request_id=r.request_id AND p.state='ISSUED') x) v ON true " : "")
     + "WHERE r.cell_id=? AND r.facility_id=?");
   List<Object> params = new ArrayList<>(List.of(a.cell(), a.facility()));
   // A draft belongs to its department until submitted: the stock office queue never lists one (2026-12-20).
   if ("queue".equals(scope)) sql.append(" AND r.status<>'DRAFT'");
   if ("mine".equals(scope)) {
    sql.append(" AND r.unit_code IN (SELECT unit_code FROM medicuria_operations.stock_request_unit_members "
      + "WHERE cell_id=? AND facility_id=? AND actor_id=?)");
    params.add(a.cell()); params.add(a.facility()); params.add(a.actor());
   }
   if (unitFilter != null) { sql.append(" AND r.unit_code=?"); params.add(unitFilter); }
   if (status != null) { sql.append(" AND r.status=?"); params.add(status); }
   if (pattern != null) {
    // Number, unit, reason, or an item on the request: the name and code kept on the line when it was asked for.
    sql.append(" AND (r.request_no ILIKE ? OR r.unit_code ILIKE ? OR r.reason ILIKE ? OR EXISTS (SELECT 1 FROM medicuria_operations.stock_request_lines l "
      + "WHERE l.request_id=r.request_id AND (l.title ILIKE ? OR l.sku ILIKE ?)))");
    for (int i = 0; i < 5; i++) params.add(pattern);
   }
   sql.append(" ORDER BY r.created_at DESC,r.request_no DESC LIMIT ? OFFSET ?");
   params.add(limit); params.add(offset);
   List<Map<String, Object>> out = new ArrayList<>();
   for (var r : jdbc.queryForList(sql.toString(), params.toArray())) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("requestNo", r.get("requestNo")); m.put("unitCode", r.get("unitCode")); m.put("status", r.get("status"));
    m.put("priority", r.get("priority")); m.put("neededBy", r.get("neededBy")); m.put("requestedBy", r.get("requestedBy"));
    m.put("requestedByName", null); m.put("createdAt", r.get("createdAt")); m.put("submittedAt", r.get("submittedAt"));
    m.put("firstTitle", r.get("firstTitle"));
    m.put("lineCount", r.get("lineCount")); m.put("backOrderQuantity", r.get("backOrderQuantity")); m.put("version", r.get("version"));
    m.put("issueRef", r.get("issueRef")); m.put("partReceived", r.get("partReceived")); m.put("followedBy", r.get("followedBy")); m.put("backOrderOf", r.get("backOrderOf"));
    m.put("issuedValueMinor", r.get("issuedValueMinor")); m.put("currency", r.get("currency"));
    // Item classes on the request's lines, for the drawn Category filter (round 3, 2026-12-19).
    String cls = String.valueOf(r.get("stockClasses") == null ? "" : r.get("stockClasses"));
    m.put("stockClasses", cls.isEmpty() ? List.of() : List.of(cls.split(",")));
    out.add(m);
   }
   return out;
  });
 }
 /** Every line handed out to departments with what they confirmed, latest request first: one read for the page "Issued and received". */
 public List<Map<String, Object>> issuedLines(OperationWorkflow.Actor a, ListPage page) {
  requireOffice(a);
  return store.scoped(a, () -> jdbc.queryForList(page.sql("requestNo,title,sku,unitCode",
    "SELECT r.request_no AS \"requestNo\",r.unit_code AS \"unitCode\",r.status,l.title,l.sku,"
    + "l.quantity_issued AS issued,l.quantity_received AS received FROM medicuria_operations.stock_requests r"
    + " JOIN medicuria_operations.stock_request_lines l ON l.request_id=r.request_id"
    + " WHERE r.cell_id=? AND r.facility_id=? AND r.issue_ref IS NOT NULL AND r.status IN('ISSUED','PART_ISSUED','RECEIVED')"
    + " ORDER BY r.created_at DESC,r.request_no DESC,l.line_no"), page.args(a.cell(), a.facility())));
 }
 /** One request. The stock office sees picks and available stock; a department sees only its own requests, and any other answers not_found. */
 public Map<String, Object> getRequest(OperationWorkflow.Actor a, String requestNo) {
  String no = requestNo(requestNo);
  boolean office = officeCaller(a);
  if (!office) a.require("m22:request");
  return store.scoped(a, () -> {
   var r = loadRaw(a, no, false);
   boolean member = isMember(a, (String) r.get("unit_code"));
   if (!office && !member) throw new WorkflowViolation("not_found");
   // The stock office does not see a department's draft until it is submitted (members of the unit still do).
   if (!member && "DRAFT".equals(r.get("status"))) throw new WorkflowViolation("not_found");
   return view(a, no, office);
  });
 }

 // ---------------------------------------------------------------- department writes
 public Map<String, Object> createRequest(OperationWorkflow.Actor a, CreateRequest req) {
  a.require("m22:request");
  return create(a, req, false);
 }
 /** Stock office raises a request for any active unit (drawn "Request what is below par"): m22:reorder instead of unit membership,
  * audited as STOCK_REQUEST_CREATED_BY_OFFICE. Every other rule of a department request (routing, approvals, receipt) is unchanged. */
 Map<String, Object> createForUnitByOffice(OperationWorkflow.Actor a, CreateRequest req) {
  a.require("m22:reorder");
  return create(a, req, true);
 }
 /**
  * Creates a request, as a draft or sent at once. byOffice: the stock office raises it for a unit, without being a member. The approval
  * settings are stamped on the request, so a later change of setting does not move it.
  */
 private Map<String, Object> create(OperationWorkflow.Actor a, CreateRequest req, boolean byOffice) {
  if (req == null) throw new WorkflowViolation("invalid_stock_request");
  String unit = unitCode(req.unitCode());
  String prio = priority(req.priority());
  String why = reason(req.reason(), "invalid_stock_request");
  LocalDate needed = neededBy(req.neededBy());
  List<LineInput> lines = checkedLines(req.lines());
  requireCommand(req.commandId());
  String hash = sha((byOffice ? "office-create|" : "create|") + unit + "|" + needed + "|" + prio + "|" + why + "|" + linesHash(lines) + "|" + req.submit());
  return store.scoped(a, () -> {
   ensureUnits(a);
   String replay = replayNo(a, req.commandId(), hash);
   if (replay != null && !replay.isEmpty()) return view(a, replay, officeCaller(a));
   if (byOffice) {
    Long known = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_request_units WHERE cell_id=? AND facility_id=?"
      + " AND unit_code=? AND active", Long.class, a.cell(), a.facility(), unit);
    if (known == null || known != 1) throw new WorkflowViolation("not_found");
   } else {
    requireMember(a, unit, false);
    requireLaboratoryAllowed(a, unit); // department raise only; the stock office raising for the laboratory is not a laboratory request
   }
   if (needed.isBefore(today())) throw new WorkflowViolation("invalid_stock_request");
   var items = guardLines(lines);
   boolean headReq = settingOn(a, SETTING_HEAD);
   boolean officeReq = settingOn(a, SETTING_OFFICE);
   boolean receiptOther = settingOn(a, SETTING_RECEIPT_OTHER);
   String status = req.submit() ? route(headReq, officeReq, false) : "DRAFT";
   String no = nextRequestNo(a);
   UUID requestId = UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.stock_requests (request_id,cell_id,facility_id,request_no,unit_code,status,priority,"
     + "needed_by,reason,approval_required,head_approval_required,receipt_by_other_required,requested_by,submitted_at,version) "
     + "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,CASE WHEN ? IN ('DRAFT','HEAD_APPROVAL') THEN NULL ELSE clock_timestamp() END,1)",
     requestId, a.cell(), a.facility(), no, unit, status, prio, java.sql.Date.valueOf(needed), why,
     officeReq, headReq, receiptOther, a.actor(), status);
   insertLines(a, requestId, lines, items);
   if ("APPROVED".equals(status)) approveAllLines(requestId);
   event(a, requestId, "CREATED", null, status, byOffice ? "Raised by the stock office" : null, req.commandId());
   claimCommand(a, req.commandId(), hash, no, "CREATED");
   audit(a, byOffice ? "STOCK_REQUEST_CREATED_BY_OFFICE" : "STOCK_REQUEST_CREATED", null, status, req.commandId(), no, hash);
   return view(a, no, officeCaller(a));
  });
 }
 /** Governed M22 settings (V1955): 1 = a part written on a repair asks the stores for it; the department the stores give it to. */
 static final String PART_ASKS = "work_order_part_asks_stores", PART_UNIT = "work_order_part_unit";
 /**
  * A part written on a work order, in the transaction of that line: who may write it is checked there (m23:pm_record). The part is a stock item when its code
  * or its name is the one written, and it is the only such item. What the maintenance department already holds is used from its own book; the rest is an
  * ordinary request, with the approvals of every request, and the stores' stock goes down once, when they issue it. A part of a unit goes out as a whole.
  * Answers ASKED (with requestNo), FROM_DEPARTMENT, NOT_A_STOCK_ITEM or OFF.
  */
 Map<String, Object> partOfRepair(OperationWorkflow.Actor a, UUID workOrder, String repair, UUID usage, String part, java.math.BigDecimal quantity, UUID command) {
  if (!settingOn(a, PART_ASKS)) return Map.of("stores", "OFF");
  var found = jdbc.queryForList("SELECT id FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND module_id='M22' AND record_type='STOCK_ITEM' "
    + "AND COALESCE(NULLIF(fields->>'stockClass',''),'GENERAL_SUPPLIES') IN (" + CLASSES_SQL + ") AND COALESCE(fields->>'medication','')<>'true' "
    + "AND " + plain("?::text") + " IN (" + plain("fields->>'sku'") + "," + plain("fields->>'title'") + ") LIMIT 2", UUID.class, a.cell(), a.facility(), part);
  if (found.size() != 1) return Map.of("stores", "NOT_A_STOCK_ITEM");
  UUID item = found.getFirst();
  long whole = quantity.setScale(0, java.math.RoundingMode.CEILING).longValueExact();
  var names = FacilitySettings.codes(jdbc, a.cell(), a.facility(), "M22", PART_UNIT);
  String unit = names.isEmpty() ? "MAINTENANCE" : unitCode(new TreeSet<>(names).getFirst());
  ensureUnits(a);
  jdbc.update("INSERT INTO medicuria_operations.stock_request_units (cell_id,facility_id,unit_code,name_en,name_fr,active) VALUES (?,?,?,?,?,true) ON CONFLICT DO NOTHING",
    a.cell(), a.facility(), unit, "MAINTENANCE".equals(unit) ? "Maintenance" : unit, "MAINTENANCE".equals(unit) ? "Maintenance" : unit);
  if (DepartmentStockService.usedOnRepair(jdbc, a, unit, item, whole, repair, false)) return Map.of("stores", "FROM_DEPARTMENT", "quantity", whole);
  UUID step = StockOfficeFormsService.stepCommand(command, "part-of-repair"), request = UUID.randomUUID();
  List<LineInput> lines = List.of(new LineInput(item, whole));
  var items = guardLines(lines);
  boolean head = settingOn(a, SETTING_HEAD), office = settingOn(a, SETTING_OFFICE);
  String status = route(head, office, false), no = nextRequestNo(a), why = "Part for the repair: " + repair, hash = sha("part-of-repair|" + usage + "|" + linesHash(lines));
  jdbc.update("INSERT INTO medicuria_operations.stock_requests (request_id,cell_id,facility_id,request_no,unit_code,status,priority,needed_by,reason,"
    + "approval_required,head_approval_required,receipt_by_other_required,requested_by,submitted_at,version,work_order_ref,part_usage_ref) "
    + "VALUES (?,?,?,?,?,?,'ROUTINE',?,?,?,?,?,?,CASE WHEN ?='HEAD_APPROVAL' THEN NULL ELSE clock_timestamp() END,1,?,?)",
    request, a.cell(), a.facility(), no, unit, status, java.sql.Date.valueOf(today()), why.length() > 500 ? why.substring(0, 500) : why,
    office, head, settingOn(a, SETTING_RECEIPT_OTHER), a.actor(), status, workOrder, usage);
  insertLines(a, request, lines, items);
  if ("APPROVED".equals(status)) approveAllLines(request);
  event(a, request, "CREATED", null, status, "Part of a repair", step);
  audit(a, "STOCK_REQUEST_CREATED", null, status, step, no, hash);
  return Map.of("stores", "ASKED", "requestNo", no, "quantity", whole);
 }
 /** A code or a name as it is compared: capitals, and one dash for anything that is not a letter or a digit (the maintenance page writes it so). */
 private static String plain(String sql) { return "btrim(upper(regexp_replace(" + sql + ",'[^[:alnum:]]+','-','g')),'-')"; }
 /** Replaces the content of a draft. Needs m22:request; only its author may do it. */
 public Map<String, Object> saveDraft(OperationWorkflow.Actor a, String requestNo, DraftRequest req) {
  a.require("m22:request");
  String no = requestNo(requestNo);
  if (req == null) throw new WorkflowViolation("invalid_stock_request");
  String prio = priority(req.priority());
  String why = reason(req.reason(), "invalid_stock_request");
  LocalDate needed = neededBy(req.neededBy());
  List<LineInput> lines = checkedLines(req.lines());
  requireCommand(req.commandId());
  requireVersion(req.expectedVersion());
  String hash = sha("draft|" + no + "|" + req.expectedVersion() + "|" + needed + "|" + prio + "|" + why + "|" + linesHash(lines));
  return store.scoped(a, () -> {
   var r = loadRaw(a, no, true);
   String replay = replayNo(a, req.commandId(), hash);
   if (replay != null) return view(a, no, officeCaller(a));
   requireMember(a, (String) r.get("unit_code"), false);
   if (!"DRAFT".equals(r.get("status"))) throw new WorkflowViolation("invalid_transition");
   // Only the author edits or submits their draft (2026-12-20); colleagues of the unit can still read or cancel it.
   if (!a.actor().equals(r.get("requested_by"))) throw new WorkflowViolation("not_draft_author");
   if (num(r.get("version")) != req.expectedVersion()) throw new WorkflowViolation("stale_version");
   if (needed.isBefore(today())) throw new WorkflowViolation("invalid_stock_request");
   var items = guardLines(lines);
   UUID requestId = (UUID) r.get("request_id");
   if (jdbc.update("UPDATE medicuria_operations.stock_requests SET needed_by=?,priority=?,reason=?,version=version+1,"
     + "updated_at=clock_timestamp() WHERE request_id=? AND version=?",
     java.sql.Date.valueOf(needed), prio, why, requestId, req.expectedVersion()) != 1)
    throw new WorkflowViolation("stale_version");
   jdbc.update("DELETE FROM medicuria_operations.stock_request_lines WHERE request_id=?", requestId);
   insertLines(a, requestId, lines, items);
   event(a, requestId, "DRAFT_SAVED", "DRAFT", "DRAFT", null, req.commandId());
   claimCommand(a, req.commandId(), hash, no, "DRAFT_SAVED");
   audit(a, "STOCK_REQUEST_DRAFT_SAVED", "DRAFT", "DRAFT", req.commandId(), no, hash);
   return view(a, no, officeCaller(a));
  });
 }
 /** Sends a draft. Needs m22:request; only its author may do it. The items are checked again, and the settings of today decide who approves. */
 public Map<String, Object> submitRequest(OperationWorkflow.Actor a, String requestNo, VersionedCommand req) {
  a.require("m22:request");
  String no = requestNo(requestNo);
  if (req == null) throw new WorkflowViolation("invalid_stock_request");
  requireCommand(req.commandId());
  requireVersion(req.expectedVersion());
  String hash = sha("submit|" + no + "|" + req.expectedVersion());
  return store.scoped(a, () -> {
   var r = loadRaw(a, no, true);
   String replay = replayNo(a, req.commandId(), hash);
   if (replay != null) return view(a, no, officeCaller(a));
   requireMember(a, (String) r.get("unit_code"), false);
   if (!"DRAFT".equals(r.get("status"))) throw new WorkflowViolation("invalid_transition");
   // Only the author edits or submits their draft (2026-12-20); colleagues of the unit can still read or cancel it.
   if (!a.actor().equals(r.get("requested_by"))) throw new WorkflowViolation("not_draft_author");
   if (num(r.get("version")) != req.expectedVersion()) throw new WorkflowViolation("stale_version");
   if (((java.sql.Date) r.get("needed_by")).toLocalDate().isBefore(today()))
    throw new WorkflowViolation("invalid_stock_request");
   requireLaboratoryAllowed(a, (String) r.get("unit_code")); // a laboratory draft kept from before the switch-off is not sent either
   UUID requestId = (UUID) r.get("request_id");
   for (var l : loadLines(requestId)) guardItem(loadItem((UUID) l.get("stock_item_id"), false));
   boolean headReq = settingOn(a, SETTING_HEAD);
   boolean officeReq = settingOn(a, SETTING_OFFICE);
   boolean receiptOther = settingOn(a, SETTING_RECEIPT_OTHER);
   String status = route(headReq, officeReq, false);
   if (jdbc.update("UPDATE medicuria_operations.stock_requests SET status=?,approval_required=?,head_approval_required=?,"
     + "receipt_by_other_required=?,submitted_at=CASE WHEN ?='HEAD_APPROVAL' THEN NULL ELSE clock_timestamp() END,"
     + "version=version+1,updated_at=clock_timestamp() WHERE request_id=? AND version=?",
     status, officeReq, headReq, receiptOther, status,
     requestId, req.expectedVersion()) != 1) throw new WorkflowViolation("stale_version");
   if ("APPROVED".equals(status)) approveAllLines(requestId);
   event(a, requestId, "SUBMITTED", "DRAFT", status, null, req.commandId());
   claimCommand(a, req.commandId(), hash, no, "SUBMITTED");
   audit(a, "STOCK_REQUEST_SUBMITTED", "DRAFT", status, req.commandId(), no, hash);
   return view(a, no, officeCaller(a));
  });
 }
 /** Cancels a request with a reason. Needs m22:request and membership of the unit. Refused once stock has been picked. */
 public Map<String, Object> cancelRequest(OperationWorkflow.Actor a, String requestNo, CancelRequest req) {
  a.require("m22:request");
  String no = requestNo(requestNo);
  if (req == null) throw new WorkflowViolation("invalid_stock_request");
  String why = reason(req.reason(), "invalid_stock_request");
  requireCommand(req.commandId());
  requireVersion(req.expectedVersion());
  String hash = sha("cancel|" + no + "|" + req.expectedVersion() + "|" + why);
  return store.scoped(a, () -> {
   var r = loadRaw(a, no, true);
   String replay = replayNo(a, req.commandId(), hash);
   if (replay != null) return view(a, no, officeCaller(a));
   requireMember(a, (String) r.get("unit_code"), false);
   String status = (String) r.get("status");
   if (Set.of("PICKED", "ISSUED", "PART_ISSUED", "RECEIVED").contains(status))
    throw new WorkflowViolation("cancel_after_picking_denied");
   if (!Set.of("DRAFT", "HEAD_APPROVAL", "SUBMITTED", "APPROVED").contains(status))
    throw new WorkflowViolation("invalid_transition");
   if (num(r.get("version")) != req.expectedVersion()) throw new WorkflowViolation("stale_version");
   UUID requestId = (UUID) r.get("request_id");
   if (jdbc.update("UPDATE medicuria_operations.stock_requests SET status='CANCELLED',cancelled_by=?,cancelled_at=clock_timestamp(),"
     + "cancel_reason=?,version=version+1,updated_at=clock_timestamp() WHERE request_id=? AND version=?",
     a.actor(), why, requestId, req.expectedVersion()) != 1) throw new WorkflowViolation("stale_version");
   event(a, requestId, "CANCELLED", status, "CANCELLED", why, req.commandId());
   claimCommand(a, req.commandId(), hash, no, "CANCELLED");
   audit(a, "STOCK_REQUEST_CANCELLED", status, "CANCELLED", req.commandId(), no, hash);
   return view(a, no, officeCaller(a));
  });
 }
 /**
  * The unit head approves or rejects. Needs m22:request and the role of head; never on their own request. An approval goes to the stock office,
  * or straight to picking when the office need not approve.
  */
 public Map<String, Object> headDecision(OperationWorkflow.Actor a, String requestNo, HeadDecisionRequest req) {
  a.require("m22:request");
  String no = requestNo(requestNo);
  if (req == null || req.decision() == null || !Set.of("APPROVE", "REJECT").contains(req.decision()))
   throw new WorkflowViolation("invalid_stock_request");
  boolean approve = "APPROVE".equals(req.decision());
  String why = approve ? note(req.reason()) : reason(req.reason(), "invalid_stock_request");
  requireCommand(req.commandId());
  requireVersion(req.expectedVersion());
  String hash = sha("head|" + no + "|" + req.expectedVersion() + "|" + req.decision() + "|" + (why == null ? "" : why));
  return store.scoped(a, () -> {
   var r = loadRaw(a, no, true);
   String replay = replayNo(a, req.commandId(), hash);
   if (replay != null) return view(a, no, officeCaller(a));
   requireMember(a, (String) r.get("unit_code"), true);
   if (!"HEAD_APPROVAL".equals(r.get("status"))) throw new WorkflowViolation("invalid_transition");
   if (num(r.get("version")) != req.expectedVersion()) throw new WorkflowViolation("stale_version");
   boolean alone = a.actor().equals(r.get("requested_by"));
   if (alone && !oneMayDecide(a)) throw new WorkflowViolation("self_approval_denied");
   UUID requestId = (UUID) r.get("request_id");
   if (approve) {
    String status = flag(r, "approval_required") ? "SUBMITTED" : "APPROVED";
    if (jdbc.update("UPDATE medicuria_operations.stock_requests SET status=?,head_approved_by=?,head_approved_at=clock_timestamp(),"
      + "submitted_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp() WHERE request_id=? AND version=?",
      status, a.actor(), requestId, req.expectedVersion()) != 1) throw new WorkflowViolation("stale_version");
    if ("APPROVED".equals(status)) approveAllLines(requestId);
    event(a, requestId, "HEAD_APPROVED", "HEAD_APPROVAL", status, why, req.commandId());
    claimCommand(a, req.commandId(), hash, no, "HEAD_APPROVED");
    audit(a, "STOCK_REQUEST_HEAD_APPROVED", "HEAD_APPROVAL", status, req.commandId(), no, hash);
    if (alone) auditRow(a, "STOCK_REQUEST_HEAD_APPROVED_WITHOUT_SECOND_PERSON", "HEAD_APPROVAL", status, req.commandId(), no, "one-person|" + hash);
   } else {
    if (jdbc.update("UPDATE medicuria_operations.stock_requests SET status='REJECTED',rejected_by=?,rejected_at=clock_timestamp(),"
      + "rejection_reason=?,version=version+1,updated_at=clock_timestamp() WHERE request_id=? AND version=?",
      a.actor(), why, requestId, req.expectedVersion()) != 1) throw new WorkflowViolation("stale_version");
    event(a, requestId, "HEAD_REJECTED", "HEAD_APPROVAL", "REJECTED", why, req.commandId());
    claimCommand(a, req.commandId(), hash, no, "HEAD_REJECTED");
    audit(a, "STOCK_REQUEST_HEAD_REJECTED", "HEAD_APPROVAL", "REJECTED", req.commandId(), no, hash);
    if (alone) auditRow(a, "STOCK_REQUEST_HEAD_REJECTED_WITHOUT_SECOND_PERSON", "HEAD_APPROVAL", "REJECTED", req.commandId(), no, "one-person|" + hash);
    tellAsker(a, r, no, false, why, req.commandId());
   }
   return view(a, no, officeCaller(a));
  });
 }
 /**
  * The department confirms what arrived. Needs m22:request and membership of the unit. A line left out counts as nothing received; less than
  * was issued needs a reason and opens an enquiry. Can be done once.
  */
 public Map<String, Object> confirmReceipt(OperationWorkflow.Actor a, String requestNo, ReceiptRequest req) {
  a.require("m22:request");
  String no = requestNo(requestNo);
  if (req == null || req.lines() == null || req.lines().isEmpty()) throw new WorkflowViolation("invalid_stock_request");
  String shortWhy = note(req.shortReason());
  requireCommand(req.commandId());
  requireVersion(req.expectedVersion());
  Map<Long, Long> wanted = new TreeMap<>();
  for (ReceiptLine l : req.lines()) {
   if (l == null || l.lineNo() < 1 || l.quantityReceived() < 0 || wanted.put(l.lineNo(), l.quantityReceived()) != null)
    throw new WorkflowViolation("invalid_stock_request");
  }
  String hash = sha("receipt|" + no + "|" + req.expectedVersion() + "|" + wanted + "|" + (shortWhy == null ? "" : shortWhy));
  return store.scoped(a, () -> {
   var r = loadRaw(a, no, true);
   String replay = replayNo(a, req.commandId(), hash);
   if (replay != null) return view(a, no, officeCaller(a));
   requireMember(a, (String) r.get("unit_code"), false);
   String status = (String) r.get("status");
   if (!Set.of("ISSUED", "PART_ISSUED").contains(status)) throw new WorkflowViolation("invalid_transition");
   if (num(r.get("version")) != req.expectedVersion()) throw new WorkflowViolation("stale_version");
   if (flag(r, "receipt_by_other_required") && a.actor().equals(r.get("issued_by")))
    throw new WorkflowViolation("receipt_by_issuer_denied");
   UUID requestId = (UUID) r.get("request_id");
   Map<Long, Long> received = new TreeMap<>(wanted);
   boolean shortDelivery = false;
   for (var l : loadLines(requestId)) {
    long lineNo = num(l.get("line_no"));
    long issued = num(l.get("quantity_issued"));
    long got = received.getOrDefault(lineNo, 0L);
    if (wanted.containsKey(lineNo) && got > issued) throw new WorkflowViolation("invalid_stock_request");
    if (got < issued) shortDelivery = true;
    jdbc.update("UPDATE medicuria_operations.stock_request_lines SET quantity_received=? WHERE request_id=? AND line_no=?",
      got, requestId, lineNo);
    // What arrived goes into the stock of the department and its book (V1850), whether or not the item has a par level there; the cupboard figure of a
    // par level is that quantity, and PostgreSQL keeps the two equal. A receipt is final, so it counts once.
    if (got > 0) DepartmentStockService.receivedItem(jdbc, a, (String) r.get("unit_code"), (UUID) l.get("stock_item_id"), (String) l.get("title"),
      (String) l.get("unit"), got, no);
    // The part of a repair was written there as used: it enters the book and leaves it, so it does not stay on paper in a cupboard (V1955).
    if (got > 0 && r.get("work_order_ref") != null) DepartmentStockService.usedOnRepair(jdbc, a, (String) r.get("unit_code"), (UUID) l.get("stock_item_id"), got, no, true);
   }
   for (Long lineNo : wanted.keySet()) {
    Boolean known = jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.stock_request_lines "
      + "WHERE request_id=? AND line_no=?)", Boolean.class, requestId, lineNo);
    if (!Boolean.TRUE.equals(known)) throw new WorkflowViolation("invalid_stock_request");
   }
   if (shortDelivery && (shortWhy == null || shortWhy.length() < 5)) throw new WorkflowViolation("short_reason_required");
   if (jdbc.update("UPDATE medicuria_operations.stock_requests SET status='RECEIVED',received_by=?,received_at=clock_timestamp(),"
     + "short_reason=?,version=version+1,updated_at=clock_timestamp() WHERE request_id=? AND version=?",
     a.actor(), shortDelivery ? shortWhy : null, requestId, req.expectedVersion()) != 1)
    throw new WorkflowViolation("stale_version");
   if (shortDelivery) openEnquiries(a, requestId, (String) r.get("issue_ref"), shortWhy);
   event(a, requestId, "RECEIVED", status, "RECEIVED", shortDelivery ? shortWhy : null, req.commandId());
   claimCommand(a, req.commandId(), hash, no, "RECEIVED");
   audit(a, "STOCK_REQUEST_RECEIVED", status, "RECEIVED", req.commandId(), no, hash);
   return view(a, no, officeCaller(a));
  });
 }

 /** Drawn: each line that arrived short opens an enquiry under Adjustments. The stock already left the store at issue, so no balance moves.
  *  The receipt's own audit and outbox rows, in the same transaction, cover it (the received quantities are in their digest). */
 private void openEnquiries(OperationWorkflow.Actor a, UUID requestId, String issueRef, String why) {
  for (var l : loadLines(requestId)) {
   long issued = num(l.get("quantity_issued")), missing = issued - num(l.get("quantity_received"));
   if (missing < 1) continue;
   var picks = jdbc.queryForList("SELECT lot_code,bin_code FROM medicuria_operations.stock_request_picks WHERE request_id=? AND line_no=? "
     + "AND state='ISSUED' ORDER BY picked_at,pick_id LIMIT 1", requestId, l.get("line_no"));
   jdbc.update("INSERT INTO medicuria_operations.stock_request_short_deliveries (enquiry_id,cell_id,facility_id,request_id,line_no,stock_item_id,"
     + "lot_code,bin_code,issue_ref,quantity_issued,quantity_missing,reason,reported_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
     UUID.randomUUID(), a.cell(), a.facility(), requestId, l.get("line_no"), l.get("stock_item_id"),
     picks.isEmpty() ? null : picks.getFirst().get("lot_code"), picks.isEmpty() ? null : picks.getFirst().get("bin_code"),
     issueRef, issued, missing, why, a.actor());
  }
 }

 // ---------------------------------------------------------------- stock office writes
 private static final String SHORT_SQL = "SELECT s.enquiry_id::text AS \"enquiryId\"," + SecondPerson.own("s", SecondPerson.REQUEST) + "r.request_no AS \"requestNo\",r.unit_code AS \"unitCode\","
   + "s.line_no AS \"lineNo\",s.stock_item_id::text AS \"stockItemId\",l.sku,l.title,l.unit,s.lot_code AS lot,s.bin_code AS bin,"
   + "s.issue_ref AS \"issueRef\",s.quantity_issued AS \"quantityIssued\",s.quantity_missing AS \"quantityMissing\",s.reason,s.state,"
   + "s.reported_by::text AS \"reportedBy\",s.reported_at::text AS \"reportedAt\",s.closed_by::text AS \"closedBy\","
   + "s.closed_at::text AS \"closedAt\",s.finding FROM medicuria_operations.stock_request_short_deliveries s "
   + "JOIN medicuria_operations.stock_requests r ON r.request_id=s.request_id "
   + "JOIN medicuria_operations.stock_request_lines l ON l.request_id=s.request_id AND l.line_no=s.line_no "
   + "WHERE s.cell_id=? AND s.facility_id=? ";
 /** Short deliveries, the open ones first (drawn Adjustments page, state Open). */
 public List<Map<String, Object>> shortDeliveries(OperationWorkflow.Actor a, int limit, int offset) {
  requireOffice(a);
  paged(limit, offset);
  return store.scoped(a, () -> jdbc.queryForList(SHORT_SQL + "ORDER BY (s.state='CLOSED'),s.reported_at DESC,s.enquiry_id LIMIT ? OFFSET ?",
    a.cell(), a.facility(), limit, offset));
 }
 public record CloseEnquiryRequest(String finding, UUID commandId) {}
 /** Drawn "Close enquiry": what was found, by a person other than the one who reported it (or the same one, stock_request_needs_second_person = 0). Same permission as deciding an adjustment. */
 public Map<String, Object> closeShortDelivery(OperationWorkflow.Actor asker, UUID enquiryId, CloseEnquiryRequest req) {
  // Who may decide is the hospital's pick of jobs (M22 stock_decision_approvers), no longer the one right m22:adjust.
  var a = StockApprovers.decider(store, jdbc, asker, StockApprovers.DECISION);
  if (enquiryId == null || req == null) throw new WorkflowViolation("invalid_stock_request");
  String finding = reason(req.finding(), "invalid_stock_request");
  requireCommand(req.commandId());
  String hash = sha("short-close|" + enquiryId + "|" + finding);
  return store.scoped(a, () -> {
   var rows = jdbc.queryForList("SELECT s.state,s.reported_by,r.request_no FROM medicuria_operations.stock_request_short_deliveries s "
     + "JOIN medicuria_operations.stock_requests r ON r.request_id=s.request_id WHERE s.cell_id=? AND s.facility_id=? AND s.enquiry_id=? FOR UPDATE OF s",
     a.cell(), a.facility(), enquiryId);
   if (rows.size() != 1) throw new WorkflowViolation("not_found");
   String no = (String) rows.getFirst().get("request_no");
   if (replayNo(a, req.commandId(), hash) == null) {
    if (!"OPEN".equals(rows.getFirst().get("state"))) throw new WorkflowViolation("invalid_transition");
    boolean alone = a.actor().equals(rows.getFirst().get("reported_by"));
    if (alone && !oneMayDecide(a)) throw new WorkflowViolation("self_approval_denied");
    jdbc.update("UPDATE medicuria_operations.stock_request_short_deliveries SET state='CLOSED',closed_by=?,closed_at=clock_timestamp(),finding=? "
      + "WHERE enquiry_id=?", a.actor(), finding, enquiryId);
    claimCommand(a, req.commandId(), hash, no, "SHORT_DELIVERY_CLOSED");
    audit(a, "STOCK_SHORT_DELIVERY_CLOSED", "OPEN", "CLOSED", req.commandId(), no, hash);
    if (alone) auditRow(a, "STOCK_SHORT_DELIVERY_CLOSED_WITHOUT_SECOND_PERSON", "OPEN", "CLOSED", req.commandId(), no, "one-person|" + hash);
   }
   return jdbc.queryForMap(SHORT_SQL + "AND s.enquiry_id=?", a.cell(), a.facility(), enquiryId);
  });
 }

 /**
  * Drawn "Create back-order": once the department has confirmed the first delivery, the quantity approved but never issued becomes a new
  * request, already approved by the same person, so it reaches the picking queue. The first request stays as it was received. While the
  * first delivery is not yet confirmed (PART_ISSUED) the rest is picked on the request itself, as before.
  */
 public Map<String, Object> createBackOrder(OperationWorkflow.Actor a, String requestNo, VersionedCommand req) {
  if (!a.permissions().contains("m22:reserve") && !a.permissions().contains("m22:approve")) throw new WorkflowViolation("permission_denied");
  String no = requestNo(requestNo);
  if (req == null) throw new WorkflowViolation("invalid_stock_request");
  requireCommand(req.commandId());
  requireVersion(req.expectedVersion());
  String hash = sha("back-order|" + no + "|" + req.expectedVersion());
  return store.scoped(a, () -> {
   // The lock on the first request makes two people creating its back-order wait for each other; V1288 also keeps it to one.
   var r = loadRaw(a, no, true);
   String replay = replayNo(a, req.commandId(), hash);
   if (replay != null && !replay.isEmpty()) return view(a, replay, true);
   if (!"RECEIVED".equals(r.get("status"))) throw new WorkflowViolation("invalid_transition");
   if (num(r.get("version")) != req.expectedVersion()) throw new WorkflowViolation("stale_version");
   Long followed = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_requests WHERE cell_id=? AND facility_id=? AND back_order_of=?",
     Long.class, a.cell(), a.facility(), no);
   if (followed != null && followed > 0) throw new WorkflowViolation("back_order_exists");
   UUID first = (UUID) r.get("request_id");
   List<Map<String, Object>> owed = new ArrayList<>();
   for (var l : loadLines(first))
    if (l.get("quantity_approved") != null && num(l.get("quantity_approved")) > num(l.get("quantity_issued"))) {
     guardItem(loadItem((UUID) l.get("stock_item_id"), false));
     owed.add(l);
    }
   if (owed.isEmpty()) throw new WorkflowViolation("invalid_transition");
   String next = nextRequestNo(a);
   UUID id = UUID.randomUUID();
   // Asked by, approved by and the stamped rules come from the first request: the approver already allowed this quantity.
   jdbc.update("INSERT INTO medicuria_operations.stock_requests (request_id,cell_id,facility_id,request_no,unit_code,status,priority,needed_by,reason,"
     + "approval_required,head_approval_required,receipt_by_other_required,requested_by,submitted_at,head_approved_by,head_approved_at,approved_by,"
     + "approved_at,back_order_of,version) SELECT ?::uuid,cell_id,facility_id,?::varchar,unit_code,'APPROVED',priority,medicuria_operations.hospital_today(),?::varchar,"
     + "approval_required,head_approval_required,receipt_by_other_required,requested_by,clock_timestamp(),head_approved_by,head_approved_at,"
     + "approved_by,approved_at,request_no,1 FROM medicuria_operations.stock_requests WHERE request_id=?", id, next, "Back-order of " + no, first);
   int n = 1;
   for (var l : owed) {
    long left = num(l.get("quantity_approved")) - num(l.get("quantity_issued"));
    jdbc.update("INSERT INTO medicuria_operations.stock_request_lines (cell_id,facility_id,request_id,line_no,stock_item_id,sku,title,unit,"
      + "quantity_requested,quantity_approved) VALUES (?,?,?,?,?,?,?,?,?,?)", a.cell(), a.facility(), id, n++, l.get("stock_item_id"),
      l.get("sku"), l.get("title"), l.get("unit"), left, left);
   }
   event(a, id, "CREATED", null, "APPROVED", "Back-order of " + no, req.commandId());
   // No history event on the first request: its last RECEIVED event names who confirmed the receipt. The link is back_order_of.
   claimCommand(a, req.commandId(), hash, next, "BACK_ORDER_CREATED");
   audit(a, "STOCK_REQUEST_BACK_ORDER_CREATED", null, "APPROVED", req.commandId(), next, hash);
   return view(a, next, true);
  });
 }

 /**
  * The stock office approves, whole or in part. Needs m22:approve; never on their own request. A line left out is approved as asked, a line
  * cannot be raised, and at least one unit must be approved.
  */
 public Map<String, Object> approveRequest(OperationWorkflow.Actor a, String requestNo, ApproveRequest req) {
  a.require("m22:approve");
  String no = requestNo(requestNo);
  if (req == null || req.lines() == null || req.lines().isEmpty()) throw new WorkflowViolation("invalid_stock_request");
  String whole = note(req.note());
  requireCommand(req.commandId());
  requireVersion(req.expectedVersion());
  Map<Long, ApproveLine> wanted = new TreeMap<>();
  for (ApproveLine l : req.lines()) {
   if (l == null || l.lineNo() < 1 || l.approvedQuantity() < 0 || wanted.put(l.lineNo(), l) != null)
    throw new WorkflowViolation("invalid_stock_request");
   note(l.note());
  }
  String hash = sha("approve|" + no + "|" + req.expectedVersion() + "|" + wanted + "|" + (whole == null ? "" : whole));
  return store.scoped(a, () -> {
   var r = loadRaw(a, no, true);
   String replay = replayNo(a, req.commandId(), hash);
   if (replay != null) return view(a, no, true);
   if (!"SUBMITTED".equals(r.get("status"))) throw new WorkflowViolation("invalid_transition");
   if (num(r.get("version")) != req.expectedVersion()) throw new WorkflowViolation("stale_version");
   boolean alone = a.actor().equals(r.get("requested_by"));
   if (alone && !oneMayDecide(a)) throw new WorkflowViolation("self_approval_denied");
   UUID requestId = (UUID) r.get("request_id");
   long approvedTotal = 0;
   for (var l : loadLines(requestId)) {
    long lineNo = num(l.get("line_no"));
    ApproveLine w = wanted.get(lineNo);
    long qty = w == null ? num(l.get("quantity_requested")) : w.approvedQuantity();
    if (qty > num(l.get("quantity_requested"))) throw new WorkflowViolation("invalid_stock_request");
    approvedTotal += qty;
    jdbc.update("UPDATE medicuria_operations.stock_request_lines SET quantity_approved=?,approval_note=? "
      + "WHERE request_id=? AND line_no=?", qty, w == null ? null : note(w.note()), requestId, lineNo);
   }
   for (Long lineNo : wanted.keySet()) {
    Boolean known = jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.stock_request_lines "
      + "WHERE request_id=? AND line_no=?)", Boolean.class, requestId, lineNo);
    if (!Boolean.TRUE.equals(known)) throw new WorkflowViolation("invalid_stock_request");
   }
   if (approvedTotal < 1) throw new WorkflowViolation("invalid_stock_request");
   if (jdbc.update("UPDATE medicuria_operations.stock_requests SET status='APPROVED',approved_by=?,approved_at=clock_timestamp(),"
     + "approval_note=?,version=version+1,updated_at=clock_timestamp() WHERE request_id=? AND version=?",
     a.actor(), whole, requestId, req.expectedVersion()) != 1) throw new WorkflowViolation("stale_version");
   event(a, requestId, "APPROVED", "SUBMITTED", "APPROVED", whole, req.commandId());
   claimCommand(a, req.commandId(), hash, no, "APPROVED");
   audit(a, "STOCK_REQUEST_APPROVED", "SUBMITTED", "APPROVED", req.commandId(), no, hash);
   if (alone) auditRow(a, "STOCK_REQUEST_APPROVED_WITHOUT_SECOND_PERSON", "SUBMITTED", "APPROVED", req.commandId(), no, "one-person|" + hash);
   tellAsker(a, r, no, true, whole, req.commandId());
   return view(a, no, true);
  });
 }
 /** Tells the person who asked, in the transaction of the decision. Runs after the replay check, so a repeated command sends nothing. */
 private void tellAsker(OperationWorkflow.Actor a, Map<String, Object> request, String no, boolean approved, String note, UUID commandId) {
  DecisionNotices.tell(messages, a, "M22", commandId, (UUID) request.get("requested_by"), approved, "Stock request / Demande de stock " + no, note);
 }
 /** The stock office rejects a request with a reason. Needs m22:approve; on their own request only where the hospital allows it (stock_request_needs_second_person = 0). */
 public Map<String, Object> rejectRequest(OperationWorkflow.Actor a, String requestNo, RejectRequest req) {
  a.require("m22:approve");
  String no = requestNo(requestNo);
  if (req == null) throw new WorkflowViolation("invalid_stock_request");
  String why = reason(req.reason(), "invalid_stock_request");
  requireCommand(req.commandId());
  requireVersion(req.expectedVersion());
  String hash = sha("reject|" + no + "|" + req.expectedVersion() + "|" + why);
  return store.scoped(a, () -> {
   var r = loadRaw(a, no, true);
   String replay = replayNo(a, req.commandId(), hash);
   if (replay != null) return view(a, no, true);
   if (!"SUBMITTED".equals(r.get("status"))) throw new WorkflowViolation("invalid_transition");
   if (num(r.get("version")) != req.expectedVersion()) throw new WorkflowViolation("stale_version");
   boolean alone = a.actor().equals(r.get("requested_by"));
   if (alone && !oneMayDecide(a)) throw new WorkflowViolation("self_approval_denied");
   UUID requestId = (UUID) r.get("request_id");
   if (jdbc.update("UPDATE medicuria_operations.stock_requests SET status='REJECTED',rejected_by=?,rejected_at=clock_timestamp(),"
     + "rejection_reason=?,version=version+1,updated_at=clock_timestamp() WHERE request_id=? AND version=?",
     a.actor(), why, requestId, req.expectedVersion()) != 1) throw new WorkflowViolation("stale_version");
   event(a, requestId, "REJECTED", "SUBMITTED", "REJECTED", why, req.commandId());
   claimCommand(a, req.commandId(), hash, no, "REJECTED");
   audit(a, "STOCK_REQUEST_REJECTED", "SUBMITTED", "REJECTED", req.commandId(), no, hash);
   if (alone) auditRow(a, "STOCK_REQUEST_REJECTED_WITHOUT_SECOND_PERSON", "SUBMITTED", "REJECTED", req.commandId(), no, "one-person|" + hash);
   tellAsker(a, r, no, false, why, req.commandId());
   return view(a, no, true);
  });
 }

 private record PickWork(long lineNo, UUID itemId, String lot, String bin, long quantity) {}

 /** Proposes which batches to pick: those marked "use first", then the nearest expiry. Needs m22:reserve. Reserves nothing. */
 public List<Map<String, Object>> pickSuggestion(OperationWorkflow.Actor a, String requestNo) {
  a.require("m22:reserve");
  String no = requestNo(requestNo);
  return store.scoped(a, () -> {
   var r = loadRaw(a, no, false);
   String status = (String) r.get("status");
   if (!Set.of("APPROVED", "PART_ISSUED").contains(status)) throw new WorkflowViolation("invalid_transition");
   UUID requestId = (UUID) r.get("request_id");
   List<Map<String, Object>> out = new ArrayList<>();
   for (var l : loadLines(requestId)) {
    if (l.get("quantity_approved") == null) continue;
    long lineNo = num(l.get("line_no"));
    long picked = jdbc.queryForObject("SELECT COALESCE(sum(quantity),0)::bigint FROM medicuria_operations.stock_request_picks "
      + "WHERE request_id=? AND line_no=? AND state='PICKED'", Long.class, requestId, lineNo);
    long remaining = num(l.get("quantity_approved")) - num(l.get("quantity_issued")) - picked;
    if (remaining <= 0) continue;
    UUID itemId = (UUID) l.get("stock_item_id");
    var item = loadItem(itemId, false);
    if (item == null || !"STOCK_ITEM".equals(item.get("record_type"))) continue;
    if (!Set.of("AVAILABLE", "RESERVED").contains(item.get("status"))) continue;
    var lots = jdbc.queryForList("SELECT b.lot_code AS lot,b.bin_code AS bin,b.on_hand-b.reserved-b.held AS available,"
      + "l.expiry_date::text AS \"expiryDate\" FROM medicuria_operations.stock_balances b "
      + "LEFT JOIN medicuria_operations.stock_lots l ON l.cell_id=b.cell_id AND l.facility_id=b.facility_id AND l.item_id=b.item_id AND l.lot_code=b.lot_code "
      + "WHERE b.cell_id=? AND b.facility_id=? AND b.item_id=? AND b.on_hand-b.reserved-b.held>0 "
      + "AND (l.expiry_date IS NULL OR l.expiry_date>=medicuria_operations.hospital_today()) "
      + "ORDER BY COALESCE(l.use_first,false) DESC,l.expiry_date ASC NULLS LAST,b.lot_code,b.bin_code",
      a.cell(), a.facility(), itemId);
    for (var b : lots) {
     if (remaining <= 0) break;
     long take = Math.min(remaining, num(b.get("available")));
     if (take <= 0) continue;
     Map<String, Object> m = new LinkedHashMap<>();
     m.put("lineNo", lineNo); m.put("lot", b.get("lot")); m.put("bin", b.get("bin"));
     m.put("quantity", take); m.put("expiryDate", b.get("expiryDate"));
     out.add(m);
     remaining -= take;
    }
   }
   return out;
  });
 }

 /**
  * Reserves the chosen batches for a request. Needs m22:reserve. Refuses expired batches, more than was approved, more than is free, and any
  * pick while the stores are frozen. The stock stays on the shelf until it is issued.
  */
 public Map<String, Object> pickRequest(OperationWorkflow.Actor a, String requestNo, PickRequest req) {
  a.require("m22:reserve");
  String no = requestNo(requestNo);
  if (req == null || req.picks() == null || req.picks().isEmpty()) throw new WorkflowViolation("invalid_stock_request");
  requireCommand(req.commandId());
  requireVersion(req.expectedVersion());
  Map<String, PickLine> merged = new TreeMap<>();
  for (PickLine p : req.picks()) {
   if (p == null || p.lineNo() < 1 || p.quantity() < 1 || p.quantity() > 1_000_000_000L)
    throw new WorkflowViolation("invalid_stock_request");
   String lot = code(p.lot()), bin = code(p.bin());
   String key = p.lineNo() + "|" + lot + "|" + bin;
   PickLine prev = merged.get(key);
   long qty = prev == null ? p.quantity() : prev.quantity() + p.quantity();
   if (qty > 1_000_000_000L) throw new WorkflowViolation("invalid_stock_request");
   merged.put(key, new PickLine(p.lineNo(), lot, bin, qty));
  }
  String hash = sha("pick|" + no + "|" + req.expectedVersion() + "|" + merged.values());
  return store.scoped(a, () -> {
   var r = loadRaw(a, no, true);
   String replay = replayNo(a, req.commandId(), hash);
   if (replay != null) return view(a, no, true);
   StockControlService.requireNotFrozen(jdbc, a);
   String status = (String) r.get("status");
   if (!Set.of("APPROVED", "PART_ISSUED").contains(status)) throw new WorkflowViolation("invalid_transition");
   if (num(r.get("version")) != req.expectedVersion()) throw new WorkflowViolation("stale_version");
   UUID requestId = (UUID) r.get("request_id");
   Map<Long, Map<String, Object>> lineByNo = new HashMap<>();
   for (var l : loadLines(requestId)) lineByNo.put(num(l.get("line_no")), l);
   Map<Long, Long> alreadyPicked = new HashMap<>();
   for (var p : jdbc.queryForList("SELECT line_no,sum(quantity) AS qty FROM medicuria_operations.stock_request_picks "
     + "WHERE request_id=? AND state='PICKED' GROUP BY line_no", requestId))
    alreadyPicked.put(num(p.get("line_no")), num(p.get("qty")));
   List<PickWork> work = new ArrayList<>();
   Map<Long, Long> cumulative = new HashMap<>();
   for (PickLine p : merged.values()) {
    var line = lineByNo.get(p.lineNo());
    if (line == null || line.get("quantity_approved") == null) throw new WorkflowViolation("invalid_stock_request");
    long remaining = num(line.get("quantity_approved")) - num(line.get("quantity_issued"))
      - alreadyPicked.getOrDefault(p.lineNo(), 0L);
    long total = cumulative.merge(p.lineNo(), p.quantity(), Long::sum);
    if (total > remaining) throw new WorkflowViolation("invalid_stock_request");
    work.add(new PickWork(p.lineNo(), (UUID) line.get("stock_item_id"), p.lot(), p.bin(), p.quantity()));
   }
   // Balances are always locked in this order, so two picks of the same batches wait for each other instead of blocking each other for good.
   work.sort(Comparator.comparing(PickWork::itemId).thenComparing(PickWork::lot).thenComparing(PickWork::bin));
   Set<UUID> items = new TreeSet<>();
   for (PickWork w : work) items.add(w.itemId());
   for (UUID itemId : items) {
    var item = loadItem(itemId, true);
    guardItem(item);
    requireReleased(item);
   }
   int pickSeq = (Integer) r.get("pick_sequence") + 1;
   String pickRef = no + "-P" + pickSeq;
   LocalDate today = today();
   for (PickWork w : work) {
    LocalDate expiry = lotExpiry(w.itemId(), w.lot());
    if (expiry != null && expiry.isBefore(today)) throw new WorkflowViolation("lot_expired");
    var bal = lockBalance(w.itemId(), w.lot(), w.bin());
    if (bal == null) throw new WorkflowViolation("insufficient_available_stock");
    long available = num(bal.get("on_hand")) - num(bal.get("reserved")) - num(bal.get("held"));
    if (available < w.quantity()) throw new WorkflowViolation("insufficient_available_stock");
    if (jdbc.update("UPDATE medicuria_operations.stock_balances SET reserved=reserved+?,version=version+1 "
      + "WHERE item_id=? AND lot_code=? AND bin_code=? AND version=?",
      w.quantity(), w.itemId(), w.lot(), w.bin(), num(bal.get("version"))) != 1)
     throw new WorkflowViolation("stale_stock_balance");
    movement(a, w.itemId(), w.lot(), w.bin(), "RESERVE", w.quantity(), req.commandId(), pickRef);
    jdbc.update("INSERT INTO medicuria_operations.stock_request_picks (pick_id,cell_id,facility_id,request_id,line_no,lot_code,bin_code,"
      + "expiry_date,quantity,state,pick_ref,issue_ref,picked_by,command_id) VALUES (?,?,?,?,?,?,?,?,?,'PICKED',?,NULL,?,?)",
      UUID.randomUUID(), a.cell(), a.facility(), requestId, w.lineNo(), w.lot(), w.bin(),
      expiry == null ? null : java.sql.Date.valueOf(expiry), w.quantity(), pickRef, a.actor(), req.commandId());
   }
   for (UUID itemId : items) bumpItem(a, itemId);
   jdbc.update("UPDATE medicuria_operations.stock_request_lines l SET quantity_picked=(SELECT COALESCE(sum(p.quantity),0) "
     + "FROM medicuria_operations.stock_request_picks p WHERE p.request_id=l.request_id AND p.line_no=l.line_no AND p.state='PICKED') "
     + "WHERE l.request_id=?", requestId);
   if (jdbc.update("UPDATE medicuria_operations.stock_requests SET status='PICKED',picked_by=?,picked_at=clock_timestamp(),"
     + "pick_sequence=?,version=version+1,updated_at=clock_timestamp() WHERE request_id=? AND version=?",
     a.actor(), pickSeq, requestId, req.expectedVersion()) != 1) throw new WorkflowViolation("stale_version");
   event(a, requestId, "PICKED", status, "PICKED", pickRef, req.commandId());
   claimCommand(a, req.commandId(), hash, no, "PICKED");
   audit(a, "STOCK_REQUEST_PICKED", status, "PICKED", req.commandId(), no, hash);
   return view(a, no, true);
  });
 }

 /**
  * Gives back everything picked and not yet issued. Needs m22:reserve. A batch recalled in the meantime goes to held stock, not back to free
  * stock.
  */
 public Map<String, Object> undoPick(OperationWorkflow.Actor a, String requestNo, VersionedCommand req) {
  a.require("m22:reserve");
  String no = requestNo(requestNo);
  if (req == null) throw new WorkflowViolation("invalid_stock_request");
  requireCommand(req.commandId());
  requireVersion(req.expectedVersion());
  String hash = sha("undo-pick|" + no + "|" + req.expectedVersion());
  return store.scoped(a, () -> {
   var r = loadRaw(a, no, true);
   String replay = replayNo(a, req.commandId(), hash);
   if (replay != null) return view(a, no, true);
   StockControlService.requireNotFrozen(jdbc, a);
   if (!"PICKED".equals(r.get("status"))) throw new WorkflowViolation("invalid_transition");
   if (num(r.get("version")) != req.expectedVersion()) throw new WorkflowViolation("stale_version");
   UUID requestId = (UUID) r.get("request_id");
   Map<Long, Map<String, Object>> lineByNo = new HashMap<>();
   for (var l : loadLines(requestId)) lineByNo.put(num(l.get("line_no")), l);
   var picks = jdbc.queryForList("SELECT * FROM medicuria_operations.stock_request_picks WHERE request_id=? AND state='PICKED' "
     + "ORDER BY pick_id FOR UPDATE", requestId);
   if (picks.isEmpty()) throw new WorkflowViolation("invalid_transition");
   Set<UUID> items = new TreeSet<>();
   for (var p : picks) items.add((UUID) lineByNo.get(num(p.get("line_no"))).get("stock_item_id"));
   for (UUID itemId : items) { var item = loadItem(itemId, true); guardItem(item); }
   picks.sort(Comparator.comparing((Map<String, Object> p) -> (UUID) lineByNo.get(num(p.get("line_no"))).get("stock_item_id"))
     .thenComparing(p -> (String) p.get("lot_code")).thenComparing(p -> (String) p.get("bin_code")));
   String pickRef = str(picks.getFirst(), "pick_ref");
   for (var p : picks) {
    UUID itemId = (UUID) lineByNo.get(num(p.get("line_no"))).get("stock_item_id");
    String lot = (String) p.get("lot_code"), bin = (String) p.get("bin_code");
    long qty = num(p.get("quantity"));
    var bal = lockBalance(itemId, lot, bin);
    if (bal == null || num(bal.get("reserved")) < qty) throw new WorkflowViolation("stale_stock_balance");
    if (jdbc.update("UPDATE medicuria_operations.stock_balances SET reserved=reserved-?,version=version+1 "
      + "WHERE item_id=? AND lot_code=? AND bin_code=? AND version=?",
      qty, itemId, lot, bin, num(bal.get("version"))) != 1) throw new WorkflowViolation("stale_stock_balance");
    StockControlService.keepHeldByRecall(jdbc, a, itemId, lot, bin, qty);
    movement(a, itemId, lot, bin, "RELEASE", qty, req.commandId(), pickRef);
    jdbc.update("UPDATE medicuria_operations.stock_request_picks SET state='UNDONE' WHERE pick_id=?", p.get("pick_id"));
   }
   for (UUID itemId : items) bumpItem(a, itemId);
   jdbc.update("UPDATE medicuria_operations.stock_request_lines l SET quantity_picked=(SELECT COALESCE(sum(p.quantity),0) "
     + "FROM medicuria_operations.stock_request_picks p WHERE p.request_id=l.request_id AND p.line_no=l.line_no AND p.state='PICKED') "
     + "WHERE l.request_id=?", requestId);
   boolean anyIssued = loadLines(requestId).stream().anyMatch(l -> num(l.get("quantity_issued")) > 0);
   String status = anyIssued ? "PART_ISSUED" : "APPROVED";
   if (jdbc.update("UPDATE medicuria_operations.stock_requests SET status=?,picked_by=NULL,picked_at=NULL,version=version+1,"
     + "updated_at=clock_timestamp() WHERE request_id=? AND version=?",
     status, requestId, req.expectedVersion()) != 1) throw new WorkflowViolation("stale_version");
   event(a, requestId, "PICK_UNDONE", "PICKED", status, pickRef, req.commandId());
   claimCommand(a, req.commandId(), hash, no, "PICK_UNDONE");
   audit(a, "STOCK_REQUEST_PICK_UNDONE", "PICKED", status, req.commandId(), no, hash);
   return view(a, no, true);
  });
 }

 /**
  * Hands the picked stock to the department. Needs m22:issue and the name of the carrier. Writes the ledger movements and the custody of the
  * unit. Less than was approved leaves the request PART_ISSUED.
  */
 public Map<String, Object> issueRequest(OperationWorkflow.Actor a, String requestNo, IssueRequest req) {
  a.require("m22:issue");
  String no = requestNo(requestNo);
  if (req == null) throw new WorkflowViolation("invalid_stock_request");
  String carried = req.carriedBy() == null ? "" : req.carriedBy().strip();
  if (carried.isEmpty() || carried.length() > 160 || carried.chars().anyMatch(c -> c < 32))
   throw new WorkflowViolation("invalid_stock_request");
  requireCommand(req.commandId());
  requireVersion(req.expectedVersion());
  String hash = sha("issue|" + no + "|" + req.expectedVersion() + "|" + carried);
  return store.scoped(a, () -> {
   var r = loadRaw(a, no, true);
   String replay = replayNo(a, req.commandId(), hash);
   if (replay != null) return view(a, no, true);
   StockControlService.requireNotFrozen(jdbc, a);
   if (!"PICKED".equals(r.get("status"))) throw new WorkflowViolation("invalid_transition");
   if (num(r.get("version")) != req.expectedVersion()) throw new WorkflowViolation("stale_version");
   UUID requestId = (UUID) r.get("request_id");
   Map<Long, Map<String, Object>> lineByNo = new HashMap<>();
   for (var l : loadLines(requestId)) lineByNo.put(num(l.get("line_no")), l);
   var picks = jdbc.queryForList("SELECT * FROM medicuria_operations.stock_request_picks WHERE request_id=? AND state='PICKED' "
     + "ORDER BY pick_id FOR UPDATE", requestId);
   if (picks.isEmpty()) throw new WorkflowViolation("invalid_transition");
   Set<UUID> items = new TreeSet<>();
   for (var p : picks) items.add((UUID) lineByNo.get(num(p.get("line_no"))).get("stock_item_id"));
   for (UUID itemId : items) {
    var item = loadItem(itemId, true);
    guardItem(item);
    requireReleased(item);
   }
   picks.sort(Comparator.comparing((Map<String, Object> p) -> (UUID) lineByNo.get(num(p.get("line_no"))).get("stock_item_id"))
     .thenComparing(p -> (String) p.get("lot_code")).thenComparing(p -> (String) p.get("bin_code")));
   int issueSeq = (Integer) r.get("issue_sequence") + 1;
   String issueRef = no + "-" + issueSeq;
   String unit = (String) r.get("unit_code");
   LocalDate today = today();
   for (var p : picks) {
    UUID itemId = (UUID) lineByNo.get(num(p.get("line_no"))).get("stock_item_id");
    String lot = (String) p.get("lot_code"), bin = (String) p.get("bin_code");
    long qty = num(p.get("quantity"));
    LocalDate expiry = lotExpiry(itemId, lot);
    if (expiry != null && expiry.isBefore(today)) throw new WorkflowViolation("lot_expired");
    // Recalled after it was picked: it does not leave. Undoing the pick puts it with the held stock.
    if (StockControlService.batchRecalled(jdbc, a, lot)) throw new WorkflowViolation("batch_recalled");
    var bal = lockBalance(itemId, lot, bin);
    if (bal == null || num(bal.get("reserved")) < qty) throw new WorkflowViolation("stale_stock_balance");
    if (jdbc.update("UPDATE medicuria_operations.stock_balances SET on_hand=on_hand-?,reserved=reserved-?,version=version+1 "
      + "WHERE item_id=? AND lot_code=? AND bin_code=? AND version=?",
      qty, qty, itemId, lot, bin, num(bal.get("version"))) != 1) throw new WorkflowViolation("stale_stock_balance");
    UUID movementId = movement(a, itemId, lot, bin, "ISSUE", qty, req.commandId(), issueRef);
    custody(a, movementId, itemId, issueRef, unit, req.commandId());
    jdbc.update("UPDATE medicuria_operations.stock_request_picks SET state='ISSUED',issue_ref=? WHERE pick_id=?",
      issueRef, p.get("pick_id"));
   }
   for (UUID itemId : items) bumpItem(a, itemId);
   jdbc.update("UPDATE medicuria_operations.stock_request_lines l SET quantity_issued=(SELECT COALESCE(sum(p.quantity),0) "
     + "FROM medicuria_operations.stock_request_picks p WHERE p.request_id=l.request_id AND p.line_no=l.line_no AND p.state='ISSUED') "
     + "WHERE l.request_id=?", requestId);
   boolean complete = true;
   long approvedTotal = 0;
   for (var l : loadLines(requestId)) {
    long approved = l.get("quantity_approved") == null ? 0 : num(l.get("quantity_approved"));
    approvedTotal += approved;
    if (num(l.get("quantity_issued")) < approved) complete = false;
   }
   String status = complete && approvedTotal > 0 ? "ISSUED" : "PART_ISSUED";
   if (jdbc.update("UPDATE medicuria_operations.stock_requests SET status=?,issue_ref=?,issued_by=?,issued_at=clock_timestamp(),"
     + "carried_by=?,issue_sequence=?,version=version+1,updated_at=clock_timestamp() WHERE request_id=? AND version=?",
     status, issueRef, a.actor(), carried, issueSeq, requestId, req.expectedVersion()) != 1)
    throw new WorkflowViolation("stale_version");
   event(a, requestId, status, "PICKED", status, issueRef, req.commandId());
   claimCommand(a, req.commandId(), hash, no, status);
   audit(a, "STOCK_REQUEST_ISSUED", "PICKED", status, req.commandId(), no, hash);
   return view(a, no, true);
  });
 }
}
