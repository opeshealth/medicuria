package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.time.LocalDate;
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
 * Stock office gaps on real PostgreSQL with the restricted runtime role (synthetic data only): the stores journal posted to finance through
 * the operations outbox (V661), due delivery dates and budget category of orders (V660, V020 commitments), and variance reasons (V662).
 */
final class StockOfficeCommandsPgTest {
 /** Test fixture: the facility zone an installation would set in medicuria.ops.facility-zone (no zone is written in production Java). */
 static final String TEST_ZONE = "Africa/Douala";
 private final UUID cell = UUID.randomUUID(), facility = UUID.randomUUID();
 private final UUID keeper = UUID.randomUUID(), closer = UUID.randomUUID(), signer = UUID.randomUUID(), buyer = UUID.randomUUID();
 private static void ready() { Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST"))); }
 private final DataSource ds = new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
   System.getenv("MEDICURIA_OPS_TEST_DB_USER"), System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private JdbcTemplate admin() {
  return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
    System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"), System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));
 }
 private OperationsStore store() {
  return new OperationsStore(new JdbcTemplate(ds), JsonMapper.builder().build(), new DataSourceTransactionManager(ds), "medicuria_operations_runtime");
 }
 private StockOfficeCommandsService commands() {
  var s = store();
  return new StockOfficeCommandsService(s, new JdbcTemplate(ds), new StockRequestService(s, new JdbcTemplate(ds)),
    new ProcurementService(s, new JdbcTemplate(ds)), TEST_ZONE);
 }
 private OperationWorkflow.Actor actor(UUID id, UUID f, String... perms) { return new OperationWorkflow.Actor(id, cell, f, Set.of(perms)); }
 private static String denied(Runnable r) {
  try { r.run(); return "NO_ERROR"; } catch (WorkflowViolation v) { return v.getMessage(); }
 }
 private UUID stockItem(String sku) {
  UUID item = UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields)"
    + " VALUES(?,?,?,'M22','STOCK_ITEM','AVAILABLE',1,?,?,?::jsonb)", item, cell, facility, keeper, keeper,
    "{\"title\":\"synthetic gloves\",\"sku\":\"" + sku + "\",\"unit\":\"box\",\"stockClass\":\"GENERAL_SUPPLIES\"}");
  admin().update("INSERT INTO medicuria_operations.stock_balances(cell_id,facility_id,item_id,lot_code,bin_code,on_hand,reserved,version)"
    + " VALUES(?,?,?,'L1','B1',5,0,1)", cell, facility, item);
  return item;
 }
 private void movement(UUID item, String movement, String direction, long qty, Long unitCost, String costCentre, String at) {
  admin().update("INSERT INTO medicuria_operations.stock_movements(movement_id,cell_id,facility_id,item_id,lot_code,bin_code,movement,quantity,"
    + "actor_id,command_id,reference_code,occurred_at,direction,unit_cost_minor,cost_centre) VALUES(?,?,?,?,'L1','B1',?,?,?,?,?,?::timestamptz,?,?,?)",
    UUID.randomUUID(), cell, facility, item, movement, qty, keeper, UUID.randomUUID(), "REF-" + movement, at, direction, unitCost, costCentre);
 }

 /** Found by the review: two deliveries of one item at the same moment both started from the old average, and one of them was lost. */
 @Test void twoDeliveriesAtTheSameMomentBothCountInTheAverageCost() throws Exception {
  ready();
  UUID item = stockItem("AVG-1");
  admin().update("INSERT INTO medicuria_operations.stock_item_costs(cell_id,facility_id,item_id,weighted_avg_minor,currency) VALUES(?,?,?,100,'XAF')", cell, facility, item);
  var started = new java.util.concurrent.CountDownLatch(1);
  try (var pool = java.util.concurrent.Executors.newFixedThreadPool(2)) {
   var first = pool.submit(() -> delivery(item, 1500, () -> { started.countDown(); Thread.sleep(900); return null; }));
   assertTrue(started.await(20, java.util.concurrent.TimeUnit.SECONDS));
   var second = pool.submit(() -> delivery(item, 2000, () -> null));
   first.get(); second.get();
  }
  // 5 at 100, 5 for 1,500 and 5 for 2,000: 4,000 for 15.
  assertEquals(0, new java.math.BigDecimal("266.6667").compareTo(admin().queryForObject(
    "SELECT weighted_avg_minor FROM medicuria_operations.stock_item_costs WHERE item_id=?", java.math.BigDecimal.class, item)));
 }
 private Object delivery(UUID item, long worth, java.util.concurrent.Callable<?> beforeCommit) {
  var jdbc = new JdbcTemplate(admin().getDataSource());
  return new org.springframework.transaction.support.TransactionTemplate(new DataSourceTransactionManager(jdbc.getDataSource())).execute(t -> {
   AverageCost.add(jdbc, cell, facility, item, 5, java.math.BigDecimal.valueOf(worth), "XAF");
   jdbc.update("UPDATE medicuria_operations.stock_balances SET on_hand=on_hand+5,version=version+1 WHERE item_id=?", item);
   try { beforeCommit.call(); } catch (Exception e) { throw new IllegalStateException(e); }
   return null;
  });
 }

 @Test @SuppressWarnings("unchecked") void storesJournalIsPostedOnceAfterTheSignedCloseWithItsOutboxEvent() {
  ready(); var c = commands();
  String month = "2026-10-01", at = "2026-10-15T12:00:00+01:00";
  UUID costed = stockItem("JRN-1"), uncosted = stockItem("JRN-2");
  admin().update("INSERT INTO medicuria_operations.stock_item_costs(cell_id,facility_id,item_id,weighted_avg_minor,currency) VALUES(?,?,?,100,'XAF')",
    cell, facility, costed);
  movement(costed, "RECEIVE", null, 10, 100L, null, at);             // Dr 32 / Cr 4081: 1000
  movement(costed, "ISSUE", null, 4, null, "WARD-A", at);            // Dr 6033 / Cr 32: 400 at weighted average
  movement(costed, "ADJUST", "DECREASE", 1, null, null, at);         // Dr 6588 / Cr 32: 100
  movement(costed, "RESERVE", null, 2, null, null, at);              // no value effect
  movement(uncosted, "RECEIVE", null, 3, null, null, at);            // no cost: counted, never guessed
  movement(costed, "RECEIVE", null, 50, 100L, null, "2026-11-02T09:00:00+01:00"); // next month

  var office = actor(keeper, facility, "m22:read", "m22:adjust");
  var preview = c.journal(office, "2026-10");
  var journals = (List<Map<String, Object>>) preview.get("journals");
  var xaf = journals.stream().filter(j -> "XAF".equals(j.get("currency"))).findFirst().orElseThrow();
  assertEquals(1500L, ((Number) xaf.get("totalMinor")).longValue());
  assertEquals(3, ((List<?>) xaf.get("lines")).size());
  assertTrue(journals.stream().anyMatch(j -> j.get("currency") == null && ((Number) j.get("unvaluedMovements")).longValue() == 1));
  assertEquals("OPEN", preview.get("periodState"));

  var post = new StockOfficeCommandsService.PostJournalRequest("2026-10", UUID.randomUUID());
  assertEquals("period_not_closed", denied(() -> c.postJournal(office, post)));
  admin().update("INSERT INTO medicuria_operations.stock_periods(period_id,cell_id,facility_id,period_month,state,closed_by,closed_at)"
    + " VALUES(?,?,?,?::date,'CLOSED',?,clock_timestamp())", UUID.randomUUID(), cell, facility, month, closer);
  assertEquals("period_not_signed", denied(() -> c.postJournal(office, post)));
  assertEquals("capability_denied", denied(() -> c.postJournal(actor(keeper, facility, "m22:read"), post)));
  admin().update("UPDATE medicuria_operations.stock_periods SET signed_by=?,signed_at=clock_timestamp() WHERE cell_id=? AND facility_id=?",
    signer, cell, facility);

  var done = c.postJournal(office, post);
  var postings = (List<Map<String, Object>>) done.get("postings");
  assertEquals(1, postings.size());
  assertEquals(1500L, ((Number) postings.getFirst().get("totalMinor")).longValue());
  var again = c.postJournal(office, post); // lost reply: same command, same posting, nothing new
  assertEquals(postings.getFirst().get("postingId"), ((List<Map<String, Object>>) again.get("postings")).getFirst().get("postingId"));
  assertEquals("stores_journal_already_posted",
    denied(() -> c.postJournal(office, new StockOfficeCommandsService.PostJournalRequest(month, UUID.randomUUID()))));

  var event = admin().queryForMap("SELECT event_type,module_id,payload->>'totalMinor' AS total,payload->>'currency' AS currency"
    + " FROM medicuria_operations.outbox WHERE event_id=?::uuid", postings.getFirst().get("outboxEventId"));
  assertEquals("STORES_JOURNAL_POSTED", event.get("event_type"));
  assertEquals("M22", event.get("module_id"));
  assertEquals("1500", event.get("total"));
  assertEquals(1L, admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE event_id=?::uuid", Long.class,
    postings.getFirst().get("outboxEventId")));

  // Append-only for the runtime role; the database refuses an unbalanced or unclosed posting even without the service.
  assertThrows(Exception.class, () -> new JdbcTemplate(ds).update("DELETE FROM medicuria_operations.stock_journal_postings"));
  assertThrows(Exception.class, () -> admin().update("UPDATE medicuria_operations.stock_journal_postings SET total_minor=1 WHERE cell_id=?", cell));
  // Another facility sees nothing.
  assertTrue(c.journalPostings(new OperationWorkflow.Actor(keeper, cell, UUID.randomUUID(), Set.of("m22:read")), null).isEmpty());
  assertEquals("invalid_period", denied(() -> c.journal(office, "October")));
 }

 @Test void ordersCarryTheirBudgetCategoryAndDueDeliveryDate() {
  ready(); var s = store(); var p = new ProcurementOfficeService(s, new JdbcTemplate(ds), TEST_ZONE);
  String centre = "cc-" + UUID.randomUUID().toString().substring(0, 8), po = "PO-" + UUID.randomUUID().toString().substring(0, 8);
  UUID req = UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields)"
    + " VALUES(?,?,?,'M21','REQUISITION','ORDERED',4,?,?,'{\"title\":\"Synthetic purchase\"}'::jsonb)", req, cell, facility, buyer, buyer);
  admin().update("INSERT INTO medicuria_operations.procurement_orders(cell_id,facility_id,item_id,supplier_ref,purchase_ref,amount_minor,currency)"
    + " VALUES(?,?,?,?,?,1000,'XAF')", cell, facility, req, UUID.randomUUID().toString(), po);
  admin().update("INSERT INTO medicuria_operations.procurement_budgets(cell_id,facility_id,cost_centre,currency,limit_minor) VALUES(?,?,?,'XAF',100000)",
    cell, facility, centre);
  admin().update("INSERT INTO medicuria_operations.procurement_budget_commitments(commitment_id,cell_id,facility_id,item_id,cost_centre,currency,"
    + "amount_minor,committed_by) VALUES(?,?,?,?,?,'XAF',1000,?)", UUID.randomUUID(), cell, facility, req, centre, buyer);

  var ordering = actor(buyer, facility, "m21:read", "m21:order");
  String due = LocalDate.now().plusDays(5).toString();
  assertEquals("delivery_date_before_order", denied(() -> p.setDueDelivery(ordering, req,
    new ProcurementOfficeService.DueDeliveryRequest(LocalDate.now().minusDays(10).toString(), null, UUID.randomUUID()))));
  assertEquals("capability_denied", denied(() -> p.setDueDelivery(actor(buyer, facility, "m21:read"), req,
    new ProcurementOfficeService.DueDeliveryRequest(due, null, UUID.randomUUID()))));
  var first = new ProcurementOfficeService.DueDeliveryRequest(due, null, UUID.randomUUID());
  p.setDueDelivery(ordering, req, first);
  assertEquals(1, ((List<?>) p.setDueDelivery(ordering, req, first).get("dates")).size()); // retry adds nothing
  assertEquals("delivery_date_change_reason_required", denied(() -> p.setDueDelivery(ordering, req,
    new ProcurementOfficeService.DueDeliveryRequest(LocalDate.now().plusDays(9).toString(), null, UUID.randomUUID()))));
  String later = LocalDate.now().plusDays(9).toString();
  assertEquals(2, ((List<?>) p.setDueDelivery(ordering, req,
    new ProcurementOfficeService.DueDeliveryRequest(later, "Supplier moved the shipment", UUID.randomUUID())).get("dates")).size());
  assertEquals("order_not_found", denied(() -> p.setDueDelivery(ordering, UUID.randomUUID(),
    new ProcurementOfficeService.DueDeliveryRequest(due, null, UUID.randomUUID()))));

  var row = p.orders(ordering, 10).stream().filter(o -> po.equals(o.get("purchaseRef"))).findFirst().orElseThrow();
  assertEquals(centre, row.get("costCentre"));
  assertEquals(later, row.get("dueDeliveryOn"));
  assertEquals(1, p.budgetOrders(ordering, centre, "xaf", 10).size());
  assertEquals(0L, ((Number) p.deliveryPerformance(ordering).get("delivered")).longValue());
  admin().update("INSERT INTO medicuria_operations.procurement_receipts(receipt_id,cell_id,facility_id,item_id,receipt_ref,payload_digest,received_by)"
    + " VALUES(?,?,?,?,?,repeat('a',64),?)", UUID.randomUUID(), cell, facility, req, "GRN-" + po, buyer);
  var perf = p.deliveryPerformance(ordering);
  assertEquals(1L, ((Number) perf.get("onTime")).longValue());
  assertEquals(100.0, ((Number) perf.get("onTimePercent")).doubleValue());

  // Database backstop: history is never edited, a change needs a reason, a closed order takes no new date.
  assertThrows(Exception.class, () -> new JdbcTemplate(ds).update("DELETE FROM medicuria_operations.procurement_order_delivery_dates"));
  admin().update("UPDATE medicuria_operations.procurement_orders SET state='CLOSED' WHERE item_id=?", req);
  assertEquals("order_closed", denied(() -> p.setDueDelivery(ordering, req,
    new ProcurementOfficeService.DueDeliveryRequest(later, "late", UUID.randomUUID()))));
  // Another facility sees none of it.
  assertTrue(p.orders(actor(buyer, UUID.randomUUID(), "m21:read"), 10).isEmpty());
 }

 @Test void varianceReasonsComeFromTheHospitalListsAndAreKeptAppendOnly() {
  ready(); var c = commands();
  UUID item = stockItem("VAR-1"), count = UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.stock_counts(count_id,cell_id,facility_id,item_id,lot_code,bin_code,expected_on_hand,"
    + "expected_reserved,counted_on_hand,stock_version,requested_by,command_id) VALUES(?,?,?,?,'L1','B1',5,0,3,1,?,?)",
    count, cell, facility, item, keeper, UUID.randomUUID());
  var counter = actor(keeper, facility, "m22:read", "m22:count");
  var r = new StockOfficeCommandsService.VarianceReasonRequest("COUNT", count.toString(), null, "LOST", "Box missing from bin B1", UUID.randomUUID());
  var saved = c.recordVarianceReason(counter, r);
  assertEquals(saved.get("reasonId"), c.recordVarianceReason(counter, r).get("reasonId")); // retry
  assertEquals("invalid_variance_reason", denied(() -> c.recordVarianceReason(counter,
    new StockOfficeCommandsService.VarianceReasonRequest("COUNT", count.toString(), null, "NOT_A_CODE", null, UUID.randomUUID()))));
  assertEquals("not_found", denied(() -> c.recordVarianceReason(counter,
    new StockOfficeCommandsService.VarianceReasonRequest("COUNT", UUID.randomUUID().toString(), null, "LOST", null, UUID.randomUUID()))));
  assertEquals("permission_denied", denied(() -> c.recordVarianceReason(actor(keeper, facility, "m22:read"), r)));
  c.recordVarianceReason(counter, new StockOfficeCommandsService.VarianceReasonRequest("COUNT", count.toString(), null, "DATA_CORRECTION",
    "Recount found a booking error", UUID.randomUUID()));
  var newest = c.varianceReasons(counter, "COUNT", false, 10);
  assertEquals(1, newest.size());
  assertEquals("DATA_CORRECTION", newest.getFirst().get("reasonCode"));
  assertEquals(2, c.varianceReasons(counter, "COUNT", true, 10).size());

  var ward = actor(keeper, facility, "m22:read", "m22:issue");
  assertEquals("invalid_period", denied(() -> c.recordVarianceReason(ward,
    new StockOfficeCommandsService.VarianceReasonRequest("WARD_CONSUMPTION", "WARD-A", null, "WASTAGE", null, UUID.randomUUID()))));
  assertEquals("WASTAGE", c.recordVarianceReason(ward,
    new StockOfficeCommandsService.VarianceReasonRequest("WARD_CONSUMPTION", "WARD-A", "2026-10", "WASTAGE", null, UUID.randomUUID())).get("reasonCode"));
  assertThrows(Exception.class, () -> new JdbcTemplate(ds).update("DELETE FROM medicuria_operations.stock_variance_reasons"));
  assertTrue(c.varianceReasons(new OperationWorkflow.Actor(keeper, cell, UUID.randomUUID(), Set.of("m22:read")), "COUNT", true, 10).isEmpty());

  // Below par: nothing under par gives no request; the permission is the department request permission.
  assertEquals("nothing_below_par", denied(() -> c.requestBelowPar(actor(keeper, facility, "m22:request"),
    new StockOfficeCommandsService.BelowParRequest("WARD-A", LocalDate.now().plusDays(1).toString(), "ROUTINE", "Weekly top-up", true, UUID.randomUUID()))));
  assertEquals("capability_denied", denied(() -> c.requestBelowPar(actor(keeper, facility, "m22:read"),
    new StockOfficeCommandsService.BelowParRequest("WARD-A", LocalDate.now().plusDays(1).toString(), "ROUTINE", "Weekly top-up", true, UUID.randomUUID()))));
 }

 /** The last price was for a box of 100: the reorder is counted in pieces (30 at most, 5 in stock), so its price is per piece. */
 @Test @SuppressWarnings("unchecked") void reorderPriceOfALinePerPackIsPerIssueUnit() {
  ready(); var c = commands();
  UUID item = stockItem("RO-P"), req = UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.stock_reorder_levels(cell_id,facility_id,item_id,reorder_point,reorder_quantity,max_level,updated_by)"
    + " VALUES(?,?,?,10,20,30,?)", cell, facility, item, keeper);
  admin().update("INSERT INTO medicuria_operations.stock_item_profiles(cell_id,facility_id,item_id,preferred_supplier_ref,cost_centre,purchase_unit,issue_unit,pack_factor,updated_by)"
    + " VALUES(?,?,?,?,'STORES','box','piece',100,?)", cell, facility, item, UUID.randomUUID().toString(), keeper);
  admin().update("INSERT INTO medicuria_operations.stock_item_costs(cell_id,facility_id,item_id,weighted_avg_minor,currency) VALUES(?,?,?,40,'XAF')", cell, facility, item);
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields)"
    + " VALUES(?,?,?,'M21','REQUISITION','DRAFT',1,?,?,'{\"title\":\"synthetic\"}'::jsonb)", req, cell, facility, keeper, keeper);
  admin().update("INSERT INTO medicuria_operations.procurement_lines(line_id,cell_id,facility_id,item_id,line_no,description,quantity,unit_price_minor,recorded_by,stock_item_id,unit)"
    + " VALUES(?,?,?,?,1,'gauze',1,5000,?,?,'box')", UUID.randomUUID(), cell, facility, req, keeper, item);
  var groups = (List<Map<String, Object>>) c.reorderPreview(actor(keeper, facility, "m22:read")).get("groups");
  assertEquals(1, groups.size());
  // 25 pieces are missing: one whole box of 100 is bought, as the Reorder page says.
  assertEquals(100L * 50L, ((Number) groups.getFirst().get("amountMinor")).longValue());
  var line = ((List<Map<String, Object>>) groups.getFirst().get("items")).getFirst();
  assertEquals(item.toString(), line.get("stockItemId"));
  assertEquals(100L, ((Number) line.get("quantity")).longValue()); assertEquals(1L, ((Number) line.get("packs")).longValue());
  // Once its requisition is sent, the item is already being bought and is not raised a second time.
  admin().update("UPDATE medicuria_operations.items SET status='SUBMITTED' WHERE id=?", req);
  var later = c.reorderPreview(actor(keeper, facility, "m22:read"));
  assertTrue(((List<?>) later.get("groups")).isEmpty());
  assertEquals("already_being_bought", ((List<Map<String, Object>>) later.get("skipped")).getFirst().get("reason"));
 }

 /** The Items page, the reorder list and the reports say the same of an expired batch: on the shelf, worth its cost, never available. */
 @Test @SuppressWarnings("unchecked") void anExpiredBatchIsOnHandButNotAvailableAndIsValuedLikeTheReport() {
  ready(); var c = commands(); var s = store(); var jdbc = new JdbcTemplate(ds);
  UUID item = stockItem("EXP-1"); // 5 of batch L1 without an expiry date
  for (var lot : List.of(Map.entry("L2", -3), Map.entry("L3", 40))) {
   admin().update("INSERT INTO medicuria_operations.stock_lots(cell_id,facility_id,item_id,lot_code,expiry_date,recorded_by) VALUES(?,?,?,?,(clock_timestamp() AT TIME ZONE ?)::date+?,?)",
     cell, facility, item, lot.getKey(), TEST_ZONE, lot.getValue(), keeper);
   admin().update("INSERT INTO medicuria_operations.stock_balances(cell_id,facility_id,item_id,lot_code,bin_code,on_hand,reserved,version) VALUES(?,?,?,?,'B1',10,0,1)",
     cell, facility, item, lot.getKey());
  }
  admin().update("INSERT INTO medicuria_operations.stock_item_costs(cell_id,facility_id,item_id,weighted_avg_minor,currency) VALUES(?,?,?,100,'XAF')", cell, facility, item);
  var reader = actor(keeper, facility, "m22:read");
  var row = new StockOfficeService(s, jdbc).itemsOverview(reader, 50).stream().filter(x -> item.toString().equals(x.get("itemId"))).findFirst().orElseThrow();
  assertEquals(25L, ((Number) row.get("onHand")).longValue());
  assertEquals(15L, ((Number) row.get("available")).longValue(), "the expired batch cannot be given out");
  assertEquals(10L, ((Number) row.get("expiredOnHand")).longValue());
  assertEquals("2500", row.get("stockValueMinor")); assertEquals(0L, ((Number) row.get("batchesWithoutCost")).longValue());
  var reads = new StockOfficeReadsService(s, jdbc, new ProcurementService(s, jdbc), List.of(), TEST_ZONE);
  assertEquals(2500L, ((Number) ((List<Map<String, Object>>) reads.report(reader, "stock").get("stockValue")).getFirst().get("valueMinor")).longValue(), "the report says the same");
  // Only what can be given out counts for the reorder: 15 is below 16.
  admin().update("INSERT INTO medicuria_operations.stock_reorder_levels(cell_id,facility_id,item_id,reorder_point,reorder_quantity,max_level,updated_by)"
    + " VALUES(?,?,?,16,20,30,?)", cell, facility, item, keeper);
  assertEquals(1, ((List<?>) c.reorderPreview(reader).get("skipped")).size());
  // The bands of the expiry report follow the hospital's limits.
  assertEquals(List.of("EXPIRED", "DAYS_31_90"), labels(reads.report(reader, "expiry")));
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22','expiry_report_days','[60,120]'::jsonb,?)", cell, facility, keeper);
  var chosen = reads.report(reader, "expiry");
  assertEquals(List.of("EXPIRED", "DAYS_60"), labels(chosen)); assertEquals(List.of(60, 120), chosen.get("bandDays"));
 }
 @SuppressWarnings("unchecked") private static List<Object> labels(Map<String, Object> report) {
  return ((List<Map<String, Object>>) report.get("byExpiry")).stream().map(x -> x.get("label")).toList();
 }

 @Test @SuppressWarnings("unchecked") void createRequisitionForAllSkipsItemsWithoutSupplierOrCostCentre() {
  ready(); var c = commands();
  UUID noSupplier = stockItem("RO-1"), noCentre = stockItem("RO-2");
  for (UUID item : List.of(noSupplier, noCentre))
   admin().update("INSERT INTO medicuria_operations.stock_reorder_levels(cell_id,facility_id,item_id,reorder_point,reorder_quantity,max_level,updated_by)"
     + " VALUES(?,?,?,10,20,30,?)", cell, facility, item, keeper);
  admin().update("INSERT INTO medicuria_operations.stock_item_profiles(cell_id,facility_id,item_id,preferred_supplier_ref,updated_by) VALUES(?,?,?,?,?)",
    cell, facility, noCentre, UUID.randomUUID().toString(), keeper);
  var office = actor(keeper, facility, "m22:read", "m22:reorder", "m21:create");
  var preview = c.reorderPreview(office);
  var skipped = (List<Map<String, Object>>) preview.get("skipped");
  assertEquals(2, skipped.size());
  assertTrue(skipped.stream().anyMatch(x -> "no_preferred_supplier".equals(x.get("reason"))));
  assertTrue(skipped.stream().anyMatch(x -> "no_cost_centre".equals(x.get("reason"))));
  assertEquals("nothing_to_reorder", denied(() -> c.reorderRequisitions(office, new StockOfficeCommandsService.ReorderRequisitionsRequest(UUID.randomUUID()))));
  // Setting the cost centre in the item settings is audited and moves the item to the next missing piece (its price).
  c.setItemCostCentre(office, noCentre, new StockOfficeCommandsService.ItemCostCentreRequest("STORES-GENERAL", UUID.randomUUID()));
  var again = (List<Map<String, Object>>) c.reorderPreview(office).get("skipped");
  assertTrue(again.stream().anyMatch(x -> "no_price".equals(x.get("reason"))));
  assertEquals("capability_denied", denied(() -> c.setItemCostCentre(actor(keeper, facility, "m22:read"), noCentre,
    new StockOfficeCommandsService.ItemCostCentreRequest("X", UUID.randomUUID()))));
 }
}
