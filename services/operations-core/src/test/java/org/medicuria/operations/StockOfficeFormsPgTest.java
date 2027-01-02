package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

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

/**
 * Drawn stock office forms register (V900) on real PostgreSQL with the restricted runtime role (synthetic data only): idempotent commandId,
 * second-person signing and witnessing enforced in Java and in the database, the single-person setting stamped per row, rows never edited
 * or deleted, audit and outbox in the same transaction, and facility isolation.
 */
final class StockOfficeFormsPgTest {
 private final UUID cell = UUID.randomUUID(), facility = UUID.randomUUID(), other = UUID.randomUUID();
 private final UUID keeper = UUID.randomUUID(), signer = UUID.randomUUID();
 private static void ready() { Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST"))); }
 private final DataSource ds = new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
   System.getenv("MEDICURIA_OPS_TEST_DB_USER"), System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private JdbcTemplate admin() {
  return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
    System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"), System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));
 }
 private StockOfficeFormsService forms() {
  var s = new OperationsStore(new JdbcTemplate(ds), JsonMapper.builder().build(), new DataSourceTransactionManager(ds), "medicuria_operations_runtime");
  return new StockOfficeFormsService(s, new JdbcTemplate(ds), new StockOfficeService(s, new JdbcTemplate(ds)));
 }
 private OperationWorkflow.Actor actor(UUID id, UUID f) {
  return new OperationWorkflow.Actor(id, cell, f, Set.of("m22:read", "m22:count", "m22:adjust", "m22:issue", "m22:configure", "m22:return", "m22:receive"));
 }
 private static String denied(Runnable r) { try { r.run(); return "NO_ERROR"; } catch (WorkflowViolation v) { return v.getMessage(); } }
 private void staff(UUID who, String ref) {
  admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,"
    + "valid_until,approved_by,source_ref) VALUES(?,?,?,1,ARRAY['m22:read'],true,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '8 hour',"
    + "clock_timestamp()+interval '30 day',?,?)", cell, facility, who, UUID.randomUUID(), ref);
 }

 @Test void countEntryIsRecordedOnceAndSignedOnlyBySecondPerson() {
  ready(); var f = forms();
  UUID cmd = UUID.randomUUID();
  var req = new StockOfficeFormsService.FormRequest("COUNT_ENTRY", "stock-counts", "CNT-2026-0001", null, null, Map.of("w0", "12", "w1", "3"), cmd);
  var first = f.record(actor(keeper, facility), req);
  var again = f.record(actor(keeper, facility), req);
  assertEquals(first.get("formId"), again.get("formId"));
  assertEquals("PENDING", first.get("state"));
  UUID id = UUID.fromString((String) first.get("formId"));
  assertEquals("second_person_required", denied(() -> f.sign(actor(keeper, facility), id, new StockOfficeFormsService.SignRequest(true, null, UUID.randomUUID()))));
  assertEquals("reason_required", denied(() -> f.sign(actor(signer, facility), id, new StockOfficeFormsService.SignRequest(false, " ", UUID.randomUUID()))));
  UUID signCmd = UUID.randomUUID();
  var signed = f.sign(actor(signer, facility), id, new StockOfficeFormsService.SignRequest(true, "agreed", signCmd));
  assertEquals("SIGNED", signed.get("state"));
  assertEquals("SIGNED", f.sign(actor(signer, facility), id, new StockOfficeFormsService.SignRequest(true, "agreed", signCmd)).get("state"));
  assertEquals("invalid_transition", denied(() -> f.sign(actor(signer, facility), id, new StockOfficeFormsService.SignRequest(true, null, UUID.randomUUID()))));
  Long audits = admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events a JOIN medicuria_operations.outbox o USING(event_id)"
    + " WHERE a.cell_id=? AND a.action IN('STOCK_FORM_COUNT_ENTRY','STOCK_FORM_SIGNED')", Long.class, cell);
  assertEquals(2L, audits);
  assertEquals("subject_required", denied(() -> f.record(actor(keeper, facility),
    new StockOfficeFormsService.FormRequest("COUNT_ENTRY", "stock-counts", null, null, null, Map.of(), UUID.randomUUID()))));
  assertTrue(f.list(actor(keeper, other), "COUNT_ENTRY", null, null, 50).isEmpty(), "another facility sees nothing");
 }

 @Test void quarantineHoldsTheBatchInTheSameTransactionAndARefusedHoldRecordsNothing() {
  ready(); var f = forms();
  UUID item = UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields)"
    + " VALUES(?,?,?,'M22','STOCK_ITEM','AVAILABLE',1,?,?,'{\"title\":\"synthetic gauze\",\"sku\":\"Q-1\",\"stockClass\":\"GENERAL_SUPPLIES\"}'::jsonb)",
    item, cell, facility, keeper, keeper);
  admin().update("INSERT INTO medicuria_operations.stock_balances(cell_id,facility_id,item_id,lot_code,bin_code,on_hand,reserved,version)"
    + " VALUES(?,?,?,'QL1','B1',9,0,1)", cell, facility, item);
  var req = new StockOfficeFormsService.FormRequest("QUARANTINE", "batches-and-expiry", "QL1", null, null, Map.of("why", "damp boxes"), UUID.randomUUID());
  // The storekeeper's job: receives and reads, never corrects the stock (no m22:adjust). A person who only reads is refused.
  var storekeeper = new OperationWorkflow.Actor(keeper, cell, facility, Set.of("m22:read", "m22:receive"));
  assertEquals("permission_denied", denied(() -> f.record(new OperationWorkflow.Actor(keeper, cell, facility, Set.of("m22:read")), req)));
  var first = f.record(storekeeper, req);
  assertEquals("RECORDED", first.get("state"));
  assertEquals("QUARANTINE", admin().queryForObject("SELECT kind FROM medicuria_operations.stock_recalls WHERE cell_id=? AND lot_code='QL1'", String.class, cell));
  assertEquals(9L, admin().queryForObject("SELECT held FROM medicuria_operations.stock_balances WHERE item_id=? AND lot_code='QL1'", Long.class, item));
  assertEquals(first.get("formId"), f.record(actor(keeper, facility), req).get("formId"), "retry is the same form and the same hold");
  // a second quarantine while the recall is open is refused by the recall step, and the form is rolled back with it
  assertEquals("recall_already_open", denied(() -> f.record(actor(keeper, facility),
    new StockOfficeFormsService.FormRequest("QUARANTINE", "batches-and-expiry", "QL1", null, null, Map.of("why", "again"), UUID.randomUUID()))));
  assertEquals(1L, admin().queryForObject("SELECT count(*) FROM medicuria_operations.stock_office_forms WHERE cell_id=? AND form_kind='QUARANTINE'", Long.class, cell));
 }

 private UUID stocked(String lot, long onHand) {
  UUID item = UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields)"
    + " VALUES(?,?,?,'M22','STOCK_ITEM','AVAILABLE',1,?,?,'{\"title\":\"synthetic gauze\",\"sku\":\"S-1\",\"stockClass\":\"GENERAL_SUPPLIES\"}'::jsonb)",
    item, cell, facility, keeper, keeper);
  admin().update("INSERT INTO medicuria_operations.stock_balances(cell_id,facility_id,item_id,lot_code,bin_code,on_hand,reserved,version) VALUES(?,?,?,?,'B1',?,0,1)",
    cell, facility, item, lot, onHand);
  return item;
 }
 private String balance(UUID item) {
  return admin().queryForObject("SELECT on_hand||'/'||held FROM medicuria_operations.stock_balances WHERE item_id=?", String.class, item);
 }

 /** 16-6: the return waits in the store's list and moves nothing; the RETURN movement with its reference takes its place. */
 @Test void aDepartmentsReturnWaitsUntilTheStoreReceivesIt() {
  ready(); var f = forms();
  var s = new OperationsStore(new JdbcTemplate(ds), JsonMapper.builder().build(), new DataSourceTransactionManager(ds), "medicuria_operations_runtime");
  var control = new StockControlService(s, new JdbcTemplate(ds));
  UUID item = stocked("WL1", 5);
  admin().update("INSERT INTO medicuria_operations.stock_request_units(cell_id,facility_id,unit_code,name_en,name_fr) VALUES(?,?,'WARD_B','Ward B','Salle B')", cell, facility);
  Map<String, Object> fields = Map.of("itemId", item.toString(), "bin", "B1", "q", "2", "why", "Not needed", "dept", "WARD_B");
  var req = new StockOfficeFormsService.FormRequest("RETURN", "returns", "WL1", null, null, fields, UUID.randomUUID());
  var form = f.record(actor(keeper, facility), req);
  assertEquals(form.get("formId"), f.record(actor(keeper, facility), req).get("formId"), "a repeat is the same return");
  assertEquals("RECORD_ONLY", form.get("stockEffect"));
  assertEquals("5/0", balance(item));
  var rows = control.returnsNeedingReview(actor(signer, facility), 50);
  assertEquals(1, rows.size());
  assertEquals(true, rows.getFirst().get("waiting")); assertNull(rows.getFirst().get("movementId"));
  assertEquals("WARD_B", rows.getFirst().get("unitRef")); assertEquals(2L, ((Number) rows.getFirst().get("quantity")).longValue());
  assertFalse(rows.getFirst().containsKey("part"));
  assertTrue(control.returnsNeedingReview(actor(signer, other), 50).isEmpty(), "another facility sees nothing");
  for (var wrong : List.of(Map.of("q", "0"), Map.of("q", "two"), Map.of("dept", "NOWHERE"))) {
   var bad = new HashMap<String, Object>(fields); bad.putAll(wrong);
   assertEquals("invalid_stock_form", denied(() -> f.record(actor(keeper, facility), new StockOfficeFormsService.FormRequest("RETURN", "returns", "WL1", null, null, bad, UUID.randomUUID()))));
  }
  // The store cannot take it in without the proof the movement has always asked for.
  String ref = String.valueOf(rows.getFirst().get("referenceCode"));
  assertEquals("return_provenance_required", denied(() -> s.moveStock(actor(signer, facility), item,
    new OperationsStore.StockMovementRequest("RETURN", "WL1", "B1", 2, ref, 1, UUID.randomUUID()))));
  // Once received with its proof, the movement is listed in its place and the goods are held.
  admin().update("INSERT INTO medicuria_operations.external_evidence(evidence_id,cell_id,facility_id,item_id,for_action,expected_version,evidence_kind,external_ref,issuer_ref,"
    + "approver_id,valid_from,valid_until,digest_sha256) VALUES(?,?,?,?,'RETURN_STOCK',1,'stock_return',?,'synthetic-issuer',?,clock_timestamp()-interval '1 minute',"
    + "clock_timestamp()+interval '1 hour',repeat('a',64))", UUID.randomUUID(), cell, facility, item, ref, UUID.randomUUID());
  s.moveStock(actor(signer, facility), item, new OperationsStore.StockMovementRequest("RETURN", "WL1", "B1", 2, ref, 1, UUID.randomUUID()));
  assertEquals("7/2", balance(item));
  assertTrue(control.returnsNeedingReview(actor(signer, facility), 50).stream().noneMatch(r -> Boolean.TRUE.equals(r.get("waiting"))));
 }

 /** 16-7: the batch is held at once and nothing leaves the balance; a batch already held stays as it is; an older page changes nothing. */
 @Test void aReturnToTheSupplierHoldsTheBatchAndLeavesTheBalance() {
  ready(); var f = forms();
  UUID item = stocked("SL1", 9);
  Map<String, Object> fields = Map.of("itemId", item.toString(), "bin", "B1", "q", "4", "why", "torn\nboxes", "sup", UUID.randomUUID().toString());
  assertEquals("RECORD_ONLY", f.record(actor(keeper, facility), new StockOfficeFormsService.FormRequest("SUPPLIER_RETURN", "supplier-returns", "SL1", null, null,
    Map.of("q", "4", "why", "torn"), UUID.randomUUID())).get("stockEffect"));
  assertEquals("9/0", balance(item));
  var req = new StockOfficeFormsService.FormRequest("SUPPLIER_RETURN", "supplier-returns", "SL1", null, null, fields, UUID.randomUUID());
  var form = f.record(actor(keeper, facility), req);
  assertEquals(true, form.get("batchHeld")); assertEquals(false, form.get("purchaseReturnRecorded"), "no order is known for this batch");
  assertEquals("9/9", balance(item));
  assertEquals(form.get("formId"), f.record(actor(keeper, facility), req).get("formId"));
  f.record(actor(keeper, facility), new StockOfficeFormsService.FormRequest("SUPPLIER_RETURN", "supplier-returns", "SL1", null, null, fields, UUID.randomUUID()));
  assertEquals("9/9", balance(item));
  assertEquals(1L, admin().queryForObject("SELECT count(*) FROM medicuria_operations.stock_recalls WHERE cell_id=? AND lot_code='SL1'", Long.class, cell));
  var tooMany = new HashMap<String, Object>(fields); tooMany.put("q", "10");
  assertEquals("insufficient_available_stock", denied(() -> f.record(actor(keeper, facility),
    new StockOfficeFormsService.FormRequest("SUPPLIER_RETURN", "supplier-returns", "SL1", null, null, tooMany, UUID.randomUUID()))));
 }

 /** The stock is lowered when the goods leave: one movement, after another person approved it, and never twice. */
 @Test void aReturnToTheSupplierLowersTheStockOnceWhenTheGoodsLeave() {
  ready(); var f = forms();
  var office = new StockOfficeService(new OperationsStore(new JdbcTemplate(ds), JsonMapper.builder().build(), new DataSourceTransactionManager(ds), "medicuria_operations_runtime"), new JdbcTemplate(ds));
  UUID item = stocked("SB1", 9);
  Map<String, Object> fields = Map.of("itemId", item.toString(), "bin", "B1", "q", "4", "why", "torn");
  var req = new StockOfficeFormsService.FormRequest("SUPPLIER_RETURN", "supplier-returns", "SB1", null, null, fields, UUID.randomUUID());
  assertEquals(true, f.record(actor(keeper, facility), req).get("removalRequested"));
  assertEquals(true, f.record(actor(keeper, facility), req).get("removalRequested"), "a repeat answers the same");
  // A second return of the batch adds no second removal while one is open, and says so.
  assertEquals(false, f.record(actor(keeper, facility), new StockOfficeFormsService.FormRequest("SUPPLIER_RETURN", "supplier-returns", "SB1", null, null, fields, UUID.randomUUID())).get("removalRequested"));
  var rows = admin().queryForList("SELECT disposal_id,quantity,method,status FROM medicuria_operations.stock_disposals WHERE cell_id=? AND lot_code='SB1'", cell);
  assertEquals(1, rows.size()); assertEquals("RETURN_TO_SUPPLIER", rows.getFirst().get("method")); assertEquals("REQUESTED", rows.getFirst().get("status"));
  assertEquals(4L, ((Number) rows.getFirst().get("quantity")).longValue());
  assertEquals("9/9", balance(item), "nothing has left yet");
  UUID removal = (UUID) rows.getFirst().get("disposal_id");
  UUID hold = admin().queryForObject("SELECT recall_id FROM medicuria_operations.stock_recalls WHERE cell_id=? AND lot_code='SB1'", UUID.class, cell);
  assertEquals("disposal_already_open", denied(() -> office.closeRecall(actor(signer, facility), hold, UUID.randomUUID())), "goods on their way out are not freed");
  assertEquals("maker_checker_denied", denied(() -> office.decideDisposal(actor(keeper, facility), removal, true, UUID.randomUUID())));
  office.decideDisposal(actor(signer, facility), removal, true, UUID.randomUUID());
  UUID gone = UUID.randomUUID();
  office.completeDisposal(actor(keeper, facility), removal, "DELIVERY-NOTE-1", gone);
  assertEquals("5/5", balance(item));
  assertEquals("disposal_not_approved", denied(() -> office.completeDisposal(actor(keeper, facility), removal, "DELIVERY-NOTE-1", gone)));
  assertEquals("5/5", balance(item));
  assertEquals(1L, admin().queryForObject("SELECT count(*) FROM medicuria_operations.stock_movements WHERE cell_id=? AND lot_code='SB1' AND direction='DECREASE' AND quantity=4", Long.class, cell));
  // What stayed is usable again once the hold is closed; the returned pieces do not come back.
  office.closeRecall(actor(signer, facility), hold, UUID.randomUUID());
  assertEquals("5/0", balance(item));
 }

 /** The storekeeper asks for the return as a disposal: the batch is held at once, other people approve and complete, and the rest can then be freed. */
 @Test void aReturnAskedForByTheStorekeeperHoldsTheBatchAndGivesNoNewRight() {
  ready();
  var office = new StockOfficeService(new OperationsStore(new JdbcTemplate(ds), JsonMapper.builder().build(), new DataSourceTransactionManager(ds), "medicuria_operations_runtime"), new JdbcTemplate(ds));
  UUID item = stocked("SK1", 9);
  var storekeeper = new OperationWorkflow.Actor(keeper, cell, facility, Set.of("m22:read", "m22:count", "m22:receive"));
  assertEquals("insufficient_available_stock", denied(() -> office.requestDisposal(storekeeper,
    new StockOfficeService.DisposalRequest(item, "SK1", "B1", 10, "torn boxes", "RETURN_TO_SUPPLIER", UUID.randomUUID()))));
  assertEquals("9/0", balance(item), "a refused request holds nothing");
  var req = new StockOfficeService.DisposalRequest(item, "SK1", "B1", 4, "torn boxes", "RETURN_TO_SUPPLIER", UUID.randomUUID());
  var asked = office.requestDisposal(storekeeper, req);
  assertEquals(true, asked.get("batchHeld")); assertEquals("REQUESTED", asked.get("status")); assertEquals("9/9", balance(item));
  assertEquals(asked.get("disposalId"), office.requestDisposal(storekeeper, req).get("disposalId"), "a repeat is the same request");
  assertEquals("disposal_already_open", denied(() -> office.requestDisposal(storekeeper,
    new StockOfficeService.DisposalRequest(item, "SK1", "B1", 4, "torn boxes", "RETURN_TO_SUPPLIER", UUID.randomUUID()))));
  assertEquals(1L, admin().queryForObject("SELECT count(*) FROM medicuria_operations.stock_recalls WHERE cell_id=? AND lot_code='SK1'", Long.class, cell));
  assertEquals(1L, admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE cell_id=? AND action='QUARANTINE_STARTED' AND actor_id=?", Long.class, cell, keeper));
  UUID removal = UUID.fromString((String) asked.get("disposalId"));
  UUID hold = admin().queryForObject("SELECT recall_id FROM medicuria_operations.stock_recalls WHERE cell_id=? AND lot_code='SK1'", UUID.class, cell);
  assertEquals("capability_denied", denied(() -> office.decideDisposal(storekeeper, removal, true, UUID.randomUUID())));
  assertEquals("capability_denied", denied(() -> office.completeDisposal(storekeeper, removal, "DN-1", UUID.randomUUID())));
  var director = new OperationWorkflow.Actor(UUID.randomUUID(), cell, facility, Set.of("m22:read", "m22:disposal_approve"));
  office.decideDisposal(director, removal, true, UUID.randomUUID());
  office.completeDisposal(actor(signer, facility), removal, "DN-1", UUID.randomUUID());
  assertEquals("5/5", balance(item));
  assertEquals("capability_denied", denied(() -> office.closeRecall(storekeeper, hold, UUID.randomUUID())));
  office.closeRecall(actor(signer, facility), hold, UUID.randomUUID());
  assertEquals("5/0", balance(item));
  assertEquals("COMPLETED", office.requestDisposal(storekeeper, req).get("status")); assertEquals("5/0", balance(item), "a late repeat holds nothing again");
  // Without the right to hold, the request is kept as before and says that the batch is not held; another method holds nothing.
  UUID other = stocked("SK2", 3), burnt = stocked("SK3", 3);
  var counter = new OperationWorkflow.Actor(keeper, cell, facility, Set.of("m22:read", "m22:count"));
  assertEquals(false, office.requestDisposal(counter, new StockOfficeService.DisposalRequest(other, "SK2", "B1", 1, "torn boxes", "RETURN_TO_SUPPLIER", UUID.randomUUID())).get("batchHeld"));
  office.requestDisposal(storekeeper, new StockOfficeService.DisposalRequest(burnt, "SK3", "B1", 1, "expired", "INCINERATION", UUID.randomUUID()));
  assertEquals("3/0", balance(other)); assertEquals("3/0", balance(burnt));
 }

 /** The approvals list of a person who may decide a disposal but no adjustment (the director) shows the disposal, and only until it is decided. */
 @Test void theDirectorsApprovalsListShowsADisposalWithOnlyTheDisposalRight() {
  ready();
  var jdbc = new JdbcTemplate(ds);
  var s = new OperationsStore(jdbc, JsonMapper.builder().build(), new DataSourceTransactionManager(ds), "medicuria_operations_runtime");
  var office = new StockOfficeService(s, jdbc);
  var reads = new StockOfficeReadsService(s, jdbc, new ProcurementService(s, jdbc), java.util.List.of(), "Africa/Douala");
  UUID item = stocked("DQ1", 6);
  UUID removal = UUID.fromString((String) office.requestDisposal(actor(keeper, facility),
    new StockOfficeService.DisposalRequest(item, "DQ1", "B1", 2, "expired", "INCINERATION", UUID.randomUUID())).get("disposalId"));
  var director = new OperationWorkflow.Actor(UUID.randomUUID(), cell, facility, Set.of("m22:read", "m22:disposal_approve"));
  var reader = new OperationWorkflow.Actor(UUID.randomUUID(), cell, facility, Set.of("m22:read"));
  assertTrue(waits(reads.approvals(director), removal), "the disposal waits for the director");
  assertFalse(waits(reads.approvals(reader), removal), "a person who may not decide it is not told to");
  office.decideDisposal(director, removal, true, UUID.randomUUID());
  assertFalse(waits(reads.approvals(director), removal), "a decided disposal no longer waits");
  // The same readers get the hospital's names of its currencies without the right to read billing settings.
  assertTrue(String.valueOf(reads.currencyNames(reader).get("items")).contains("FCFA"));
  assertEquals("capability_denied", denied(() -> reads.currencyNames(new OperationWorkflow.Actor(UUID.randomUUID(), cell, facility, Set.of("m19:read")))));
 }
 private static boolean waits(Map<String, Object> answer, UUID id) {
  return ((java.util.List<?>) answer.get("items")).stream().anyMatch(x -> x instanceof Map<?, ?> m && "DISPOSAL".equals(m.get("kind")) && id.toString().equals(m.get("id")));
 }

 /** The purchase return is recorded on the order line that delivered the batch, in the order's units, and once. */
 @Test void aReturnToTheSupplierIsPutOnTheOrderThatDeliveredTheBatch() {
  ready();
  var jdbc = new JdbcTemplate(ds);
  var s = new OperationsStore(jdbc, JsonMapper.builder().build(), new DataSourceTransactionManager(ds), "medicuria_operations_runtime");
  var f = forms(); f.setPurchases(new ProcurementExtService(s, jdbc, new ProcurementService(s, jdbc)));
  UUID item = stocked("OL1", 20), order = UUID.randomUUID(), receipt = UUID.randomUUID(), orderer = UUID.randomUUID();
  String note = "GRN-" + receipt;
  var a = admin();
  a.update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields)"
    + " VALUES(?,?,?,'M21','REQUISITION','RECEIVED',1,?,?,'{\"title\":\"synthetic order\",\"currency\":\"XAF\"}'::jsonb)", order, cell, facility, orderer, orderer);
  a.update("INSERT INTO medicuria_operations.procurement_lines(line_id,cell_id,facility_id,item_id,line_no,description,quantity,unit_price_minor,recorded_by) VALUES(?,?,?,?,1,'gauze',2,100,?)",
    UUID.randomUUID(), cell, facility, order, orderer);
  a.execute("ALTER TABLE medicuria_operations.procurement_receipts DISABLE TRIGGER m21_receipt_order_guard");
  try {
   a.update("INSERT INTO medicuria_operations.procurement_receipts(receipt_id,cell_id,facility_id,item_id,receipt_ref,payload_digest,received_by) VALUES(?,?,?,?,?,repeat('a',64),?)",
     receipt, cell, facility, order, note, signer);
  } finally { a.execute("ALTER TABLE medicuria_operations.procurement_receipts ENABLE TRIGGER m21_receipt_order_guard"); }
  // Two packs of ten were delivered.
  a.execute("ALTER TABLE medicuria_operations.procurement_receipt_lines DISABLE TRIGGER m21_not_more_than_ordered");
  a.update("INSERT INTO medicuria_operations.procurement_receipt_lines(receipt_id,cell_id,facility_id,item_id,line_no,quantity_received,quantity_accepted,condition_code,stock_item_id,lot_code,bin_code)"
    + " VALUES(?,?,?,?,1,2,2,'GOOD',?,'OL1','B1')", receipt, cell, facility, order, item);
  a.execute("ALTER TABLE medicuria_operations.procurement_receipt_lines ENABLE TRIGGER m21_not_more_than_ordered");
  a.update("INSERT INTO medicuria_operations.stock_movements(movement_id,cell_id,facility_id,item_id,lot_code,bin_code,movement,quantity,actor_id,command_id,reference_code,direction)"
    + " VALUES(?,?,?,?,'OL1','B1','RECEIVE',20,?,?,?,'INCREASE')", UUID.randomUUID(), cell, facility, item, signer, UUID.randomUUID(), note);
  var buyer = new OperationWorkflow.Actor(keeper, cell, facility, Set.of("m22:read", "m22:adjust", "m21:read", "m21:receive"));
  Map<String, Object> fields = Map.of("itemId", item.toString(), "bin", "B1", "q", "10", "why", "torn", "reasonCode", "DAMAGED");
  // Without the buying right the batch is held, and the answer says that no purchase return exists.
  assertEquals(false, f.record(actor(keeper, facility), new StockOfficeFormsService.FormRequest("SUPPLIER_RETURN", "supplier-returns", "OL1", null, null, fields, UUID.randomUUID()))
    .get("purchaseReturnRecorded"));
  var req = new StockOfficeFormsService.FormRequest("SUPPLIER_RETURN", "supplier-returns", "OL1", null, null, fields, UUID.randomUUID());
  assertEquals(true, f.record(buyer, req).get("purchaseReturnRecorded"));
  f.record(buyer, req);
  var saved = a.queryForMap("SELECT count(*) AS n,sum(quantity)::bigint AS q,max(credit_state) AS credit FROM medicuria_operations.procurement_returns WHERE cell_id=?", cell);
  assertEquals(1L, saved.get("n")); assertEquals(1L, saved.get("q"), "one pack"); assertEquals("EXPECTED", saved.get("credit"));
  assertEquals("DAMAGED", a.queryForObject("SELECT reason_code FROM medicuria_operations.procurement_returns WHERE cell_id=?", String.class, cell), "the reason chosen by the person");
  assertEquals("20/20", balance(item));
 }

 /** A recall is closed by a second person, once the departments have answered and the held stock has left; a lost answer changes nothing twice. */
 @Test void aRecallIsClosedAfterTheAnswersAndOnceItsStockHasLeft() {
  ready();
  var s = new OperationsStore(new JdbcTemplate(ds), JsonMapper.builder().build(), new DataSourceTransactionManager(ds), "medicuria_operations_runtime");
  var office = new StockOfficeService(s, new JdbcTemplate(ds));
  UUID item = UUID.randomUUID(), nurse = UUID.randomUUID(), movement = UUID.randomUUID();
  var a = admin();
  a.update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields)"
    + " VALUES(?,?,?,'M22','STOCK_ITEM','AVAILABLE',1,?,?,'{\"title\":\"synthetic gloves\",\"sku\":\"R-1\",\"stockClass\":\"GENERAL_SUPPLIES\"}'::jsonb)", item, cell, facility, keeper, keeper);
  a.update("INSERT INTO medicuria_operations.stock_balances(cell_id,facility_id,item_id,lot_code,bin_code,on_hand,reserved,version) VALUES(?,?,?,'RL1','B1',9,0,1)", cell, facility, item);
  // The ward received four of them before the recall.
  a.update("INSERT INTO medicuria_operations.stock_request_units(cell_id,facility_id,unit_code,name_en,name_fr) VALUES(?,?,'WARD_A','Ward A','Salle A')", cell, facility);
  a.update("INSERT INTO medicuria_operations.stock_request_unit_members(cell_id,facility_id,unit_code,actor_id,role,added_by) VALUES(?,?,'WARD_A',?,'REQUESTER',?)", cell, facility, nurse, keeper);
  a.update("INSERT INTO medicuria_operations.stock_movements(movement_id,cell_id,facility_id,item_id,lot_code,bin_code,movement,quantity,actor_id,command_id,reference_code)"
    + " VALUES(?,?,?,?,'RL1','B1','ISSUE',4,?,?,'ISSUE-R1')", movement, cell, facility, item, keeper, UUID.randomUUID());
  a.update("INSERT INTO medicuria_operations.stock_custody_records(custody_id,cell_id,facility_id,movement_id,item_id,kind,reference_code,unit_ref,actor_id,command_id,request_hash)"
    + " VALUES(?,?,?,?,?,'ISSUE','ISSUE-R1','WARD_A',?,?,repeat('a',64))", UUID.randomUUID(), cell, facility, movement, item, keeper, UUID.randomUUID());
  var storekeeper = new OperationWorkflow.Actor(keeper, cell, facility, Set.of("m22:read", "m22:receive"));
  UUID recall = UUID.fromString((String) office.startRecall(storekeeper, new StockOfficeService.RecallRequest("RL1", "maker's notice", UUID.randomUUID())).get("recallId"));
  UUID command = UUID.randomUUID();
  assertEquals("capability_denied", denied(() -> office.closeRecall(storekeeper, recall, command)));
  assertEquals("maker_checker_denied", denied(() -> office.closeRecall(actor(keeper, facility), recall, command)));
  assertEquals("not_found", denied(() -> office.closeRecall(actor(signer, other), recall, command)), "another facility does not see it");
  assertEquals("recall_answers_waiting", denied(() -> office.closeRecall(actor(signer, facility), recall, command)));
  // The ward sees the recall and reports what is left, once and never more than it received.
  var ward = new OperationWorkflow.Actor(nurse, cell, facility, Set.of("m22:request"));
  assertEquals("WARD_A", office.departmentRecalls(ward).getFirst().get("unitRef"));
  assertEquals("recall_answer_above_received", denied(() -> office.answerRecall(ward, recall, new StockOfficeService.RecallAnswerRequest("WARD_A", 5L, UUID.randomUUID()))));
  var answer = new StockOfficeService.RecallAnswerRequest("WARD_A", 1L, UUID.randomUUID());
  office.answerRecall(ward, recall, answer);
  assertEquals(1L, ((Number) office.answerRecall(ward, recall, answer).get("quantityFound")).longValue());
  assertEquals("recall_stock_still_held", denied(() -> office.closeRecall(actor(signer, facility), recall, command)));
  // The held batch is destroyed: asked for, approved by a second person, carried out by another than the approver.
  UUID disposal = UUID.fromString((String) office.requestDisposal(actor(keeper, facility),
    new StockOfficeService.DisposalRequest(item, "RL1", "B1", 9, "recalled by the maker", "INCINERATION", UUID.randomUUID())).get("disposalId"));
  office.decideDisposal(actor(signer, facility), disposal, true, UUID.randomUUID());
  office.completeDisposal(actor(keeper, facility), disposal, "CERT-1", UUID.randomUUID());
  assertEquals("CLOSED", office.closeRecall(actor(signer, facility), recall, command).get("status"));
  assertEquals("CLOSED", office.closeRecall(actor(signer, facility), recall, command).get("status"), "the first answer was lost");
  assertEquals("recall_already_closed", denied(() -> office.closeRecall(actor(nurse, facility), recall, UUID.randomUUID())));
  assertEquals(1L, a.queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE cell_id=? AND action='RECALL_CLOSED'", Long.class, cell));
  assertEquals("0/0", a.queryForObject("SELECT on_hand||'/'||held FROM medicuria_operations.stock_balances WHERE item_id=? AND lot_code='RL1'", String.class, item));
 }

 /** A hospital may decide that closing gives the stock back and that departments are not waited for. */
 @Test void aHospitalMayLetTheClosingOfARecallGiveTheStockBack() {
  ready();
  var s = new OperationsStore(new JdbcTemplate(ds), JsonMapper.builder().build(), new DataSourceTransactionManager(ds), "medicuria_operations_runtime");
  var office = new StockOfficeService(s, new JdbcTemplate(ds));
  UUID item = UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields)"
    + " VALUES(?,?,?,'M22','STOCK_ITEM','AVAILABLE',1,?,?,'{\"title\":\"synthetic gauze\",\"sku\":\"R-2\",\"stockClass\":\"GENERAL_SUPPLIES\"}'::jsonb)", item, cell, facility, keeper, keeper);
  admin().update("INSERT INTO medicuria_operations.stock_balances(cell_id,facility_id,item_id,lot_code,bin_code,on_hand,reserved,version) VALUES(?,?,?,'RL2','B1',7,0,1)", cell, facility, item);
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22','recall_close_releases_stock','1'::jsonb,?)", cell, facility, signer);
  UUID recall = UUID.fromString((String) office.startRecall(actor(keeper, facility), new StockOfficeService.RecallRequest("RL2", "false alarm", UUID.randomUUID())).get("recallId"));
  assertEquals("CLOSED", office.closeRecall(actor(signer, facility), recall, UUID.randomUUID()).get("status"));
  assertEquals("7/0", admin().queryForObject("SELECT on_hand||'/'||held FROM medicuria_operations.stock_balances WHERE item_id=?", String.class, item));
 }

 /** A fridge has a name in ordinary words; only an empty or an overlong one is refused. */
 @Test void aTemperatureIsKeptForAFridgeWhoseNameHasSpacesAndAccents() {
  ready();
  var s = new OperationsStore(new JdbcTemplate(ds), JsonMapper.builder().build(), new DataSourceTransactionManager(ds), "medicuria_operations_runtime");
  var office = new StockOfficeService(s, new JdbcTemplate(ds));
  var receiver = new OperationWorkflow.Actor(keeper, cell, facility, Set.of("m22:read", "m22:receive"));
  UUID command = UUID.randomUUID();
  var request = new StockOfficeService.TemperatureRequest(" R\u00e9frig\u00e9rateur 2 ", new java.math.BigDecimal("4.5"), false, command);
  var saved = office.recordTemperature(receiver, request);
  assertEquals("R\u00e9frig\u00e9rateur 2", saved.get("unitCode"));
  assertEquals(saved.get("readingId"), office.recordTemperature(receiver, request).get("readingId"), "a retry keeps one reading");
  for (String bad : new String[]{"  ", "x".repeat(161)})
   assertEquals("invalid_reference", denied(() -> office.recordTemperature(receiver,
     new StockOfficeService.TemperatureRequest(bad, new java.math.BigDecimal("4.5"), false, UUID.randomUUID()))));
 }

 @Test void destructionNeedsAWitnessWhoIsStaffAndNotTheRecorder() {
  ready(); var f = forms(); staff(signer, "STAFF-W1"); staff(keeper, "STAFF-K1");
  assertEquals("witness_required", denied(() -> f.record(actor(keeper, facility),
    new StockOfficeFormsService.FormRequest("DESTRUCTION", "disposal", "DSP-1", null, null, Map.of("place", "incinerator"), UUID.randomUUID()))));
  assertEquals("second_person_required", denied(() -> f.record(actor(keeper, facility),
    new StockOfficeFormsService.FormRequest("DESTRUCTION", "disposal", "DSP-1", null, keeper, Map.of("place", "incinerator"), UUID.randomUUID()))));
  assertEquals("witness_not_staff", denied(() -> f.record(actor(keeper, facility),
    new StockOfficeFormsService.FormRequest("DESTRUCTION", "disposal", "DSP-1", null, UUID.randomUUID(), Map.of("place", "incinerator"), UUID.randomUUID()))));
  var ok = f.record(actor(keeper, facility),
    new StockOfficeFormsService.FormRequest("DESTRUCTION", "disposal", "DSP-1", null, signer, Map.of("place", "incinerator"), UUID.randomUUID()));
  assertEquals("RECORDED", ok.get("state"));
  assertTrue(f.staffOptions(actor(keeper, facility)).stream().anyMatch(s -> "STAFF-W1".equals(s.get("label"))));
  // "release" lists the holders of m22:adjust of this facility only.
  UUID releaser = UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,"
    + "valid_until,approved_by,source_ref) VALUES(?,?,?,1,ARRAY['m22:read','m22:adjust'],true,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '8 hour',"
    + "clock_timestamp()+interval '30 day',?,'STAFF-R1')", cell, facility, releaser, UUID.randomUUID());
  assertEquals(List.of(releaser.toString()), f.staffOptions(actor(keeper, facility), "release").stream().map(s -> String.valueOf(s.get("actorId"))).toList());
  assertTrue(f.staffOptions(actor(keeper, other), "release").isEmpty(), "another facility sees nobody");
  assertEquals("invalid_stock_form", denied(() -> f.staffOptions(actor(keeper, facility), "anything")));
  // the database keeps what was entered: no edit, no delete, even through the runtime role
  var rt = new JdbcTemplate(ds);
  assertThrows(Exception.class, () -> new OperationsStore(rt, JsonMapper.builder().build(), new DataSourceTransactionManager(ds), "medicuria_operations_runtime")
    .scoped(actor(keeper, facility), () -> rt.update("DELETE FROM medicuria_operations.stock_office_forms WHERE form_id=?::uuid", ok.get("formId"))));
  // and refuses a self-witnessed row inserted directly when the stamp does not allow one person
  assertThrows(Exception.class, () -> admin().update("INSERT INTO medicuria_operations.stock_office_forms(form_id,cell_id,facility_id,form_kind,page_code,"
    + "subject_ref,witness_id,needs_sign,single_person_allowed,state,recorded_by,command_id) VALUES(?,?,?,'DESTRUCTION','disposal','DSP-2',?,false,false,"
    + "'RECORDED',?,?)", UUID.randomUUID(), cell, facility, keeper, keeper, UUID.randomUUID()));
 }
}
