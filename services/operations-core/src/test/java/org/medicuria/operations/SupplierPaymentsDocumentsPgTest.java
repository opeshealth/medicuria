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

/** V620 supplier payments and documents on real PostgreSQL with the restricted NOBYPASSRLS runtime role. Synthetic fixtures only. */
final class SupplierPaymentsDocumentsPgTest {
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),recorder=UUID.randomUUID(),payer=UUID.randomUUID();
 void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 ProcurementOfficeService svc(){
  DataSource ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
   System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  return new ProcurementOfficeService(new OperationsStore(new JdbcTemplate(ds),JsonMapper.builder().build(),
   new DataSourceTransactionManager(ds),"medicuria_operations_runtime"),new JdbcTemplate(ds));
 }
 OperationWorkflow.Actor actor(UUID u,String...g){return new OperationWorkflow.Actor(u,cell,facility,Set.of(g));}
 UUID item(String type,String status,String fields){
  UUID id=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) "+
   "VALUES(?,?,?,'M21',?,?,1,?,?,?::jsonb)",id,cell,facility,type,status,recorder,recorder,fields);
  return id;
 }
 /** A supplier with one received order and a matched 1000 XAF invoice recorded by {@code recorder}. Returns {supplierId, invoiceRef}. */
 String[] invoice(){return invoice(true);}
 String[] invoice(boolean matched){
  UUID sup=item("SUPPLIER","QUALIFIED","{\"title\":\"synthetic supplier\"}");
  UUID req=item("REQUISITION","RECEIVED","{}");
  String n=UUID.randomUUID().toString().substring(0,8);
  admin().update("INSERT INTO medicuria_operations.procurement_orders(cell_id,facility_id,item_id,supplier_ref,purchase_ref,amount_minor,currency,state) "+
   "VALUES(?,?,?,?,?,1000,'XAF','RECEIVED')",cell,facility,req,sup.toString(),"PO-"+n);
  admin().update("INSERT INTO medicuria_operations.procurement_invoices(invoice_id,cell_id,facility_id,item_id,invoice_ref,amount_minor,currency,recorded_by) "+
   "VALUES(?,?,?,?,?,1000,'XAF',?)",UUID.randomUUID(),cell,facility,req,"INV-"+n,recorder);
  if(matched)admin().update("INSERT INTO medicuria_operations.procurement_matches(match_id,cell_id,facility_id,item_id,ordered_minor,accepted_minor,invoice_minor,currency,matched_by) VALUES(?,?,?,?,1000,1000,1000,'XAF',?)",
   UUID.randomUUID(),cell,facility,req,UUID.randomUUID());
  return new String[]{sup.toString(),"INV-"+n};
 }
 ProcurementOfficeService.SupplierPaymentRequest pay(String inv,String ref,long amt,UUID reverses,UUID cmd){
  return new ProcurementOfficeService.SupplierPaymentRequest(inv,ref,amt,"BANK_TRANSFER","2026-12-18","RCPT-"+ref,reverses,cmd);
 }

 /** The person who recorded the invoice records its payment only when the hospital says so (V1741). */
 @Test void theInvoiceRecorderPaysOnlyWhenTheHospitalSaysSo(){
  ready();var s=svc();var f=invoice();var same=actor(recorder,"m21:match","m21:read");
  assertEquals("supplier_payment_same_person",assertThrows(WorkflowViolation.class,()->s.recordSupplierPayment(same,pay(f[1],"OWN",100,null,UUID.randomUUID()))).getMessage());
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M21','supplier_invoice_needs_second_person','0'::jsonb,?)",cell,facility,UUID.randomUUID());
  UUID paid=UUID.fromString(String.valueOf(s.recordSupplierPayment(same,pay(f[1],"OWN",100,null,UUID.randomUUID())).get("paymentId")));
  assertEquals(true,admin().queryForObject("SELECT single_person_allowed FROM medicuria_operations.procurement_supplier_payments WHERE payment_id=?",Boolean.class,paid));
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE cell_id=? AND facility_id=? AND action='INVOICE_PAID_WITHOUT_SECOND_PERSON'",Integer.class,cell,facility));
 }

 @Test void paymentIsCappedAtBalanceIdempotentSeparatedFromInvoiceRecorderAuditedAndReversible(){
  ready();var s=svc();var f=invoice();var w=actor(payer,"m21:match","m21:read");
  assertThrows(WorkflowViolation.class,()->s.recordSupplierPayment(actor(recorder,"m21:match"),pay(f[1],"P0",100,null,UUID.randomUUID())));
  assertThrows(WorkflowViolation.class,()->s.recordSupplierPayment(actor(payer,"m21:read"),pay(f[1],"P0",100,null,UUID.randomUUID())));
  UUID cmd=UUID.randomUUID();
  var p1=s.recordSupplierPayment(w,pay(f[1],"P1",600,null,cmd));
  assertEquals(p1.get("paymentId"),s.recordSupplierPayment(w,pay(f[1],"P1",600,null,cmd)).get("paymentId"),"retry makes no duplicate");
  var ex=assertThrows(WorkflowViolation.class,()->s.recordSupplierPayment(w,pay(f[1],"P2",500,null,UUID.randomUUID())));
  assertTrue(ex.getMessage().contains("supplier_payment_exceeds_balance"),ex.getMessage());
  s.recordSupplierPayment(w,pay(f[1],"P2",400,null,UUID.randomUUID()));
  // Reverse P1: a negative line naming it; a second reversal is refused.
  UUID p1id=UUID.fromString(String.valueOf(p1.get("paymentId")));
  s.recordSupplierPayment(w,pay(f[1],"R1",-600,p1id,UUID.randomUUID()));
  assertThrows(WorkflowViolation.class,()->s.recordSupplierPayment(w,pay(f[1],"R2",-600,p1id,UUID.randomUUID())));
  var rows=s.supplierPayments(w,f[0],50);
  assertEquals(3,rows.size());
  assertEquals(400L,rows.stream().mapToLong(r->((Number)r.get("amountMinor")).longValue()).sum());
  var inv=s.invoices(w,50).stream().filter(r->f[1].equals(r.get("invoiceRef"))).findFirst().orElseThrow();
  assertEquals(400L,((Number)inv.get("paidMinor")).longValue());
  assertEquals(3,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE facility_id=? AND action LIKE 'SUPPLIER_PAYMENT_%'",Integer.class,facility));
  // Another facility sees nothing.
  assertTrue(s.supplierPayments(new OperationWorkflow.Actor(payer,cell,UUID.randomUUID(),Set.of("m21:read")),f[0],50).isEmpty());
 }

 /** Order, delivery and invoice are matched before a supplier is paid, and the person who asked for the goods does not pay; both are hospital settings. */
 @Test void anUnmatchedInvoiceIsPaidOnlyWhenTheHospitalAllowsIt(){
  ready();var s=svc();var f=invoice(false);var w=actor(payer,"m21:match","m21:read");
  var ex=assertThrows(WorkflowViolation.class,()->s.recordSupplierPayment(w,pay(f[1],"U1",100,null,UUID.randomUUID())));
  assertTrue(ex.getMessage().contains("supplier_payment_needs_match"),ex.getMessage());
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M21','supplier_payment_needs_match','0'::jsonb,?)",cell,facility,payer);
  assertNotNull(s.recordSupplierPayment(w,pay(f[1],"U1",100,null,UUID.randomUUID())).get("paymentId"));
 }

 @Test void paymentAndDocumentRowsAreAppendOnlyEvenForTheAdmin(){
  ready();var s=svc();var f=invoice();
  s.recordSupplierPayment(actor(payer,"m21:match"),pay(f[1],"PX",10,null,UUID.randomUUID()));
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.procurement_supplier_payments SET amount_minor=1 WHERE facility_id=?",facility));
  assertThrows(Exception.class,()->admin().update("DELETE FROM medicuria_operations.procurement_supplier_payments WHERE facility_id=?",facility));
 }

 @Test void documentNeedsQualifyAKnownSupplierAndUsesTheV021Register(){
  ready();var s=svc();var f=invoice();
  var q=actor(payer,"m21:qualify","m21:read");
  assertThrows(WorkflowViolation.class,()->s.recordSupplierDocument(actor(payer,"m21:read"),
   new ProcurementOfficeService.SupplierDocumentRequest(f[0],"LICENCE",null,"L-1","2030-01-01",UUID.randomUUID())));
  assertThrows(WorkflowViolation.class,()->s.recordSupplierDocument(q,
   new ProcurementOfficeService.SupplierDocumentRequest(UUID.randomUUID().toString(),"LICENCE",null,"L-1","2030-01-01",UUID.randomUUID())));
  // validUntil and documentRef are required by the register.
  assertThrows(WorkflowViolation.class,()->s.recordSupplierDocument(q,
   new ProcurementOfficeService.SupplierDocumentRequest(f[0],"TAX_CERTIFICATE",null,"T-1",null,UUID.randomUUID())));
  assertThrows(WorkflowViolation.class,()->s.recordSupplierDocument(q,
   new ProcurementOfficeService.SupplierDocumentRequest(f[0],"TAX_CERTIFICATE",null,null,"2030-01-01",UUID.randomUUID())));
  var d=s.recordSupplierDocument(q,new ProcurementOfficeService.SupplierDocumentRequest(f[0],"LICENCE","Pharmacy wholesale licence","L-1","2020-01-01",UUID.randomUUID()));
  assertEquals("EXPIRED",d.get("state"));
  assertEquals("QUALIFICATION",d.get("kind"));
  // Same supplier, documentRef, kind and date again: the existing row, no duplicate.
  assertEquals(d.get("documentId"),s.recordSupplierDocument(q,new ProcurementOfficeService.SupplierDocumentRequest(f[0],"LICENCE",null,"L-1","2020-01-01",UUID.randomUUID())).get("documentId"));
  // Same documentRef with a different date is a conflict.
  assertThrows(WorkflowViolation.class,()->s.recordSupplierDocument(q,
   new ProcurementOfficeService.SupplierDocumentRequest(f[0],"LICENCE",null,"L-1","2031-01-01",UUID.randomUUID())));
  var t=s.recordSupplierDocument(q,new ProcurementOfficeService.SupplierDocumentRequest(f[0],"TAX_CERTIFICATE",null,"T-1","2099-01-01",UUID.randomUUID()));
  assertEquals("TAX",t.get("kind"));
  assertEquals("VALID",t.get("state"));
  var docs=s.supplierDocuments(q,f[0],50);
  assertEquals(2,docs.size());
  assertEquals(2,admin().queryForObject("SELECT count(*) FROM medicuria_operations.procurement_supplier_documents WHERE facility_id=?",Integer.class,facility));
  assertEquals(2,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE facility_id=? AND action='SUPPLIER_DOCUMENT_RECORDED'",Integer.class,facility));
 }
}
