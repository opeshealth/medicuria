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
