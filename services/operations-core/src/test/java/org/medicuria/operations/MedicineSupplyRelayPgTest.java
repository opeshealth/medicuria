package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.io.IOException;
import java.time.*;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.OperationWorkflow;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** What a department receives and sends back is told to the pharmacy once (V1951), on real PostgreSQL with the restricted runtime role. Synthetic data only. */
final class MedicineSupplyRelayPgTest {
 private static final JsonMapper JSON = JsonMapper.builder().build();
 private final UUID cell = UUID.randomUUID(), facility = UUID.randomUUID(), nurse = UUID.randomUUID(), officer = UUID.randomUUID();
 private JdbcTemplate jdbc;
 private OperationsStore store;
 private StockRequestService requests;
 private MedicineRequestService medicines;
 private DepartmentStockService stock;
 private final List<JsonNode> said = new ArrayList<>();
 private MedicineSupplyRelay.Answer answer = MedicineSupplyRelay.Answer.DONE;
 private boolean away;
 private Instant now = Instant.now();

 private static JdbcTemplate admin() {
  return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
    System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"), System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));
 }
 private OperationWorkflow.Actor actor(UUID id, String... perms) { return new OperationWorkflow.Actor(id, cell, facility, Set.of(perms)); }
 private void setting(String key, String value) {
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22',?,?::jsonb,?)", cell, facility, key, value, officer);
 }
 private long waiting() {
  return admin().queryForObject("SELECT count(*) FROM medicuria_operations.outbox WHERE facility_id=? AND event_type LIKE 'STOCK_MEDICINE_S%' AND published_at IS NULL", Long.class, facility);
 }
 private MedicineSupplyRelay relay() {
  Clock clock = new Clock() {
   @Override public ZoneId getZone() { return ZoneOffset.UTC; }
   @Override public Clock withZone(ZoneId z) { return this; }
   @Override public Instant instant() { return now; }
  };
  return new MedicineSupplyRelay(store, jdbc, (event, body) -> {
   if (away) throw new IOException("synthetic outage");
   JsonNode n = JSON.readTree(body);
   assertEquals(event.toString(), n.get("eventId").asString());
   said.add(n);
   return answer;
  }, cell, facility, clock);
 }
 private void receive(String unit, int quantity) {
  var head = actor(nurse, "m22:request");
  String no = (String) medicines.create(head, new MedicineRequestService.NewMedicineRequest(unit, "TEST-1", "Synthetic medicine", quantity, "ampoule", UUID.randomUUID())).get("requestNo");
  medicines.decide(actor(officer, "m22:approve"), no, new MedicineRequestService.MedicineDecision("APPROVE", null, 1, UUID.randomUUID()));
  var receipt = new MedicineRequestService.MedicineReceipt(quantity, null, 2, UUID.randomUUID());
  medicines.receive(head, no, receipt);
  medicines.receive(head, no, receipt);
 }

 @BeforeEach void scope() {
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  DataSource ds = new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"), System.getenv("MEDICURIA_OPS_TEST_DB_USER"), System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  jdbc = new JdbcTemplate(ds);
  store = new OperationsStore(jdbc, JSON, new DataSourceTransactionManager(ds), "medicuria_operations_runtime");
  requests = new StockRequestService(store, jdbc);
  medicines = new MedicineRequestService(store, jdbc, requests);
  stock = new DepartmentStockService(store, jdbc, requests);
  for (String unit : List.of("NURSING_WARD", "PHARMACY"))
   requests.assignMember(actor(officer, "m22:configure"), unit, new StockRequestService.MemberRequest(nurse, "HEAD", UUID.randomUUID()));
 }

 @Test void aReceiptAndAReturnAreToldOnceAndWaitWhileThePharmacyIsAway() {
  receive("NURSING_WARD", 10);
  assertEquals(1L, waiting(), "the receipt sent twice is one message");
  var relay = relay();
  away = true;
  assertEquals(0, relay.runOnce()); assertEquals(1L, waiting());
  away = false;
  assertEquals(1, relay.runOnce()); assertEquals(0L, waiting());
  var m = said.getFirst();
  assertEquals(List.of("SUPPLY", "NURSING_WARD", "TEST-1", "ampoule", "10"),
    List.of(m.get("kind").asString(), m.get("unitCode").asString(), m.get("medicineCode").asString(), m.get("unit").asString(), m.get("quantity").asString()));
  assertTrue(m.get("returnTo").isNull());
  assertEquals(0, relay.runOnce()); assertEquals(1, said.size());

  stock.record(actor(nurse, "m22:request"), "NURSING_WARD", new DepartmentStockService.NewMovement("MED:TEST-1", "RETURNED", 4, "Not needed any more", UUID.randomUUID()));
  relay.runOnce();
  assertEquals("RETURN", said.getLast().get("kind").asString()); assertEquals("4", said.getLast().get("quantity").asString());
  assertEquals("QUARANTINE", said.getLast().get("returnTo").asString());
  setting(MedicineSupplyRelay.TO_QUARANTINE, "0");
  stock.record(actor(nurse, "m22:request"), "NURSING_WARD", new DepartmentStockService.NewMovement("MED:TEST-1", "RETURNED", 1, "Not needed any more", UUID.randomUUID()));
  relay.runOnce();
  assertEquals("COUNT", said.getLast().get("returnTo").asString());
  // Used in the department: the pharmacy is not concerned.
  stock.record(actor(nurse, "m22:request"), "NURSING_WARD", new DepartmentStockService.NewMovement("MED:TEST-1", "USED", 1, null, UUID.randomUUID()));
  assertEquals(0L, waiting());
 }

 @Test void aMessageThePharmacyDoesNotTakeStaysAndIsSaidAgainLater() {
  receive("NURSING_WARD", 2);
  var relay = relay();
  answer = MedicineSupplyRelay.Answer.REFUSED;
  assertEquals(0, relay.runOnce()); assertEquals(0, relay.runOnce());
  assertEquals(1, said.size(), "not hammered"); assertEquals(1L, waiting());
  now = now.plus(Duration.ofMinutes(2));
  answer = MedicineSupplyRelay.Answer.DONE;
  assertEquals(1, relay.runOnce()); assertEquals(0L, waiting());
 }

 @Test void thePharmacysOwnReceiptAndAHospitalThatSwitchedItOffTellNothing() {
  receive("PHARMACY", 5);
  assertEquals(0L, waiting(), "its own receipts raise its stock, they never lower it");
  setting(MedicineSupplyRelay.TELL, "0");
  receive("NURSING_WARD", 5);
  assertEquals(0L, waiting());
 }
}
