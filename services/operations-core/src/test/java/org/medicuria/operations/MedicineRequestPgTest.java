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

/** The pharmacy's request to the stores on real PostgreSQL with the restricted runtime role (synthetic data only): who may answer it (V1289, V1663). */
final class MedicineRequestPgTest {
 private final UUID cell = UUID.randomUUID(), facility = UUID.randomUUID(), pharmacist = UUID.randomUUID(), officer = UUID.randomUUID();
 private static JdbcTemplate admin() {
  return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
    System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"), System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));
 }
 private OperationWorkflow.Actor actor(UUID id, String... perms) { return new OperationWorkflow.Actor(id, cell, facility, Set.of(perms)); }
 private static MedicineRequestService.MedicineDecision approve() { return new MedicineRequestService.MedicineDecision("APPROVE", null, 1, UUID.randomUUID()); }

 /** Setting medicine_request_needs_second_person: 1 until the hospital chooses; at 0 one person asks and answers, and the audit says so. */
 @Test void onePersonMayAnswerTheOwnRequestOnlyWhenTheHospitalAllowsIt() {
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  DataSource ds = new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"), System.getenv("MEDICURIA_OPS_TEST_DB_USER"), System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  var jdbc = new JdbcTemplate(ds);
  var store = new OperationsStore(jdbc, JsonMapper.builder().build(), new DataSourceTransactionManager(ds), "medicuria_operations_runtime");
  var requests = new StockRequestService(store, jdbc);
  var s = new MedicineRequestService(store, jdbc, requests);
  requests.assignMember(actor(officer, "m22:configure"), "PHARMACY", new StockRequestService.MemberRequest(pharmacist, "REQUESTER", UUID.randomUUID()));
  var me = actor(pharmacist, "m22:request", "m22:approve", "m22:read");
  String first = (String) s.create(me, new MedicineRequestService.NewMedicineRequest("PHARMACY", "TEST-1", "Synthetic medicine", 10, "box", UUID.randomUUID())).get("requestNo");
  assertEquals("self_approval_denied", assertThrows(WorkflowViolation.class, () -> s.decide(me, first, approve())).getMessage());
  // The database refuses it too while the setting is 1, whatever stamp the writer sends.
  assertThrows(RuntimeException.class, () -> admin().update("UPDATE medicuria_operations.stock_request_medicines SET status='APPROVED',decided_by=requested_by,decided_at=now(),"
    + "single_person_allowed=true,version=version+1 WHERE cell_id=? AND facility_id=? AND request_no=?", cell, facility, first));
  // The choice of another facility changes nothing here.
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22','medicine_request_needs_second_person','0'::jsonb,?)", cell, UUID.randomUUID(), officer);
  assertEquals("self_approval_denied", assertThrows(WorkflowViolation.class, () -> s.decide(me, first, approve())).getMessage());
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22','medicine_request_needs_second_person','0'::jsonb,?)", cell, facility, officer);
  var command = approve();
  assertEquals("APPROVED", s.decide(me, first, command).get("status"));
  assertEquals("APPROVED", s.decide(me, first, command).get("status"));
  assertEquals(1L, admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE cell_id=? AND facility_id=? AND actor_id=? "
    + "AND action='STOCK_MEDICINE_REQUEST_DECIDED_WITHOUT_SECOND_PERSON'", Long.class, cell, facility, pharmacist));
 }

 /** Setting every_department_requests_medicines (1 as shipped): every department may ask. At 0 the list medicine_request_units decides: the person's
  *  units say which of them may ask, and a unit the hospital adds may ask at once. */
 @Test void theUnitsTheHospitalNamesMayAsk() {
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  DataSource ds = new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"), System.getenv("MEDICURIA_OPS_TEST_DB_USER"), System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  var jdbc = new JdbcTemplate(ds);
  var store = new OperationsStore(jdbc, JsonMapper.builder().build(), new DataSourceTransactionManager(ds), "medicuria_operations_runtime");
  var requests = new StockRequestService(store, jdbc); var s = new MedicineRequestService(store, jdbc, requests);
  for (String unit : List.of("PHARMACY", "NURSING_WARD"))
   requests.assignMember(actor(officer, "m22:configure"), unit, new StockRequestService.MemberRequest(pharmacist, "REQUESTER", UUID.randomUUID()));
  var me = actor(pharmacist, "m22:request");
  var ward = new MedicineRequestService.NewMedicineRequest("NURSING_WARD", null, "Synthetic medicine", 2, null, UUID.randomUUID());
  assertEquals(Map.of("PHARMACY", true, "NURSING_WARD", true), mayAsk(requests, me));
  assertEquals("WAITING", s.create(me, new MedicineRequestService.NewMedicineRequest("NURSING_WARD", null, "Synthetic medicine", 1, null, UUID.randomUUID())).get("status"));
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22','every_department_requests_medicines','0'::jsonb,?)", cell, facility, officer);
  assertEquals(Map.of("PHARMACY", true, "NURSING_WARD", false), mayAsk(requests, me));
  assertEquals("m22_medication_item_refused", assertThrows(WorkflowViolation.class, () -> s.create(me, ward)).getMessage());
  // PostgreSQL refuses it too, whoever writes the row.
  assertThrows(RuntimeException.class, () -> admin().update("INSERT INTO medicuria_operations.stock_request_medicines(supply_id,cell_id,facility_id,request_no,unit_code,medicine_name,quantity,status,requested_by) "
    + "VALUES(gen_random_uuid(),?,?,'SR-900','NURSING_WARD','Synthetic medicine',1,'WAITING',?)", cell, facility, pharmacist));
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22','medicine_request_units',?::jsonb,?)", cell, facility,
    "[{\"code\":\"NURSING_WARD\",\"en\":\"Nursing ward\",\"fr\":\"Service infirmier\"}]", officer);
  assertEquals(Map.of("PHARMACY", false, "NURSING_WARD", true), mayAsk(requests, me));
  assertEquals("WAITING", s.create(me, ward).get("status"));
  frenchName(requests, me);
 }
 /** Call inside the fixture of a test above: the unit follows the French name of its department until the hospital names the unit itself. */
 private static void frenchName(StockRequestService requests, OperationWorkflow.Actor a) {
  var before = List.of(new StockRequestService.Department("XRAY", "X-ray room", false));
  var after = List.of(new StockRequestService.Department("XRAY", "X-ray room", "Salle de radio", false));
  assertEquals("X-ray room", unit(requests.requestUnits(a, before), "XRAY").get("fr"));
  assertEquals("Salle de radio", unit(requests.requestUnits(a, after), "XRAY").get("fr"));
  assertEquals("Salle de radio", unit(requests.requestUnits(a, before), "XRAY").get("fr"));
 }
 private static Map<String, Object> unit(List<Map<String, Object>> units, String code) {
  return units.stream().filter(u -> code.equals(u.get("unitCode"))).findFirst().orElseThrow();
 }
 private static Map<Object, Object> mayAsk(StockRequestService requests, OperationWorkflow.Actor a) {
  var out = new HashMap<Object, Object>();
  for (var u : requests.requestUnits(a)) out.put(u.get("unitCode"), u.get("mayRequestMedicines"));
  return out;
 }
}
