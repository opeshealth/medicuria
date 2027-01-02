package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/** Opening stock from Excel on real PostgreSQL with the restricted runtime role (synthetic data only), V1870. */
final class OpeningStockPgTest {
 private static final String HEAD = "Item code*;Item name*;French name;Category*;Unit*;Pack size;Store / location*;Batch / lot number;Expiry date (DD/MM/YYYY);Quantity*;"
   + "Unit cost (XAF);Reorder level;Minimum;Maximum;Controlled medicine (yes/no);Note\r\n";
 private final UUID cell = UUID.randomUUID(), facility = UUID.randomUUID(), keeper = UUID.randomUUID(), secondKeeper = UUID.randomUUID(), finance = UUID.randomUUID(),
   director = UUID.randomUUID(), reader = UUID.randomUUID();
 private static JdbcTemplate admin() {
  return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
    System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"), System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));
 }
 private static OpeningStockService service() {
  DataSource ds = new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"), System.getenv("MEDICURIA_OPS_TEST_DB_USER"), System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  var jdbc = new JdbcTemplate(ds);
  var store = new OperationsStore(jdbc, JsonMapper.builder().build(), new DataSourceTransactionManager(ds), "medicuria_operations_runtime");
  return new OpeningStockService(store, jdbc, new StockRequestService(store, jdbc));
 }
 private OperationWorkflow.Actor actor(UUID id, String... perms) { return new OperationWorkflow.Actor(id, cell, facility, Set.of(perms)); }
 private OperationWorkflow.Actor storekeeper(UUID id) { return actor(id, "m22:read", "m22:receive", "m22:reorder"); }
 private OperationWorkflow.Actor financeManager() { return actor(finance, "m22:read", "m22:adjust", "m22:approve", "m22:release"); }
 private OperationWorkflow.Actor hospitalDirector() { return actor(director, "m22:read", "m22:configure", "m22:disposal_approve", "m22:reorder"); }
 private static String refusal(org.junit.jupiter.api.function.Executable e) { return assertThrows(WorkflowViolation.class, e).getMessage(); }
 private void setting(String key, String json) {
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22',?,?::jsonb,?)",
    cell, facility, key, json, director);
 }
 private static String base64(String csv) { return Base64.getEncoder().encodeToString(csv.getBytes(StandardCharsets.UTF_8)); }
 private static OpeningStockService.SendRequest file(String csv) { return new OpeningStockService.SendRequest("opening-stock.csv", base64(csv), UUID.randomUUID()); }
 private static OpeningStockService.DecisionRequest yes() { return new OpeningStockService.DecisionRequest(true, null, UUID.randomUUID()); }
 private long count(String sql) { return admin().queryForObject("SELECT count(*) FROM medicuria_operations." + sql + " AND cell_id=? AND facility_id=?", Long.class, cell, facility); }
 /** Gloves in two batches and two places with a cost, and soap without a batch or a cost: two new items, 170 units, 380,000 in value. */
 private static final String THREE_LINES = HEAD
   + "GLV-01;Examination gloves, medium;Gants d'examen, taille M;General supplies;box;100;MAIN-A1;L1;31/12/2030;100;2500;20;10;400;no;Counted at the opening\r\n"
   + "GLV-01;Examination gloves, medium;;GENERAL_SUPPLIES;box;;MAIN-A2;L2;31/12/2031;50;2600;;;;;\r\n"
   + "SOAP-01;Liquid soap;Savon liquide;Entretien m\u00e9nager;bottle;;MAIN-A1;;;20;;;;;;\r\n";

 /** The check writes nothing; the sender cannot apply their own file; a picked leader applies it once; the ledger holds each figure with its value. */
 @Test @SuppressWarnings("unchecked") void aCheckedFileWaitsForALeaderAndEntersTheLedgerOnce() {
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  var s = service();
  setting("opening_stock_new_location_allowed", "1");
  var sender = storekeeper(keeper);

  var checked = s.check(sender, new OpeningStockService.FileRequest("opening-stock.csv", base64(THREE_LINES)));
  assertEquals(0L, ((Number) checked.get("errorLines")).longValue());
  assertEquals(3, ((Number) checked.get("rowCount")).intValue()); assertEquals(2, ((Number) checked.get("itemsToCreate")).intValue());
  assertEquals(2, ((Number) checked.get("batchCount")).intValue()); assertEquals(170L, ((Number) checked.get("totalQuantity")).longValue());
  assertEquals(380_000L, ((Number) checked.get("totalValueMinor")).longValue()); assertEquals(1L, ((Number) checked.get("unvaluedLines")).longValue());
  assertEquals(true, checked.get("secondPersonRequired")); assertEquals(List.of("STORES_MANAGER", "FINANCE_MANAGER"), checked.get("approverJobs"));
  assertEquals("CREATE_ITEM", ((List<Map<String, Object>>) checked.get("rows")).getFirst().get("action"));
  assertEquals(0L, count("stock_opening_imports WHERE true"), "a check keeps nothing");
  assertEquals(0L, count("items WHERE module_id='M22' AND record_type='STOCK_ITEM'"));
  assertEquals(0L, count("stock_movements WHERE true"));
  // Reading the file needs the right to receive; a reader of the stores does not check files.
  assertEquals("capability_denied", refusal(() -> s.check(actor(reader, "m22:read"), new OpeningStockService.FileRequest("opening-stock.csv", base64(THREE_LINES)))));

  var request = file(THREE_LINES);
  var sent = s.send(sender, request);
  String id = (String) sent.get("importId");
  assertEquals("WAITING", sent.get("state")); assertEquals(false, sent.get("mayApply")); assertEquals(true, sent.get("mayRefuse"));
  assertEquals(id, s.send(sender, request).get("importId"), "a repeated request answers the first answer");
  assertEquals(1L, count("stock_opening_imports WHERE true")); assertEquals(3L, count("stock_opening_import_lines WHERE true"));
  assertEquals(0L, count("stock_movements WHERE true"), "a waiting file is not stock");
  // The same file by a colleague is the file that already waits.
  var again = s.send(storekeeper(secondKeeper), file(THREE_LINES));
  assertEquals(id, again.get("importId")); assertEquals(true, again.get("alreadySent"));

  // Who may apply it: never the sender, and only a leader the hospital picked (shipped: head of the stores, finance manager).
  assertEquals("self_approval_denied", refusal(() -> s.decide(sender, id, yes())));
  assertEquals("capability_denied", refusal(() -> s.decide(storekeeper(secondKeeper), id, yes())));
  assertEquals("capability_denied", refusal(() -> s.decide(hospitalDirector(), id, yes())));
  assertEquals("capability_denied", refusal(() -> s.decide(actor(reader, "m22:read"), id, yes())));
  assertEquals("short_reason_required", refusal(() -> s.decide(financeManager(), id, new OpeningStockService.DecisionRequest(false, " ", UUID.randomUUID()))));
  // PostgreSQL refuses the same whatever the writer is.
  assertThrows(RuntimeException.class, () -> admin().update("UPDATE medicuria_operations.stock_opening_imports SET state='APPLIED',decided_by=uploaded_by,decided_as='UPLOADER',"
    + "decide_command_id=gen_random_uuid() WHERE import_id=?::uuid", id));
  assertThrows(RuntimeException.class, () -> admin().update("UPDATE medicuria_operations.stock_opening_imports SET state='APPLIED',decided_by=?,decided_as='HOSPITAL_DIRECTOR',"
    + "decide_command_id=gen_random_uuid() WHERE import_id=?::uuid", director, id));

  var decision = yes();
  var applied = s.decide(financeManager(), id, decision);
  assertEquals("APPLIED", applied.get("state")); assertEquals("FINANCE_MANAGER", applied.get("decidedAs")); assertEquals(finance.toString(), applied.get("decidedBy"));
  assertEquals("APPLIED", s.decide(financeManager(), id, decision).get("state"), "the same decision again answers the record");
  assertEquals("opening_stock_already_decided", refusal(() -> s.decide(financeManager(), id, yes())));

  // The items were created for the sender, the batches recorded, and each figure stands in the ledger with its value.
  assertEquals(2L, admin().queryForObject("SELECT count(*) FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND module_id='M22' AND record_type='STOCK_ITEM' AND created_by=?",
    Long.class, cell, facility, keeper));
  assertEquals(170L, admin().queryForObject("SELECT sum(on_hand) FROM medicuria_operations.stock_balances WHERE cell_id=? AND facility_id=?", Long.class, cell, facility));
  assertEquals(3L, count("stock_movements WHERE movement='OPENING_BALANCE' AND direction='INCREASE' AND opening_import_id='" + id + "'::uuid AND reference_code='" + applied.get("reference") + "'"));
  assertEquals(380_000L, admin().queryForObject("SELECT sum(quantity*unit_cost_minor) FROM medicuria_operations.stock_movements WHERE cell_id=? AND facility_id=? AND movement='OPENING_BALANCE'",
    Long.class, cell, facility));
  assertEquals(2L, count("stock_lots WHERE lot_code IN('L1','L2') AND expiry_date IS NOT NULL AND unit_cost_minor IS NOT NULL"));
  assertEquals(0, new java.math.BigDecimal("2533.3333").compareTo(admin().queryForObject("SELECT c.weighted_avg_minor FROM medicuria_operations.stock_item_costs c JOIN medicuria_operations.items i "
    + "ON i.id=c.item_id WHERE c.cell_id=? AND c.facility_id=? AND i.fields->>'sku'='GLV-01'", java.math.BigDecimal.class, cell, facility)), "380,000 over 150 boxes");
  assertEquals("HOUSEKEEPING", admin().queryForObject("SELECT fields->>'stockClass' FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND fields->>'sku'='SOAP-01'", String.class, cell, facility));
  assertEquals(3, s.lines(financeManager(), id, 50, 0).size());
  // One audit record for the sending and one for the application, each in its transaction.
  assertEquals(1L, count("audit_events WHERE action='OPENING_STOCK_SENT'")); assertEquals(1L, count("audit_events WHERE action='OPENING_STOCK_APPLIED'"));

  // The same file once more, by anybody: it is the applied file, and nothing is added.
  var third = s.send(sender, file(THREE_LINES));
  assertEquals(id, third.get("importId")); assertEquals("APPLIED", third.get("state")); assertEquals(true, third.get("alreadySent"));
  assertEquals(3L, count("stock_movements WHERE true"));
  assertEquals(id, ((Map<String, Object>) s.check(sender, new OpeningStockService.FileRequest("copy.csv", base64(THREE_LINES))).get("alreadySent")).get("importId"));
  // An opening figure enters the ledger only with its applied file, and an applied file is never changed or removed.
  assertThrows(RuntimeException.class, () -> admin().update("INSERT INTO medicuria_operations.stock_movements (movement_id,cell_id,facility_id,item_id,lot_code,bin_code,movement,quantity,"
    + "actor_id,command_id,reference_code,direction) SELECT gen_random_uuid(),cell_id,facility_id,item_id,lot_code,bin_code,'OPENING_BALANCE',5,?,gen_random_uuid(),'OPEN-NONE','INCREASE' "
    + "FROM medicuria_operations.stock_balances WHERE cell_id=? AND facility_id=? LIMIT 1", finance, cell, facility));
  assertThrows(RuntimeException.class, () -> admin().update("UPDATE medicuria_operations.stock_opening_imports SET total_quantity=1 WHERE import_id=?::uuid", id));
  assertThrows(RuntimeException.class, () -> admin().update("DELETE FROM medicuria_operations.stock_opening_imports WHERE import_id=?::uuid", id));

  // A second file adds to the items that now exist; its refusal by the leader leaves the stores as they were.
  String more = HEAD + "GLV-01;;;;;;MAIN-A3;L1;31/12/2030;10;2500;;;;;\r\n";
  var moreChecked = s.check(sender, new OpeningStockService.FileRequest("more.csv", base64(more)));
  assertEquals(0L, ((Number) moreChecked.get("errorLines")).longValue()); assertEquals(0, ((Number) moreChecked.get("itemsToCreate")).intValue());
  assertEquals("ADD_STOCK", ((List<Map<String, Object>>) moreChecked.get("rows")).getFirst().get("action"));
  String moreId = (String) s.send(sender, file(more)).get("importId");
  assertEquals("REFUSED", s.decide(financeManager(), moreId, new OpeningStockService.DecisionRequest(false, "Counted twice: already in the first file", UUID.randomUUID())).get("state"));
  assertEquals(170L, admin().queryForObject("SELECT sum(on_hand) FROM medicuria_operations.stock_balances WHERE cell_id=? AND facility_id=?", Long.class, cell, facility));
  // A refused file may be sent again.
  assertEquals("WAITING", s.send(sender, file(more)).get("state"));
 }

 /** V1950: the same workbook saved again has other bytes. Shipped: refused; where the hospital allows it, it is told and added. */
 @Test @SuppressWarnings("unchecked") void aLineLoadedBeforeIsRefusedUnlessTheHospitalAllowsIt() {
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  var s = service();
  setting("opening_stock_new_location_allowed", "1");
  var sender = storekeeper(keeper);
  s.decide(financeManager(), (String) s.send(sender, file(THREE_LINES)).get("importId"), yes());
  String savedAgain = THREE_LINES + "\r\n";
  var shipped = s.check(sender, new OpeningStockService.FileRequest("opening-stock.csv", base64(savedAgain)));
  assertEquals(3L, ((Number) shipped.get("errorLines")).longValue(), "as shipped a line is loaded once");
  setting("opening_stock_same_line_once", "0");
  var told = s.check(sender, new OpeningStockService.FileRequest("opening-stock.csv", base64(savedAgain)));
  assertNull(told.get("alreadySent"), "other bytes: the file itself is not known");
  assertEquals(3, ((Number) told.get("linesLoadedBefore")).intValue()); assertEquals(0L, ((Number) told.get("errorLines")).longValue());
  String waiting = (String) s.send(sender, file(savedAgain)).get("importId");
  assertTrue(s.lines(financeManager(), waiting, 50, 0).stream().allMatch(l -> Boolean.TRUE.equals(l.get("loadedBefore"))), "the leader sees it before applying");

  admin().update("UPDATE medicuria_operations.facility_settings SET value='1'::jsonb,version=version+1 WHERE cell_id=? AND facility_id=? AND module_id='M22' AND setting_key='opening_stock_same_line_once'", cell, facility);
  assertEquals("opening_stock_no_longer_valid", refusal(() -> s.decide(financeManager(), waiting, yes())));
  var refused = s.check(sender, new OpeningStockService.FileRequest("opening-stock.csv", base64(savedAgain)));
  assertEquals(3L, ((Number) refused.get("errorLines")).longValue());
  assertEquals(List.of("already_loaded"), ((List<Map<String, Object>>) refused.get("rows")).getFirst().get("errors"));
  assertEquals(170L, admin().queryForObject("SELECT sum(on_hand) FROM medicuria_operations.stock_balances WHERE cell_id=? AND facility_id=?", Long.class, cell, facility));
  // Another location of the same batch is another line.
  assertEquals(0L, ((Number) s.check(sender, new OpeningStockService.FileRequest("more.csv", base64(HEAD + "GLV-01;;;;;;MAIN-A3;L1;31/12/2030;10;2500;;;;;\r\n"))).get("errorLines")).longValue());
 }

 /** A wrong line is named with its line number, and a file with a wrong line is not kept. */
 @Test @SuppressWarnings("unchecked") void aFileWithAWrongLineIsNotKept() {
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  var s = service();
  var sender = storekeeper(keeper);
  String csv = HEAD
    + "OLD-01;Expired swabs;;General supplies;box;;NEW-SHELF;B9;01/01/2020;5;100;;;;;\r\n"
    + "AMOX-500;Amoxicillin 500 mg;;Medicines;box;;NEW-SHELF;B1;31/12/2030;5;100;;;;;\r\n"
    + ";No code;;Linen;piece;;NEW-SHELF;;;0;1,250;;;;perhaps;\r\n";
  var checked = s.check(sender, new OpeningStockService.FileRequest("wrong.csv", base64(csv)));
  assertEquals(3L, ((Number) checked.get("errorLines")).longValue());
  assertEquals(0L, ((Number) checked.get("totalQuantity")).longValue(), "a wrong line counts for nothing");
  Map<Integer, List<String>> errors = new HashMap<>();
  for (var row : (List<Map<String, Object>>) checked.get("rows")) errors.put(((Number) row.get("line")).intValue(), (List<String>) row.get("errors"));
  assertTrue(errors.get(2).containsAll(List.of("batch_expired", "unknown_location")), errors.toString());
  assertTrue(errors.get(3).contains("medicine_belongs_to_pharmacy"), errors.toString());
  assertTrue(errors.get(4).containsAll(List.of("missing_item_code", "invalid_quantity", "invalid_unit_cost", "invalid_controlled")), errors.toString());
  assertEquals("opening_file_has_errors", refusal(() -> s.send(sender, file(csv))));
  assertEquals(0L, count("stock_opening_imports WHERE true"));
  // The hospital may take expired batches and new locations on its books; a medicine stays with the pharmacy.
  setting("opening_stock_expired_batch_allowed", "1"); setting("opening_stock_new_location_allowed", "1");
  var lenient = s.check(sender, new OpeningStockService.FileRequest("wrong.csv", base64(csv)));
  assertEquals(2L, ((Number) lenient.get("errorLines")).longValue());
  // What is not a workbook or a CSV is refused before it is read, and so is a file above the hospital's limits.
  assertEquals("opening_file_type_refused", refusal(() -> s.check(sender, new OpeningStockService.FileRequest("stock.pdf", base64(csv)))));
  assertEquals("opening_file_macros_refused", refusal(() -> s.check(sender, new OpeningStockService.FileRequest("stock.xlsm", base64(csv)))));
  setting("opening_stock_max_rows", "2");
  assertEquals("opening_file_too_many_rows", refusal(() -> s.check(sender, new OpeningStockService.FileRequest("wrong.csv", base64(csv)))));
  // The template is a workbook with this hospital's lists; sent back unfilled it holds no stock.
  var template = s.template(sender);
  assertEquals("opening-stock-template.xlsx", template.get("fileName"));
  assertEquals("opening_file_empty", refusal(() -> s.check(sender, new OpeningStockService.FileRequest("opening-stock-template.xlsx", (String) template.get("contentBase64")))));
 }

 /** The hospital picks the leaders who apply, and may let one person do both. */
 @Test @SuppressWarnings("unchecked") void theHospitalPicksWhoAppliesAndWhetherOnePersonMay() {
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  var s = service();
  setting("opening_stock_new_location_allowed", "1");
  setting("opening_stock_approvers", "\"HOSPITAL_DIRECTOR\"");
  var sender = storekeeper(keeper);
  String id = (String) s.send(sender, file(THREE_LINES)).get("importId");
  assertEquals("capability_denied", refusal(() -> s.decide(financeManager(), id, yes())), "the finance manager is no longer picked");
  assertEquals("capability_denied", refusal(() -> s.one(actor(reader, "m22:settings_manage"), id)), "an administrator who is not picked reads nothing");
  var applied = s.decide(hospitalDirector(), id, yes());
  assertEquals("APPLIED", applied.get("state")); assertEquals("HOSPITAL_DIRECTOR", applied.get("decidedAs"));
  assertEquals("HOSPITAL_DIRECTOR", admin().queryForObject("SELECT approver_jobs FROM medicuria_operations.stock_opening_imports WHERE import_id=?::uuid", String.class, id));

  // A second hospital switches the second person off: the file is applied as it is sent in, and the row says one person was allowed.
  UUID otherFacility = UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22','opening_stock_second_person','0'::jsonb,?),"
    + "(?,?,'M22','opening_stock_new_location_allowed','1'::jsonb,?)", cell, otherFacility, director, cell, otherFacility, director);
  var alone = new OperationWorkflow.Actor(keeper, cell, otherFacility, Set.of("m22:read", "m22:receive", "m22:reorder"));
  var done = s.send(alone, file(THREE_LINES));
  assertEquals("APPLIED", done.get("state")); assertEquals("UPLOADER", done.get("decidedAs")); assertEquals(true, done.get("singlePersonAllowed"));
  assertEquals(170L, admin().queryForObject("SELECT sum(on_hand) FROM medicuria_operations.stock_balances WHERE cell_id=? AND facility_id=?", Long.class, cell, otherFacility));

  // Row-level security: the other facility's file is not there for this one, and the reverse.
  String otherId = (String) done.get("importId");
  assertEquals("not_found", refusal(() -> s.one(sender, otherId)));
  assertEquals("not_found", refusal(() -> s.decide(hospitalDirector(), otherId, yes())));
  assertEquals(List.of(id), ((List<Map<String, Object>>) s.list(sender, 50, 0).get("items")).stream().map(m -> (String) m.get("importId")).toList());
  assertEquals(List.of(otherId), ((List<Map<String, Object>>) s.list(alone, 50, 0).get("items")).stream().map(m -> (String) m.get("importId")).toList());
  assertEquals(true, s.list(sender, 50, 0).get("mayUpload")); assertEquals(false, s.list(hospitalDirector(), 50, 0).get("mayUpload"));
 }
 /**
  * A file of 5,000 lines (2,500 new items, two batches each, over ten locations) is checked, sent in and applied, each step inside the 60 seconds
  * the web door waits. The service does not make one round trip per line: the lines of the file are written with one JDBC batch, and applying is a
  * fixed number of set-based statements (items, lots and movements by INSERT ... SELECT from the lines) and one batch for the balances.
  */
 @Test void aFileOfFiveThousandLinesIsAppliedInsideTheTimeTheDoorWaits() {
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  var s = service();
  setting("opening_stock_new_location_allowed", "1");
  StringBuilder csv = new StringBuilder(HEAD);
  for (int i = 0; i < 5000; i++) {
   int item = i / 2;
   csv.append("BULK-").append(String.format("%04d", item)).append(";Bulk item ").append(item).append(";;General supplies;box;;BULK-").append(i % 10)
     .append(";B").append(i).append(";31/12/2031;").append(1 + i % 7).append(";100;;;;;\r\n");
  }
  long expectedQuantity = 0; for (int i = 0; i < 5000; i++) expectedQuantity += 1 + i % 7;
  var sender = storekeeper(keeper);

  long t0 = System.nanoTime();
  var checked = s.check(sender, new OpeningStockService.FileRequest("opening-stock.csv", base64(csv.toString())));
  long checkMs = (System.nanoTime() - t0) / 1_000_000;
  assertEquals(0L, ((Number) checked.get("errorLines")).longValue(), String.valueOf(checked.get("rows")));
  assertEquals(5000, ((Number) checked.get("rowCount")).intValue()); assertEquals(2500, ((Number) checked.get("itemsToCreate")).intValue());
  assertEquals(expectedQuantity, ((Number) checked.get("totalQuantity")).longValue());
  assertEquals(0L, count("stock_opening_imports WHERE true"), "a check keeps nothing");

  long t1 = System.nanoTime();
  String id = (String) s.send(sender, file(csv.toString())).get("importId");
  long sendMs = (System.nanoTime() - t1) / 1_000_000;
  assertEquals(5000L, count("stock_opening_import_lines WHERE import_id='" + id + "'::uuid"));
  assertEquals(0L, count("stock_movements WHERE true"), "nothing enters the stores before the decision");

  long t2 = System.nanoTime();
  var applied = s.decide(financeManager(), id, yes());
  long applyMs = (System.nanoTime() - t2) / 1_000_000;
  assertEquals("APPLIED", applied.get("state"));
  assertEquals(5000L, count("stock_movements WHERE movement='OPENING_BALANCE'"));
  assertEquals(2500L, count("items WHERE module_id='M22' AND record_type='STOCK_ITEM'"));
  assertEquals(expectedQuantity, admin().queryForObject("SELECT sum(quantity) FROM medicuria_operations.stock_movements WHERE cell_id=? AND facility_id=? AND movement='OPENING_BALANCE'",
    Long.class, cell, facility).longValue());
  System.out.println("opening stock, 5,000 lines: check " + checkMs + " ms, send " + sendMs + " ms, apply " + applyMs + " ms");
  assertTrue(checkMs < 60_000, "check took " + checkMs + " ms"); assertTrue(sendMs < 60_000, "send took " + sendMs + " ms"); assertTrue(applyMs < 60_000, "apply took " + applyMs + " ms");
 }
}
