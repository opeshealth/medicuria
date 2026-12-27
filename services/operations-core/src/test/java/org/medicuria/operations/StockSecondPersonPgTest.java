package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.time.LocalDate;
import java.util.*;
import java.util.function.Supplier;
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
 * V1720 to V1729 on real PostgreSQL with the restricted runtime role: a store with one keeper finishes its work once the hospital chooses
 * "one person is enough". Without the choice every step is refused as before. Synthetic data only.
 */
final class StockSecondPersonPgTest {
 private final UUID cell = UUID.randomUUID(), facility = UUID.randomUUID(), keeper = UUID.randomUUID(), other = UUID.randomUUID();
 private static void ready() { Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST"))); }
 private final DataSource ds = new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
   System.getenv("MEDICURIA_OPS_TEST_DB_USER"), System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private final JdbcTemplate jdbc = new JdbcTemplate(ds);
 private JdbcTemplate admin() {
  return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
    System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"), System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));
 }
 private final OperationsStore store = new OperationsStore(jdbc, JsonMapper.builder().build(), new DataSourceTransactionManager(ds), "medicuria_operations_runtime");
 private final StockOfficeService office = new StockOfficeService(store, jdbc);
 private OperationWorkflow.Actor me(String... grants) { return new OperationWorkflow.Actor(keeper, cell, facility, Set.of(grants)); }
 private OperationWorkflow.Actor keeper() { return me("m22:read", "m22:create", "m22:count", "m22:adjust", "m22:receive", "m22:issue"); }
 private UUID stocked(String lot, long onHand) {
  UUID item = UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields)"
    + " VALUES(?,?,?,'M22','STOCK_ITEM','AVAILABLE',1,?,?,?::jsonb)", item, cell, facility, other, other,
    "{\"title\":\"synthetic " + lot + "\",\"sku\":\"" + lot + "\",\"unit\":\"box\",\"stockClass\":\"GENERAL_SUPPLIES\"}");
  admin().update("INSERT INTO medicuria_operations.stock_balances(cell_id,facility_id,item_id,lot_code,bin_code,on_hand,reserved,version) VALUES(?,?,?,?,'B1',?,0,1)",
    cell, facility, item, lot, onHand);
  return item;
 }
 private void set(UUID at, String module, String key, int value) {
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,?,?,?::jsonb,?)",
    cell, at, module, key, String.valueOf(value), other);
 }
 private static String denied(Supplier<?> r) { return assertThrows(WorkflowViolation.class, r::get).getMessage(); }
 /** Refused without the choice and with the choice of another facility; allowed with this hospital's choice, with one audit line and nothing in the outbox. */
 private Object onlyByChoice(String module, String key, String code, String action, Supplier<?> step) {
  assertEquals(code, denied(step), action);
  set(UUID.randomUUID(), module, key, 0);
  assertEquals(code, denied(step), action + ": another facility chose");
  if (admin().queryForObject("SELECT count(*) FROM medicuria_operations.facility_settings WHERE cell_id=? AND facility_id=? AND setting_key=?", Long.class, cell, facility, key) == 0)
   set(facility, module, key, 0);
  Object done = step.get();
  assertEquals(1L, admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE cell_id=? AND facility_id=? AND action=? AND actor_id=?",
    Long.class, cell, facility, action, keeper), action);
  assertEquals(0L, admin().queryForObject("SELECT count(*) FROM medicuria_operations.outbox WHERE cell_id=? AND event_type=?", Long.class, cell, action), action);
  return done;
 }

 @Test void theKeeperSignsTheirOwnCount() {
  ready(); UUID item = stocked("CNT-1", 10);
  var count = new OperationsIntegrationService(store, jdbc).captureCount(keeper(), item, new OperationsIntegrationService.CountRequest("CNT-1", "B1", 8, UUID.randomUUID()));
  // The database refuses it too while the setting is 1, whatever stamp the writer sends.
  assertThrows(RuntimeException.class, () -> admin().update("UPDATE medicuria_operations.stock_counts SET state='REVIEWED',reviewed_by=requested_by,reviewed_at=now(),"
    + "review_single_person_allowed=true WHERE count_id=?", count.countId()));
  onlyByChoice("M22", "stock_count_needs_second_person", "maker_checker_denied", "COUNT_SIGNED_WITHOUT_SECOND_PERSON",
    () -> office.signCount(keeper(), count.countId(), "COUNT_VARIANCE", "two boxes short on the shelf", UUID.randomUUID()));
  assertEquals(8L, admin().queryForObject("SELECT on_hand FROM medicuria_operations.stock_balances WHERE item_id=?", Long.class, item));
 }

 /** The hospital's own list decides the reason of an approved count once it is saved; before that the drawn reasons pass. A large difference only suggests a recount. */
 @Test void anApprovedCountFollowsTheHospitalsReasonsAndSuggestsARecount() {
  ready(); UUID item = stocked("CNT-3", 10), second = stocked("CNT-4", 100); var counts = new OperationsIntegrationService(store, jdbc);
  var checker = new OperationWorkflow.Actor(other, cell, facility, Set.of("m22:adjust"));
  var big = counts.captureCount(keeper(), item, new OperationsIntegrationService.CountRequest("CNT-3", "B1", 8, UUID.randomUUID()));
  var small = counts.captureCount(keeper(), second, new OperationsIntegrationService.CountRequest("CNT-4", "B1", 99, UUID.randomUUID()));
  for (var row : office.allCounts(keeper(), 50)) assertEquals(row.get("countId").equals(big.countId().toString()), row.get("recountSuggested"), "over 2 percent, as shipped");
  office.signCount(checker, small.countId(), "COUNTING_ERROR", "one box behind the shelf", UUID.randomUUID());
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22','adjustment_reasons',?::jsonb,?)", cell, facility,
    "[{\"code\":\"LEAK\",\"en\":\"Leak\",\"fr\":\"Fuite\"},{\"code\":\"COUNT_VARIANCE\",\"en\":\"Count variance\",\"fr\":\"Écart\"}]", other);
  assertEquals("adjustment_reason_required", denied(() -> office.signCount(checker, big.countId(), "COUNTING_ERROR", "two short", UUID.randomUUID())));
  assertNotNull(office.signCount(checker, big.countId(), "LEAK", "two short", UUID.randomUUID()).get("signedBy"));
 }

 /** Settings count_frequency_a/b/c_days: what is due stands first. */
 @Test void theCountPlanPutsWhatIsDueFirst() {
  ready(); UUID recent = stocked("PLN-1", 5), old = stocked("PLN-2", 5), never = stocked("PLN-3", 5);
  for (UUID item : List.of(recent, old))
   admin().update("INSERT INTO medicuria_operations.stock_item_profiles(cell_id,facility_id,item_id,abc_class,updated_by) VALUES(?,?,?,'A',?)", cell, facility, item, keeper);
  var counts = new OperationsIntegrationService(store, jdbc);
  counts.captureCount(keeper(), recent, new OperationsIntegrationService.CountRequest("PLN-1", "B1", 5, UUID.randomUUID()));
  admin().update("INSERT INTO medicuria_operations.stock_counts(count_id,cell_id,facility_id,item_id,lot_code,bin_code,expected_on_hand,expected_reserved,counted_on_hand,stock_version,state,requested_by,requested_at,command_id)"
    + " VALUES(?,?,?,?,'PLN-2','B1',5,0,5,1,'PENDING',?,now()-interval '40 days',?)", UUID.randomUUID(), cell, facility, old, keeper, UUID.randomUUID());
  var plan = office.countPlan(keeper(), 10);
  assertEquals(List.of(never.toString(), old.toString(), recent.toString()), plan.stream().map(r -> r.get("itemId")).toList());
  assertEquals(List.of(true, true, false), plan.stream().map(r -> r.get("due")).toList());
  set(facility, "M22", "count_frequency_a_days", 60);
  assertEquals(false, office.countPlan(keeper(), 10).get(1).get("due"));
  assertEquals(60L, office.countPlan(keeper(), 10).get(1).get("frequencyDays"));
 }

 /** Settings cold_chain_min/max_celsius: a reading keeps the limits of its day, and the lowest stays below the highest. */
 @Test void aReadingKeepsTheColdLimitsOfItsDay() {
  ready(); var settings = new FacilitySettings(store, jdbc, JsonMapper.builder().build(), 15); var admin = me("m22:configure");
  var warm = new StockOfficeService.TemperatureRequest("Fridge 1", new java.math.BigDecimal("9"), false, UUID.randomUUID());
  assertEquals("ALARM", office.recordTemperature(keeper(), warm).get("result"));
  settings.change(admin, "M22", "cold_chain_max_celsius", new FacilitySettings.Change(10, 0L, "Synthetic change of the limit", UUID.randomUUID()));
  office.recordTemperature(keeper(), new StockOfficeService.TemperatureRequest("Fridge 1", new java.math.BigDecimal("9"), false, UUID.randomUUID()));
  var log = office.temperatures(keeper(), 10);
  assertEquals(List.of("OK", "ALARM"), log.stream().map(r -> r.get("result")).toList());
  assertEquals(List.of("2..10", "2..8"), log.stream().map(r -> r.get("limits")).toList());
  assertFalse(log.getFirst().containsKey("taken"));
  assertEquals("setting_order_invalid", denied(() -> settings.change(admin, "M22", "cold_chain_min_celsius", new FacilitySettings.Change(10, 0L, "Synthetic wrong order", UUID.randomUUID()))));
  assertEquals("setting_order_invalid", denied(() -> settings.change(admin, "M22", "cold_chain_max_celsius", new FacilitySettings.Change(2, 1L, "Synthetic wrong order", UUID.randomUUID()))));
 }

 @Test void aRecountCanBeAskedForAfterTheStockMoved() {
  ready(); UUID item = stocked("CNT-2", 10); var counts = new OperationsIntegrationService(store, jdbc);
  var count = counts.captureCount(keeper(), item, new OperationsIntegrationService.CountRequest("CNT-2", "B1", 8, UUID.randomUUID()));
  admin().update("UPDATE medicuria_operations.stock_balances SET version=version+1 WHERE item_id=?", item);
  var checker = new OperationWorkflow.Actor(other, cell, facility, Set.of("m22:adjust"));
  assertEquals("stock_changed_since_count", denied(() -> counts.reviewCount(checker, count.countId(), true)));
  assertEquals("REJECTED", counts.reviewCount(checker, count.countId(), false).state());
 }

 @Test void theKeeperDecidesDonationsAndDisposals() {
  ready(); UUID item = stocked("EXT-1", 5);
  UUID gift = UUID.fromString((String) office.recordDonation(keeper(), new StockOfficeService.DonationRequest("Synthetic donor", null, item, "synthetic EXT-1", 2, "box", null, null, null,
    LocalDate.now().plusYears(3).toString(), UUID.randomUUID(), "GIFT-1", "B1")).get("donationId"));
  onlyByChoice("M22", "stock_exit_needs_second_person", "maker_checker_denied", "DONATION_DECIDED_WITHOUT_SECOND_PERSON", () -> office.decideDonation(keeper(), gift, false, UUID.randomUUID()));
  UUID out = UUID.fromString((String) office.requestDisposal(keeper(), new StockOfficeService.DisposalRequest(item, "EXT-1", "B1", 2, "torn boxes", "INCINERATION", UUID.randomUUID())).get("disposalId"));
  office.decideDisposal(keeper(), out, true, UUID.randomUUID());
  office.completeDisposal(keeper(), out, "CERT-1", UUID.randomUUID());
  assertEquals(3L, admin().queryForObject("SELECT on_hand FROM medicuria_operations.stock_balances WHERE item_id=? AND lot_code='EXT-1'", Long.class, item));
  for (String action : List.of("DISPOSAL_DECIDED_WITHOUT_SECOND_PERSON", "DISPOSAL_COMPLETED_WITHOUT_SECOND_PERSON"))
   assertEquals(1L, admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE cell_id=? AND action=?", Long.class, cell, action), action);
 }

 @Test void theKeeperEndsTheirOwnHoldsAndATemperatureExcursionHasItsOwnChoice() {
  ready(); UUID item = stocked("HLD-1", 5); stocked("HLD-2", 5);
  UUID held = UUID.fromString((String) office.startQuarantine(keeper(), new StockOfficeService.RecallRequest("HLD-1", "boxes wet", UUID.randomUUID())).get("recallId"));
  onlyByChoice("M22", "stock_hold_needs_second_person", "maker_checker_denied", "RECALL_CLOSED_WITHOUT_SECOND_PERSON", () -> office.closeRecall(keeper(), held, UUID.randomUUID()));
  UUID complaint = UUID.fromString((String) office.recordComplaint(keeper(), new StockOfficeService.ComplaintRequest(item, "synthetic HLD-1", "HLD-1", "seal was broken", UUID.randomUUID())).get("complaintId"));
  assertEquals("CLOSED", office.closeComplaint(keeper(), complaint, "replaced by the supplier", UUID.randomUUID()).get("status"));
  UUID freeze = UUID.fromString((String) office.startFreeze(keeper(), new StockOfficeService.FreezeRequest("yearly count", UUID.randomUUID())).get("freezeId"));
  assertNotNull(office.endFreeze(keeper(), freeze, UUID.randomUUID()));
  // The batch left its cold chain: that choice changes nothing, it has its own.
  UUID warm = UUID.fromString((String) office.startExcursion(keeper(), new StockOfficeService.ExcursionRequest("HLD-2", "too warm", UUID.randomUUID())).get("recallId"));
  var decision = new StockOfficeService.ExcursionDecisionRequest("destroyed, more than two hours out of range", UUID.randomUUID());
  // The database refuses the decision too, whatever stamp the writer sends.
  assertThrows(RuntimeException.class, () -> admin().update("UPDATE medicuria_operations.stock_recalls SET pharmacist_decision='x',pharmacist_decided_by=started_by,pharmacist_decided_at=now(),"
    + "decision_single_person_allowed=true WHERE recall_id=?", warm));
  assertEquals("maker_checker_denied", denied(() -> office.closeRecall(keeper(), warm, UUID.randomUUID())));
  @SuppressWarnings("unchecked") var decided = (Map<String, Object>) onlyByChoice("M22", "stock_excursion_needs_second_person", "maker_checker_denied", "EXCURSION_DECIDED_WITHOUT_SECOND_PERSON", () -> office.decideExcursion(keeper(), warm, decision));
  assertEquals(true, decided.get("ownDecisionAllowed"));
  assertEquals("CLOSED", office.closeRecall(keeper(), warm, UUID.randomUUID()).get("status"));
  assertEquals(1L, admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE cell_id=? AND action='EXCURSION_CLOSED_WITHOUT_SECOND_PERSON'", Long.class, cell));
 }

 @Test void whoAskedForStockMayApproveIt() {
  ready(); UUID item = stocked("REQ-1", 5); var s = new StockRequestService(store, jdbc);
  s.assignMember(new OperationWorkflow.Actor(other, cell, facility, Set.of("m22:configure")), "RECEPTION", new StockRequestService.MemberRequest(keeper, "REQUESTER", UUID.randomUUID()));
  set(facility, "M22", "request_office_approval_required", 1);
  var a = me("m22:request", "m22:read", "m22:approve");
  var asked = s.createRequest(a, new StockRequestService.CreateRequest("RECEPTION", LocalDate.now().plusDays(3).toString(), "ROUTINE", "front desk supplies",
    List.of(new StockRequestService.LineInput(item, 2)), true, UUID.randomUUID()));
  assertEquals(false, asked.get("ownDecisionAllowed"));
  @SuppressWarnings("unchecked") var done = (Map<String, Object>) onlyByChoice("M22", "stock_request_needs_second_person", "self_approval_denied", "STOCK_REQUEST_APPROVED_WITHOUT_SECOND_PERSON",
    () -> s.approveRequest(a, (String) asked.get("requestNo"), new StockRequestService.ApproveRequest(List.of(new StockRequestService.ApproveLine(1, 2, null)), null,
      ((Number) asked.get("version")).longValue(), UUID.randomUUID())));
  assertEquals("APPROVED", done.get("status")); assertEquals(true, done.get("ownDecisionAllowed"));
 }

 @Test void onePersonChangesThePurchasingRule() {
  ready(); var g = new ProcurementGovernanceService(store, jdbc, new ProcurementService(store, jdbc)); var a = me("m21:configure", "m21:read");
  g.setPolicy(a, new ProcurementGovernanceService.PolicyRequest(2, "Synthetic rule", UUID.randomUUID()));
  onlyByChoice("M21", "purchasing_rules_need_second_person", "maker_checker_denied", "PURCHASING_POLICY_ACTIVATED_WITHOUT_SECOND_PERSON",
    () -> g.activatePolicy(a, 1, new ProcurementGovernanceService.ActivationRequest("Synthetic activation", UUID.randomUUID())));
  assertEquals(2, g.policy(a).get("minQuotes"));
 }

 @Test void theKeeperSignsTheMonthTheyClosed() {
  ready(); String month = LocalDate.now().withDayOfMonth(1).minusMonths(2).toString();
  assertEquals(false, office.closePeriod(keeper(), new StockOfficeService.PeriodRequest(month, UUID.randomUUID())).get("ownDecisionAllowed"));
  @SuppressWarnings("unchecked") var signed = (Map<String, Object>) onlyByChoice("M22", "stock_month_needs_second_person", "maker_checker_denied", "PERIOD_SIGNED_WITHOUT_SECOND_PERSON", () -> office.signPeriod(keeper(), month, UUID.randomUUID()));
  assertEquals(keeper.toString(), signed.get("signedBy"));
  assertEquals(signed, office.signPeriod(keeper(), month, UUID.randomUUID()), "the first answer was lost: nothing is written twice");
  assertEquals(1L, admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE cell_id=? AND action='PERIOD_SIGNED'", Long.class, cell));
 }

 @Test void theKeeperApprovesTheLoanTheyRecorded() {
  ready(); UUID item = stocked("LOAN-1", 5);
  UUID loan = UUID.fromString((String) office.recordLoan(keeper(), new StockOfficeService.LoanRequest("LEND", "Synthetic clinic", item, "synthetic LOAN-1", 2, "box", null, UUID.randomUUID(), null, null, null)).get("loanId"));
  onlyByChoice("M22", "stock_exit_needs_second_person", "maker_checker_denied", "LOAN_APPROVED_WITHOUT_SECOND_PERSON", () -> office.approveLoan(keeper(), loan, UUID.randomUUID()));
  assertEquals(3L, admin().queryForObject("SELECT on_hand FROM medicuria_operations.stock_balances WHERE item_id=? AND lot_code='LOAN-1'", Long.class, item));
 }
}
