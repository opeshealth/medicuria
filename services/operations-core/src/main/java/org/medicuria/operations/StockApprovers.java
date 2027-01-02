package org.medicuria.operations;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Who may decide in the stores and who may raise a purchase requisition: the hospital picks the jobs in the control panel (owner order of
 * 28 December 2026: "we should be able to pick between leaders on who can approve"). Three settings, each a list of jobs separated by commas:
 * M22 stock_decision_approvers (adjustments, signed counts, donations, loans, returned goods, disposals, recalls and complaints, goods held on
 * arrival), M22 stock_month_approvers (close and sign the month) and M21 stock_requisition_jobs (raise a requisition, by hand or from Reorder).
 *
 * The service does not carry the name of a job, only the verified rights of the caller; a job is therefore told by the rights only that job
 * holds, exactly as the opening stock does ({@link OpeningStockService#leaderJobs}). Nothing the browser sends is read for this. A person who
 * holds one of the picked jobs does the step; every other rule of the step stays (hospital scope, another person than the one who asked,
 * never one's own request), and the step writes its audit record in its own transaction as before.
 */
final class StockApprovers {
 private StockApprovers() {}
 static final String DECISION = "stock_decision_approvers", MONTH = "stock_month_approvers", REQUISITION = "stock_requisition_jobs";
 /** The leaders of the two stores settings: the same four jobs, in the same form, as the opening stock. */
 static final String LEADERS_FORM = OpeningStockService.APPROVERS_FORM, LEADERS_SHIPPED = "STORES_MANAGER,FINANCE_MANAGER";
 /** The jobs that may raise a requisition. Shipped: those who could until now, and the head of the stores, who has the Reorder page. */
 static final String BUYERS_FORM = "(STORES_MANAGER|PROCUREMENT_OFFICER|PHARMACY_TECHNICIAN)(,(STORES_MANAGER|PROCUREMENT_OFFICER|PHARMACY_TECHNICIAN)){0,2}";
 static final String BUYERS_SHIPPED = "STORES_MANAGER,PROCUREMENT_OFFICER,PHARMACY_TECHNICIAN";

 /**
  * The jobs a person holds, told by their rights: the four leaders of the stores, the procurement officer (places orders, m21:order) and the
  * pharmacy technician (raises requisitions, m21:create, without placing orders).
  */
 static Set<String> jobs(OperationWorkflow.Actor a) {
  Set<String> p = a.permissions(), out = new LinkedHashSet<>(OpeningStockService.leaderJobs(a));
  if (p.contains("m21:order")) out.add("PROCUREMENT_OFFICER");
  else if (p.contains("m21:create")) out.add("PHARMACY_TECHNICIAN");
  return out;
 }
 private static String module(String key) { return REQUISITION.equals(key) ? "M21" : "M22"; }
 /** The jobs the hospital picked. A stored text that lost its form counts as the shipped pick. Call inside the scoped transaction. */
 static List<String> picked(JdbcTemplate jdbc, OperationWorkflow.Actor a, String key) {
  boolean buyers = REQUISITION.equals(key);
  String v;
  try { v = String.valueOf(FacilitySettings.storedOrDefault(jdbc, a.cell(), a.facility(), module(key), key)).strip(); }
  catch (IllegalArgumentException lostItsForm) { v = ""; }
  return List.of((v.matches(buyers ? BUYERS_FORM : LEADERS_FORM) ? v : buyers ? BUYERS_SHIPPED : LEADERS_SHIPPED).split(","));
 }
 /** The picked job under which this person may do the step, or null. Call inside the scoped transaction. */
 static String job(JdbcTemplate jdbc, OperationWorkflow.Actor a, String key) {
  Set<String> mine = jobs(a);
  for (String job : picked(jdbc, a, key)) if (mine.contains(job)) return job;
  return null;
 }
 /** Whether this person may do the step; for a caller that is not yet in a transaction. */
 static boolean may(OperationsStore store, JdbcTemplate jdbc, OperationWorkflow.Actor a, String key) {
  return store.scoped(a, () -> job(jdbc, a, key) != null);
 }
 /**
  * The person, allowed to decide: refused (capability_denied) unless one of their jobs is picked in the setting. The steps inside were written
  * for the right m22:adjust; the person carries it for this one call, so that a picked head of the stores is not stopped half-way.
  */
 static OperationWorkflow.Actor decider(OperationsStore store, JdbcTemplate jdbc, OperationWorkflow.Actor a, String key) {
  if (!may(store, jdbc, a, key)) throw new WorkflowViolation("capability_denied");
  return with(a, "m22:adjust");
 }
 /** The person, allowed to raise a purchase requisition and to send it for approval, for this one call. */
 static OperationWorkflow.Actor raiser(OperationsStore store, JdbcTemplate jdbc, OperationWorkflow.Actor a) {
  if (!may(store, jdbc, a, REQUISITION)) throw new WorkflowViolation("capability_denied");
  return with(a, "m21:create", "m21:submit");
 }
 /**
  * The same pick as a condition on the grants table (column permissions), to list the people who may decide. Only fixed words are written
  * into the query: a job that is not one of the known ones adds nothing.
  */
 static String grantsHold(List<String> picked) {
  List<String> any = new java.util.ArrayList<>();
  for (String job : picked) switch (job) {
   case "STORES_MANAGER" -> any.add("permissions @> ARRAY['m22:approve','m22:receive']");
   case "FINANCE_MANAGER" -> any.add("'m22:adjust'=ANY(permissions)");
   case "HOSPITAL_DIRECTOR" -> any.add("'m22:disposal_approve'=ANY(permissions)");
   case "ADMINISTRATOR" -> any.add("'m22:settings_manage'=ANY(permissions)");
   default -> { }
  }
  return any.isEmpty() ? "false" : "(" + String.join(" OR ", any) + ")";
 }
 private static OperationWorkflow.Actor with(OperationWorkflow.Actor a, String... rights) {
  Set<String> all = new LinkedHashSet<>(a.permissions());
  all.addAll(List.of(rights));
  return new OperationWorkflow.Actor(a.actor(), a.cell(), a.facility(), all);
 }
}
