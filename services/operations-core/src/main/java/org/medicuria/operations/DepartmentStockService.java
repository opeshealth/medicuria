package org.medicuria.operations;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * The stock a department holds and its book (V1850; owner, 28 December 2026): each department keeps its own stock of medicines and of the other
 * things it needs, asks the stores for them, and sees what it holds and what happened to it.
 * The book (department_stock_movements) is only ever added to: RECEIVED when the department confirms a delivery of a department request or of a
 * medicine request, USED, RETURNED, EXPIRED, and ADJUSTED for a count. PostgreSQL works out the quantity held after each line and refuses a line
 * that takes more than the department holds. The cupboard figure of a ward par level is the same quantity.
 * Reading and writing need m22:request and membership of the department (the head is a member); the stock office reads every department.
 * Every line the department writes is exactly-once per commandId and has its audit and outbox rows in the same transaction.
 * A dose given on a ward for an order supplied from department stock writes a USED line by itself (V1851, {@link #dose}): once per dose, never
 * refused, with the patient and the nurse. Its correction writes a CORRECTED line once. The clinical service sends them (its DoseStockRelay).
 */
@Service
public final class DepartmentStockService {
 /** What a member of the department writes by hand. A delivery is written by the receipt of its request, never by hand. */
 static final Set<String> BY_HAND = Set.of("USED", "RETURNED", "EXPIRED", "ADJUSTED");
 private static final String LINE = "SELECT movement_id::text AS \"movementId\",item_key AS \"itemKey\",item_name AS name,unit,kind,quantity,"
   + "balance_after AS \"balanceAfter\",reference,note,actor_id::text AS \"actorId\",recorded_at::text AS \"recordedAt\","
   + "dose_ref::text AS \"doseId\",patient_label AS \"patientLabel\",ward_code AS \"wardCode\",short_by AS \"shortBy\" "
   + "FROM medicuria_operations.department_stock_movements WHERE cell_id=? AND facility_id=? ";
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 private final StockRequestService requests;
 public DepartmentStockService(OperationsStore store, JdbcTemplate jdbc, StockRequestService requests) {
  this.store = Objects.requireNonNull(store); this.jdbc = Objects.requireNonNull(jdbc); this.requests = Objects.requireNonNull(requests);
 }

 /** quantity: how many were used, sent back or thrown away (above zero); for ADJUSTED the quantity counted (zero or more). */
 public record NewMovement(String itemKey, String kind, long quantity, String note, UUID commandId) {}
 /** What the head of department sets for one article. reorderLevel: at or under it the article shows as low (null: no level). dosePerUnit with doseUnit:
  *  how much of the dose unit one counted unit holds (500 and mg: a tablet of 500 mg), so a dose of 1000 mg takes two; both null: a dose takes one unit. */
 public record ArticleSettings(String itemKey, Long reorderLevel, String doseUnit, java.math.BigDecimal dosePerUnit) {}
 /**
  * One dose as the clinical service told it. seq 0: the dose given. seq 1 and up: its correction (kind ENTERED_IN_ERROR or AMEND; doseValue and doseUnit
  * are the corrected dose, null when the correction did not change them). nurse: who gave or corrected it.
  */
 public record DoseUse(UUID doseId, int seq, String kind, UUID patientId, String patientLabel, UUID nurse, String wardCode, String wardName,
   String medicineCode, String medicineName, java.math.BigDecimal doseValue, String doseUnit) {}
 /** Recorded as the writer of what a dose does without a person (a unit made from a ward, the audit of a dose line). It holds no right. */
 static final UUID DOSE_PRINCIPAL = new UUID(0L, 0x22D05EL);
 static final String GIVEN = "GIVEN", ENTERED_IN_ERROR = "ENTERED_IN_ERROR", AMEND = "AMEND";
 /** Governed M22 setting: which department holds the stock of which ward, where the names do not say it (WARD=UNIT, comma separated). */
 static final String SETTING_WARD_UNITS = "ward_stock_units";
 /** The form of that setting; FacilitySettings checks a new value against it. */
 static final String WARD_UNITS_FORM = "(?:[A-Z0-9][A-Z0-9_-]{0,31}=[A-Z0-9_]{2,32}(?:,[A-Z0-9][A-Z0-9_-]{0,31}=[A-Z0-9_]{2,32}){0,199})?";
 /** The unit of a dose whose patient was in no bed when it was written. */
 static final String NO_WARD_UNIT = "WARD_NOT_KNOWN";

 private static WorkflowViolation invalid() { return new WorkflowViolation("invalid_stock_request"); }
 private static String unit(String v) {
  if (v == null || !v.matches("[A-Z0-9_]{2,32}")) throw new WorkflowViolation("invalid_reference");
  return v;
 }
 private static boolean office(OperationWorkflow.Actor a) {
  for (String p : StockRequestService.OFFICE_CAPS) if (a.permissions().contains(p)) return true;
  return false;
 }
 /** The article of a medicine request: its code when the request names one, else its name. '~' cannot stand in a code, so the two never meet. */
 static String medicineKey(String code, String name) {
  String key = code != null ? "MED:" + code : "MED:~" + name.toLowerCase(Locale.ROOT);
  return key.length() > 194 ? key.substring(0, 194) : key;
 }
 /** One line of the book. PostgreSQL sets the quantity held afterwards (the 0 sent here is ignored) and keeps the cupboard figure of the par level equal. */
 private static void write(JdbcTemplate jdbc, OperationWorkflow.Actor a, UUID id, String unit, String key, UUID item, String medicine, String name,
   String itemUnit, String kind, long change, String reference, String note, UUID command, String hash) {
  jdbc.update("INSERT INTO medicuria_operations.department_stock_movements (movement_id,cell_id,facility_id,unit_code,item_key,item_id,"
    + "medicine_code,item_name,unit,kind,quantity,balance_after,reference,note,actor_id,command_id,request_hash) "
    + "VALUES (?,?,?,?,?,?,?,?,?,?,?,0,?,?,?,?,?)", id, a.cell(), a.facility(), unit, key, item, medicine, name, itemUnit, kind, change,
    reference, note, a.actor(), command, hash);
 }
 /** What the department holds of one article; the line is locked until the transaction ends. Nothing yet: zero. */
 private static long held(JdbcTemplate jdbc, OperationWorkflow.Actor a, String unit, String key) {
  var rows = jdbc.queryForList("SELECT quantity FROM medicuria_operations.department_stock_balances "
    + "WHERE cell_id=? AND facility_id=? AND unit_code=? AND item_key=? FOR UPDATE", a.cell(), a.facility(), unit, key);
  return rows.isEmpty() ? 0 : ((Number) rows.getFirst().get("quantity")).longValue();
 }
 private static String cut(String v, int max) {
  if (v == null) return null;
  String t = v.strip();
  return t.isEmpty() ? null : t.length() > max ? t.substring(0, max) : t;
 }
 /** A stock item the department confirmed as arrived (the receipt of a department request). Runs in the transaction of the receipt. */
 static void receivedItem(JdbcTemplate jdbc, OperationWorkflow.Actor a, String unit, UUID item, String title, String itemUnit, long quantity, String requestNo) {
  String name = cut(title, 240);
  write(jdbc, a, UUID.randomUUID(), unit, "ITEM:" + item, item, null, name == null ? item.toString() : name, cut(itemUnit, 40), "RECEIVED", quantity, requestNo, null, null, null);
 }
 /**
  * The stores gave an item to a department by a voucher, without a request (the custody of an ISSUE movement): it enters the department's book in the same
  * transaction, so what left the shelf stands somewhere. Nothing for a place that is not a department of the list. The issue of a department request writes
  * its own custody and enters the book when the department confirms what arrived ({@link #receivedItem}), so nothing is counted twice.
  */
 static void issuedItem(JdbcTemplate jdbc, OperationWorkflow.Actor a, String unit, UUID item, long quantity, String reference) {
  if (jdbc.queryForList("SELECT 1 FROM medicuria_operations.stock_request_units WHERE cell_id=? AND facility_id=? AND unit_code=?", a.cell(), a.facility(), unit).isEmpty()) return;
  var i = jdbc.queryForMap("SELECT COALESCE(NULLIF(btrim(fields->>'title'),''),NULLIF(btrim(fields->>'sku'),''),id::text) AS title,"
    + "fields->>'unit' AS unit FROM medicuria_operations.items WHERE id=?", item);
  receivedItem(jdbc, a, unit, item, (String) i.get("title"), (String) i.get("unit"), quantity, cut(reference, 40));
 }
 /**
  * A part put in on a repair leaves the book of the department. Right after its receipt (arrived) it always does; before a request is made, only when the
  * department holds enough of it. False when nothing was written. Runs in the transaction of the repair or the receipt.
  */
 static boolean usedOnRepair(JdbcTemplate jdbc, OperationWorkflow.Actor a, String unit, UUID item, long quantity, String reference, boolean arrived) {
  String key = "ITEM:" + item;
  if (held(jdbc, a, unit, key) < quantity) { if (arrived) throw new WorkflowViolation("insufficient_department_stock"); return false; }
  var b = jdbc.queryForMap("SELECT item_name,unit FROM medicuria_operations.department_stock_balances WHERE cell_id=? AND facility_id=? AND unit_code=? AND item_key=?",
    a.cell(), a.facility(), unit, key);
  write(jdbc, a, UUID.randomUUID(), unit, key, item, null, (String) b.get("item_name"), (String) b.get("unit"), "USED", -quantity, cut(reference, 40), null, null, null);
  return true;
 }
 /** A medicine the department confirmed as arrived (the receipt of a medicine request). Runs in the transaction of the receipt. */
 static void receivedMedicine(JdbcTemplate jdbc, OperationWorkflow.Actor a, String unit, String code, String name, String itemUnit, long quantity, String requestNo) {
  write(jdbc, a, UUID.randomUUID(), unit, medicineKey(code, name), null, code, cut(name, 240), cut(itemUnit, 40), "RECEIVED", quantity, requestNo, null, null, null);
 }
 /** The department counted a stock item (the cupboard figure of a par level): the book takes the difference. Runs in the transaction of the count. */
 static void countedItem(JdbcTemplate jdbc, OperationWorkflow.Actor a, String unit, UUID item, long counted) {
  var i = jdbc.queryForMap("SELECT COALESCE(NULLIF(btrim(fields->>'title'),''),NULLIF(btrim(fields->>'sku'),''),id::text) AS title,"
    + "fields->>'unit' AS unit FROM medicuria_operations.items WHERE id=?", item);
  String key = "ITEM:" + item;
  write(jdbc, a, UUID.randomUUID(), unit, key, item, null, cut((String) i.get("title"), 240), cut((String) i.get("unit"), 40), "ADJUSTED",
    counted - held(jdbc, a, unit, key), null, null, null, null);
 }

 /**
  * The stores received goods back from a department (the custody of a RETURN movement): its book gives them up in the same transaction, so they are never
  * in both places. Nothing when the department wrote the return itself (the form of {@link #tellStores} is then the reference), or when its book does
  * not hold the item; never more than it holds.
  */
 static void returnedItem(JdbcTemplate jdbc, OperationWorkflow.Actor a, String unit, UUID item, long quantity, String reference) {
  if (!jdbc.queryForList("SELECT 1 FROM medicuria_operations.stock_office_forms WHERE cell_id=? AND facility_id=? AND form_kind='RETURN' AND 'RET-'||form_id=? "
    + "AND fields->>'fromBook' IS NOT NULL", a.cell(), a.facility(), reference).isEmpty()) return;
  String key = "ITEM:" + item;
  long taken = Math.min(held(jdbc, a, unit, key), quantity);
  if (taken <= 0) return;
  var b = jdbc.queryForMap("SELECT item_name,unit FROM medicuria_operations.department_stock_balances WHERE cell_id=? AND facility_id=? AND unit_code=? AND item_key=?",
    a.cell(), a.facility(), unit, key);
  write(jdbc, a, UUID.randomUUID(), unit, key, item, null, (String) b.get("item_name"), (String) b.get("unit"), "RETURNED", -taken, cut(reference, 40), null, null, null);
 }
 /**
  * A department sends a stock item back: the return waits in the stores' list of returns (a RETURN form), in the transaction of the line, until the
  * storekeeper receives the goods. Batch and bin are those of the last issue to this department; without one the stores are not told, because a batch is
  * never invented, and the answer says so (storesTold false).
  */
 private void tellStores(OperationWorkflow.Actor a, String unit, UUID item, long quantity, String note, UUID line, UUID command) {
  if (item == null || quantity > 999_999) return;
  var from = jdbc.queryForList("SELECT m.lot_code,m.bin_code FROM medicuria_operations.stock_movements m JOIN medicuria_operations.stock_custody_records c "
    + "ON c.movement_id=m.movement_id WHERE m.cell_id=? AND m.facility_id=? AND m.item_id=? AND m.movement='ISSUE' AND c.unit_ref=? "
    + "ORDER BY m.occurred_at DESC,m.movement_id LIMIT 1", a.cell(), a.facility(), item, unit);
  if (from.isEmpty()) return;
  jdbc.update("INSERT INTO medicuria_operations.stock_office_forms(form_id,cell_id,facility_id,form_kind,page_code,subject_ref,fields,needs_sign,"
    + "single_person_allowed,state,recorded_by,command_id) VALUES(?,?,?,'RETURN','department-stock',?,jsonb_build_object('itemId',?::text,'bin',?::text,"
    + "'dept',?::text,'q',?::text,'why',?::text,'fromBook',?::text),false,false,'RECORDED',?,?)", UUID.randomUUID(), a.cell(), a.facility(),
    from.getFirst().get("lot_code"), item.toString(), from.getFirst().get("bin_code"), unit, Long.toString(quantity), note, line.toString(), a.actor(),
    StockOfficeFormsService.stepCommand(command, "department-return"));
 }
 /** One line as the page shows it; for a return, storesTold says whether it waits in the stores' list of returns. */
 private Map<String, Object> line(OperationWorkflow.Actor a, UUID id) {
  Map<String, Object> out = new LinkedHashMap<>(jdbc.queryForMap(LINE + "AND movement_id=?", a.cell(), a.facility(), id));
  if ("RETURNED".equals(out.get("kind"))) out.put("storesTold", !jdbc.queryForList("SELECT 1 FROM medicuria_operations.stock_office_forms "
    + "WHERE cell_id=? AND facility_id=? AND form_kind='RETURN' AND fields->>'fromBook'=?", a.cell(), a.facility(), id.toString()).isEmpty());
  return out;
 }

 /** What one department holds now: every article it ever received, with the par level where the stores set one. low: nothing left, or below the par level. */
 public Map<String, Object> stock(OperationWorkflow.Actor a, String unitCode) {
  a.require("m22:request");
  String code = unit(unitCode);
  return store.scoped(a, () -> {
   if (!office(a)) requests.requireMember(a, code, false);
   var items = jdbc.queryForList("SELECT b.item_key AS \"itemKey\",b.item_id::text AS \"stockItemId\",b.medicine_code AS \"medicineCode\","
     + "b.item_name AS name,b.unit,b.quantity,p.par_quantity AS \"parQuantity\",b.reorder_level AS \"reorderLevel\","
     + "b.to_count AS \"toCount\",b.dose_unit AS \"doseUnit\",b.dose_per_unit AS \"dosePerUnit\","
     + "(b.quantity<=0 OR (b.reorder_level IS NOT NULL AND b.quantity<=b.reorder_level) OR (p.par_quantity IS NOT NULL AND b.quantity<p.par_quantity)) AS low,"
     + "b.updated_at::text AS \"updatedAt\""
     + " FROM medicuria_operations.department_stock_balances b LEFT JOIN medicuria_operations.stock_par_levels p"
     + "  ON p.cell_id=b.cell_id AND p.facility_id=b.facility_id AND p.unit_code=b.unit_code AND p.item_id=b.item_id AND p.active"
     + " WHERE b.cell_id=? AND b.facility_id=? AND b.unit_code=? ORDER BY lower(b.item_name),b.item_key LIMIT 1000",
     a.cell(), a.facility(), code);
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("unitCode", code); out.put("items", items);
   // The head of the department sets the levels of its articles; the page offers the form to nobody else.
   out.put("head", isHead(a, code));
   return out;
  });
 }

 /** The book of one department, newest first, page by page; itemKey narrows it to one article. */
 public List<Map<String, Object>> history(OperationWorkflow.Actor a, String unitCode, String itemKey, int limit, int offset) {
  a.require("m22:request");
  String code = unit(unitCode);
  StockRequestService.paged(limit, offset);
  if (itemKey != null && (itemKey.length() > 200 || !itemKey.matches("(ITEM|MED):.{1,190}"))) throw new WorkflowViolation("invalid_reference");
  String order = "ORDER BY recorded_at DESC,movement_id LIMIT ? OFFSET ?";
  return store.scoped(a, () -> {
   if (!office(a)) requests.requireMember(a, code, false);
   return itemKey == null ? jdbc.queryForList(LINE + "AND unit_code=? " + order, a.cell(), a.facility(), code, limit, offset)
     : jdbc.queryForList(LINE + "AND unit_code=? AND item_key=? " + order, a.cell(), a.facility(), code, itemKey, limit, offset);
  });
 }

 /**
  * A member of the department writes what happened to an article it holds: used, sent back to the stores, thrown away because it expired, or counted.
  * Only an article the department received can be named, and no line takes more than the department holds: it counts first (ADJUSTED), which says why
  * the figure differs. A return, a disposal and a count that changes the figure need a note.
  */
 public Map<String, Object> record(OperationWorkflow.Actor a, String unitCode, NewMovement req) {
  a.require("m22:request");
  String code = unit(unitCode);
  if (req == null || req.kind() == null || !BY_HAND.contains(req.kind()) || req.itemKey() == null || req.itemKey().length() > 200) throw invalid();
  if (req.commandId() == null) throw new WorkflowViolation("idempotency_key_required");
  boolean count = "ADJUSTED".equals(req.kind());
  if (req.quantity() < (count ? 0 : 1) || req.quantity() > 1_000_000_000L) throw invalid();
  String note = StockRequestService.note(req.note());
  String hash = StockRequestService.sha("department-stock|" + code + "|" + req.itemKey() + "|" + req.kind() + "|" + req.quantity() + "|" + (note == null ? "" : note));
  return store.scoped(a, () -> {
   requests.requireMember(a, code, false);
   var done = jdbc.queryForList("SELECT movement_id::text AS id,request_hash FROM medicuria_operations.department_stock_movements "
     + "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?", a.cell(), a.facility(), a.actor(), req.commandId());
   if (!done.isEmpty()) {
    if (!hash.equals(String.valueOf(done.getFirst().get("request_hash")).strip())) throw new WorkflowViolation("idempotency_collision");
    return line(a, UUID.fromString((String) done.getFirst().get("id")));
   }
   var rows = jdbc.queryForList("SELECT item_id,medicine_code,item_name,unit,quantity FROM medicuria_operations.department_stock_balances "
     + "WHERE cell_id=? AND facility_id=? AND unit_code=? AND item_key=? FOR UPDATE", a.cell(), a.facility(), code, req.itemKey());
   if (rows.size() != 1) throw new WorkflowViolation("not_found");
   var b = rows.getFirst();
   long held = ((Number) b.get("quantity")).longValue();
   long change = count ? req.quantity() - held : -req.quantity();
   // A dose may have taken the book below nothing (V1851): a count brings it back, and no line by hand takes it further down.
   if (change < 0 && held + change < 0) throw new WorkflowViolation("insufficient_department_stock");
   if ((!"USED".equals(req.kind()) && change != 0) && (note == null || note.length() < 5)) throw new WorkflowViolation("short_reason_required");
   UUID id = UUID.randomUUID();
   write(jdbc, a, id, code, req.itemKey(), (UUID) b.get("item_id"), (String) b.get("medicine_code"), (String) b.get("item_name"), (String) b.get("unit"),
     req.kind(), change, null, note, req.commandId(), hash);
   // A medicine goes back to the pharmacy, anything else to the stores.
   if ("RETURNED".equals(req.kind()) && b.get("item_id") == null) MedicineSupplyRelay.sentBack(jdbc, a, requests, code, (String) b.get("medicine_code"),
     (String) b.get("item_name"), (String) b.get("unit"), req.quantity(), req.commandId());
   if ("RETURNED".equals(req.kind())) tellStores(a, code, (UUID) b.get("item_id"), req.quantity(), note, id, req.commandId());
   requests.audit(a, "DEPARTMENT_STOCK_" + req.kind(), null, req.kind(), req.commandId(), null, hash + "|" + id);
   return line(a, id);
  });
 }

 private boolean isHead(OperationWorkflow.Actor a, String unit) {
  return !jdbc.queryForList("SELECT 1 FROM medicuria_operations.stock_request_unit_members WHERE cell_id=? AND facility_id=? AND unit_code=? "
    + "AND actor_id=? AND role='HEAD'", a.cell(), a.facility(), unit, a.actor()).isEmpty();
 }

 /**
  * The head of the department sets, for one article it holds, the level under which it shows as low and how much of the dose unit one counted unit
  * holds. Setting the same values again changes nothing, so a repeated request is harmless. Audited in the same transaction.
  */
 public Map<String, Object> articleSettings(OperationWorkflow.Actor a, String unitCode, ArticleSettings req) {
  a.require("m22:request");
  String code = unit(unitCode);
  if (req == null || req.itemKey() == null || req.itemKey().length() > 200) throw invalid();
  if (req.reorderLevel() != null && (req.reorderLevel() < 0 || req.reorderLevel() > 1_000_000_000L)) throw invalid();
  String doseUnit = cut(req.doseUnit(), 40);
  if ((doseUnit == null) != (req.dosePerUnit() == null)) throw invalid();
  if (req.dosePerUnit() != null && (req.dosePerUnit().signum() <= 0 || req.dosePerUnit().compareTo(java.math.BigDecimal.valueOf(1_000_000_000L)) > 0
    || req.dosePerUnit().scale() > 6)) throw invalid();
  return store.scoped(a, () -> {
   requests.requireMember(a, code, true);
   int n = jdbc.update("UPDATE medicuria_operations.department_stock_balances SET reorder_level=?,dose_unit=?,dose_per_unit=?,settings_by=?,"
     + "settings_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND unit_code=? AND item_key=? AND (reorder_level,dose_unit,dose_per_unit) "
     + "IS DISTINCT FROM (?::bigint,?::varchar,?::numeric)", req.reorderLevel(), doseUnit, req.dosePerUnit(), a.actor(), a.cell(), a.facility(), code,
     req.itemKey(), req.reorderLevel(), doseUnit, req.dosePerUnit());
   if (n == 0 && jdbc.queryForList("SELECT 1 FROM medicuria_operations.department_stock_balances WHERE cell_id=? AND facility_id=? AND unit_code=? "
     + "AND item_key=?", a.cell(), a.facility(), code, req.itemKey()).isEmpty()) throw new WorkflowViolation("not_found");
   if (n == 1) requests.audit(a, "DEPARTMENT_STOCK_ARTICLE_SET", null, "SET", UUID.randomUUID(), null,
     code + "|" + req.itemKey() + "|" + req.reorderLevel() + "|" + doseUnit + "|" + req.dosePerUnit());
   return jdbc.queryForMap("SELECT item_key AS \"itemKey\",reorder_level AS \"reorderLevel\",dose_unit AS \"doseUnit\",dose_per_unit AS \"dosePerUnit\" "
     + "FROM medicuria_operations.department_stock_balances WHERE cell_id=? AND facility_id=? AND unit_code=? AND item_key=?",
     a.cell(), a.facility(), code, req.itemKey());
  });
 }

 // ---------------------------------------------------------------- doses given on the ward (V1851)
 /** The actor of what the dose reader writes for one hospital. */
 static OperationWorkflow.Actor doseReader(UUID cell, UUID facility) { return new OperationWorkflow.Actor(DOSE_PRINCIPAL, cell, facility, Set.of()); }
 /** A medicine name as it is compared: small letters, and anything that is not a letter or a figure counts as one space. */
 static String plainName(String name) {
  return name == null ? "" : java.text.Normalizer.normalize(name, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT)
    .replaceAll("[^a-z0-9]+", " ").strip();
 }
 /** WARD=UNIT pairs of the setting ward_stock_units. A text that does not have the form gives no pair. */
 static Map<String, String> wardUnits(String setting) {
  Map<String, String> out = new LinkedHashMap<>();
  if (setting == null || setting.isBlank() || !setting.strip().matches(WARD_UNITS_FORM)) return out;
  for (String pair : setting.strip().split(",")) { int i = pair.indexOf('='); out.putIfAbsent(pair.substring(0, i), pair.substring(i + 1)); }
  return out;
 }
 /**
  * How many counted units one dose takes. With "one unit holds dosePerUnit of doseUnit" set on the article and the dose written in that unit: the dose
  * divided by it, rounded up (a part of a tablet or an ampoule is a whole one taken). Otherwise one unit for one dose.
  */
 static long unitsOf(java.math.BigDecimal dose, String doseUnit, java.math.BigDecimal perUnit, String articleDoseUnit) {
  if (dose == null || doseUnit == null || perUnit == null || articleDoseUnit == null || dose.signum() <= 0 || perUnit.signum() <= 0
    || !doseUnit.strip().equalsIgnoreCase(articleDoseUnit.strip())) return 1;
  java.math.BigDecimal n = dose.divide(perUnit, 0, java.math.RoundingMode.CEILING);
  return n.compareTo(java.math.BigDecimal.ONE) < 0 ? 1 : n.compareTo(java.math.BigDecimal.valueOf(1_000_000L)) > 0 ? 1_000_000L : n.longValueExact();
 }
 /**
  * The department that holds the stock of a ward: the one the administrator named for it (setting ward_stock_units), else the unit with the ward's code,
  * else the unit with the ward's name in either language, else a new unit with the ward's own code and name (as a department of the staff register gets
  * one). A dose without a ward goes to the unit WARD_NOT_KNOWN, which the stock office sees. Call inside the scoped transaction.
  */
 String unitOfWard(OperationWorkflow.Actor a, String wardCode, String wardName) {
  String ward = cut(wardCode, 32), name = cut(wardName, 240);
  if (ward == null) return ensureUnit(a, NO_WARD_UNIT, "Ward not known", "Service non connu");
  String named = wardUnits(String.valueOf(FacilitySettings.storedOrDefault(jdbc, a.cell(), a.facility(), "M22", SETTING_WARD_UNITS))).get(ward);
  var units = jdbc.queryForList("SELECT unit_code,name_en,name_fr FROM medicuria_operations.stock_request_units WHERE cell_id=? AND facility_id=? "
    + "ORDER BY unit_code", a.cell(), a.facility());
  if (named != null) for (var u : units) if (named.equals(u.get("unit_code"))) return named;
  String key = StockRequestService.unitKey(ward), byName = StockRequestService.unitKey(name);
  for (var u : units) if (key.equals(u.get("unit_code"))) return key;
  if (!byName.isEmpty()) for (var u : units)
   if (byName.equals(u.get("unit_code")) || byName.equals(StockRequestService.unitKey((String) u.get("name_en")))
     || byName.equals(StockRequestService.unitKey((String) u.get("name_fr")))) return (String) u.get("unit_code");
  String made = key.length() >= 2 ? key : "WARD_" + key;
  if (!made.matches("[A-Z0-9_]{2,32}")) return ensureUnit(a, NO_WARD_UNIT, "Ward not known", "Service non connu");
  return ensureUnit(a, made, name == null ? ward : name, name == null ? ward : name);
 }
 private String ensureUnit(OperationWorkflow.Actor a, String code, String en, String fr) {
  int n = jdbc.update("INSERT INTO medicuria_operations.stock_request_units (cell_id,facility_id,unit_code,name_en,name_fr,active) "
    + "VALUES (?,?,?,?,?,true) ON CONFLICT DO NOTHING", a.cell(), a.facility(), code, en, fr);
  if (n == 1) requests.audit(a, "STOCK_UNIT_FROM_WARD", null, "ACTIVE", UUID.randomUUID(), null, code + "|" + en);
  return code;
 }

 /**
  * One dose, or one correction of a dose, in the book of the department of the ward. Never refuses for want of stock: PostgreSQL lets the quantity go
  * below zero or stops it at zero (setting department_stock_dose_below_zero) and marks the article "to count".
  * The article: the one the department holds under the medicine's code, else the one whose name reads the same, else a new article under the code
  * with the medicine's name, so nothing is lost and the head of department sees it.
  * Returns WRITTEN, DUPLICATE (already in the book), NOT_OURS (a correction of a dose that took nothing from a department) or UNCHANGED (an
  * amendment that does not change the units taken).
  */
 public String dose(UUID cell, UUID facility, DoseUse u) {
  if (u == null || cell == null || facility == null || u.doseId() == null || u.seq() < 0 || u.kind() == null || (u.seq() == 0) != GIVEN.equals(u.kind())
    || !(GIVEN.equals(u.kind()) || ENTERED_IN_ERROR.equals(u.kind()) || AMEND.equals(u.kind()))) throw invalid();
  OperationWorkflow.Actor a = doseReader(cell, facility);
  UUID writer = u.nurse() == null ? DOSE_PRINCIPAL : u.nurse();
  return store.scoped(a, () -> {
   if (!jdbc.queryForList("SELECT 1 FROM medicuria_operations.department_stock_movements WHERE cell_id=? AND facility_id=? AND dose_ref=? AND dose_seq=?",
     cell, facility, u.doseId(), u.seq()).isEmpty()) return "DUPLICATE";
   UUID id = UUID.randomUUID();
   UUID command = UUID.nameUUIDFromBytes(("department-stock-dose|" + u.doseId() + "|" + u.seq()).getBytes(java.nio.charset.StandardCharsets.UTF_8));
   String label = cut(u.patientLabel(), 80);
   if (GIVEN.equals(u.kind())) {
    String name = cut(u.medicineName(), 240), code = cut(u.medicineCode(), 160);
    if (code != null && !code.matches("[A-Za-z0-9_.:/-]{1,160}")) code = null;
    if (code != null) code = code.toUpperCase(Locale.ROOT);
    if (name == null) name = code == null ? "Medicine not named" : code;
    requests.ensureUnits(a);
    String unit = unitOfWard(a, u.wardCode(), u.wardName());
    Map<String, Object> article = article(a, unit, code, name);
    String key = article == null ? medicineKey(code, name) : (String) article.get("item_key");
    long units = article == null ? 1 : unitsOf(u.doseValue(), u.doseUnit(), (java.math.BigDecimal) article.get("dose_per_unit"), (String) article.get("dose_unit"));
    writeDose(a, id, unit, key, article == null ? null : (UUID) article.get("item_id"), article == null ? code : (String) article.get("medicine_code"),
      article == null ? name : (String) article.get("item_name"), article == null ? null : (String) article.get("unit"), "USED", -units, writer, u, label);
    requests.audit(a, "DEPARTMENT_STOCK_DOSE", null, "USED", command, null, u.doseId() + "|0|" + id);
    return "WRITTEN";
   }
   // A correction: the article and the department of the dose itself, whatever ward the patient is in now.
   var lines = jdbc.queryForList("SELECT unit_code,item_key,item_id,medicine_code,item_name,unit,quantity,short_by,dose_seq FROM medicuria_operations.department_stock_movements "
     + "WHERE cell_id=? AND facility_id=? AND dose_ref=? ORDER BY dose_seq", cell, facility, u.doseId());
   if (lines.isEmpty() || ((Number) lines.getFirst().get("dose_seq")).intValue() != 0) return "NOT_OURS";
   var first = lines.getFirst();
   String unit = (String) first.get("unit_code"), key = (String) first.get("item_key");
   // What the dose took from the book so far (a quantity below zero), and what it could not take because the book was empty.
   long taken = 0, missing = 0;
   for (var l : lines) { taken += ((Number) l.get("quantity")).longValue(); missing += ((Number) l.get("short_by")).longValue(); }
   long change;
   if (ENTERED_IN_ERROR.equals(u.kind())) change = -taken;
   else {
    if (u.doseValue() == null || u.doseUnit() == null) return "UNCHANGED";
    var b = jdbc.queryForList("SELECT dose_unit,dose_per_unit FROM medicuria_operations.department_stock_balances WHERE cell_id=? AND facility_id=? "
      + "AND unit_code=? AND item_key=? FOR UPDATE", cell, facility, unit, key);
    long units = b.isEmpty() ? 1 : unitsOf(u.doseValue(), u.doseUnit(), (java.math.BigDecimal) b.getFirst().get("dose_per_unit"), (String) b.getFirst().get("dose_unit"));
    change = -units - (taken - missing);
    if (change == 0) return "UNCHANGED";
   }
   writeDose(a, id, unit, key, (UUID) first.get("item_id"), (String) first.get("medicine_code"), (String) first.get("item_name"), (String) first.get("unit"),
     "CORRECTED", change, writer, u, label);
   requests.audit(a, "DEPARTMENT_STOCK_DOSE", null, "CORRECTED", command, null, u.doseId() + "|" + u.seq() + "|" + id);
   return "WRITTEN";
  });
 }
 /** The article of the department for a medicine: by its code, else by its name read plainly; the fullest one when several read the same. Locked. */
 private Map<String, Object> article(OperationWorkflow.Actor a, String unit, String code, String name) {
  String cols = "SELECT item_key,item_id,medicine_code,item_name,unit,dose_unit,dose_per_unit FROM medicuria_operations.department_stock_balances "
    + "WHERE cell_id=? AND facility_id=? AND unit_code=? ";
  if (code != null) {
   var rows = jdbc.queryForList(cols + "AND upper(medicine_code)=? ORDER BY quantity DESC,item_key LIMIT 1 FOR UPDATE", a.cell(), a.facility(), unit, code);
   if (!rows.isEmpty()) return rows.getFirst();
  }
  String plain = plainName(name);
  if (plain.isEmpty()) return null;
  for (var r : jdbc.queryForList(cols + "AND item_key LIKE 'MED:%' ORDER BY quantity DESC,item_key FOR UPDATE", a.cell(), a.facility(), unit))
   if (plain.equals(plainName((String) r.get("item_name")))) return r;
  return null;
 }
 private void writeDose(OperationWorkflow.Actor a, UUID id, String unit, String key, UUID item, String medicine, String name, String itemUnit, String kind,
   long change, UUID writer, DoseUse u, String label) {
  jdbc.update("INSERT INTO medicuria_operations.department_stock_movements (movement_id,cell_id,facility_id,unit_code,item_key,item_id,medicine_code,"
    + "item_name,unit,kind,quantity,balance_after,actor_id,dose_ref,dose_seq,patient_ref,patient_label,ward_code) VALUES (?,?,?,?,?,?,?,?,?,?,?,0,?,?,?,?,?,?)",
    id, a.cell(), a.facility(), unit, key, item, medicine, name, itemUnit, kind, change, writer, u.doseId(), u.seq(), u.patientId(), label, cut(u.wardCode(), 32));
 }
}
