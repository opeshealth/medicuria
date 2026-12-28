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

/** M21 quotations, conflict declarations, returns, supplier documents, reports against real PostgreSQL (restricted role). */
final class ProcurementExtPgTest {
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID();
 private final UUID officer=UUID.randomUUID(),approver=UUID.randomUUID(),clerk=UUID.randomUUID();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private final DataSource ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private OperationsStore store(){
  return new OperationsStore(new JdbcTemplate(ds),JsonMapper.builder().build(),
   new DataSourceTransactionManager(ds),"medicuria_operations_runtime");
 }
 private OperationWorkflow.Actor actor(UUID id,UUID c,UUID f,String...perms){return new OperationWorkflow.Actor(id,c,f,Set.of(perms));}
 private OperationWorkflow.Actor officer(){return actor(officer,cell,facility,"m21:create","m21:submit","m21:order","m21:receive","m21:close","m21:read");}
 private OperationWorkflow.Actor approver(){return actor(approver,cell,facility,"m21:qualify","m21:approve","m21:match","m21:read");}
 private static Map<String,Object> data(Object...kv){
  Map<String,Object> m=new LinkedHashMap<>();
  for(int i=0;i<kv.length;i+=2)m.put((String)kv[i],kv[i+1]);
  return m;
 }
 private OperationWorkflow.Item create(OperationsStore s,String type,OperationWorkflow.Actor a,Map<String,Object> f){
  return s.create(a,"M21",new OperationsApi.NewItem(type,f,UUID.randomUUID()));
 }
 private OperationWorkflow.Item next(OperationsStore s,OperationWorkflow.Item i,String action,OperationWorkflow.Actor a,Map<String,Object> f){
  return s.transition(a,"M21",i.id(),new OperationsApi.TransitionItem(action,i.version(),f,UUID.randomUUID()));
 }
 private void evidence(UUID item,String action,long version,String kind,String ref){
  admin().update("INSERT INTO medicuria_operations.external_evidence "+
   "(evidence_id,cell_id,facility_id,item_id,for_action,expected_version,evidence_kind,external_ref,issuer_ref,"+
   "approver_id,valid_from,valid_until,digest_sha256) VALUES(?,?,?,?,?,?,?,?,?,?,"+
   "clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 hour',repeat('c',64))",
   UUID.randomUUID(),cell,facility,item,action,version,kind,ref,"external-protocol-synthetic",approver);
 }
 private OperationWorkflow.Item supplier(OperationsStore s){
  String q="QUAL-"+UUID.randomUUID().toString().substring(0,8);
  var sup=create(s,"SUPPLIER",officer(),data("title","Synthetic supplier","registrationRef","RC-1","taxRef","NIU-1","qualificationRef",q));
  evidence(sup.id(),"QUALIFY",1,"supplier_qualified",q);
  return next(s,sup,"QUALIFY",approver(),Map.of());
 }
 private static void denied(String code,Runnable r){
  assertEquals(code,assertThrows(WorkflowViolation.class,r::run).getMessage());
 }
 private OperationWorkflow.Item submitted(OperationsStore s,ProcurementService p,OperationWorkflow.Item sup,String centre){
  var r=create(s,"REQUISITION",officer(),data("title","Synthetic purchase","supplierRef",sup.id().toString(),
   "amountMinor",1000,"currency","XAF","costCentre",centre));
  p.recordLines(officer(),r.id(),new ProcurementService.LinesRequest(
   List.of(new ProcurementService.LineInput(1,"Item",10,100)),UUID.randomUUID()));
  return next(s,r,"SUBMIT",officer(),Map.of());
 }
 private static String ref(String p){return p+"-"+UUID.randomUUID().toString().substring(0,8);}

 /** Opening a requisition must not wait while somebody records a receipt or an invoice on it. */
 @Test void aRequisitionIsShownWhileItIsLocked()throws Exception{
  ready();var s=store();var p=new ProcurementService(s,new JdbcTemplate(ds));var x=new ProcurementExtService(s,new JdbcTemplate(ds),p);
  UUID id=submitted(s,p,supplier(s),"cc-"+UUID.randomUUID()).id();
  try(var writer=admin().getDataSource().getConnection();var lock=writer.prepareStatement("SELECT 1 FROM medicuria_operations.items WHERE id=? FOR UPDATE")){
   writer.setAutoCommit(false);lock.setObject(1,id);assertTrue(lock.executeQuery().next());
   var limit=java.time.Duration.ofSeconds(10);
   assertEquals("SUBMITTED",assertTimeoutPreemptively(limit,()->p.read(officer(),id)).get("status"));
   assertTrue(assertTimeoutPreemptively(limit,()->x.listQuotations(officer(),id)).isEmpty());
   assertTrue(assertTimeoutPreemptively(limit,()->x.listDeclarations(officer(),id)).isEmpty());
   assertNotNull(assertTimeoutPreemptively(limit,()->x.listReturns(officer(),id)));
   writer.rollback();
  }
 }
 @Test void quotationsConflictDeclarationsAndOrderGate(){
  ready();var s=store();var p=new ProcurementService(s,new JdbcTemplate(ds));var x=new ProcurementExtService(s,new JdbcTemplate(ds),p);
  String centre="cc-"+UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.procurement_budgets (cell_id,facility_id,cost_centre,currency,limit_minor) VALUES(?,?,?,?,?)",
   cell,facility,centre,"XAF",1_000_000L);
  var sup=supplier(s);var other=supplier(s);
  var r=submitted(s,p,sup,centre);
  String valid=LocalDate.now().plusDays(30).toString();
  String q1=ref("Q");
  var req=new ProcurementExtService.QuotationRequest(other.id(),q1,900,"XAF",valid,UUID.randomUUID());
  assertEquals(1,x.recordQuotation(officer(),r.id(),req).size());
  assertEquals(1,x.recordQuotation(officer(),r.id(),req).size()); // idempotent replay
  denied("quotation_conflict",()->x.recordQuotation(officer(),r.id(),new ProcurementExtService.QuotationRequest(other.id(),q1,901,"XAF",valid,UUID.randomUUID())));
  denied("supplier_not_found",()->x.recordQuotation(officer(),r.id(),new ProcurementExtService.QuotationRequest(UUID.randomUUID(),ref("Q"),1,"XAF",valid,UUID.randomUUID())));
  denied("invalid_quotation",()->x.recordQuotation(officer(),r.id(),new ProcurementExtService.QuotationRequest(sup.id(),ref("Q"),-1,"XAF",valid,UUID.randomUUID())));
  denied("invalid_date",()->x.recordQuotation(officer(),r.id(),new ProcurementExtService.QuotationRequest(sup.id(),ref("Q"),1,"XAF","soon",UUID.randomUUID())));
  denied("capability_denied",()->x.recordQuotation(actor(clerk,cell,facility,"m21:read"),r.id(),req));
  assertThrows(WorkflowViolation.class,()->x.listQuotations(actor(officer,UUID.randomUUID(),UUID.randomUUID(),"m21:read"),r.id())); // tenant isolation
  // approver declaring a conflict cannot approve
  denied("invalid_declaration",()->x.declareConflict(approver(),r.id(),new ProcurementExtService.ConflictRequest(true,"",UUID.randomUUID())));
  x.declareConflict(approver(),r.id(),new ProcurementExtService.ConflictRequest(true,"Family member owns supplier",UUID.randomUUID()));
  denied("declaration_conflict",()->x.declareConflict(approver(),r.id(),new ProcurementExtService.ConflictRequest(false,"",UUID.randomUUID())));
  denied("conflict_of_interest_declared",()->next(s,r,"APPROVE",approver(),Map.of()));
  // another approver may approve; order must follow a valid quotation of the chosen supplier
  var approver2=actor(UUID.randomUUID(),cell,facility,"m21:approve","m21:read");
  var approved=next(s,r,"APPROVE",approver2,Map.of());
  denied("quotation_mismatch",()->next(s,approved,"ORDER",officer(),Map.of("purchaseRef",ref("PO")))); // only another supplier quoted
  x.recordQuotation(officer(),approved.id(),new ProcurementExtService.QuotationRequest(sup.id(),ref("Q"),999,"XAF",valid,UUID.randomUUID()));
  denied("quotation_mismatch",()->next(s,approved,"ORDER",officer(),Map.of("purchaseRef",ref("PO")))); // amount differs from requisition
  admin().update("DELETE FROM medicuria_operations.procurement_quotations WHERE item_id=? AND supplier_ref=?",approved.id(),sup.id());
  x.recordQuotation(officer(),approved.id(),new ProcurementExtService.QuotationRequest(sup.id(),ref("Q"),1000,"XAF",valid,UUID.randomUUID()));
  var ordered=next(s,approved,"ORDER",officer(),Map.of("purchaseRef",ref("PO")));
  assertEquals("ORDERED",ordered.status());
  denied("quotations_closed",()->x.recordQuotation(officer(),ordered.id(),new ProcurementExtService.QuotationRequest(sup.id(),ref("Q"),1,"XAF",valid,UUID.randomUUID())));
  assertEquals(2,x.listQuotations(officer(),ordered.id()).size());
  // append-only for the runtime role
  assertThrows(Exception.class,()->new JdbcTemplate(ds).update("DELETE FROM medicuria_operations.procurement_quotations"));

  // returns: only after receipt, never more than accepted, idempotent by reference
  String grn=ref("GRN");
  denied("nothing_received",()->x.recordReturn(officer(),ordered.id(),new ProcurementExtService.ReturnRequest(ref("RTV"),1,1,"DAMAGED",UUID.randomUUID())));
  p.recordReceipt(officer(),ordered.id(),new ProcurementService.ReceiptRequest(grn,
   List.of(new ProcurementService.ReceiptLineInput(1,10,8,"DAMAGED")),UUID.randomUUID()));
  evidence(ordered.id(),"RECEIVE",ordered.version(),"purchase_receipt",grn);
  var received=next(s,ordered,"RECEIVE",officer(),Map.of("receiptRef",grn));
  String rtv=ref("RTV");
  var rr=new ProcurementExtService.ReturnRequest(rtv,1,5,"DAMAGED",UUID.randomUUID());
  x.recordReturn(officer(),received.id(),rr);
  assertEquals(1,((List<?>)x.recordReturn(officer(),received.id(),rr).get("returns")).size());
  denied("return_ref_conflict",()->x.recordReturn(officer(),received.id(),new ProcurementExtService.ReturnRequest(rtv,1,4,"DAMAGED",UUID.randomUUID())));
  denied("over_return",()->x.recordReturn(officer(),received.id(),new ProcurementExtService.ReturnRequest(ref("RTV"),1,4,"QUALITY",UUID.randomUUID())));
  denied("invalid_return",()->x.recordReturn(officer(),received.id(),new ProcurementExtService.ReturnRequest(ref("RTV"),1,1,"BOGUS",UUID.randomUUID())));
  denied("return_line_unknown",()->x.recordReturn(officer(),received.id(),new ProcurementExtService.ReturnRequest(ref("RTV"),7,1,"OTHER",UUID.randomUUID())));
  x.recordReturn(officer(),received.id(),new ProcurementExtService.ReturnRequest(ref("RTV"),1,3,"EXCESS",UUID.randomUUID()));

  // supplier documents with expiry, qualifier permission, record-type check
  String doc=ref("DOC");
  var dr=new ProcurementExtService.SupplierDocRequest("QUALIFICATION",doc,LocalDate.now().minusDays(1).toString(),UUID.randomUUID());
  var docs=x.recordSupplierDocument(approver(),sup.id(),dr);
  assertEquals(Boolean.TRUE,docs.getFirst().get("expired"));
  assertEquals(1,x.recordSupplierDocument(approver(),sup.id(),dr).size());
  denied("document_conflict",()->x.recordSupplierDocument(approver(),sup.id(),new ProcurementExtService.SupplierDocRequest("TAX",doc,valid,UUID.randomUUID())));
  denied("capability_denied",()->x.recordSupplierDocument(officer(),sup.id(),dr));
  denied("not_found",()->x.recordSupplierDocument(approver(),received.id(),dr)); // a requisition is not a supplier
  denied("invalid_document",()->x.recordSupplierDocument(approver(),sup.id(),new ProcurementExtService.SupplierDocRequest("NOPE",ref("D"),valid,UUID.randomUUID())));

  // report is scoped and read-only
  var rep=x.report(officer());
  assertTrue(((Number)rep.get("returnsTotal")).longValue()>=2);
  assertTrue(((Number)rep.get("supplierDocumentsExpired")).longValue()>=1);
  var foreign=x.report(actor(officer,UUID.randomUUID(),UUID.randomUUID(),"m21:read"));
  assertEquals(0L,((Number)foreign.get("returnsTotal")).longValue());
  assertTrue(((List<?>)foreign.get("budgets")).isEmpty());
 }
}
