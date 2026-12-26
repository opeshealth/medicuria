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
 * Reception "Save draft" and "Confirm receipt" on real PostgreSQL with the restricted runtime role (synthetic data only):
 * a DRAFT is edited and submitted only by its author and stays out of the stock office queue; after the store issues it the
 * department confirms receipt (short delivery needs a reason) and the issuer cannot confirm their own issue; V1275 refuses
 * a sideways status move and deleting lines of a submitted request. Every step writes audit + outbox in its transaction.
 */
final class StockRequestDraftReceiptPgTest {
 private final UUID cell = UUID.randomUUID(), facility = UUID.randomUUID();
 private final UUID author = UUID.randomUUID(), colleague = UUID.randomUUID(), officer = UUID.randomUUID(), storeman = UUID.randomUUID();
 private static void ready() { Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST"))); }
 private final DataSource ds = new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
   System.getenv("MEDICURIA_OPS_TEST_DB_USER"), System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private JdbcTemplate admin() {
  return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
    System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"), System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));
 }
 private StockRequestService service() {
  var s = new OperationsStore(new JdbcTemplate(ds), JsonMapper.builder().build(), new DataSourceTransactionManager(ds), "medicuria_operations_runtime");
  return new StockRequestService(s, new JdbcTemplate(ds));
 }
 private OperationWorkflow.Actor actor(UUID id, String... perms) { return new OperationWorkflow.Actor(id, cell, facility, Set.of(perms)); }
 private static String denied(Runnable r) {
  try { r.run(); return "NO_ERROR"; } catch (WorkflowViolation v) { return v.getMessage(); }
 }
 private static String sqlRefused(Runnable r) {
  try { r.run(); return "NO_ERROR"; } catch (RuntimeException e) { return "REFUSED"; }
 }
 private UUID stockItem(String sku) {
  UUID item = UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields)"
    + " VALUES(?,?,?,'M22','STOCK_ITEM','AVAILABLE',1,?,?,?::jsonb)", item, cell, facility, officer, officer,
    "{\"title\":\"synthetic gloves\",\"sku\":\"" + sku + "\",\"unit\":\"box\",\"stockClass\":\"GENERAL_SUPPLIES\"}");
  return item;
 }
 private static Map<String, Object> listedValue(StockRequestService s, OperationWorkflow.Actor a, String no, String scope) {
  return s.listRequests(a, scope, null, null, null, 100).stream().filter(r -> no.equals(r.get("requestNo"))).findFirst().orElseThrow();
 }
 private long version(Map<String, Object> view) { return ((Number) view.get("version")).longValue(); }

 private void approvalOn() {
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22','request_office_approval_required','1'::jsonb,?)", cell, facility, officer);
 }

 /** A hospital that never decided: the request goes straight to picking. One that switched the approval on: it waits, and never for the requester. */
 @Test void aRequestGoesStraightToPickingUnlessTheHospitalChoseTheApproval() {
  ready(); var s = service();
  s.assignMember(actor(officer, "m22:configure"), "RECEPTION", new StockRequestService.MemberRequest(author, "REQUESTER", UUID.randomUUID()));
  UUID gloves = stockItem("DIR-1");
  var me = actor(author, "m22:request", "m22:read", "m22:approve");
  String needed = LocalDate.now().plusDays(3).toString();
  var lines = List.of(new StockRequestService.LineInput(gloves, 2));
  assertEquals("APPROVED", s.createRequest(me, new StockRequestService.CreateRequest("RECEPTION", needed, "ROUTINE", "front desk supplies", lines, true, UUID.randomUUID())).get("status"));
  approvalOn();
  var waits = s.createRequest(me, new StockRequestService.CreateRequest("RECEPTION", needed, "ROUTINE", "front desk supplies", lines, true, UUID.randomUUID()));
  assertEquals("SUBMITTED", waits.get("status"));
  assertEquals("self_approval_denied", denied(() -> s.approveRequest(me, (String) waits.get("requestNo"), new StockRequestService.ApproveRequest(
    List.of(new StockRequestService.ApproveLine(1, 2, null)), null, version(waits), UUID.randomUUID()))));
 }

 @Test void draftIsTheAuthorsUntilSubmittedThenTheDepartmentConfirmsReceipt() {
  ready(); var s = service();
  var configure = actor(officer, "m22:configure");
  // Both reception staff are members of the RECEPTION unit (the unit list is seeded on first use).
  s.assignMember(configure, "RECEPTION", new StockRequestService.MemberRequest(author, "REQUESTER", UUID.randomUUID()));
  s.assignMember(configure, "RECEPTION", new StockRequestService.MemberRequest(colleague, "REQUESTER", UUID.randomUUID()));
  approvalOn(); // this hospital chose the office approval; it is off until a hospital decides
  UUID gloves = stockItem("DRF-1"), masks = stockItem("DRF-2");
  var me = actor(author, "m22:request");
  var other = actor(colleague, "m22:request");
  var office = actor(officer, "m22:read", "m22:approve");
  String needed = LocalDate.now().plusDays(3).toString();

  // Save draft: a DRAFT, invisible to the stock office queue and its detail read.
  var draftCmd = UUID.randomUUID();
  var draft = s.createRequest(me, new StockRequestService.CreateRequest("RECEPTION", needed, "ROUTINE", "front desk supplies",
    List.of(new StockRequestService.LineInput(gloves, 2)), false, draftCmd));
  String no = (String) draft.get("requestNo");
  assertEquals("DRAFT", draft.get("status"));
  // A retry after a lost reply makes no second request.
  assertEquals(no, s.createRequest(me, new StockRequestService.CreateRequest("RECEPTION", needed, "ROUTINE", "front desk supplies",
    List.of(new StockRequestService.LineInput(gloves, 2)), false, draftCmd)).get("requestNo"));
  assertTrue(s.listRequests(office, "queue", null, null, null, 100).stream().noneMatch(r -> no.equals(r.get("requestNo"))));
  assertEquals("not_found", denied(() -> s.getRequest(office, no)));
  assertTrue(s.listRequests(other, "mine", null, null, null, 100).stream().anyMatch(r -> no.equals(r.get("requestNo"))));

  // Only the author edits or submits the draft.
  long v = version(draft);
  assertEquals("not_draft_author", denied(() -> s.saveDraft(other, no, new StockRequestService.DraftRequest(needed, "URGENT", "front desk supplies",
    List.of(new StockRequestService.LineInput(masks, 1)), v, UUID.randomUUID()))));
  assertEquals("not_draft_author", denied(() -> s.submitRequest(other, no, new StockRequestService.VersionedCommand(v, UUID.randomUUID()))));
  var edited = s.saveDraft(me, no, new StockRequestService.DraftRequest(needed, "URGENT", "front desk supplies",
    List.of(new StockRequestService.LineInput(gloves, 3), new StockRequestService.LineInput(masks, 1)), v, UUID.randomUUID()));
  assertEquals("DRAFT", edited.get("status"));
  var submitted = s.submitRequest(me, no, new StockRequestService.VersionedCommand(version(edited), UUID.randomUUID()));
  assertEquals("SUBMITTED", submitted.get("status")); // office approval switched on, head approval off
  // The list names the first line, counts the others, and finds a request by any of its items (name or code).
  var listed = s.listRequests(other, "mine", null, null, "DRF-2", 100);
  assertEquals(List.of(no), listed.stream().map(r -> r.get("requestNo")).toList());
  assertEquals("synthetic gloves", listed.getFirst().get("firstTitle"));
  assertEquals(2L, ((Number) listed.getFirst().get("lineCount")).longValue());
  assertEquals(1, s.listRequests(other, "mine", null, null, "GLOVES", 100).size());
  assertTrue(s.listRequests(other, "mine", null, null, "no such item", 100).isEmpty());
  assertTrue(s.listRequests(office, "queue", null, null, null, 100).stream().anyMatch(r -> no.equals(r.get("requestNo"))));
  assertEquals("invalid_transition", denied(() -> s.saveDraft(me, no, new StockRequestService.DraftRequest(needed, "ROUTINE", "front desk supplies",
    List.of(new StockRequestService.LineInput(gloves, 1)), version(submitted), UUID.randomUUID()))));

  // V1275: lines of a submitted request are never deleted; a sideways status move is refused by PostgreSQL.
  UUID requestId = UUID.fromString((String) submitted.get("requestId"));
  assertEquals("REFUSED", sqlRefused(() -> admin().update("DELETE FROM medicuria_operations.stock_request_lines WHERE request_id=?", requestId)));
  assertEquals("REFUSED", sqlRefused(() -> admin().update("UPDATE medicuria_operations.stock_requests SET status='RECEIVED',"
    + "received_by=?,received_at=now(),issued_by=? WHERE request_id=?", author, storeman, requestId)));

  // Office approves; the store picks and issues (set here by SQL along the allowed path APPROVED -> PICKED -> ISSUED).
  var approved = s.approveRequest(office, no, new StockRequestService.ApproveRequest(List.of(
    new StockRequestService.ApproveLine(1, 3, null), new StockRequestService.ApproveLine(2, 1, null)), null, version(submitted), UUID.randomUUID()));
  assertEquals("APPROVED", approved.get("status"));
  admin().update("UPDATE medicuria_operations.stock_requests SET status='PICKED',picked_by=?,picked_at=now(),version=version+1 WHERE request_id=?",
    storeman, requestId);
  admin().update("UPDATE medicuria_operations.stock_request_lines SET quantity_picked=quantity_approved,quantity_issued=quantity_approved WHERE request_id=?",
    requestId);
  admin().update("UPDATE medicuria_operations.stock_requests SET status='ISSUED',issued_by=?,issued_at=now(),issue_ref='ISS-T1',version=version+1"
    + " WHERE request_id=?", author, requestId);
  long issuedVersion = version(s.getRequest(me, no));

  // The value of the issue note: empty while the cost of one batch is unknown, never a part of it; a department is not shown it.
  for (Object[] p : new Object[][]{{1, gloves, 3L}, {2, masks, 1L}}) {
   admin().update("INSERT INTO medicuria_operations.stock_lots(cell_id,facility_id,item_id,lot_code,recorded_by) VALUES(?,?,?,'L1',?)", cell, facility, p[1], officer);
   admin().update("INSERT INTO medicuria_operations.stock_request_picks(pick_id,cell_id,facility_id,request_id,line_no,lot_code,bin_code,quantity,state,pick_ref,issue_ref,picked_by,command_id)"
     + " VALUES(?,?,?,?,?,'L1','B1',?,'ISSUED','PCK-T1','ISS-T1',?,?)", UUID.randomUUID(), cell, facility, requestId, p[0], p[2], storeman, UUID.randomUUID());
  }
  admin().update("UPDATE medicuria_operations.stock_lots SET unit_cost_minor=200,currency='XAF' WHERE item_id=?", gloves);
  assertNull(listedValue(s, office, no, "queue").get("issuedValueMinor"));
  admin().update("UPDATE medicuria_operations.stock_lots SET unit_cost_minor=50,currency='XAF' WHERE item_id=?", masks);
  assertEquals(650L, ((Number) listedValue(s, office, no, "queue").get("issuedValueMinor")).longValue());
  assertEquals("XAF", listedValue(s, office, no, "queue").get("currency"));
  assertNull(listedValue(s, me, no, "mine").get("issuedValueMinor"));

  // The issuer cannot confirm their own issue (stamped setting, default on).
  assertEquals("receipt_by_issuer_denied", denied(() -> s.confirmReceipt(me, no, new StockRequestService.ReceiptRequest(
    List.of(new StockRequestService.ReceiptLine(1, 3), new StockRequestService.ReceiptLine(2, 1)), null, issuedVersion, UUID.randomUUID()))));
  // Short delivery needs a discrepancy note.
  assertEquals("short_reason_required", denied(() -> s.confirmReceipt(other, no, new StockRequestService.ReceiptRequest(
    List.of(new StockRequestService.ReceiptLine(1, 2), new StockRequestService.ReceiptLine(2, 1)), null, issuedVersion, UUID.randomUUID()))));
  var receiptCmd = UUID.randomUUID();
  var receipt = new StockRequestService.ReceiptRequest(List.of(new StockRequestService.ReceiptLine(1, 2), new StockRequestService.ReceiptLine(2, 1)),
    "one box torn in transit", issuedVersion, receiptCmd);
  var received = s.confirmReceipt(other, no, receipt);
  assertEquals("RECEIVED", received.get("status"));
  assertEquals("RECEIVED", s.confirmReceipt(other, no, receipt).get("status")); // replay: no second receipt
  assertEquals(1L, admin().queryForObject("SELECT count(*) FROM medicuria_operations.stock_request_events WHERE request_id=? AND action='RECEIVED'",
    Long.class, requestId));
  assertEquals(2L, admin().queryForObject("SELECT quantity_received FROM medicuria_operations.stock_request_lines WHERE request_id=? AND line_no=1",
    Long.class, requestId));
  assertTrue(admin().queryForObject("SELECT count(*) FROM medicuria_operations.outbox WHERE cell_id=? AND facility_id=? AND event_type='STOCK_REQUEST_RECEIVED'",
    Long.class, cell, facility) >= 1);
  // RECEIVED is final in the database too.
  assertEquals("REFUSED", sqlRefused(() -> admin().update("UPDATE medicuria_operations.stock_requests SET short_reason='changed' WHERE request_id=?", requestId)));
 }
 /** Facility setting M22 reception_stock_unit: shipped default, administrator change (audited history), V1276 refuses an unknown unit. */
 @Test void receptionStockUnitIsAFacilitySettingAdministratorsChange() {
  ready(); var s = service();
  var configure = actor(officer, "m22:configure");
  s.assignMember(configure, "RECEPTION", new StockRequestService.MemberRequest(author, "REQUESTER", UUID.randomUUID())); // seeds the units
  var me = actor(author, "m22:request");
  assertEquals("RECEPTION", s.receptionUnit(me).get("unitCode"));
  assertEquals("capability_denied", denied(() -> s.receptionUnit(actor(colleague, "m22:read")))); // reception read needs m22:request (Actor.require refuses with capability_denied)
  var st = new OperationsStore(new JdbcTemplate(ds), JsonMapper.builder().build(), new DataSourceTransactionManager(ds), "medicuria_operations_runtime");
  var settings = new FacilitySettings(st, new JdbcTemplate(ds), JsonMapper.builder().build(), 15);
  settings.change(configure, "M22", "reception_stock_unit", new FacilitySettings.Change(
    List.of(Map.of("code", "CASHIER", "en", "Cashier", "fr", "Caisse")), 0L, "front desk shares the cashier unit", UUID.randomUUID()));
  assertEquals("CASHIER", s.receptionUnit(me).get("unitCode"));
  assertEquals(1L, admin().queryForObject("SELECT count(*) FROM medicuria_operations.facility_setting_history WHERE cell_id=? AND facility_id=?"
    + " AND module_id='M22' AND setting_key='reception_stock_unit'", Long.class, cell, facility));
  assertEquals("REFUSED", sqlRefused(() -> admin().update("UPDATE medicuria_operations.facility_settings SET value=?::jsonb WHERE cell_id=? AND facility_id=?"
    + " AND module_id='M22' AND setting_key='reception_stock_unit'", "[{\"code\":\"NO_SUCH_UNIT\",\"en\":\"x\",\"fr\":\"x\"}]", cell, facility)));
 }

 /** Reception certification: another facility neither sees nor changes this facility's stock requests, and does not read its reception unit. */
 @Test void anotherFacilityCannotSeeOrChangeStockRequestsOrReadTheReceptionUnit() {
  ready(); var s = service();
  var configure = actor(officer, "m22:configure");
  s.assignMember(configure, "RECEPTION", new StockRequestService.MemberRequest(author, "REQUESTER", UUID.randomUUID()));
  UUID gloves = stockItem("XFAC-1");
  var me = actor(author, "m22:request");
  String needed = LocalDate.now().plusDays(3).toString();
  var draft = s.createRequest(me, new StockRequestService.CreateRequest("RECEPTION", needed, "ROUTINE", "front desk supplies",
    List.of(new StockRequestService.LineInput(gloves, 1)), false, UUID.randomUUID()));
  String no = (String) draft.get("requestNo");
  var st = new OperationsStore(new JdbcTemplate(ds), JsonMapper.builder().build(), new DataSourceTransactionManager(ds), "medicuria_operations_runtime");
  new FacilitySettings(st, new JdbcTemplate(ds), JsonMapper.builder().build(), 15).change(configure, "M22", "reception_stock_unit", new FacilitySettings.Change(
    List.of(Map.of("code", "CASHIER", "en", "Cashier", "fr", "Caisse")), 0L, "front desk shares the cashier unit", UUID.randomUUID()));
  // The same person signed in at another facility of the same cell.
  var elsewhere = new OperationWorkflow.Actor(author, cell, UUID.randomUUID(), Set.of("m22:request", "m22:read", "m22:approve"));
  assertTrue(s.listRequests(elsewhere, "mine", null, null, null, 100).stream().noneMatch(r -> no.equals(r.get("requestNo"))), "no request in another facility's list");
  assertEquals("not_found", denied(() -> s.getRequest(elsewhere, no)));
  assertNotEquals("NO_ERROR", denied(() -> s.saveDraft(elsewhere, no, new StockRequestService.DraftRequest(needed, "URGENT", "changed elsewhere",
    List.of(new StockRequestService.LineInput(gloves, 9)), version(draft), UUID.randomUUID()))));
  assertEquals(0L, admin().queryForObject("SELECT count(*) FROM medicuria_operations.stock_requests WHERE request_no=? AND reason='changed elsewhere'", Long.class, no));
  String unit;
  try { unit = String.valueOf(s.receptionUnit(elsewhere).get("unitCode")); } catch (RuntimeException e) { unit = "REFUSED"; }
  assertNotEquals("CASHIER", unit, "another facility does not read this facility's reception unit setting");
 }
}
