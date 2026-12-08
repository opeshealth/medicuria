package org.medicuria.operations.billing;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * M19 printable documents: P10 hospital invoice, P11 payment receipt, DOC-M19-03 shift reconciliation, -04 service charge request,
 * -05 advance payment acknowledgment, -06 refund and credit note, -07 patient account statement, -08 cash payment authorization,
 * -09 daily cashier report.
 *
 * Every figure comes from the ledger-backed tables of this module; nothing is computed from policy and no wording is invented.
 * Template TEXT (legal identity, tax identifier, series label, footer, legal notice) is maker-checker configuration that ships
 * EMPTY: with no ACTIVE template for the document code and language, generation fails closed ("print_template_not_configured").
 * Structural field labels (the section/field names of the printable catalog) exist in EN and FR only.
 * Each generation is an immutable, digest-stamped copy; copies after the first are marked DUPLICATE. Drafts, cancelled invoices
 * and unconfirmed payments are never printable. Patient identity is the opaque reference supplied by the verified caller.
 */
@Service
public class BillingPrintService {
 /** Closed vocabulary of printable documents; mirrors the V127 database constraint. */
 static final List<String> DOC_CODES=List.of("P10","P11","DOC-M19-03","DOC-M19-04","DOC-M19-05","DOC-M19-06","DOC-M19-07","DOC-M19-08","DOC-M19-09");
 private final BillingCore core;
 private final BillingService billing;
 public BillingPrintService(BillingCore core,BillingService billing){this.core=core;this.billing=billing;}

 // ------------------------------------------------------------------ template configuration (maker-checker)
 public Map<String,Object> createTemplate(Cmd c,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:config");
  Body b=Body.of(raw,"docCode","locale","issuerName","issuerTaxId","issuerAddress","seriesLabel","footerText","legalNoticeText");
  return core.command(c,BillingCore.fingerprint("print.template.create","body",new TreeMap<>(raw)),()->{
   String code=b.text("docCode",16),locale=b.text("locale",2);
   if(!DOC_CODES.contains(code))throw BillingException.bad("invalid_docCode");
   if(!List.of("en","fr").contains(locale))throw BillingException.bad("invalid_locale");
   UUID id=UUID.randomUUID();
   core.jdbc.update("INSERT INTO medicuria_operations.m19_print_templates(cell_id,facility_id,template_id,doc_code,locale,issuer_name,issuer_tax_id,issuer_address,series_label,footer_text,legal_notice_text,created_by) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",a.cell(),a.facility(),id,code,locale,b.text("issuerName",240),b.optText("issuerTaxId",120),b.optText("issuerAddress",500),
    b.optText("seriesLabel",60),b.optText("footerText",2000),b.optText("legalNoticeText",4000),a.actor());
   core.event(c,"PRINT_TEMPLATE",id,"CREATED",null,"DRAFT",null,Map.of("docCode",code,"locale",locale));
   return Map.of("templateId",id.toString(),"status","DRAFT");
  });
 }
 public Map<String,Object> approveTemplate(Cmd c,UUID id){
  OperationWorkflow.Actor a=c.actor();a.require("m19:config_approve");
  return core.command(c,BillingCore.fingerprint("print.template.approve","id",id),()->{
   Map<String,Object> t=template(a,id);
   if(!"DRAFT".equals(t.get("status")))throw BillingException.conflict("invalid_state");
   if(a.actor().equals(t.get("created_by")))throw BillingException.denied("maker_checker_violation");
   Long active=core.jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m19_print_templates WHERE cell_id=? AND facility_id=? AND doc_code=? AND locale=? AND status='ACTIVE'",
    Long.class,a.cell(),a.facility(),t.get("doc_code"),t.get("locale"));
   if(active!=null&&active>0)throw BillingException.conflict("template_active_exists");
   core.jdbc.update("UPDATE medicuria_operations.m19_print_templates SET status='ACTIVE',approved_by=?,approved_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND template_id=? AND status='DRAFT'",
    a.actor(),a.cell(),a.facility(),id);
   core.event(c,"PRINT_TEMPLATE",id,"APPROVED","DRAFT","ACTIVE",null,Map.of());
   return Map.of("templateId",id.toString(),"status","ACTIVE");
  });
 }
 public Map<String,Object> retireTemplate(Cmd c,UUID id){
  OperationWorkflow.Actor a=c.actor();a.require("m19:config");
  return core.command(c,BillingCore.fingerprint("print.template.retire","id",id),()->{
   Map<String,Object> t=template(a,id);
   if(!"ACTIVE".equals(t.get("status")))throw BillingException.conflict("invalid_state");
   core.jdbc.update("UPDATE medicuria_operations.m19_print_templates SET status='RETIRED',retired_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND template_id=? AND status='ACTIVE'",a.cell(),a.facility(),id);
   core.event(c,"PRINT_TEMPLATE",id,"RETIRED","ACTIVE","RETIRED",null,Map.of());
   return Map.of("templateId",id.toString(),"status","RETIRED");
  });
 }
 public List<Map<String,Object>> templates(OperationWorkflow.Actor a){
  a.require("m19:read");
  return core.scoped(a,()->core.jdbc.queryForList("SELECT template_id AS \"templateId\",doc_code AS \"docCode\",locale,issuer_name AS \"issuerName\",issuer_tax_id AS \"issuerTaxId\",issuer_address AS \"issuerAddress\","+
   "series_label AS \"seriesLabel\",footer_text AS \"footerText\",legal_notice_text AS \"legalNoticeText\",status,created_by AS \"createdBy\",approved_by AS \"approvedBy\",(created_by=?) AS \"proposedByMe\" "+
   "FROM medicuria_operations.m19_print_templates WHERE cell_id=? AND facility_id=? ORDER BY created_at DESC,template_id LIMIT 200",a.actor(),a.cell(),a.facility()));
 }
 private Map<String,Object> template(OperationWorkflow.Actor a,UUID id){
  List<Map<String,Object>> r=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_print_templates WHERE cell_id=? AND facility_id=? AND template_id=? FOR UPDATE",a.cell(),a.facility(),id);
  if(r.isEmpty())throw BillingException.notFound("not_found");
  return r.getFirst();
 }
 private Map<String,Object> activeTemplate(OperationWorkflow.Actor a,String docCode,String locale){
  return templateRow(a,docCode,locale).orElseThrow(()->BillingException.notConfigured("print_template_not_configured:"+docCode+":"+locale));
 }
 private Optional<Map<String,Object>> templateRow(OperationWorkflow.Actor a,String docCode,String locale){
  return core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_print_templates WHERE cell_id=? AND facility_id=? AND doc_code=? AND locale=? AND status='ACTIVE'",a.cell(),a.facility(),docCode,locale).stream().findFirst();
 }
 private static String locale(String l){
  if(!"en".equals(l)&&!"fr".equals(l))throw BillingException.bad("invalid_locale");
  return l;
 }
 private int digits(OperationWorkflow.Actor a,String currency){
  Integer d=core.jdbc.queryForObject("SELECT minor_digits FROM medicuria_operations.m19_currencies WHERE cell_id=? AND facility_id=? AND code=?",Integer.class,a.cell(),a.facility(),currency);
  if(d==null)throw BillingException.notConfigured("currency_not_configured");
  return d;
 }

 // ------------------------------------------------------------------ P10 invoice
 public Map<String,Object> printInvoice(Cmd c,UUID invoiceId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return core.command(c,BillingCore.fingerprint("print.invoice","id",invoiceId,"loc",locale),()->{
   Map<String,Object> inv=billing.lockInvoice(a,invoiceId);
   if(!List.of("ISSUED","SETTLED").contains(inv.get("status")))throw BillingException.conflict("invoice_not_printable");
   Map<String,Object> t=activeTemplate(a,"P10",locale);
   String cur=inv.get("currency").toString().trim();int dg=digits(a,cur);
   Map<String,Object> account=core.jdbc.queryForMap("SELECT patient_ref,encounter_ref FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=?",a.cell(),a.facility(),inv.get("account_id"));
   List<Map<String,Object>> lines=core.jdbc.queryForList("SELECT line_no,description,quantity,unit_price_minor,discount_minor,tax_code,tax_rate_bp,net_minor,tax_minor FROM medicuria_operations.m19_invoice_lines "+
    "WHERE cell_id=? AND facility_id=? AND invoice_id=? ORDER BY line_no",a.cell(),a.facility(),invoiceId);
   List<Map<String,Object>> pays=core.jdbc.queryForList("SELECT receipt_number,tender_code,amount_minor,created_at FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND invoice_id=? AND status='CONFIRMED' ORDER BY receipt_number",a.cell(),a.facility(),invoiceId);
   long refunded=sumLong("SELECT COALESCE(sum(amount_minor),0) FROM medicuria_operations.m19_refunds WHERE cell_id=? AND facility_id=? AND invoice_id=? AND status='SETTLED'",a,invoiceId);
   Map<String,Object> s=new LinkedHashMap<>();
   s.put("invoiceId",invoiceId.toString());s.put("invoiceNumber",inv.get("invoice_number"));s.put("status",inv.get("status"));s.put("currency",cur);s.put("minorDigits",dg);
   s.put("patientRef",String.valueOf(account.get("patient_ref")));s.put("encounterRef",account.get("encounter_ref")==null?null:account.get("encounter_ref").toString());
   s.put("issuedAt",String.valueOf(inv.get("issued_at")));
   s.put("lines",lines);s.put("subtotalMinor",inv.get("subtotal_minor"));s.put("taxMinor",inv.get("tax_minor"));s.put("totalMinor",inv.get("total_minor"));
   s.put("paidMinor",inv.get("paid_minor"));s.put("payerAllocatedMinor",inv.get("payer_allocated_minor"));s.put("payerSettledMinor",inv.get("payer_settled_minor"));
   s.put("refundedMinor",refunded);
   s.put("patientDueMinor",((Number)inv.get("total_minor")).longValue()-((Number)inv.get("paid_minor")).longValue()-((Number)inv.get("payer_allocated_minor")).longValue());
   s.put("payments",pays);s.put("disputeOpen",inv.get("dispute_open"));
   return store(c,a,"P10","INVOICE",invoiceId,locale,t,s,null,null,dg,cur);
  });
 }

 // ------------------------------------------------------------------ P11 receipt: the only receipt issuance and reprint register
 /** Prints for the cashier and for the print desk. Without an approved template the copy is stored and marked as not official. */
 public Map<String,Object> printReceipt(Cmd c,UUID paymentId,String loc){
  OperationWorkflow.Actor a=c.actor();if(!a.permissions().contains("m19:cashier"))a.require("m19:print");String locale=locale(loc);
  return core.command(c,BillingCore.fingerprint("print.receipt","id",paymentId,"loc",locale),()->{
   List<Map<String,Object>> pr=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND payment_id=? FOR UPDATE",a.cell(),a.facility(),paymentId);
   if(pr.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> p=pr.getFirst();
   if(!"CONFIRMED".equals(p.get("status")))throw BillingException.conflict("payment_not_printable");
   Map<String,Object> t=templateRow(a,"P11",locale).orElse(Map.of());
   String cur=p.get("currency").toString().trim();int dg=digits(a,cur);
   Map<String,Object> rc=core.jdbc.queryForMap("SELECT receipt_number,invoice_number,amount_minor,tender_code,received_minor,change_minor,balance_after_minor,issued_by,issued_at FROM medicuria_operations.m19_receipts WHERE cell_id=? AND facility_id=? AND payment_id=?",a.cell(),a.facility(),paymentId);
   List<UUID> journal=core.jdbc.queryForList("SELECT journal_id FROM medicuria_operations.m19_journals WHERE cell_id=? AND facility_id=? AND kind='PAYMENT' AND source_id=?",UUID.class,a.cell(),a.facility(),paymentId);
   List<Map<String,Object>> refunds=core.jdbc.queryForList("SELECT status,amount_minor FROM medicuria_operations.m19_refunds WHERE cell_id=? AND facility_id=? AND payment_id=? ORDER BY requested_at",a.cell(),a.facility(),paymentId);
   Map<String,Object> s=new LinkedHashMap<>();
   s.put("paymentId",paymentId.toString());s.put("receiptNumber",rc.get("receipt_number"));s.put("invoiceId",p.get("invoice_id").toString());s.put("invoiceNumber",rc.get("invoice_number"));
   s.put("amountMinor",rc.get("amount_minor"));s.put("currency",cur);s.put("minorDigits",dg);s.put("tenderCode",rc.get("tender_code"));
   s.put("receivedMinor",rc.get("received_minor"));s.put("changeMinor",rc.get("change_minor"));s.put("balanceAfterMinor",rc.get("balance_after_minor"));
   s.put("confirmedAt",String.valueOf(rc.get("issued_at")));s.put("reference",p.get("external_ref")==null?p.get("gateway_ref"):p.get("external_ref"));
   s.put("cashierRef",String.valueOf(rc.get("issued_by")));s.put("shiftRef",p.get("shift_id")==null?null:p.get("shift_id").toString());
   s.put("ledgerJournalId",journal.isEmpty()?null:journal.getFirst().toString());
   s.put("refunds",refunds);
   return store(c,a,"P11","PAYMENT",paymentId,locale,t,s,null,null,dg,cur);
  });
 }

 // ------------------------------------------------------------------ DOC-M19-07 statement of account
 public Map<String,Object> printStatement(Cmd c,UUID accountId,String loc,java.time.Instant from,java.time.Instant until){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  if(from!=null&&until!=null&&!from.isBefore(until))throw BillingException.bad("invalid_period");
  return core.command(c,BillingCore.fingerprint("print.statement","id",accountId,"loc",locale,"from",from,"until",until),()->{
   List<Map<String,Object>> ar=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=? FOR UPDATE",a.cell(),a.facility(),accountId);
   if(ar.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> acct=ar.getFirst();
   Map<String,Object> t=activeTemplate(a,"DOC-M19-07",locale);
   String cur=acct.get("currency").toString().trim();int dg=digits(a,cur);
   Timestamp f=from==null?null:Timestamp.from(from),u=until==null?null:Timestamp.from(until);
   List<Map<String,Object>> charges=core.jdbc.queryForList("SELECT charge_code,description,quantity,unit_price_minor,discount_minor,net_minor,tax_minor,status,created_at FROM medicuria_operations.m19_charges "+
    "WHERE cell_id=? AND facility_id=? AND account_id=? AND (?::timestamptz IS NULL OR created_at>=?) AND (?::timestamptz IS NULL OR created_at<?) ORDER BY created_at,charge_id",a.cell(),a.facility(),accountId,f,f,u,u);
   List<Map<String,Object>> invoices=core.jdbc.queryForList("SELECT invoice_number,status,total_minor,paid_minor,payer_allocated_minor,payer_settled_minor,issued_at FROM medicuria_operations.m19_invoices "+
    "WHERE cell_id=? AND facility_id=? AND account_id=? AND status IN('ISSUED','SETTLED') AND (?::timestamptz IS NULL OR issued_at>=?) AND (?::timestamptz IS NULL OR issued_at<?) ORDER BY invoice_number",a.cell(),a.facility(),accountId,f,f,u,u);
   List<Map<String,Object>> pays=core.jdbc.queryForList("SELECT p.receipt_number,p.tender_code,p.amount_minor,p.resolved_at,i.invoice_number FROM medicuria_operations.m19_payments p "+
    "JOIN medicuria_operations.m19_invoices i ON i.cell_id=p.cell_id AND i.facility_id=p.facility_id AND i.invoice_id=p.invoice_id "+
    "WHERE p.cell_id=? AND p.facility_id=? AND i.account_id=? AND p.status='CONFIRMED' AND (?::timestamptz IS NULL OR p.resolved_at>=?) AND (?::timestamptz IS NULL OR p.resolved_at<?) ORDER BY p.receipt_number",a.cell(),a.facility(),accountId,f,f,u,u);
   List<Map<String,Object>> refunds=core.jdbc.queryForList("SELECT r.amount_minor,r.settled_at,i.invoice_number FROM medicuria_operations.m19_refunds r "+
    "JOIN medicuria_operations.m19_invoices i ON i.cell_id=r.cell_id AND i.facility_id=r.facility_id AND i.invoice_id=r.invoice_id "+
    "WHERE r.cell_id=? AND r.facility_id=? AND i.account_id=? AND r.status='SETTLED' AND (?::timestamptz IS NULL OR r.settled_at>=?) AND (?::timestamptz IS NULL OR r.settled_at<?) ORDER BY r.settled_at",a.cell(),a.facility(),accountId,f,f,u,u);
   long invoiced=0,paid=0,refunded=0,allocated=0;
   for(Map<String,Object> i:invoices)invoiced+=((Number)i.get("total_minor")).longValue();
   for(Map<String,Object> p:pays)paid+=((Number)p.get("amount_minor")).longValue();
   for(Map<String,Object> r:refunds)refunded+=((Number)r.get("amount_minor")).longValue();
   for(Map<String,Object> i:invoices)allocated+=((Number)i.get("payer_allocated_minor")).longValue();
   Map<String,Object> s=new LinkedHashMap<>();
   s.put("accountId",accountId.toString());s.put("patientRef",String.valueOf(acct.get("patient_ref")));s.put("encounterRef",acct.get("encounter_ref")==null?null:acct.get("encounter_ref").toString());
   s.put("currency",cur);s.put("minorDigits",dg);s.put("periodFrom",from==null?null:from.toString());s.put("periodUntil",until==null?null:until.toString());
   s.put("charges",charges);s.put("invoices",invoices);s.put("payments",pays);s.put("refunds",refunds);
   s.put("invoicedMinor",invoiced);s.put("paidMinor",paid);s.put("refundedMinor",refunded);s.put("payerAllocatedMinor",allocated);
   s.put("statementDueMinor",invoiced-paid-allocated);   // arithmetic of the listed invoices only: no interest, fees or policy
   return store(c,a,"DOC-M19-07","ACCOUNT",accountId,locale,t,s,f,u,dg,cur);
  });
 }

 // ------------------------------------------------------------------ DOC-M19-03 cashier shift reconciliation
 public Map<String,Object> printShift(Cmd c,UUID shiftId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return core.command(c,BillingCore.fingerprint("print.shift","id",shiftId,"loc",locale),()->{
   List<Map<String,Object>> sr=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_shifts WHERE cell_id=? AND facility_id=? AND shift_id=? FOR UPDATE",a.cell(),a.facility(),shiftId);
   if(sr.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> sh=sr.getFirst();
   if(!"CLOSED".equals(sh.get("status")))throw BillingException.conflict("shift_not_closed");
   Map<String,Object> t=activeTemplate(a,"DOC-M19-03",locale);
   String cur=sh.get("currency").toString().trim();int dg=digits(a,cur);
   List<Map<String,Object>> pays=core.jdbc.queryForList("SELECT tender_code,count(*) AS n,COALESCE(sum(amount_minor),0) AS total_minor FROM medicuria_operations.m19_payments "+
    "WHERE cell_id=? AND facility_id=? AND shift_id=? AND status='CONFIRMED' GROUP BY tender_code ORDER BY tender_code",a.cell(),a.facility(),shiftId);
   Map<String,Object> rf=core.jdbc.queryForMap("SELECT count(*) AS n,COALESCE(sum(amount_minor),0) AS total_minor FROM medicuria_operations.m19_refunds "+
    "WHERE cell_id=? AND facility_id=? AND shift_id=? AND status='SETTLED' AND currency=?::bpchar",a.cell(),a.facility(),shiftId,cur);
   Map<String,Object> s=new LinkedHashMap<>();
   s.put("shiftId",shiftId.toString());s.put("cashierRef",String.valueOf(sh.get("cashier_id")));s.put("closedByRef",String.valueOf(sh.get("closed_by")));
   s.put("currency",cur);s.put("minorDigits",dg);s.put("openedAt",String.valueOf(sh.get("opened_at")));s.put("closedAt",String.valueOf(sh.get("closed_at")));
   s.put("openingFloatMinor",sh.get("opening_float_minor"));s.put("expectedCashMinor",sh.get("expected_cash_minor"));s.put("countedCashMinor",sh.get("counted_cash_minor"));
   s.put("varianceMinor",sh.get("variance_minor"));s.put("varianceReason",sh.get("variance_reason"));
   s.put("paymentsByTender",pays);s.put("settledRefundCount",rf.get("n"));s.put("settledRefundMinor",rf.get("total_minor"));
   return store(c,a,"DOC-M19-03","SHIFT",shiftId,locale,t,s,null,null,dg,cur);
  });
 }

 // ------------------------------------------------------------------ DOC-M19-04 service charge request
 public Map<String,Object> printChargeRequest(Cmd c,UUID accountId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return core.command(c,BillingCore.fingerprint("print.chargerequest","id",accountId,"loc",locale),()->{
   List<Map<String,Object>> ar=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=? FOR UPDATE",a.cell(),a.facility(),accountId);
   if(ar.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> acct=ar.getFirst();
   List<Map<String,Object>> charges=core.jdbc.queryForList("SELECT charge_id,charge_code,description,quantity,unit_price_minor,discount_minor,tax_code,tax_rate_bp,net_minor,tax_minor,source_kind,source_ref,status,created_by,created_at "+
    "FROM medicuria_operations.m19_charges WHERE cell_id=? AND facility_id=? AND account_id=? AND status IN('CALCULATED','POSTED') ORDER BY created_at,charge_id",a.cell(),a.facility(),accountId);
   if(charges.isEmpty())throw BillingException.conflict("no_open_charges");
   Map<String,Object> t=activeTemplate(a,"DOC-M19-04",locale);
   String cur=acct.get("currency").toString().trim();int dg=digits(a,cur);
   long net=0,tax=0;StringBuilder ids=new StringBuilder("charge-set|"+accountId);
   for(Map<String,Object> ch:charges){net+=((Number)ch.get("net_minor")).longValue();tax+=((Number)ch.get("tax_minor")).longValue();ids.append('|').append(ch.get("charge_id"));}
   // a different set of charges is a different original, never a DUPLICATE
   UUID setId=UUID.nameUUIDFromBytes(ids.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
   Map<String,Object> s=new LinkedHashMap<>();
   s.put("accountId",accountId.toString());s.put("patientRef",String.valueOf(acct.get("patient_ref")));s.put("encounterRef",acct.get("encounter_ref")==null?null:acct.get("encounter_ref").toString());
   s.put("currency",cur);s.put("minorDigits",dg);s.put("charges",charges);s.put("netMinor",net);s.put("taxMinor",tax);s.put("totalMinor",net+tax);
   return store(c,a,"DOC-M19-04","CHARGE_SET",setId,locale,t,s,null,null,dg,cur);
  });
 }

 // ------------------------------------------------------------------ DOC-M19-05 advance payment acknowledgment
 /**
  * M19 has no deposit ledger: every payment is applied to an ISSUED invoice. The acknowledgment is therefore available only for a
  * CONFIRMED payment that leaves a balance on its invoice ("payment_not_advance" otherwise). A pre-invoice advance is not representable.
  */
 public Map<String,Object> printAdvanceAcknowledgment(Cmd c,UUID paymentId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return core.command(c,BillingCore.fingerprint("print.advance","id",paymentId,"loc",locale),()->{
   List<Map<String,Object>> pr=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND payment_id=? FOR UPDATE",a.cell(),a.facility(),paymentId);
   if(pr.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> p=pr.getFirst();
   if(!"CONFIRMED".equals(p.get("status")))throw BillingException.conflict("payment_not_printable");
   Map<String,Object> rc=core.jdbc.queryForMap("SELECT receipt_number,invoice_number,amount_minor,tender_code,balance_after_minor,issued_by,issued_at FROM medicuria_operations.m19_receipts WHERE cell_id=? AND facility_id=? AND payment_id=?",a.cell(),a.facility(),paymentId);
   if(((Number)rc.get("balance_after_minor")).longValue()<=0)throw BillingException.conflict("payment_not_advance");
   Map<String,Object> t=activeTemplate(a,"DOC-M19-05",locale);
   String cur=p.get("currency").toString().trim();int dg=digits(a,cur);
   Map<String,Object> acct=core.jdbc.queryForMap("SELECT ac.patient_ref,ac.encounter_ref FROM medicuria_operations.m19_invoices i JOIN medicuria_operations.m19_accounts ac ON ac.cell_id=i.cell_id AND ac.facility_id=i.facility_id AND ac.account_id=i.account_id "+
    "WHERE i.cell_id=? AND i.facility_id=? AND i.invoice_id=?",a.cell(),a.facility(),p.get("invoice_id"));
   Map<String,Object> s=new LinkedHashMap<>();
   s.put("paymentId",paymentId.toString());s.put("receiptNumber",rc.get("receipt_number"));s.put("invoiceNumber",rc.get("invoice_number"));
   s.put("patientRef",String.valueOf(acct.get("patient_ref")));s.put("encounterRef",acct.get("encounter_ref")==null?null:acct.get("encounter_ref").toString());
   s.put("amountMinor",rc.get("amount_minor"));s.put("currency",cur);s.put("minorDigits",dg);s.put("tenderCode",rc.get("tender_code"));
   s.put("balanceAfterMinor",rc.get("balance_after_minor"));s.put("confirmedAt",String.valueOf(rc.get("issued_at")));
   s.put("reference",p.get("external_ref")==null?p.get("gateway_ref"):p.get("external_ref"));s.put("cashierRef",String.valueOf(rc.get("issued_by")));
   return store(c,a,"DOC-M19-05","PAYMENT",paymentId,locale,t,s,null,null,dg,cur);
  });
 }

 // ------------------------------------------------------------------ DOC-M19-06 refund and credit note / DOC-M19-08 cash payment authorization
 /** Credit note: only for a SETTLED refund. No credit-note number series is invented; the copy is identified by its document id and digest. */
 public Map<String,Object> printCreditNote(Cmd c,UUID refundId,String loc){return printRefund(c,refundId,loc,"DOC-M19-06");}
 /** Authorization of a CASH refund pay-out: needs an independent approval already on record (APPROVED or SETTLED) and an original tender of kind CASH. */
 public Map<String,Object> printCashAuthorization(Cmd c,UUID refundId,String loc){return printRefund(c,refundId,loc,"DOC-M19-08");}

 private Map<String,Object> printRefund(Cmd c,UUID refundId,String loc,String docCode){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return core.command(c,BillingCore.fingerprint("print.refund","id",refundId,"loc",locale,"doc",docCode),()->{
   List<Map<String,Object>> rr=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_refunds WHERE cell_id=? AND facility_id=? AND refund_id=? FOR UPDATE",a.cell(),a.facility(),refundId);
   if(rr.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> r=rr.getFirst();
   boolean credit="DOC-M19-06".equals(docCode);
   if(credit?!"SETTLED".equals(r.get("status")):!List.of("APPROVED","SETTLED").contains(r.get("status")))throw BillingException.conflict("refund_not_printable");
   Map<String,Object> pay=core.jdbc.queryForMap("SELECT p.tender_code,p.receipt_number,t.kind FROM medicuria_operations.m19_payments p "+
    "JOIN medicuria_operations.m19_tender_types t ON t.cell_id=p.cell_id AND t.facility_id=p.facility_id AND t.code=p.tender_code WHERE p.cell_id=? AND p.facility_id=? AND p.payment_id=?",a.cell(),a.facility(),r.get("payment_id"));
   if(!credit&&!"CASH".equals(pay.get("kind")))throw BillingException.conflict("refund_not_cash");
   Map<String,Object> t=activeTemplate(a,docCode,locale);
   String cur=r.get("currency").toString().trim();int dg=digits(a,cur);
   Map<String,Object> inv=core.jdbc.queryForMap("SELECT i.invoice_number,ac.patient_ref,ac.encounter_ref FROM medicuria_operations.m19_invoices i JOIN medicuria_operations.m19_accounts ac ON ac.cell_id=i.cell_id AND ac.facility_id=i.facility_id AND ac.account_id=i.account_id "+
    "WHERE i.cell_id=? AND i.facility_id=? AND i.invoice_id=?",a.cell(),a.facility(),r.get("invoice_id"));
   Map<String,Object> s=new LinkedHashMap<>();
   s.put("refundId",refundId.toString());s.put("paymentId",r.get("payment_id").toString());s.put("receiptNumber",pay.get("receipt_number"));s.put("invoiceNumber",inv.get("invoice_number"));
   s.put("patientRef",String.valueOf(inv.get("patient_ref")));s.put("encounterRef",inv.get("encounter_ref")==null?null:inv.get("encounter_ref").toString());
   s.put("amountMinor",r.get("amount_minor"));s.put("currency",cur);s.put("minorDigits",dg);s.put("tenderCode",pay.get("tender_code"));s.put("tenderKind",pay.get("kind"));
   s.put("reason",r.get("reason"));s.put("status",r.get("status"));s.put("shiftRef",r.get("shift_id")==null?null:r.get("shift_id").toString());
   s.put("requestedByRef",String.valueOf(r.get("requested_by")));s.put("requestedAt",String.valueOf(r.get("requested_at")));
   s.put("decidedByRef",r.get("decided_by")==null?null:r.get("decided_by").toString());s.put("decidedAt",r.get("decided_at")==null?null:r.get("decided_at").toString());s.put("decisionNote",r.get("decision_note"));
   s.put("settledByRef",r.get("settled_by")==null?null:r.get("settled_by").toString());s.put("settledAt",r.get("settled_at")==null?null:r.get("settled_at").toString());s.put("settlementRef",r.get("settlement_ref"));
   return store(c,a,docCode,"REFUND",refundId,locale,t,s,null,null,dg,cur);
  });
 }

 // ------------------------------------------------------------------ DOC-M19-09 daily cashier report
 /** Facility totals for [from, until). The caller states the period (no business-day or time-zone rule is assumed); figures are sums of stored amounts only. */
 public Map<String,Object> printDailyReport(Cmd c,java.time.Instant from,java.time.Instant until,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  if(from==null||until==null||!from.isBefore(until))throw BillingException.bad("invalid_period");
  return core.command(c,BillingCore.fingerprint("print.daily","loc",locale,"from",from,"until",until),()->{
   Map<String,Object> t=activeTemplate(a,"DOC-M19-09",locale);
   Timestamp f=Timestamp.from(from),u=Timestamp.from(until);
   List<Map<String,Object>> pays=withDigits(a,core.jdbc.queryForList("SELECT currency,tender_code,count(*) AS n,COALESCE(sum(amount_minor),0) AS total_minor FROM medicuria_operations.m19_payments "+
    "WHERE cell_id=? AND facility_id=? AND status='CONFIRMED' AND resolved_at>=? AND resolved_at<? GROUP BY currency,tender_code ORDER BY currency,tender_code",a.cell(),a.facility(),f,u));
   List<Map<String,Object>> refunds=withDigits(a,core.jdbc.queryForList("SELECT currency,count(*) AS n,COALESCE(sum(amount_minor),0) AS total_minor FROM medicuria_operations.m19_refunds "+
    "WHERE cell_id=? AND facility_id=? AND status='SETTLED' AND settled_at>=? AND settled_at<? GROUP BY currency ORDER BY currency",a.cell(),a.facility(),f,u));
   List<Map<String,Object>> invoices=withDigits(a,core.jdbc.queryForList("SELECT currency,count(*) AS n,COALESCE(sum(total_minor),0) AS total_minor FROM medicuria_operations.m19_invoices "+
    "WHERE cell_id=? AND facility_id=? AND status IN('ISSUED','SETTLED') AND issued_at>=? AND issued_at<? GROUP BY currency ORDER BY currency",a.cell(),a.facility(),f,u));
   List<Map<String,Object>> shifts=withDigits(a,core.jdbc.queryForList("SELECT shift_id,cashier_id,currency,status,opening_float_minor,counted_cash_minor,expected_cash_minor,variance_minor,opened_at,closed_at FROM medicuria_operations.m19_shifts "+
    "WHERE cell_id=? AND facility_id=? AND opened_at>=? AND opened_at<? ORDER BY opened_at,shift_id LIMIT 501",a.cell(),a.facility(),f,u));
   boolean truncated=shifts.size()>500;if(truncated)shifts=new ArrayList<>(shifts.subList(0,500));
   Map<String,long[]> net=new TreeMap<>();   // currency -> {paid, refunded}
   for(Map<String,Object> p:pays)net.computeIfAbsent(p.get("currency").toString(),k->new long[2])[0]+=((Number)p.get("total_minor")).longValue();
   for(Map<String,Object> r:refunds)net.computeIfAbsent(r.get("currency").toString(),k->new long[2])[1]+=((Number)r.get("total_minor")).longValue();
   List<Map<String,Object>> totals=new ArrayList<>();
   for(Map.Entry<String,long[]> e:net.entrySet()){
    Map<String,Object> row=new LinkedHashMap<>();row.put("currency",e.getKey());row.put("minorDigits",digits(a,e.getKey()));
    row.put("paidMinor",e.getValue()[0]);row.put("refundedMinor",e.getValue()[1]);row.put("netMinor",e.getValue()[0]-e.getValue()[1]);totals.add(row);
   }
   Map<String,Object> s=new LinkedHashMap<>();
   s.put("periodFrom",from.toString());s.put("periodUntil",until.toString());
   s.put("paymentsByTender",pays);s.put("refunds",refunds);s.put("invoicesIssued",invoices);s.put("netByCurrency",totals);s.put("shifts",shifts);s.put("shiftsTruncated",truncated);
   // one original per exact period; printing the same period again is a DUPLICATE
   UUID periodId=UUID.nameUUIDFromBytes(("facility-period|"+a.facility()+"|"+from+"|"+until).getBytes(java.nio.charset.StandardCharsets.UTF_8));
   return store(c,a,"DOC-M19-09","FACILITY_PERIOD",periodId,locale,t,s,f,u,2,"");
  });
 }
 private List<Map<String,Object>> withDigits(OperationWorkflow.Actor a,List<Map<String,Object>> rows){
  List<Map<String,Object>> out=new ArrayList<>();
  Map<String,Integer> cache=new HashMap<>();
  for(Map<String,Object> r:rows){
   Map<String,Object> m=new LinkedHashMap<>(r);
   String cur=m.get("currency").toString().trim();m.put("currency",cur);
   m.put("minorDigits",cache.computeIfAbsent(cur,k->digits(a,k)));out.add(m);
  }
  return out;
 }

 // ------------------------------------------------------------------ stored copies
 public Map<String,Object> document(OperationWorkflow.Actor a,UUID documentId){
  a.require("m19:read");
  return core.scoped(a,()->{
   List<Map<String,Object>> r=core.jdbc.queryForList("SELECT document_id AS \"documentId\",doc_code AS \"docCode\",locale,source_type AS \"sourceType\",source_id AS \"sourceId\",copy_no AS \"copyNo\",official,"+
    "content_digest AS \"contentDigest\",body_html AS html,snapshot::text AS snapshot,generated_by AS \"generatedBy\",generated_at AS \"generatedAt\" "+
    "FROM medicuria_operations.m19_print_documents WHERE cell_id=? AND facility_id=? AND document_id=?",a.cell(),a.facility(),documentId);
   if(r.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> out=new LinkedHashMap<>(r.getFirst());
   out.put("snapshot",core.decode((String)out.get("snapshot")));
   out.put("duplicate",((Number)out.get("copyNo")).intValue()>1);
   return out;
  });
 }
 public List<Map<String,Object>> documents(OperationWorkflow.Actor a,String sourceType,UUID sourceId){
  a.require("m19:read");
  return core.scoped(a,()->core.jdbc.queryForList("SELECT document_id AS \"documentId\",doc_code AS \"docCode\",locale,source_type AS \"sourceType\",source_id AS \"sourceId\",copy_no AS \"copyNo\",official,"+
   "content_digest AS \"contentDigest\",generated_at AS \"generatedAt\" FROM medicuria_operations.m19_print_documents WHERE cell_id=? AND facility_id=? AND (?::text IS NULL OR source_type=?) AND (?::uuid IS NULL OR source_id=?) "+
   "ORDER BY generated_at DESC,document_id LIMIT 200",a.cell(),a.facility(),sourceType,sourceType,sourceId,sourceId));
 }

 /**
  * Staff check of a printed copy: the document number on the paper is the stored copy's id and the verification code is the first 16
  * characters of its SHA-256 content digest (both are printed and carried in the QR code). With no document number, the most recent copies.
  * Only the copy's own facts are returned (kind, copy number, when, digest); no patient detail. A code shorter than 16 characters is not accepted.
  */
 public Map<String,Object> verify(OperationWorkflow.Actor a,String doc,String code){
  a.require("m19:read");
  if(doc==null||doc.isBlank()){
   return core.scoped(a,()->Map.of("recent",core.jdbc.queryForList("SELECT document_id AS \"documentId\",doc_code AS \"docCode\",source_type AS \"sourceType\",copy_no AS \"copyNo\",official,"+
    "upper(substr(content_digest,1,16)) AS \"verificationCode\",generated_at AS \"generatedAt\" FROM medicuria_operations.m19_print_documents WHERE cell_id=? AND facility_id=? "+
    "ORDER BY generated_at DESC,document_id LIMIT 20",a.cell(),a.facility())));
  }
  UUID id;
  try{id=UUID.fromString(doc.strip());}catch(IllegalArgumentException e){throw BillingException.bad("invalid_document_number");}
  String sig=code==null||code.isBlank()?null:code.strip().toLowerCase(Locale.ROOT);
  if(sig!=null&&!sig.matches("[0-9a-f]{16,64}"))throw BillingException.bad("invalid_signature");
  return core.scoped(a,()->{
   List<Map<String,Object>> r=core.jdbc.queryForList("SELECT document_id AS \"documentId\",doc_code AS \"docCode\",source_type AS \"sourceType\",copy_no AS \"copyNo\",official,"+
    "content_digest AS \"contentDigest\",generated_at AS \"generatedAt\" FROM medicuria_operations.m19_print_documents WHERE cell_id=? AND facility_id=? AND document_id=?",a.cell(),a.facility(),id);
   Map<String,Object> out=new LinkedHashMap<>();
   if(r.isEmpty()){out.put("status","NOT_FOUND");out.put("documentId",id.toString());return out;}
   out.putAll(r.getFirst());
   String digest=((String)out.get("contentDigest")).trim();
   out.put("verificationCode",digest.substring(0,16).toUpperCase(Locale.ROOT));
   out.put("duplicate",((Number)out.get("copyNo")).intValue()>1);
   out.put("status",sig==null?"FOUND":digest.startsWith(sig)?"VALID":"MISMATCH");
   return out;
  });
 }

 private long sumLong(String sql,OperationWorkflow.Actor a,Object key){
  Long v=core.jdbc.queryForObject(sql,Long.class,a.cell(),a.facility(),key);return v==null?0:v;
 }

 private Map<String,Object> store(Cmd c,OperationWorkflow.Actor a,String docCode,String sourceType,UUID sourceId,String locale,Map<String,Object> t,Map<String,Object> snapshot,
   Timestamp from,Timestamp until,int digits,String currency){
  Long prior=core.jdbc.queryForObject("SELECT GREATEST(count(*)+(SELECT count(*) FROM medicuria_operations.m19_audit_events WHERE ?='P11' AND cell_id=? AND facility_id=? AND entity_type='RECEIPT' AND entity_id=? AND action='PRINTED'),COALESCE(max(copy_no),0)) "+
   "FROM medicuria_operations.m19_print_documents WHERE cell_id=? AND facility_id=? AND doc_code=? AND source_type=? AND source_id=?",   // the former cashier counter is carried over (V169)
   Long.class,docCode,a.cell(),a.facility(),sourceId,a.cell(),a.facility(),docCode,sourceType,sourceId);
  boolean official=t.get("template_id")!=null;
  int copy=(int)(prior==null?0:prior)+1;
  UUID id=UUID.randomUUID();
  // The hospital's own name for each currency (governed setting, M19 currency_display_names), in the language of this print; the ISO code otherwise.
  Map<String,String> names=PrintRender.currencyNames(org.medicuria.operations.FacilitySettings.stored(core.jdbc,a.cell(),a.facility(),"M19","currency_display_names"),locale);
  String html=PrintRender.html(docCode,locale,t,snapshot,copy,digits,currency,names);
  String digest=BillingCore.sha(html);
  core.jdbc.update("INSERT INTO medicuria_operations.m19_print_documents(cell_id,facility_id,document_id,doc_code,locale,source_type,source_id,copy_no,template_id,official,period_from,period_until,snapshot,body_html,content_digest,generated_by) "+
   "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb,?,?,?)",a.cell(),a.facility(),id,docCode,locale,sourceType,sourceId,copy,t.get("template_id"),official,from,until,core.encode(snapshot),html,digest,a.actor());
  core.event(c,"PRINT_DOCUMENT",id,"GENERATED",null,null,null,Map.of("docCode",docCode,"copyNo",copy,"official",official,"digest",digest));
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("documentId",id.toString());out.put("docCode",docCode);out.put("locale",locale);out.put("copyNo",copy);out.put("duplicate",copy>1);out.put("official",official);
  out.put("contentDigest",digest);out.put("html",html);
  return out;
 }

 /** Pure rendering: escaping, EN/FR structural labels, money formatting. No policy, no legal wording. */
 static final class PrintRender {
  private PrintRender(){}
  static final Map<String,String[]> L=new HashMap<>();
  static{
   put("P10","Hospital invoice","Facture d'hôpital");put("P11","Payment receipt","Reçu de paiement");put("DOC-M19-07","Account statement","Relevé de compte");
   put("DOC-M19-03","Cashier shift reconciliation","Rapprochement de caisse du poste");put("DOC-M19-04","Service charge request","Demande de prestation");
   put("DOC-M19-05","Advance payment acknowledgment","Accusé de réception d'avance");put("DOC-M19-06","Refund and credit note","Remboursement et note de crédit");
   put("DOC-M19-08","Cash payment authorization","Autorisation de paiement en espèces");put("DOC-M19-09","Daily cashier report","Rapport journalier de caisse");
   put("openedAt","Opened","Ouvert");put("closedAt","Closed","Clôturé");put("openingFloat","Opening float","Fonds de caisse initial");put("expectedCash","Expected cash","Espèces attendues");
   put("countedCash","Counted cash","Espèces comptées");put("variance","Variance","Écart");put("varianceReason","Variance reason","Motif de l'écart");put("count","Count","Nombre");
   put("closedBy","Closed by","Clôturé par");put("source","Source","Source");put("sourceRef","Source reference","Référence de la source");put("account","Account","Compte");
   put("originalPayment","Original payment","Paiement d'origine");put("reason","Reason","Motif");put("requestedBy","Requested by","Demandé par");put("decidedBy","Approved by","Approuvé par");
   put("decisionNote","Decision note","Note de décision");put("settledBy","Settled by","Réglé par");put("settlementRef","Settlement reference","Référence de règlement");
   put("authorizedAmount","Authorized amount","Montant autorisé");put("tenderKind","Payment method kind","Nature du mode de paiement");
   put("invoicesIssued","Invoices issued","Factures émises");put("shifts","Shifts","Postes de caisse");put("netByCurrency","Net collected","Net encaissé");put("truncated","List truncated","Liste tronquée");
   put("notOfficial","NOT OFFICIAL - receipt template not approved","NON OFFICIEL - modèle de reçu non approuvé");
   put("duplicate","DUPLICATE","DUPLICATA");put("issuer","Issuer","Émetteur");put("taxId","Tax identifier","Identifiant fiscal");put("series","Series","Série");
   put("invoiceNo","Invoice number","Numéro de facture");put("receiptNo","Receipt number","Numéro de reçu");put("issuedAt","Issued","Émise");put("status","Status","Statut");
   put("patient","Patient reference","Référence patient");put("encounter","Encounter reference","Référence de la rencontre");
   put("charges","Charges","Prestations");put("desc","Description","Désignation");put("qty","Quantity","Quantité");put("unit","Unit price","Prix unitaire");
   put("discount","Discount","Remise");put("taxCode","Tax code","Code de taxe");put("taxRate","Tax rate (bp)","Taux de taxe (pb)");put("net","Net","Net");put("tax","Tax","Taxe");
   put("subtotal","Subtotal","Sous-total");put("total","Total","Total");put("paid","Paid","Payé");put("payerAllocated","Allocated to payer","Imputé au payeur");
   put("payerSettled","Settled by payer","Réglé par le payeur");put("refunded","Refunded","Remboursé");put("due","Amount due","Montant dû");put("payments","Payments","Paiements");
   put("transaction","Transaction","Transaction");put("tender","Payment method","Mode de paiement");put("amount","Amount","Montant");put("received","Received","Reçu");
   put("change","Change","Monnaie rendue");put("balanceAfter","Balance after payment","Solde après paiement");put("reference","Reference","Référence");
   put("accountability","Accountability","Responsabilité");put("cashier","Cashier","Caissier");put("shift","Till / shift","Caisse / poste");put("journal","Ledger journal","Journal comptable");
   put("refunds","Refunds","Remboursements");put("period","Period","Période");put("invoices","Invoices","Factures");put("invoiced","Invoiced","Facturé");
   put("statementDue","Due on listed invoices","Dû sur les factures listées");put("date","Date","Date");put("confirmed","Confirmed","Confirmé");put("disputeOpen","Dispute open","Litige ouvert");
  }
  private static void put(String k,String en,String fr){L.put(k,new String[]{en,fr});}
  static String esc(Object o){
   if(o==null)return "";
   String s=String.valueOf(o);StringBuilder b=new StringBuilder(s.length()+8);
   for(char ch:s.toCharArray()){switch(ch){case '&'->b.append("&amp;");case '<'->b.append("&lt;");case '>'->b.append("&gt;");case '"'->b.append("&quot;");case '\''->b.append("&#39;");default->b.append(ch);}}
   return b.toString();
  }
  static String money(Object minor,int digits,String cur){
   if(minor==null)return "";
   return new BigDecimal(java.math.BigInteger.valueOf(((Number)minor).longValue()),digits).toPlainString()+" "+cur;
  }
  /** Code to display name in the print's language, from the stored {@code currency_display_names} value; empty when the hospital set none. */
  static Map<String,String> currencyNames(Object stored,String loc){
   Map<String,String> out=new HashMap<>();
   if(!(stored instanceof List<?> l))return out;
   String k="fr".equals(loc)?"fr":"en";
   for(Object o:l)if(o instanceof Map<?,?> m&&m.get("code") instanceof String c&&m.get(k) instanceof String n&&!n.isBlank())out.put(c,n);
   return out;
  }
  private static String shown(Map<String,String> names,Object code){String c=code==null?"":String.valueOf(code).trim();return names.getOrDefault(c,c);}
  static String html(String code,String loc,Map<String,Object> t,Map<String,Object> s,int copy,int dg,String cur){return html(code,loc,t,s,copy,dg,cur,Map.of());}
  static String html(String code,String loc,Map<String,Object> t,Map<String,Object> s,int copy,int dg,String cur,Map<String,String> names){
   int i="fr".equals(loc)?1:0;
   cur=cur==null||cur.isEmpty()?cur:shown(names,cur);
   java.util.function.Function<String,String> l=k->esc(L.get(k)[i]);
   StringBuilder h=new StringBuilder();
   h.append("<!doctype html><html lang=\"").append(loc).append("\"><head><meta charset=\"utf-8\"><title>").append(l.apply(code)).append("</title></head><body>");
   // a fixed element repeats on every printed page
   if(t.get("template_id")==null)h.append("<p data-not-official=\"true\" style=\"position:fixed;top:0;left:0;right:0;margin:0;padding:4px;border:2px solid #000;background:#fff;text-align:center;font-weight:bold\">").append(l.apply("notOfficial")).append("</p><div style=\"height:36px\"></div>");
   h.append("<article data-doc=\"").append(esc(code)).append("\" data-copy=\"").append(copy).append("\">");
   if(copy>1)h.append("<p><strong>").append(l.apply("duplicate")).append(" ").append(copy).append("</strong></p>");
   h.append("<h1>").append(l.apply(code)).append("</h1>");
   h.append("<section><h2>").append(l.apply("issuer")).append("</h2><p>").append(esc(t.get("issuer_name")==null?L.get("notOfficial")[i]:t.get("issuer_name"))).append("</p>");
   if(t.get("issuer_tax_id")!=null)h.append("<p>").append(l.apply("taxId")).append(": ").append(esc(t.get("issuer_tax_id"))).append("</p>");
   if(t.get("issuer_address")!=null)h.append("<p>").append(esc(t.get("issuer_address"))).append("</p>");
   if(t.get("series_label")!=null)h.append("<p>").append(l.apply("series")).append(": ").append(esc(t.get("series_label"))).append("</p>");
   h.append("</section>");
   switch(code){
    case "P10"->{
     kv(h,l,"invoiceNo",s.get("invoiceNumber"));kv(h,l,"issuedAt",s.get("issuedAt"));kv(h,l,"status",s.get("status"));
     kv(h,l,"patient",s.get("patientRef"));kv(h,l,"encounter",s.get("encounterRef"));
     h.append("<section><h2>").append(l.apply("charges")).append("</h2><table><thead><tr>");
     for(String k:new String[]{"desc","qty","unit","discount","taxCode","taxRate","net","tax"})h.append("<th>").append(l.apply(k)).append("</th>");
     h.append("</tr></thead><tbody>");
     for(Map<String,Object> r:rows(s.get("lines"))){
      h.append("<tr><td>").append(esc(r.get("description"))).append("</td><td>").append(esc(r.get("quantity"))).append("</td><td>").append(esc(money(r.get("unit_price_minor"),dg,cur)))
       .append("</td><td>").append(esc(money(r.get("discount_minor"),dg,cur))).append("</td><td>").append(esc(r.get("tax_code"))).append("</td><td>").append(esc(r.get("tax_rate_bp")))
       .append("</td><td>").append(esc(money(r.get("net_minor"),dg,cur))).append("</td><td>").append(esc(money(r.get("tax_minor"),dg,cur))).append("</td></tr>");
     }
     h.append("</tbody></table>");
     kv(h,l,"subtotal",money(s.get("subtotalMinor"),dg,cur));kv(h,l,"tax",money(s.get("taxMinor"),dg,cur));kv(h,l,"total",money(s.get("totalMinor"),dg,cur));
     h.append("</section><section><h2>").append(l.apply("payments")).append("</h2>");
     for(Map<String,Object> p:rows(s.get("payments")))
      h.append("<p>").append(l.apply("receiptNo")).append(" ").append(esc(p.get("receipt_number"))).append(" - ").append(esc(p.get("tender_code"))).append(" - ").append(esc(money(p.get("amount_minor"),dg,cur))).append("</p>");
     kv(h,l,"paid",money(s.get("paidMinor"),dg,cur));kv(h,l,"payerAllocated",money(s.get("payerAllocatedMinor"),dg,cur));kv(h,l,"payerSettled",money(s.get("payerSettledMinor"),dg,cur));
     kv(h,l,"refunded",money(s.get("refundedMinor"),dg,cur));kv(h,l,"due",money(s.get("patientDueMinor"),dg,cur));
     if(Boolean.TRUE.equals(s.get("disputeOpen")))h.append("<p>").append(l.apply("disputeOpen")).append("</p>");
     h.append("</section>");
    }
    case "P11"->{
     h.append("<section><h2>").append(l.apply("transaction")).append("</h2>");
     kv(h,l,"receiptNo",s.get("receiptNumber"));kv(h,l,"invoiceNo",s.get("invoiceNumber"));kv(h,l,"confirmed",s.get("confirmedAt"));h.append("</section>");
     h.append("<section><h2>").append(l.apply("payments")).append("</h2>");
     kv(h,l,"amount",money(s.get("amountMinor"),dg,cur));kv(h,l,"tender",s.get("tenderCode"));kv(h,l,"received",money(s.get("receivedMinor"),dg,cur));
     kv(h,l,"change",money(s.get("changeMinor"),dg,cur));kv(h,l,"balanceAfter",money(s.get("balanceAfterMinor"),dg,cur));kv(h,l,"reference",s.get("reference"));
     for(Map<String,Object> r:rows(s.get("refunds")))h.append("<p>").append(l.apply("refunds")).append(": ").append(esc(r.get("status"))).append(" ").append(esc(money(r.get("amount_minor"),dg,cur))).append("</p>");
     h.append("</section><section><h2>").append(l.apply("accountability")).append("</h2>");
     kv(h,l,"cashier",s.get("cashierRef"));kv(h,l,"shift",s.get("shiftRef"));kv(h,l,"journal",s.get("ledgerJournalId"));h.append("</section>");
    }
    case "DOC-M19-03"->{
     kv(h,l,"shift",s.get("shiftId"));kv(h,l,"cashier",s.get("cashierRef"));kv(h,l,"closedBy",s.get("closedByRef"));kv(h,l,"openedAt",s.get("openedAt"));kv(h,l,"closedAt",s.get("closedAt"));
     h.append("<section><h2>").append(l.apply("DOC-M19-03")).append("</h2>");
     kv(h,l,"openingFloat",money(s.get("openingFloatMinor"),dg,cur));kv(h,l,"expectedCash",money(s.get("expectedCashMinor"),dg,cur));kv(h,l,"countedCash",money(s.get("countedCashMinor"),dg,cur));
     kv(h,l,"variance",money(s.get("varianceMinor"),dg,cur));kv(h,l,"varianceReason",s.get("varianceReason"));h.append("</section>");
     h.append("<section><h2>").append(l.apply("payments")).append("</h2><table><thead><tr><th>").append(l.apply("tender")).append("</th><th>").append(l.apply("count")).append("</th><th>").append(l.apply("amount")).append("</th></tr></thead><tbody>");
     for(Map<String,Object> r:rows(s.get("paymentsByTender")))h.append("<tr><td>").append(esc(r.get("tender_code"))).append("</td><td>").append(esc(r.get("n"))).append("</td><td>").append(esc(money(r.get("total_minor"),dg,cur))).append("</td></tr>");
     h.append("</tbody></table>");kv(h,l,"refunds",s.get("settledRefundCount")+" / "+money(s.get("settledRefundMinor"),dg,cur));h.append("</section>");
    }
    case "DOC-M19-04"->{
     kv(h,l,"account",s.get("accountId"));kv(h,l,"patient",s.get("patientRef"));kv(h,l,"encounter",s.get("encounterRef"));
     h.append("<section><h2>").append(l.apply("charges")).append("</h2><table><thead><tr>");
     for(String k:new String[]{"desc","qty","unit","discount","taxCode","taxRate","net","tax","source","sourceRef","status"})h.append("<th>").append(l.apply(k)).append("</th>");
     h.append("</tr></thead><tbody>");
     for(Map<String,Object> r:rows(s.get("charges")))
      h.append("<tr><td>").append(esc(r.get("description"))).append("</td><td>").append(esc(r.get("quantity"))).append("</td><td>").append(esc(money(r.get("unit_price_minor"),dg,cur)))
       .append("</td><td>").append(esc(money(r.get("discount_minor"),dg,cur))).append("</td><td>").append(esc(r.get("tax_code"))).append("</td><td>").append(esc(r.get("tax_rate_bp")))
       .append("</td><td>").append(esc(money(r.get("net_minor"),dg,cur))).append("</td><td>").append(esc(money(r.get("tax_minor"),dg,cur))).append("</td><td>").append(esc(r.get("source_kind")))
       .append("</td><td>").append(esc(r.get("source_ref"))).append("</td><td>").append(esc(r.get("status"))).append("</td></tr>");
     h.append("</tbody></table>");kv(h,l,"net",money(s.get("netMinor"),dg,cur));kv(h,l,"tax",money(s.get("taxMinor"),dg,cur));kv(h,l,"total",money(s.get("totalMinor"),dg,cur));h.append("</section>");
    }
    case "DOC-M19-05"->{
     kv(h,l,"patient",s.get("patientRef"));kv(h,l,"encounter",s.get("encounterRef"));kv(h,l,"receiptNo",s.get("receiptNumber"));kv(h,l,"invoiceNo",s.get("invoiceNumber"));
     kv(h,l,"amount",money(s.get("amountMinor"),dg,cur));kv(h,l,"tender",s.get("tenderCode"));kv(h,l,"balanceAfter",money(s.get("balanceAfterMinor"),dg,cur));
     kv(h,l,"reference",s.get("reference"));kv(h,l,"confirmed",s.get("confirmedAt"));kv(h,l,"cashier",s.get("cashierRef"));
    }
    case "DOC-M19-06","DOC-M19-08"->{
     kv(h,l,"patient",s.get("patientRef"));kv(h,l,"encounter",s.get("encounterRef"));kv(h,l,"invoiceNo",s.get("invoiceNumber"));
     h.append("<section><h2>").append(l.apply("originalPayment")).append("</h2>");
     kv(h,l,"receiptNo",s.get("receiptNumber"));kv(h,l,"tender",s.get("tenderCode"));kv(h,l,"tenderKind",s.get("tenderKind"));h.append("</section>");
     h.append("<section><h2>").append(l.apply(code)).append("</h2>");
     kv(h,l,"authorizedAmount",money(s.get("amountMinor"),dg,cur));kv(h,l,"status",s.get("status"));kv(h,l,"reason",s.get("reason"));kv(h,l,"shift",s.get("shiftRef"));
     kv(h,l,"requestedBy",s.get("requestedByRef"));kv(h,l,"date",s.get("requestedAt"));kv(h,l,"decidedBy",s.get("decidedByRef"));kv(h,l,"confirmed",s.get("decidedAt"));kv(h,l,"decisionNote",s.get("decisionNote"));
     kv(h,l,"settledBy",s.get("settledByRef"));kv(h,l,"settlementRef",s.get("settlementRef"));
     h.append("</section>");
    }
    case "DOC-M19-09"->{
     kv(h,l,"period",s.get("periodFrom")+" / "+s.get("periodUntil"));
     h.append("<section><h2>").append(l.apply("payments")).append("</h2><table><thead><tr><th>Cur.</th><th>").append(l.apply("tender")).append("</th><th>").append(l.apply("count")).append("</th><th>").append(l.apply("amount")).append("</th></tr></thead><tbody>");
     for(Map<String,Object> r:rows(s.get("paymentsByTender")))h.append("<tr><td>").append(esc(shown(names,r.get("currency")))).append("</td><td>").append(esc(r.get("tender_code"))).append("</td><td>").append(esc(r.get("n"))).append("</td><td>").append(esc(rowMoney(names,r,"total_minor"))).append("</td></tr>");
     h.append("</tbody></table></section><section><h2>").append(l.apply("refunds")).append("</h2><table><tbody>");
     for(Map<String,Object> r:rows(s.get("refunds")))h.append("<tr><td>").append(esc(shown(names,r.get("currency")))).append("</td><td>").append(esc(r.get("n"))).append("</td><td>").append(esc(rowMoney(names,r,"total_minor"))).append("</td></tr>");
     h.append("</tbody></table></section><section><h2>").append(l.apply("invoicesIssued")).append("</h2><table><tbody>");
     for(Map<String,Object> r:rows(s.get("invoicesIssued")))h.append("<tr><td>").append(esc(shown(names,r.get("currency")))).append("</td><td>").append(esc(r.get("n"))).append("</td><td>").append(esc(rowMoney(names,r,"total_minor"))).append("</td></tr>");
     h.append("</tbody></table></section><section><h2>").append(l.apply("netByCurrency")).append("</h2><table><tbody>");
     for(Map<String,Object> r:rows(s.get("netByCurrency")))
      h.append("<tr><td>").append(esc(shown(names,r.get("currency")))).append("</td><td>").append(esc(rowMoney(names,r,"paidMinor"))).append("</td><td>").append(esc(rowMoney(names,r,"refundedMinor"))).append("</td><td>").append(esc(rowMoney(names,r,"netMinor"))).append("</td></tr>");
     h.append("</tbody></table></section><section><h2>").append(l.apply("shifts")).append("</h2><table><tbody>");
     for(Map<String,Object> r:rows(s.get("shifts")))
      h.append("<tr><td>").append(esc(shortRef(r.get("shift_id")))).append("</td><td>").append(esc(shortRef(r.get("cashier_id")))).append("</td><td>").append(esc(r.get("status"))).append("</td><td>").append(esc(rowMoney(names,r,"variance_minor"))).append("</td></tr>");
     h.append("</tbody></table>");
     if(Boolean.TRUE.equals(s.get("shiftsTruncated")))h.append("<p>").append(l.apply("truncated")).append("</p>");
     h.append("</section>");
    }
    default->{
     kv(h,l,"patient",s.get("patientRef"));kv(h,l,"encounter",s.get("encounterRef"));
     kv(h,l,"period",(s.get("periodFrom")==null?"":s.get("periodFrom"))+" / "+(s.get("periodUntil")==null?"":s.get("periodUntil")));
     h.append("<section><h2>").append(l.apply("charges")).append("</h2><table><tbody>");
     for(Map<String,Object> r:rows(s.get("charges")))
      h.append("<tr><td>").append(esc(r.get("description"))).append("</td><td>").append(esc(r.get("quantity"))).append("</td><td>").append(esc(money(r.get("net_minor"),dg,cur)))
       .append("</td><td>").append(esc(money(r.get("tax_minor"),dg,cur))).append("</td><td>").append(esc(r.get("status"))).append("</td></tr>");
     h.append("</tbody></table></section><section><h2>").append(l.apply("invoices")).append("</h2><table><tbody>");
     for(Map<String,Object> r:rows(s.get("invoices")))
      h.append("<tr><td>").append(esc(r.get("invoice_number"))).append("</td><td>").append(esc(r.get("status"))).append("</td><td>").append(esc(money(r.get("total_minor"),dg,cur))).append("</td></tr>");
     h.append("</tbody></table></section><section><h2>").append(l.apply("payments")).append("</h2><table><tbody>");
     for(Map<String,Object> r:rows(s.get("payments")))
      h.append("<tr><td>").append(esc(r.get("receipt_number"))).append("</td><td>").append(esc(r.get("tender_code"))).append("</td><td>").append(esc(money(r.get("amount_minor"),dg,cur))).append("</td></tr>");
     h.append("</tbody></table></section><section><h2>").append(l.apply("refunds")).append("</h2><table><tbody>");
     for(Map<String,Object> r:rows(s.get("refunds")))
      h.append("<tr><td>").append(esc(r.get("invoice_number"))).append("</td><td>").append(esc(money(r.get("amount_minor"),dg,cur))).append("</td></tr>");
     h.append("</tbody></table></section><section>");
     kv(h,l,"invoiced",money(s.get("invoicedMinor"),dg,cur));kv(h,l,"paid",money(s.get("paidMinor"),dg,cur));kv(h,l,"refunded",money(s.get("refundedMinor"),dg,cur));
     kv(h,l,"payerAllocated",money(s.get("payerAllocatedMinor"),dg,cur));kv(h,l,"statementDue",money(s.get("statementDueMinor"),dg,cur));h.append("</section>");
    }
   }
   if(t.get("legal_notice_text")!=null)h.append("<section><p>").append(esc(t.get("legal_notice_text"))).append("</p></section>");
   if(t.get("footer_text")!=null)h.append("<footer><p>").append(esc(t.get("footer_text"))).append("</p></footer>");
   h.append("</article></body></html>");
   return h.toString();
  }
  private static String rowMoney(Map<String,String> names,Map<String,Object> r,String key){
   Object v=r.get(key);if(v==null)return "";
   return money(v,((Number)r.get("minorDigits")).intValue(),shown(names,r.get("currency")));
  }
  @SuppressWarnings("unchecked") private static List<Map<String,Object>> rows(Object o){return o==null?List.of():(List<Map<String,Object>>)o;}
  private static final Set<String> REF_KEYS=Set.of("cashier","closedBy","requestedBy","decidedBy","settledBy","shift","journal");
  private static final java.util.regex.Pattern UUID_RE=java.util.regex.Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");
  static Object shortRef(Object v){String t=String.valueOf(v);return UUID_RE.matcher(t).matches()?t.substring(0,8):v;}
  private static void kv(StringBuilder h,java.util.function.Function<String,String> l,String k,Object v){
   if(v==null||"".equals(v))return;   // a figure that does not apply (change on a mobile money payment) is left out, never printed blank
   // Staff, till and journal are shown as a short reference, never the full internal identifier: no staff directory is reachable from this service.
   if(REF_KEYS.contains(k))v=shortRef(v);
   h.append("<p><span>").append(l.apply(k)).append("</span>: <span>").append(esc(v)).append("</span></p>");
  }
 }
}
