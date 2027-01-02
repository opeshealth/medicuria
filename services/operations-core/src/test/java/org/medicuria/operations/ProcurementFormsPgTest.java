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

/** V980 drawn procurement forms on real PostgreSQL with the restricted NOBYPASSRLS runtime role. Synthetic fixtures only. */
final class ProcurementFormsPgTest {
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),maker=UUID.randomUUID(),checker=UUID.randomUUID();
 void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 ProcurementFormsService svc(){
  DataSource ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
   System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  var jdbc=new JdbcTemplate(ds);
  var store=new OperationsStore(jdbc,JsonMapper.builder().build(),new DataSourceTransactionManager(ds),"medicuria_operations_runtime");
  var p=new ProcurementService(store,jdbc);
  return new ProcurementFormsService(store,jdbc,p,new ProcurementExtService(store,jdbc,p),new StockRequestService(store,jdbc),StockOfficeCommandsPgTest.TEST_ZONE);
 }
 OperationWorkflow.Actor actor(UUID u,String...g){return new OperationWorkflow.Actor(u,cell,facility,Set.of(g));}
 UUID item(String module,String type,String status,UUID by,String fields){
  UUID id=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) "+
   "VALUES(?,?,?,?,?,?,1,?,?,?::jsonb)",id,cell,facility,module,type,status,by,by,fields);
  return id;
 }
 long count(String sql,Object...args){return admin().queryForObject(sql,Long.class,args);}

 @Test void supplierRegistrationWaitsForASecondPersonIsIdempotentAuditedAndAppendOnly(){
  ready();var s=svc();
  var cmd=UUID.randomUUID();
  var req=new ProcurementFormsService.SupplierRequest("Synthetic Supplies SARL","Gloves",null,"Contact A","600000000",null,"Douala","M0123456789A","2030-01-01",cmd);
  assertThrows(WorkflowViolation.class,()->s.registerSupplier(actor(maker,"m21:read"),req));
  var f=s.registerSupplier(actor(maker,"m21:create"),req);
  assertEquals("PENDING",f.get("state"));
  assertEquals(f.get("formId"),s.registerSupplier(actor(maker,"m21:create"),req).get("formId"),"retry makes no duplicate");
  UUID sup=UUID.fromString(String.valueOf(f.get("subjectId")));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_operations.items WHERE id=? AND record_type='SUPPLIER'",sup));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_operations.procurement_supplier_documents WHERE supplier_id=? AND doc_kind='REGISTRATION'",sup));
  // The recorder cannot approve; the box must be ticked; another person approves once.
  var self=assertThrows(WorkflowViolation.class,()->s.approveSupplier(actor(maker,"m21:qualify"),sup,new ProcurementFormsService.ApprovalRequest(true,null,UUID.randomUUID())));
  assertTrue(self.getMessage().contains("second_person_required"),self.getMessage());
  assertThrows(WorkflowViolation.class,()->s.approveSupplier(actor(checker,"m21:qualify"),sup,new ProcurementFormsService.ApprovalRequest(false,null,UUID.randomUUID())));
  var ac=UUID.randomUUID();
  assertEquals("SIGNED",s.approveSupplier(actor(checker,"m21:qualify"),sup,new ProcurementFormsService.ApprovalRequest(true,null,ac)).get("state"));
  assertEquals("SIGNED",s.approveSupplier(actor(checker,"m21:qualify"),sup,new ProcurementFormsService.ApprovalRequest(true,null,ac)).get("state"),"retry of the approval");
  assertThrows(WorkflowViolation.class,()->s.approveSupplier(actor(checker,"m21:qualify"),sup,new ProcurementFormsService.ApprovalRequest(true,null,UUID.randomUUID())));
  assertTrue(count("SELECT count(*) FROM medicuria_operations.audit_events WHERE facility_id=? AND action LIKE 'PROCUREMENT_FORM_%'",facility)>=2);
  assertTrue(count("SELECT count(*) FROM medicuria_operations.outbox WHERE facility_id=? AND event_type LIKE 'PROCUREMENT_FORM_%'",facility)>=2);
  // The database refuses an edit or delete, even for the admin.
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.procurement_office_forms SET fields='{}'::jsonb WHERE facility_id=?",facility));
  assertThrows(Exception.class,()->admin().update("DELETE FROM medicuria_operations.procurement_office_forms WHERE facility_id=?",facility));
  // The database refuses the recorder as signer when the stamp does not allow it.
  assertThrows(Exception.class,()->admin().update("INSERT INTO medicuria_operations.procurement_office_forms(form_id,cell_id,facility_id,form_kind,subject_id,"
   +"needs_sign,single_person_allowed,state,recorded_by,command_id,signed_by,signed_at,sign_command_id) VALUES(?,?,?,'SUPPLIER_EDIT',?,true,false,'SIGNED',?,?,?,now(),?)",
   UUID.randomUUID(),cell,facility,sup,maker,UUID.randomUUID(),maker,UUID.randomUUID()));
  // Another facility sees nothing.
  assertTrue(s.list(new OperationWorkflow.Actor(checker,cell,UUID.randomUUID(),Set.of("m21:read")),null,null,50).isEmpty());
 }

 @Test void supplierChangeNeedsConfirmationAndARefusalNeedsAReason(){
  ready();var s=svc();
  UUID sup=item("M21","SUPPLIER","SUPPLIER_DRAFT",maker,"{\"title\":\"synthetic supplier\"}");
  var e=s.editSupplier(actor(maker,"m21:create"),sup,new ProcurementFormsService.SupplierEditRequest(null,null,null,"699999999",null,null,null,UUID.randomUUID()));
  assertEquals("PENDING",e.get("state"));
  assertThrows(WorkflowViolation.class,()->s.editSupplier(actor(maker,"m21:create"),sup,new ProcurementFormsService.SupplierEditRequest(null,null,"B",null,null,null,null,UUID.randomUUID())));
  assertThrows(WorkflowViolation.class,()->s.decideSupplierChange(actor(checker,"m21:qualify"),sup,new ProcurementFormsService.DecisionRequest(false," ",UUID.randomUUID())));
  assertEquals("REFUSED",s.decideSupplierChange(actor(checker,"m21:qualify"),sup,new ProcurementFormsService.DecisionRequest(false,"number not verified",UUID.randomUUID())).get("state"));
  var t=s.statementTotal(actor(checker,"m21:match"),sup,new ProcurementFormsService.StatementTotalRequest(125000L,"XAF",UUID.randomUUID()));
  assertEquals(125000L,((Number)t.get("amountMinor")).longValue());
  s.statementTotal(actor(checker,"m21:match"),sup,new ProcurementFormsService.StatementTotalRequest(126000L,"XAF",UUID.randomUUID()));
  assertEquals(2L,count("SELECT count(*) FROM medicuria_operations.procurement_office_forms WHERE subject_id=? AND form_kind='STATEMENT_TOTAL'",sup),"a new figure is a new row");
 }

 /** A supplier loaded from the hospital's earlier list has no registration: it gets one, then the ordinary approval by another person. */
 @Test void aSupplierAlreadyInTheListIsRegisteredWithoutASecondSupplierAndThenApproved(){
  ready();var s=svc();
  UUID loader=UUID.randomUUID(),sup=item("M21","SUPPLIER","SUPPLIER_DRAFT",loader,"{\"title\":\"synthetic listed supplier\"}");
  String status="SELECT count(*) FROM medicuria_operations.items WHERE id=? AND status=?",suppliers="SELECT count(*) FROM medicuria_operations.items WHERE facility_id=? AND record_type='SUPPLIER'";
  long before=count(suppliers,facility);
  assertEquals("invalid_transition",assertThrows(WorkflowViolation.class,()->s.approveSupplier(actor(checker,"m21:qualify"),sup,new ProcurementFormsService.ApprovalRequest(true,null,UUID.randomUUID()))).getMessage(),"nothing to approve yet");
  var req=new ProcurementFormsService.SupplierRegistrationRequest("Gloves",null,"Contact A","600000000",null,"Douala",null,"2040-01-01",UUID.randomUUID());
  assertThrows(WorkflowViolation.class,()->s.registerListedSupplier(actor(maker,"m21:read"),sup,req));
  // Another facility cannot register it.
  assertEquals("supplier_not_found",assertThrows(WorkflowViolation.class,()->s.registerListedSupplier(new OperationWorkflow.Actor(maker,cell,UUID.randomUUID(),Set.of("m21:create")),sup,req)).getMessage());
  var f=s.registerListedSupplier(actor(maker,"m21:create"),sup,req);
  assertEquals("PENDING",f.get("state"));assertEquals(sup.toString(),f.get("subjectId"));
  assertTrue(String.valueOf(f.get("fields")).contains("synthetic listed supplier"),"the name comes from the list");
  assertEquals(f.get("formId"),s.registerListedSupplier(actor(maker,"m21:create"),sup,req).get("formId"),"retry records nothing twice");
  assertEquals("invalid_transition",assertThrows(WorkflowViolation.class,()->s.registerListedSupplier(actor(checker,"m21:create"),sup,
   new ProcurementFormsService.SupplierRegistrationRequest(null,null,null,null,null,null,null,null,UUID.randomUUID()))).getMessage(),"one registration per supplier");
  assertEquals(before,count(suppliers,facility),"no second supplier");
  assertEquals(1L,count(status,sup,"SUPPLIER_DRAFT"),"nothing is approved by registering");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_operations.procurement_supplier_documents WHERE supplier_id=? AND doc_kind='REGISTRATION'",sup));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_operations.audit_events WHERE facility_id=? AND actor_id=? AND command_id=? AND action='PROCUREMENT_FORM_SUPPLIER_REGISTRATION'",facility,maker,req.commandId()));
  assertEquals("second_person_required",assertThrows(WorkflowViolation.class,()->s.approveSupplier(actor(maker,"m21:qualify"),sup,new ProcurementFormsService.ApprovalRequest(true,null,UUID.randomUUID()))).getMessage());
  assertEquals("SIGNED",s.approveSupplier(actor(checker,"m21:qualify"),sup,new ProcurementFormsService.ApprovalRequest(true,null,UUID.randomUUID())).get("state"));
  assertEquals(1L,count(status,sup,"SUPPLIER_QUALIFIED"));
 }

 @Test void anApprovedSupplierCanBeOrderedFromAndASuspensionNeedsAnotherPerson(){
  ready();var s=svc();
  var expired=s.registerSupplier(actor(maker,"m21:create"),new ProcurementFormsService.SupplierRequest("Synthetic Old Papers",null,null,null,null,null,null,null,"2020-01-01",UUID.randomUUID()));
  UUID old=UUID.fromString(String.valueOf(expired.get("subjectId")));
  assertEquals("supplier_documents_expired",assertThrows(WorkflowViolation.class,()->s.approveSupplier(actor(checker,"m21:qualify"),old,new ProcurementFormsService.ApprovalRequest(true,null,UUID.randomUUID()))).getMessage());
  var f=s.registerSupplier(actor(maker,"m21:create"),new ProcurementFormsService.SupplierRequest("Synthetic Supplies Two",null,null,null,null,null,null,null,"2040-01-01",UUID.randomUUID()));
  UUID sup=UUID.fromString(String.valueOf(f.get("subjectId")));
  s.approveSupplier(actor(checker,"m21:qualify"),sup,new ProcurementFormsService.ApprovalRequest(true,null,UUID.randomUUID()));
  String status="SELECT count(*) FROM medicuria_operations.items WHERE id=? AND status=?";
  assertEquals(1L,count(status,sup,"SUPPLIER_QUALIFIED"));
  var stop=new ProcurementFormsService.SupplierStatusRequest("SUPPLIER_SUSPENDED","late three times",UUID.randomUUID());
  UUID third=UUID.randomUUID();
  assertEquals("PENDING",s.requestSupplierStatus(actor(third,"m21:create"),sup,stop).get("state"));
  s.requestSupplierStatus(actor(third,"m21:create"),sup,stop);
  assertEquals(1L,count(status,sup,"SUPPLIER_QUALIFIED"),"nothing changes before the confirmation");
  assertEquals("second_person_required",assertThrows(WorkflowViolation.class,()->s.decideSupplierChange(actor(third,"m21:qualify"),sup,new ProcurementFormsService.DecisionRequest(true,null,UUID.randomUUID()))).getMessage());
  s.decideSupplierChange(actor(checker,"m21:qualify"),sup,new ProcurementFormsService.DecisionRequest(true,null,UUID.randomUUID()));
  assertEquals(1L,count(status,sup,"SUPPLIER_SUSPENDED"));
  s.requestSupplierStatus(actor(third,"m21:create"),sup,new ProcurementFormsService.SupplierStatusRequest("SUPPLIER_QUALIFIED","deliveries are on time",UUID.randomUUID()));
  s.decideSupplierChange(actor(checker,"m21:qualify"),sup,new ProcurementFormsService.DecisionRequest(true,null,UUID.randomUUID()));
  assertEquals(1L,count(status,sup,"SUPPLIER_QUALIFIED"));
  assertEquals(3L,count("SELECT count(*) FROM medicuria_operations.audit_events WHERE item_id=? AND action IN('SUPPLIER_APPROVED','SUPPLIER_SUSPENDED','SUPPLIER_REINSTATED')",sup));
 }

 @Test void contractExtendsForwardOnlyAndEndsOnce(){
  ready();var s=svc();
  UUID sup=item("M21","SUPPLIER","SUPPLIER_QUALIFIED",maker,"{\"title\":\"synthetic supplier\"}");
  UUID ct=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.procurement_supplier_contracts(contract_id,cell_id,facility_id,supplier_id,contract_ref,currency,valid_from,valid_until,recorded_by)"
   +" VALUES(?,?,?,?,?,'XAF','2026-01-01','2026-12-31',?)",ct,cell,facility,sup,"CT-"+ct.toString().substring(0,8),maker);
  var a=actor(checker,"m21:configure");
  assertThrows(WorkflowViolation.class,()->s.extendContract(a,ct,new ProcurementFormsService.ContractExtendRequest("2026-06-30","x",UUID.randomUUID())));
  assertThrows(WorkflowViolation.class,()->s.extendContract(a,ct,new ProcurementFormsService.ContractExtendRequest("2027-12-31"," ",UUID.randomUUID())));
  s.extendContract(a,ct,new ProcurementFormsService.ContractExtendRequest("2027-12-31","renewed",UUID.randomUUID()));
  s.endContract(a,ct,new ProcurementFormsService.ReasonRequest("supplier closed",UUID.randomUUID()));
  assertThrows(WorkflowViolation.class,()->s.endContract(a,ct,new ProcurementFormsService.ReasonRequest("again",UUID.randomUUID())));
  assertThrows(WorkflowViolation.class,()->s.extendContract(a,ct,new ProcurementFormsService.ContractExtendRequest("2028-12-31","late",UUID.randomUUID())));
  assertEquals("2026-12-31",admin().queryForObject("SELECT valid_until::text FROM medicuria_operations.procurement_supplier_contracts WHERE contract_id=?",String.class,ct),
   "the signed contract row is never changed");
 }

 /** Setting M21 supplier_approval_needs_second_person = 0 (V1726): who registered the supplier may approve it, and the audit says so. */
 @Test void onePersonApprovesASupplierOnlyWhenTheHospitalAllowsIt(){
  ready();var s=svc();var both=actor(maker,"m21:create","m21:qualify");
  UUID sup=UUID.fromString(String.valueOf(s.registerSupplier(both,new ProcurementFormsService.SupplierRequest("Synthetic One Keeper",null,null,null,null,null,null,null,"2040-01-01",UUID.randomUUID())).get("subjectId")));
  assertEquals("second_person_required",assertThrows(WorkflowViolation.class,()->s.approveSupplier(both,sup,new ProcurementFormsService.ApprovalRequest(true,null,UUID.randomUUID()))).getMessage());
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M21','supplier_approval_needs_second_person','0'::jsonb,?)",cell,facility,checker);
  assertEquals("SIGNED",s.approveSupplier(both,sup,new ProcurementFormsService.ApprovalRequest(true,null,UUID.randomUUID())).get("state"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_operations.items WHERE id=? AND status='SUPPLIER_QUALIFIED'",sup));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_operations.audit_events WHERE item_id=? AND actor_id=? AND action='SUPPLIER_APPROVED_WITHOUT_SECOND_PERSON'",sup,maker));
 }

 /** An order of 1000 XAF (one line, 10 x 100), goods accepted by {@code maker}, invoice recorded by {@code maker}, ordered by {@code maker}. */
 UUID order(long invoiced){return order(invoiced,maker);}
 UUID order(long invoiced,UUID recorder){
  UUID sup=item("M21","SUPPLIER","SUPPLIER_QUALIFIED",maker,"{\"title\":\"synthetic supplier\"}");
  UUID req=item("M21","REQUISITION","RECEIVED",maker,"{\"title\":\"synthetic requisition\"}");
  var j=admin();String n=req.toString().substring(0,8);
  j.update("INSERT INTO medicuria_operations.procurement_lines(line_id,cell_id,facility_id,item_id,line_no,description,quantity,unit_price_minor,recorded_by) VALUES(?,?,?,?,1,'gloves',10,100,?)",
   UUID.randomUUID(),cell,facility,req,maker);
  j.update("INSERT INTO medicuria_operations.procurement_orders(cell_id,facility_id,item_id,supplier_ref,purchase_ref,amount_minor,currency,state) VALUES(?,?,?,?,?,1000,'XAF','RECEIVED')",
   cell,facility,req,sup.toString(),"PO-"+n);
  j.update("INSERT INTO medicuria_operations.audit_events(event_id,cell_id,facility_id,item_id,module_id,action,from_status,to_status,item_version,actor_id,command_id,field_digest)"
   +" VALUES(?,?,?,?,'M21','ORDER','APPROVED','ORDERED',1,?,?,repeat('a',64))",UUID.randomUUID(),cell,facility,req,maker,UUID.randomUUID());
  UUID rc=UUID.randomUUID();
  j.update("INSERT INTO medicuria_operations.procurement_receipts(receipt_id,cell_id,facility_id,item_id,receipt_ref,payload_digest,received_by) VALUES(?,?,?,?,?,repeat('b',64),?)",
   rc,cell,facility,req,"GRN-"+n,maker);
  // This order is written as received from the start; the service never adds a first delivery to a closed order (V1953).
  j.execute("ALTER TABLE medicuria_operations.procurement_receipt_lines DISABLE TRIGGER m21_not_more_than_ordered");
  j.update("INSERT INTO medicuria_operations.procurement_receipt_lines(receipt_id,cell_id,facility_id,item_id,line_no,quantity_received,quantity_accepted,condition_code) VALUES(?,?,?,?,1,10,10,'GOOD')",
   rc,cell,facility,req);
  j.execute("ALTER TABLE medicuria_operations.procurement_receipt_lines ENABLE TRIGGER m21_not_more_than_ordered");
  j.update("INSERT INTO medicuria_operations.procurement_invoices(invoice_id,cell_id,facility_id,item_id,invoice_ref,amount_minor,currency,recorded_by) VALUES(?,?,?,?,?,?,'XAF',?)",
   UUID.randomUUID(),cell,facility,req,"INV-"+n,invoiced,recorder);
  return req;
 }

 @Test void threeWayMatchIsDecidedBySomeoneElseWithinTheToleranceAndOnce(){
  ready();var s=svc();
  UUID ok=order(1010),off=order(1500);
  var self=assertThrows(WorkflowViolation.class,()->s.match(actor(maker,"m21:match"),ok,new ProcurementFormsService.MatchRequest(null,UUID.randomUUID())));
  assertTrue(self.getMessage().contains("match_segregation_denied")||self.getMessage().contains("second_person_required"),self.getMessage());
  var m=s.match(actor(checker,"m21:match"),ok,new ProcurementFormsService.MatchRequest("ok",UUID.randomUUID()));
  assertTrue(String.valueOf(m.get("fields")).contains("\"MATCHED\""),String.valueOf(m.get("fields")));
  assertEquals(true,m.get("paymentMayFollow"));
  assertTrue(stands(ok),"the match of the invoice page opens the payment (V1794)");
  assertThrows(WorkflowViolation.class,()->s.match(actor(checker,"m21:match"),ok,new ProcurementFormsService.MatchRequest(null,UUID.randomUUID())));
  var d=s.match(actor(checker,"m21:match"),off,new ProcurementFormsService.MatchRequest(null,UUID.randomUUID()));
  assertTrue(String.valueOf(d.get("fields")).contains("\"DIFFERENCE\""),String.valueOf(d.get("fields")));
  assertFalse(d.containsKey("paymentMayFollow"));assertFalse(stands(off));
 }
 boolean stands(UUID order){return admin().queryForObject("SELECT medicuria_operations.m21_invoice_match_stands(?,?,?)",Boolean.class,cell,facility,order);}

 /** supplier_invoice_needs_second_person: with 0 the person who recorded the invoice may match it, and the audit record says so. */
 @Test void theInvoiceRecorderMatchesOnlyWhenTheHospitalSaysSo(){
  ready();var s=svc();UUID recorder=UUID.randomUUID(),order=order(1000,recorder);
  assertEquals("second_person_required",assertThrows(WorkflowViolation.class,()->s.match(actor(recorder,"m21:match"),order,new ProcurementFormsService.MatchRequest(null,UUID.randomUUID()))).getMessage());
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M21','supplier_invoice_needs_second_person','0'::jsonb,?)",cell,facility,checker);
  assertEquals(true,s.match(actor(recorder,"m21:match"),order,new ProcurementFormsService.MatchRequest(null,UUID.randomUUID())).get("paymentMayFollow"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_operations.audit_events WHERE facility_id=? AND action='INVOICE_MATCHED_WITHOUT_SECOND_PERSON'",facility));
 }

 @Test void orderIsApprovedOnceBySomeoneElseAndCannotBeCancelledAfterReceipt(){
  ready();var s=svc();
  UUID o=order(1000);
  assertThrows(WorkflowViolation.class,()->s.decideOrder(actor(maker,"m21:approve"),o,new ProcurementFormsService.DecisionRequest(true,null,UUID.randomUUID())));
  assertThrows(WorkflowViolation.class,()->s.decideOrder(actor(checker,"m21:approve"),o,new ProcurementFormsService.DecisionRequest(false,"",UUID.randomUUID())));
  var cmd=UUID.randomUUID();
  var a=s.decideOrder(actor(checker,"m21:approve"),o,new ProcurementFormsService.DecisionRequest(true,null,cmd));
  assertEquals(a.get("formId"),s.decideOrder(actor(checker,"m21:approve"),o,new ProcurementFormsService.DecisionRequest(true,null,cmd)).get("formId"));
  assertThrows(WorkflowViolation.class,()->s.decideOrder(actor(UUID.randomUUID(),"m21:approve"),o,new ProcurementFormsService.DecisionRequest(false,"late",UUID.randomUUID())));
  var c=assertThrows(WorkflowViolation.class,()->s.cancelOrder(actor(maker,"m21:order"),o,new ProcurementFormsService.ReasonRequest("no longer needed",UUID.randomUUID())));
  assertTrue(c.getMessage().contains("order_received"),c.getMessage());
 }

 @Test void requisitionIsRecordedWithItsLinesAndARetryMakesNoDuplicate(){
  ready();var s=svc();
  UUID gloves=item("M22","STOCK_ITEM","AVAILABLE",maker,"{\"title\":\"Gloves\",\"sku\":\"GLV-1\",\"unit\":\"box\",\"stockClass\":\"GENERAL_SUPPLIES\"}");
  var cmd=UUID.randomUUID();
  var r=new ProcurementFormsService.RequisitionRequest(gloves,5L,2500L,null,null,null,"below reorder level","XAF",cmd);
  assertThrows(WorkflowViolation.class,()->s.newRequisition(actor(maker,"m21:create"),
   new ProcurementFormsService.RequisitionRequest(gloves,5L,2500L,null,3L,null,"x","XAF",UUID.randomUUID())));
  var out=s.newRequisition(actor(maker,"m21:create"),r);
  assertEquals(12500L,((Number)out.get("amountMinor")).longValue());
  assertEquals(out.get("itemId"),s.newRequisition(actor(maker,"m21:create"),r).get("itemId"),"retry makes no duplicate");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_operations.procurement_lines WHERE item_id=?::uuid",out.get("itemId")));
 }

 /** A person without a department names the one that pays in the same form: the requisition goes to its approver at once, never as a draft. */
 @Test void requisitionWithTheDepartmentThatPaysIsSentAtOnce(){
  ready();var s=svc();
  UUID gloves=item("M22","STOCK_ITEM","AVAILABLE",maker,"{\"title\":\"Gloves\",\"sku\":\"GLV-D\",\"unit\":\"box\",\"stockClass\":\"GENERAL_SUPPLIES\"}");
  admin().update("INSERT INTO medicuria_operations.procurement_budgets(cell_id,facility_id,cost_centre,currency,limit_minor) VALUES(?,?,'WARD_PAYS','XAF',100000)",cell,facility);
  var buyer=actor(maker,"m21:create","m21:submit");
  var sent=new ProcurementFormsService.RequisitionRequest(gloves,5L,2500L,null,null,null,"below reorder level","XAF","WARD_PAYS",UUID.randomUUID());
  var out=s.newRequisition(buyer,sent);
  assertEquals("SUBMITTED",out.get("status"));assertEquals("WARD_PAYS",out.get("costCentre"));
  // A retry after a lost reply answers the same requisition, although its lines are frozen by now.
  var again=s.newRequisition(buyer,sent);
  assertEquals(out.get("itemId"),again.get("itemId"));assertEquals("SUBMITTED",again.get("status"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_operations.procurement_lines WHERE item_id=?::uuid",out.get("itemId")));
  assertThrows(WorkflowViolation.class,()->s.newRequisition(buyer,
   new ProcurementFormsService.RequisitionRequest(gloves,5L,2500L,null,null,null,"below reorder level","XAF","NOT_A_DEPARTMENT",UUID.randomUUID())));
 }

 /** Packs keep the purchase unit, so that a delivery of 5 boxes of 100 becomes 500 pieces. */
 @Test void requisitionInPacksIsRecordedInThePurchaseUnit(){
  ready();var s=svc();
  UUID gloves=item("M22","STOCK_ITEM","AVAILABLE",maker,"{\"title\":\"Gloves\",\"sku\":\"GLV-2\",\"unit\":\"piece\",\"stockClass\":\"GENERAL_SUPPLIES\"}");
  admin().update("INSERT INTO medicuria_operations.stock_item_profiles(cell_id,facility_id,item_id,purchase_unit,issue_unit,pack_factor,updated_by) VALUES(?,?,?,'box','piece',100,?)",
   cell,facility,gloves,maker);
  var out=s.newRequisition(actor(maker,"m21:create"),new ProcurementFormsService.RequisitionRequest(gloves,5L,2500L,null,null,null,"below reorder level","XAF",UUID.randomUUID()));
  assertEquals("box",admin().queryForObject("SELECT unit FROM medicuria_operations.procurement_lines WHERE item_id=?::uuid",String.class,out.get("itemId")));
 }

 /** The drawn requisition names no supplier: the order follows the supplier of the chosen quotation. */
 @Test void orderFollowsTheChosenQuotationWhenTheRequisitionNamesNoSupplier(){
  ready();var s=svc();
  UUID sup=item("M21","SUPPLIER","SUPPLIER_QUALIFIED",maker,"{\"title\":\"synthetic supplier\"}");
  UUID req=item("M21","REQUISITION","APPROVED",maker,"{\"title\":\"synthetic requisition\",\"currency\":\"XAF\",\"amountMinor\":1000}");
  s.addQuotation(actor(maker,"m21:create"),req,new ProcurementFormsService.QuotationRequest(sup,1000L,"XAF",3,true,UUID.randomUUID()));
  var record=new OperationWorkflow.Item(req,cell,facility,"M21","REQUISITION","APPROVED",1,maker,maker,Map.of("currency","XAF","amountMinor",1000L));
  assertEquals("supplier_not_chosen",assertThrows(WorkflowViolation.class,()->ProcurementGuards.requireQuotationIfCollected(admin(),record,1000L)).getMessage());
  s.chooseQuotation(actor(maker,"m21:order"),req,new ProcurementFormsService.ChoiceRequest(sup,"lowest price",null,null,UUID.randomUUID()));
  assertDoesNotThrow(()->ProcurementGuards.requireQuotationIfCollected(admin(),record,1000L));
  assertEquals("quotation_mismatch",assertThrows(WorkflowViolation.class,()->ProcurementGuards.requireQuotationIfCollected(admin(),record,999L)).getMessage());
 }

 /** Budgets page: spent is the accepted deliveries, on order is what has not come, and spent is empty while nothing came. */
 /** The three-way list knows the match of the invoice page, and the invoice list shows what stayed accepted, not the figure of the day of the match. */
 @Test void bothKindsOfMatchCountAndTheInvoiceShowsWhatStayedAccepted(){
  ready();var s=svc();
  DataSource ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  var jdbc=new JdbcTemplate(ds);
  var office=new ProcurementOfficeService(new OperationsStore(jdbc,JsonMapper.builder().build(),new DataSourceTransactionManager(ds),"medicuria_operations_runtime"),jdbc,StockOfficeCommandsPgTest.TEST_ZONE);
  UUID onPage=order(1000),off=order(1500),waiting=order(1000);
  s.match(actor(checker,"m21:match"),onPage,new ProcurementFormsService.MatchRequest(null,UUID.randomUUID()));
  s.match(actor(checker,"m21:match"),off,new ProcurementFormsService.MatchRequest(null,UUID.randomUUID()));
  var states=new java.util.HashMap<String,Object>();
  office.threeWay(actor(checker,"m21:read"),100).forEach(r->states.put(String.valueOf(r.get("itemId")),r.get("matchState")));
  assertEquals("MATCHED",states.get(onPage.toString()));assertEquals("DIFFERENCE",states.get(off.toString()));assertEquals("WAITING",states.get(waiting.toString()));
  var inv=office.invoices(actor(checker,"m21:read"),100).stream().filter(r->onPage.toString().equals(r.get("itemId"))).findFirst().orElseThrow();
  assertEquals(1000L,((Number)inv.get("acceptedMinor")).longValue());
 }
 @Test void budgetsShowWhatWasReceivedAndWhatIsStillOnOrder(){
  ready();var j=admin();
  DataSource ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  var jdbc=new JdbcTemplate(ds);
  var office=new ProcurementOfficeService(new OperationsStore(jdbc,JsonMapper.builder().build(),new DataSourceTransactionManager(ds),"medicuria_operations_runtime"),jdbc,StockOfficeCommandsPgTest.TEST_ZONE);
  UUID received=order(1000),waiting=item("M21","REQUISITION","ORDERED",maker,"{\"title\":\"synthetic requisition\"}");
  for(Object[] c:new Object[][]{{"SPENT",received,1000L},{"SPENT",waiting,500L}}){
   j.update("INSERT INTO medicuria_operations.procurement_budgets(cell_id,facility_id,cost_centre,currency,limit_minor,committed_minor) VALUES(?,?,?,'XAF',5000,1500) ON CONFLICT DO NOTHING",cell,facility,c[0]);
   j.update("INSERT INTO medicuria_operations.procurement_budget_commitments(commitment_id,cell_id,facility_id,item_id,cost_centre,currency,amount_minor,committed_by) VALUES(?,?,?,?,?,'XAF',?,?)",
    UUID.randomUUID(),cell,facility,c[1],c[0],c[2],maker);
  }
  j.update("INSERT INTO medicuria_operations.procurement_budgets(cell_id,facility_id,cost_centre,currency,limit_minor,committed_minor) VALUES(?,?,'UNUSED','XAF',900,0)",cell,facility);
  var rows=office.budgets(actor(checker,"m21:read"),100);
  var spent=rows.stream().filter(r->"SPENT".equals(r.get("costCentre"))).findFirst().orElseThrow();
  assertEquals(1000L,((Number)spent.get("spentMinor")).longValue());
  assertEquals(500L,((Number)spent.get("onOrderMinor")).longValue());
  assertEquals(3500L,((Number)spent.get("remainingMinor")).longValue());
  assertNull(rows.stream().filter(r->"UNUSED".equals(r.get("costCentre"))).findFirst().orElseThrow().get("spentMinor"),"nothing received is empty, not zero");
  assertThrows(WorkflowViolation.class,()->office.budgets(actor(checker,"m22:read"),100));
 }

 @Test void cancellingAnOrderGivesItsBudgetBackThroughAnAppendOnlyRelease(){
  ready();var s=svc();
  UUID sup=item("M21","SUPPLIER","SUPPLIER_QUALIFIED",maker,"{\"title\":\"synthetic supplier\"}");
  UUID req=item("M21","REQUISITION","ORDERED",maker,"{\"title\":\"synthetic requisition\"}");
  String centre="CC-"+req.toString().substring(0,8);var j=admin();
  j.update("INSERT INTO medicuria_operations.procurement_budgets(cell_id,facility_id,cost_centre,currency,limit_minor,committed_minor) VALUES(?,?,?,'XAF',5000,1000)",cell,facility,centre);
  j.update("INSERT INTO medicuria_operations.procurement_orders(cell_id,facility_id,item_id,supplier_ref,purchase_ref,amount_minor,currency) VALUES(?,?,?,?,?,1000,'XAF')",
   cell,facility,req,sup.toString(),"PO-"+req.toString().substring(0,8));
  j.update("INSERT INTO medicuria_operations.procurement_budget_commitments(commitment_id,cell_id,facility_id,item_id,cost_centre,currency,amount_minor,committed_by) VALUES(?,?,?,?,?,'XAF',1000,?)",
   UUID.randomUUID(),cell,facility,req,centre,maker);
  s.cancelOrder(actor(checker,"m21:order"),req,new ProcurementFormsService.ReasonRequest("not needed",UUID.randomUUID()));
  assertEquals(1000L,count("SELECT released_minor FROM medicuria_operations.procurement_budgets WHERE facility_id=? AND cost_centre=?",facility,centre));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_operations.procurement_budget_releases WHERE item_id=?",req));
  assertThrows(Exception.class,()->admin().update("DELETE FROM medicuria_operations.procurement_budget_releases WHERE item_id=?",req));
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.procurement_budgets SET released_minor=0 WHERE facility_id=?",facility));
 }
 /** A rejected order cannot be cancelled any more, so the rejection itself gives its budget back, once. */
 @Test void rejectingAnOrderGivesItsBudgetBack(){
  ready();var s=svc();
  UUID sup=item("M21","SUPPLIER","SUPPLIER_QUALIFIED",maker,"{\"title\":\"synthetic supplier\"}");
  UUID req=item("M21","REQUISITION","ORDERED",maker,"{\"title\":\"synthetic requisition\"}");
  String centre="CC-"+req.toString().substring(0,8);var j=admin();
  j.update("INSERT INTO medicuria_operations.procurement_budgets(cell_id,facility_id,cost_centre,currency,limit_minor,committed_minor) VALUES(?,?,?,'XAF',5000,1000)",cell,facility,centre);
  j.update("INSERT INTO medicuria_operations.procurement_orders(cell_id,facility_id,item_id,supplier_ref,purchase_ref,amount_minor,currency) VALUES(?,?,?,?,?,1000,'XAF')",
   cell,facility,req,sup.toString(),"PO-"+req.toString().substring(0,8));
  j.update("INSERT INTO medicuria_operations.procurement_budget_commitments(commitment_id,cell_id,facility_id,item_id,cost_centre,currency,amount_minor,committed_by) VALUES(?,?,?,?,?,'XAF',1000,?)",
   UUID.randomUUID(),cell,facility,req,centre,maker);
  var no=new ProcurementFormsService.DecisionRequest(false,"too expensive",UUID.randomUUID());
  s.decideOrder(actor(checker,"m21:approve"),req,no);s.decideOrder(actor(checker,"m21:approve"),req,no);
  assertEquals(1000L,count("SELECT released_minor FROM medicuria_operations.procurement_budgets WHERE facility_id=? AND cost_centre=?",facility,centre));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_operations.procurement_budget_releases WHERE item_id=?",req));
 }
 /** Lines after the second one (moreLines): each is its own line of the requisition; one item on two lines is refused. */
 @Test void requisitionTakesMoreThanTwoLines(){
  ready();var s=svc();
  UUID a=item("M22","STOCK_ITEM","AVAILABLE",maker,"{\"title\":\"Gloves\",\"sku\":\"GLV-M1\",\"unit\":\"box\",\"stockClass\":\"GENERAL_SUPPLIES\"}");
  UUID b=item("M22","STOCK_ITEM","AVAILABLE",maker,"{\"title\":\"Gauze\",\"sku\":\"GLV-M2\",\"unit\":\"box\",\"stockClass\":\"GENERAL_SUPPLIES\"}");
  UUID c=item("M22","STOCK_ITEM","AVAILABLE",maker,"{\"title\":\"Syringes\",\"sku\":\"GLV-M3\",\"unit\":\"box\",\"stockClass\":\"GENERAL_SUPPLIES\"}");
  UUID d=item("M22","STOCK_ITEM","AVAILABLE",maker,"{\"title\":\"Masks\",\"sku\":\"GLV-M4\",\"unit\":\"box\",\"stockClass\":\"GENERAL_SUPPLIES\"}");
  var twice=new ProcurementFormsService.RequisitionRequest(a,5L,2500L,b,2L,1000L,"low","XAF",null,
   List.of(new ProcurementFormsService.RequisitionLine(a,1L,100L)),UUID.randomUUID());
  assertEquals("invalid_lines",assertThrows(WorkflowViolation.class,()->s.newRequisition(actor(maker,"m21:create"),twice)).getMessage());
  var cmd=UUID.randomUUID();
  var r=new ProcurementFormsService.RequisitionRequest(a,5L,2500L,b,2L,1000L,"low","XAF",null,
   List.of(new ProcurementFormsService.RequisitionLine(c,3L,400L),new ProcurementFormsService.RequisitionLine(d,1L,300L)),cmd);
  var out=s.newRequisition(actor(maker,"m21:create"),r);
  assertEquals(16000L,((Number)out.get("amountMinor")).longValue());
  assertEquals(4L,count("SELECT count(*) FROM medicuria_operations.procurement_lines WHERE item_id=?::uuid",out.get("itemId")));
  assertEquals(out.get("itemId"),s.newRequisition(actor(maker,"m21:create"),r).get("itemId"),"retry makes no duplicate");
  assertEquals(4L,count("SELECT count(*) FROM medicuria_operations.procurement_lines WHERE item_id=?::uuid",out.get("itemId")));
 }

 /** Who may raise a requisition is the hospital's pick of jobs (M21 stock_requisition_jobs): shipped with the head of the stores, who holds no m21:create. */
 @Test void aPickedJobRaisesARequisitionAndOneNotPickedIsRefused(){
  ready();var s=svc();
  UUID gloves=item("M22","STOCK_ITEM","AVAILABLE",maker,"{\"title\":\"Gloves\",\"sku\":\"GLV-P1\",\"unit\":\"box\",\"stockClass\":\"GENERAL_SUPPLIES\"}");
  var head=actor(maker,"m22:read","m22:approve","m22:receive","m21:read");
  var reader=actor(UUID.randomUUID(),"m22:read","m21:read");
  assertEquals("capability_denied",assertThrows(WorkflowViolation.class,()->s.newRequisition(reader,
   new ProcurementFormsService.RequisitionRequest(gloves,1L,2500L,null,null,null,"low","XAF",UUID.randomUUID()))).getMessage());
  var out=s.newRequisition(head,new ProcurementFormsService.RequisitionRequest(gloves,2L,2500L,null,null,null,"low","XAF",UUID.randomUUID()));
  assertEquals(5000L,((Number)out.get("amountMinor")).longValue());
  // The hospital takes the head of the stores out of the pick: refused from then on.
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M21','stock_requisition_jobs',?::jsonb,?)",
   cell,facility,"\"PROCUREMENT_OFFICER\"",maker);
  assertEquals("capability_denied",assertThrows(WorkflowViolation.class,()->s.newRequisition(head,
   new ProcurementFormsService.RequisitionRequest(gloves,3L,2500L,null,null,null,"low","XAF",UUID.randomUUID()))).getMessage());
  assertEquals("capability_denied",assertThrows(WorkflowViolation.class,()->s.newRequisition(actor(maker,"m21:create"),
   new ProcurementFormsService.RequisitionRequest(gloves,3L,2500L,null,null,null,"low","XAF",UUID.randomUUID()))).getMessage());
  s.newRequisition(actor(maker,"m21:create","m21:order"),new ProcurementFormsService.RequisitionRequest(gloves,3L,2500L,null,null,null,"low","XAF",UUID.randomUUID()));
 }
}
