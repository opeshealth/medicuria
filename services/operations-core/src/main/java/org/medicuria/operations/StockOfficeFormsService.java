package org.medicuria.operations;

import java.util.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * Drawn stock office forms (7-stock-office.html) that no earlier M22 command records (V900 stock_office_forms): count plans and entries,
 * adjustments with their approval, urgent issues and their regularisation, returns, controlled balance checks, quarantine, batch recall,
 * return to supplier, failed inspection, credit notes, reconciliation preparation, reasons and entries, destruction with its witness,
 * store reference entries, kit lines and item edits.
 *
 * Every form is one row: the picked subject (count, batch, disposal, store...), the drawn fields as entered, and the recorder. A form the
 * workflow signs waits PENDING until a second person signs or refuses it; a witnessed form names its witness, picked from staff holding a
 * current grant in this facility. The hospital setting stock_forms_single_person_allowed (default 0) is stamped on the row and the database
 * refuses the recorder as signer or witness unless the stamp allows it. Audit and outbox are written in the same transaction; a repeated
 * commandId returns the first result. Rows are never edited or deleted (V900 trigger).
 */
@Service
public final class StockOfficeFormsService {
 /** kind -> permission to record, whether a second person signs, whether a witness is named, whether a picked subject is required. */
 record Kind(String permission, boolean sign, boolean witness, boolean subject) {}
 static final Map<String, Kind> KINDS = Map.ofEntries(
  Map.entry("COUNT_PLAN", new Kind("m22:count", false, false, false)),
  Map.entry("COUNT_ENTRY", new Kind("m22:count", true, false, true)),
  Map.entry("ADJUSTMENT", new Kind("m22:adjust", true, false, true)),
  Map.entry("ADJUSTMENT_ENQUIRY_CLOSE", new Kind("m22:adjust", false, false, false)),
  Map.entry("URGENT_ISSUE", new Kind("m22:issue", true, false, true)),
  Map.entry("RETURN", new Kind("m22:return", false, false, true)),
  Map.entry("BALANCE_CHECK", new Kind("m22:count", false, true, false)),
  Map.entry("QUARANTINE", new Kind("m22:adjust", false, false, true)),
  Map.entry("BATCH_RECALL", new Kind("m22:adjust", false, false, true)),
  Map.entry("SUPPLIER_RETURN", new Kind("m22:adjust", false, false, true)),
  Map.entry("INSPECTION_FAILED", new Kind("m22:receive", false, false, false)),
  Map.entry("CREDIT_NOTE", new Kind("m22:adjust", false, false, false)),
  Map.entry("RECONCILIATION_PREPARE", new Kind("m22:adjust", true, false, false)),
  Map.entry("RECONCILIATION_REASON", new Kind("m22:adjust", false, false, false)),
  Map.entry("RECONCILIATION_ENTRY", new Kind("m22:adjust", false, false, false)),
  Map.entry("DESTRUCTION", new Kind("m22:adjust", false, true, false)),
  Map.entry("CATEGORY", new Kind("m22:configure", false, false, false)),
  Map.entry("SUBCATEGORY", new Kind("m22:configure", false, false, false)),
  Map.entry("STORE", new Kind("m22:configure", false, false, false)),
  Map.entry("BIN", new Kind("m22:configure", false, false, true)),
  Map.entry("BIN_MOVE", new Kind("m22:adjust", false, false, true)),
  Map.entry("STORE_KEEPER", new Kind("m22:configure", false, false, true)),
  Map.entry("KIT_LINE", new Kind("m22:configure", false, false, true)),
  Map.entry("ITEM_EDIT", new Kind("m22:configure", false, false, true)));

 /** Forms that only take a batch out of the usable stock (StockOfficeService.requireHold). */
 private static final Set<String> HOLDS = Set.of("QUARANTINE", "BATCH_RECALL");

 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 private final StockOfficeService office;
 private final JsonMapper json = JsonMapper.builder().build();
 public StockOfficeFormsService(OperationsStore store, JdbcTemplate jdbc, StockOfficeService office) {
  this.store = Objects.requireNonNull(store); this.jdbc = Objects.requireNonNull(jdbc); this.office = Objects.requireNonNull(office);
 }
 /** The buying side of a return to the supplier. Spring fills it; without it the form still holds the batch. */
 private ProcurementExtService purchases;
 @org.springframework.beans.factory.annotation.Autowired(required = false)
 public void setPurchases(ProcurementExtService purchases) { this.purchases = purchases; }
 /** Command id of the stock step a form posts, derived from the form's own command so a retry is the same step. */
 static UUID stepCommand(UUID command, String step) {
  return UUID.nameUUIDFromBytes((step + ":" + command).getBytes(java.nio.charset.StandardCharsets.UTF_8));
 }

 public record FormRequest(String kind, String page, String subjectRef, UUID subjectId, UUID witnessId,
   Map<String, Object> fields, UUID commandId) {}
 public record SignRequest(Boolean accept, String note, UUID commandId) {}

 /** Checks the fields of a form: plain names, text, numbers and yes/no only. Empty values are left out. */
 private static Map<String, Object> clean(Map<String, Object> in) {
  Map<String, Object> out = new LinkedHashMap<>();
  if (in == null) return out;
  if (in.size() > 60) throw new WorkflowViolation("invalid_stock_form");
  for (var e : in.entrySet()) {
   if (e.getKey() == null || !e.getKey().matches("[A-Za-z0-9_]{1,40}")) throw new WorkflowViolation("invalid_stock_form");
   Object v = e.getValue();
   if (v == null) continue;
   if (v instanceof String s) {
    String t = s.strip();
    if (t.length() > 2000 || t.chars().anyMatch(c -> c < 32 && c != '\n')) throw new WorkflowViolation("invalid_stock_form");
    if (!t.isEmpty()) out.put(e.getKey(), t);
   } else if (v instanceof Number || v instanceof Boolean) out.put(e.getKey(), v);
   else throw new WorkflowViolation("invalid_stock_form");
  }
  return out;
 }

 /** Records one drawn form. Same commandId from the same person returns the first row. */
 public Map<String, Object> record(OperationWorkflow.Actor a, FormRequest r) {
  if (r == null || r.commandId() == null || r.kind() == null) throw new WorkflowViolation("invalid_stock_form");
  Kind k = KINDS.get(r.kind());
  if (k == null) throw new WorkflowViolation("invalid_stock_form");
  // Stopping the use of a batch is also the storekeeper's step; every other form keeps its own permission.
  if (HOLDS.contains(r.kind())) StockOfficeService.requireHold(a); else a.require(k.permission());
  String page = r.page() == null ? "" : r.page();
  if (!page.matches("[a-z0-9-]{1,40}")) throw new WorkflowViolation("invalid_stock_form");
  String subject = r.subjectRef() == null || r.subjectRef().isBlank() ? null : StockOfficeService.code(r.subjectRef().strip());
  if (k.subject() && subject == null && r.subjectId() == null) throw new WorkflowViolation("subject_required");
  if (k.witness() && r.witnessId() == null) throw new WorkflowViolation("witness_required");
  if (!k.witness() && r.witnessId() != null) throw new WorkflowViolation("invalid_stock_form");
  Map<String, Object> fields = clean(r.fields());
  // A form that names its item stands for a real quantity of a real batch, so it is checked; an older page sends no item and is only kept.
  boolean goods = Set.of("RETURN", "SUPPLIER_RETURN").contains(r.kind()) && fields.get("itemId") != null;
  UUID item = goods ? itemOf(fields) : null;
  long quantity = goods ? quantityOf(fields) : 0;
  String payload = json.writeValueAsString(fields);
  return store.scoped(a, () -> {
   var prior = jdbc.queryForList("SELECT form_id FROM medicuria_operations.stock_office_forms WHERE cell_id=? AND facility_id=?"
     + " AND recorded_by=? AND command_id=?", a.cell(), a.facility(), a.actor(), r.commandId());
   if (!prior.isEmpty()) return view((UUID) prior.getFirst().get("form_id"));
   if (goods) requireGoods(a, r.kind(), item, subject, quantity, fields);
   boolean single = FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", "stock_forms_single_person_allowed") == 1;
   if (k.witness()) {
    if (!single && a.actor().equals(r.witnessId())) throw new WorkflowViolation("second_person_required");
    Long w = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.workforce_grants WHERE cell_id=? AND facility_id=?"
      + " AND actor_id=? AND active AND valid_until>clock_timestamp()", Long.class, a.cell(), a.facility(), r.witnessId());
    if (w == null || w != 1) throw new WorkflowViolation("witness_not_staff");
   }
   UUID id = UUID.randomUUID();
   try {
    jdbc.update("INSERT INTO medicuria_operations.stock_office_forms(form_id,cell_id,facility_id,form_kind,page_code,subject_ref,subject_id,"
      + "witness_id,fields,needs_sign,single_person_allowed,state,recorded_by,command_id) VALUES(?,?,?,?,?,?,?,?,?::jsonb,?,?,?,?,?)",
      id, a.cell(), a.facility(), r.kind(), page, subject, r.subjectId(), r.witnessId(), payload, k.sign(), single,
      k.sign() ? "PENDING" : "RECORDED", a.actor(), r.commandId());
   } catch (DataIntegrityViolationException e) {
    throw new WorkflowViolation("invalid_stock_form");
   }
   audit(a, "STOCK_FORM_" + r.kind(), r.commandId(), id, "stock-form|" + id + "|" + r.kind() + "|" + subject);
   // The stock change the form stands for, through the existing M22 step, in this same transaction (any refusal rolls the form back).
   switch (r.kind()) {
    case "DESTRUCTION" -> { if (r.subjectId() != null)
      office.completeDisposal(a, r.subjectId(), "DESTRUCTION-" + id, stepCommand(r.commandId(), "disposal-complete")); }
    // A quarantine is not a recall: no department is asked for the batch, and closing it gives the stock back.
    case "QUARANTINE" -> office.startQuarantine(a, new StockOfficeService.RecallRequest(subject,
      String.valueOf(fields.getOrDefault("why", "Quarantine")), stepCommand(r.commandId(), "recall")));
    case "BATCH_RECALL" -> office.startRecall(a, new StockOfficeService.RecallRequest(subject,
      String.valueOf(fields.getOrDefault("why", "Recall")), stepCommand(r.commandId(), "recall")));
    case "SUPPLIER_RETURN" -> { if (goods) sendBack(a, id, item, subject, quantity, fields, r.commandId()); }
    // RETURN moves nothing: it waits in the returns list until the storekeeper receives the goods with the RETURN movement.
    default -> { }
   }
   return view(id);
  });
 }

 private static UUID itemOf(Map<String, Object> fields) {
  try { return UUID.fromString(String.valueOf(fields.get("itemId"))); }
  catch (IllegalArgumentException e) { throw new WorkflowViolation("invalid_stock_form"); }
 }
 private static long quantityOf(Map<String, Object> fields) {
  String q = String.valueOf(fields.get("q"));
  if (!q.matches("[1-9][0-9]{0,5}")) throw new WorkflowViolation("invalid_stock_form");
  return Long.parseLong(q);
 }
 /** The named batch exists for the item here; a department's return names an active department; no more goes back to the supplier than there is. */
 private void requireGoods(OperationWorkflow.Actor a, String kind, UUID item, String lot, long quantity, Map<String, Object> fields) {
  Object bin = fields.get("bin");
  var held = jdbc.queryForList("SELECT on_hand FROM medicuria_operations.stock_balances WHERE cell_id=? AND facility_id=? AND item_id=? AND lot_code=? AND bin_code=?",
    a.cell(), a.facility(), item, lot, bin == null ? "" : bin.toString());
  if (held.size() != 1) throw new WorkflowViolation("stock_balance_not_found");
  if ("SUPPLIER_RETURN".equals(kind)) {
   if (((Number) held.getFirst().get("on_hand")).longValue() < quantity) throw new WorkflowViolation("insufficient_available_stock");
   return;
  }
  Object dept = fields.get("dept");
  if (dept == null) return;
  Long known = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_request_units WHERE cell_id=? AND facility_id=? AND unit_code=? AND active",
    Long.class, a.cell(), a.facility(), dept.toString());
  if (known == null || known != 1) throw new WorkflowViolation("invalid_stock_form");
 }
 /**
  * A return to the supplier: the batch is held at once, so nobody can issue it, and the purchase return is recorded with its credit expected.
  * Nothing leaves the balance here: the removal of this quantity (a disposal RETURN_TO_SUPPLIER) is asked for in the same transaction. Another person
  * approves it, and its completion, when the goods leave, writes the one movement that lowers the stock. While it is open the batch cannot be freed.
  * A batch that is already held stays held by the recall or quarantine it has; a removal that is already open is left as it is, and the answer says so.
  */
 private void sendBack(OperationWorkflow.Actor a, UUID form, UUID item, String lot, long quantity, Map<String, Object> fields, UUID command) {
  Long open = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_recalls WHERE cell_id=? AND facility_id=? AND lot_code=? AND status='OPEN'",
    Long.class, a.cell(), a.facility(), lot);
  String said = "Return to supplier: " + OperationWorkflow.oneLine(String.valueOf(fields.getOrDefault("why", "no reason written")));
  String why = said.length() > 500 ? said.substring(0, 500) : said, bin = String.valueOf(fields.get("bin"));
  if (open == null || open == 0) office.startQuarantine(a, new StockOfficeService.RecallRequest(lot, why, stepCommand(command, "recall")));
  // The balance row is locked, so two returns at the same moment cannot both find no open removal.
  jdbc.queryForList("SELECT version FROM medicuria_operations.stock_balances WHERE cell_id=? AND facility_id=? AND item_id=? AND lot_code=? AND bin_code=? FOR UPDATE",
    a.cell(), a.facility(), item, lot, bin);
  Long leaving = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_disposals WHERE cell_id=? AND facility_id=? AND item_id=? AND lot_code=?"
    + " AND bin_code=? AND status IN('REQUESTED','APPROVED')", Long.class, a.cell(), a.facility(), item, lot, bin);
  if (leaving == null || leaving == 0) office.openDisposal(a, new StockOfficeService.DisposalRequest(item, lot, bin, quantity, why, "RETURN_TO_SUPPLIER", stepCommand(command, "removal")));
  // The purchase return keeps its own right. Without it, or without an order to put it on, the form alone keeps the return and says so.
  if (purchases == null || !a.permissions().contains("m21:receive")) return;
  // The reason chosen from the hospital's list (return_reasons); a page or phone that sends none books OTHER, which the list keeps.
  String code = String.valueOf(fields.getOrDefault("reasonCode", "OTHER"));
  try { FacilitySettings.requireCode(jdbc, a.cell(), a.facility(), "M21", "return_reasons", code, "invalid_return"); }
  catch (WorkflowViolation e) { if (fields.containsKey("reasonCode")) throw e; return; }
  var line = orderLine(a, item, lot, quantity);
  if (line == null) return;
  purchases.recordReturn(a, (UUID) line.get("order_item"), new ProcurementExtService.ReturnRequest(returnRef(form), ((Number) line.get("line_no")).intValue(),
    ((Number) line.get("units")).longValue(), code, stepCommand(command, "purchase-return")));
 }
 private static String returnRef(UUID form) { return "SR-" + form; }
 /**
  * The latest received order line of this batch that can still take the quantity, in the units of the order (a delivery may be counted in packs
  * and the stock in pieces), or null. A delivery with the batch on several lines is left out: its stock cannot be told apart by line.
  * The person's own words stay on the form; the purchase return carries the reason chosen from the hospital's list.
  */
 private Map<String, Object> orderLine(OperationWorkflow.Actor a, UUID item, String lot, long quantity) {
  var rows = jdbc.queryForList("SELECT l.item_id AS order_item,l.line_no,?::bigint*l.quantity_accepted/m.pieces AS units"
    + " FROM medicuria_operations.procurement_receipt_lines l"
    + " JOIN medicuria_operations.procurement_receipts p ON p.cell_id=l.cell_id AND p.facility_id=l.facility_id AND p.receipt_id=l.receipt_id"
    + " JOIN medicuria_operations.items o ON o.cell_id=l.cell_id AND o.facility_id=l.facility_id AND o.id=l.item_id AND o.status IN('RECEIVED','MATCHED','CLOSED')"
    + " JOIN LATERAL (SELECT sum(s.quantity)::bigint AS pieces FROM medicuria_operations.stock_movements s WHERE s.cell_id=l.cell_id AND s.facility_id=l.facility_id"
    + "  AND s.item_id=l.stock_item_id AND s.lot_code=l.lot_code AND s.movement='RECEIVE' AND s.reference_code=p.receipt_ref) m ON m.pieces>0"
    + " WHERE l.cell_id=? AND l.facility_id=? AND l.stock_item_id=? AND l.lot_code=? AND l.quantity_accepted>0 AND ?::bigint*l.quantity_accepted%m.pieces=0"
    + " AND (SELECT count(*) FROM medicuria_operations.procurement_receipt_lines t WHERE t.cell_id=l.cell_id AND t.facility_id=l.facility_id AND t.receipt_id=l.receipt_id"
    + "  AND t.stock_item_id=l.stock_item_id AND t.lot_code=l.lot_code)=1"
    + " AND (SELECT COALESCE(sum(t.quantity_accepted),0) FROM medicuria_operations.procurement_receipt_lines t WHERE t.cell_id=l.cell_id AND t.facility_id=l.facility_id"
    + "  AND t.item_id=l.item_id AND t.line_no=l.line_no)"
    + " -(SELECT COALESCE(sum(t.quantity),0) FROM medicuria_operations.procurement_returns t WHERE t.cell_id=l.cell_id AND t.facility_id=l.facility_id"
    + "  AND t.item_id=l.item_id AND t.line_no=l.line_no)>=?::bigint*l.quantity_accepted/m.pieces"
    + " ORDER BY p.received_at DESC,p.receipt_id LIMIT 1", quantity, a.cell(), a.facility(), item, lot, quantity, quantity);
  return rows.isEmpty() ? null : rows.getFirst();
 }

 /** Second person signs (accept=true) or refuses a PENDING form. The recorder cannot unless the stamped setting allows it. */
 public Map<String, Object> sign(OperationWorkflow.Actor a, UUID formId, SignRequest r) {
  if (formId == null || r == null || r.commandId() == null || r.accept() == null) throw new WorkflowViolation("invalid_stock_form");
  a.require("m22:adjust");
  String note = r.note() == null || r.note().isBlank() ? null : r.note().strip();
  if (note != null && (note.length() > 2000 || note.chars().anyMatch(c -> c < 32 && c != '\n'))) throw new WorkflowViolation("invalid_stock_form");
  if (!r.accept() && note == null) throw new WorkflowViolation("reason_required");
  return store.scoped(a, () -> {
   var rows = jdbc.queryForList("SELECT state,recorded_by,single_person_allowed,signed_by,sign_command_id FROM medicuria_operations.stock_office_forms"
     + " WHERE form_id=? FOR UPDATE", formId);
   if (rows.size() != 1) throw new WorkflowViolation("not_found");
   var f = rows.getFirst();
   if (!"PENDING".equals(f.get("state"))) {
    if (a.actor().equals(f.get("signed_by")) && r.commandId().equals(f.get("sign_command_id"))) return view(formId);
    throw new WorkflowViolation("invalid_transition");
   }
   if (a.actor().equals(f.get("recorded_by")) && !Boolean.TRUE.equals(f.get("single_person_allowed")))
    throw new WorkflowViolation("second_person_required");
   jdbc.update("UPDATE medicuria_operations.stock_office_forms SET state=?,signed_by=?,signed_at=clock_timestamp(),sign_note=?,sign_command_id=?"
     + " WHERE form_id=?", r.accept() ? "SIGNED" : "REFUSED", a.actor(), note, r.commandId(), formId);
   audit(a, r.accept() ? "STOCK_FORM_SIGNED" : "STOCK_FORM_REFUSED", r.commandId(), formId, "stock-form-sign|" + formId + "|" + r.accept());
   return view(formId);
  });
 }

 /** The recorded forms, newest first, by kind, page or state. Needs m22:read. */
 public List<Map<String, Object>> list(OperationWorkflow.Actor a, String kind, String page, String state, int limit) {
  a.require("m22:read");
  StockOfficeService.bounded(limit);
  if (kind != null && !KINDS.containsKey(kind)) throw new WorkflowViolation("invalid_stock_form");
  if (page != null && !page.matches("[a-z0-9-]{1,40}")) throw new WorkflowViolation("invalid_stock_form");
  if (state != null && !Set.of("RECORDED", "PENDING", "SIGNED", "REFUSED").contains(state)) throw new WorkflowViolation("invalid_stock_form");
  return store.scoped(a, () -> jdbc.queryForList(SELECT + " WHERE cell_id=? AND facility_id=? AND (?::text IS NULL OR form_kind=?)"
    + " AND (?::text IS NULL OR page_code=?) AND (?::text IS NULL OR state=?) ORDER BY recorded_at DESC LIMIT ?",
    a.cell(), a.facility(), kind, kind, page, page, state, state, limit));
 }

 /** Staff who may be picked as witness: a current, active grant in this facility (identifier as granted; names stay in identity). */
 public List<Map<String, Object>> staffOptions(OperationWorkflow.Actor a) {
  a.require("m22:read");
  return store.scoped(a, () -> jdbc.queryForList("SELECT actor_id::text AS \"actorId\",source_ref AS \"label\""
    + " FROM medicuria_operations.workforce_grants WHERE cell_id=? AND facility_id=? AND active AND valid_until>clock_timestamp()"
    + " ORDER BY source_ref LIMIT 500", a.cell(), a.facility()));
 }

 /**
  * The same list for one purpose. "release": the people who may release received goods (m22:adjust). "short-dated": the people the receiver may name for a delivery that expires soon, by the rule of the
  * hospital (ShortDatedDelivery): they hold one of its rights, and the caller is never in the list. Empty when the receiver accepts alone.
  */
 public List<Map<String, Object>> staffOptions(OperationWorkflow.Actor a, String purpose) {
  if (purpose == null || purpose.isBlank()) return staffOptions(a);
  a.require("m22:read");
  // The people who may release: those who hold a job the hospital picked (M22 stock_decision_approvers), told by their rights.
  if ("release".equals(purpose)) return store.scoped(a, () -> jdbc.queryForList("SELECT actor_id::text AS \"actorId\",source_ref AS \"label\""
    + " FROM medicuria_operations.workforce_grants WHERE cell_id=? AND facility_id=? AND active AND valid_until>clock_timestamp()"
    + " AND " + StockApprovers.grantsHold(StockApprovers.picked(jdbc, a, StockApprovers.DECISION)) + " ORDER BY source_ref LIMIT 500", a.cell(), a.facility()));
  if (!"short-dated".equals(purpose)) throw new WorkflowViolation("invalid_stock_form");
  return store.scoped(a, () -> {
   String rule = ShortDatedDelivery.rule(jdbc, a.cell(), a.facility());
   if (ShortDatedDelivery.ALONE.equals(rule)) return List.<Map<String, Object>>of();
   return jdbc.queryForList("SELECT actor_id::text AS \"actorId\",source_ref AS \"label\" FROM medicuria_operations.workforce_grants"
     + " WHERE cell_id=? AND facility_id=? AND active AND valid_until>clock_timestamp() AND actor_id<>?"
     + " AND permissions && string_to_array(?,',') ORDER BY source_ref LIMIT 500",
     a.cell(), a.facility(), a.actor(), String.join(",", ShortDatedDelivery.rights(rule)));
  });
 }

 /**
  * S344: the store of the signed-in person for the "Storekeeper · Central stores" title line. It is the store or bin of the latest
  * keeper assignment (STORE_KEEPER form, not refused) whose keeper field names this person by staff reference or id. No assignment
  * gives an empty answer and the screen shows the role alone; nothing is guessed.
  */
 public Map<String, Object> myStore(OperationWorkflow.Actor a) {
  a.require("m22:read");
  return store.scoped(a, () -> {
   var rows = jdbc.queryForList("SELECT f.subject_ref AS \"storeRef\",f.recorded_at::text AS \"assignedAt\" FROM medicuria_operations.stock_office_forms f"
     + " WHERE f.cell_id=? AND f.facility_id=? AND f.form_kind='STORE_KEEPER' AND f.state<>'REFUSED' AND f.subject_ref IS NOT NULL"
     + " AND (lower(f.fields->>'keeper')=lower(?::text) OR lower(f.fields->>'keeper') IN (SELECT lower(g.source_ref)"
     + " FROM medicuria_operations.workforce_grants g WHERE g.cell_id=f.cell_id AND g.facility_id=f.facility_id AND g.actor_id=?))"
     + " ORDER BY f.recorded_at DESC LIMIT 1", a.cell(), a.facility(), a.actor().toString(), a.actor());
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("storeRef", rows.isEmpty() ? null : rows.getFirst().get("storeRef"));
   out.put("assignedAt", rows.isEmpty() ? null : rows.getFirst().get("assignedAt"));
   return out;
  });
 }

 /** Departments for the drawn department selects: the hospital's active stock request units (status only, never deleted). */
 public List<Map<String, Object>> departments(OperationWorkflow.Actor a) {
  a.require("m22:read");
  return store.scoped(a, () -> jdbc.queryForList("SELECT unit_code AS \"unitCode\",name_en AS en,name_fr AS fr"
    + " FROM medicuria_operations.stock_request_units WHERE cell_id=? AND facility_id=? AND active ORDER BY unit_code LIMIT 500",
    a.cell(), a.facility()));
 }

 private static final String SELECT = "SELECT form_id::text AS \"formId\",form_kind AS kind,page_code AS page,subject_ref AS \"subjectRef\","
   + "subject_id::text AS \"subjectId\",witness_id::text AS \"witnessId\",fields::text AS fields,state,recorded_by::text AS \"recordedBy\","
   + "recorded_at::text AS \"recordedAt\",signed_by::text AS \"signedBy\",signed_at::text AS \"signedAt\",sign_note AS \"signNote\""
   + " FROM medicuria_operations.stock_office_forms";
 /**
  * One form row plus stockEffect, so the screen never claims stock moved when it did not (S375):
  * STOCK_MOVED when record() ran a stock step for it (destruction of an approved disposal, quarantine, batch recall),
  * RECORD_ONLY for every other kind, whose stock step is still taken on its own screen (receive, issue, return, count sign).
  * Derived from the kind and subject alone, so a replayed commandId returns the same answer.
  */
 private Map<String, Object> view(UUID id) {
  Map<String, Object> row = new LinkedHashMap<>(jdbc.queryForMap(SELECT + " WHERE form_id=?", id));
  row.put("stockEffect", stockEffect(String.valueOf(row.get("kind")), row.get("subjectId") != null));
  // What a return to the supplier really did: is the batch held now, and is the purchase return with its expected credit recorded.
  if ("SUPPLIER_RETURN".equals(row.get("kind"))) {
   row.put("batchHeld", Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.stock_recalls r"
     + " JOIN medicuria_operations.stock_office_forms f ON f.cell_id=r.cell_id AND f.facility_id=r.facility_id AND f.subject_ref=r.lot_code"
     + " WHERE f.form_id=? AND r.status='OPEN')", Boolean.class, id)));
   row.put("purchaseReturnRecorded", Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.procurement_returns r"
     + " JOIN medicuria_operations.stock_office_forms f ON f.cell_id=r.cell_id AND f.facility_id=r.facility_id WHERE f.form_id=? AND r.return_ref=?)",
     Boolean.class, id, returnRef(id))));
   // Is the removal from the stock asked for by this very form? Its command follows from the form's own command.
   var by = jdbc.queryForMap("SELECT recorded_by,command_id FROM medicuria_operations.stock_office_forms WHERE form_id=?", id);
   row.put("removalRequested", Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.stock_disposals WHERE requested_by=? AND command_id=?)",
     Boolean.class, by.get("recorded_by"), stepCommand((UUID) by.get("command_id"), "removal"))));
  }
  return row;
 }
 static String stockEffect(String kind, boolean hasSubjectId) {
  return switch (kind) {
   case "QUARANTINE", "BATCH_RECALL" -> "STOCK_MOVED";
   case "DESTRUCTION" -> hasSubjectId ? "STOCK_MOVED" : "RECORD_ONLY";
   default -> "RECORD_ONLY";
  };
 }

 /** Audit row and outbox event of a form. Forms are not items of their own, so all of them hang on one fixed register item per facility. */
 private void audit(OperationWorkflow.Actor a, String action, UUID command, UUID formId, String digest) {
  UUID subject = UUID.nameUUIDFromBytes((a.cell() + ":" + a.facility() + ":M22:stock-office-registers").getBytes(java.nio.charset.StandardCharsets.UTF_8));
  jdbc.update("INSERT INTO medicuria_operations.items (id,cell_id,facility_id,module_id,record_type,status,version,"
    + "created_by,last_actor,fields) VALUES (?,?,?,'M22','STOCK_REGISTER','REGISTERED',1,?,?,"
    + "'{\"title\":\"Stock office registers (audit subject)\"}'::jsonb) ON CONFLICT DO NOTHING", subject, a.cell(), a.facility(), a.actor(), a.actor());
  Long ver = jdbc.queryForObject("SELECT version FROM medicuria_operations.items WHERE id=?", Long.class, subject);
  long v = ver == null ? 1 : ver;
  UUID ev = UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_operations.audit_events (event_id,cell_id,facility_id,item_id,module_id,action,from_status,to_status,"
    + "item_version,actor_id,command_id,field_digest) VALUES (?,?,?,?,'M22',?,?,?,?,?,?,?)", ev, a.cell(), a.facility(), subject, action, action,
    action, v, a.actor(), command, StockOfficeService.sha(a.cell() + "|" + digest));
  jdbc.update("INSERT INTO medicuria_operations.outbox (event_id,cell_id,facility_id,item_id,module_id,event_type,event_version,payload)"
    + " VALUES (?,?,?,?,'M22',?,?,?::jsonb)", ev, a.cell(), a.facility(), subject, action, v,
    "{\"itemId\":\"" + subject + "\",\"module\":\"M22\",\"action\":\"" + action + "\",\"formId\":\"" + formId + "\"}");
 }
}
