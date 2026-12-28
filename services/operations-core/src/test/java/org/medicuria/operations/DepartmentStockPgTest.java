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

/** The stock a department holds and its book on real PostgreSQL with the restricted runtime role (synthetic data only), V1850. */
final class DepartmentStockPgTest {
 private final UUID cell = UUID.randomUUID(), facility = UUID.randomUUID(), nurse = UUID.randomUUID(), officer = UUID.randomUUID(), stranger = UUID.randomUUID();
 private static JdbcTemplate admin() {
  return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
    System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"), System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));
 }
 private OperationWorkflow.Actor actor(UUID id, String... perms) { return new OperationWorkflow.Actor(id, cell, facility, Set.of(perms)); }
 private static String refusal(org.junit.jupiter.api.function.Executable e) { return assertThrows(WorkflowViolation.class, e).getMessage(); }
 private static DepartmentStockService.NewMovement line(String key, String kind, long quantity, String note) {
  return new DepartmentStockService.NewMovement(key, kind, quantity, note, UUID.randomUUID());
 }

 /** A delivery the department confirms enters its stock; a use lowers it once, however often the request is sent; nothing is taken that is not there; the book is never changed. */
 @Test @SuppressWarnings("unchecked") void aDeliveryEntersTheStockOfTheDepartmentAndEveryLineStandsInItsBook() {
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  DataSource ds = new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"), System.getenv("MEDICURIA_OPS_TEST_DB_USER"), System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  var jdbc = new JdbcTemplate(ds);
  var store = new OperationsStore(jdbc, JsonMapper.builder().build(), new DataSourceTransactionManager(ds), "medicuria_operations_runtime");
  var requests = new StockRequestService(store, jdbc);
  var medicines = new MedicineRequestService(store, jdbc, requests);
  var s = new DepartmentStockService(store, jdbc, requests);
  requests.assignMember(actor(officer, "m22:configure"), "NURSING_WARD", new StockRequestService.MemberRequest(nurse, "HEAD", UUID.randomUUID()));
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22','medicine_request_units',?::jsonb,?)", cell, facility,
    "[{\"code\":\"NURSING_WARD\",\"en\":\"Nursing ward\",\"fr\":\"Service infirmier\"}]", officer);
  var head = actor(nurse, "m22:request");
  var asked = medicines.create(head, new MedicineRequestService.NewMedicineRequest("NURSING_WARD", "TEST-1", "Synthetic medicine", 10, "ampoule", UUID.randomUUID()));
  String no = (String) asked.get("requestNo");
  medicines.decide(actor(officer, "m22:approve"), no, new MedicineRequestService.MedicineDecision("APPROVE", null, 1, UUID.randomUUID()));
  assertEquals(List.of(), (List<Object>) s.stock(head, "NURSING_WARD").get("items"), "nothing is held before the department confirms the delivery");
  medicines.receive(head, no, new MedicineRequestService.MedicineReceipt(10, null, 2, UUID.randomUUID()));

  var held = ((List<Map<String, Object>>) s.stock(head, "NURSING_WARD").get("items")).getFirst();
  assertEquals("MED:TEST-1", held.get("itemKey")); assertEquals(10L, ((Number) held.get("quantity")).longValue()); assertEquals(false, held.get("low"));
  var used = line("MED:TEST-1", "USED", 3, null);
  var first = s.record(head, "NURSING_WARD", used);
  assertEquals(-3L, ((Number) first.get("quantity")).longValue()); assertEquals(7L, ((Number) first.get("balanceAfter")).longValue());
  assertEquals(first.get("movementId"), s.record(head, "NURSING_WARD", used).get("movementId"), "a repeated request adds no line");
  assertEquals("idempotency_collision", refusal(() -> s.record(head, "NURSING_WARD", new DepartmentStockService.NewMovement("MED:TEST-1", "USED", 4, null, used.commandId()))));
  assertEquals("insufficient_department_stock", refusal(() -> s.record(head, "NURSING_WARD", line("MED:TEST-1", "USED", 8, null))));
  assertEquals("short_reason_required", refusal(() -> s.record(head, "NURSING_WARD", line("MED:TEST-1", "EXPIRED", 1, null))));
  assertEquals("short_reason_required", refusal(() -> s.record(head, "NURSING_WARD", line("MED:TEST-1", "ADJUSTED", 5, " "))));
  assertEquals("not_found", refusal(() -> s.record(head, "NURSING_WARD", line("MED:NEVER-RECEIVED", "USED", 1, null))));
  assertEquals("invalid_stock_request", refusal(() -> s.record(head, "NURSING_WARD", line("MED:TEST-1", "RECEIVED", 1, null))), "a delivery is never written by hand");
  assertEquals(5L, ((Number) s.record(head, "NURSING_WARD", line("MED:TEST-1", "ADJUSTED", 5, "Two ampoules found broken at the count")).get("balanceAfter")).longValue());

  var book = s.history(head, "NURSING_WARD", null, 50, 0);
  assertEquals(List.of("ADJUSTED", "USED", "RECEIVED"), book.stream().map(m -> (String) m.get("kind")).toList());
  assertEquals(no, book.getLast().get("reference")); assertEquals(nurse.toString(), book.getFirst().get("actorId"));
  assertEquals(2, s.history(head, "NURSING_WARD", "MED:TEST-1", 2, 0).size());
  // Another department's staff read and write nothing here; the stock office reads.
  assertEquals("not_unit_member", refusal(() -> s.stock(actor(stranger, "m22:request"), "NURSING_WARD")));
  assertEquals("not_unit_member", refusal(() -> s.record(actor(stranger, "m22:request", "m22:read"), "NURSING_WARD", line("MED:TEST-1", "USED", 1, null))));
  assertEquals(1, ((List<Object>) s.stock(actor(stranger, "m22:request", "m22:read"), "NURSING_WARD").get("items")).size());
  // Each line the department wrote is in the audit once.
  assertEquals(2L, admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE cell_id=? AND facility_id=? AND actor_id=? AND action IN('DEPARTMENT_STOCK_USED','DEPARTMENT_STOCK_ADJUSTED')",
    Long.class, cell, facility, nurse));
  // The database keeps the book whatever a writer tries.
  assertThrows(RuntimeException.class, () -> admin().update("UPDATE medicuria_operations.department_stock_movements SET quantity=-1 WHERE cell_id=? AND facility_id=?", cell, facility));
  assertThrows(RuntimeException.class, () -> admin().update("DELETE FROM medicuria_operations.department_stock_movements WHERE cell_id=? AND facility_id=?", cell, facility));
 }

 @SuppressWarnings("unchecked") private static Map<String, Object> article(DepartmentStockService s, OperationWorkflow.Actor a, String key) {
  return ((List<Map<String, Object>>) s.stock(a, "MED_A").get("items")).stream().filter(i -> key.equals(i.get("itemKey"))).findFirst().orElseThrow();
 }
 private static DepartmentStockService.DoseUse dose(UUID id, int seq, String kind, UUID nurse, String code, String name, String value, String unit) {
  return new DepartmentStockService.DoseUse(id, seq, kind, UUID.randomUUID(), "TEST-0000001", nurse, "MED-A", "Medical ward A", code, name,
    value == null ? null : new java.math.BigDecimal(value), unit);
 }
 /** V1851: a dose given lowers the stock of the ward's department once, is never refused, and its correction writes the opposite line once. */
 @Test @SuppressWarnings("unchecked") void aDoseGivenLowersTheStockOfTheDepartmentOfTheWardOnce() {
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  DataSource ds = new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"), System.getenv("MEDICURIA_OPS_TEST_DB_USER"), System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  var jdbc = new JdbcTemplate(ds);
  var store = new OperationsStore(jdbc, JsonMapper.builder().build(), new DataSourceTransactionManager(ds), "medicuria_operations_runtime");
  var requests = new StockRequestService(store, jdbc);
  var medicines = new MedicineRequestService(store, jdbc, requests);
  var s = new DepartmentStockService(store, jdbc, requests);
  // A dose of a ward that has no department yet: the ward gets one with its own code and name, and the head is then named for it.
  assertEquals("WRITTEN", s.dose(cell, facility, dose(UUID.randomUUID(), 0, "GIVEN", UUID.randomUUID(), "FIRST-0", "First medicine", "1", "tablet")));
  requests.assignMember(actor(officer, "m22:configure"), "MED_A", new StockRequestService.MemberRequest(nurse, "HEAD", UUID.randomUUID()));
  var head = actor(nurse, "m22:request");
  // Every department may ask for medicines as shipped; the medicine is named by its formulary code.
  String no = (String) medicines.create(head, new MedicineRequestService.NewMedicineRequest("MED_A", "ABC-1", "Synthetic medicine 500 mg", 4, "tablet", UUID.randomUUID())).get("requestNo");
  medicines.decide(actor(officer, "m22:approve"), no, new MedicineRequestService.MedicineDecision("APPROVE", null, 1, UUID.randomUUID()));
  medicines.receive(head, no, new MedicineRequestService.MedicineReceipt(4, null, 2, UUID.randomUUID()));

  UUID first = UUID.randomUUID(), giver = UUID.randomUUID();
  assertEquals("WRITTEN", s.dose(cell, facility, dose(first, 0, "GIVEN", giver, "abc-1", "Another spelling", "500", "mg")));
  assertEquals("DUPLICATE", s.dose(cell, facility, dose(first, 0, "GIVEN", giver, "abc-1", "Another spelling", "500", "mg")), "a dose read twice adds nothing");
  var line = s.history(head, "MED_A", "MED:ABC-1", 10, 0).getFirst();
  assertEquals("USED", line.get("kind")); assertEquals(-1L, ((Number) line.get("quantity")).longValue()); assertEquals(3L, ((Number) line.get("balanceAfter")).longValue());
  assertEquals(first.toString(), line.get("doseId")); assertEquals("TEST-0000001", line.get("patientLabel")); assertEquals(giver.toString(), line.get("actorId"));
  // The head says one tablet holds 500 mg: a dose of 1000 mg takes two. Nobody else sets it.
  assertEquals("not_unit_member", refusal(() -> s.articleSettings(actor(stranger, "m22:request"), "MED_A", new DepartmentStockService.ArticleSettings("MED:ABC-1", 2L, "mg", new java.math.BigDecimal("500")))));
  s.articleSettings(head, "MED_A", new DepartmentStockService.ArticleSettings("MED:ABC-1", 2L, "mg", new java.math.BigDecimal("500")));
  UUID second = UUID.randomUUID();
  s.dose(cell, facility, dose(second, 0, "GIVEN", giver, null, "synthetic  MEDICINE 500mg".replace("500mg", "500 mg"), "1000", "mg"));
  var held = article(s, head, "MED:ABC-1");
  assertEquals(1L, ((Number) held.get("quantity")).longValue(), "matched by its name read plainly, two tablets taken");
  assertEquals(true, held.get("low")); assertEquals(false, held.get("toCount")); assertEquals(true, s.stock(head, "MED_A").get("head"));
  // More than the book holds: never refused, the quantity goes below zero and the article is to count.
  UUID third = UUID.randomUUID();
  assertEquals("WRITTEN", s.dose(cell, facility, dose(third, 0, "GIVEN", giver, "ABC-1", "Synthetic medicine 500 mg", "1500", "mg")));
  held = article(s, head, "MED:ABC-1");
  assertEquals(-2L, ((Number) held.get("quantity")).longValue()); assertEquals(true, held.get("toCount"));
  // Entered in error: the opposite line, once. An amendment to 500 mg gives two of the three tablets back.
  assertEquals("WRITTEN", s.dose(cell, facility, dose(second, 1, "ENTERED_IN_ERROR", giver, null, null, null, null)));
  assertEquals("DUPLICATE", s.dose(cell, facility, dose(second, 1, "ENTERED_IN_ERROR", giver, null, null, null, null)));
  assertEquals("WRITTEN", s.dose(cell, facility, dose(third, 1, "AMEND", giver, null, null, "500", "mg")));
  assertEquals("NOT_OURS", s.dose(cell, facility, dose(UUID.randomUUID(), 1, "ENTERED_IN_ERROR", giver, null, null, null, null)));
  held = article(s, head, "MED:ABC-1");
  assertEquals(2L, ((Number) held.get("quantity")).longValue()); assertEquals(true, held.get("toCount"), "to count until somebody counts");
  s.record(head, "MED_A", line("MED:ABC-1", "ADJUSTED", 2, "Counted after the round"));
  assertEquals(false, article(s, head, "MED:ABC-1").get("toCount"));
  // A medicine the department never received: a new article under its code, so nothing is lost. A dose without a ward goes to its own unit.
  s.dose(cell, facility, dose(UUID.randomUUID(), 0, "GIVEN", giver, "NEW-9", "Unmatched medicine", "1", "tablet"));
  assertEquals(3, ((List<Object>) s.stock(head, "MED_A").get("items")).size());
  assertEquals(true, article(s, head, "MED:FIRST-0").get("toCount"), "a medicine given before any was received: below zero and to count");
  s.dose(cell, facility, new DepartmentStockService.DoseUse(UUID.randomUUID(), 0, "GIVEN", UUID.randomUUID(), null, giver, null, null, "NEW-9", "Unmatched medicine", null, null));
  assertEquals(1, ((List<Object>) s.stock(actor(officer, "m22:request", "m22:read"), "WARD_NOT_KNOWN").get("items")).size());
  // Setting 0: the book stops at zero and the line says what was missing.
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22','department_stock_dose_below_zero','0'::jsonb,?)", cell, facility, officer);
  s.dose(cell, facility, dose(UUID.randomUUID(), 0, "GIVEN", giver, "ABC-1", "Synthetic medicine 500 mg", "2000", "mg"));
  var shortLine = s.history(head, "MED_A", "MED:ABC-1", 1, 0).getFirst();
  assertEquals(-2L, ((Number) shortLine.get("quantity")).longValue()); assertEquals(2L, ((Number) shortLine.get("shortBy")).longValue()); assertEquals(0L, ((Number) shortLine.get("balanceAfter")).longValue());
  // The administrator names the department of a ward whose name says nothing.
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22','ward_stock_units','\"W-9=NURSING_WARD\"'::jsonb,?)", cell, facility, officer);
  s.dose(cell, facility, new DepartmentStockService.DoseUse(UUID.randomUUID(), 0, "GIVEN", UUID.randomUUID(), null, giver, "W-9", "Ninth ward", "NEW-9", "Unmatched medicine", null, null));
  assertEquals(1, ((List<Object>) s.stock(actor(officer, "m22:request", "m22:read"), "NURSING_WARD").get("items")).size());
  assertEquals(Map.of("A-1", "UNIT_ONE", "B", "UNIT_TWO"), DepartmentStockService.wardUnits("A-1=UNIT_ONE,B=UNIT_TWO"));
  assertEquals(Map.of(), DepartmentStockService.wardUnits("not a pair"));
  assertEquals(3, DepartmentStockService.unitsOf(new java.math.BigDecimal("1001"), "MG", new java.math.BigDecimal("500"), "mg"));
  assertEquals(1, DepartmentStockService.unitsOf(new java.math.BigDecimal("10"), "ml", new java.math.BigDecimal("500"), "mg"));
 }
}
