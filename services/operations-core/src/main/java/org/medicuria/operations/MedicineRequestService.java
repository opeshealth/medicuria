package org.medicuria.operations;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * The pharmacy's "Request from stores" for medicines (5-pharmacy.html, Procurement: Waiting for stores, Approved, Received).
 * Medicines stay refused in the general stock office (StockClassGuard, V027): this service keeps only the request, the stores' answer and
 * the receipt (V1289). It never touches a stock item, batch, balance or movement of the stores; the pharmacy records the delivery in its own inventory.
 * What a department confirms as arrived is written in the stock book of that department (DepartmentStockService, V1850), and the pharmacy is told, so
 * that its stock goes down by the same quantity (MedicineSupplyRelay).
 * Rules: only a member of a unit named by the setting M22 medicine_request_units may ask (default: the pharmacy); another person answers, unless the
 * hospital set M22 medicine_request_needs_second_person to 0 (V1663);
 * a member of the unit confirms what arrived. Permissions: m22:request for the pharmacy, m22:approve for the answer. Every write is
 * exactly-once per commandId and writes its audit and outbox rows in the same transaction, as the department requests do.
 */
@Service
public final class MedicineRequestService {
 static final String SETTING_UNITS = "medicine_request_units";
 /** Governed M22 setting (V1851 reads it too): 1 = every department may ask the stores for medicines, 0 = only those named in medicine_request_units. */
 static final String SETTING_EVERY_UNIT = "every_department_requests_medicines";
 /** Whether this department may ask the stores for medicines. Call inside the scoped transaction. */
 static boolean mayRequest(JdbcTemplate jdbc, OperationWorkflow.Actor a, String unit) {
  return FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", SETTING_EVERY_UNIT) == 1
    || FacilitySettings.codes(jdbc, a.cell(), a.facility(), "M22", SETTING_UNITS).contains(unit);
 }
 private static final String COLS = "SELECT request_no AS \"requestNo\",unit_code AS \"unitCode\",medicine_code AS \"medicineCode\","
   + "medicine_name AS \"medicineName\",quantity,unit,status,requested_by::text AS \"requestedBy\",requested_at::text AS \"requestedAt\","
   + "decided_by::text AS \"decidedBy\",decided_at::text AS \"decidedAt\",decision_note AS \"decisionNote\",received_by::text AS \"receivedBy\","
   + "received_at::text AS \"receivedAt\",quantity_received AS \"quantityReceived\",receipt_note AS \"receiptNote\",version "
   + "FROM medicuria_operations.stock_request_medicines WHERE cell_id=? AND facility_id=? ";
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 private final StockRequestService requests;
 public MedicineRequestService(OperationsStore store, JdbcTemplate jdbc, StockRequestService requests) {
  this.store = Objects.requireNonNull(store); this.jdbc = Objects.requireNonNull(jdbc); this.requests = Objects.requireNonNull(requests);
 }

 public record NewMedicineRequest(String unitCode, String medicineCode, String medicineName, long quantity, String unit, UUID commandId) {}
 public record MedicineDecision(String decision, String note, long expectedVersion, UUID commandId) {}
 public record MedicineReceipt(long quantityReceived, String note, long expectedVersion, UUID commandId) {}

 private static WorkflowViolation invalid() { return new WorkflowViolation("invalid_stock_request"); }
 /** Trimmed text within its limits; null when it is optional and blank. */
 static String text(String v, int min, int max, boolean required) {
  String t = v == null ? "" : OperationWorkflow.oneLine(v).strip();
  if (t.isEmpty() && !required) return null;
  if (t.length() < min || t.length() > max || t.chars().anyMatch(c -> c < 32)) throw invalid();
  return t;
 }
 private static String number(String v) {
  if (v == null || !v.matches("SR-[0-9]{3,9}")) throw new WorkflowViolation("invalid_reference");
  return v;
 }
 private Map<String, Object> one(OperationWorkflow.Actor a, String no) {
  return jdbc.queryForMap(COLS + "AND request_no=?", a.cell(), a.facility(), no);
 }
 private Map<String, Object> lock(OperationWorkflow.Actor a, String no) {
  var rows = jdbc.queryForList("SELECT unit_code,status,quantity,requested_by,version FROM medicuria_operations.stock_request_medicines "
    + "WHERE cell_id=? AND facility_id=? AND request_no=? FOR UPDATE", a.cell(), a.facility(), no);
  if (rows.size() != 1) throw new WorkflowViolation("not_found");
  return rows.getFirst();
 }
 private static void expect(Map<String, Object> r, String status, long version) {
  if (!status.equals(r.get("status"))) throw new WorkflowViolation("invalid_transition");
  if (((Number) r.get("version")).longValue() != version) throw new WorkflowViolation("stale_version");
 }

 /** scope=mine: the requests of the person's own units. scope=queue: every request, those waiting first, for the stock office. */
 public List<Map<String, Object>> list(OperationWorkflow.Actor a, String scope, int limit, int offset) {
  boolean queue = "queue".equals(scope);
  if (!queue && !"mine".equals(scope)) throw invalid();
  StockRequestService.paged(limit, offset);
  if (queue) StockRequestService.requireOffice(a); else a.require("m22:request");
  String order = "ORDER BY (status<>'WAITING'),requested_at DESC,request_no DESC LIMIT ? OFFSET ?";
  return store.scoped(a, () -> queue ? jdbc.queryForList(COLS + order, a.cell(), a.facility(), limit, offset)
    : jdbc.queryForList(COLS + "AND unit_code IN (SELECT m.unit_code FROM medicuria_operations.stock_request_unit_members m "
      + "WHERE m.cell_id=? AND m.facility_id=? AND m.actor_id=?) " + order, a.cell(), a.facility(), a.cell(), a.facility(), a.actor(), limit, offset));
 }

 /** The pharmacy asks: one medicine and a quantity, as drawn. */
 public Map<String, Object> create(OperationWorkflow.Actor a, NewMedicineRequest req) {
  a.require("m22:request");
  if (req == null || req.unitCode() == null || !req.unitCode().matches("[A-Z0-9_]{2,32}") || req.quantity() < 1 || req.quantity() > 1_000_000_000L)
   throw invalid();
  if (req.commandId() == null) throw new WorkflowViolation("idempotency_key_required");
  String name = text(req.medicineName(), 2, 240, true), unit = text(req.unit(), 1, 40, false), code = text(req.medicineCode(), 1, 160, false);
  if (code != null && !code.matches("[A-Za-z0-9_.:/-]{1,160}")) throw invalid();
  String hash = StockRequestService.sha("medicine|" + req.unitCode() + "|" + code + "|" + name + "|" + req.quantity() + "|" + unit);
  return store.scoped(a, () -> {
   requests.ensureUnits(a);
   String replay = requests.replayNo(a, req.commandId(), hash);
   if (replay != null) return one(a, replay);
   if (!mayRequest(jdbc, a, req.unitCode())) throw new WorkflowViolation("m22_medication_item_refused");
   requests.requireMember(a, req.unitCode(), false);
   jdbc.update("INSERT INTO medicuria_operations.stock_request_counters (cell_id,facility_id,next_number) VALUES (?,?,1) "
     + "ON CONFLICT (cell_id,facility_id) DO NOTHING", a.cell(), a.facility());
   // The update locks the counter row, so two requests never take the same number.
   Long n = jdbc.queryForObject("UPDATE medicuria_operations.stock_request_counters SET next_medicine_number=next_medicine_number+1 "
     + "WHERE cell_id=? AND facility_id=? RETURNING next_medicine_number-1", Long.class, a.cell(), a.facility());
   String no = "SR-" + String.format("%03d", n);
   jdbc.update("INSERT INTO medicuria_operations.stock_request_medicines (supply_id,cell_id,facility_id,request_no,unit_code,medicine_code,"
     + "medicine_name,quantity,unit,requested_by) VALUES (?,?,?,?,?,?,?,?,?,?)", UUID.randomUUID(), a.cell(), a.facility(), no, req.unitCode(),
     code, name, req.quantity(), unit, a.actor());
   requests.claimCommand(a, req.commandId(), hash, no, "MEDICINE_REQUESTED");
   requests.audit(a, "STOCK_MEDICINE_REQUESTED", null, "WAITING", req.commandId(), no, hash);
   return one(a, no);
  });
 }

 /** The stores answer: approve, or refuse with a reason. The person who asked only when the hospital lets one person do both; the audit then says so. */
 public Map<String, Object> decide(OperationWorkflow.Actor a, String requestNo, MedicineDecision req) {
  a.require("m22:approve");
  String no = number(requestNo);
  if (req == null || req.decision() == null || !Set.of("APPROVE", "REJECT").contains(req.decision())) throw invalid();
  if (req.commandId() == null) throw new WorkflowViolation("idempotency_key_required");
  boolean approve = "APPROVE".equals(req.decision());
  String note = text(req.note(), approve ? 1 : 5, 500, !approve);
  String hash = StockRequestService.sha("medicine-decision|" + no + "|" + req.expectedVersion() + "|" + req.decision() + "|" + note);
  return store.scoped(a, () -> {
   var r = lock(a, no);
   if (requests.replayNo(a, req.commandId(), hash) != null) return one(a, no);
   expect(r, "WAITING", req.expectedVersion());
   boolean alone = a.actor().equals(r.get("requested_by"));
   if (alone && FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", "medicine_request_needs_second_person") != 0) throw new WorkflowViolation("self_approval_denied");
   String to = approve ? "APPROVED" : "REJECTED";
   jdbc.update("UPDATE medicuria_operations.stock_request_medicines SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,"
     + "version=version+1 WHERE cell_id=? AND facility_id=? AND request_no=?", to, a.actor(), note, a.cell(), a.facility(), no);
   requests.claimCommand(a, req.commandId(), hash, no, "MEDICINE_" + to);
   requests.audit(a, "STOCK_MEDICINE_REQUEST_" + to, "WAITING", to, req.commandId(), no, hash);
   if (alone) requests.auditRow(a, "STOCK_MEDICINE_REQUEST_DECIDED_WITHOUT_SECOND_PERSON", "WAITING", to, req.commandId(), no, hash);
   return one(a, no);
  });
 }

 /** The pharmacy confirms what arrived; less than asked needs a reason. The batch is then registered in the pharmacy's own inventory. */
 public Map<String, Object> receive(OperationWorkflow.Actor a, String requestNo, MedicineReceipt req) {
  a.require("m22:request");
  String no = number(requestNo);
  if (req == null || req.quantityReceived() < 0) throw invalid();
  if (req.commandId() == null) throw new WorkflowViolation("idempotency_key_required");
  String note = text(req.note(), 1, 500, false);
  String hash = StockRequestService.sha("medicine-receipt|" + no + "|" + req.expectedVersion() + "|" + req.quantityReceived() + "|" + note);
  return store.scoped(a, () -> {
   var r = lock(a, no);
   if (requests.replayNo(a, req.commandId(), hash) != null) return one(a, no);
   requests.requireMember(a, (String) r.get("unit_code"), false);
   expect(r, "APPROVED", req.expectedVersion());
   long asked = ((Number) r.get("quantity")).longValue();
   if (req.quantityReceived() > asked) throw invalid();
   if (req.quantityReceived() < asked && (note == null || note.length() < 5)) throw new WorkflowViolation("short_reason_required");
   jdbc.update("UPDATE medicuria_operations.stock_request_medicines SET status='RECEIVED',received_by=?,received_at=clock_timestamp(),"
     + "quantity_received=?,receipt_note=?,version=version+1 WHERE cell_id=? AND facility_id=? AND request_no=?",
     a.actor(), req.quantityReceived(), note, a.cell(), a.facility(), no);
   // What arrived is now held by the department and stands in its stock book (V1850). The stock office still keeps no medicine item.
   if (req.quantityReceived() > 0) {
    var m = jdbc.queryForMap("SELECT medicine_code,medicine_name,unit FROM medicuria_operations.stock_request_medicines WHERE cell_id=? AND facility_id=? AND request_no=?",
      a.cell(), a.facility(), no);
    DepartmentStockService.receivedMedicine(jdbc, a, (String) r.get("unit_code"), (String) m.get("medicine_code"), (String) m.get("medicine_name"), (String) m.get("unit"),
      req.quantityReceived(), no);
    // The pharmacy gave it: its stock goes down by the same quantity, once.
    MedicineSupplyRelay.supplied(jdbc, a, requests, (String) r.get("unit_code"), (String) m.get("medicine_code"), (String) m.get("medicine_name"), (String) m.get("unit"),
      req.quantityReceived(), no, req.commandId());
   }
   requests.claimCommand(a, req.commandId(), hash, no, "MEDICINE_RECEIVED");
   requests.audit(a, "STOCK_MEDICINE_REQUEST_RECEIVED", "APPROVED", "RECEIVED", req.commandId(), no, hash);
   return one(a, no);
  });
 }
}
