package org.medicuria.operations.billing;

import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;
import static org.junit.jupiter.api.Assertions.*;

/** M19 printables P10 / P11 / DOC-M19-07 on real PostgreSQL (restricted runtime role, FORCE RLS). Synthetic fixtures only. */
final class BillingPrintPgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}

 private BillingPgTest.Fx fx(){return host.new Fx(false).configured();}
 private BillingPrintService svc(BillingPgTest.Fx f){return new BillingPrintService(f.core,f.billing);}
 private OperationWorkflow.Actor printer(BillingPgTest.Fx f){return f.actor("m19:print","m19:read");}
 private static BillingException code(String expected,org.junit.jupiter.api.function.Executable e){
  BillingException x=assertThrows(BillingException.class,e);
  assertTrue(x.getMessage().startsWith(expected),"expected "+expected+" got "+x.getMessage());return x;
 }
 /** Synthetic template text; none of it is a legal or tax wording. */
 private String template(BillingPgTest.Fx f,BillingPrintService s,String doc,String loc,String issuer){
  Map<String,Object> body=f.m("docCode",doc,"locale",loc,"issuerName",issuer,"issuerTaxId","TEST-TAXID-1","footerText","TEST FOOTER","legalNoticeText","TEST NOTICE");
  String id=(String)s.createTemplate(f.c(f.maker),body).get("templateId");
  s.approveTemplate(f.c(f.approver),UUID.fromString(id));
  return id;
 }

 @Test void nothingPrintsUntilAnIndependentlyApprovedTemplateExists(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  UUID inv=f.issuedInvoice();
  assertEquals(0,f.count("m19_print_templates"));
  var e=code("print_template_not_configured:P10:en",()->s.printInvoice(f.c(p),inv,"en"));
  assertEquals(422,e.status());
  assertEquals(0,f.count("m19_print_documents"));
  // draft is not enough
  String id=(String)s.createTemplate(f.c(f.maker),f.m("docCode","P10","locale","en","issuerName","Test Hospital")).get("templateId");
  code("print_template_not_configured",()->s.printInvoice(f.c(p),inv,"en"));
  // the maker cannot approve their own template
  var maker2=f.actor("m19:config","m19:config_approve");
  var own=s.createTemplate(f.c(maker2),f.m("docCode","P11","locale","en","issuerName","Test Hospital"));
  code("maker_checker_violation",()->s.approveTemplate(f.c(maker2),UUID.fromString((String)own.get("templateId"))));
  assertEquals(403,assertThrows(BillingException.class,()->s.approveTemplate(f.c(maker2),UUID.fromString((String)own.get("templateId")))).status());
  s.approveTemplate(f.c(f.approver),UUID.fromString(id));
  assertNotNull(s.printInvoice(f.c(p),inv,"en").get("documentId"));
  // wrong grants
  var nobody=f.actor("m19:read");
  assertThrows(org.medicuria.operations.domain.WorkflowViolation.class,()->s.printInvoice(f.c(nobody),inv,"en"));
  assertThrows(org.medicuria.operations.domain.WorkflowViolation.class,()->s.createTemplate(f.c(nobody),f.m("docCode","P10","locale","fr","issuerName","X")));
  // unknown document code / locale are rejected
  code("invalid_docCode",()->s.createTemplate(f.c(f.maker),f.m("docCode","P99","locale","en","issuerName","X")));
  code("invalid_locale",()->s.printInvoice(f.c(p),inv,"de"));
 }

 @Test void activeTemplatesAreFrozenAndUniquePerCodeAndLanguage(){
  ready();var f=fx();var s=svc(f);
  String id=template(f,s,"P10","en","Test Hospital");
  var dup=s.createTemplate(f.c(f.maker),f.m("docCode","P10","locale","en","issuerName","Other"));
  code("template_active_exists",()->s.approveTemplate(f.c(f.approver),UUID.fromString((String)dup.get("templateId"))));
  assertThrows(DataIntegrityViolationException.class,()->host.admin().update("UPDATE medicuria_operations.m19_print_templates SET issuer_name='Changed' WHERE template_id=?",UUID.fromString(id)));
  assertThrows(DataIntegrityViolationException.class,()->host.admin().update("DELETE FROM medicuria_operations.m19_print_templates WHERE template_id=?",UUID.fromString(id)));
  // retiring the active one allows the replacement
  s.retireTemplate(f.c(f.maker),UUID.fromString(id));
  assertEquals("ACTIVE",s.approveTemplate(f.c(f.approver),UUID.fromString((String)dup.get("templateId"))).get("status"));
  assertEquals(1,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_print_templates WHERE facility_id=? AND status='ACTIVE'",Long.class,f.fac));
 }

 /** Setting billing_setup_needs_second_person = 0 (V1665): the person who wrote a paper may approve it, and the row says so. */
 @Test void onePersonMayApproveThePaperOnlyWhenTheHospitalAllowsIt(){
  ready();var f=fx();var s=svc(f);var me=f.actor("m19:config","m19:config_approve");
  UUID id=UUID.fromString((String)s.createTemplate(f.c(me),f.m("docCode","P11","locale","en","issuerName","Test Hospital")).get("templateId"));
  // The database refuses it too while the setting is 1, whatever stamp the writer sends.
  assertThrows(DataIntegrityViolationException.class,()->host.admin().update("UPDATE medicuria_operations.m19_print_templates SET status='ACTIVE',approved_by=created_by,approved_at=now(),single_person_allowed=true WHERE template_id=?",id));
  // The choice of another facility changes nothing here.
  host.admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M19','billing_setup_needs_second_person','0'::jsonb,?)",f.cell,UUID.randomUUID(),me.actor());
  code("maker_checker_violation",()->s.approveTemplate(f.c(me),id));
  f.setting("billing_setup_needs_second_person",0);
  assertEquals("ACTIVE",s.approveTemplate(f.c(me),id).get("status"));
  assertEquals(true,host.admin().queryForObject("SELECT single_person_allowed FROM medicuria_operations.m19_print_templates WHERE template_id=?",Boolean.class,id));
 }

 /** A new hospital: one press proposes every missing paper, one press of another person puts them in force. */
 @Test void theMissingPapersArePreparedByOnePersonAndApprovedTogetherByAnother(){
  ready();var f=fx();var s=svc(f);
  code("hospital_name_not_set",()->s.prepareTemplates(f.c(f.maker)));
  host.admin().update("INSERT INTO medicuria_operations.facility_profile_versions(cell_id,facility_id,version,hospital_name,default_currency,default_language,date_format,time_format,change_reason,command_id,request_digest,changed_fields,changed_by) "+
   "VALUES(?,?,1,'Test Hospital','XTS','en','DD/MM/YYYY','24H','Test',?,repeat('a',64),ARRAY['hospital_name'],?)",f.cell,f.fac,UUID.randomUUID(),UUID.randomUUID());
  template(f,s,"P11","en","Test Hospital");
  var both=f.actor("m19:config","m19:config_approve","m19:read");
  int all=BillingPrintService.DOC_CODES.size()*2;
  assertEquals(all-1,s.prepareTemplates(f.c(both)).get("prepared"));
  assertEquals(0,s.prepareTemplates(f.c(both)).get("prepared"),"pressed again: nothing is proposed twice");
  List<String> waiting=s.templates(both).stream().filter(x->"DRAFT".equals(x.get("status"))).map(x->x.get("templateId").toString()).toList();
  assertEquals(all-1,waiting.size());
  code("maker_checker_violation",()->s.approveTemplates(f.c(both),f.m("templateIds",waiting)));
  // A missing right is the shared WorkflowViolation of Actor.require, which the service answers with 403.
  assertEquals("capability_denied",assertThrows(org.medicuria.operations.domain.WorkflowViolation.class,()->s.approveTemplates(f.c(f.maker),f.m("templateIds",waiting))).getMessage());
  code("invalid_templateIds",()->s.approveTemplates(f.c(f.approver),f.m("templateIds",List.of())));
  assertEquals(1L,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_print_templates WHERE facility_id=? AND status='ACTIVE'",Long.class,f.fac));
  assertEquals(all-1,s.approveTemplates(f.c(f.approver),f.m("templateIds",waiting)).get("approved"));
  assertEquals((long)all,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_print_templates WHERE facility_id=? AND status='ACTIVE'",Long.class,f.fac));
 }
 /** The French name of the print settings heads a French copy; an English copy keeps the name of the profile. */
 @Test void aFrenchCopyCarriesTheFrenchNameOfTheHospital(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  host.admin().update("INSERT INTO medicuria_operations.facility_profile_versions(cell_id,facility_id,version,hospital_name,default_currency,default_language,date_format,time_format,change_reason,command_id,request_digest,changed_fields,changed_by) "+
   "VALUES(?,?,1,'Test Hospital','XTS','en','DD/MM/YYYY','24H','Test',?,repeat('a',64),ARRAY['hospital_name'],?)",f.cell,f.fac,UUID.randomUUID(),UUID.randomUUID());
  host.admin().update("INSERT INTO medicuria_operations.m31_print_settings(cell_id,facility_id,settings_version,branding,reopen_minutes,changed_by) VALUES(?,?,1,?::jsonb,15,?)",f.cell,f.fac,"{\"nameFr\":\"Centre de test\"}",UUID.randomUUID());
  template(f,s,"P10","en","Test Hospital");template(f,s,"P10","fr","Test Hospital");
  UUID inv=f.issuedInvoice();
  String fr=(String)s.printInvoice(f.c(p),inv,"fr").get("html"),en=(String)s.printInvoice(f.c(p),inv,"en").get("html");
  assertTrue(fr.contains("Centre de test"));assertFalse(fr.contains("Test Hospital"));
  assertTrue(en.contains("Test Hospital"));assertFalse(en.contains("Centre de test"));
 }
 /** The patient's receipt: the cashier by name, one hospital name, the service in the language of the paper, and no accounting lines unless the hospital asks. */
 @Test void thePatientsReceiptReadsAsThePatientNeedsIt(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  host.admin().update("INSERT INTO medicuria_operations.facility_profile_versions(cell_id,facility_id,version,hospital_name,default_currency,default_language,date_format,time_format,change_reason,command_id,request_digest,changed_fields,changed_by) "+
   "VALUES(?,?,1,'Test Hospital','XTS','en','DD/MM/YYYY','24H','Test',?,repeat('a',64),ARRAY['hospital_name'],?)",f.cell,f.fac,UUID.randomUUID(),UUID.randomUUID());
  template(f,s,"P11","en","Other Spelling Hospital");
  UUID pid=f.id(f.pay(f.cashierA,f.issuedInvoice(),"BANK",1000,"R-9","externalRef","transfer-99"),"paymentId");
  var request=new org.springframework.web.context.request.ServletRequestAttributes(new org.springframework.mock.web.MockHttpServletRequest());
  request.setAttribute(org.medicuria.operations.api.StaffNames.class.getName(),Map.of(f.cashierA.actor(),"Test Cashier"),0);
  org.springframework.web.context.request.RequestContextHolder.setRequestAttributes(request);
  try{
   var d=s.printReceipt(f.c(p),pid,"en");String html=(String)d.get("html");
   assertTrue(html.contains("Test Cashier"));assertFalse(html.contains(f.cashierA.actor().toString().substring(0,8)));
   assertTrue(html.contains("Test Hospital"));assertFalse(html.contains("Other Spelling Hospital"));
   assertFalse(html.contains("Ledger journal")||html.contains("Debit")||html.contains("Credit"));
   host.admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M19','receipt_show_accounting_lines','1'::jsonb,?)",f.cell,f.fac,UUID.randomUUID());
   String shown=(String)s.printReceipt(f.c(p),pid,"en").get("html");
   assertTrue(shown.contains("Ledger journal")&&shown.contains("Debit"));
  }finally{org.springframework.web.context.request.RequestContextHolder.resetRequestAttributes();}
 }
 /** The closing paper names the cashier, the person who closed and the shift number; without the staff register the paper says so in words. */
 @Test void aPaperNamesTheStaffAndTheShiftNumber(){
  ready();var f=fx();var s=svc(f);var p=printer(f);template(f,s,"DOC-M19-03","en","Test Hospital");
  UUID shift=f.openShift(f.cashierA,0);f.cashier.closeShift(f.c(f.supervisor),shift,f.m("countedCashMinor",0));
  String plain=(String)s.printShift(f.c(p),shift,"en").get("html");
  assertTrue(plain.contains("SH-0001"));assertTrue(plain.contains("name not available"));assertFalse(plain.contains(f.cashierA.actor().toString().substring(0,8)));
  var request=new org.springframework.web.context.request.ServletRequestAttributes(new org.springframework.mock.web.MockHttpServletRequest());
  request.setAttribute(org.medicuria.operations.api.StaffNames.class.getName(),Map.of(f.cashierA.actor(),"Test Cashier",f.supervisor.actor(),"Test Supervisor"),0);
  org.springframework.web.context.request.RequestContextHolder.setRequestAttributes(request);
  try{
   String html=(String)s.printShift(f.c(p),shift,"en").get("html");
   assertTrue(html.contains("Test Cashier")&&html.contains("Test Supervisor")&&html.contains("SH-0001"));
   assertFalse(html.contains(f.cashierA.actor().toString().substring(0,8)));
  }finally{org.springframework.web.context.request.RequestContextHolder.resetRequestAttributes();}
 }

 @Test void invoiceIsAnImmutableDigestStampedCopyAndLaterCopiesAreDuplicates(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  template(f,s,"P10","en","<b>Test</b> Hospital & Co");
  UUID inv=f.issuedInvoice();
  Cmd k1=f.c(p);
  var d1=s.printInvoice(k1,inv,"en");
  assertEquals(1,d1.get("copyNo"));assertEquals(false,d1.get("duplicate"));
  String html=(String)d1.get("html");
  assertTrue(html.contains("22.00 XTS"),"total 2200 minor units with 2 digits");
  assertTrue(html.contains("20.00 XTS")&&html.contains("2.00 XTS"),"net and tax lines");
  assertTrue(html.contains("&lt;b&gt;Test&lt;/b&gt; Hospital &amp; Co"),"issuer text is escaped");
  assertFalse(html.contains("<b>Test"));
  assertTrue(html.contains("TEST FOOTER")&&html.contains("TEST NOTICE")&&html.contains("TEST-TAXID-1"));
  assertFalse(html.contains("DUPLICATE"));
  assertEquals(BillingCore.sha(html),d1.get("contentDigest"));
  // same idempotency key: the very same copy, no new row
  assertEquals(d1.get("documentId"),s.printInvoice(k1,inv,"en").get("documentId"));
  assertEquals(1,f.count("m19_print_documents"));
  // a new key is a new copy, marked DUPLICATE
  var d2=s.printInvoice(f.c(p),inv,"en");
  assertEquals(2,d2.get("copyNo"));assertEquals(true,d2.get("duplicate"));assertTrue(((String)d2.get("html")).contains("DUPLICATE 2"));
  assertEquals(2,f.count("m19_print_documents"));
  // stored copy round-trips
  var stored=s.document(p,UUID.fromString((String)d1.get("documentId")));
  assertEquals(html,stored.get("html"));assertEquals(d1.get("contentDigest"),stored.get("contentDigest"));
  assertEquals(2,s.documents(p,"INVOICE",inv).size());
  // immutable
  assertThrows(DataIntegrityViolationException.class,()->host.admin().update("UPDATE medicuria_operations.m19_print_documents SET body_html='x' WHERE document_id=?",UUID.fromString((String)d1.get("documentId"))));
  assertThrows(DataIntegrityViolationException.class,()->host.admin().update("DELETE FROM medicuria_operations.m19_print_documents"));
  // every generation is audited
  assertEquals(2,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_audit_events WHERE facility_id=? AND entity_type='PRINT_DOCUMENT' AND action='GENERATED'",Long.class,f.fac));
  // French needs its own approved template
  code("print_template_not_configured:P10:fr",()->s.printInvoice(f.c(p),inv,"fr"));
  template(f,s,"P10","fr","Hôpital Test");
  String fr=(String)s.printInvoice(f.c(p),inv,"fr").get("html");
  assertTrue(fr.contains("Facture d&#39;hôpital")&&fr.contains("Numéro de facture"));
  assertTrue(fr.contains("lang=\"fr\""));
 }

 @Test void draftCancelledAndUnissuedInvoicesAreNeverPrintable(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  template(f,s,"P10","en","Test Hospital");
  UUID acct=f.account();f.postedCharge(acct,"CC1",1);
  UUID draft=f.id(f.billing.draftInvoice(f.c(f.clerk),acct),"invoiceId");
  code("invoice_not_printable",()->s.printInvoice(f.c(p),draft,"en"));
  f.billing.cancelInvoice(f.c(f.issuer),draft,f.m("reason","test cancel"));
  code("invoice_not_printable",()->s.printInvoice(f.c(p),draft,"en"));
  code("not_found",()->s.printInvoice(f.c(p),UUID.randomUUID(),"en"));
  assertEquals(0,f.count("m19_print_documents"));
 }

 @Test void receiptShowsTheConfirmedPaymentAndLedgerReference(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  template(f,s,"P11","en","Test Hospital");
  UUID inv=f.issuedInvoice();
  var pay=f.pay(f.cashierA,inv,"BANK",1000,"R-1","externalRef","transfer-77");
  UUID pid=f.id(pay,"paymentId");
  var d=s.printReceipt(f.c(p),pid,"en");
  String html=(String)d.get("html");
  assertTrue(html.contains("10.00 XTS")&&html.contains("transfer-77")&&html.contains("BANK"));
  assertTrue(html.contains("12.00 XTS"),"balance after payment 2200-1000");
  @SuppressWarnings("unchecked") Map<String,Object> snap=(Map<String,Object>)s.document(p,UUID.fromString((String)d.get("documentId"))).get("snapshot");
  UUID journal=UUID.fromString((String)snap.get("ledgerJournalId"));
  assertEquals(1,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_journals WHERE journal_id=? AND kind='PAYMENT'",Long.class,journal));
  assertEquals(2,s.printReceipt(f.c(p),pid,"en").get("copyNo"));
  code("not_found",()->s.printReceipt(f.c(p),UUID.randomUUID(),"en"));
 }

 @Test void unconfirmedGatewayPaymentHasNoPrintableReceipt(){
  ready();var f=host.new Fx(true).configured();var s=svc(f);var p=printer(f);
  template(f,s,"P11","en","Test Hospital");
  UUID inv=f.issuedInvoice();
  f.gw.nextCharge=new PaymentGateway.Result(PaymentGateway.Outcome.TIMEOUT,null,null,"timeout");
  UUID pid=f.id(f.pay(f.cashierA,inv,"CARDX",2200,"G-P","externalRef","slip"),"paymentId");
  code("payment_not_printable",()->s.printReceipt(f.c(p),pid,"en"));
  assertEquals(0,f.count("m19_print_documents"));
 }

 @Test void statementListsTheAccountAndComputesOnlyTheArithmeticOfListedInvoices(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  template(f,s,"DOC-M19-07","en","Test Hospital");
  UUID acct=f.account();f.postedCharge(acct,"CC1",2);
  UUID inv=f.id(f.billing.draftInvoice(f.c(f.clerk),acct),"invoiceId");
  f.billing.issueInvoice(f.c(f.issuer),inv,f.m());
  f.pay(f.cashierA,inv,"BANK",1000,"S-1","externalRef","ref-s1");
  var d=s.printStatement(f.c(p),acct,"en",null,null);
  @SuppressWarnings("unchecked") Map<String,Object> snap=(Map<String,Object>)s.document(p,UUID.fromString((String)d.get("documentId"))).get("snapshot");
  assertEquals(2200,((Number)snap.get("invoicedMinor")).intValue());assertEquals(1000,((Number)snap.get("paidMinor")).intValue());
  assertEquals(1200,((Number)snap.get("statementDueMinor")).intValue());
  String html=(String)d.get("html");
  assertTrue(html.contains("12.00 XTS")&&html.contains("Account statement"));
  // A service given and not on a bill yet is owed too: counted, said in words, with the name of the person who printed.
  f.postedCharge(acct,"CC1",1);
  var with=s.printStatement(f.c(p),acct,"en",null,null);
  @SuppressWarnings("unchecked") Map<String,Object> ws=(Map<String,Object>)s.document(p,UUID.fromString((String)with.get("documentId"))).get("snapshot");
  assertTrue(((Number)ws.get("notInvoicedMinor")).longValue()>0);
  assertEquals(1200+((Number)ws.get("notInvoicedMinor")).longValue(),((Number)ws.get("statementTotalMinor")).longValue());
  assertEquals(1200,((Number)ws.get("statementDueMinor")).intValue(),"invoices alone are unchanged");
  assertTrue(((String)with.get("html")).contains("Not yet invoiced"));assertEquals(0,((Number)snap.get("notInvoicedMinor")).intValue());
  // a period that excludes everything lists nothing and invoices nothing
  var empty=s.printStatement(f.c(p),acct,"en",java.time.Instant.now().plusSeconds(3600),java.time.Instant.now().plusSeconds(7200));
  @SuppressWarnings("unchecked") Map<String,Object> es=(Map<String,Object>)s.document(p,UUID.fromString((String)empty.get("documentId"))).get("snapshot");
  assertEquals(0,((Number)es.get("invoicedMinor")).intValue());assertEquals(0,((List<?>)es.get("invoices")).size());
  code("invalid_period",()->s.printStatement(f.c(p),acct,"en",java.time.Instant.now(),java.time.Instant.now().minusSeconds(5)));
  code("not_found",()->s.printStatement(f.c(p),UUID.randomUUID(),"en",null,null));
 }

 @Test void documentsAreScopedToTheirFacilityAndCell(){
  ready();var f=fx();var s=svc(f);var p=printer(f);
  template(f,s,"P10","en","Test Hospital");
  var d=s.printInvoice(f.c(p),f.issuedInvoice(),"en");
  UUID id=UUID.fromString((String)d.get("documentId"));
  var other=host.new Fx(false).configured();
  var intruder=other.actor("m19:read","m19:print");
  code("not_found",()->s.document(intruder,id));
  assertEquals(0,s.documents(intruder,null,null).size());
  assertEquals(0,s.templates(intruder).size());
  code("print_template_not_configured",()->s.printInvoice(other.c(intruder),other.issuedInvoice(),"en"));
 }
}
