package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/** V1316: items, stores and bins out of use and back, and the suspension of a supplier, on real PostgreSQL with the runtime role. Synthetic data only. */
final class StockLifecyclePgTest {
 private final UUID cell = UUID.randomUUID(), facility = UUID.randomUUID(), manager = UUID.randomUUID(), other = UUID.randomUUID();
 private static void ready() { Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST"))); }
 private final DataSource ds = new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
   System.getenv("MEDICURIA_OPS_TEST_DB_USER"), System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private final JdbcTemplate jdbc = new JdbcTemplate(ds);
 private JdbcTemplate admin() {
  return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
    System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"), System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));
 }
 private final OperationsStore store = new OperationsStore(jdbc, JsonMapper.builder().build(), new DataSourceTransactionManager(ds), "medicuria_operations_runtime");
 private final StockLifecycleService life = new StockLifecycleService(store, jdbc);
 private final StockOfficeService office = new StockOfficeService(store, jdbc);
 private OperationWorkflow.Actor actor(UUID id, String... perms) { return new OperationWorkflow.Actor(id, cell, facility, Set.of(perms)); }
 private final OperationWorkflow.Actor boss = actor(manager, "m22:read", "m22:reorder", "m22:configure", "m22:request");
 private static String denied(Runnable r) {
  try { r.run(); return "NO_ERROR"; } catch (WorkflowViolation v) { return v.getMessage(); }
  catch (DataIntegrityViolationException e) { return new OperationsErrors().conflict(e).getBody().get("error"); }
 }
 private UUID newItem(String sku) {
  return UUID.fromString((String) office.createItem(boss, new StockOfficeService.NewItemRequest(sku, "Synthetic " + sku, "box", "GENERAL_SUPPLIES", 5L, 20L, null, false, true, true, 250L, "XAF", null,
    UUID.randomUUID())).get("itemId"));
 }
 private void shelf(UUID item, String bin, long qty) {
  admin().update("INSERT INTO medicuria_operations.stock_balances(cell_id,facility_id,item_id,lot_code,bin_code,on_hand,reserved,version) VALUES(?,?,?,'L1',?,?,0,1)", cell, facility, item, bin, qty);
 }
 private void move(UUID item, String bin, String movement, String direction) {
  admin().update("INSERT INTO medicuria_operations.stock_movements(movement_id,cell_id,facility_id,item_id,lot_code,bin_code,movement,quantity,actor_id,command_id,reference_code,direction)"
    + " VALUES(?,?,?,?,'L1',?,?,1,?,?,'REF',?)", UUID.randomUUID(), cell, facility, item, bin, movement, manager, UUID.randomUUID(), direction);
 }
 /** The hospital's choice to let an item go out of use while stock remains (default 0). */
 private void allowStock() {
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22','retire_with_stock_allowed','1'::jsonb,?)", cell, facility, manager);
 }
 private StockLifecycleService.RetireRequest retire(boolean confirm) { return new StockLifecycleService.RetireRequest("no longer used here", confirm, UUID.randomUUID()); }

 @Test void aRetiredItemCannotBeReceivedOrRequestedButItsStockCanLeaveAndItComesBack() {
  ready();
  UUID item = newItem("LC-1");
  shelf(item, "B1", 7);
  // As drawn, the shelf must be at zero first; a hospital may choose otherwise.
  assertEquals("item_stock_remains", denied(() -> life.retire(boss, "ITEM", item.toString(), retire(true))));
  allowStock();
  assertEquals("capability_denied", denied(() -> life.retire(actor(other, "m22:read"), "ITEM", item.toString(), retire(true))));
  assertEquals("open_work_confirm_required", denied(() -> life.retire(boss, "ITEM", item.toString(), retire(false))));
  assertEquals("reason_required", denied(() -> life.retire(boss, "ITEM", item.toString(), new StockLifecycleService.RetireRequest(" ", true, UUID.randomUUID()))));
  var cmd = new StockLifecycleService.RetireRequest("replaced by another size", true, UUID.randomUUID());
  var done = life.retire(boss, "ITEM", item.toString(), cmd);
  assertEquals(true, done.get("retired"));
  assertEquals(7L, ((Number) done.get("onHand")).longValue());
  life.retire(boss, "ITEM", item.toString(), cmd); // lost reply: nothing new
  assertEquals(1L, admin().queryForObject("SELECT count(*) FROM medicuria_operations.stock_retirements WHERE item_id=? AND on_hand_left=7", Long.class, item));
  assertEquals("already_retired", denied(() -> life.retire(boss, "ITEM", item.toString(), retire(true))));
  assertEquals(1L, admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events a JOIN medicuria_operations.outbox o ON o.event_id=a.event_id"
    + " WHERE a.item_id=? AND a.action='STOCK_ITEM_RETIRED'", Long.class, item));

  assertEquals("item_retired", denied(() -> move(item, "B1", "RECEIVE", null)));
  move(item, "B1", "RECEIVE", "DECREASE"); // a delivery refused at inspection leaves
  move(item, "B1", "ISSUE", null);
  move(item, "B1", "ADJUST", "DECREASE");
  assertEquals("item_retired", denied(() -> office.setParLevel(boss, new StockOfficeService.ParRequest("WARD-A", item, 4, null, UUID.randomUUID()))));
  assertTrue(new StockRequestService(store, jdbc).catalogue(boss, null, 50).stream().noneMatch(r -> item.toString().equals(r.get("stockItemId"))));
  var row = office.itemsOverview(boss, 50).stream().filter(r -> item.toString().equals(r.get("itemId"))).findFirst().orElseThrow();
  assertEquals(true, row.get("retired"));
  assertEquals("replaced by another size", row.get("retiredReason"));
  assertEquals("true", row.get("controlled"), "the ticks of the New item form are kept");
  assertEquals("true", row.get("coldChain"));
  assertEquals("L1", row.get("lot"), "the batch on the shelf of a cold-chain item");

  var back = new StockLifecycleService.RestoreRequest("needed again", UUID.randomUUID());
  assertEquals(false, life.bringBack(boss, "ITEM", item.toString(), back).get("retired"));
  life.bringBack(boss, "ITEM", item.toString(), back);
  assertEquals("not_retired", denied(() -> life.bringBack(boss, "ITEM", item.toString(), new StockLifecycleService.RestoreRequest("needed again", UUID.randomUUID()))));
  move(item, "B1", "RECEIVE", null);
  assertEquals(1, ((List<?>) life.position(boss, "ITEM", item.toString()).get("history")).size());
 }

 /** A right to ask for stock (doctor, nurse) reaches the cupboard of the own department only. */
 @Test void aPersonWhoMayOnlyRequestReportsTheCupboardOfTheirOwnDepartmentOnly() {
  ready();
  UUID item = newItem("LC-CUP");
  office.setParLevel(boss, new StockOfficeService.ParRequest("WARD-A", item, 4, null, UUID.randomUUID()));
  UUID par = admin().queryForObject("SELECT par_id FROM medicuria_operations.stock_par_levels WHERE item_id=?", UUID.class, item);
  var nurse = actor(other, "m22:request");
  assertEquals("not_unit_member", denied(() -> office.setCupboard(nurse, par, new StockOfficeService.CupboardRequest(2, UUID.randomUUID()))));
  office.setCupboard(actor(other, "m22:count"), par, new StockOfficeService.CupboardRequest(3, UUID.randomUUID()));
  assertEquals(3L, admin().queryForObject("SELECT cupboard_quantity FROM medicuria_operations.stock_par_levels WHERE par_id=?", Long.class, par));
 }

 @Test void aRetiredItemCannotBePurchasedAndAnOlderRequisitionCannotBeOrdered() {
  ready();
  allowStock();
  UUID item = newItem("LC-2"), req = UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields)"
    + " VALUES(?,?,?,'M21','REQUISITION','DRAFT',1,?,?,'{\"title\":\"Synthetic purchase\"}'::jsonb)", req, cell, facility, manager, manager);
  String line = "INSERT INTO medicuria_operations.procurement_lines(line_id,cell_id,facility_id,item_id,line_no,description,quantity,unit,unit_price_minor,stock_item_id,recorded_by)"
    + " VALUES(gen_random_uuid(),?,?,?,?,'synthetic',2,'box',100,?,?)";
  admin().update(line, cell, facility, req, 1, item, manager);
  var before = life.position(boss, "ITEM", item.toString());
  assertEquals(1, ((List<?>) before.get("openPurchases")).size());
  life.retire(boss, "ITEM", item.toString(), retire(true));
  assertEquals("item_retired", denied(() -> admin().update(line, cell, facility, req, 2, item, manager)));
  assertEquals("item_retired", denied(() -> admin().update("UPDATE medicuria_operations.items SET status='ORDERED',version=version+1,last_actor=? WHERE id=?", other, req)));
  admin().update("UPDATE medicuria_operations.items SET status='SUBMITTED',version=version+1 WHERE id=?", req); // it can still be sent and refused
 }

 @Test void theStricterRuleKeepsAnItemInUseWhileStockRemains() {
  ready();
  allowStock();
  UUID item = newItem("LC-3");
  shelf(item, "B1", 1);
  // The database counts the shelf itself: a stamp of "not allowed" with stock left is refused.
  assertEquals("item_stock_remains", denied(() -> admin().update("INSERT INTO medicuria_operations.stock_retirements(retirement_id,cell_id,facility_id,subject_kind,item_id,reason,"
    + "with_stock_allowed,retired_by,command_id) VALUES(?,?,?,'ITEM',?,'empty shelf',false,?,?)", UUID.randomUUID(), cell, facility, item, manager, UUID.randomUUID())));
 }

 @Test void aStoreOutOfUseTakesNoStockInAnyOfItsBins() {
  ready();
  allowStock();
  UUID item = newItem("LC-4"), storeForm = UUID.randomUUID();
  String form = "INSERT INTO medicuria_operations.stock_office_forms(form_id,cell_id,facility_id,page_code,form_kind,subject_ref,fields,needs_sign,single_person_allowed,state,recorded_by,command_id)"
    + " VALUES(?,?,?,'stores-and-bins',?,?,?::jsonb,false,true,'RECORDED',?,?)";
  admin().update(form, storeForm, cell, facility, "STORE", null, "{\"n\":\"Synthetic store\",\"b\":\"S1\"}", manager, UUID.randomUUID());
  admin().update(form, UUID.randomUUID(), cell, facility, "BIN", storeForm.toString(), "{\"b\":\"s2\"}", manager, UUID.randomUUID());
  var bins = office.storesAndBins(boss, 50);
  assertEquals(2, bins.size(), "empty bins are listed");
  assertTrue(bins.stream().allMatch(b -> "Synthetic store".equals(b.get("store"))));
  assertEquals("S1, S2", life.stores(boss).getFirst().get("bins"));
  shelf(item, "S2", 3);
  assertEquals("open_work_confirm_required", denied(() -> life.retire(boss, "STORE", storeForm.toString(), retire(false))));
  life.retire(boss, "STORE", storeForm.toString(), retire(true));
  assertEquals("bin_retired", denied(() -> move(item, "S2", "RECEIVE", null)));
  assertEquals("bin_retired", denied(() -> admin().update(form, UUID.randomUUID(), cell, facility, "BIN", storeForm.toString(), "{\"b\":\"S3\"}", manager, UUID.randomUUID())));
  move(item, "S2", "ISSUE", null);
  shelf(item, "B9", 1); shelf(item, "S1", 1);
  move(item, "B9", "RECEIVE", null); // another bin is not touched
  life.bringBack(boss, "STORE", storeForm.toString(), new StockLifecycleService.RestoreRequest("open again", UUID.randomUUID()));
  life.retire(boss, "BIN", "s2", retire(true));
  assertEquals("bin_retired", denied(() -> move(item, "S2", "RECEIVE", null)));
  move(item, "S1", "RECEIVE", null);
 }

 @Test void aRetirementIsNeverEditedOrDeletedAndAnotherFacilitySeesNothing() {
  ready();
  allowStock();
  UUID item = newItem("LC-5");
  life.retire(boss, "ITEM", item.toString(), retire(false));
  assertThrows(Exception.class, () -> admin().update("DELETE FROM medicuria_operations.stock_retirements WHERE item_id=?", item));
  assertThrows(Exception.class, () -> admin().update("UPDATE medicuria_operations.stock_retirements SET reason='changed later' WHERE item_id=?", item));
  var elsewhere = new OperationWorkflow.Actor(manager, cell, UUID.randomUUID(), Set.of("m22:read"));
  assertEquals("not_found", denied(() -> life.position(elsewhere, "ITEM", item.toString())));
 }
}
