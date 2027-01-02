package org.medicuria.operations;

import java.math.BigDecimal;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M21 invariants enforced inside the transition transaction (scoped RLS JDBC, static SQL only):
 * requisition lines reconcile to the declared amount, the cost-centre budget is committed
 * atomically at order time, a goods receipt exists before RECEIVE, and the three-way match
 * (order lines x accepted receipt quantities x supplier invoice) is exact and segregated.
 * Nothing here talks to an external finance/ERP system; that handoff stays fail-closed.
 */
final class ProcurementGuards {
 private ProcurementGuards(){}
 private static long exact(BigDecimal value){
  try{return value.longValueExact();}
  catch(ArithmeticException e){throw new WorkflowViolation("invalid_amount");}
 }
 private static String text(OperationWorkflow.Item item,String field){
  Object o=item.fields().get(field);
  if(!(o instanceof String s)||s.isBlank())throw new WorkflowViolation("required_business_field_missing");
  return s;
 }
 private static long amount(OperationWorkflow.Item item){
  Object raw=item.fields().get("amountMinor");
  if(!(raw instanceof Number n)||n.longValue()<0)throw new WorkflowViolation("invalid_amount");
  return n.longValue();
 }
 /** Sum of quantity x unit price over all recorded lines; zero lines is a denial. */
 static long orderedMinor(JdbcTemplate jdbc,OperationWorkflow.Item item){
  var rows=jdbc.queryForList(
   "SELECT count(*) AS n, coalesce(sum(quantity::numeric*unit_price_minor),0) AS total "+
   "FROM medicuria_operations.procurement_lines WHERE cell_id=? AND facility_id=? AND item_id=?",
   item.cell(),item.facility(),item.id());
  long n=((Number)rows.getFirst().get("n")).longValue();
  if(n<1)throw new WorkflowViolation("order_lines_required");
  return exact((BigDecimal)rows.getFirst().get("total"));
 }
 /** The value of the goods accepted at the order prices; goods the inspection refused after the delivery do not count (V1953). */
 static long acceptedMinor(JdbcTemplate jdbc,UUID cell,UUID facility,UUID item){
  BigDecimal total=jdbc.queryForObject(
   "SELECT coalesce(sum(medicuria_operations.m21_receipt_line_accepted(r.cell_id,r.facility_id,r.receipt_id,r.line_no,r.quantity_accepted)::numeric*l.unit_price_minor),0) "+
   "FROM medicuria_operations.procurement_receipt_lines r "+
   "JOIN medicuria_operations.procurement_lines l ON l.cell_id=r.cell_id AND l.facility_id=r.facility_id "+
   "AND l.item_id=r.item_id AND l.line_no=r.line_no "+
   "WHERE r.cell_id=? AND r.facility_id=? AND r.item_id=?",BigDecimal.class,cell,facility,item);
  return exact(total);
 }
 static void onSubmit(JdbcTemplate jdbc,OperationWorkflow.Item item){
  if(orderedMinor(jdbc,item)!=amount(item))throw new WorkflowViolation("requisition_total_mismatch");
  ProcurementCodeService.requireCodes(jdbc,item,List.of("URGENCY","DEPARTMENT","DELIVERY_NEED"));
 }
 /** A recorded conflict-of-interest declaration by the approving actor blocks the approval. */
 static void onApprove(JdbcTemplate jdbc,OperationWorkflow.Item item){
  Long conflicts=jdbc.queryForObject(
   "SELECT count(*) FROM medicuria_operations.procurement_conflict_declarations "+
   "WHERE cell_id=? AND facility_id=? AND item_id=? AND declarant=? AND conflict",Long.class,
   item.cell(),item.facility(),item.id(),item.lastActor());
  if(conflicts==null||conflicts>0)throw new WorkflowViolation("conflict_of_interest_declared");
  requireTwoSignatures(jdbc,item);
 }
 /**
  * Two signatures above the hospital limit (setting M21 two_signatures_above_minor, V1020). Above the limit a first signature must exist,
  * by a different person unless M21 two_signatures_need_second_person is 0; the limit in force is stamped on the approval row, which the database checks again.
  */
 static void requireTwoSignatures(JdbcTemplate jdbc,OperationWorkflow.Item item){
  long total=amount(item);
  long limit=FacilitySettings.number(jdbc,item.cell(),item.facility(),"M21","two_signatures_above_minor");
  UUID first=null;
  if(limit>0&&total>limit){
   var s=jdbc.queryForList("SELECT signer FROM medicuria_operations.m21_requisition_signatures WHERE cell_id=? AND facility_id=? AND item_id=?",
    item.cell(),item.facility(),item.id());
   if(s.isEmpty())throw new WorkflowViolation("second_signature_required");
   first=(UUID)s.getFirst().get("signer");
   if(first.equals(item.lastActor())){
    // One person may give both only where the hospital chose so (two_signatures_need_second_person, V1731); the audit says it.
    var a=new OperationWorkflow.Actor(item.lastActor(),item.cell(),item.facility(),java.util.Set.of());
    if(!SecondPerson.oneMay(jdbc,a,"M21",SecondPerson.SIGNATURES))throw new WorkflowViolation("same_person_cannot_sign_twice");
    SecondPerson.audit(jdbc,a,"M21",item.id(),"PURCHASE_SIGNED_TWICE_WITHOUT_SECOND_PERSON",null,item.id()+"|"+total);
   }
  }
  jdbc.update("INSERT INTO medicuria_operations.m21_approval_stamps(cell_id,facility_id,item_id,approver,amount_minor,threshold_minor,first_signer) VALUES(?,?,?,?,?,?,?)",
   item.cell(),item.facility(),item.id(),item.lastActor(),total,limit,first);
 }
 /** When quotations were collected, the order must follow a valid quotation of the chosen supplier. */
 static void requireQuotationIfCollected(JdbcTemplate jdbc,OperationWorkflow.Item item,long total){
  Long any=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.procurement_quotations "+
   "WHERE cell_id=? AND facility_id=? AND item_id=?",Long.class,item.cell(),item.facility(),item.id());
  if(any==null||any==0)return;
  UUID supplier;
  // The drawn requisition names no supplier: the chosen quotation does, exactly as the ORDER step reads it.
  try{supplier=item.fields().get("supplierRef")!=null?UUID.fromString(text(item,"supplierRef")):chosenSupplier(jdbc,item);}
  catch(IllegalArgumentException e){throw new WorkflowViolation("quotation_mismatch");}
  Long ok=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.procurement_quotations "+
   "WHERE cell_id=? AND facility_id=? AND item_id=? AND supplier_ref=? AND currency=? AND amount_minor=? "+
   "AND valid_until>=medicuria_operations.hospital_today()",Long.class,item.cell(),item.facility(),item.id(),supplier,
   text(item,"currency"),total);
  if(ok==null||ok!=1)throw new WorkflowViolation("quotation_mismatch");
 }
 /**
  * Hospital policy (governed configuration, V023; only an ACTIVATED version counts): when a minimum quotation count is configured for the
  * facility, at least that many distinct, unexpired quotations in the requisition currency must exist before
  * ORDER. No configured value (no row, or min_quotes NULL) means the rule is NOT enforced; no default exists.
  */
 static void requireMinimumQuotations(JdbcTemplate jdbc,OperationWorkflow.Item item){
  var policy=jdbc.queryForList("SELECT p.min_quotes FROM medicuria_operations.procurement_policy p JOIN medicuria_operations.procurement_policy_activations a "+
   "ON a.policy_id=p.policy_id AND a.cell_id=p.cell_id AND a.facility_id=p.facility_id "+
   "WHERE p.cell_id=? AND p.facility_id=? ORDER BY p.version DESC LIMIT 1",item.cell(),item.facility());
  if(policy.isEmpty()||policy.getFirst().get("min_quotes")==null)return;
  int min=((Number)policy.getFirst().get("min_quotes")).intValue();
  Long have=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.procurement_quotations "+
   "WHERE cell_id=? AND facility_id=? AND item_id=? AND currency=? AND valid_until>=medicuria_operations.hospital_today()",Long.class,
   item.cell(),item.facility(),item.id(),text(item,"currency"));
  if(have==null||have<min)throw new WorkflowViolation("insufficient_quotations");
 }
 /** Atomic budget commitment. A department without a budget stops the order only when the hospital asks for one (M21 order_needs_budget, off as
  *  installed): the order then has no commitment row, which the order lists show as "withoutBudget". An existing budget is never exceeded. */
 static void onOrder(JdbcTemplate jdbc,OperationWorkflow.Item item){
  long total=orderedMinor(jdbc,item);
  if(total!=amount(item))throw new WorkflowViolation("requisition_total_mismatch");
  requireQuotationIfCollected(jdbc,item,total);
  requireMinimumQuotations(jdbc,item);
  ProcurementCodeService.requireCodes(jdbc,item,List.copyOf(ProcurementCodeService.SETS.keySet()));
  String centre=text(item,"costCentre"),currency=text(item,"currency");
  var budget=jdbc.queryForList(
   "SELECT limit_minor,committed_minor,released_minor FROM medicuria_operations.procurement_budgets "+
   "WHERE cell_id=? AND facility_id=? AND cost_centre=? AND currency=? FOR UPDATE",
   item.cell(),item.facility(),centre,currency);
  if(budget.isEmpty()&&FacilitySettings.number(jdbc,item.cell(),item.facility(),"M21","order_needs_budget")!=1)return;
  if(budget.size()!=1)throw new WorkflowViolation("budget_not_provisioned");
  long limit=((Number)budget.getFirst().get("limit_minor")).longValue();
  // Released amounts (cancelled orders, V981) are available again: committed - released is what is still held.
  long committed=((Number)budget.getFirst().get("committed_minor")).longValue()-((Number)budget.getFirst().get("released_minor")).longValue();
  if(committed>limit-total)throw new WorkflowViolation("budget_exceeded");
  if(jdbc.update("UPDATE medicuria_operations.procurement_budgets SET committed_minor=committed_minor+? "+
    "WHERE cell_id=? AND facility_id=? AND cost_centre=? AND currency=?",
    total,item.cell(),item.facility(),centre,currency)!=1)throw new WorkflowViolation("downstream_state_inconsistent");
  if(jdbc.update("INSERT INTO medicuria_operations.procurement_budget_commitments "+
    "(commitment_id,cell_id,facility_id,item_id,cost_centre,currency,amount_minor,committed_by) "+
    "VALUES(?,?,?,?,?,?,?,?)",UUID.randomUUID(),item.cell(),item.facility(),item.id(),centre,currency,
    total,item.lastActor())!=1)throw new WorkflowViolation("downstream_state_inconsistent");
 }
 /** The supplier of the quotation chosen for this requisition (drawn "Choose", V980 QUOTATION_CHOICE, latest), when the order names none. */
 static UUID chosenSupplier(JdbcTemplate jdbc,OperationWorkflow.Item item){
  var rows=jdbc.queryForList("SELECT fields->>'supplierId' AS s FROM medicuria_operations.procurement_office_forms WHERE cell_id=? AND facility_id=?"+
   " AND subject_id=? AND form_kind='QUOTATION_CHOICE' ORDER BY recorded_at DESC LIMIT 1",item.cell(),item.facility(),item.id());
  if(rows.isEmpty()||rows.getFirst().get("s")==null)throw new WorkflowViolation("supplier_not_chosen");
  try{return UUID.fromString(String.valueOf(rows.getFirst().get("s")));}catch(IllegalArgumentException e){throw new WorkflowViolation("supplier_not_chosen");}
 }
 static void onReceive(JdbcTemplate jdbc,OperationWorkflow.Item item){
  Long found=jdbc.queryForObject(
   "SELECT count(*) FROM medicuria_operations.procurement_receipts "+
   "WHERE cell_id=? AND facility_id=? AND item_id=? AND receipt_ref=?",Long.class,
   item.cell(),item.facility(),item.id(),text(item,"receiptRef"));
  if(found==null||found!=1)throw new WorkflowViolation("goods_receipt_not_recorded");
 }
 /** Whether the person who took the last step of this purchase also recorded its invoice. */
 static boolean ownInvoice(JdbcTemplate jdbc,OperationWorkflow.Item item){
  return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.procurement_invoices "+
   "WHERE cell_id=? AND facility_id=? AND item_id=? AND recorded_by=?)",Boolean.class,item.cell(),item.facility(),item.id(),item.lastActor()));
 }
 /**
  * Whether the invoice of this purchase has a match that opens its payment: the match of the purchase record, or the one decided on the invoice page
  * by a person who may match it (V1794; the payment rule in PostgreSQL asks the same function).
  */
 static boolean matchStands(JdbcTemplate jdbc,UUID cell,UUID facility,UUID itemId){
  return Boolean.TRUE.equals(jdbc.queryForObject("SELECT medicuria_operations.m21_invoice_match_stands(?,?,?)",Boolean.class,cell,facility,itemId));
 }
 /**
  * The three-way match: the invoice may differ from the value of the goods accepted by the hospital's match_tolerance_percent of the order, and the
  * goods accepted may not exceed the order. The person who matches has received none of the goods, and has not recorded the invoice unless the
  * hospital says so (supplier_invoice_needs_second_person). PostgreSQL stamps both settings on the match and checks them again (V1794).
  */
 static void onMatch(JdbcTemplate jdbc,OperationWorkflow.Item item){
  var invoices=jdbc.queryForList(
   "SELECT invoice_ref,amount_minor,currency,recorded_by FROM medicuria_operations.procurement_invoices "+
   "WHERE cell_id=? AND facility_id=? AND item_id=?",item.cell(),item.facility(),item.id());
  if(invoices.size()!=1)throw new WorkflowViolation("supplier_invoice_not_recorded");
  var invoice=invoices.getFirst();
  if(!invoice.get("invoice_ref").equals(text(item,"invoiceRef")))
   throw new WorkflowViolation("invoice_reference_mismatch");
  if(!((String)invoice.get("currency")).trim().equals(text(item,"currency")))
   throw new WorkflowViolation("three_way_mismatch");
  long ordered=orderedMinor(jdbc,item);
  long accepted=acceptedMinor(jdbc,item.cell(),item.facility(),item.id());
  long invoiced=((Number)invoice.get("amount_minor")).longValue();
  long tolerance=FacilitySettings.number(jdbc,item.cell(),item.facility(),"M21","match_tolerance_percent");
  if(accepted<1||accepted>ordered||Math.abs(invoiced-accepted)*100>ordered*tolerance)throw new WorkflowViolation("three_way_mismatch");
  UUID matcher=item.lastActor();
  if(matcher.equals(invoice.get("recorded_by"))&&FacilitySettings.number(jdbc,item.cell(),item.facility(),"M21",SecondPerson.INVOICE)!=0)
   throw new WorkflowViolation("match_segregation_denied");
  Long receivedByMatcher=jdbc.queryForObject(
   "SELECT count(*) FROM medicuria_operations.procurement_receipts "+
   "WHERE cell_id=? AND facility_id=? AND item_id=? AND received_by=?",Long.class,
   item.cell(),item.facility(),item.id(),matcher);
  if(receivedByMatcher==null||receivedByMatcher>0)throw new WorkflowViolation("match_segregation_denied");
  if(jdbc.update("INSERT INTO medicuria_operations.procurement_matches "+
    "(match_id,cell_id,facility_id,item_id,ordered_minor,accepted_minor,invoice_minor,currency,matched_by) "+
    "VALUES(?,?,?,?,?,?,?,?,?)",UUID.randomUUID(),item.cell(),item.facility(),item.id(),
    ordered,accepted,invoiced,text(item,"currency"),matcher)!=1)
   throw new WorkflowViolation("downstream_state_inconsistent");
 }
}
