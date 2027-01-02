package org.medicuria.operations;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.util.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OpeningStockFile;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.StockClassGuard;
import org.medicuria.operations.domain.StockLedger;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Opening stock from Excel (V1870; owner, 28 December 2026: "Stock will be loaded via Excel. Build a template for them to download and fill and
 * upload."). The stores download a template that carries the hospital's own categories, units and locations, fill one line per item, batch and
 * location, and send the file back.
 *  1. {@link #template}: the workbook to fill (m22:read).
 *  2. {@link #check}: reads the file and says, line by line, what would happen and what is wrong. Nothing is written (m22:receive).
 *  3. {@link #send}: the same check again, and a file without an error is kept as one record with its lines (m22:receive, and m22:reorder when it
 *     creates items). Where the hospital lets one person do both it is applied at once; otherwise it waits for a leader.
 *  4. {@link #decide}: a leader applies or refuses a waiting file. Which leader jobs may is the hospital's pick (setting opening_stock_approvers);
 *     the person who sent the file never applies it unless the hospital lets one person (setting opening_stock_second_person = 0).
 * Applying is one transaction: the missing items are created, the batches recorded, and each quantity enters the ledger as an OPENING_BALANCE
 * movement through {@link StockLedger#open} with the file as its evidence, valued at the unit cost of its line. PostgreSQL refuses such a movement
 * without its applied file, refuses the same file twice, and stamps who may decide from the settings (V1870). The audit and outbox rows are
 * written in the same transaction. General stores only: a medicine is refused here as everywhere in M22; the pharmacy keeps its own stock.
 */
@Service
public final class OpeningStockService {
 // The keys of the settings of this work; each is declared with its bounds in FacilitySettings (SettingSpec.number, SettingSpec.text).
 // The name of the first ends in second_person, so switching it off takes two people, in the service and in PostgreSQL (V1666).
 static final String SECOND_PERSON = "opening_stock_second_person", APPROVERS = "opening_stock_approvers", MAX_ROWS = "opening_stock_max_rows",
   MAX_KB = "opening_stock_max_file_kb", EXPIRED_ALLOWED = "opening_stock_expired_batch_allowed", NEW_LOCATION = "opening_stock_new_location_allowed",
   CURRENCY = "opening_stock_currency", SAME_LINE_ONCE = "opening_stock_same_line_once";
 /** The leader jobs a hospital may pick from, and the form of the setting: one to four of them, separated by commas. V1870 reads the same form. */
 static final List<String> LEADER_JOBS = List.of("STORES_MANAGER", "FINANCE_MANAGER", "HOSPITAL_DIRECTOR", "ADMINISTRATOR");
 static final String APPROVERS_FORM = "(STORES_MANAGER|FINANCE_MANAGER|HOSPITAL_DIRECTOR|ADMINISTRATOR)(,(STORES_MANAGER|FINANCE_MANAGER|HOSPITAL_DIRECTOR|ADMINISTRATOR)){0,3}";
 static final String APPROVERS_SHIPPED = "STORES_MANAGER,FINANCE_MANAGER";
 static final String CURRENCY_FORM = "[A-Z]{3}";
 /** The batch of goods that carry none. */
 static final String NO_BATCH = "NO-BATCH";
 /** The person who sent the file, as the one who decided it. */
 static final String UPLOADER = "UPLOADER";
 /** Most lines of a check that the answer carries, the ones with an error first; the totals always cover the whole file. */
 static final int ROWS_SHOWN = 1000;
 /** The store classes in words, so a file may name a category by its code or by its name in either language (apps/web/lib/stores-stock-classes.json). */
 static final List<String[]> CLASS_WORDS = List.of(
   new String[]{"GENERAL_SUPPLIES", "General supplies", "Fournitures g\u00e9n\u00e9rales"},
   new String[]{"HOUSEKEEPING", "Housekeeping", "Entretien m\u00e9nager"},
   new String[]{"LINEN", "Linen", "Linge"},
   new String[]{"STATIONERY", "Stationery", "Papeterie"},
   new String[]{"MAINTENANCE_SPARES", "Maintenance spares", "Pi\u00e8ces de maintenance"},
   new String[]{"LABORATORY_SUPPLIES", "Laboratory supplies and reagents", "Fournitures et r\u00e9actifs de laboratoire"});
 private static final String CODE = "[A-Za-z0-9_.:/-]{1,160}";
 private static final String M = "medicuria_operations.";
 private static final String VIEW = "SELECT import_id::text AS \"importId\",file_name AS \"fileName\",file_sha256 AS \"fileSha256\",file_kind AS \"fileKind\","
   + "row_count AS \"rowCount\",items_to_create AS \"itemsToCreate\",batch_count AS \"batchCount\",total_quantity AS \"totalQuantity\","
   + "total_value_minor AS \"totalValueMinor\",unvalued_lines AS \"unvaluedLines\",trim(currency) AS currency,state,"
   + "single_person_allowed AS \"singlePersonAllowed\",approver_jobs AS \"approverJobs\",uploaded_by::text AS \"uploadedBy\","
   + "uploaded_at::text AS \"uploadedAt\",decided_by::text AS \"decidedBy\",decided_as AS \"decidedAs\",decided_at::text AS \"decidedAt\","
   + "decision_note AS \"decisionNote\" FROM " + M + "stock_opening_imports WHERE cell_id=? AND facility_id=? ";
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 private final StockRequestService requests;
 public OpeningStockService(OperationsStore store, JdbcTemplate jdbc, StockRequestService requests) {
  this.store = Objects.requireNonNull(store); this.jdbc = Objects.requireNonNull(jdbc); this.requests = Objects.requireNonNull(requests);
 }

 /** The file as the browser sends it: its name and its bytes in base64. */
 public record FileRequest(String fileName, String contentBase64) {}
 public record SendRequest(String fileName, String contentBase64, UUID commandId) {}
 public record DecisionRequest(Boolean accept, String note, UUID commandId) {}

 // ---------------------------------------------------------------- who may
 /**
  * The leader jobs a person holds, told by the rights only those jobs carry (deploy/synthetic/init/job-accounts.catalog): the head of the stores
  * approves requests and receives goods, the finance manager corrects stock, the hospital director approves disposals, the administrator manages
  * the stores settings. The hospital has no other record of a job here: the verified grant is the job.
  */
 static Set<String> leaderJobs(OperationWorkflow.Actor a) {
  Set<String> p = a.permissions(), out = new LinkedHashSet<>();
  if (org.medicuria.operations.api.DecisionJobs.ownRight(p, "m22:approve") && p.contains("m22:receive")) out.add("STORES_MANAGER");
  if (p.contains("m22:adjust")) out.add("FINANCE_MANAGER");
  if (p.contains("m22:disposal_approve")) out.add("HOSPITAL_DIRECTOR");
  if (p.contains("m22:settings_manage")) out.add("ADMINISTRATOR");
  return out;
 }
 /** The jobs the hospital picked. A stored text that lost its form counts as the shipped pick, as in PostgreSQL. */
 private List<String> approvers(OperationWorkflow.Actor a) {
  String v = String.valueOf(FacilitySettings.storedOrDefault(jdbc, a.cell(), a.facility(), "M22", APPROVERS)).strip();
  return List.of((v.matches(APPROVERS_FORM) ? v : APPROVERS_SHIPPED).split(","));
 }
 /** The job under which this person may decide a file somebody else sent, or null. */
 private String approverJob(OperationWorkflow.Actor a) {
  Set<String> mine = leaderJobs(a);
  for (String job : approvers(a)) if (mine.contains(job)) return job;
  return null;
 }
 private boolean secondPersonRequired(OperationWorkflow.Actor a) { return FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", SECOND_PERSON) != 0; }
 /** Reading the files and their lines: the stores (m22:read), or a leader the hospital picked. */
 private void requireReader(OperationWorkflow.Actor a) {
  a.requireAny("m22:read", "m22:approve", "m22:adjust", "m22:disposal_approve", "m22:settings_manage");
  if (!a.permissions().contains("m22:read") && approverJob(a) == null) throw new WorkflowViolation("capability_denied");
 }
 private static UUID id(String v) {
  try { return UUID.fromString(v); } catch (RuntimeException e) { throw new WorkflowViolation("invalid_reference"); }
 }
 private static String sha(byte[] bytes) {
  try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)); }
  catch (NoSuchAlgorithmException e) { throw new IllegalStateException("sha256_unavailable", e); }
 }
 private <T> T scoped(OperationWorkflow.Actor a, java.util.function.Supplier<T> work) {
  try { return store.scoped(a, work); }
  catch (DataIntegrityViolationException e) { throw new WorkflowViolation(OperationsErrors.retiredOr(e, "concurrent_conflict")); }
 }
 /** The name of the file, without a folder, at most 200 characters. */
 private static String fileName(String v) {
  if (v == null) throw new WorkflowViolation("opening_file_type_refused");
  String t = OpeningStockFile.cleanName(v);
  if (t.isEmpty()) throw new WorkflowViolation("opening_file_type_refused");
  return t;
 }
 /** The bytes of the file. The hardest bound is here, before anything is decoded; the hospital's own bound is checked in the transaction. */
 private static byte[] bytes(String base64) {
  if (base64 == null || base64.isBlank()) throw new WorkflowViolation("opening_file_empty");
  if (base64.length() > 12_000_000) throw new WorkflowViolation("opening_file_too_large");
  try { return Base64.getDecoder().decode(base64.strip()); }
  catch (IllegalArgumentException e) { throw new WorkflowViolation("opening_file_unreadable"); }
 }

 // ---------------------------------------------------------------- 1. the template
 /** The template with this hospital's lists: {fileName, mediaType, contentBase64, maxRows, maxFileKb}. */
 public Map<String, Object> template(OperationWorkflow.Actor a) {
  a.require("m22:read");
  return scoped(a, () -> {
   List<String> units = jdbc.queryForList("SELECT DISTINCT btrim(fields->>'unit') AS unit FROM " + M + "items WHERE cell_id=? AND facility_id=? AND module_id='M22' "
     + "AND record_type='STOCK_ITEM' AND btrim(COALESCE(fields->>'unit',''))<>'' ORDER BY 1 LIMIT 300", String.class, a.cell(), a.facility());
   List<String[]> places = new ArrayList<>();
   for (var r : jdbc.queryForList(LOCATIONS + " ORDER BY 1 LIMIT 2000", a.cell(), a.facility(), a.cell(), a.facility(), a.cell(), a.facility()))
    places.add(new String[]{(String) r.get("bin"), (String) r.get("store")});
   int maxRows = (int) FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", MAX_ROWS);
   byte[] file = OpeningStockFile.template(new OpeningStockFile.Lists(CLASS_WORDS, units, places, currency(a), maxRows,
     FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", EXPIRED_ALLOWED) != 0));
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("fileName", "opening-stock-template.xlsx"); out.put("mediaType", OpeningStockFile.XLSX_TYPE);
   out.put("contentBase64", Base64.getEncoder().encodeToString(file));
   out.put("maxRows", maxRows); out.put("maxFileKb", FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", MAX_KB));
   return out;
  });
 }
 /** The locations the stores know, in capitals, each with the name of its store: the shelves and bins added on "Stores and bins" that are in use, and every location that already holds stock. */
 private static final String LOCATIONS = "SELECT x.bin,(SELECT n.fields->>'n' FROM " + M + "stock_office_forms n WHERE n.cell_id=? AND n.facility_id=? AND n.form_kind='STORE' "
   + "AND n.form_id::text=" + M + "m22_store_of_bin(x.cell_id,x.facility_id,x.bin)) AS store FROM ("
   + "SELECT DISTINCT f.cell_id,f.facility_id,upper(btrim(f.fields->>'b')) AS bin FROM " + M + "stock_office_forms f WHERE f.cell_id=? AND f.facility_id=? "
   + "AND f.form_kind IN('BIN','STORE') AND f.state<>'REFUSED' AND upper(btrim(COALESCE(f.fields->>'b',''))) ~ '^[A-Z0-9_.:/-]{1,160}$' "
   + "UNION SELECT DISTINCT b.cell_id,b.facility_id,upper(b.bin_code) FROM " + M + "stock_balances b WHERE b.cell_id=? AND b.facility_id=?) x";
 private String currency(OperationWorkflow.Actor a) {
  String v = String.valueOf(FacilitySettings.storedOrDefault(jdbc, a.cell(), a.facility(), "M22", CURRENCY)).strip().toUpperCase(Locale.ROOT);
  // The setting accepts three capital letters; a code no currency bears is the administrator's to correct.
  try { return java.util.Currency.getInstance(v).getCurrencyCode(); }
  catch (IllegalArgumentException e) { throw new WorkflowViolation("opening_stock_currency_unknown"); }
 }

 // ---------------------------------------------------------------- 2. the check
 /** One line of the file as it will be kept, or with what is wrong with it. */
 record Line(int line, String action, UUID itemId, String sku, String title, String titleFr, String stockClass, String unit, BigDecimal packSize, String bin,
   String lot, LocalDate expiry, Long quantity, Long unitCostMinor, Long reorderLevel, Long minimum, Long maximum, boolean controlled, String note,
   List<String> errors) {}
 /** The whole file, checked. */
 record Checked(String fileName, String sha, OpeningStockFile.Kind kind, List<Line> lines, String currency, Map<String, Object> already, Set<Integer> loadedBefore) {
  long errorLines() { return lines.stream().filter(l -> !l.errors().isEmpty()).count(); }
 }
 /** What a stock item of the stores is, for the check. */
 private record Known(UUID id, String title, String unit, String stockClass, boolean retired) {}

 /**
  * Reads the file and checks every line. Writes nothing. The answer: fileName, fileSha256, fileKind, currency, rowCount, errorLines,
  * itemsToCreate, itemsToAddTo, batchCount, totalQuantity, totalValueMinor, unvaluedLines, secondPersonRequired, approverJobs, alreadySent
  * (the record of the same file when it waits or was applied), rows (at most 1,000, the lines with an error first) and rowsShown.
  */
 public Map<String, Object> check(OperationWorkflow.Actor a, FileRequest r) {
  a.require("m22:receive");
  if (r == null) throw new WorkflowViolation("opening_file_empty");
  String name = fileName(r.fileName());
  byte[] file = bytes(r.contentBase64());
  return scoped(a, () -> answer(a, checked(a, name, file)));
 }
 private Checked checked(OperationWorkflow.Actor a, String name, byte[] file) {
  if (file.length > FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", MAX_KB) * 1024L) throw new WorkflowViolation("opening_file_too_large");
  int maxRows = (int) FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", MAX_ROWS);
  OpeningStockFile.Sheet sheet = OpeningStockFile.read(file, name, maxRows);
  if (!sheet.missing().isEmpty()) throw new WorkflowViolation("opening_file_headings_missing");
  if (sheet.rows().isEmpty()) throw new WorkflowViolation("opening_file_empty");
  String sha = sha(file), currency = currency(a);
  int digits = Math.max(0, java.util.Currency.getInstance(currency).getDefaultFractionDigits());
  boolean expiredAllowed = FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", EXPIRED_ALLOWED) != 0;
  boolean newLocation = FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", NEW_LOCATION) != 0;
  LocalDate today = store.hospitalToday();
  // What the stores already hold, read once.
  Map<String, Known> items = new HashMap<>();
  for (var i : jdbc.queryForList("SELECT i.id,upper(btrim(i.fields->>'sku')) AS sku,i.fields->>'title' AS title,btrim(COALESCE(i.fields->>'unit','')) AS unit,"
    + "i.fields->>'stockClass' AS cls,EXISTS(SELECT 1 FROM " + M + "stock_retirements t WHERE t.cell_id=i.cell_id AND t.facility_id=i.facility_id AND t.item_id=i.id "
    + "AND t.restored_at IS NULL) AS retired FROM " + M + "items i WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M22' AND i.record_type='STOCK_ITEM' "
    + "AND i.fields->>'sku' IS NOT NULL", a.cell(), a.facility()))
   items.putIfAbsent((String) i.get("sku"), new Known((UUID) i.get("id"), (String) i.get("title"), (String) i.get("unit"), (String) i.get("cls"), Boolean.TRUE.equals(i.get("retired"))));
  Set<String> places = new HashSet<>(), recalled = new HashSet<>();
  Map<String, Boolean> retiredPlaces = new HashMap<>();
  for (var p : jdbc.queryForList(LOCATIONS, a.cell(), a.facility(), a.cell(), a.facility(), a.cell(), a.facility())) places.add((String) p.get("bin"));
  for (String lot : jdbc.queryForList("SELECT lot_code FROM " + M + "stock_recalls WHERE cell_id=? AND facility_id=? AND status='OPEN'", String.class, a.cell(), a.facility())) recalled.add(lot);
  Map<String, String> lotExpiry = new HashMap<>();
  for (var l : jdbc.queryForList("SELECT item_id::text AS item,lot_code,expiry_date::text AS exp FROM " + M + "stock_lots WHERE cell_id=? AND facility_id=?", a.cell(), a.facility()))
   lotExpiry.put(l.get("item") + "|" + l.get("lot_code"), (String) l.get("exp"));
  // What an earlier file already loaded: the same workbook saved again has other bytes, so the SHA-256 does not know it (V1950).
  Set<String> loaded = new HashSet<>();
  for (var m : jdbc.queryForList("SELECT DISTINCT item_id::text AS item,lot_code,bin_code FROM " + M + "stock_movements WHERE cell_id=? AND facility_id=? AND movement='"
    + StockLedger.Movement.OPENING_BALANCE.name() + "'", a.cell(), a.facility())) loaded.add(m.get("item") + "|" + m.get("lot_code") + "|" + m.get("bin_code"));
  boolean once = sameLineOnce(a);
  Set<Integer> loadedBefore = new HashSet<>();
  Map<String, String> classes = new HashMap<>();
  for (String[] c : CLASS_WORDS) { classes.put(OpeningStockFile.plainText(c[0]), c[0]); classes.put(OpeningStockFile.plainText(c[0].replace('_', ' ')), c[0]);
   classes.put(OpeningStockFile.plainText(c[1]), c[0]); classes.put(OpeningStockFile.plainText(c[2]), c[0]); }

  UUID fileId = UUID.nameUUIDFromBytes((a.cell() + ":" + a.facility() + ":opening-stock:" + sha).getBytes(StandardCharsets.UTF_8));
  List<Line> out = new ArrayList<>();
  Map<String, Integer> seen = new HashMap<>();
  Map<String, String[]> firstOfCode = new HashMap<>();
  Map<String, String> expiryInFile = new HashMap<>();
  for (OpeningStockFile.Row row : sheet.rows()) {
   List<String> e = new ArrayList<>();
   String sku = row.get("code").toUpperCase(Locale.ROOT);
   if (sku.isEmpty()) e.add("missing_item_code"); else if (!sku.matches(CODE)) e.add("invalid_item_code");
   Known known = items.get(sku);
   if (known != null && known.retired()) e.add("item_retired");
   String title = row.get("name");
   if (title.isEmpty()) { if (known == null) e.add("missing_item_name"); else title = known.title() == null ? sku : known.title(); }
   else if (title.length() > 240) e.add("name_too_long");
   String titleFr = row.get("nameFr");
   if (titleFr.length() > 240) { e.add("name_too_long"); titleFr = ""; }
   // The category: a code of the list, or its name in either language. A medicine belongs to the pharmacy.
   String category = row.get("category"), cls = classes.get(OpeningStockFile.plainText(category));
   if (category.isEmpty()) { if (known == null) e.add("missing_category"); else cls = known.stockClass() == null ? StockClassGuard.DEFAULT_CLASS : known.stockClass(); }
   else if (cls == null) e.add(StockClassGuard.advisoryTokens(category.replace(' ', '_') + "_").isEmpty() && !OpeningStockFile.plainText(category).matches(".*(medicine|medicament|medication).*")
     ? "unknown_category" : "medicine_belongs_to_pharmacy");
   else if (known != null && known.stockClass() != null && !known.stockClass().equals(cls)) e.add("category_differs_from_item");
   String unit = row.get("unit");
   if (unit.isEmpty()) { if (known == null) e.add("missing_unit"); else unit = known.unit(); }
   else if (unit.length() > 40) e.add("unit_too_long");
   else if (known != null && !known.unit().isEmpty() && !known.unit().equalsIgnoreCase(unit)) e.add("unit_differs_from_item");
   else if (known != null && !known.unit().isEmpty()) unit = known.unit();
   BigDecimal pack = null;
   if (!row.get("packSize").isEmpty()) {
    pack = OpeningStockFile.decimal(row.get("packSize"));
    if (pack == null || pack.signum() <= 0 || pack.compareTo(BigDecimal.valueOf(1_000_000)) > 0 || pack.stripTrailingZeros().scale() > 4) { e.add("invalid_pack_size"); pack = null; }
   }
   String bin = row.get("location").toUpperCase(Locale.ROOT);
   if (bin.isEmpty()) e.add("missing_location"); else if (!bin.matches(CODE)) e.add("invalid_location");
   else if (!places.contains(bin) && !newLocation) e.add("unknown_location");
   else if (retiredPlaces.computeIfAbsent(bin, b -> retiredPlace(a, b))) e.add("location_retired");
   String lot = row.get("batch").isEmpty() ? NO_BATCH : row.get("batch").toUpperCase(Locale.ROOT);
   if (!lot.matches(CODE)) e.add("invalid_batch"); else if (recalled.contains(lot)) e.add("batch_recalled");
   LocalDate expiry = null;
   if (!row.get("expiry").isEmpty()) {
    expiry = OpeningStockFile.date(row.get("expiry"), sheet.date1904());
    if (expiry == null) e.add("invalid_expiry_date");
    else if (expiry.isBefore(today) && !expiredAllowed) e.add("batch_expired");
   }
   if (expiry != null && known != null) {
    String stored = lotExpiry.get(known.id() + "|" + lot);
    if (lotExpiry.containsKey(known.id() + "|" + lot) && !expiry.toString().equals(stored)) e.add("expiry_differs_from_batch");
   }
   // One batch of one item has one expiry date, on every line of the file.
   String inFile = expiryInFile.putIfAbsent(sku + "|" + lot, String.valueOf(expiry));
   if (inFile != null && !inFile.equals(String.valueOf(expiry))) e.add("expiry_differs_in_file");
   Long quantity = null;
   if (row.get("quantity").isEmpty()) e.add("missing_quantity");
   else {
    quantity = OpeningStockFile.whole(row.get("quantity"));
    if (quantity == null || quantity < 1) { e.add("invalid_quantity"); quantity = null; }
    else if (quantity > 1_000_000) { e.add("quantity_too_large"); quantity = null; }
   }
   Long cost = null;
   if (!row.get("unitCost").isEmpty()) {
    BigDecimal c = OpeningStockFile.decimal(row.get("unitCost"));
    BigDecimal minor = c == null ? null : c.movePointRight(digits);
    if (minor == null || minor.signum() < 0 || minor.stripTrailingZeros().scale() > 0 || minor.compareTo(BigDecimal.valueOf(1_000_000_000_000L)) > 0) e.add("invalid_unit_cost");
    else cost = minor.longValueExact();
   }
   Long[] levels = new Long[3];
   String[] levelKeys = {"minimum", "reorderLevel", "maximum"};
   boolean levelsRead = true;
   for (int i = 0; i < 3; i++) {
    String v = row.get(levelKeys[i]);
    if (v.isEmpty()) continue;
    levels[i] = OpeningStockFile.whole(v);
    if (levels[i] == null || levels[i] < 0 || levels[i] > 1_000_000_000L) { levels[i] = null; levelsRead = false; }
   }
   if (!levelsRead) e.add("invalid_level");
   else if ((levels[0] != null && levels[0] > (levels[1] == null ? 0 : levels[1])) || (levels[2] != null && levels[2] < (levels[1] == null ? 0 : levels[1]))) e.add("level_order");
   Boolean controlled = OpeningStockFile.yesNo(row.get("controlled"));
   if (controlled == null) { e.add("invalid_controlled"); controlled = false; }
   String note = row.get("note");
   if (note.length() > 500) { e.add("note_too_long"); note = note.substring(0, 500); }
   // A new item stands on several lines (one per batch and location): they must say the same about it.
   if (known == null && !sku.isEmpty()) {
    String[] first = firstOfCode.putIfAbsent(sku, new String[]{title, String.valueOf(cls), unit.toLowerCase(Locale.ROOT)});
    if (first != null && (!first[1].equals(String.valueOf(cls)) || !first[2].equals(unit.toLowerCase(Locale.ROOT)))) e.add("item_differs_in_file");
   }
   Integer before = seen.putIfAbsent(sku + "|" + lot + "|" + bin, row.line());
   if (before != null && !sku.isEmpty()) e.add("duplicate_line");
   if (known != null && loaded.contains(known.id() + "|" + lot + "|" + bin)) { loadedBefore.add(row.line()); if (once) e.add("already_loaded"); }
   UUID itemId = known != null ? known.id() : UUID.nameUUIDFromBytes((fileId + ":" + sku).getBytes(StandardCharsets.UTF_8));
   out.add(new Line(row.line(), known == null ? "CREATE_ITEM" : "ADD_STOCK", itemId, sku, title, titleFr.isEmpty() ? null : titleFr, cls, unit, pack, bin, lot, expiry,
     quantity, cost, levels[1], levels[0], levels[2], controlled, note.isEmpty() ? null : note, List.copyOf(e)));
  }
  var same = jdbc.queryForList(VIEW + "AND file_sha256=? AND state<>'REFUSED'", a.cell(), a.facility(), sha);
  return new Checked(name, sha, sheet.kind(), out, currency, same.isEmpty() ? null : same.getFirst(), loadedBefore);
 }
 /** Whether an item, batch and location loaded by one opening file may not be loaded by another. Read as PostgreSQL reads it (V1950). */
 private boolean sameLineOnce(OperationWorkflow.Actor a) {
  Long v = jdbc.queryForObject("SELECT " + M + "hospital_setting(?,?,'M22',?,1)", Long.class, a.cell(), a.facility(), SAME_LINE_ONCE);
  return v != null && v == 1;
 }
 /** Whether a location, or its store, was taken out of use (the rule of m22_refuse_retired_bin, V1316). */
 private boolean retiredPlace(OperationWorkflow.Actor a, String bin) {
  return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM " + M + "stock_retirements r WHERE r.cell_id=? AND r.facility_id=? AND r.restored_at IS NULL "
    + "AND ((r.subject_kind='BIN' AND r.subject_ref=?) OR (r.subject_kind='STORE' AND r.subject_ref=" + M + "m22_store_of_bin(?,?,?))))",
    Boolean.class, a.cell(), a.facility(), bin, a.cell(), a.facility(), bin));
 }
 private static Map<String, Object> row(Line l) {
  Map<String, Object> m = new LinkedHashMap<>();
  m.put("line", l.line()); m.put("action", l.action()); m.put("code", l.sku()); m.put("name", l.title()); m.put("category", l.stockClass());
  m.put("unit", l.unit()); m.put("location", l.bin()); m.put("batch", NO_BATCH.equals(l.lot()) ? null : l.lot());
  m.put("expiryDate", l.expiry() == null ? null : l.expiry().toString()); m.put("quantity", l.quantity()); m.put("unitCostMinor", l.unitCostMinor());
  m.put("valueMinor", l.quantity() == null || l.unitCostMinor() == null ? null : Math.multiplyExact(l.quantity(), l.unitCostMinor()));
  m.put("errors", l.errors());
  return m;
 }
 private Map<String, Object> answer(OperationWorkflow.Actor a, Checked c) {
  Map<String, Object> out = new LinkedHashMap<>();
  out.put("fileName", c.fileName()); out.put("fileSha256", c.sha()); out.put("fileKind", c.kind().name()); out.put("currency", c.currency());
  out.putAll(totals(c));
  out.put("errorLines", c.errorLines());
  out.put("linesLoadedBefore", c.loadedBefore().size());
  out.put("secondPersonRequired", secondPersonRequired(a)); out.put("approverJobs", approvers(a));
  out.put("alreadySent", c.already());
  List<Map<String, Object>> rows = new ArrayList<>();
  for (Line l : c.lines()) if (!l.errors().isEmpty() && rows.size() < ROWS_SHOWN) rows.add(row(l));
  for (Line l : c.lines()) if (l.errors().isEmpty() && rows.size() < ROWS_SHOWN) rows.add(row(l));
  out.put("rows", rows); out.put("rowsShown", rows.size());
  return out;
 }
 /** The totals of the lines without an error: what applying the file would add. */
 private static Map<String, Object> totals(Checked c) {
  Set<String> create = new HashSet<>(), add = new HashSet<>(), batches = new HashSet<>();
  long quantity = 0, value = 0, unvalued = 0;
  for (Line l : c.lines()) {
   if (!l.errors().isEmpty()) continue;
   ("CREATE_ITEM".equals(l.action()) ? create : add).add(l.sku());
   if (!NO_BATCH.equals(l.lot())) batches.add(l.sku() + "|" + l.lot());
   quantity = Math.addExact(quantity, l.quantity());
   if (l.unitCostMinor() == null) unvalued++; else value = Math.addExact(value, Math.multiplyExact(l.quantity(), l.unitCostMinor()));
  }
  Map<String, Object> out = new LinkedHashMap<>();
  out.put("rowCount", c.lines().size()); out.put("itemsToCreate", create.size()); out.put("itemsToAddTo", add.size()); out.put("batchCount", batches.size());
  out.put("totalQuantity", quantity); out.put("totalValueMinor", value); out.put("unvaluedLines", unvalued);
  return out;
 }

 // ---------------------------------------------------------------- 3. sending the file in
 /**
  * Keeps a file without an error as one record with its lines. Where one person may do both it is applied in the same transaction; otherwise it
  * waits for a leader. The same file again (same SHA-256), by anybody, answers the record it already has and writes nothing: one file is applied
  * once. 422 opening_file_has_errors when a line is wrong: nothing is kept.
  */
 public Map<String, Object> send(OperationWorkflow.Actor a, SendRequest r) {
  a.require("m22:receive");
  if (r == null) throw new WorkflowViolation("opening_file_empty");
  if (r.commandId() == null) throw new WorkflowViolation("idempotency_key_required");
  String name = fileName(r.fileName());
  byte[] file = bytes(r.contentBase64());
  String sha = sha(file);
  boolean creator = a.permissions().contains("m22:reorder");
  return scoped(a, () -> {
   // One file at a time per hospital, so two people cannot send the same file together.
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,0))::text", a.cell() + ":" + a.facility() + ":m22-opening-stock");
   var mine = jdbc.queryForList("SELECT import_id,file_sha256 FROM " + M + "stock_opening_imports WHERE cell_id=? AND facility_id=? AND uploaded_by=? AND command_id=?",
     a.cell(), a.facility(), a.actor(), r.commandId());
   if (!mine.isEmpty()) {
    if (!sha.equals(String.valueOf(mine.getFirst().get("file_sha256")).strip())) throw new WorkflowViolation("idempotency_collision");
    return view(a, (UUID) mine.getFirst().get("import_id"), false);
   }
   var same = jdbc.queryForList("SELECT import_id FROM " + M + "stock_opening_imports WHERE cell_id=? AND facility_id=? AND file_sha256=? AND state<>'REFUSED'",
     a.cell(), a.facility(), sha);
   if (!same.isEmpty()) return view(a, (UUID) same.getFirst().get("import_id"), true);
   Checked c = checked(a, name, file);
   if (c.errorLines() > 0) throw new WorkflowViolation("opening_file_has_errors");
   Map<String, Object> t = totals(c);
   // Creating an item is the right of whoever keeps the item list.
   if (((Number) t.get("itemsToCreate")).intValue() > 0 && !creator) a.require("m22:reorder");
   UUID importId = UUID.nameUUIDFromBytes((a.cell() + ":" + a.facility() + ":" + a.actor() + ":" + r.commandId() + ":opening-stock").getBytes(StandardCharsets.UTF_8));
   jdbc.update("INSERT INTO " + M + "stock_opening_imports (import_id,cell_id,facility_id,file_name,file_sha256,file_kind,row_count,items_to_create,batch_count,"
     + "total_quantity,total_value_minor,unvalued_lines,currency,state,uploaded_by,command_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'WAITING',?,?)",
     importId, a.cell(), a.facility(), c.fileName(), c.sha(), c.kind().name(), t.get("rowCount"), t.get("itemsToCreate"), t.get("batchCount"),
     t.get("totalQuantity"), t.get("totalValueMinor"), t.get("unvaluedLines"), c.currency(), a.actor(), r.commandId());
   List<Object[]> lines = new ArrayList<>(c.lines().size());
   for (Line l : c.lines()) lines.add(new Object[]{importId, l.line(), a.cell(), a.facility(), l.action(), l.itemId(), l.sku(), l.title(), l.titleFr(), l.stockClass(), l.unit(),
     l.packSize(), l.bin(), l.lot(), l.expiry() == null ? null : java.sql.Date.valueOf(l.expiry()), l.quantity(), l.unitCostMinor(), l.reorderLevel(), l.minimum(),
     l.maximum(), l.controlled(), l.note()});
   jdbc.batchUpdate("INSERT INTO " + M + "stock_opening_import_lines (import_id,line_no,cell_id,facility_id,action,item_id,sku,title,title_fr,stock_class,unit,pack_size,"
     + "bin_code,lot_code,expiry_date,quantity,unit_cost_minor,reorder_level,minimum_level,maximum_level,controlled,note) "
     + "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", lines);
   requests.audit(a, "OPENING_STOCK_SENT", null, "WAITING", r.commandId(), null, "opening-stock|" + importId + "|" + c.sha() + "|" + c.lines().size());
   if (!secondPersonRequired(a)) {
    UUID applyCommand = UUID.nameUUIDFromBytes((r.commandId() + ":apply").getBytes(StandardCharsets.UTF_8));
    decideRow(a, importId, true, UPLOADER, null, applyCommand);
    apply(a, importId, applyCommand);
   }
   return view(a, importId, false);
  });
 }

 // ---------------------------------------------------------------- 4. the decision
 /**
  * Applies or refuses a waiting file. Another person than the sender decides under a leader job the hospital picked (opening_stock_approvers):
  * 403 capability_denied otherwise. The sender applies their own file only where one person may (403 self_approval_denied otherwise) and may
  * always withdraw it. A refusal by a leader needs a reason. The same decision again answers the record; a decided file answers 409
  * opening_stock_already_decided. 409 opening_stock_no_longer_valid when the stores changed since the file was checked (an item of the file was
  * created or retired, a batch expired or was recalled): refuse the file and send a corrected one.
  */
 public Map<String, Object> decide(OperationWorkflow.Actor a, String importId, DecisionRequest r) {
  UUID id = id(importId);
  if (r == null || r.accept() == null) throw new WorkflowViolation("invalid_stock_request");
  if (r.commandId() == null) throw new WorkflowViolation("idempotency_key_required");
  boolean accept = r.accept();
  return scoped(a, () -> {
   var rows = jdbc.queryForList("SELECT state,uploaded_by,decided_by,decide_command_id FROM " + M + "stock_opening_imports WHERE cell_id=? AND facility_id=? AND import_id=? FOR UPDATE",
     a.cell(), a.facility(), id);
   if (rows.size() != 1) throw new WorkflowViolation("not_found");
   var row = rows.getFirst();
   a.requireAny("m22:receive", "m22:approve", "m22:adjust", "m22:disposal_approve", "m22:settings_manage");
   boolean own = a.actor().equals(row.get("uploaded_by"));
   String job = own ? UPLOADER : approverJob(a);
   if (job == null) throw new WorkflowViolation("capability_denied");
   if (!"WAITING".equals(row.get("state"))) {
    if (a.actor().equals(row.get("decided_by")) && r.commandId().equals(row.get("decide_command_id"))) return view(a, id, false);
    throw new WorkflowViolation("opening_stock_already_decided");
   }
   if (own && accept && secondPersonRequired(a)) throw new WorkflowViolation("self_approval_denied");
   String note = own || accept ? StockRequestService.note(r.note()) : StockRequestService.reason(r.note(), "short_reason_required");
   decideRow(a, id, accept, job, note, r.commandId());
   if (accept) apply(a, id, r.commandId());
   else requests.audit(a, "OPENING_STOCK_REFUSED", "WAITING", "REFUSED", r.commandId(), null, "opening-stock|" + id + "|refused|" + job);
   return view(a, id, false);
  });
 }
 /** The decision on the row. PostgreSQL stamps the rule in force from the settings and refuses a person or a job they do not allow (V1870). */
 private void decideRow(OperationWorkflow.Actor a, UUID id, boolean accept, String job, String note, UUID command) {
  try {
   if (jdbc.update("UPDATE " + M + "stock_opening_imports SET state=?,decided_by=?,decided_as=?,decision_note=?,decide_command_id=? WHERE cell_id=? AND facility_id=? "
     + "AND import_id=? AND state='WAITING'", accept ? "APPLIED" : "REFUSED", a.actor(), job, note, command, a.cell(), a.facility(), id) != 1)
    throw new WorkflowViolation("opening_stock_already_decided");
  } catch (DataIntegrityViolationException e) {
   String cause = String.valueOf(e.getMessage());
   throw new WorkflowViolation(cause.contains("stock_opening_imports_second_person") ? "self_approval_denied"
     : cause.contains("stock_opening_imports_approver") ? "capability_denied" : "concurrent_conflict");
  }
 }

 /**
  * Puts the lines of an applied file into the stores, in the transaction of its decision: the items the file creates, the batches, the cost, and
  * each quantity through the ledger with the file as its evidence. Anything the stores changed since the check stops it, and the transaction with it.
  */
 private void apply(OperationWorkflow.Actor a, UUID id, UUID command) {
  StockControlService.requireNotFrozen(jdbc, a);
  var file = jdbc.queryForMap("SELECT file_sha256,uploaded_by,decided_by,single_person_allowed,trim(currency) AS currency FROM " + M + "stock_opening_imports "
    + "WHERE cell_id=? AND facility_id=? AND import_id=? AND state='APPLIED'", a.cell(), a.facility(), id);
  var evidence = new StockLedger.OpeningEvidence(id, String.valueOf(file.get("file_sha256")).strip(), (UUID) file.get("uploaded_by"), (UUID) file.get("decided_by"),
    Boolean.TRUE.equals(file.get("single_person_allowed")));
  UUID uploader = (UUID) file.get("uploaded_by");
  String currency = (String) file.get("currency");
  String lines = M + "stock_opening_import_lines l WHERE l.cell_id=? AND l.facility_id=? AND l.import_id=?";
  boolean expiredAllowed = FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", EXPIRED_ALLOWED) != 0;
  // The stores as they are now, against the file as it was checked.
  Long stale = jdbc.queryForObject("SELECT count(*) FROM " + lines + " AND ("
    + "(l.action='ADD_STOCK' AND NOT EXISTS(SELECT 1 FROM " + M + "items i WHERE i.cell_id=l.cell_id AND i.facility_id=l.facility_id AND i.id=l.item_id AND i.module_id='M22' AND i.record_type='STOCK_ITEM'))"
    + " OR (l.action='CREATE_ITEM' AND EXISTS(SELECT 1 FROM " + M + "items i WHERE i.cell_id=l.cell_id AND i.facility_id=l.facility_id AND i.module_id='M22' AND i.record_type='STOCK_ITEM'"
    + "  AND (i.id=l.item_id OR upper(btrim(i.fields->>'sku'))=l.sku)))"
    + " OR (NOT ? AND l.expiry_date<" + M + "hospital_today())"
    + " OR EXISTS(SELECT 1 FROM " + M + "stock_recalls r WHERE r.cell_id=l.cell_id AND r.facility_id=l.facility_id AND r.lot_code=l.lot_code AND r.status='OPEN')"
    + " OR EXISTS(SELECT 1 FROM " + M + "stock_lots s WHERE s.cell_id=l.cell_id AND s.facility_id=l.facility_id AND s.item_id=l.item_id AND s.lot_code=l.lot_code"
    + "  AND l.expiry_date IS NOT NULL AND s.expiry_date IS DISTINCT FROM l.expiry_date))", Long.class, a.cell(), a.facility(), id, expiredAllowed);
  // Another file loaded the same item, batch and location while this one waited.
  if (sameLineOnce(a) && Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM " + lines + " AND " + LOADED_BEFORE + ")", Boolean.class, a.cell(), a.facility(), id)))
   throw new WorkflowViolation("opening_stock_no_longer_valid");
  if (stale != null && stale > 0) throw new WorkflowViolation("opening_stock_no_longer_valid");
  // The items the file creates: the first line of each code says what the item is. Open for use at once, as an item made by hand.
  String first = " FROM " + lines + " AND l.action='CREATE_ITEM' ORDER BY l.item_id,l.line_no";
  jdbc.update("INSERT INTO " + M + "items (id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) "
    + "SELECT DISTINCT ON (l.item_id) l.item_id,l.cell_id,l.facility_id,'M22','STOCK_ITEM','AVAILABLE',1,?,?,"
    + "jsonb_build_object('sku',l.sku::text,'title',l.title::text,'unit',l.unit::text,'stockClass',l.stock_class::text)"
    + "||CASE WHEN l.controlled THEN '{\"controlled\":true}'::jsonb ELSE '{}'::jsonb END" + first, uploader, a.actor(), a.cell(), a.facility(), id);
  jdbc.update("INSERT INTO " + M + "stock_reorder_levels (cell_id,facility_id,item_id,reorder_point,reorder_quantity,max_level,updated_by) "
    + "SELECT DISTINCT ON (l.item_id) l.cell_id,l.facility_id,l.item_id,COALESCE(l.reorder_level,0),GREATEST(COALESCE(l.maximum_level,0)-COALESCE(l.reorder_level,0),1),"
    + "l.maximum_level,?" + first, a.actor(), a.cell(), a.facility(), id);
  jdbc.update("INSERT INTO " + M + "stock_item_profiles (cell_id,facility_id,item_id,title_fr,issue_unit,pack_factor,lot_tracked,expiry_tracked,minimum_level,default_bin,updated_by) "
    + "SELECT DISTINCT ON (l.item_id) l.cell_id,l.facility_id,l.item_id,l.title_fr,l.unit,l.pack_size,"
    + "EXISTS(SELECT 1 FROM " + M + "stock_opening_import_lines x WHERE x.import_id=l.import_id AND x.item_id=l.item_id AND x.lot_code<>'" + NO_BATCH + "'),"
    + "EXISTS(SELECT 1 FROM " + M + "stock_opening_import_lines x WHERE x.import_id=l.import_id AND x.item_id=l.item_id AND x.expiry_date IS NOT NULL),"
    + "l.minimum_level,l.bin_code,?" + first, a.actor(), a.cell(), a.facility(), id);
  // The batches: recorded once, with the expiry date and the cost of their first line.
  jdbc.update("INSERT INTO " + M + "stock_lots (cell_id,facility_id,item_id,lot_code,expiry_date,recorded_by,unit_cost_minor,currency) "
    + "SELECT DISTINCT ON (l.item_id,l.lot_code) l.cell_id,l.facility_id,l.item_id,l.lot_code,l.expiry_date,?,l.unit_cost_minor,"
    + "CASE WHEN l.unit_cost_minor IS NULL THEN NULL ELSE ?::char(3) END FROM " + lines + " ORDER BY l.item_id,l.lot_code,l.line_no "
    + "ON CONFLICT (cell_id,facility_id,item_id,lot_code) DO NOTHING", a.actor(), currency, a.cell(), a.facility(), id);
  // The weighted average cost of each item, from what it held before and the lines that give a cost. Before the quantities change.
  jdbc.update("INSERT INTO " + M + "stock_item_costs (cell_id,facility_id,item_id,weighted_avg_minor,currency,updated_at) "
    + "SELECT x.cell_id,x.facility_id,x.item_id,round(CASE WHEN c.weighted_avg_minor IS NULL OR x.held<=0 THEN x.worth/x.qty "
    + "ELSE (c.weighted_avg_minor*x.held+x.worth)/(x.held+x.qty) END,4),?::char(3),clock_timestamp() FROM ("
    + "SELECT l.cell_id,l.facility_id,l.item_id,sum(l.quantity)::numeric AS qty,sum(l.quantity::numeric*l.unit_cost_minor) AS worth,"
    + "COALESCE((SELECT sum(b.on_hand) FROM " + M + "stock_balances b WHERE b.cell_id=l.cell_id AND b.facility_id=l.facility_id AND b.item_id=l.item_id),0)::numeric AS held "
    + "FROM " + lines + " AND l.unit_cost_minor IS NOT NULL GROUP BY l.cell_id,l.facility_id,l.item_id) x "
    + "LEFT JOIN " + M + "stock_item_costs c ON c.cell_id=x.cell_id AND c.facility_id=x.facility_id AND c.item_id=x.item_id "
    + "ON CONFLICT (cell_id,facility_id,item_id) DO UPDATE SET weighted_avg_minor=EXCLUDED.weighted_avg_minor,currency=EXCLUDED.currency,updated_at=clock_timestamp()",
    currency, a.cell(), a.facility(), id);
  // The quantities: each line through the ledger, with the file as the evidence of the figure.
  jdbc.update("INSERT INTO " + M + "stock_balances (cell_id,facility_id,item_id,lot_code,bin_code,on_hand,reserved,version) "
    + "SELECT l.cell_id,l.facility_id,l.item_id,l.lot_code,l.bin_code,0,0,1 FROM " + lines
    + " ON CONFLICT (cell_id,facility_id,item_id,lot_code,bin_code) DO NOTHING", a.cell(), a.facility(), id);
  List<Object[]> after = new ArrayList<>();
  for (var b : jdbc.queryForList("SELECT b.item_id,b.lot_code,b.bin_code,b.on_hand,b.reserved,b.held,b.version,l.quantity FROM " + M + "stock_balances b JOIN "
    + M + "stock_opening_import_lines l ON l.cell_id=b.cell_id AND l.facility_id=b.facility_id AND l.item_id=b.item_id AND l.lot_code=b.lot_code AND l.bin_code=b.bin_code "
    + "WHERE l.cell_id=? AND l.facility_id=? AND l.import_id=? ORDER BY b.item_id,b.lot_code,b.bin_code FOR UPDATE OF b", a.cell(), a.facility(), id)) {
   long version = ((Number) b.get("version")).longValue();
   StockLedger.Balance next = StockLedger.open(new StockLedger.Balance(((Number) b.get("on_hand")).longValue(), ((Number) b.get("reserved")).longValue(),
     ((Number) b.get("held")).longValue(), version), ((Number) b.get("quantity")).longValue(), evidence);
   after.add(new Object[]{next.onHand(), next.version(), a.cell(), a.facility(), b.get("item_id"), b.get("lot_code"), b.get("bin_code"), version});
  }
  Long expected = jdbc.queryForObject("SELECT count(*) FROM " + lines, Long.class, a.cell(), a.facility(), id);
  if (expected == null || expected != after.size()) throw new WorkflowViolation("stale_stock_balance");
  for (int n : jdbc.batchUpdate("UPDATE " + M + "stock_balances SET on_hand=?,version=? WHERE cell_id=? AND facility_id=? AND item_id=? AND lot_code=? AND bin_code=? AND version=?", after))
   if (n != 1 && n != java.sql.Statement.SUCCESS_NO_INFO) throw new WorkflowViolation("stale_stock_balance");
  int moved = jdbc.update("INSERT INTO " + M + "stock_movements (movement_id,cell_id,facility_id,item_id,lot_code,bin_code,movement,quantity,actor_id,command_id,"
    + "reference_code,direction,unit_cost_minor,opening_import_id) SELECT gen_random_uuid(),l.cell_id,l.facility_id,l.item_id,l.lot_code,l.bin_code,'"
    + StockLedger.Movement.OPENING_BALANCE.name() + "',l.quantity,?,?,?,'INCREASE',l.unit_cost_minor,l.import_id FROM " + lines,
    a.actor(), command, reference(id), a.cell(), a.facility(), id);
  if (moved != after.size()) throw new WorkflowViolation("stale_stock_balance");
  requests.audit(a, "OPENING_STOCK_APPLIED", "WAITING", "APPLIED", command, null,
    "opening-stock|" + id + "|" + evidence.fileSha256() + "|" + moved + "|" + evidence.uploadedBy() + "|" + evidence.decidedBy());
 }
 /** The reference of the movements of one file in the ledger: OPEN- and the first eight characters of its id. */
 static String reference(UUID id) { return "OPEN-" + id.toString().substring(0, 8).toUpperCase(Locale.ROOT); }

 /** True for a line l of a file whose item, batch and location another file already loaded. */
 private static final String LOADED_BEFORE = "EXISTS(SELECT 1 FROM " + M + "stock_movements m WHERE m.cell_id=l.cell_id AND m.facility_id=l.facility_id AND m.item_id=l.item_id "
   + "AND m.lot_code=l.lot_code AND m.bin_code=l.bin_code AND m.movement='OPENING_BALANCE' AND m.opening_import_id<>l.import_id)";

 // ---------------------------------------------------------------- reading
 private Map<String, Object> view(OperationWorkflow.Actor a, UUID id, boolean alreadySent) {
  var rows = jdbc.queryForList(VIEW + "AND import_id=?", a.cell(), a.facility(), id);
  if (rows.size() != 1) throw new WorkflowViolation("not_found");
  Map<String, Object> out = new LinkedHashMap<>(rows.getFirst());
  out.put("reference", reference(id));
  out.put("alreadySent", alreadySent);
  // What this person may do with it now; the decision itself checks again.
  boolean waiting = "WAITING".equals(out.get("state")), own = a.actor().toString().equals(out.get("uploadedBy"));
  out.put("own", own);
  out.put("mayApply", waiting && (own ? !secondPersonRequired(a) : approverJob(a) != null));
  out.put("mayRefuse", waiting && (own || approverJob(a) != null));
  return out;
 }
 /**
  * The files sent in, the newest first, page by page (items), with what the page needs to offer the right steps: mayUpload (this person may check
  * and send a file), secondPersonRequired and approverJobs (the settings in force).
  */
 public Map<String, Object> list(OperationWorkflow.Actor a, int limit, int offset) {
  StockRequestService.paged(limit, offset);
  return scoped(a, () -> {
   requireReader(a);
   List<Map<String, Object>> items = new ArrayList<>();
   for (UUID id : jdbc.queryForList("SELECT import_id FROM " + M + "stock_opening_imports WHERE cell_id=? AND facility_id=? ORDER BY uploaded_at DESC,import_id LIMIT ? OFFSET ?",
     UUID.class, a.cell(), a.facility(), limit, offset)) items.add(view(a, id, false));
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("items", items); out.put("mayUpload", a.permissions().contains("m22:receive") && a.permissions().contains("m22:read"));
   out.put("secondPersonRequired", secondPersonRequired(a)); out.put("approverJobs", approvers(a)); out.put("mayDecide", approverJob(a) != null);
   return out;
  });
 }
 public Map<String, Object> one(OperationWorkflow.Actor a, String importId) {
  UUID id = id(importId);
  return scoped(a, () -> { requireReader(a); return view(a, id, false); });
 }
 /** The lines of one file in the order of the file, page by page. */
 public List<Map<String, Object>> lines(OperationWorkflow.Actor a, String importId, int limit, int offset) {
  UUID id = id(importId);
  StockRequestService.paged(limit, offset);
  return scoped(a, () -> {
   requireReader(a);
   if (jdbc.queryForList("SELECT 1 FROM " + M + "stock_opening_imports WHERE cell_id=? AND facility_id=? AND import_id=?", a.cell(), a.facility(), id).isEmpty())
    throw new WorkflowViolation("not_found");
   return jdbc.queryForList("SELECT line_no AS line,action,sku AS code,title AS name,title_fr AS \"nameFr\",stock_class AS category,unit,pack_size AS \"packSize\","
     + "bin_code AS location,NULLIF(lot_code,'" + NO_BATCH + "') AS batch,expiry_date::text AS \"expiryDate\",quantity,unit_cost_minor AS \"unitCostMinor\","
     + "quantity*unit_cost_minor AS \"valueMinor\",reorder_level AS \"reorderLevel\",minimum_level AS minimum,maximum_level AS maximum,controlled,note,"
     + "(EXISTS(SELECT 1 FROM " + M + "stock_opening_imports w WHERE w.import_id=l.import_id AND w.state='WAITING') AND " + LOADED_BEFORE + ") AS \"loadedBefore\" FROM " + M + "stock_opening_import_lines l WHERE cell_id=? AND facility_id=? AND import_id=? ORDER BY line_no LIMIT ? OFFSET ?",
     a.cell(), a.facility(), id, limit, offset);
  });
 }
}
