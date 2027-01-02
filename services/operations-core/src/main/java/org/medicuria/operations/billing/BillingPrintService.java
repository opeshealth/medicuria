package org.medicuria.operations.billing;

import org.medicuria.operations.api.FacilityClock;
import org.medicuria.operations.api.FacilitySettingValues;
import org.medicuria.operations.api.FacilityBranding;
import org.medicuria.operations.api.StaffNames;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.BiFunction;
import java.util.function.Supplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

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
 *
 * Universal letterhead and footer (owner's drawing 0-letterhead.html): the hospital name, seal or logo, address, telephone and
 * e-mail come from the M29 facility profile of the facility, the tax number (NIU) and authorisation number from the registered
 * facility settings when set (see letterhead()), and only then from the approved template's free-text issuer fields, so existing
 * templates keep working unchanged. A locale of "bi" renders one bilingual copy (structural labels in French and English, then
 * an English and a French footer section); it is stored under its primary template locale because the locale column only allows
 * en/fr. The footer prints a real QR code of the /verify address (BillingQr, no library) with the same address and code as text.
 *
 * Drawing 1 (cashier): each document has its drawn paper (80 mm, A5 or A4; two M19 settings), its drawn signature lines and the amount in
 * words. The stored snapshot keeps codes and references; the printed copy shows the patient's name when it is known here, and the
 * hospital's own time.
 */
@Service
public class BillingPrintService {
 /** Closed vocabulary of printable documents; mirrors the V127 database constraint. */
 static final List<String> DOC_CODES=List.of("P10","P11","DOC-M19-03","DOC-M19-04","DOC-M19-05","DOC-M19-06","DOC-M19-07","DOC-M19-08","DOC-M19-09",
  "DOC-M19-10","DOC-M19-11","DOC-M19-12","DOC-M19-13","DOC-M19-14",
  "DOC-M19-15","DOC-M19-16","DOC-M19-17","DOC-M19-18","DOC-M19-19","DOC-M19-20","DOC-M19-21","DOC-M19-22","DOC-M19-23",
  "DOC-M19-24","DOC-M19-25","DOC-M19-26","DOC-M19-27","DOC-M19-28","DOC-M19-29","DOC-M19-30",
  "DOC-M20-01","DOC-M20-02","DOC-M20-03","DOC-M20-07");   // V509 + drawn catalogue V515
 private final BillingCore core;
 private final BillingService billing;
 /** The facility time zone (M02's setting, else the install default), read before the transaction and kept for the copy made in it. */
 private final BiFunction<UUID,UUID,Optional<ZoneId>> zones;
 private final Map<UUID,ZoneId> zoneOf=new ConcurrentHashMap<>();
 /** Address of the hospital's web app (medicuria.ops.web-origin), so a phone camera opens the check; empty when it is not configured. */
 private final String webOrigin;
 @Autowired
 public BillingPrintService(BillingCore core,BillingService billing,@Value("${medicuria.ops.facility-zone:}") String facilityZone,@Value("${medicuria.ops.web-origin:}") String webOrigin){
  this(core,billing,FacilityClock.zones(facilityZone),webOrigin);
 }
 /** Test seam: no zone source (printed times are UTC) and no web address. */
 BillingPrintService(BillingCore core,BillingService billing){this(core,billing,(cell,facility)->Optional.empty(),"");}
 private BillingPrintService(BillingCore core,BillingService billing,BiFunction<UUID,UUID,Optional<ZoneId>> zones,String webOrigin){
  this.core=core;this.billing=billing;this.zones=zones;
  this.webOrigin=webOrigin!=null&&webOrigin.strip().matches("https://[A-Za-z0-9.-]+(:[0-9]{1,5})?")?webOrigin.strip():"";
 }
 /** A print command. The zone is asked outside the transaction (FacilityZones may call M02); the last known one stays in use while M02 is down. */
 private Map<String,Object> printing(Cmd c,String fingerprint,Supplier<Map<String,Object>> body){
  zones.apply(c.actor().cell(),c.actor().facility()).ifPresent(z->zoneOf.put(c.actor().facility(),z));
  return core.command(c,fingerprint,body);
 }

 // ------------------------------------------------------------------ template configuration (maker-checker)
 /** Proposes the hospital's own wording for one document and language (DRAFT). Needs m19:config; it prints nothing until approved. */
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
 /** Puts a template in force. Needs m19:config_approve; its author only where the hospital allows one person. The one in force must be retired first. */
 public Map<String,Object> approveTemplate(Cmd c,UUID id){
  OperationWorkflow.Actor a=c.actor();a.require("m19:config_approve");
  return core.command(c,BillingCore.fingerprint("print.template.approve","id",id),()->approveOne(c,id));
 }
 /** The second person puts all listed proposals in force in one step: every one of them, or none. Needs m19:config_approve; an author only where the hospital allows one person. */
 public Map<String,Object> approveTemplates(Cmd c,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:config_approve");
  List<UUID> ids=Body.of(raw,"templateIds").uuids("templateIds",200);
  return core.command(c,BillingCore.fingerprint("print.template.approve_all","ids",ids),()->{
   for(UUID id:ids)approveOne(c,id);
   return Map.of("approved",ids.size());
  });
 }
 /** Inside the command's transaction: checks and approves one proposal. */
 private Map<String,Object> approveOne(Cmd c,UUID id){
   OperationWorkflow.Actor a=c.actor();
   Map<String,Object> t=template(a,id);
   if(!"DRAFT".equals(t.get("status")))throw BillingException.conflict("invalid_state");
   boolean alone=a.actor().equals(t.get("created_by"));
   if(alone&&!BillingConfigService.oneMayDecide(core,a,"print-templates"))throw BillingException.denied("maker_checker_violation");
   Long active=core.jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m19_print_templates WHERE cell_id=? AND facility_id=? AND doc_code=? AND locale=? AND status='ACTIVE'",
    Long.class,a.cell(),a.facility(),t.get("doc_code"),t.get("locale"));
   if(active!=null&&active>0)throw BillingException.conflict("template_active_exists");
   core.jdbc.update("UPDATE medicuria_operations.m19_print_templates SET status='ACTIVE',approved_by=?,approved_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND template_id=? AND status='DRAFT'",
    a.actor(),a.cell(),a.facility(),id);
   core.event(c,"PRINT_TEMPLATE",id,"APPROVED","DRAFT","ACTIVE",null,Map.of());
   if(alone)core.event(c,"PRINT_TEMPLATE",id,"BILLING_SETUP_DECIDED_WITHOUT_SECOND_PERSON","DRAFT","ACTIVE",null,Map.of("docCode",t.get("doc_code"),"locale",t.get("locale")));
   return Map.of("templateId",id.toString(),"status","ACTIVE");
 }
 /**
  * Proposes the standard wording for every document and language that has no template in force or waiting. A new hospital starts with no template at
  * all; one person presses this once and a second person approves them once. It proposes only: nobody's approval is written here. The hospital name
  * is the one in the hospital profile, which the letterhead follows afterwards. Needs m19:config.
  */
 public Map<String,Object> prepareTemplates(Cmd c){
  OperationWorkflow.Actor a=c.actor();a.require("m19:config");
  return core.command(c,BillingCore.fingerprint("print.template.prepare"),()->{
   var branding=FacilityBranding.read(core.jdbc,a.cell(),a.facility());String hospital=branding.name();
   if(hospital==null||hospital.isBlank())throw BillingException.conflict("hospital_name_not_set");
   Set<String> there=new HashSet<>(core.jdbc.queryForList("SELECT doc_code||' '||locale FROM medicuria_operations.m19_print_templates WHERE cell_id=? AND facility_id=? AND status IN('DRAFT','ACTIVE')",
    String.class,a.cell(),a.facility()));
   int made=0;
   for(String code:new TreeSet<>(DOC_CODES))for(String locale:List.of("en","fr")){
    if(there.contains(code+" "+locale))continue;
    UUID id=UUID.randomUUID();String issuer=branding.nameIn(locale);
    core.jdbc.update("INSERT INTO medicuria_operations.m19_print_templates(cell_id,facility_id,template_id,doc_code,locale,issuer_name,legal_notice_text,created_by) VALUES(?,?,?,?,?,?,?,?)",
     a.cell(),a.facility(),id,code,locale,issuer.length()>240?issuer.substring(0,240):issuer,"fr".equals(locale)?"Document non fiscal":"Not a fiscal document",a.actor());
    core.event(c,"PRINT_TEMPLATE",id,"CREATED",null,"DRAFT",null,Map.of("docCode",code,"locale",locale));
    made++;
   }
   return Map.of("prepared",made);
  });
 }
 /** Takes a template out of force. Needs m19:config. Until another is approved, the documents that need it are refused. */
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
 /** All templates, newest first, at most 200. Needs m19:read. */
 public List<Map<String,Object>> templates(OperationWorkflow.Actor a){
  a.require("m19:read");
  return core.scoped(a,()->core.jdbc.queryForList("SELECT template_id AS \"templateId\",doc_code AS \"docCode\",locale,issuer_name AS \"issuerName\",issuer_tax_id AS \"issuerTaxId\",issuer_address AS \"issuerAddress\","+
   "series_label AS \"seriesLabel\",footer_text AS \"footerText\",legal_notice_text AS \"legalNoticeText\",status,created_by AS \"createdBy\",approved_by AS \"approvedBy\",(created_by=?) AS \"proposedByMe\",(medicuria_operations.hospital_setting(cell_id,facility_id,'M19','billing_setup_needs_second_person',1)=0) AS \"ownDecisionAllowed\" "+
   "FROM medicuria_operations.m19_print_templates WHERE cell_id=? AND facility_id=? ORDER BY created_at DESC,template_id LIMIT 200",a.actor(),a.cell(),a.facility()));
 }
 private Map<String,Object> template(OperationWorkflow.Actor a,UUID id){
  List<Map<String,Object>> r=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_print_templates WHERE cell_id=? AND facility_id=? AND template_id=? FOR UPDATE",a.cell(),a.facility(),id);
  if(r.isEmpty())throw BillingException.notFound("not_found");
  return r.getFirst();
 }
 /** The approved template of a document in this language, or a refusal that names what is missing. */
 private Map<String,Object> activeTemplate(OperationWorkflow.Actor a,String docCode,String locale){
  if("bi".equals(locale)){
   // One bilingual copy: the French template is primary (the drawing's first language choice), English the other when approved.
   Map<String,Object> t=templateRow(a,docCode,"fr").orElseGet(()->templateRow(a,docCode,"en").orElse(null));
   if(t==null)throw BillingException.notConfigured("print_template_not_configured:"+docCode+":bi");
   return t;
  }
  return templateRow(a,docCode,locale).orElseThrow(()->BillingException.notConfigured("print_template_not_configured:"+docCode+":"+locale));
 }
 /** The ACTIVE template for a language, or (for "bi") the French one else the English one else empty (the receipt's not-official path). */
 private Map<String,Object> templateAny(OperationWorkflow.Actor a,String docCode,String locale){
  if("bi".equals(locale))return templateRow(a,docCode,"fr").orElseGet(()->templateRow(a,docCode,"en").orElse(Map.of()));
  return templateRow(a,docCode,locale).orElse(Map.of());
 }
 private Optional<Map<String,Object>> templateRow(OperationWorkflow.Actor a,String docCode,String locale){
  return core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_print_templates WHERE cell_id=? AND facility_id=? AND doc_code=? AND locale=? AND status='ACTIVE'",a.cell(),a.facility(),docCode,locale).stream().findFirst();
 }
 private static String locale(String l){
  if(!"en".equals(l)&&!"fr".equals(l)&&!"bi".equals(l))throw BillingException.bad("invalid_locale");
  return l;
 }
 private int digits(OperationWorkflow.Actor a,String currency){
  Integer d=core.jdbc.queryForObject("SELECT minor_digits FROM medicuria_operations.m19_currencies WHERE cell_id=? AND facility_id=? AND code=?",Integer.class,a.cell(),a.facility(),currency);
  if(d==null)throw BillingException.notConfigured("currency_not_configured");
  return d;
 }

 // ------------------------------------------------------------------ P10 invoice
 /**
  * Prints an invoice as it stands now, with its payments and what is left to pay. Needs m19:print, like every document below. A draft or a
  * cancelled invoice is refused; a later print is a new copy, never a change of an earlier one.
  */
 public Map<String,Object> printInvoice(Cmd c,UUID invoiceId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.invoice","id",invoiceId,"loc",locale),()->{
   Map<String,Object> inv=billing.lockInvoice(a,invoiceId);
   if(!List.of("ISSUED","SETTLED").contains(inv.get("status")))throw BillingException.conflict("invoice_not_printable");
   Map<String,Object> t=activeTemplate(a,"P10",locale);
   String cur=inv.get("currency").toString().trim();int dg=digits(a,cur);
   Map<String,Object> account=core.jdbc.queryForMap("SELECT patient_ref,encounter_ref FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=?",a.cell(),a.facility(),inv.get("account_id"));
   List<Map<String,Object>> lines=billLines(a,invoiceId,locale,"l.quantity,l.unit_price_minor,l.discount_minor,l.tax_code,l.tax_rate_bp,l.net_minor,l.tax_minor");
   List<Map<String,Object>> pays=core.jdbc.queryForList("SELECT receipt_number,tender_code,amount_minor,created_at FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND invoice_id=? AND status='CONFIRMED' ORDER BY receipt_number",a.cell(),a.facility(),invoiceId);
   long refunded=sumLong("SELECT COALESCE(sum(amount_minor),0) FROM medicuria_operations.m19_refunds WHERE cell_id=? AND facility_id=? AND invoice_id=? AND status='SETTLED'",a,invoiceId);
   Map<String,Object> s=new LinkedHashMap<>();
   s.put("invoiceId",invoiceId.toString());s.put("invoiceNumber",inv.get("invoice_number"));s.put("status",inv.get("status"));s.put("currency",cur);s.put("minorDigits",dg);
   s.put("patientRef",String.valueOf(account.get("patient_ref")));s.put("encounterRef",account.get("encounter_ref")==null?null:account.get("encounter_ref").toString());
   s.put("issuedAt",String.valueOf(inv.get("issued_at")));
   s.put("lines",lines);s.put("subtotalMinor",inv.get("subtotal_minor"));s.put("taxMinor",inv.get("tax_minor"));s.put("totalMinor",inv.get("total_minor"));
   s.put("paidMinor",inv.get("paid_minor"));s.put("payerAllocatedMinor",inv.get("payer_allocated_minor"));s.put("payerSettledMinor",inv.get("payer_settled_minor"));s.put("creditedMinor",inv.get("credited_minor"));
   s.put("refundedMinor",refunded);
   s.put("patientDueMinor",((Number)inv.get("total_minor")).longValue()-((Number)inv.get("paid_minor")).longValue()-((Number)inv.get("payer_allocated_minor")).longValue()-((Number)inv.get("credited_minor")).longValue());
   s.put("payments",pays);s.put("disputeOpen",inv.get("dispute_open"));
   return store(c,a,"P10","INVOICE",invoiceId,locale,t,s,null,null,dg,cur);
  });
 }

 // ------------------------------------------------------------------ P11 receipt: the only receipt issuance and reprint register
 /** Prints for the cashier and for the print desk. Without an approved template the copy is stored and marked as not official. */
 public Map<String,Object> printReceipt(Cmd c,UUID paymentId,String loc){
  OperationWorkflow.Actor a=c.actor();if(!a.permissions().contains("m19:cashier"))a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.receipt","id",paymentId,"loc",locale),()->{
   List<Map<String,Object>> pr=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND payment_id=? FOR UPDATE",a.cell(),a.facility(),paymentId);
   if(pr.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> p=pr.getFirst();
   if(!"CONFIRMED".equals(p.get("status")))throw BillingException.conflict("payment_not_printable");
   // A payment taken over several bills prints ONE receipt for all of them, whichever of its payments is asked (V1860).
   if(p.get("group_id")!=null){Map<String,Object> whole=groupReceipt(c,a,(UUID)p.get("group_id"),locale);if(whole!=null)return whole;}
   Map<String,Object> t=templateAny(a,"P11",locale);
   String cur=p.get("currency").toString().trim();int dg=digits(a,cur);
   Map<String,Object> rc=core.jdbc.queryForMap("SELECT receipt_number,invoice_number,amount_minor,tender_code,received_minor,change_minor,balance_after_minor,issued_by,issued_at FROM medicuria_operations.m19_receipts WHERE cell_id=? AND facility_id=? AND payment_id=?",a.cell(),a.facility(),paymentId);
   List<UUID> journal=core.jdbc.queryForList("SELECT journal_id FROM medicuria_operations.m19_journals WHERE cell_id=? AND facility_id=? AND kind='PAYMENT' AND source_id=?",UUID.class,a.cell(),a.facility(),paymentId);
   List<Map<String,Object>> refunds=core.jdbc.queryForList("SELECT status,amount_minor,kind FROM medicuria_operations.m19_refunds WHERE cell_id=? AND facility_id=? AND payment_id=? ORDER BY requested_at",a.cell(),a.facility(),paymentId);
   Map<String,Object> s=new LinkedHashMap<>();
   s.put("paymentId",paymentId.toString());s.put("receiptNumber",rc.get("receipt_number"));s.put("invoiceId",p.get("invoice_id").toString());s.put("invoiceNumber",rc.get("invoice_number"));
   s.put("amountMinor",rc.get("amount_minor"));s.put("currency",cur);s.put("minorDigits",dg);s.put("tenderCode",rc.get("tender_code"));
   List<String> tenderKind=core.jdbc.queryForList("SELECT kind FROM medicuria_operations.m19_tender_types WHERE cell_id=? AND facility_id=? AND code=?",String.class,a.cell(),a.facility(),rc.get("tender_code"));
   if(!tenderKind.isEmpty())s.put("tenderKind",tenderKind.getFirst());
   s.put("receivedMinor",rc.get("received_minor"));s.put("changeMinor",rc.get("change_minor"));s.put("balanceAfterMinor",rc.get("balance_after_minor"));
   s.put("confirmedAt",String.valueOf(rc.get("issued_at")));s.put("reference",p.get("external_ref")==null?p.get("gateway_ref"):p.get("external_ref"));
   s.put("cashierRef",String.valueOf(rc.get("issued_by")));s.put("shiftRef",p.get("shift_id")==null?null:p.get("shift_id").toString());
   s.put("ledgerJournalId",journal.isEmpty()?null:journal.getFirst().toString());
   s.put("refunds",refunds);
   // As drawn: the patient, the items of the bill this receipt paid and the ledger entry of the payment.
   Map<String,Object> acct=core.jdbc.queryForMap("SELECT ac.patient_ref,ac.encounter_ref FROM medicuria_operations.m19_invoices i JOIN medicuria_operations.m19_accounts ac ON ac.cell_id=i.cell_id AND ac.facility_id=i.facility_id AND ac.account_id=i.account_id "+
    "WHERE i.cell_id=? AND i.facility_id=? AND i.invoice_id=?",a.cell(),a.facility(),p.get("invoice_id"));
   s.put("patientRef",String.valueOf(acct.get("patient_ref")));s.put("encounterRef",acct.get("encounter_ref")==null?null:acct.get("encounter_ref").toString());
   s.put("lines",billLines(a,p.get("invoice_id"),locale,"l.quantity,l.unit_price_minor,l.discount_minor,l.net_minor,l.tax_minor"));
   s.put("journalLines",journal.isEmpty()?List.of():core.jdbc.queryForList("SELECT l.account_code,"+LedgerAccountNames.shown("x.name")+" AS name,l.debit_minor,l.credit_minor FROM medicuria_operations.m19_journal_lines l "+
    "JOIN medicuria_operations.m19_ledger_accounts x ON x.cell_id=l.cell_id AND x.facility_id=l.facility_id AND x.code=l.account_code "+
    "WHERE l.cell_id=? AND l.facility_id=? AND l.journal_id=? ORDER BY l.line_no",a.cell(),a.facility(),journal.getFirst()));
   return store(c,a,"P11","PAYMENT",paymentId,locale,t,s,null,null,dg,cur);
  });
 }

 /**
  * The one receipt of a payment taken over several bills: every bill with its lines, what it received and what it still owes, then the total, the
  * money given, the change and what is left to pay on these bills. Its number is the first receipt of the group, and its copies are counted on that
  * first payment, so a reprint asked from any bill of the group is a copy of the same paper. Null for a group of one bill: the ordinary receipt says it all.
  */
 private Map<String,Object> groupReceipt(Cmd c,OperationWorkflow.Actor a,UUID group,String locale){
  List<Map<String,Object>> parts=core.jdbc.queryForList("SELECT p.payment_id,p.invoice_id,p.shift_id,r.receipt_number,r.invoice_number,r.amount_minor,r.balance_after_minor,r.issued_by,r.issued_at "+
   "FROM medicuria_operations.m19_payments p JOIN medicuria_operations.m19_receipts r ON r.cell_id=p.cell_id AND r.facility_id=p.facility_id AND r.payment_id=p.payment_id "+
   "WHERE p.cell_id=? AND p.facility_id=? AND p.group_id=? ORDER BY r.receipt_number FOR UPDATE OF p",a.cell(),a.facility(),group);
  if(parts.size()<2)return null;
  Map<String,Object> g=core.jdbc.queryForMap("SELECT * FROM medicuria_operations.m19_payment_groups WHERE cell_id=? AND facility_id=? AND group_id=?",a.cell(),a.facility(),group);
  Map<String,Object> lead=parts.getFirst();UUID leadPayment=(UUID)lead.get("payment_id");
  Map<String,Object> t=templateAny(a,"P11",locale);
  String cur=g.get("currency").toString().trim();int dg=digits(a,cur);
  Map<String,Object> s=new LinkedHashMap<>();
  s.put("paymentId",leadPayment.toString());s.put("paymentGroupId",group.toString());s.put("receiptNumber",lead.get("receipt_number"));
  s.put("amountMinor",g.get("amount_minor"));s.put("currency",cur);s.put("minorDigits",dg);s.put("tenderCode",g.get("tender_code"));
  List<String> tenderKind=core.jdbc.queryForList("SELECT kind FROM medicuria_operations.m19_tender_types WHERE cell_id=? AND facility_id=? AND code=?",String.class,a.cell(),a.facility(),g.get("tender_code"));
  if(!tenderKind.isEmpty())s.put("tenderKind",tenderKind.getFirst());
  Number received=(Number)g.get("received_minor");long left=0;
  s.put("receivedMinor",received);s.put("changeMinor",received==null?null:received.longValue()-((Number)g.get("amount_minor")).longValue());
  s.put("confirmedAt",String.valueOf(lead.get("issued_at")));s.put("reference",g.get("external_ref"));
  s.put("cashierRef",String.valueOf(lead.get("issued_by")));s.put("shiftRef",lead.get("shift_id")==null?null:lead.get("shift_id").toString());
  s.put("patientRef",String.valueOf(g.get("patient_ref")));
  List<Map<String,Object>> bills=new ArrayList<>(),refunds=new ArrayList<>();List<String> journals=new ArrayList<>();
  for(Map<String,Object> part:parts){
   Map<String,Object> bill=new LinkedHashMap<>();
   bill.put("paymentId",part.get("payment_id").toString());bill.put("invoiceId",part.get("invoice_id").toString());bill.put("invoiceNumber",part.get("invoice_number"));
   bill.put("receiptNumber",part.get("receipt_number"));bill.put("amountMinor",part.get("amount_minor"));bill.put("balanceAfterMinor",part.get("balance_after_minor"));
   bill.put("billLines",billLines(a,part.get("invoice_id"),locale,"l.quantity,l.unit_price_minor,l.discount_minor,l.net_minor,l.tax_minor"));
   bills.add(bill);left+=((Number)part.get("balance_after_minor")).longValue();
   refunds.addAll(core.jdbc.queryForList("SELECT status,amount_minor,kind FROM medicuria_operations.m19_refunds WHERE cell_id=? AND facility_id=? AND payment_id=? ORDER BY requested_at",a.cell(),a.facility(),part.get("payment_id")));
   // The ledger entry of each bill stays in the stored record of the copy, as on the receipt of one bill; it is never printed for the patient.
   for(UUID j:core.jdbc.queryForList("SELECT journal_id FROM medicuria_operations.m19_journals WHERE cell_id=? AND facility_id=? AND kind='PAYMENT' AND source_id=?",UUID.class,a.cell(),a.facility(),part.get("payment_id")))journals.add(j.toString());
  }
  s.put("balanceAfterMinor",left);s.put("bills",bills);s.put("refunds",refunds);s.put("ledgerJournalIds",journals);
  return store(c,a,"P11","PAYMENT",leadPayment,locale,t,s,null,null,dg,cur);
 }

 // ------------------------------------------------------------------ DOC-M19-07 statement of account
 /** States of a listed charge that no issued invoice carries yet (DRAFT: it stands on a draft invoice). */
 /**
  * The lines of a bill for a paper in one language. A line keeps the name its charge was given; when that name is the price list's own name of the
  * item (English or French), the paper says the item's name in the language of the print, so an English receipt no longer names a service in French
  * where the price list holds both names. A name typed by a person, an item without a name in that language and a copy in both languages stay as written.
  * {@code columns}: the other columns of m19_invoice_lines the paper prints, written with the alias l (a constant of this class, never input).
  */
 private List<Map<String,Object>> billLines(OperationWorkflow.Actor a,Object invoiceId,String locale,String columns){
  return core.jdbc.queryForList("SELECT l.line_no,CASE WHEN ? IN('en','fr') AND btrim(l.description) IN(btrim(cc.description),btrim(cc.description_fr)) "+
   "THEN COALESCE(NULLIF(btrim(CASE WHEN ?='fr' THEN cc.description_fr ELSE cc.description END),''),l.description) ELSE l.description END AS description,"+columns+" "+
   "FROM medicuria_operations.m19_invoice_lines l "+
   "LEFT JOIN medicuria_operations.m19_charges c ON c.cell_id=l.cell_id AND c.facility_id=l.facility_id AND c.charge_id=l.charge_id "+
   "LEFT JOIN medicuria_operations.m19_charge_codes cc ON cc.cell_id=c.cell_id AND cc.facility_id=c.facility_id AND cc.code=c.charge_code "+
   "WHERE l.cell_id=? AND l.facility_id=? AND l.invoice_id=? ORDER BY l.line_no",locale,locale,a.cell(),a.facility(),invoiceId);
 }
 private static final Set<String> NOT_YET_INVOICED=Set.of("CALCULATED","POSTED","DRAFT");
 private static final String CHARGE_STATE="CASE WHEN c.status='INVOICED' AND EXISTS(SELECT 1 FROM medicuria_operations.m19_invoices i WHERE i.cell_id=c.cell_id AND i.facility_id=c.facility_id AND i.invoice_id=c.invoice_id AND i.status='DRAFT') THEN 'DRAFT' ELSE c.status END AS status";
 /** Statement of one account, for a period or for all of it: from is included, until is not. */
 public Map<String,Object> printStatement(Cmd c,UUID accountId,String loc,java.time.Instant from,java.time.Instant until){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  if(from!=null&&until!=null&&!from.isBefore(until))throw BillingException.bad("invalid_period");
  return printing(c,BillingCore.fingerprint("print.statement","id",accountId,"loc",locale,"from",from,"until",until),()->{
   List<Map<String,Object>> ar=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=? FOR UPDATE",a.cell(),a.facility(),accountId);
   if(ar.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> acct=ar.getFirst();
   Map<String,Object> t=activeTemplate(a,"DOC-M19-07",locale);
   String cur=acct.get("currency").toString().trim();int dg=digits(a,cur);
   Timestamp f=from==null?null:Timestamp.from(from),u=until==null?null:Timestamp.from(until);
   // A charge on a draft is marked INVOICED in the books, but no invoice exists for the patient yet: on this paper it reads DRAFT and counts as not yet invoiced.
   List<Map<String,Object>> charges=core.jdbc.queryForList("SELECT c.charge_code,c.description,c.quantity,c.unit_price_minor,c.discount_minor,c.net_minor,c.tax_minor,"+
    CHARGE_STATE+",c.created_at FROM medicuria_operations.m19_charges c "+
    "WHERE c.cell_id=? AND c.facility_id=? AND c.account_id=? AND (?::timestamptz IS NULL OR c.created_at>=?) AND (?::timestamptz IS NULL OR c.created_at<?) ORDER BY c.created_at,c.charge_id",a.cell(),a.facility(),accountId,f,f,u,u);
   List<Map<String,Object>> invoices=core.jdbc.queryForList("SELECT invoice_number,status,total_minor,paid_minor,payer_allocated_minor,payer_settled_minor,credited_minor,issued_at FROM medicuria_operations.m19_invoices "+
    "WHERE cell_id=? AND facility_id=? AND account_id=? AND status IN('ISSUED','SETTLED') AND (?::timestamptz IS NULL OR issued_at>=?) AND (?::timestamptz IS NULL OR issued_at<?) ORDER BY invoice_number",a.cell(),a.facility(),accountId,f,f,u,u);
   List<Map<String,Object>> pays=core.jdbc.queryForList("SELECT p.receipt_number,p.tender_code,p.amount_minor,p.resolved_at,i.invoice_number FROM medicuria_operations.m19_payments p "+
    "JOIN medicuria_operations.m19_invoices i ON i.cell_id=p.cell_id AND i.facility_id=p.facility_id AND i.invoice_id=p.invoice_id "+
    "WHERE p.cell_id=? AND p.facility_id=? AND i.account_id=? AND p.status='CONFIRMED' AND (?::timestamptz IS NULL OR p.resolved_at>=?) AND (?::timestamptz IS NULL OR p.resolved_at<?) ORDER BY p.receipt_number",a.cell(),a.facility(),accountId,f,f,u,u);
   List<Map<String,Object>> refunds=core.jdbc.queryForList("SELECT r.amount_minor,r.settled_at,i.invoice_number FROM medicuria_operations.m19_refunds r "+
    "JOIN medicuria_operations.m19_invoices i ON i.cell_id=r.cell_id AND i.facility_id=r.facility_id AND i.invoice_id=r.invoice_id "+
    "WHERE r.cell_id=? AND r.facility_id=? AND i.account_id=? AND r.status='SETTLED' AND (?::timestamptz IS NULL OR r.settled_at>=?) AND (?::timestamptz IS NULL OR r.settled_at<?) ORDER BY r.settled_at",a.cell(),a.facility(),accountId,f,f,u,u);
   long invoiced=0,paid=0,refunded=0,allocated=0,credited=0,open=0;
   for(Map<String,Object> ch:charges)if(NOT_YET_INVOICED.contains(String.valueOf(ch.get("status"))))open+=((Number)ch.get("net_minor")).longValue()+((Number)ch.get("tax_minor")).longValue();
   for(Map<String,Object> i:invoices)credited+=((Number)i.get("credited_minor")).longValue();
   for(Map<String,Object> i:invoices)invoiced+=((Number)i.get("total_minor")).longValue();
   for(Map<String,Object> p:pays)paid+=((Number)p.get("amount_minor")).longValue();
   for(Map<String,Object> r:refunds)refunded+=((Number)r.get("amount_minor")).longValue();
   for(Map<String,Object> i:invoices)allocated+=((Number)i.get("payer_allocated_minor")).longValue();
   Map<String,Object> s=new LinkedHashMap<>();
   s.put("accountId",accountId.toString());s.put("patientRef",String.valueOf(acct.get("patient_ref")));s.put("encounterRef",acct.get("encounter_ref")==null?null:acct.get("encounter_ref").toString());
   s.put("currency",cur);s.put("minorDigits",dg);s.put("periodFrom",from==null?null:from.toString());s.put("periodUntil",until==null?null:until.toString());
   s.put("charges",charges);s.put("invoices",invoices);s.put("payments",pays);s.put("refunds",refunds);
   s.put("invoicedMinor",invoiced);s.put("paidMinor",paid);s.put("refundedMinor",refunded);s.put("payerAllocatedMinor",allocated);
   s.put("creditedMinor",credited);
   // Arithmetic of the listed rows only: no interest, fees or policy. Money given back is owed again (a settled refund reopens its invoice); a credit note is not.
   long due=invoiced+refunded-paid-allocated-credited;
   s.put("statementDueMinor",due);
   // What the patient was given and no issued invoice carries yet. Without it, a stay still on a draft read "zero francs".
   s.put("notInvoicedMinor",open);s.put("statementTotalMinor",due+open);
   return store(c,a,"DOC-M19-07","ACCOUNT",accountId,locale,t,s,f,u,dg,cur);
  });
 }

 // ------------------------------------------------------------------ DOC-M19-03 cashier shift reconciliation
 /** Close-out sheet of a CLOSED shift: takings by way of paying, refunds paid out, cash counted and the difference. */
 public Map<String,Object> printShift(Cmd c,UUID shiftId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.shift","id",shiftId,"loc",locale),()->{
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
   // The other cash that passed through the drawer, the same records as CashDrawer.expected: without them the paper does not add up to the expected cash.
   String own=" WHERE cell_id=? AND facility_id=? AND shift_id=?";
   s.put("depositsMinor",core.jdbc.queryForObject("SELECT COALESCE(sum(amount_minor),0) FROM medicuria_operations.m19_folio_deposits"+own,Long.class,a.cell(),a.facility(),shiftId));
   s.put("depositRefundsMinor",core.jdbc.queryForObject("SELECT COALESCE(sum(amount_minor),0) FROM medicuria_operations.m19_deposit_refunds"+own+" AND status='SETTLED'",Long.class,a.cell(),a.facility(),shiftId));
   s.put("billsPaidMinor",core.jdbc.queryForObject("SELECT COALESCE(sum(net_minor+tax_minor),0) FROM medicuria_operations.m19_expenses"+own+" AND status='PAID'",Long.class,a.cell(),a.facility(),shiftId));
   s.put("cashMovedMinor",core.jdbc.queryForObject("SELECT COALESCE(sum(amount_minor),0) FROM medicuria_operations.m19_treasury_transfers"+own,Long.class,a.cell(),a.facility(),shiftId));
   // What this cashier took other than cash while the drawer was open: mobile money and card carry no shift (only cash does), so they are read by
   // the cashier and the time of the shift, as the screen does (CashierService.taken). Read only: the drawer and the stored payments are untouched.
   s.put("nonCashByTender",core.jdbc.queryForList("SELECT x.tender_code,count(*) AS n,COALESCE(sum(x.amount_minor),0) AS total_minor FROM medicuria_operations.m19_shifts s JOIN LATERAL ("+
    "SELECT p.tender_code,p.amount_minor FROM medicuria_operations.m19_payments p WHERE p.cell_id=s.cell_id AND p.facility_id=s.facility_id AND p.status='CONFIRMED' AND p.currency=s.currency "+
    "AND p.shift_id IS NULL AND p.created_by=s.cashier_id AND p.created_at>=s.opened_at AND p.created_at<COALESCE(s.submitted_at,s.closed_at) "+
    // Only a way of paying that is not cash (the tender's own kind, as CashierService.CASH_ONLY decides what is cash): cash recorded without a shift is never printed here.
    "AND EXISTS(SELECT 1 FROM medicuria_operations.m19_tender_types t WHERE t.cell_id=p.cell_id AND t.facility_id=p.facility_id AND t.code=p.tender_code AND t.kind<>'CASH') "+
    "UNION ALL SELECT d.tender_code,d.amount_minor FROM medicuria_operations.m19_folio_deposits d WHERE d.cell_id=s.cell_id AND d.facility_id=s.facility_id AND d.currency=s.currency "+
    "AND d.shift_id IS NULL AND d.received_by=s.cashier_id AND d.issued_at>=s.opened_at AND d.issued_at<COALESCE(s.submitted_at,s.closed_at) "+
    "AND EXISTS(SELECT 1 FROM medicuria_operations.m19_tender_types t WHERE t.cell_id=d.cell_id AND t.facility_id=d.facility_id AND t.code=d.tender_code AND t.kind<>'CASH') ) x ON true "+
    "WHERE s.cell_id=? AND s.facility_id=? AND s.shift_id=? GROUP BY x.tender_code ORDER BY x.tender_code",a.cell(),a.facility(),shiftId));
   return store(c,a,"DOC-M19-03","SHIFT",shiftId,locale,t,s,null,null,dg,cur);
  });
 }

 // ------------------------------------------------------------------ DOC-M19-04 service charge request
 /** What the patient is asked to pay for before a bill exists: the charges not yet on an invoice. */
 public Map<String,Object> printChargeRequest(Cmd c,UUID accountId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.chargerequest","id",accountId,"loc",locale),()->{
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
  return printing(c,BillingCore.fingerprint("print.advance","id",paymentId,"loc",locale),()->{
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

 /** One refund as the cash payment authorization (approved, cash only) or as the refund and credit note (only once it was paid out). */
 private Map<String,Object> printRefund(Cmd c,UUID refundId,String loc,String docCode){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.refund","id",refundId,"loc",locale,"doc",docCode),()->{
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
 /** Money received is payments and deposits, as on the Reports page; a transfer marked "Not received" is neither received nor given back.
  *  Facility totals for [from, until). The caller states the period (no business-day or time-zone rule is assumed); figures are sums of stored amounts only. */
 public Map<String,Object> printDailyReport(Cmd c,java.time.Instant from,java.time.Instant until,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  if(from==null||until==null||!from.isBefore(until))throw BillingException.bad("invalid_period");
  return printing(c,BillingCore.fingerprint("print.daily","loc",locale,"from",from,"until",until),()->{
   Map<String,Object> t=activeTemplate(a,"DOC-M19-09",locale);
   Timestamp f=Timestamp.from(from),u=Timestamp.from(until);
   List<Map<String,Object>> pays=withDigits(a,core.jdbc.queryForList("SELECT currency,tender_code,count(*) AS n,COALESCE(sum(amount_minor),0) AS total_minor FROM medicuria_operations.m19_payments p "+
    "WHERE cell_id=? AND facility_id=? AND status='CONFIRMED' AND resolved_at>=? AND resolved_at<? "+CashierService.ARRIVED_PAYMENT+"GROUP BY currency,tender_code ORDER BY currency,tender_code",a.cell(),a.facility(),f,u));
   List<Map<String,Object>> deposits=withDigits(a,core.jdbc.queryForList("SELECT currency,tender_code,count(*) AS n,COALESCE(sum(amount_minor),0) AS total_minor FROM medicuria_operations.m19_folio_deposits d "+
    "WHERE cell_id=? AND facility_id=? AND issued_at>=? AND issued_at<? "+CashierService.ARRIVED_DEPOSIT+"GROUP BY currency,tender_code ORDER BY currency,tender_code",a.cell(),a.facility(),f,u));
   List<Map<String,Object>> depositRefunds=withDigits(a,core.jdbc.queryForList("SELECT currency,count(*) AS n,COALESCE(sum(amount_minor),0) AS total_minor FROM medicuria_operations.m19_deposit_refunds "+
    "WHERE cell_id=? AND facility_id=? AND status='SETTLED' AND kind IS DISTINCT FROM 'NOT_RECEIVED' AND settled_at>=? AND settled_at<? GROUP BY currency ORDER BY currency",a.cell(),a.facility(),f,u));
   List<Map<String,Object>> refunds=withDigits(a,core.jdbc.queryForList("SELECT currency,count(*) AS n,COALESCE(sum(amount_minor),0) AS total_minor FROM medicuria_operations.m19_refunds "+
    "WHERE cell_id=? AND facility_id=? AND status='SETTLED' AND kind IS DISTINCT FROM 'NOT_RECEIVED' AND settled_at>=? AND settled_at<? GROUP BY currency ORDER BY currency",a.cell(),a.facility(),f,u));
   List<Map<String,Object>> invoices=withDigits(a,core.jdbc.queryForList("SELECT currency,count(*) AS n,COALESCE(sum(total_minor),0) AS total_minor FROM medicuria_operations.m19_invoices "+
    "WHERE cell_id=? AND facility_id=? AND status IN('ISSUED','SETTLED') AND issued_at>=? AND issued_at<? GROUP BY currency ORDER BY currency",a.cell(),a.facility(),f,u));
   List<Map<String,Object>> shifts=withDigits(a,core.jdbc.queryForList("SELECT shift_id,cashier_id,currency,status,opening_float_minor,counted_cash_minor,expected_cash_minor,variance_minor,opened_at,closed_at FROM medicuria_operations.m19_shifts "+
    "WHERE cell_id=? AND facility_id=? AND opened_at>=? AND opened_at<? ORDER BY opened_at,shift_id LIMIT 501",a.cell(),a.facility(),f,u));
   boolean truncated=shifts.size()>500;if(truncated)shifts=new ArrayList<>(shifts.subList(0,500));
   Map<String,long[]> net=new TreeMap<>();   // currency -> {paid, refunds of payments and of deposits, deposits}
   for(Map<String,Object> p:pays)net.computeIfAbsent(p.get("currency").toString(),k->new long[3])[0]+=((Number)p.get("total_minor")).longValue();
   for(List<Map<String,Object>> back:List.of(refunds,depositRefunds))for(Map<String,Object> r:back)net.computeIfAbsent(r.get("currency").toString(),k->new long[3])[1]+=((Number)r.get("total_minor")).longValue();
   for(Map<String,Object> d:deposits)net.computeIfAbsent(d.get("currency").toString(),k->new long[3])[2]+=((Number)d.get("total_minor")).longValue();
   List<Map<String,Object>> totals=new ArrayList<>();
   for(Map.Entry<String,long[]> e:net.entrySet()){
    Map<String,Object> row=new LinkedHashMap<>();row.put("currency",e.getKey());row.put("minorDigits",digits(a,e.getKey()));
    row.put("paidMinor",e.getValue()[0]);row.put("depositsMinor",e.getValue()[2]);row.put("refundedMinor",e.getValue()[1]);row.put("netMinor",e.getValue()[0]+e.getValue()[2]-e.getValue()[1]);totals.add(row);
   }
   Map<String,Object> s=new LinkedHashMap<>();
   s.put("periodFrom",from.toString());s.put("periodUntil",until.toString());
   s.put("paymentsByTender",pays);s.put("depositsByTender",deposits);s.put("refunds",refunds);s.put("depositRefunds",depositRefunds);s.put("invoicesIssued",invoices);s.put("netByCurrency",totals);s.put("shifts",shifts);s.put("shiftsTruncated",truncated);
   // one original per exact period; printing the same period again is a DUPLICATE
   UUID periodId=UUID.nameUUIDFromBytes(("facility-period|"+a.facility()+"|"+from+"|"+until).getBytes(java.nio.charset.StandardCharsets.UTF_8));
   return store(c,a,"DOC-M19-09","FACILITY_PERIOD",periodId,locale,t,s,f,u,2,"");
  });
 }
 /** Adds to each row how many decimals its currency has: XAF has none, so a fixed two would print a wrong amount. */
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

 // ------------------------------------------------------------------ V509: DOC-M19-10 folio deposit receipt
 /** Receipt of an advance deposit recorded on a folio (V500). Only a stored deposit prints; its own gap-free receipt number is shown. */
 public Map<String,Object> printDepositReceipt(Cmd c,UUID depositId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.deposit","id",depositId,"loc",locale),()->{
   List<Map<String,Object>> dr=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_folio_deposits WHERE cell_id=? AND facility_id=? AND deposit_id=? FOR UPDATE",a.cell(),a.facility(),depositId);
   if(dr.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> d=dr.getFirst();
   Map<String,Object> t=activeTemplate(a,"DOC-M19-10",locale);
   String cur=d.get("currency").toString().trim();int dg=digits(a,cur);
   Map<String,Object> acct=core.jdbc.queryForMap("SELECT patient_ref,encounter_ref FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=?",a.cell(),a.facility(),d.get("account_id"));
   Map<String,Object> s=new LinkedHashMap<>();
   s.put("depositId",depositId.toString());s.put("receiptNumber",d.get("receipt_number"));s.put("accountId",d.get("account_id").toString());
   s.put("patientRef",String.valueOf(acct.get("patient_ref")));s.put("encounterRef",acct.get("encounter_ref")==null?null:acct.get("encounter_ref").toString());
   s.put("amountMinor",d.get("amount_minor"));s.put("appliedMinor",d.get("applied_minor"));s.put("currency",cur);s.put("minorDigits",dg);
   s.put("tenderCode",d.get("tender_code"));s.put("reference",d.get("external_ref"));s.put("note",d.get("note"));
   s.put("confirmedAt",String.valueOf(d.get("issued_at")));s.put("cashierRef",String.valueOf(d.get("received_by")));
   s.put("shiftRef",d.get("shift_id")==null?null:d.get("shift_id").toString());s.put("ledgerJournalId",d.get("journal_id").toString());
   return store(c,a,"DOC-M19-10","DEPOSIT",depositId,locale,t,s,null,null,dg,cur);
  });
 }

 // ------------------------------------------------------------------ V509: DOC-M19-11 interim bill (preview summary)
 /**
  * What an OPEN account stands at now: its live charges, invoices, confirmed payments, settled refunds and deposits, with the same running
  * figures as the folio (unbilled, billed due, deposits held, net payable). Marked on paper as NOT a final invoice. The same figures printed
  * again are a DUPLICATE; any change in them is a new original.
  */
 public Map<String,Object> printPreviewSummary(Cmd c,UUID accountId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.preview","id",accountId,"loc",locale),()->{
   List<Map<String,Object>> ar=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=? FOR UPDATE",a.cell(),a.facility(),accountId);
   if(ar.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> acct=ar.getFirst();
   if(!"OPEN".equals(acct.get("status")))throw BillingException.conflict("account_closed");
   Map<String,Object> t=activeTemplate(a,"DOC-M19-11",locale);
   String cur=acct.get("currency").toString().trim();int dg=digits(a,cur);
   Map<String,Object> s=accountFigures(a,accountId,acct,cur,dg);
   s.put("notFinal",true);
   UUID setId=UUID.nameUUIDFromBytes(("account-preview|"+accountId+"|"+core.encode(s)).getBytes(java.nio.charset.StandardCharsets.UTF_8));
   return store(c,a,"DOC-M19-11","ACCOUNT_PREVIEW",setId,locale,t,s,null,null,dg,cur);
  });
 }
 /** The folio's own figures (FolioService metrics) and the listed lines; no policy, interest or fee. */
 private Map<String,Object> accountFigures(OperationWorkflow.Actor a,UUID accountId,Map<String,Object> acct,String cur,int dg){
  // Charges on a draft invoice are still owed: they count as not yet invoiced (CHARGE_STATE), not as nothing.
  List<Map<String,Object>> charges=core.jdbc.queryForList("SELECT c.charge_code,c.description,c.quantity,c.unit_price_minor,c.discount_minor,c.net_minor,c.tax_minor,"+CHARGE_STATE+",c.created_at FROM medicuria_operations.m19_charges c "+
   "WHERE c.cell_id=? AND c.facility_id=? AND c.account_id=? AND c.status IN('CALCULATED','POSTED','INVOICED') ORDER BY c.created_at,c.charge_id",a.cell(),a.facility(),accountId);
  List<Map<String,Object>> invoices=core.jdbc.queryForList("SELECT invoice_number,status,total_minor,paid_minor,payer_allocated_minor,payer_settled_minor,credited_minor,issued_at FROM medicuria_operations.m19_invoices "+
   "WHERE cell_id=? AND facility_id=? AND account_id=? AND status IN('ISSUED','SETTLED') ORDER BY invoice_number",a.cell(),a.facility(),accountId);
  List<Map<String,Object>> pays=core.jdbc.queryForList("SELECT p.receipt_number,p.tender_code,p.amount_minor,p.resolved_at,i.invoice_number FROM medicuria_operations.m19_payments p "+
   "JOIN medicuria_operations.m19_invoices i ON i.cell_id=p.cell_id AND i.facility_id=p.facility_id AND i.invoice_id=p.invoice_id "+
   "WHERE p.cell_id=? AND p.facility_id=? AND i.account_id=? AND p.status='CONFIRMED' ORDER BY p.receipt_number",a.cell(),a.facility(),accountId);
  List<Map<String,Object>> refunds=core.jdbc.queryForList("SELECT r.amount_minor,r.settled_at,i.invoice_number FROM medicuria_operations.m19_refunds r "+
   "JOIN medicuria_operations.m19_invoices i ON i.cell_id=r.cell_id AND i.facility_id=r.facility_id AND i.invoice_id=r.invoice_id "+
   "WHERE r.cell_id=? AND r.facility_id=? AND i.account_id=? AND r.status='SETTLED' ORDER BY r.settled_at",a.cell(),a.facility(),accountId);
  List<Map<String,Object>> deposits=core.jdbc.queryForList("SELECT receipt_number,tender_code,amount_minor,applied_minor,refunded_minor,issued_at FROM medicuria_operations.m19_folio_deposits "+
   "WHERE cell_id=? AND facility_id=? AND account_id=? ORDER BY receipt_number",a.cell(),a.facility(),accountId);
  long wip=0,due=0,held=0,invoiced=0,paid=0,refunded=0;
  for(Map<String,Object> ch:charges)if(!"INVOICED".equals(ch.get("status")))wip+=((Number)ch.get("net_minor")).longValue()+((Number)ch.get("tax_minor")).longValue();
  for(Map<String,Object> i:invoices){
   invoiced+=((Number)i.get("total_minor")).longValue();
   if("ISSUED".equals(i.get("status")))due+=((Number)i.get("total_minor")).longValue()-((Number)i.get("paid_minor")).longValue()-((Number)i.get("payer_allocated_minor")).longValue()-((Number)i.get("credited_minor")).longValue();
  }
  for(Map<String,Object> p:pays)paid+=((Number)p.get("amount_minor")).longValue();
  for(Map<String,Object> r:refunds)refunded+=((Number)r.get("amount_minor")).longValue();
  for(Map<String,Object> d:deposits)held+=((Number)d.get("amount_minor")).longValue()-((Number)d.get("applied_minor")).longValue()-((Number)d.get("refunded_minor")).longValue();
  Map<String,Object> s=new LinkedHashMap<>();
  s.put("accountId",accountId.toString());s.put("patientRef",String.valueOf(acct.get("patient_ref")));s.put("encounterRef",acct.get("encounter_ref")==null?null:acct.get("encounter_ref").toString());
  s.put("currency",cur);s.put("minorDigits",dg);
  s.put("charges",charges);s.put("invoices",invoices);s.put("payments",pays);s.put("refunds",refunds);s.put("deposits",deposits);
  s.put("invoicedMinor",invoiced);s.put("paidMinor",paid);s.put("refundedMinor",refunded);
  s.put("unbilledWipMinor",wip);s.put("billedDueMinor",due);s.put("depositsHeldMinor",held);s.put("outstandingDebtMinor",wip+due);s.put("netPayableMinor",Math.max(0,wip+due-held));
  return s;
 }

 // ------------------------------------------------------------------ V509: DOC-M19-12 discharge receipt
 /**
  * Final receipt of an account whose routine payment clearance ({@link PaymentClearance}) is cleared: PAID, INSURED, or CREDIT / EXEMPT under an
  * approved coverage the facility policy accepts. Any other state (UNPAID, PARTIAL, DISPUTED, UNVERIFIED_ELECTRONIC, NO_CHARGE) is refused with
  * "account_not_cleared:STATE". One original per clearance decision; a reprint of the same decision is a DUPLICATE.
  */
 public Map<String,Object> printDischargeReceipt(Cmd c,UUID accountId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.discharge","id",accountId,"loc",locale),()->{
   List<Map<String,Object>> ar=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=? FOR UPDATE",a.cell(),a.facility(),accountId);
   if(ar.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> acct=ar.getFirst();
   Map<String,Object> clr=billing.clearance.account(a,accountId);
   if(!Boolean.TRUE.equals(clr.get("cleared")))throw BillingException.conflict("account_not_cleared:"+clr.get("state"));
   Map<String,Object> t=activeTemplate(a,"DOC-M19-12",locale);
   String cur=acct.get("currency").toString().trim();int dg=digits(a,cur);
   Map<String,Object> s=accountFigures(a,accountId,acct,cur,dg);
   long version=core.jdbc.queryForObject("SELECT COALESCE(max(version),0) FROM medicuria_operations.m19_clearance_decisions WHERE cell_id=? AND facility_id=? AND account_id=?",Long.class,a.cell(),a.facility(),accountId);
   s.put("clearanceState",clr.get("state"));s.put("clearanceVersion",version);
   s.put("obligationMinor",clr.get("obligationMinor"));s.put("confirmedMinor",clr.get("confirmedMinor"));s.put("insuredMinor",clr.get("insuredMinor"));s.put("clearanceOutstandingMinor",clr.get("outstandingMinor"));
   List<Map<String,Object>> bed=core.jdbc.queryForList("SELECT ward_name,bed_code,admitted_at,released_at FROM medicuria_operations.m19_inpatient_stays WHERE cell_id=? AND facility_id=? AND patient_ref=? "+
    "AND (?::uuid IS NULL OR encounter_ref=?::uuid) AND release_reason IS DISTINCT FROM 'ASSIGNED_IN_ERROR' ORDER BY admitted_at DESC LIMIT 1",a.cell(),a.facility(),acct.get("patient_ref"),acct.get("encounter_ref"),acct.get("encounter_ref"));
   if(!bed.isEmpty()){s.put("wardName",bed.getFirst().get("ward_name"));s.put("admittedAt",String.valueOf(bed.getFirst().get("admitted_at")));
    s.put("releasedAt",bed.getFirst().get("released_at")==null?null:bed.getFirst().get("released_at").toString());}
   UUID clearanceId=UUID.nameUUIDFromBytes(("account-clearance|"+accountId+"|"+version+"|"+clr.get("state")).getBytes(java.nio.charset.StandardCharsets.UTF_8));
   return store(c,a,"DOC-M19-12","CLEARANCE",clearanceId,locale,t,s,null,null,dg,cur);
  });
 }

 // ------------------------------------------------------------------ V509: DOC-M19-13 ledger trial balance report
 /**
  * Trial balance of the facility's ledger as it stands, per currency (nothing converted). Only {@code view=trial} is printable here: the
  * financial statements view has no served report in this service yet and is refused ("ledger_statements_not_available").
  */
 public Map<String,Object> printLedgerReport(Cmd c,String view,String loc){return printLedgerReport(c,view,loc,null,null,null,null);}
 /**
  * Prints a ledger view: trial balance, general ledger, balance sheet, income statement or journal. More than 1000 journal lines are cut and
  * the copy says so. The other views count the chosen days like the screen does: a balance sheet everything up to the last day, the others the
  * movements between the two days.
  */
 public Map<String,Object> printLedgerReport(Cmd c,String view,String loc,String currency,String accountCode,java.time.Instant from,java.time.Instant until){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  String v=view==null?"trial":view;
  if(!Set.of("trial","gl","bilan","result","journal").contains(v))throw BillingException.bad("invalid_view");
  String docCode=switch(v){case "trial"->"DOC-M19-13";case "gl"->"DOC-M19-27";case "bilan"->"DOC-M19-28";case "result"->"DOC-M19-29";default->"DOC-M19-26";};
  return printing(c,BillingCore.fingerprint("print.ledger","view",v,"loc",locale,"cur",currency,"acc",accountCode,"from",from,"until",until),()->{
   Map<String,Object> t=activeTemplate(a,docCode,locale);
   if("journal".equals(v)){
    List<Map<String,Object>> rows=withDigits(a,core.jdbc.queryForList("SELECT j.currency,j.posted_at::text AS posted_at,j.kind,l.account_code,l.debit_minor,l.credit_minor "+
     "FROM medicuria_operations.m19_journal_lines l JOIN medicuria_operations.m19_journals j ON j.cell_id=l.cell_id AND j.facility_id=l.facility_id AND j.journal_id=l.journal_id "+
     "WHERE l.cell_id=? AND l.facility_id=? AND (?::text IS NULL OR j.currency=?) AND (?::text IS NULL OR l.account_code=?) "+
     "AND (?::timestamptz IS NULL OR j.posted_at>=?) AND (?::timestamptz IS NULL OR j.posted_at<?) ORDER BY j.posted_at,l.line_no LIMIT 1001",
     a.cell(),a.facility(),currency,currency,accountCode,accountCode,from==null?null:Timestamp.from(from),from==null?null:Timestamp.from(from),until==null?null:Timestamp.from(until),until==null?null:Timestamp.from(until)));
   boolean truncated=rows.size()>1000;if(truncated)rows=new ArrayList<>(rows.subList(0,1000));
   Map<String,Object> s=new LinkedHashMap<>();s.put("view",v);s.put("accounts",rows);s.put("journalTruncated",truncated);
   s.put("periodFrom",from==null?null:from.toString());s.put("periodUntil",until==null?null:until.toString());
   UUID snapId=UUID.nameUUIDFromBytes(("ledger-journal|"+a.facility()+"|"+core.encode(s)).getBytes(java.nio.charset.StandardCharsets.UTF_8));
   return store(c,a,docCode,"LEDGER_SNAPSHOT",snapId,locale,t,s,from==null?null:Timestamp.from(from),until==null?null:Timestamp.from(until),2,"");
   }
   Timestamp after="bilan".equals(v)||from==null?null:Timestamp.from(from),before=until==null?null:Timestamp.from(until);
   List<Map<String,Object>> rows=withDigits(a,core.jdbc.queryForList("SELECT j.currency,l.account_code,"+LedgerAccountNames.shown("x.name")+" AS name,x.account_type,sum(l.debit_minor) AS debit_minor,sum(l.credit_minor) AS credit_minor "+
    "FROM medicuria_operations.m19_journal_lines l JOIN medicuria_operations.m19_journals j ON j.cell_id=l.cell_id AND j.facility_id=l.facility_id AND j.journal_id=l.journal_id "+
    "JOIN medicuria_operations.m19_ledger_accounts x ON x.cell_id=l.cell_id AND x.facility_id=l.facility_id AND x.code=l.account_code "+
    "WHERE l.cell_id=? AND l.facility_id=? AND (?::text IS NULL OR j.currency=?) AND (?::text IS NULL OR l.account_code=?) AND (?::timestamptz IS NULL OR j.posted_at>=?) AND (?::timestamptz IS NULL OR j.posted_at<?) "+
    "GROUP BY j.currency,l.account_code,x.name,x.account_type ORDER BY j.currency,l.account_code",
    a.cell(),a.facility(),currency,currency,accountCode,accountCode,after,after,before,before));
   Map<String,long[]> tot=new TreeMap<>();
   for(Map<String,Object> r:rows){long[] x=tot.computeIfAbsent(r.get("currency").toString(),k->new long[2]);x[0]+=((Number)r.get("debit_minor")).longValue();x[1]+=((Number)r.get("credit_minor")).longValue();}
   List<Map<String,Object>> totals=new ArrayList<>();
   for(Map.Entry<String,long[]> e:tot.entrySet()){
    Map<String,Object> row=new LinkedHashMap<>();row.put("currency",e.getKey());row.put("minorDigits",digits(a,e.getKey()));
    row.put("debitMinor",e.getValue()[0]);row.put("creditMinor",e.getValue()[1]);row.put("balanced",e.getValue()[0]==e.getValue()[1]);totals.add(row);
   }
   Map<String,Object> s=new LinkedHashMap<>();
   s.put("view",v);s.put("accounts",rows);s.put("totalsByCurrency",totals);
   s.put("periodFrom",after==null?null:from.toString());s.put("periodUntil",before==null?null:until.toString());
   if("bilan".equals(v)||"result".equals(v)){
    if(tot.size()>1)throw BillingException.bad("currency_required");
    List<Map<String,Object>> assets=new ArrayList<>(),passif=new ArrayList<>(),revenues=new ArrayList<>(),expenses=new ArrayList<>();
    long rev=0,exp=0,act=0,pas=0;
    for(Map<String,Object> r:rows){
     long db=((Number)r.get("debit_minor")).longValue()-((Number)r.get("credit_minor")).longValue();
     Map<String,Object> line=new LinkedHashMap<>();line.put("code",r.get("account_code"));line.put("name",r.get("name"));
     switch(String.valueOf(r.get("account_type"))){
      case "REVENUE"->{line.put("amountMinor",-db);revenues.add(line);rev-=db;}
      case "EXPENSE"->{line.put("amountMinor",db);expenses.add(line);exp+=db;}
      case "ASSET"->{line.put("amountMinor",db);assets.add(line);act+=db;}
    default->{line.put("amountMinor",-db);passif.add(line);pas-=db;}
     }
    }
    long net=rev-exp;
    if(net!=0){Map<String,Object> rl=new LinkedHashMap<>(Map.of("code","RESULT","name","Net income for the period","amountMinor",net));passif.add(rl);pas+=net;}
    s.put("assets",assets);s.put("liabilitiesAndEquity",passif);s.put("revenues",revenues);s.put("expenses",expenses);
    s.put("totalActifMinor",act);s.put("totalPassifMinor",pas);s.put("totalRevenueMinor",rev);s.put("totalExpenseMinor",exp);s.put("netIncomeMinor",net);
    // The official SYSCOHADA line structure from the hospital's mapping (M19 settings), printed with the account detail.
    Map<String,Long> debitBalance=new HashMap<>();
    for(Map<String,Object> r:rows)debitBalance.merge(String.valueOf(r.get("account_code")),((Number)r.get("debit_minor")).longValue()-((Number)r.get("credit_minor")).longValue(),Long::sum);
    s.put("syscohada","bilan".equals(v)
     ?SyscohadaStatements.balanceSheet(SyscohadaStatements.lines(org.medicuria.operations.FacilitySettings.valueOrDefault(core.jdbc,a.cell(),a.facility(),"M19","syscohada_balance_sheet_lines")),debitBalance,net)
     :SyscohadaStatements.incomeStatement(SyscohadaStatements.lines(org.medicuria.operations.FacilitySettings.valueOrDefault(core.jdbc,a.cell(),a.facility(),"M19","syscohada_income_statement_lines")),debitBalance));
    if(!rows.isEmpty()){s.put("currency",rows.getFirst().get("currency"));s.put("minorDigits",digits(a,rows.getFirst().get("currency").toString()));}
   }
   UUID snapId=UUID.nameUUIDFromBytes(("ledger|"+a.facility()+"|"+v+"|"+core.encode(s)).getBytes(java.nio.charset.StandardCharsets.UTF_8));
   // The amounts carry the decimals of the currency in the books: with a fixed two, 873 250 FCFA stood on the balance sheet as 8 732.50.
   Object cur=s.get("currency");
   return store(c,a,docCode,"LEDGER_SNAPSHOT",snapId,locale,t,s,after,before,cur==null?0:dgOf(s),cur==null?"":cur.toString().trim());
  });
 }


 // ------------------------------------------------------------------ drawn catalogue (V515): exit pass, proforma, plans, slips, books
 /** Exit pass (quitus): the same cleared-account figures as the discharge receipt, under its own drawn code. */
 public Map<String,Object> printExitPass(Cmd c,UUID accountId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.exitpass","id",accountId,"loc",locale),()->{
   List<Map<String,Object>> ar=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=? FOR UPDATE",a.cell(),a.facility(),accountId);
   if(ar.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> acct=ar.getFirst();
   Map<String,Object> clr=billing.clearance.account(a,accountId);
   if(!Boolean.TRUE.equals(clr.get("cleared")))throw BillingException.conflict("account_not_cleared:"+clr.get("state"));
   Map<String,Object> t=activeTemplate(a,"DOC-M19-15",locale);
   String cur=acct.get("currency").toString().trim();int dg=digits(a,cur);
   Map<String,Object> s=accountFigures(a,accountId,acct,cur,dg);
   long version=core.jdbc.queryForObject("SELECT COALESCE(max(version),0) FROM medicuria_operations.m19_clearance_decisions WHERE cell_id=? AND facility_id=? AND account_id=?",Long.class,a.cell(),a.facility(),accountId);
   s.put("clearanceState",clr.get("state"));s.put("clearanceVersion",version);
   s.put("obligationMinor",clr.get("obligationMinor"));s.put("confirmedMinor",clr.get("confirmedMinor"));s.put("insuredMinor",clr.get("insuredMinor"));
   UUID clearanceId=UUID.nameUUIDFromBytes(("account-clearance|"+accountId+"|"+version+"|"+clr.get("state")).getBytes(java.nio.charset.StandardCharsets.UTF_8));
   return store(c,a,"DOC-M19-15","CLEARANCE",clearanceId,locale,t,s,null,null,dg,cur);
  });
 }
 /** Proforma estimate: the account's live figures under its drawn code, marked not a final invoice. */
 public Map<String,Object> printProforma(Cmd c,UUID accountId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.proforma","id",accountId,"loc",locale),()->{
   List<Map<String,Object>> ar=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=? FOR UPDATE",a.cell(),a.facility(),accountId);
   if(ar.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> acct=ar.getFirst();
   Map<String,Object> t=activeTemplate(a,"DOC-M19-16",locale);
   String cur=acct.get("currency").toString().trim();int dg=digits(a,cur);
   Map<String,Object> s=accountFigures(a,accountId,acct,cur,dg);
   s.put("notFinal",true);
   UUID setId=UUID.nameUUIDFromBytes(("account-proforma|"+accountId+"|"+core.encode(s)).getBytes(java.nio.charset.StandardCharsets.UTF_8));
   return store(c,a,"DOC-M19-16","ACCOUNT_PREVIEW",setId,locale,t,s,null,null,dg,cur);
  });
 }
 /** The figures of a credit or exemption document, with the account as it is now. */
 private Map<String,Object> coverageSnapshot(OperationWorkflow.Actor a,UUID coverageId,String expectKind){
  List<Map<String,Object>> cr=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_coverages WHERE cell_id=? AND facility_id=? AND coverage_id=? FOR UPDATE",a.cell(),a.facility(),coverageId);
  if(cr.isEmpty())throw BillingException.notFound("not_found");
  Map<String,Object> cov=cr.getFirst();
  if(expectKind!=null&&!expectKind.equals(cov.get("kind")))throw BillingException.conflict("coverage_kind_mismatch");
  Map<String,Object> acct=core.jdbc.queryForMap("SELECT * FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=?",a.cell(),a.facility(),cov.get("account_id"));
  String cur=acct.get("currency").toString().trim();int dg=digits(a,cur);
  Map<String,Object> s=accountFigures(a,(UUID)cov.get("account_id"),acct,cur,dg);
  s.put("coverageId",coverageId.toString());s.put("kind",cov.get("kind"));s.put("status",cov.get("status"));
  s.put("limitMinor",cov.get("limit_minor"));s.put("basisRef",cov.get("basis_ref"));s.put("validUntil",String.valueOf(cov.get("valid_until")));
  s.put("requestedByRef",String.valueOf(cov.get("requested_by")));s.put("decidedByRef",cov.get("decided_by")==null?null:cov.get("decided_by").toString());
  s.put("amountMinor",cov.get("limit_minor")==null?s.get("outstandingDebtMinor"):cov.get("limit_minor"));
  return s;
 }
 /** Instalment plan paper: the approved CREDIT coverage of the account with its live figures (no schedule is invented). */
 public Map<String,Object> printInstalmentPlan(Cmd c,UUID coverageId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.instalment","id",coverageId,"loc",locale),()->{
   Map<String,Object> s=coverageSnapshot(a,coverageId,"CREDIT");
   if(!"APPROVED".equals(s.get("status")))throw BillingException.conflict("coverage_not_approved");
   Map<String,Object> t=activeTemplate(a,"DOC-M19-17",locale);
   return store(c,a,"DOC-M19-17","COVERAGE",coverageId,locale,t,s,null,null,dgOf(s),String.valueOf(s.get("currency")));
  });
 }
 /** Exemption certificate: the approved EXEMPTION coverage of the account. */
 public Map<String,Object> printExemptionCertificate(Cmd c,UUID coverageId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.exemption","id",coverageId,"loc",locale),()->{
   Map<String,Object> s=coverageSnapshot(a,coverageId,"EXEMPTION");
   if(!"APPROVED".equals(s.get("status")))throw BillingException.conflict("coverage_not_approved");
   Map<String,Object> t=activeTemplate(a,"DOC-M19-18",locale);
   return store(c,a,"DOC-M19-18","COVERAGE",coverageId,locale,t,s,null,null,dgOf(s),String.valueOf(s.get("currency")));
  });
 }
 /** Eligibility slip (DOC-M20-01): the coverage record of the account, whatever its state. */
 public Map<String,Object> printEligibilitySlip(Cmd c,UUID coverageId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.eligibility","id",coverageId,"loc",locale),()->{
   Map<String,Object> s=coverageSnapshot(a,coverageId,null);
   Map<String,Object> t=activeTemplate(a,"DOC-M20-01",locale);
   return store(c,a,"DOC-M20-01","COVERAGE",coverageId,locale,t,s,null,null,dgOf(s),String.valueOf(s.get("currency")));
  });
 }
 private static int dgOf(Map<String,Object> s){return ((Number)s.get("minorDigits")).intValue();}
 /** The figures of a shift for the documents that do not need it closed. */
 private Map<String,Object> shiftSnapshot(OperationWorkflow.Actor a,UUID shiftId){
  List<Map<String,Object>> sr=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_shifts WHERE cell_id=? AND facility_id=? AND shift_id=? FOR UPDATE",a.cell(),a.facility(),shiftId);
  if(sr.isEmpty())throw BillingException.notFound("not_found");
  Map<String,Object> sh=sr.getFirst();
  String cur=sh.get("currency").toString().trim();int dg=digits(a,cur);
  List<Map<String,Object>> pays=core.jdbc.queryForList("SELECT tender_code,count(*) AS n,COALESCE(sum(amount_minor),0) AS total_minor FROM medicuria_operations.m19_payments "+
   "WHERE cell_id=? AND facility_id=? AND shift_id=? AND status='CONFIRMED' GROUP BY tender_code ORDER BY tender_code",a.cell(),a.facility(),shiftId);
  Map<String,Object> s=new LinkedHashMap<>();
  s.put("shiftId",shiftId.toString());s.put("cashierRef",String.valueOf(sh.get("cashier_id")));s.put("status",sh.get("status"));
  s.put("currency",cur);s.put("minorDigits",dg);s.put("openedAt",String.valueOf(sh.get("opened_at")));s.put("closedAt",sh.get("closed_at")==null?null:String.valueOf(sh.get("closed_at")));
  s.put("openingFloatMinor",sh.get("opening_float_minor"));s.put("expectedCashMinor",sh.get("expected_cash_minor"));
  s.put("countedCashMinor",sh.get("counted_cash_minor"));s.put("varianceMinor",sh.get("variance_minor"));s.put("varianceReason",sh.get("variance_reason"));
  s.put("paymentsByTender",pays);s.put("amountMinor",sh.get("expected_cash_minor"));
  return s;
 }
 /** Billetage (denomination count sheet), as drawn: one row per note and coin with the number and total left to write by hand (a shift
  *  stores one counted total, not a count per note), then the total counted. */
 public Map<String,Object> printBilletage(Cmd c,UUID shiftId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.billetage","id",shiftId,"loc",locale),()->{
   Map<String,Object> s=shiftSnapshot(a,shiftId);
   // The notes and coins of the hospital's currency (M19 setting cash_denominations); none are assumed while it is not set.
   Object notes=FacilitySettingValues.stored(core.jdbc,a.cell(),a.facility(),"M19","cash_denominations");
   s.put("denominations",notes instanceof List<?> l?l:List.of());
   Map<String,Object> t=activeTemplate(a,"DOC-M19-19",locale);
   return store(c,a,"DOC-M19-19","SHIFT",shiftId,locale,t,s,null,null,dgOf(s),String.valueOf(s.get("currency")));
  });
 }
 /** Deposit slip, as drawn: origin, destination and amount of the bank deposits recorded for the shift; before any is recorded, the cash of
  *  the closed shift above its opening float, with the accounts left to write by hand. */
 public Map<String,Object> printDepositSlip(Cmd c,UUID shiftId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.depositslip","id",shiftId,"loc",locale),()->{
   Map<String,Object> s=shiftSnapshot(a,shiftId);
   List<Map<String,Object>> moved=core.jdbc.queryForList("SELECT t.from_account_code,"+LedgerAccountNames.shown("f.name")+" AS from_name,t.to_account_code,"+LedgerAccountNames.shown("d.name")+" AS to_name,t.amount_minor,t.reference,t.moved_at FROM medicuria_operations.m19_treasury_transfers t "+
    "JOIN medicuria_operations.m19_ledger_accounts f ON f.cell_id=t.cell_id AND f.facility_id=t.facility_id AND f.code=t.from_account_code "+
    "JOIN medicuria_operations.m19_ledger_accounts d ON d.cell_id=t.cell_id AND d.facility_id=t.facility_id AND d.code=t.to_account_code "+
    "WHERE t.cell_id=? AND t.facility_id=? AND t.shift_id=? AND t.kind='BANK_DEPOSIT' AND t.currency=?::bpchar ORDER BY t.moved_at",a.cell(),a.facility(),shiftId,String.valueOf(s.get("currency")));
   s.put("bankDeposits",moved);
   Long amount=null;
   if(!moved.isEmpty()){amount=0L;for(Map<String,Object> m:moved)amount+=((Number)m.get("amount_minor")).longValue();}
   else if(s.get("countedCashMinor") instanceof Number counted)amount=counted.longValue()-((Number)s.get("openingFloatMinor")).longValue();
   s.put("depositMinor",amount);s.put("amountMinor",amount);
   Map<String,Object> t=activeTemplate(a,"DOC-M19-21",locale);
   return store(c,a,"DOC-M19-21","SHIFT",shiftId,locale,t,s,null,null,dgOf(s),String.valueOf(s.get("currency")));
  });
 }
 /** Deposit slip of one transfer between two accounts (drawn "Move money"): origin, destination and amount moved. Petty cash has its own voucher. */
 public Map<String,Object> printTransferSlip(Cmd c,UUID transferId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.transferslip","id",transferId,"loc",locale),()->{
   List<Map<String,Object>> tr=core.jdbc.queryForList("SELECT t.kind,t.currency,t.shift_id,t.moved_by,t.from_account_code,"+LedgerAccountNames.shown("f.name")+" AS from_name,t.to_account_code,"+LedgerAccountNames.shown("d.name")+" AS to_name,t.amount_minor,t.reference,t.moved_at FROM medicuria_operations.m19_treasury_transfers t "+
    "JOIN medicuria_operations.m19_ledger_accounts f ON f.cell_id=t.cell_id AND f.facility_id=t.facility_id AND f.code=t.from_account_code "+
    "JOIN medicuria_operations.m19_ledger_accounts d ON d.cell_id=t.cell_id AND d.facility_id=t.facility_id AND d.code=t.to_account_code "+
    "WHERE t.cell_id=? AND t.facility_id=? AND t.transfer_id=?",a.cell(),a.facility(),transferId);
   if(tr.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> x=tr.getFirst();
   if("PETTY_CASH".equals(x.get("kind")))throw BillingException.conflict("transfer_is_petty_cash");
   String cur=x.get("currency").toString().trim();int dg=digits(a,cur);
   Map<String,Object> t=activeTemplate(a,"DOC-M19-21",locale);
   Map<String,Object> moved=new LinkedHashMap<>();
   for(String k:List.of("from_account_code","from_name","to_account_code","to_name","amount_minor","reference","moved_at"))moved.put(k,x.get(k));
   Map<String,Object> s=new LinkedHashMap<>();
   s.put("transferId",transferId.toString());s.put("shiftId",x.get("shift_id")==null?null:x.get("shift_id").toString());s.put("cashierRef",String.valueOf(x.get("moved_by")));
   s.put("currency",cur);s.put("minorDigits",dg);s.put("bankDeposits",List.of(moved));
   s.put("depositMinor",x.get("amount_minor"));s.put("amountMinor",x.get("amount_minor"));
   return store(c,a,"DOC-M19-21","TREASURY_TRANSFER",transferId,locale,t,s,null,null,dg,cur);
  });
 }
 /** Cash book: journal lines on the hospital's tender accounts for the period. */
 public Map<String,Object> printCashBook(Cmd c,java.time.Instant from,java.time.Instant until,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  if(from==null||until==null||!from.isBefore(until))throw BillingException.bad("invalid_period");
  return printing(c,BillingCore.fingerprint("print.cashbook","loc",locale,"from",from,"until",until),()->{
   Map<String,Object> t=activeTemplate(a,"DOC-M19-20",locale);
   List<Map<String,Object>> rows=withDigits(a,core.jdbc.queryForList("SELECT j.currency,j.posted_at::text AS posted_at,j.kind,l.account_code,l.debit_minor,l.credit_minor "+
    "FROM medicuria_operations.m19_journal_lines l JOIN medicuria_operations.m19_journals j ON j.cell_id=l.cell_id AND j.facility_id=l.facility_id AND j.journal_id=l.journal_id "+
    "WHERE l.cell_id=? AND l.facility_id=? AND j.posted_at>=? AND j.posted_at<? AND EXISTS(SELECT 1 FROM medicuria_operations.m19_tender_types tt WHERE tt.cell_id=l.cell_id AND tt.facility_id=l.facility_id AND tt.ledger_account_code=l.account_code) "+
    "ORDER BY j.posted_at,l.line_no LIMIT 1001",a.cell(),a.facility(),Timestamp.from(from),Timestamp.from(until)));
   boolean truncated=rows.size()>1000;if(truncated)rows=new ArrayList<>(rows.subList(0,1000));
   Map<String,Object> s=new LinkedHashMap<>();s.put("accounts",rows);s.put("journalTruncated",truncated);
   s.put("periodFrom",from.toString());s.put("periodUntil",until.toString());
   UUID periodId=UUID.nameUUIDFromBytes(("cash-book|"+a.facility()+"|"+from+"|"+until).getBytes(java.nio.charset.StandardCharsets.UTF_8));
   return store(c,a,"DOC-M19-20","FACILITY_PERIOD",periodId,locale,t,s,Timestamp.from(from),Timestamp.from(until),2,"");
  });
 }
 /** Petty cash voucher: one petty-cash treasury transfer (V518). */
 public Map<String,Object> printPettyCashVoucher(Cmd c,UUID transferId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.pettycash","id",transferId,"loc",locale),()->{
   List<Map<String,Object>> tr=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_treasury_transfers WHERE cell_id=? AND facility_id=? AND transfer_id=? FOR UPDATE",a.cell(),a.facility(),transferId);
   if(tr.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> x=tr.getFirst();
   if(!"PETTY_CASH".equals(x.get("kind")))throw BillingException.conflict("transfer_not_petty_cash");
   String cur=x.get("currency").toString().trim();int dg=digits(a,cur);
   Map<String,Object> t=activeTemplate(a,"DOC-M19-22",locale);
   Map<String,Object> s=new LinkedHashMap<>();
   s.put("transferId",transferId.toString());s.put("reference",x.get("reference"));s.put("amountMinor",x.get("amount_minor"));
   s.put("currency",cur);s.put("minorDigits",dg);s.put("fromAccountCode",x.get("from_account_code"));s.put("toAccountCode",x.get("to_account_code"));
   s.put("movedByRef",String.valueOf(x.get("moved_by")));s.put("movedAt",String.valueOf(x.get("moved_at")));s.put("journalId",x.get("journal_id").toString());
   return store(c,a,"DOC-M19-22","TREASURY_TRANSFER",transferId,locale,t,s,null,null,dg,cur);
  });
 }
 /** Aged balance (DOC-M19-23): outstanding patient and insurer shares by age bucket, from issued invoices. */
 public Map<String,Object> printAgedBalance(Cmd c,String currency,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.aged","loc",locale,"cur",currency),()->{
   Map<String,Object> t=activeTemplate(a,"DOC-M19-23",locale);
   boolean one=currency!=null&&!currency.isBlank();
   String where=one?" AND i.currency=?::bpchar ":" ";
   ZoneId zone=zoneOf.getOrDefault(a.facility(),ZoneOffset.UTC);LocalDate today=LocalDate.now(zone);
   List<Object> args=new ArrayList<>(List.of(today.toString(),today.toString(),zone.equals(ZoneOffset.UTC)?"UTC":zone.getId(),a.cell(),a.facility()));
   if(one)args.add(currency.strip());
   List<Map<String,Object>> rows=withDigits(a,core.jdbc.queryForList("SELECT i.invoice_number,CASE WHEN ac.account_kind='COUNTER_SALE' THEN COALESCE(ac.customer_name,'"+CounterSaleService.NO_NAME+"') ELSE ac.patient_ref::text END AS patient_ref,i.currency,?::date AS as_of,"+
    "(?::date-(i.issued_at AT TIME ZONE ?::text)::date) AS days,(i.total_minor-i.paid_minor-i.payer_allocated_minor-i.credited_minor) AS patient_due_minor,"+
    "(i.payer_allocated_minor-i.payer_settled_minor) AS insurer_due_minor,i.issued_at::text AS issued_at "+
    "FROM medicuria_operations.m19_invoices i JOIN medicuria_operations.m19_accounts ac ON ac.cell_id=i.cell_id AND ac.facility_id=i.facility_id AND ac.account_id=i.account_id "+
    "WHERE i.cell_id=? AND i.facility_id=? AND i.status='ISSUED' "+where+"AND (i.total_minor-i.paid_minor-i.payer_allocated_minor-i.credited_minor>0 OR i.payer_allocated_minor-i.payer_settled_minor>0) ORDER BY i.issued_at LIMIT 1001",args.toArray()));
   boolean truncated=rows.size()>1000;if(truncated)rows=new ArrayList<>(rows.subList(0,1000));
   Map<String,long[]> byCur=new TreeMap<>();
   for(Map<String,Object> r:rows){
    long[] x=byCur.computeIfAbsent(String.valueOf(r.get("currency")),k->new long[2]);
    x[0]+=((Number)r.get("patient_due_minor")).longValue();x[1]+=((Number)r.get("insurer_due_minor")).longValue();
   }
   List<Map<String,Object>> totals=new ArrayList<>();
   for(Map.Entry<String,long[]> e:byCur.entrySet()){
    Map<String,Object> row=new LinkedHashMap<>();row.put("currency",e.getKey());row.put("minorDigits",digits(a,e.getKey()));
    row.put("patientDueMinor",e.getValue()[0]);row.put("insurerDueMinor",e.getValue()[1]);totals.add(row);
   }
   Map<String,Object> s=new LinkedHashMap<>();s.put("asOf",today.toString());s.put("rows",rows);s.put("totalsByCurrency",totals);s.put("truncated",truncated);
   UUID snapId=UUID.nameUUIDFromBytes(("aged|"+a.facility()+"|"+core.encode(s)).getBytes(java.nio.charset.StandardCharsets.UTF_8));
   return store(c,a,"DOC-M19-23","FACILITY_PERIOD",snapId,locale,t,s,null,null,2,"");
  });
 }
 /** Bank reconciliation statement: one stored reconciliation with its book/statement difference. */
 public Map<String,Object> printBankReconciliation(Cmd c,UUID reconciliationId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.bankrec","id",reconciliationId,"loc",locale),()->{
   List<Map<String,Object>> rr=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_reconciliations WHERE cell_id=? AND facility_id=? AND reconciliation_id=? FOR UPDATE",a.cell(),a.facility(),reconciliationId);
   if(rr.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> r=rr.getFirst();
   // A reconciliation started without its statement (V1281) has nothing to compare yet.
   if(r.get("statement_ending_minor")==null)throw BillingException.conflict("statement_required");
   String cur=r.get("currency").toString().trim();int dg=digits(a,cur);
   Map<String,Object> t=activeTemplate(a,"DOC-M19-24",locale);
   Map<String,Object> s=new LinkedHashMap<>();
   s.put("reference",r.get("period_label"));s.put("accountCode",r.get("account_code"));s.put("status",r.get("status"));
   s.put("currency",cur);s.put("minorDigits",dg);s.put("amountMinor",r.get("difference_minor"));
   s.put("bookBalanceMinor",r.get("book_balance_minor"));s.put("statementEndingMinor",r.get("statement_ending_minor"));
   s.put("differenceMinor",r.get("difference_minor"));s.put("periodEnd",String.valueOf(r.get("period_end")));s.put("closeNote",r.get("close_note"));
   return store(c,a,"DOC-M19-24","RECONCILIATION",reconciliationId,locale,t,s,null,null,dg,cur);
  });
 }
 /** What one payer carries, allocated and settled. Totals are given only when every share is in one currency. */
 private Map<String,Object> payerBatchSnapshot(OperationWorkflow.Actor a,String payerRef,String docCode){
  List<Map<String,Object>> allocs=core.jdbc.queryForList("SELECT al.allocation_id,al.invoice_id,al.claim_ref,al.amount_minor,al.currency,al.status,al.settlement_ref,i.invoice_number,ac.patient_ref::text AS patient_ref "+
   "FROM medicuria_operations.m19_payer_allocations al JOIN medicuria_operations.m19_invoices i ON i.cell_id=al.cell_id AND i.facility_id=al.facility_id AND i.invoice_id=al.invoice_id "+
   "JOIN medicuria_operations.m19_accounts ac ON ac.cell_id=i.cell_id AND ac.facility_id=i.facility_id AND ac.account_id=i.account_id "+
   "WHERE al.cell_id=? AND al.facility_id=? AND al.payer_ref=? AND al.status IN('ALLOCATED','SETTLED') ORDER BY al.allocated_at LIMIT 1001",a.cell(),a.facility(),payerRef);
  boolean truncated=allocs.size()>1000;if(truncated)allocs=new ArrayList<>(allocs.subList(0,1000));
  Map<String,Object> s=new LinkedHashMap<>();s.put("payerRef",payerRef);s.put("allocations",allocs);s.put("truncated",truncated);
  if(!allocs.isEmpty()){
   long settled=0,allocated=0;Set<String> curs=new TreeSet<>();
   for(Map<String,Object> x:allocs){curs.add(String.valueOf(x.get("currency")).trim());if("SETTLED".equals(x.get("status")))settled+=((Number)x.get("amount_minor")).longValue();else allocated+=((Number)x.get("amount_minor")).longValue();}
   if(curs.size()==1){String cur=curs.iterator().next();s.put("currency",cur);s.put("minorDigits",digits(a,cur));s.put("amountMinor",settled);s.put("settledMinor",settled);s.put("allocatedMinor",allocated);}
  }
  return s;
 }
 /** Insurer batch statement: every live allocation of one payer. */
 public Map<String,Object> printInsurerBatch(Cmd c,String payerRef,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.insurerbatch","payer",payerRef,"loc",locale),()->{
   Map<String,Object> t=activeTemplate(a,"DOC-M19-25",locale);
   Map<String,Object> s=payerBatchSnapshot(a,payerRef,"DOC-M19-25");
   UUID batchId=UUID.nameUUIDFromBytes(("payer-batch|"+a.facility()+"|"+payerRef+"|"+core.encode(s.get("allocations"))).getBytes(java.nio.charset.StandardCharsets.UTF_8));
   int dg=s.get("minorDigits") instanceof Number?((Number)s.get("minorDigits")).intValue():2;
   return store(c,a,"DOC-M19-25","PAYER_BATCH",batchId,locale,t,s,null,null,dg,s.get("currency")==null?"":String.valueOf(s.get("currency")));
  });
 }
 /** Insurer remittance (DOC-M20-07): the settled part of one payer's batch. */
 public Map<String,Object> printRemittance(Cmd c,String payerRef,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.remittance","payer",payerRef,"loc",locale),()->{
   Map<String,Object> t=activeTemplate(a,"DOC-M20-07",locale);
   Map<String,Object> s=payerBatchSnapshot(a,payerRef,"DOC-M20-07");
   UUID batchId=UUID.nameUUIDFromBytes(("payer-remittance|"+a.facility()+"|"+payerRef+"|"+core.encode(s.get("allocations"))).getBytes(java.nio.charset.StandardCharsets.UTF_8));
   int dg=s.get("minorDigits") instanceof Number?((Number)s.get("minorDigits")).intValue():2;
   return store(c,a,"DOC-M20-07","PAYER_BATCH",batchId,locale,t,s,null,null,dg,s.get("currency")==null?"":String.valueOf(s.get("currency")));
  });
 }
 /** One payer share with the lines of its invoice, for the claim documents. */
 private Map<String,Object> allocationSnapshot(OperationWorkflow.Actor a,UUID allocationId){
  List<Map<String,Object>> ar=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_payer_allocations WHERE cell_id=? AND facility_id=? AND allocation_id=? FOR UPDATE",a.cell(),a.facility(),allocationId);
  if(ar.isEmpty())throw BillingException.notFound("not_found");
  Map<String,Object> al=ar.getFirst();
  Map<String,Object> inv=billing.lockInvoice(a,(UUID)al.get("invoice_id"));
  Map<String,Object> acct=core.jdbc.queryForMap("SELECT patient_ref,encounter_ref FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=?",a.cell(),a.facility(),inv.get("account_id"));
  String cur=al.get("currency").toString().trim();int dg=digits(a,cur);
  List<Map<String,Object>> lines=core.jdbc.queryForList("SELECT line_no,description,quantity,unit_price_minor,discount_minor,tax_code,tax_rate_bp,net_minor,tax_minor FROM medicuria_operations.m19_invoice_lines WHERE cell_id=? AND facility_id=? AND invoice_id=? ORDER BY line_no",a.cell(),a.facility(),al.get("invoice_id"));
  Map<String,Object> s=new LinkedHashMap<>();
  s.put("allocationId",allocationId.toString());s.put("payerRef",al.get("payer_ref"));s.put("claimRef",al.get("claim_ref"));
  s.put("amountMinor",al.get("amount_minor"));s.put("status",al.get("status"));s.put("settlementRef",al.get("settlement_ref"));
  s.put("currency",cur);s.put("minorDigits",dg);s.put("invoiceId",al.get("invoice_id").toString());s.put("invoiceNumber",inv.get("invoice_number"));
  s.put("patientRef",String.valueOf(acct.get("patient_ref")));s.put("encounterRef",acct.get("encounter_ref")==null?null:acct.get("encounter_ref").toString());
  s.put("lines",lines);s.put("totalMinor",inv.get("total_minor"));
  return s;
 }
 /** Prior authorization request (DOC-M20-02) from the payer allocation that asks for cover. */
 public Map<String,Object> printPriorAuthorization(Cmd c,UUID allocationId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.preauth","id",allocationId,"loc",locale),()->{
   Map<String,Object> s=allocationSnapshot(a,allocationId);
   Map<String,Object> t=activeTemplate(a,"DOC-M20-02",locale);
   return store(c,a,"DOC-M20-02","ALLOCATION",allocationId,locale,t,s,null,null,dgOf(s),String.valueOf(s.get("currency")));
  });
 }
 /** Claim form (DOC-M20-03) from the payer allocation and its invoice lines. */
 public Map<String,Object> printClaimForm(Cmd c,UUID allocationId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.claimform","id",allocationId,"loc",locale),()->{
   Map<String,Object> s=allocationSnapshot(a,allocationId);
   Map<String,Object> t=activeTemplate(a,"DOC-M20-03",locale);
   return store(c,a,"DOC-M20-03","ALLOCATION",allocationId,locale,t,s,null,null,dgOf(s),String.valueOf(s.get("currency")));
  });
 }
 /** Price list: the ACTIVE approved tariffs with their charge descriptions. */
 public Map<String,Object> printPriceList(Cmd c,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.pricelist","loc",locale),()->{
   Map<String,Object> t=activeTemplate(a,"DOC-M19-30",locale);
   List<Map<String,Object>> rows=withDigits(a,core.jdbc.queryForList("SELECT tp.charge_code,cc.description,tp.currency,tp.unit_price_minor,tp.effective_from::text AS effective_from,tp.effective_until::text AS effective_until "+
    "FROM medicuria_operations.m19_tariff_prices tp JOIN medicuria_operations.m19_charge_codes cc ON cc.cell_id=tp.cell_id AND cc.facility_id=tp.facility_id AND cc.code=tp.charge_code "+
    "WHERE tp.cell_id=? AND tp.facility_id=? AND tp.status='ACTIVE' ORDER BY tp.currency,tp.charge_code LIMIT "+(BillingConfigService.WHOLE_LIST+1),a.cell(),a.facility()));
   // The printed list is the whole list (about 1,800 lines in a real hospital) or it is refused: a paper that stops part-way would be read as complete.
   if(rows.size()>BillingConfigService.WHOLE_LIST)throw BillingException.conflict("list_too_long_use_paging");
   Map<String,Object> s=new LinkedHashMap<>();s.put("rows",rows);s.put("truncated",false);
   UUID snapId=UUID.nameUUIDFromBytes(("price-list|"+a.facility()+"|"+core.encode(rows)).getBytes(java.nio.charset.StandardCharsets.UTF_8));
   return store(c,a,"DOC-M19-30","FACILITY_PERIOD",snapId,locale,t,s,null,null,2,"");
  });
 }

 // ------------------------------------------------------------------ V509: DOC-M19-14 expense voucher
 /** Voucher of an APPROVED or PAID facility expense (m19_expenses, V506). A draft, rejected or cancelled expense prints nothing. */
 public Map<String,Object> printExpenseVoucher(Cmd c,UUID expenseId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return printing(c,BillingCore.fingerprint("print.expense","id",expenseId,"loc",locale),()->{
   // Same row and field names as GET expenses (ExpenseService), so the voucher shows exactly what the screen lists.
   List<Map<String,Object>> er=core.jdbc.queryForList(ExpenseService.SELECT+"WHERE e.cell_id=? AND e.facility_id=? AND e.expense_id=?",a.actor(),a.cell(),a.facility(),expenseId);
   // The voucher follows the same limit as the list (setting expense_cashier_can_list).
   if(er.isEmpty()||!ExpenseService.mayRead(core,a,er.getFirst()))throw BillingException.notFound("not_found");
   Map<String,Object> e=ExpenseService.clean(er.getFirst());
   if(!List.of("APPROVED","PAID").contains(String.valueOf(e.get("status"))))throw BillingException.conflict("expense_not_printable");
   Map<String,Object> t=activeTemplate(a,"DOC-M19-14",locale);
   String cur=e.get("currency").toString().trim();int dg=digits(a,cur);
   Map<String,Object> s=new LinkedHashMap<>();
   for(String k:List.of("expenseId","voucherNumber","billNumber","vendorBillNumber","vendorName","categoryCode","categoryName","description","billDate","dueDate",
     "netMinor","taxMinor","totalMinor","status","createdBy","createdAt","approvedBy","approvedAt","paidBy","paidAt","paidTenderCode","paymentRef"))
    s.put(k,e.get(k)==null?null:(e.get(k) instanceof Number?e.get(k):e.get(k).toString()));
   s.put("currency",cur);s.put("minorDigits",dg);
   return store(c,a,"DOC-M19-14","EXPENSE",expenseId,locale,t,s,null,null,dg,cur);
  });
 }
 private static String str(Object o){return o==null?null:o.toString();}

 // ------------------------------------------------------------------ stored copies
 /** A stored copy exactly as it was printed. Needs m19:read; opening a copy that names a patient is recorded as a read of the bill. */
 public Map<String,Object> document(OperationWorkflow.Actor a,UUID documentId){
  a.require("m19:read");
  return core.scoped(a,()->{
   List<Map<String,Object>> r=core.jdbc.queryForList("SELECT document_id AS \"documentId\",doc_code AS \"docCode\",locale,source_type AS \"sourceType\",source_id AS \"sourceId\",copy_no AS \"copyNo\",official,"+
    "content_digest AS \"contentDigest\",body_html AS html,snapshot::text AS snapshot,generated_by AS \"generatedBy\",generated_at AS \"generatedAt\" "+
    "FROM medicuria_operations.m19_print_documents WHERE cell_id=? AND facility_id=? AND document_id=?",a.cell(),a.facility(),documentId);
   if(r.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> out=new LinkedHashMap<>(r.getFirst());
   Map<String,Object> snapshot=core.decode((String)out.get("snapshot"));
   out.put("snapshot",snapshot);
   out.put("duplicate",((Number)out.get("copyNo")).intValue()>1);
   // A copy that names a patient is a part of that patient's bill: who opened it (V1392). Reports of a day or a drawer name none.
   Object patient=snapshot.get("patientRef");
   if(patient!=null&&String.valueOf(patient).matches("[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"))core.opened(a,"PRINTED_COPY",documentId,patient);
   return out;
  });
 }
 /** The stored copies, optionally of one record, newest first, without their content. Needs m19:read. */
 public List<Map<String,Object>> documents(OperationWorkflow.Actor a,String sourceType,UUID sourceId){
  a.require("m19:read");
  return core.scoped(a,()->core.jdbc.queryForList("SELECT document_id AS \"documentId\",doc_code AS \"docCode\",locale,source_type AS \"sourceType\",source_id AS \"sourceId\",copy_no AS \"copyNo\",official,"+
   "content_digest AS \"contentDigest\",generated_at AS \"generatedAt\" FROM medicuria_operations.m19_print_documents WHERE cell_id=? AND facility_id=? AND (?::text IS NULL OR source_type=?) AND (?::uuid IS NULL OR source_id=?) "+
   "ORDER BY generated_at DESC,document_id LIMIT 200",a.cell(),a.facility(),sourceType,sourceType,sourceId,sourceId));
 }

 /**
  * Staff check of a printed document, by what is on the paper: the receipt, invoice or deposit number (12, RC-12, INV-12, DEP-12), or the
  * stored copy's id from the QR code. The printed verification code is printedCode of the stored copy; the first 16 characters of its
  * SHA-256 content digest are also accepted. A code shorter than 16 characters is not accepted. Text that is no number of any kind is
  * answered NOT_FOUND, never an error. With no document number, the most recent copies.
  */
 public Map<String,Object> verify(OperationWorkflow.Actor a,String doc,String code){return verify(a,doc,code,20,0);}
 /**
  * Without a document number the stored copies are given in parts, newest first: {@code limit} rows (1 to 100) from {@code offset}. The answer says
  * how many copies there are in all (recentTotal) and where this part starts (recentOffset), so a reader knows whether there is more. Reads only.
  */
 public Map<String,Object> verify(OperationWorkflow.Actor a,String doc,String code,int limit,int offset){
  a.require("m19:read");
  if(doc==null||doc.isBlank()){
   if(limit<1||limit>100)throw BillingException.bad("invalid_limit");
   if(offset<0)throw BillingException.bad("invalid_offset");
   return core.scoped(a,()->{
    List<Map<String,Object>> recent=core.jdbc.queryForList("SELECT document_id AS \"documentId\",doc_code AS \"docCode\",source_type AS \"sourceType\",source_id AS \"sourceId\",copy_no AS \"copyNo\",official,"+
     "content_digest AS \"contentDigest\",upper(substr(content_digest,1,16)) AS \"verificationCode\",generated_at AS \"generatedAt\",snapshot::text AS snapshot FROM medicuria_operations.m19_print_documents WHERE cell_id=? AND facility_id=? "+
     "ORDER BY generated_at DESC,document_id LIMIT ? OFFSET ?",a.cell(),a.facility(),limit,offset);
    // Every row is a stored copy, so each one is found: the status is said, never left for the screen to guess.
    for(Map<String,Object> r:recent){enrichVerify(a,r);r.put("status","FOUND");}
    Long total=core.jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m19_print_documents WHERE cell_id=? AND facility_id=?",Long.class,a.cell(),a.facility());
    Map<String,Object> part=new LinkedHashMap<>();part.put("recent",recent);part.put("recentTotal",total==null?recent.size():total);part.put("recentOffset",offset);
    return part;
   });
  }
  String sig=code==null||code.isBlank()?null:code.strip().toLowerCase(Locale.ROOT);
  if(sig!=null&&!sig.matches("[0-9a-f]{16,64}"))throw BillingException.bad("invalid_signature");
  UUID id=uuidOrNull(doc.strip());
  if(id==null)return verifyNumber(a,doc.strip(),sig);
  return core.scoped(a,()->{
   List<Map<String,Object>> r=core.jdbc.queryForList(VERIFY_SELECT+"AND document_id=?",a.cell(),a.facility(),id);
   Map<String,Object> out=new LinkedHashMap<>();
   if(r.isEmpty()){out.put("status","NOT_FOUND");out.put("documentId",id.toString());return out;}
   out.putAll(r.getFirst());enrichVerify(a,out);
   out.put("verificationCode",String.valueOf(out.get("contentDigest")).substring(0,16).toUpperCase(Locale.ROOT));
   out.put("status",sig==null?"FOUND":carries(out,sig)?"VALID":"MISMATCH");
   return out;
  });
 }
 private static final String VERIFY_SELECT="SELECT document_id AS \"documentId\",doc_code AS \"docCode\",source_type AS \"sourceType\",source_id AS \"sourceId\",copy_no AS \"copyNo\",official,"+
  "content_digest AS \"contentDigest\",generated_at AS \"generatedAt\",snapshot::text AS snapshot FROM medicuria_operations.m19_print_documents WHERE cell_id=? AND facility_id=? ";
 private static UUID uuidOrNull(String s){
  if(s.length()!=36)return null;
  try{return UUID.fromString(s);}catch(IllegalArgumentException e){return null;}
 }
 /** One numbered document of the hospital: its prefix in a check, its printed document, and where the number is kept. */
 private record Numbered(String prefix,String docCode,String sourceType,String sql){}
 private static final String ACCOUNT_OF_INVOICE="JOIN medicuria_operations.m19_invoices i ON i.cell_id=x.cell_id AND i.facility_id=x.facility_id AND i.invoice_id=x.invoice_id "+
  "JOIN medicuria_operations.m19_accounts ac ON ac.cell_id=i.cell_id AND ac.facility_id=i.facility_id AND ac.account_id=i.account_id ";
 private static final String ACCOUNT_OF_ROW="JOIN medicuria_operations.m19_accounts ac ON ac.cell_id=x.cell_id AND ac.facility_id=x.facility_id AND ac.account_id=x.account_id ";
 /** Receipts, invoices and deposits are numbered separately, so one number can be all three. As drawn, a receipt is looked for first. */
 private static final List<Numbered> NUMBERED=List.of(
  new Numbered("RC","P11","PAYMENT","SELECT x.payment_id AS id,x.amount_minor,x.currency,ac.patient_ref FROM medicuria_operations.m19_receipts x "+ACCOUNT_OF_INVOICE+"WHERE x.cell_id=? AND x.facility_id=? AND x.receipt_number=?"),
  new Numbered("INV","P10","INVOICE","SELECT x.invoice_id AS id,x.total_minor AS amount_minor,x.currency,ac.patient_ref FROM medicuria_operations.m19_invoices x "+ACCOUNT_OF_ROW+"WHERE x.cell_id=? AND x.facility_id=? AND x.invoice_number=?"),
  new Numbered("DEP","DOC-M19-10","DEPOSIT","SELECT x.deposit_id AS id,x.amount_minor,x.currency,ac.patient_ref FROM medicuria_operations.m19_folio_deposits x "+ACCOUNT_OF_ROW+"WHERE x.cell_id=? AND x.facility_id=? AND x.receipt_number=?"));
 private static final Pattern PAPER_NUMBER=Pattern.compile("(?:(RC|REC|INV|FAC|DEP)[- ]?)?0*([0-9]{1,15})",Pattern.CASE_INSENSITIVE);

 /** Checks the number printed on the paper. A record that exists but was never printed is found too, without a copy. */
 private Map<String,Object> verifyNumber(OperationWorkflow.Actor a,String text,String sig){
  Matcher m=PAPER_NUMBER.matcher(text);
  if(!m.matches())return new LinkedHashMap<>(Map.of("status","NOT_FOUND","documentNumber",text));
  String typed=m.group(1)==null?null:m.group(1).toUpperCase(Locale.ROOT);
  String prefix="REC".equals(typed)?"RC":"FAC".equals(typed)?"INV":typed;
  long number=Long.parseLong(m.group(2));
  return core.scoped(a,()->{
   List<Map<String,Object>> hits=new ArrayList<>();
   boolean signed=false;
   for(Numbered k:NUMBERED){
    if(prefix!=null&&!prefix.equals(k.prefix()))continue;
    List<Map<String,Object>> rows=core.jdbc.queryForList(k.sql(),a.cell(),a.facility(),number);
    if(rows.isEmpty())continue;
    Map<String,Object> hit=numbered(a,k,rows.getFirst(),number,sig);
    // The code on the paper decides between a receipt, an invoice and a deposit that share a number.
    if(!signed&&"VALID".equals(hit.get("status"))){hits.addFirst(hit);signed=true;}else hits.add(hit);
   }
   if(hits.isEmpty())return new LinkedHashMap<>(Map.of("status","NOT_FOUND","documentNumber",String.valueOf(number)));
   Map<String,Object> out=hits.removeFirst();
   List<Map<String,Object>> others=new ArrayList<>();
   for(Map<String,Object> h:hits)others.add(Map.of("docCode",h.get("docCode"),"documentNumber",h.get("documentNumber"),"lookup",h.get("lookup")));
   out.put("alternatives",others);
   return out;
  });
 }
 /**
  * Answers a check by document number. VALID only when the code given belongs to a stored copy of that record; without a code the answer is
  * FOUND, with a wrong one MISMATCH.
  */
 private Map<String,Object> numbered(OperationWorkflow.Actor a,Numbered k,Map<String,Object> record,long number,String sig){
  UUID source=(UUID)record.get("id");
  // Every copy printed for this record; the drawn document for this number first, then the newest copy.
  List<Map<String,Object>> copies=core.jdbc.queryForList(VERIFY_SELECT+"AND source_type=? AND source_id=? ORDER BY (doc_code=?) DESC,copy_no DESC",a.cell(),a.facility(),k.sourceType(),source,k.docCode());
  Map<String,Object> chosen=copies.isEmpty()?null:copies.getFirst();
  boolean valid=false;
  if(sig!=null)for(Map<String,Object> c:copies){
   putPrintedCode(c);
   if(carries(c,sig)){chosen=c;valid=true;break;}
  }
  Map<String,Object> out=new LinkedHashMap<>();
  if(chosen!=null){
   out.putAll(chosen);enrichVerify(a,out);
   out.put("verificationCode",String.valueOf(out.get("contentDigest")).substring(0,16).toUpperCase(Locale.ROOT));
  }else{
   String cur=String.valueOf(record.get("currency")).trim(),patient=String.valueOf(record.get("patient_ref"));
   out.put("docCode",k.docCode());out.put("amountMinor",record.get("amount_minor"));out.put("currency",cur);out.put("minorDigits",digits(a,cur));
   out.put("patientRef",patient);customer(a,out);out.remove("customerPhone");
   String name=out.get("patientRef")==null?null:patientName(a,patient);if(name!=null)out.put("patientName",name);
   String state=recordState(a,k.sourceType(),source);if(state!=null)out.put("recordState",state);
  }
  out.put("documentNumber",String.valueOf(number));out.put("lookup",k.prefix()+"-"+number);
  out.put("status",sig==null?"FOUND":valid?"VALID":"MISMATCH");
  return out;
 }
 private static boolean carries(Map<String,Object> copy,String sig){
  Object printed=copy.get("printedVerificationCode");
  return String.valueOf(copy.get("contentDigest")).trim().startsWith(sig)||printed!=null&&printed.toString().equalsIgnoreCase(sig);
 }
 /** The registered name copied from registration for the cashier lists; null when it is not known here. */
 private String patientName(OperationWorkflow.Actor a,String patientRef){
  UUID ref=patientRef==null?null:uuidOrNull(patientRef);
  if(ref==null)return null;
  List<String> n=core.jdbc.queryForList("SELECT display_name FROM medicuria_operations.m19_patient_labels WHERE cell_id=? AND facility_id=? AND patient_ref=?",String.class,a.cell(),a.facility(),ref);
  return n.isEmpty()?null:n.getFirst();
 }
 /** The hospital patient number (SPH-0000123) copied with the name; null while it is not known here. */
 private String patientNumber(OperationWorkflow.Actor a,String patientRef){
  UUID ref=patientRef==null?null:uuidOrNull(patientRef);
  if(ref==null)return null;
  List<String> n=core.jdbc.queryForList("SELECT patient_number FROM medicuria_operations.m19_patient_labels WHERE cell_id=? AND facility_id=? AND patient_ref=? AND patient_number IS NOT NULL",String.class,a.cell(),a.facility(),ref);
  return n.isEmpty()?null:n.getFirst();
 }
 /** What became of the payment or invoice since it was printed; null for other documents. */
 private String recordState(OperationWorkflow.Actor a,String sourceType,UUID id){
  if("INVOICE".equals(sourceType)){
   List<Map<String,Object>> r=core.jdbc.queryForList("SELECT status,dispute_open FROM medicuria_operations.m19_invoices WHERE cell_id=? AND facility_id=? AND invoice_id=?",a.cell(),a.facility(),id);
   if(r.isEmpty())return null;
   String st=String.valueOf(r.getFirst().get("status"));
   return !"CANCELLED".equals(st)&&Boolean.TRUE.equals(r.getFirst().get("dispute_open"))?"DISPUTED":st;
  }
  if(!"PAYMENT".equals(sourceType))return null;
  // A payment given back in part is still a paid receipt; it is refunded once the whole amount went back.
  return core.jdbc.queryForObject("SELECT CASE WHEN COALESCE(sum(r.amount_minor) FILTER(WHERE r.status='SETTLED'),0)>=p.amount_minor THEN 'REFUNDED' "+
   "WHEN bool_or(r.status='APPROVED') THEN 'REFUND_APPROVED' WHEN bool_or(r.status='REQUESTED') THEN 'REFUND_REQUESTED' ELSE 'PAID' END "+
   "FROM medicuria_operations.m19_payments p LEFT JOIN medicuria_operations.m19_refunds r ON r.cell_id=p.cell_id AND r.facility_id=p.facility_id AND r.payment_id=p.payment_id "+
   "WHERE p.cell_id=? AND p.facility_id=? AND p.payment_id=? GROUP BY p.amount_minor",String.class,a.cell(),a.facility(),id);
 }
 private void putPrintedCode(Map<String,Object> row){
  if(row.get("documentId")!=null&&row.get("sourceId")!=null)
   row.put("printedVerificationCode",printedCode(UUID.fromString(String.valueOf(row.get("documentId"))),String.valueOf(row.get("docCode")),String.valueOf(row.get("sourceType")),UUID.fromString(String.valueOf(row.get("sourceId"))),((Number)row.get("copyNo")).intValue()));
 }

 /** Adds the copy's own facts (patient, amount, currency, the number printed on it) from its stored snapshot, and the record's state today. */
 private void enrichVerify(OperationWorkflow.Actor a,Map<String,Object> row){
  row.put("duplicate",((Number)row.get("copyNo")).intValue()>1);
  putPrintedCode(row);
  readSnapshot(row);
  if(row.get("patientRef")!=null){String name=patientName(a,String.valueOf(row.get("patientRef")));if(name!=null)row.put("patientName",name);}
  String type=String.valueOf(row.get("sourceType"));
  if(row.get("sourceId")!=null&&List.of("PAYMENT","INVOICE").contains(type)&&exists(a,type,(UUID)row.get("sourceId")))row.put("recordState",recordState(a,type,(UUID)row.get("sourceId")));
 }
 private boolean exists(OperationWorkflow.Actor a,String type,UUID id){
  return Boolean.TRUE.equals(core.jdbc.queryForObject("PAYMENT".equals(type)?"SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND payment_id=?)":
   "SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_invoices WHERE cell_id=? AND facility_id=? AND invoice_id=?)",Boolean.class,a.cell(),a.facility(),id));
 }
 /** Replaces the stored snapshot of a row by the few fields the check page shows; the rest never leaves the service. */
 private void readSnapshot(Map<String,Object> row){
  Object snap=row.remove("snapshot");
  if(snap==null)return;
  try{
   Map<String,Object> s=core.decode(String.valueOf(snap));
   if(s.get("patientRef")!=null)row.put("patientRef",String.valueOf(s.get("patientRef")));
   if(s.get("customerName")!=null){row.put("accountKind",s.get("accountKind"));row.put("customerName",s.get("customerName"));}
   for(String k:new String[]{"amountMinor","totalMinor","patientDueMinor","statementTotalMinor","statementDueMinor","netPayableMinor","authorizedAmount"})
    if(s.get(k) instanceof Number){row.put("amountMinor",s.get(k));break;}
   if(s.get("currency")!=null)row.put("currency",String.valueOf(s.get("currency")).trim());
   if(s.get("minorDigits") instanceof Number)row.put("minorDigits",s.get("minorDigits"));
   String number=PrintRender.numberOf(String.valueOf(row.get("docCode")),s);
   if(number!=null)row.put("documentNumber",number);
  }catch(RuntimeException ignored){ /* a copy without a readable snapshot still verifies by number and code */ }
 }
 private long sumLong(String sql,OperationWorkflow.Actor a,Object key){
  Long v=core.jdbc.queryForObject(sql,Long.class,a.cell(),a.facility(),key);return v==null?0:v;
 }

 /**
  * The verification code printed on the copy: the first 16 characters (upper case) of the SHA-256 of its stored identity
  * (document id, code, source and copy number). The content digest itself is the SHA-256 of the finished HTML, so it cannot
  * be printed inside that HTML; this code is recomputed from the stored columns by verify(), which accepts either code.
  * The footer prints it as text and inside the QR code of the /verify address (BillingQr).
  */
 static String printedCode(UUID id,String docCode,String sourceType,UUID sourceId,int copy){
  return BillingCore.sha("m19-verify|"+id+"|"+docCode+"|"+sourceType+"|"+sourceId+"|"+copy).substring(0,16).toUpperCase(Locale.ROOT);
 }

 /**
  * The drawn letterhead of this facility (0-letterhead.html), from the same sources the screens use: the M29 facility profile
  * (hospital name, address, telephone, e-mail, seal or logo) and the registered tax-number/authorisation settings when a
  * facility_settings row exists for them. The approved template's free-text issuer name, tax identifier and address remain as
  * fallback only, so a facility with a template but no profile (and every existing template) prints exactly as before; a value
  * set nowhere is simply not printed. A failure to read the optional profile or settings never blocks an official copy.
  */
private PrintRender.Letterhead letterhead(OperationWorkflow.Actor a,Map<String,Object> t,String locale){
   var b=FacilityBranding.read(core.jdbc,a.cell(),a.facility());
   String tName=txt(t.get("issuer_name")),tTax=txt(t.get("issuer_tax_id")),tAddr=txt(t.get("issuer_address"));
   String name=b.nameIn(locale);
   // One name on a paper: the hospital's name of the hospital profile. A copy in both languages has the French name under the first. The issuer typed in a
   // template is the fallback only (below): printed under the profile's name it gave a receipt two hospital names ("Saint Padre Pio Hospital" and "Padre Pio Hospital").
   String alt="bi".equals(locale)&&b.nameFr()!=null&&!b.nameFr().equals(name)?b.nameFr():null;
   return new PrintRender.Letterhead(name!=null?name:tName,alt,b.address()!=null?b.address():tAddr,b.phone(),b.email(),b.taxNumber()!=null?b.taxNumber():tTax,b.authorisationNumber(),txt(t.get("series_label")),b.emblem());
  }
 private static String txt(Object o){if(o==null)return null;String s=String.valueOf(o).strip();return s.isEmpty()?null:s;}
 /**
  * Renders the copy, gives it the next copy number of this record and stores HTML, digest and snapshot (m19_print_documents), with its audit row.
  * The figures are frozen here: nothing reads the live tables for this copy again.
  */
 private Map<String,Object> store(Cmd c,OperationWorkflow.Actor a,String docCode,String sourceType,UUID sourceId,String locale,Map<String,Object> t,Map<String,Object> snapshot,
   Timestamp from,Timestamp until,int digits,String currency){
  customer(a,snapshot);
  Long prior=core.jdbc.queryForObject("SELECT GREATEST(count(*)+(SELECT count(*) FROM medicuria_operations.m19_audit_events WHERE ?='P11' AND cell_id=? AND facility_id=? AND entity_type='RECEIPT' AND entity_id=? AND action='PRINTED'),COALESCE(max(copy_no),0)) "+
   "FROM medicuria_operations.m19_print_documents WHERE cell_id=? AND facility_id=? AND doc_code=? AND source_type=? AND source_id=?",   // the former cashier counter is carried over (V169)
   Long.class,docCode,a.cell(),a.facility(),sourceId,a.cell(),a.facility(),docCode,sourceType,sourceId);
  boolean official=t.get("template_id")!=null;
  int copy=(int)(prior==null?0:prior)+1;
  UUID id=UUID.randomUUID();
  // The hospital's own name for each currency (governed setting, M19 currency_display_names), in the language of this print; the ISO code otherwise.
  boolean bi="bi".equals(locale);
  String primary=bi?("en".equals(str(t.get("locale")))?"en":"fr"):locale;
  String dbLocale=bi?primary:locale;
  Map<String,String> names=PrintRender.currencyNames(org.medicuria.operations.FacilitySettings.storedOrDefault(core.jdbc,a.cell(),a.facility(),"M19","currency_display_names"),primary);
  Map<String,Object> other=bi?templateRow(a,docCode,"fr".equals(primary)?"en":"fr").orElse(Map.of()):Map.of();
  String vcode=printedCode(id,docCode,sourceType,sourceId,copy);
  ZoneId zone=zoneOf.getOrDefault(a.facility(),ZoneOffset.UTC);
  String paper=paperOf(a,docCode);
  String html=PrintRender.html(docCode,locale,t,printed(a,snapshot,zone),copy,digits,currency,names,letterhead(a,t,locale),new PrintRender.Verification(id.toString(),vcode),other,bi,new PrintRender.Options(paper,zone,webOrigin));
  String digest=BillingCore.sha(html);
  core.jdbc.update("INSERT INTO medicuria_operations.m19_print_documents(cell_id,facility_id,document_id,doc_code,locale,source_type,source_id,copy_no,template_id,official,period_from,period_until,snapshot,body_html,content_digest,generated_by) "+
   "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb,?,?,?)",a.cell(),a.facility(),id,docCode,dbLocale,sourceType,sourceId,copy,t.get("template_id"),official,from,until,core.encode(snapshot),html,digest,a.actor());
  core.event(c,"PRINT_DOCUMENT",id,"GENERATED",null,null,null,Map.of("docCode",docCode,"copyNo",copy,"official",official,"digest",digest));
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("documentId",id.toString());out.put("docCode",docCode);out.put("locale",locale);out.put("copyNo",copy);out.put("duplicate",copy>1);out.put("official",official);out.put("paper",paper);
  out.put("contentDigest",digest);out.put("verificationCode",vcode);out.put("pages",PrintRender.approxPages(docCode,snapshot));if(bi)out.put("bilingual",true);
  out.put("html",html);
  return out;
 }

 /**
  * The paper of a pharmacy counter sale names the customer, or says "Counter sale / Vente au comptoir", and never a patient (V1900): the snapshot carries the
  * sale and the customer in place of the patient reference.
  */
 private void customer(OperationWorkflow.Actor a,Map<String,Object> snapshot){
  UUID ref=snapshot.get("patientRef")==null?null:uuidOrNull(String.valueOf(snapshot.get("patientRef")));
  if(ref==null)return;
  List<Map<String,Object>> sale=core.jdbc.queryForList("SELECT customer_name,customer_phone FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND patient_ref=? AND account_kind='COUNTER_SALE'",a.cell(),a.facility(),ref);
  if(sale.isEmpty())return;
  snapshot.remove("patientRef");snapshot.put("accountKind",CounterSaleService.KIND);snapshot.put("saleId",ref.toString());
  Object name=sale.getFirst().get("customer_name"),phone=sale.getFirst().get("customer_phone");
  snapshot.put("customerName",name==null?CounterSaleService.NO_NAME:name);if(phone!=null)snapshot.put("customerPhone",phone);
 }

 /** Documents drawn on the 80 mm receipt roll and on A5; a hospital changes either list in its M19 settings. Everything else is A4. */
 private static final Set<String> RECEIPT_PAPER=Set.of("P11","DOC_M19_05","DOC_M19_10"),A5_PAPER=Set.of("DOC_M19_06","DOC_M19_08","DOC_M19_15","DOC_M19_21","DOC_M19_22","DOC_M20_01");
 private String paperOf(OperationWorkflow.Actor a,String docCode){
  if(PrintRender.WIDE.contains(docCode))return "A4 landscape";
  String key=docCode.replace('-','_');
  return paperSetting(a,"print_receipt_paper_documents",RECEIPT_PAPER).contains(key)?"80mm":paperSetting(a,"print_a5_documents",A5_PAPER).contains(key)?"A5":"A4";
 }
 /** The setting's list, or the drawn one on an installation whose settings catalogue does not hold the key (refused before any query). */
 private Set<String> paperSetting(OperationWorkflow.Actor a,String key,Set<String> drawn){
  try{return FacilitySettingValues.codes(core.jdbc,a.cell(),a.facility(),"M19",key);}
  catch(WorkflowViolation notInCatalogue){return drawn;}
 }
 /** Snapshot fields that hold a person's sign-in identity, and those that hold a cashier shift. */
 private static final Set<String> STAFF_FIELDS=Set.of("cashierRef","closedByRef","requestedByRef","decidedByRef","settledByRef","movedByRef","createdBy","approvedBy","paidBy","cashier_id","printedByRef"),
  SHIFT_FIELDS=Set.of("shiftRef","shiftId","shift_id");
 /** The names of the staff and the drawn shift number (SH-0011) in place of internal identifiers. What is not known stays as it was. */
 @SuppressWarnings("unchecked") private void named(OperationWorkflow.Actor a,Map<String,Object> d,Map<UUID,String> shifts){
  for(Map.Entry<String,Object> e:d.entrySet()){
   if(e.getValue() instanceof List<?> rows){for(Object row:rows)if(row instanceof Map<?,?> m)named(a,(Map<String,Object>)m,shifts);continue;}
   boolean staff=STAFF_FIELDS.contains(e.getKey());
   if(!staff&&!SHIFT_FIELDS.contains(e.getKey()))continue;
   UUID id=e.getValue()==null?null:uuidOrNull(String.valueOf(e.getValue()));
   if(id==null)continue;
   if(!staff&&shifts.isEmpty())shifts.putAll(shiftNumbers(a));
   String shown=(staff?StaffNames.known():shifts).get(id);
   if(shown!=null)e.setValue(shown);
  }
 }
 /** The numbers the cashier screens show (CashierService.shifts): a shift's place in the hospital's own sequence. Read once for a paper that names a shift. */
 private Map<UUID,String> shiftNumbers(OperationWorkflow.Actor a){
  Map<UUID,String> out=new HashMap<>();
  core.jdbc.query("SELECT shift_id,row_number() OVER(ORDER BY opened_at,shift_id)::text AS n FROM medicuria_operations.m19_shifts WHERE cell_id=? AND facility_id=?",
   (org.springframework.jdbc.core.RowCallbackHandler)r->{String n=r.getString("n");out.put(r.getObject("shift_id",UUID.class),"SH-"+"0".repeat(Math.max(0,4-n.length()))+n);},a.cell(),a.facility());
  return out;
 }
 /** The snapshot as it reads on paper: the patient's name with the hospital patient number, staff names, shift numbers, and every time in the hospital's own zone. The stored snapshot is unchanged. */
 private Map<String,Object> printed(OperationWorkflow.Actor a,Map<String,Object> snapshot,ZoneId zone){
  Map<String,Object> d=PrintRender.localTimes(snapshot,zone);
  if(d.get("patientRef")!=null){
   String ref=String.valueOf(d.get("patientRef")),name=patientName(a,ref);
   if(name!=null){String number=patientNumber(a,ref);d.put("patientRef",number==null?name:name+" · "+number);}
  }
  // Who prints is named in the footer of every paper. It is not part of the stored snapshot: the document row keeps generated_by.
  d.put("printedByRef",a.actor().toString());
  named(a,d,new HashMap<>());
  return d;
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
   put("invoicesIssued","Invoices issued","Factures émises");put("notReceived","Not received","Non reçu");put("shifts","Shifts","Postes de caisse");put("netByCurrency","Net collected","Net encaissé");put("truncated","List truncated","Liste tronquée");
   put("notOfficial","NOT OFFICIAL - receipt template not approved","NON OFFICIEL - modèle de reçu non approuvé");
   put("duplicate","DUPLICATE","DUPLICATA");put("issuer","Issuer","Émetteur");put("taxId","Tax identifier","Identifiant fiscal");put("series","Series","Série");
   put("invoiceNo","Invoice number","Numéro de facture");put("receiptNo","Receipt number","Numéro de reçu");put("issuedAt","Issued","Émise");put("status","Status","Statut");
   put("patient","Patient reference","Référence patient");put("customer","Customer","Client");put("encounter","Encounter reference","Référence de la rencontre");
   put("charges","Charges","Prestations");put("desc","Description","Désignation");put("qty","Quantity","Quantité");put("unit","Unit price","Prix unitaire");
   put("discount","Discount","Remise");put("taxCode","Tax code","Code de taxe");put("taxRate","Tax rate (bp)","Taux de taxe (pb)");put("net","Net","Net");put("tax","Tax","Taxe");
   put("subtotal","Subtotal","Sous-total");put("total","Total","Total");put("paid","Paid","Payé");put("payerAllocated","Allocated to payer","Imputé au payeur");
   put("payerSettled","Settled by payer","Réglé par le payeur");put("refunded","Refunded","Remboursé");put("due","Amount due","Montant dû");put("payments","Payments","Paiements");
   put("transaction","Transaction","Transaction");put("tender","Payment method","Mode de paiement");put("amount","Amount","Montant");put("received","Received","Reçu");
   put("change","Change","Monnaie rendue");put("balanceAfter","Balance after payment","Solde après paiement");put("reference","Reference","Référence");
   put("accountability","Accountability","Responsabilité");put("cashier","Cashier","Caissier");put("shift","Till / shift","Caisse / poste");put("journal","Ledger journal","Journal comptable");
   put("refunds","Refunds","Remboursements");put("period","Period","Période");put("invoices","Invoices","Factures");put("invoiced","Invoiced","Facturé");
   // V509 documents
   put("DOC-M19-10","Deposit receipt","Reçu de dépôt");put("DOC-M19-11","Interim bill","Facture provisoire");
   put("DOC-M19-12","Discharge receipt","Reçu de sortie");put("DOC-M19-13","Ledger trial balance","Balance générale des comptes");put("DOC-M19-14","Expense voucher","Pièce de dépense");
   put("DOC-M19-15","Exit pass","Bon de sortie (quitus)");put("DOC-M19-16","Proforma estimate","Facture proforma (devis)");put("DOC-M19-17","Instalment plan","Échéancier de paiement");
   put("DOC-M19-18","Exemption certificate","Attestation d'exonération / cas social");put("DOC-M19-19","Denomination count sheet","Billetage (comptage des espèces)");put("DOC-M19-20","Cash book","Brouillard de caisse");
   put("DOC-M19-21","Bank or mobile money deposit slip","Bordereau de versement");put("DOC-M19-22","Petty cash voucher","Bon de petite caisse");put("DOC-M19-23","Aged balance","Balance âgée");
   put("DOC-M19-24","Bank reconciliation statement","État de rapprochement");put("DOC-M19-25","Insurer batch statement","Bordereau récapitulatif assureur");put("DOC-M19-26","Accounting journal","Journal comptable");
   put("DOC-M19-27","General ledger","Grand livre");put("DOC-M19-28","Balance sheet","Bilan");put("DOC-M19-29","Income statement","Compte de résultat");
   put("DOC-M19-30","Price list","Tarif des prestations");put("DOC-M20-01","Eligibility slip","Fiche de vérification des droits");put("DOC-M20-02","Prior authorization request","Demande de prise en charge");
   put("DOC-M20-03","Claim form","Feuille de soins / demande de remboursement");put("DOC-M20-07","Insurer remittance","Avis de règlement assureur");
   put("payer","Insurer","Assureur");put("claim","Claim","Demande");put("validUntil","Valid until","Valide jusqu'au");put("limit","Limit","Plafond");put("book","Books balance","Solde des livres");put("statement","Statement balance","Solde du relevé");put("difference","Difference","Écart");put("fromAccount","From account","Compte source");put("toAccount","To account","Compte destination");put("journalId","Journal entry","Écriture comptable");put("tarifs","Tariffs","Tarifs");put("asOf","As at","Au");put("days","Days","Jours");
   put("noteCoin","Note / coin","Billet / pièce");put("totalCounted","Total counted","Total compté");put("amountDeposited","Amount deposited","Montant versé");put("credited","Credited","Avoirs");
   put("notFinal","INTERIM SUMMARY - NOT A FINAL INVOICE","RÉCAPITULATIF PROVISOIRE - CE N'EST PAS UNE FACTURE DÉFINITIVE");
   put("nonCashNotInDrawer","Mobile money and card, not in the drawer","Mobile money et carte, hors caisse");put("depositsGivenBack","Deposits given back","Dépôts rendus");put("billsPaidCash","Bills paid in cash","Factures payées en espèces");put("cashMoved","Cash moved out of the drawer","Espèces sorties de la caisse");
   put("deposits","Deposits","Dépôts");put("applied","Applied","Imputé");put("depositsHeld","Deposits held","Dépôts détenus");put("unbilled","Not yet invoiced","Non encore facturé");
   put("billedDue","Due on issued invoices","Dû sur les factures émises");put("outstanding","Outstanding","Encours");put("netPayable","Net payable","Net à payer");
   put("note","Note","Note");put("clearance","Payment clearance","Statut de règlement");put("ward","Ward","Service");put("admittedAt","Admitted","Admis");put("releasedAt","Discharged","Sorti");
   put("obligation","Total charged","Total facturé");put("insured","Covered by payer","Pris en charge par le payeur");
   put("payee","Payee","Bénéficiaire");put("expenseAccount","Expense account","Compte de charge");put("accounts","Accounts","Comptes");put("accountCode","Account code","Code du compte");
   put("accountType","Account type","Type de compte");put("debit","Debit","Débit");put("credit","Credit","Crédit");put("balanced","Balanced","Équilibrée");put("unbalanced","NOT BALANCED","NON ÉQUILIBRÉE");
   put("statementDue","Due on listed invoices","Dû sur les factures listées");put("notInvoiced","Not yet invoiced","Pas encore facturé");put("statementTotal","Total owed","Total dû");
   put("wholeAccount","From the start of the account until today","Du début du compte à ce jour");put("periodStart","start of the account","début du compte");put("periodToday","today","ce jour");put("booksStart","first entry","première écriture");
   put("st.CALCULATED","Not yet invoiced","Pas encore facturé");put("st.POSTED","Not yet invoiced","Pas encore facturé");put("st.DRAFT","On a draft invoice, not issued yet","Sur une facture en brouillon, pas encore émise");
   put("st.INVOICED","Invoiced","Facturé");put("st.REVERSED","Cancelled","Annulé");put("st.ISSUED","Issued","Émise");put("st.SETTLED","Paid","Payée");
   put("date","Date","Date");put("confirmed","Confirmed","Confirmé");put("disputeOpen","Dispute open","Litige ouvert");
    // Universal letterhead and footer (drawn 0-letterhead.html). The confidentiality lines are the drawn wording.
    put("authorisation","Licence","Autorisation");put("telephone","Telephone","Téléphone");put("email","Email","E-mail");
    put("confidential","Confidential: protected medical information.","Confidentiel : informations médicales protégées.");
    put("scanVerify","Scan to verify","Scannez pour vérifier");put("verificationCode","Verification code","Code de vérification");
    put("documentNo","Document number","Numéro du document");put("copyNo","Copy","Exemplaire");
    put("preparedBy","Prepared by","Établi par");put("signatureStamp","Signature and stamp","Signature et cachet");
    put("nameSignDate","Name, signature, date","Nom, signature, date");put("printedBy","Printed by","Imprimé par");put("nameUnknown","name not available","nom non disponible");put("page","Page","Page");
  }
  private static void put(String k,String en,String fr){L.put(k,new String[]{en,fr});}
  static String esc(Object o){
   if(o==null)return "";
   String s=String.valueOf(o);StringBuilder b=new StringBuilder(s.length()+8);
   for(char ch:s.toCharArray()){switch(ch){case '&'->b.append("&amp;");case '<'->b.append("&lt;");case '>'->b.append("&gt;");case '"'->b.append("&quot;");case '\''->b.append("&#39;");default->b.append(ch);}}
   return b.toString();
  }
  /** An amount as the screens write it: thousands grouped by a narrow no-break space ("150 000 FCFA"), never the bare "150000". */
  static String money(Object minor,int digits,String cur){
   if(minor==null)return "";
   String plain=new BigDecimal(java.math.BigInteger.valueOf(((Number)minor).longValue()),digits).toPlainString();
   int dot=plain.indexOf('.');String whole=dot<0?plain:plain.substring(0,dot);
   return whole.replaceAll("(?<=\\d)(?=(\\d{3})+$)","\u202f")+(dot<0?"":plain.substring(dot))+" "+cur;
  }
  /** The days a paper of the books covers; an open side is said in words, never as "null". */
  private static void booksPeriod(StringBuilder h,java.util.function.Function<String,String> l,Map<String,Object> s){
   h.append("<p><span>").append(l.apply("period")).append("</span>: <span>").append(s.get("periodFrom")==null?l.apply("booksStart"):esc(s.get("periodFrom")))
    .append(" / ").append(s.get("periodUntil")==null?l.apply("periodToday"):esc(s.get("periodUntil"))).append("</span></p>");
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
  /** The drawn letterhead values of one copy; null means "not set", and an unset value is not printed. */
   record Letterhead(String name,String altName,String address,String phone,String email,String taxId,String authorisation,String series,String emblem){
    static Letterhead fromTemplate(Map<String,Object> t){
     return new Letterhead(txt(t.get("issuer_name")),null,txt(t.get("issuer_address")),null,null,txt(t.get("issuer_tax_id")),null,txt(t.get("series_label")),null);
    }
   }
   /** The document number and printed verification code of a stored copy (see printedCode). Absent on a bare render. */
   record Verification(String documentId,String code){}
   /** Wide ledger and statement documents print A4 landscape (@page below); every other copy prints A4 portrait. */
   static final Set<String> WIDE=Set.of("DOC-M19-07","DOC-M19-13","DOC-M19-20","DOC-M19-23","DOC-M19-24","DOC-M19-25","DOC-M19-26","DOC-M19-27","DOC-M19-28","DOC-M19-29","DOC-M19-30");
   private static final String[] ROW_KEYS={"lines","charges","invoices","payments","refunds","deposits","accounts","paymentsByTender","nonCashByTender","depositsByTender","depositRefunds","shifts","allocations","rows","totalsByCurrency","invoicesIssued","netByCurrency"};
   /** Approximate printed pages from the snapshot's table rows (25 a portrait page, 18 a landscape page); always at least 1. The @page counters print the true numbers. */
   static int approxPages(String code,Map<String,Object> s){
    int rows=0;for(String k:ROW_KEYS)rows+=rows(s.get(k)).size();
    int per=WIDE.contains(code)?18:25;
    return Math.max(1,(rows+per-1)/per);
   }
   /** One drawn contact line (pin, telephone or envelope icon, then the value); nothing is drawn for an unset value. */
   private static void contact(StringBuilder h,String kind,String value){
    if(value==null)return;
    String svg=switch(kind){
     case "tel"->"<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2\"/></svg>";
     case "mail"->"<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\"/><path d=\"m3 7 9 6 9-6\"/></svg>";
     default->"<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z\"/><circle cx=\"12\" cy=\"10\" r=\"2.5\"/></svg>";};
    h.append("<span>").append(svg).append(esc(value)).append("</span>");
   }
   /** One language's legal notice and footer text from its template, when the template carries them. */
   private static void footerSection(StringBuilder h,Map<String,Object> t,String lang){
    if(t==null||t.get("template_id")==null&&t.get("footer_text")==null&&t.get("legal_notice_text")==null)return;
    if(t.get("legal_notice_text")!=null)h.append("<p lang=\"").append(lang).append("\">").append(esc(t.get("legal_notice_text"))).append("</p>");
    if(t.get("footer_text")!=null)h.append("<p lang=\"").append(lang).append("\">").append(esc(t.get("footer_text"))).append("</p>");
   }
   static String html(String code,String loc,Map<String,Object> t,Map<String,Object> s,int copy,int dg,String cur){return html(code,loc,t,s,copy,dg,cur,Map.of());}
  static String html(String code,String loc,Map<String,Object> t,Map<String,Object> s,int copy,int dg,String cur,Map<String,String> names){
    return html(code,loc,t,s,copy,dg,cur,names,Letterhead.fromTemplate(t),null,Map.of(),"bi".equals(loc),new Options(WIDE.contains(code)?"A4 landscape":"A4",ZoneOffset.UTC,""));
   }
  /** How one copy is printed: its paper, the hospital's time zone and the address of its web app (empty when not configured). */
  record Options(String paper,ZoneId zone,String origin){}
  /** The number a person reads on the paper: a receipt's own number on receipts, the invoice, credit note or voucher number elsewhere; null when there is none. */
  static String numberOf(String code,Map<String,Object> s){
   String[] keys=List.of("P11","DOC-M19-05","DOC-M19-10").contains(code)?new String[]{"receiptNumber","invoiceNumber"}:new String[]{"creditNoteNumber","voucherNumber","invoiceNumber","receiptNumber"};
   for(String k:keys)if(s.get(k)!=null)return String.valueOf(s.get(k));
   return null;
  }
  /** A number as staff type it in Check a document: RC- for a receipt, DEP- for a deposit, so the two number series are never mixed up. */
  static String numbered(String prefix,Object number){return number==null?null:prefix+"-"+number;}
  /** The same number for the head of the paper: receipts and deposits with their prefix, the others as they are. */
  static String headNumber(String code,Map<String,Object> s){
   String n=numberOf(code,s);
   return n==null||s.get("receiptNumber")==null?n:"DOC-M19-10".equals(code)?numbered("DEP",n):List.of("P11","DOC-M19-05").contains(code)?numbered("RC",n):n;
  }
  private static final Pattern SQL_TIME=Pattern.compile("\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,9})?([+-]\\d{2}(?::\\d{2})?)?");
  private static final DateTimeFormatter STAMP=DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");
  /** A copy of the snapshot whose times are written in the hospital's zone; anything that is not a full date and time stays as it is. */
  static Map<String,Object> localTimes(Map<String,Object> s,ZoneId zone){
   Map<String,Object> out=new LinkedHashMap<>();
   for(Map.Entry<String,Object> e:s.entrySet()){
    if(!(e.getValue() instanceof List<?> l)){out.put(e.getKey(),localTime(e.getValue(),zone));continue;}
    List<Object> rows=new ArrayList<>();
    for(Object o:l){
     if(!(o instanceof Map<?,?> m)){rows.add(o);continue;}
     Map<String,Object> row=new LinkedHashMap<>();
     m.forEach((k,v)->row.put(String.valueOf(k),localTime(v,zone)));
     rows.add(row);
    }
    out.put(e.getKey(),rows);
   }
   return out;
  }
  private static Object localTime(Object v,ZoneId zone){
   Instant at=null;
   try{
    if(v instanceof Timestamp t)at=t.toInstant();
    else if(v instanceof String x&&x.length()>=17&&x.charAt(10)=='T'&&x.endsWith("Z"))at=Instant.parse(x);
    else if(v instanceof String x){
     Matcher m=SQL_TIME.matcher(x);
     // Without an offset it is a java.sql.Timestamp written in this process's own zone, so it is read back the same way.
     if(m.matches())at=m.group(1)==null?Timestamp.valueOf(x).toInstant():OffsetDateTime.parse(x.replace(' ','T')+(m.group(1).length()==3?":00":"")).toInstant();
    }
   }catch(DateTimeParseException|IllegalArgumentException notATime){return v;}
   return at==null?v:STAMP.format(at.atZone(zone));
  }
  /** Signature lines as drawn for each document, {French, English}; a document without its own lines keeps the two general ones. */
  private static final Map<String,String[][]> SIGNS=Map.ofEntries(
   sign("P11","Caissier|Cashier"),sign("DOC-M19-05","Caissier|Cashier","Patient|Patient"),sign("DOC-M19-10","Caissier|Cashier","Déposant|Depositor"),
   sign("P10","Service facturation|Billing office","Patient|Patient"),sign("DOC-M19-06","Demandeur|Requester","Approbateur|Approver","Bénéficiaire|Payee"),
   sign("DOC-M19-08","Demandeur|Requester","Approbateur|Approver","Caissier|Cashier","Bénéficiaire + CNI n°|Payee + ID card no."),
   sign("DOC-M19-07","Service facturation|Billing office"),sign("DOC-M19-11","Service facturation|Billing office","Famille du patient|Patient's family"),
   sign("DOC-M19-12","Caisse|Cash office","Infirmier(ère) du service|Ward nurse","Patient|Patient"),sign("DOC-M19-15","Caisse|Cash office","Agent de sécurité|Security officer"),
   sign("DOC-M19-04","Service demandeur|Requesting service","Facturation|Billing"),sign("DOC-M19-16","Service facturation|Billing office","Bon pour accord, patient|Agreed, patient"),
   sign("DOC-M19-17","Patient ou garant|Patient or guarantor","Approbateur|Approver"),sign("DOC-M19-18","Assistant social|Social worker","Directeur|Director"),
   sign("DOC-M19-03","Caissier|Cashier","Contrôleur (autre personne)|Closer (another person)"),sign("DOC-M19-19","Caissier|Cashier","Témoin|Witness"),
   sign("DOC-M19-09","Caissier|Cashier","Comptable|Accountant"),sign("DOC-M19-20","Caissier|Cashier","Comptable|Accountant"),sign("DOC-M19-21","Déposant|Depositor","Banque|Bank"),
   sign("DOC-M19-22","Demandeur|Requester","Approbateur|Approver","Bénéficiaire|Payee"),
   sign("DOC-M19-14","Établi par|Prepared by","Approuvé par|Approved by","Payé par|Paid by","Bénéficiaire|Payee"),
   sign("DOC-M19-13","Comptable|Accountant","Directeur financier|Finance director"),sign("DOC-M19-26","Comptable|Accountant"),sign("DOC-M19-27","Comptable|Accountant"),
   sign("DOC-M19-28","Comptable|Accountant","Directeur|Director"),sign("DOC-M19-29","Comptable|Accountant","Directeur|Director"),sign("DOC-M19-23","Service facturation|Billing office"),
   sign("DOC-M19-24","Comptable|Accountant","Directeur|Director"),sign("DOC-M19-30","Direction|Management"),
   sign("DOC-M20-03","Médecin traitant|Treating doctor","Assuré|Insured person","Hôpital|Hospital"),
   sign("DOC-M20-02","Médecin|Doctor","Hôpital|Hospital","Assureur : accord / refus|Insurer: approval / refusal"),sign("DOC-M20-01","Agent|Agent"),
   sign("DOC-M19-25","Hôpital|Hospital","Reçu par l'assureur|Received by the insurer"),sign("DOC-M20-07","Comptable|Accountant"));
  private static Map.Entry<String,String[][]> sign(String code,String... lines){
   String[][] out=new String[lines.length][];
   for(int i=0;i<lines.length;i++)out[i]=lines[i].split("\\|");
   return Map.entry(code,out);
  }
  /** The figure each document writes out in words, as drawn. */
  private static final Map<String,String> IN_WORDS=Map.ofEntries(Map.entry("P10","totalMinor"),Map.entry("P11","amountMinor"),Map.entry("DOC-M19-05","amountMinor"),Map.entry("DOC-M19-06","amountMinor"),
   Map.entry("DOC-M19-07","statementTotalMinor"),Map.entry("DOC-M19-08","amountMinor"),Map.entry("DOC-M19-10","amountMinor"),Map.entry("DOC-M19-11","netPayableMinor"),Map.entry("DOC-M19-14","totalMinor"),
   Map.entry("DOC-M19-17","outstandingDebtMinor"),Map.entry("DOC-M19-18","amountMinor"),Map.entry("DOC-M19-21","depositMinor"),Map.entry("DOC-M20-03","amountMinor"));
  private static final String[] UNITS={"zéro","un","deux","trois","quatre","cinq","six","sept","huit","neuf","dix","onze","douze","treize","quatorze","quinze","seize","dix-sept","dix-huit","dix-neuf"};
  private static final String[] TENS={"","","vingt","trente","quarante","cinquante","soixante"};
  /** A whole amount in French words, the same words as the receipt on screen (cx/words-fr-number.ts). */
  static String frenchWords(long n){
   if(n<0)n=-n;
   if(n>=1_000_000_000L){long m=n/1_000_000_000L,r=n%1_000_000_000L;return frenchWords(m)+" milliard"+(m>1?"s":"")+(r>0?" "+frenchWords(r):"");}
   if(n>=1_000_000L){long m=n/1_000_000L,r=n%1_000_000L;return hundreds((int)m,true)+" million"+(m>1?"s":"")+(r>0?" "+frenchWords(r):"");}
   if(n>=1000){int k=(int)(n/1000),r=(int)(n%1000);return (k>1?hundreds(k,false)+" ":"")+"mille"+(r>0?" "+hundreds(r,true):"");}
   return hundreds((int)n,true);
  }
  private static String hundreds(int n,boolean end){
   if(n<20)return UNITS[n];
   if(n<70){int r=n%10;return TENS[n/10]+(r==0?"":r==1?" et un":"-"+UNITS[r]);}
   if(n<80)return "soixante"+(n==71?" et onze":"-"+UNITS[n-60]);
   if(n<100)return "quatre-vingt"+(n==80?end?"s":"":"-"+UNITS[n-80]);
   int c=n/100,r=n%100;
   return (c>1?UNITS[c]+" ":"")+"cent"+(c>1&&r==0&&end?"s":"")+(r>0?" "+hundreds(r,end):"");
  }
   static String html(String code,String loc,Map<String,Object> t,Map<String,Object> s,int copy,int dg,String cur,Map<String,String> names,Letterhead lh,Verification v,Map<String,Object> otherT,boolean bi,Options o){
    String iso=cur==null?"":cur.trim();
    String primary=bi?("en".equals(txt(t.get("locale")))?"en":"fr"):loc;
    int i="fr".equals(primary)?1:0;
   cur=cur==null||cur.isEmpty()?cur:shown(names,cur);
   java.util.function.Function<String,String> l=k->esc(bi?(L.get(k)[0].equals(L.get(k)[1])?L.get(k)[0]:L.get(k)[1]+" · "+L.get(k)[0]):L.get(k)[i]);
   StringBuilder h=new StringBuilder();
   h.append("<!doctype html><html lang=\"").append(primary).append("\"><head><meta charset=\"utf-8\"><title>").append(l.apply(code)).append("</title><style>");
    h.append("body{font-family:Inter,Arial,sans-serif;color:#17202A;font-size:12px;line-height:1.5;margin:0}");
    h.append("table{border-collapse:collapse}th,td{border:1px solid #D9E0E7;padding:4px 6px;text-align:left}");
    h.append(".lh-head{display:flex;gap:18px;align-items:center}.lh-head img{width:92px;height:92px;flex:none;object-fit:contain}");
    h.append(".lh-nm{flex:1;min-width:0}.lh-name{margin:0;font-size:23px;line-height:1.3;font-weight:700;color:#073656;text-transform:uppercase}");
    h.append(".lh-alt{margin:0 0 4px;font-size:13px;font-weight:600;color:#073656}.lh-ids{margin:4px 0 0;font-size:11px;color:#52606D}");
    h.append(".lh-ct{font-style:normal;font-size:11px;display:flex;flex-direction:column;gap:3px;align-items:flex-end;text-align:right}");
    h.append(".lh-ct span{display:flex;gap:6px;align-items:center;flex-direction:row-reverse}");
    h.append(".lh-ct svg{width:13px;height:13px;flex:none;fill:none;stroke:#073656;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}");
    h.append(".lh-rule{height:3px;background:#073656;position:relative;margin:6px 0 5px}.lh-rule:after{content:\"\";position:absolute;left:0;right:0;top:4px;height:1px;background:#073656}");
    h.append(".lh-title{border:1px solid #073656;border-left:6px solid #073656;padding:8px 14px;margin:14px 0 10px}.lh-title h1{margin:0;font-size:21px;line-height:1.28;color:#073656}");
    h.append(".lh-mark{text-align:center;font-size:44px;font-weight:700;line-height:1.2;color:#B42318;opacity:.14;transform:rotate(-24deg);pointer-events:none}");
    h.append(".lh-signs{display:flex;gap:20px;margin:18px 0}.lh-signs div{flex:1;border:1px solid #D9E0E7;padding:8px 12px;height:92px;display:flex;flex-direction:column;justify-content:space-between;font-size:11px}");
    h.append(".lh-signs b{color:#073656}.lh-signs span{color:#52606D;border-top:1px solid #D9E0E7;padding-top:4px}");
    h.append(".lh-foot{border-top:1px solid #073656;padding-top:9px;display:flex;gap:12px;align-items:flex-start;font-size:11px;color:#52606D}");
    h.append(".lh-foot .lh-m{flex:1;min-width:0}.lh-foot b{color:#073656}.lh-pg{text-align:right;white-space:nowrap}.lh-pg b{font-size:12px}");
    h.append(".lh-band{display:flex;justify-content:space-between;gap:12px;background:#073656;color:#fff;font-size:11px;padding:5px 12px;margin-top:9px;-webkit-print-color-adjust:exact;print-color-adjust:exact}");
    h.append(".lh-qr{width:96px;height:96px;display:block}.lh-title p{margin:2px 0 0;font-weight:700}");
    if("80mm".equals(o.paper())){
     h.append("body{font-size:11px;max-width:72mm;margin:0 auto}.lh-head,.lh-foot,.lh-signs,.lh-band{flex-direction:column;align-items:stretch;gap:6px}.lh-head{align-items:center;text-align:center}");
     h.append(".lh-head img{width:48px;height:48px}.lh-name{font-size:15px}.lh-ct{align-items:center;text-align:center}.lh-title{padding:4px 8px;margin:8px 0}.lh-title h1{font-size:15px}.lh-mark{font-size:26px}.lh-signs div{height:56px;flex:none}.lh-pg{text-align:left}");
     h.append("table{width:100%;font-size:10px}th,td{padding:2px 3px;overflow-wrap:anywhere}p{overflow-wrap:anywhere}");
    }else if("A5".equals(o.paper()))h.append("body{font-size:11px}.lh-head img{width:64px;height:64px}.lh-name{font-size:17px}.lh-title h1{font-size:17px}");
    h.append(switch(o.paper()){case "A4 landscape"->"@page{size:A4 landscape;margin:12mm;";case "A5"->"@page{size:A5;margin:8mm;";case "80mm"->"@page{size:80mm 297mm;margin:4mm;";default->"@page{size:A4;margin:12mm;";});
    h.append("@bottom-right{content:\"Page \" counter(page) \" / \" counter(pages);font-family:Inter,sans-serif;font-size:11px;color:#073656}}");
    h.append("</style></head><body>");
   // a fixed element repeats on every printed page
   if(t.get("template_id")==null)h.append("<p data-not-official=\"true\" style=\"position:fixed;top:0;left:0;right:0;margin:0;padding:4px;border:2px solid #000;background:#fff;text-align:center;font-weight:bold\">").append(l.apply("notOfficial")).append("</p><div style=\"height:36px\"></div>");
   h.append("<article data-doc=\"").append(esc(code)).append("\" data-copy=\"").append(copy).append("\">");
   if(copy>1)h.append("<p><strong>").append(l.apply("duplicate")).append(" ").append(copy).append("</strong></p>");
   Letterhead lh1=lh==null?Letterhead.fromTemplate(t):lh;
    if(copy>1)h.append("<div class=\"lh-mark\" aria-hidden=\"true\">").append(esc(L.get("duplicate")[1])).append("<br>").append(esc(L.get("duplicate")[0])).append("</div>");
    h.append("<header class=\"lh-head\">");
    if(lh1.emblem()!=null)h.append("<img src=\"").append(esc(lh1.emblem())).append("\" width=\"92\" height=\"92\" alt=\"\">");
    h.append("<div class=\"lh-nm\">");
    h.append("<p class=\"lh-name\">").append(esc(lh1.name()!=null?lh1.name():L.get("notOfficial")[i])).append("</p>");
    if(lh1.altName()!=null)h.append("<p class=\"lh-alt\">").append(esc(lh1.altName())).append("</p>");
    String taxPart=lh1.taxId()==null?null:"NIU : "+lh1.taxId();
    String authPart=lh1.authorisation()==null?null:(bi?L.get("authorisation")[1]+" · "+L.get("authorisation")[0]:"fr".equals(primary)?L.get("authorisation")[1]:L.get("authorisation")[0])+" : "+lh1.authorisation();
    String ids=taxPart==null?authPart:(authPart==null?taxPart:taxPart+" "+authPart);
    if(ids!=null)h.append("<p class=\"lh-ids\">").append(esc(ids)).append("</p>");
    if(lh1.series()!=null)h.append("<p class=\"lh-ids\">").append(l.apply("series")).append(": ").append(esc(lh1.series())).append("</p>");
    h.append("</div><address class=\"lh-ct\">");
    contact(h,"pin",lh1.address());contact(h,"tel",lh1.phone());contact(h,"mail",lh1.email());
    h.append("</address></header><div class=\"lh-rule\" aria-hidden=\"true\"></div>");
    // The number to type under Check a document, next to the title as drawn.
    String number=headNumber(code,s);
    h.append("<div class=\"lh-title\"><h1>").append(l.apply(code)).append("</h1>").append(number==null?"":"<p>N° "+esc(number)+"</p>").append("</div>");
   // Issuer identity, tax identifier, address and series now print in the letterhead above.
   // (tax identifier prints in the letterhead ids line above)
   // (address prints in the letterhead contacts above)
   // (series prints in the letterhead above)
    // (the former issuer section ended here)
   switch(code){
    case "P10"->{
     kv(h,l,"invoiceNo",s.get("invoiceNumber"));kv(h,l,"issuedAt",s.get("issuedAt"));kv(h,l,"status",s.get("status"));
     who(h,l,s);kv(h,l,"encounter",s.get("encounterRef"));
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
      h.append("<p>").append(l.apply("receiptNo")).append(" ").append(esc(numbered("RC",p.get("receipt_number")))).append(" - ").append(esc(p.get("tender_code"))).append(" - ").append(esc(money(p.get("amount_minor"),dg,cur))).append("</p>");
     kv(h,l,"paid",money(s.get("paidMinor"),dg,cur));kv(h,l,"payerAllocated",money(s.get("payerAllocatedMinor"),dg,cur));kv(h,l,"payerSettled",money(s.get("payerSettledMinor"),dg,cur));
     kv(h,l,"refunded",money(s.get("refundedMinor"),dg,cur));kv(h,l,"due",money(s.get("patientDueMinor"),dg,cur));
     if(Boolean.TRUE.equals(s.get("disputeOpen")))h.append("<p>").append(l.apply("disputeOpen")).append("</p>");
     h.append("</section>");
    }
    case "P11"->{
     h.append("<section><h2>").append(l.apply("transaction")).append("</h2>");
     kv(h,l,"receiptNo",numbered("RC",s.get("receiptNumber")));kv(h,l,"invoiceNo",s.get("invoiceNumber"));who(h,l,s);kv(h,l,"confirmed",s.get("confirmedAt"));h.append("</section>");
     if(!rows(s.get("lines")).isEmpty()){
      h.append("<section><table><thead><tr>");
      for(String k:new String[]{"desc","qty","unit","amount"})h.append("<th>").append(l.apply(k)).append("</th>");
      h.append("</tr></thead><tbody>");
      for(Map<String,Object> r:rows(s.get("lines")))
       h.append("<tr><td>").append(esc(r.get("description"))).append("</td><td>").append(esc(r.get("quantity"))).append("</td><td>").append(esc(money(r.get("unit_price_minor"),dg,cur))).append("</td><td>").append(esc(money(r.get("net_minor"),dg,cur))).append("</td></tr>");
      h.append("</tbody></table></section>");
     }
     // One payment over several bills (V1860): each bill with its number, its own receipt, its lines, what it received and what it still owes.
     for(Map<String,Object> bill:rows(s.get("bills"))){
      h.append("<section><h2>").append(l.apply("invoiceNo")).append(" ").append(esc(bill.get("invoiceNumber"))).append("</h2><table><thead><tr>");
      for(String k:new String[]{"desc","qty","unit","amount"})h.append("<th>").append(l.apply(k)).append("</th>");
      h.append("</tr></thead><tbody>");
      for(Map<String,Object> r:rows(bill.get("billLines")))
       h.append("<tr><td>").append(esc(r.get("description"))).append("</td><td>").append(esc(r.get("quantity"))).append("</td><td>").append(esc(money(r.get("unit_price_minor"),dg,cur))).append("</td><td>").append(esc(money(r.get("net_minor"),dg,cur))).append("</td></tr>");
      h.append("</tbody></table>");
      kv(h,l,"receiptNo",numbered("RC",bill.get("receiptNumber")));kv(h,l,"amount",money(bill.get("amountMinor"),dg,cur));kv(h,l,"balanceAfter",money(bill.get("balanceAfterMinor"),dg,cur));
      h.append("</section>");
     }
     h.append("<section><h2>").append(l.apply("payments")).append("</h2>");
     kv(h,l,"amount",money(s.get("amountMinor"),dg,cur));kv(h,l,"tender",tenderShown(s));kv(h,l,"received",money(s.get("receivedMinor"),dg,cur));
     kv(h,l,"change",money(s.get("changeMinor"),dg,cur));kv(h,l,"balanceAfter",money(s.get("balanceAfterMinor"),dg,cur));kv(h,l,"reference",s.get("reference"));
     for(Map<String,Object> r:rows(s.get("refunds")))h.append("<p>").append("NOT_RECEIVED".equals(r.get("kind"))?l.apply("notReceived")+":":l.apply("refunds")+": "+esc(r.get("status"))).append(" ").append(esc(money(r.get("amount_minor"),dg,cur))).append("</p>");
     h.append("</section><section><h2>").append(l.apply("accountability")).append("</h2>");
     // The patient's copy names who took the money and at which till. The ledger entry (journal, debit, credit, account codes) is accounting: it stays in the
     // stored snapshot of this copy and is read in the ledger and in the cashier's reports, never printed for the patient.
     kv(h,l,"cashier",s.get("cashierRef"));kv(h,l,"shift",s.get("shiftRef"));
     h.append("</section>");
    }
    case "DOC-M19-19"->{
     // Dotted cells are written by hand while counting; no count per note is stored, so none is printed.
     kv(h,l,"shift",s.get("shiftId"));kv(h,l,"cashier",s.get("cashierRef"));kv(h,l,"openedAt",s.get("openedAt"));kv(h,l,"closedAt",s.get("closedAt"));
     h.append("<section><table><thead><tr>");
     for(String k:new String[]{"noteCoin","count","total"})h.append("<th>").append(l.apply(k)).append("</th>");
     h.append("</tr></thead><tbody>");
     if(s.get("denominations") instanceof List<?> notes)for(Object n:notes)h.append("<tr><td>").append(esc(money(n,dg,cur))).append("</td><td>……</td><td>……</td></tr>");
     h.append("<tr><th>").append(l.apply("totalCounted")).append("</th><td></td><td>").append(s.get("countedCashMinor")==null?"……":esc(money(s.get("countedCashMinor"),dg,cur))).append("</td></tr></tbody></table></section>");
    }
    case "DOC-M19-21"->{
     kv(h,l,"shift",s.get("shiftId"));kv(h,l,"cashier",s.get("cashierRef"));
     List<Map<String,Object>> moved=rows(s.get("bankDeposits"));
     if(moved.isEmpty()){kv(h,l,"fromAccount","……");kv(h,l,"toAccount","……");}
     for(Map<String,Object> r:moved){
      kv(h,l,"fromAccount",r.get("from_account_code")+" "+r.get("from_name"));kv(h,l,"toAccount",r.get("to_account_code")+" "+r.get("to_name"));
      kv(h,l,"reference",r.get("reference"));kv(h,l,"date",r.get("moved_at"));
      if(moved.size()>1)kv(h,l,"amount",money(r.get("amount_minor"),dg,cur));
     }
     kv(h,l,"amountDeposited",s.get("depositMinor")==null?"……":money(s.get("depositMinor"),dg,cur));
    }
    case "DOC-M19-03"->{
     kv(h,l,"shift",s.get("shiftId"));kv(h,l,"cashier",s.get("cashierRef"));kv(h,l,"closedBy",s.get("closedByRef"));kv(h,l,"openedAt",s.get("openedAt"));kv(h,l,"closedAt",s.get("closedAt"));
     h.append("<section><h2>").append(l.apply("DOC-M19-03")).append("</h2>");
     kv(h,l,"openingFloat",money(s.get("openingFloatMinor"),dg,cur));kv(h,l,"expectedCash",money(s.get("expectedCashMinor"),dg,cur));kv(h,l,"countedCash",money(s.get("countedCashMinor"),dg,cur));
     kv(h,l,"variance",money(s.get("varianceMinor"),dg,cur));kv(h,l,"varianceReason",s.get("varianceReason"));h.append("</section>");
     h.append("<section><h2>").append(l.apply("payments")).append("</h2><table><thead><tr><th>").append(l.apply("tender")).append("</th><th>").append(l.apply("count")).append("</th><th>").append(l.apply("amount")).append("</th></tr></thead><tbody>");
     for(Map<String,Object> r:rows(s.get("paymentsByTender")))h.append("<tr><td>").append(esc(r.get("tender_code"))).append("</td><td>").append(esc(r.get("n"))).append("</td><td>").append(esc(money(r.get("total_minor"),dg,cur))).append("</td></tr>");
     h.append("</tbody></table>");kv(h,l,"refunds",s.get("settledRefundCount")+" / "+money(s.get("settledRefundMinor"),dg,cur));
     // Printed only when there was some; a copy stored before these figures were kept has none.
     for(String[] m:new String[][]{{"deposits","depositsMinor"},{"depositsGivenBack","depositRefundsMinor"},{"billsPaidCash","billsPaidMinor"},{"cashMoved","cashMovedMinor"}})
      if(s.get(m[1]) instanceof Number n&&n.longValue()!=0)kv(h,l,m[0],money(n,dg,cur));
     h.append("</section>");
     // Its own part, outside the drawer: printed only when there was some; a copy stored before this was kept has none.
     if(!rows(s.get("nonCashByTender")).isEmpty()){
      h.append("<section><h2>").append(l.apply("nonCashNotInDrawer")).append("</h2><table><thead><tr><th>").append(l.apply("tender")).append("</th><th>").append(l.apply("count")).append("</th><th>").append(l.apply("amount")).append("</th></tr></thead><tbody>");
      for(Map<String,Object> r:rows(s.get("nonCashByTender")))h.append("<tr><td>").append(esc(r.get("tender_code"))).append("</td><td>").append(esc(r.get("n"))).append("</td><td>").append(esc(money(r.get("total_minor"),dg,cur))).append("</td></tr>");
      h.append("</tbody></table></section>");
     }
    }
    case "DOC-M19-04"->{
     kv(h,l,"account",s.get("accountId"));who(h,l,s);kv(h,l,"encounter",s.get("encounterRef"));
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
     who(h,l,s);kv(h,l,"encounter",s.get("encounterRef"));kv(h,l,"receiptNo",numbered("RC",s.get("receiptNumber")));kv(h,l,"invoiceNo",s.get("invoiceNumber"));
     kv(h,l,"amount",money(s.get("amountMinor"),dg,cur));kv(h,l,"tender",s.get("tenderCode"));kv(h,l,"balanceAfter",money(s.get("balanceAfterMinor"),dg,cur));
     kv(h,l,"reference",s.get("reference"));kv(h,l,"confirmed",s.get("confirmedAt"));kv(h,l,"cashier",s.get("cashierRef"));
    }
    case "DOC-M19-06","DOC-M19-08"->{
     who(h,l,s);kv(h,l,"encounter",s.get("encounterRef"));kv(h,l,"invoiceNo",s.get("invoiceNumber"));
     h.append("<section><h2>").append(l.apply("originalPayment")).append("</h2>");
     kv(h,l,"receiptNo",numbered("RC",s.get("receiptNumber")));kv(h,l,"tender",s.get("tenderCode"));kv(h,l,"tenderKind",s.get("tenderKind"));h.append("</section>");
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
     h.append("</tbody></table></section>");
     // Deposits and what was given back of them are lines of their own: they are money of the day like the payments.
     if(!rows(s.get("depositsByTender")).isEmpty()){
      h.append("<section><h2>").append(l.apply("deposits")).append("</h2><table><tbody>");
      for(Map<String,Object> r:rows(s.get("depositsByTender")))h.append("<tr><td>").append(esc(shown(names,r.get("currency")))).append("</td><td>").append(esc(r.get("tender_code"))).append("</td><td>").append(esc(r.get("n"))).append("</td><td>").append(esc(rowMoney(names,r,"total_minor"))).append("</td></tr>");
      h.append("</tbody></table></section>");
     }
     for(String[] back:new String[][]{{"refunds","refunds"},{"depositRefunds","depositsGivenBack"}}){
      if("depositRefunds".equals(back[0])&&rows(s.get(back[0])).isEmpty())continue;
      h.append("<section><h2>").append(l.apply(back[1])).append("</h2><table><tbody>");
      for(Map<String,Object> r:rows(s.get(back[0])))h.append("<tr><td>").append(esc(shown(names,r.get("currency")))).append("</td><td>").append(esc(r.get("n"))).append("</td><td>").append(esc(rowMoney(names,r,"total_minor"))).append("</td></tr>");
      h.append("</tbody></table></section>");
     }
     h.append("<section><h2>").append(l.apply("invoicesIssued")).append("</h2><table><tbody>");
     for(Map<String,Object> r:rows(s.get("invoicesIssued")))h.append("<tr><td>").append(esc(shown(names,r.get("currency")))).append("</td><td>").append(esc(r.get("n"))).append("</td><td>").append(esc(rowMoney(names,r,"total_minor"))).append("</td></tr>");
     h.append("</tbody></table></section><section><h2>").append(l.apply("netByCurrency")).append("</h2><table><thead><tr><th>Cur.</th><th>").append(l.apply("payments")).append("</th><th>").append(l.apply("deposits")).append("</th><th>").append(l.apply("refunds")).append("</th><th>").append(l.apply("total")).append("</th></tr></thead><tbody>");
     for(Map<String,Object> r:rows(s.get("netByCurrency")))
      h.append("<tr><td>").append(esc(shown(names,r.get("currency")))).append("</td><td>").append(esc(rowMoney(names,r,"paidMinor"))).append("</td><td>").append(esc(rowMoney(names,r,"depositsMinor"))).append("</td><td>").append(esc(rowMoney(names,r,"refundedMinor"))).append("</td><td>").append(esc(rowMoney(names,r,"netMinor"))).append("</td></tr>");
     h.append("</tbody></table></section><section><h2>").append(l.apply("shifts")).append("</h2><table><tbody>");
     for(Map<String,Object> r:rows(s.get("shifts")))
      h.append("<tr><td>").append(esc(shortRef(r.get("shift_id")))).append("</td><td>").append(person(l,r.get("cashier_id"))).append("</td><td>").append(esc(r.get("status"))).append("</td><td>").append(esc(rowMoney(names,r,"variance_minor"))).append("</td></tr>");
     h.append("</tbody></table>");
     if(Boolean.TRUE.equals(s.get("shiftsTruncated")))h.append("<p>").append(l.apply("truncated")).append("</p>");
     h.append("</section>");
    }
    case "DOC-M19-10"->{
     kv(h,l,"receiptNo",numbered("DEP",s.get("receiptNumber")));kv(h,l,"account",s.get("accountId"));who(h,l,s);kv(h,l,"encounter",s.get("encounterRef"));
     kv(h,l,"amount",money(s.get("amountMinor"),dg,cur));kv(h,l,"tender",s.get("tenderCode"));kv(h,l,"reference",s.get("reference"));kv(h,l,"note",s.get("note"));
     kv(h,l,"confirmed",s.get("confirmedAt"));
     h.append("<section><h2>").append(l.apply("accountability")).append("</h2>");
     kv(h,l,"cashier",s.get("cashierRef"));kv(h,l,"shift",s.get("shiftRef"));h.append("</section>");   // the patient's copy: no ledger entry, as on the payment receipt
    }
    case "DOC-M19-11","DOC-M19-12","DOC-M19-15","DOC-M19-16"->{
     if(Boolean.TRUE.equals(s.get("notFinal")))h.append("<p data-not-final=\"true\" style=\"border:2px solid #000;padding:4px;text-align:center;font-weight:bold\">").append(l.apply("notFinal")).append("</p>");
     kv(h,l,"account",s.get("accountId"));who(h,l,s);kv(h,l,"encounter",s.get("encounterRef"));
     kv(h,l,"ward",s.get("wardName"));kv(h,l,"admittedAt",s.get("admittedAt"));kv(h,l,"releasedAt",s.get("releasedAt"));
     h.append("<section><h2>").append(l.apply("charges")).append("</h2><table><thead><tr>");
     for(String k:new String[]{"desc","qty","unit","discount","net","tax","status"})h.append("<th>").append(l.apply(k)).append("</th>");
     h.append("</tr></thead><tbody>");
     for(Map<String,Object> r:rows(s.get("charges")))
      h.append("<tr><td>").append(esc(r.get("description"))).append("</td><td>").append(esc(r.get("quantity"))).append("</td><td>").append(esc(money(r.get("unit_price_minor"),dg,cur)))
       .append("</td><td>").append(esc(money(r.get("discount_minor"),dg,cur))).append("</td><td>").append(esc(money(r.get("net_minor"),dg,cur))).append("</td><td>").append(esc(money(r.get("tax_minor"),dg,cur)))
       .append("</td><td>").append(esc(r.get("status"))).append("</td></tr>");
     h.append("</tbody></table></section><section><h2>").append(l.apply("invoices")).append("</h2><table><tbody>");
     for(Map<String,Object> r:rows(s.get("invoices")))
      h.append("<tr><td>").append(esc(r.get("invoice_number"))).append("</td><td>").append(esc(r.get("status"))).append("</td><td>").append(esc(money(r.get("total_minor"),dg,cur))).append("</td></tr>");
     h.append("</tbody></table></section><section><h2>").append(l.apply("payments")).append("</h2><table><tbody>");
     for(Map<String,Object> r:rows(s.get("payments")))
      h.append("<tr><td>").append(esc(numbered("RC",r.get("receipt_number")))).append("</td><td>").append(esc(r.get("tender_code"))).append("</td><td>").append(esc(money(r.get("amount_minor"),dg,cur))).append("</td></tr>");
     h.append("</tbody></table></section><section><h2>").append(l.apply("deposits")).append("</h2><table><tbody>");
     for(Map<String,Object> r:rows(s.get("deposits")))
      h.append("<tr><td>").append(esc(numbered("DEP",r.get("receipt_number")))).append("</td><td>").append(esc(r.get("tender_code"))).append("</td><td>").append(esc(money(r.get("amount_minor"),dg,cur)))
       .append("</td><td>").append(l.apply("applied")).append(" ").append(esc(money(r.get("applied_minor"),dg,cur))).append("</td></tr>");
     h.append("</tbody></table></section><section><h2>").append(l.apply("refunds")).append("</h2><table><tbody>");
     for(Map<String,Object> r:rows(s.get("refunds")))
      h.append("<tr><td>").append(esc(r.get("invoice_number"))).append("</td><td>").append(esc(money(r.get("amount_minor"),dg,cur))).append("</td></tr>");
     h.append("</tbody></table></section><section>");
     kv(h,l,"invoiced",money(s.get("invoicedMinor"),dg,cur));kv(h,l,"paid",money(s.get("paidMinor"),dg,cur));kv(h,l,"refunded",money(s.get("refundedMinor"),dg,cur));
     kv(h,l,"unbilled",money(s.get("unbilledWipMinor"),dg,cur));kv(h,l,"billedDue",money(s.get("billedDueMinor"),dg,cur));kv(h,l,"outstanding",money(s.get("outstandingDebtMinor"),dg,cur));
     kv(h,l,"depositsHeld",money(s.get("depositsHeldMinor"),dg,cur));kv(h,l,"netPayable",money(s.get("netPayableMinor"),dg,cur));
     if(s.get("clearanceState")!=null){
      kv(h,l,"clearance",s.get("clearanceState"));kv(h,l,"obligation",money(s.get("obligationMinor"),dg,cur));kv(h,l,"insured",money(s.get("insuredMinor"),dg,cur));
     }
     h.append("</section>");
    }
    case "DOC-M19-13"->{
     booksPeriod(h,l,s);
     h.append("<section><h2>").append(l.apply("accounts")).append("</h2><table><thead><tr><th>Cur.</th>");
     for(String k:new String[]{"accountCode","desc","accountType","debit","credit"})h.append("<th>").append(l.apply(k)).append("</th>");
     h.append("</tr></thead><tbody>");
     for(Map<String,Object> r:rows(s.get("accounts")))
      h.append("<tr><td>").append(esc(shown(names,r.get("currency")))).append("</td><td>").append(esc(r.get("account_code"))).append("</td><td>").append(esc(r.get("name"))).append("</td><td>").append(esc(r.get("account_type")))
       .append("</td><td>").append(esc(rowMoney(names,r,"debit_minor"))).append("</td><td>").append(esc(rowMoney(names,r,"credit_minor"))).append("</td></tr>");
     h.append("</tbody></table></section><section><h2>").append(l.apply("total")).append("</h2><table><tbody>");
     for(Map<String,Object> r:rows(s.get("totalsByCurrency")))
      h.append("<tr><td>").append(esc(shown(names,r.get("currency")))).append("</td><td>").append(esc(rowMoney(names,r,"debitMinor"))).append("</td><td>").append(esc(rowMoney(names,r,"creditMinor")))
       .append("</td><td>").append(l.apply(Boolean.TRUE.equals(r.get("balanced"))?"balanced":"unbalanced")).append("</td></tr>");
     h.append("</tbody></table></section>");
    }
    case "DOC-M19-14"->{
     kv(h,l,"reference",s.get("voucherNumber"));kv(h,l,"status",s.get("status"));kv(h,l,"payee",s.get("vendorName"));kv(h,l,"desc",s.get("description"));
     kv(h,l,"expenseAccount",s.get("categoryCode"));kv(h,l,"amount",money(s.get("totalMinor"),dg,cur));
     h.append("<section><h2>").append(l.apply("accountability")).append("</h2>");
     kv(h,l,"requestedBy",s.get("createdBy"));kv(h,l,"date",s.get("createdAt"));kv(h,l,"decidedBy",s.get("approvedBy"));kv(h,l,"confirmed",s.get("approvedAt"));
     kv(h,l,"settledBy",s.get("paidBy"));kv(h,l,"issuedAt",s.get("paidAt"));h.append("</section>");
    }
      case "DOC-M19-17","DOC-M19-18","DOC-M20-01"->{
     who(h,l,s);kv(h,l,"encounter",s.get("encounterRef"));kv(h,l,"account",s.get("accountId"));
     kv(h,l,"status",s.get("status"));kv(h,l,"limit",money(s.get("limitMinor"),dg,cur));kv(h,l,"validUntil",s.get("validUntil"));
     kv(h,l,"reason",s.get("basisRef"));kv(h,l,"amount",money(s.get("amountMinor"),dg,cur));kv(h,l,"outstanding",money(s.get("outstandingDebtMinor"),dg,cur));
    }
    case "DOC-M19-22"->{
     kv(h,l,"reference",s.get("reference"));kv(h,l,"amount",money(s.get("amountMinor"),dg,cur));
     kv(h,l,"fromAccount",s.get("fromAccountCode"));kv(h,l,"toAccount",s.get("toAccountCode"));
     h.append("<section><h2>").append(l.apply("accountability")).append("</h2>");
     kv(h,l,"cashier",s.get("movedByRef"));kv(h,l,"date",s.get("movedAt"));kv(h,l,"journal",s.get("journalId"));h.append("</section>");
    }
    case "DOC-M19-24"->{
     kv(h,l,"reference",s.get("reference"));kv(h,l,"account",s.get("accountCode"));kv(h,l,"status",s.get("status"));kv(h,l,"date",s.get("periodEnd"));
     kv(h,l,"book",money(s.get("bookBalanceMinor"),dg,cur));kv(h,l,"statement",money(s.get("statementEndingMinor"),dg,cur));kv(h,l,"difference",money(s.get("differenceMinor"),dg,cur));
     kv(h,l,"note",s.get("closeNote"));
    }
    case "DOC-M19-20","DOC-M19-26"->{
     booksPeriod(h,l,s);kv(h,l,"asOf",s.get("asOf"));
     h.append("<section><h2>").append(l.apply("accounts")).append("</h2><table><thead><tr><th>").append(l.apply("date")).append("</th><th>Cur.</th><th>").append(l.apply("journal")).append("</th><th>").append(l.apply("accountCode")).append("</th><th>").append(l.apply("debit")).append("</th><th>").append(l.apply("credit")).append("</th></tr></thead><tbody>");
     for(Map<String,Object> r:rows(s.get("accounts")))
      h.append("<tr><td>").append(esc(r.get("posted_at"))).append("</td><td>").append(esc(shown(names,r.get("currency")))).append("</td><td>").append(esc(r.get("kind"))).append("</td><td>").append(esc(r.get("account_code"))).append("</td><td>").append(esc(rowMoney(names,r,"debit_minor"))).append("</td><td>").append(esc(rowMoney(names,r,"credit_minor"))).append("</td></tr>");
     h.append("</tbody></table>");
     if(Boolean.TRUE.equals(s.get("journalTruncated")))h.append("<p>").append(l.apply("truncated")).append("</p>");
     h.append("</section>");
    }
    case "DOC-M19-23"->{
     kv(h,l,"asOf",s.get("asOf"));
     h.append("<section><h2>").append(l.apply("accounts")).append("</h2><table><thead><tr><th>").append(l.apply("invoiceNo")).append("</th><th>").append(l.apply("patient")).append("</th><th>Cur.</th><th>").append(l.apply("days")).append("</th><th>").append(l.apply("due")).append("</th><th>").append(l.apply("payerAllocated")).append("</th></tr></thead><tbody>");
     for(Map<String,Object> r:rows(s.get("rows")))
      h.append("<tr><td>").append(esc(r.get("invoice_number"))).append("</td><td>").append(esc(r.get("patient_ref"))).append("</td><td>").append(esc(shown(names,r.get("currency")))).append("</td><td>").append(esc(r.get("days"))).append("</td><td>").append(esc(rowMoney(names,r,"patient_due_minor"))).append("</td><td>").append(esc(rowMoney(names,r,"insurer_due_minor"))).append("</td></tr>");
     h.append("</tbody></table>");
     for(Map<String,Object> r:rows(s.get("totalsByCurrency")))
      h.append("<p><span>").append(esc(shown(names,r.get("currency")))).append("</span>: <span>").append(esc(rowMoney(names,r,"patientDueMinor"))).append(" / ").append(esc(rowMoney(names,r,"insurerDueMinor"))).append("</span></p>");
     h.append("</section>");
    }
    case "DOC-M19-25","DOC-M20-07"->{
     kv(h,l,"payer",s.get("payerRef"));kv(h,l,"amount",money(s.get("amountMinor"),dg,cur));
     h.append("<section><h2>").append(l.apply("accounts")).append("</h2><table><thead><tr><th>").append(l.apply("invoiceNo")).append("</th><th>").append(l.apply("claim")).append("</th><th>").append(l.apply("patient")).append("</th><th>").append(l.apply("amount")).append("</th><th>").append(l.apply("status")).append("</th></tr></thead><tbody>");
     for(Map<String,Object> r:rows(s.get("allocations")))
      h.append("<tr><td>").append(esc(r.get("invoice_number"))).append("</td><td>").append(esc(r.get("claim_ref"))).append("</td><td>").append(esc(r.get("patient_ref"))).append("</td><td>").append(esc(money(r.get("amount_minor"),dg,cur))).append("</td><td>").append(esc(r.get("status"))).append("</td></tr>");
     h.append("</tbody></table></section>");
    }
    case "DOC-M19-27","DOC-M19-28","DOC-M19-29"->{
     booksPeriod(h,l,s);
     // Official SYSCOHADA lines (line reference, French and English wording, amount), then the account detail.
     if(s.get("syscohada") instanceof Map<?,?> sy){
      for(String side:new String[]{"left","right"}){
       h.append("<section><h2>").append("DOC-M19-28".equals(code)?("left".equals(side)?"Actif · Assets":"Passif · Equity and debts"):("left".equals(side)?"Produits · Income":"Charges · Charges")).append("</h2><table><thead><tr><th>Réf.</th><th>")
        .append(l.apply("desc")).append("</th><th>").append(l.apply("amount")).append("</th></tr></thead><tbody>");
       for(Map<String,Object> r:rows(sy.get(side)))
        h.append("<tr><td>").append(esc(r.get("ref"))).append("</td><td>").append(esc(r.get("labelFr"))).append(" · ").append(esc(r.get("labelEn"))).append("</td><td>").append(esc(money(r.get("amountMinor"),dg,cur))).append("</td></tr>");
       h.append("</tbody></table></section>");
      }
     }
     h.append("<section><h2>").append(l.apply("accounts")).append("</h2><table><thead><tr><th>Cur.</th>");
     for(String k:new String[]{"accountCode","desc","accountType","debit","credit"})h.append("<th>").append(l.apply(k)).append("</th>");
     h.append("</tr></thead><tbody>");
     for(Map<String,Object> r:rows(s.get("accounts")))
      h.append("<tr><td>").append(esc(shown(names,r.get("currency")))).append("</td><td>").append(esc(r.get("account_code"))).append("</td><td>").append(esc(r.get("name"))).append("</td><td>").append(esc(r.get("account_type"))).append("</td><td>").append(esc(rowMoney(names,r,"debit_minor"))).append("</td><td>").append(esc(rowMoney(names,r,"credit_minor"))).append("</td></tr>");
     h.append("</tbody></table></section><section><h2>").append(l.apply("total")).append("</h2><table><tbody>");
     for(Map<String,Object> r:rows(s.get("totalsByCurrency")))
      h.append("<tr><td>").append(esc(shown(names,r.get("currency")))).append("</td><td>").append(esc(rowMoney(names,r,"debitMinor"))).append("</td><td>").append(esc(rowMoney(names,r,"creditMinor"))).append("</td><td>").append(l.apply(Boolean.TRUE.equals(r.get("balanced"))?"balanced":"unbalanced")).append("</td></tr>");
     h.append("</tbody></table>");
     if(s.get("assets")!=null){kv(h,l,"total",money(s.get("totalActifMinor"),dg,cur));kv(h,l,"net",money(s.get("netIncomeMinor"),dg,cur));}
     h.append("</section>");
    }
    case "DOC-M19-30"->{
     h.append("<section><h2>").append(l.apply("tarifs")).append("</h2><table><thead><tr><th>").append(l.apply("accountCode")).append("</th><th>").append(l.apply("desc")).append("</th><th>Cur.</th><th>").append(l.apply("unit")).append("</th></tr></thead><tbody>");
     for(Map<String,Object> r:rows(s.get("rows")))
      h.append("<tr><td>").append(esc(r.get("charge_code"))).append("</td><td>").append(esc(r.get("description"))).append("</td><td>").append(esc(shown(names,r.get("currency")))).append("</td><td>").append(esc(rowMoney(names,r,"unit_price_minor"))).append("</td></tr>");
     h.append("</tbody></table></section>");
    }
    case "DOC-M20-02","DOC-M20-03"->{
     kv(h,l,"payer",s.get("payerRef"));kv(h,l,"claim",s.get("claimRef"));who(h,l,s);kv(h,l,"encounter",s.get("encounterRef"));
     kv(h,l,"invoiceNo",s.get("invoiceNumber"));kv(h,l,"amount",money(s.get("amountMinor"),dg,cur));kv(h,l,"total",money(s.get("totalMinor"),dg,cur));kv(h,l,"status",s.get("status"));
     h.append("<section><h2>").append(l.apply("charges")).append("</h2><table><thead><tr>");
     for(String k:new String[]{"desc","qty","unit","net","tax"})h.append("<th>").append(l.apply(k)).append("</th>");
     h.append("</tr></thead><tbody>");
     for(Map<String,Object> r:rows(s.get("lines")))
      h.append("<tr><td>").append(esc(r.get("description"))).append("</td><td>").append(esc(r.get("quantity"))).append("</td><td>").append(esc(money(r.get("unit_price_minor"),dg,cur))).append("</td><td>").append(esc(money(r.get("net_minor"),dg,cur))).append("</td><td>").append(esc(money(r.get("tax_minor"),dg,cur))).append("</td></tr>");
     h.append("</tbody></table></section>");
    }
    default->{
     who(h,l,s);kv(h,l,"encounter",s.get("encounterRef"));
     // The words of the labels are already escaped by l, and kv escapes its value: a period in words is written here.
     h.append("<p><span>").append(l.apply("period")).append("</span>: <span>").append(s.get("periodFrom")==null&&s.get("periodUntil")==null?l.apply("wholeAccount")
      :(s.get("periodFrom")==null?l.apply("periodStart"):esc(s.get("periodFrom")))+" / "+(s.get("periodUntil")==null?l.apply("periodToday"):esc(s.get("periodUntil")))).append("</span></p>");
     h.append("<section><h2>").append(l.apply("charges")).append("</h2><table><tbody>");
     for(Map<String,Object> r:rows(s.get("charges")))
      h.append("<tr><td>").append(esc(r.get("description"))).append("</td><td>").append(esc(r.get("quantity"))).append("</td><td>").append(esc(money(r.get("net_minor"),dg,cur)))
       .append("</td><td>").append(esc(money(r.get("tax_minor"),dg,cur))).append("</td><td>").append(stateWord(l,r.get("status"))).append("</td></tr>");
     h.append("</tbody></table></section><section><h2>").append(l.apply("invoices")).append("</h2><table><tbody>");
     for(Map<String,Object> r:rows(s.get("invoices")))
      h.append("<tr><td>").append(esc(r.get("invoice_number"))).append("</td><td>").append(stateWord(l,r.get("status"))).append("</td><td>").append(esc(money(r.get("total_minor"),dg,cur))).append("</td></tr>");
     h.append("</tbody></table></section><section><h2>").append(l.apply("payments")).append("</h2><table><tbody>");
     for(Map<String,Object> r:rows(s.get("payments")))
      h.append("<tr><td>").append(esc(numbered("RC",r.get("receipt_number")))).append("</td><td>").append(esc(r.get("tender_code"))).append("</td><td>").append(esc(money(r.get("amount_minor"),dg,cur))).append("</td></tr>");
     h.append("</tbody></table></section><section><h2>").append(l.apply("refunds")).append("</h2><table><tbody>");
     for(Map<String,Object> r:rows(s.get("refunds")))
      h.append("<tr><td>").append(esc(r.get("invoice_number"))).append("</td><td>").append(esc(money(r.get("amount_minor"),dg,cur))).append("</td></tr>");
     h.append("</tbody></table></section><section>");
     kv(h,l,"invoiced",money(s.get("invoicedMinor"),dg,cur));kv(h,l,"paid",money(s.get("paidMinor"),dg,cur));kv(h,l,"refunded",money(s.get("refundedMinor"),dg,cur));
     kv(h,l,"payerAllocated",money(s.get("payerAllocatedMinor"),dg,cur));kv(h,l,"credited",money(s.get("creditedMinor"),dg,cur));kv(h,l,"statementDue",money(s.get("statementDueMinor"),dg,cur));
     kv(h,l,"notInvoiced",money(s.get("notInvoicedMinor"),dg,cur));kv(h,l,"statementTotal",money(s.get("statementTotalMinor"),dg,cur));h.append("</section>");
    }
   }
   // The amount in French words, as drawn; an amount with cents is left in figures.
   if(IN_WORDS.containsKey(code)&&s.get(IN_WORDS.get(code)) instanceof Number figure&&figure.longValue()>=0&&dg==0)
    h.append("<p lang=\"fr\">Arrêté à la somme de <b>").append(esc(frenchWords(figure.longValue()))).append(" ").append(esc("XAF".equals(iso)||"XOF".equals(iso)?"francs CFA":cur)).append("</b>.</p>");
   h.append("<section class=\"lh-signs\">");
   String[][] signs=SIGNS.getOrDefault(code,new String[][]{{L.get("preparedBy")[1],L.get("preparedBy")[0]},{L.get("signatureStamp")[1],L.get("signatureStamp")[0]}});
   for(String[] w:signs)
    h.append("<div><b>").append(esc(bi&&!w[0].equals(w[1])?w[0]+" · "+w[1]:i==1?w[0]:w[1])).append("</b><span>").append(l.apply("nameSignDate")).append("</span></div>");
   h.append("</section>");
    h.append("<footer class=\"lh-foot\">");
    String qr=v==null?null:BillingQr.svg(o.origin()+"/verify?doc="+v.documentId()+"&sig="+v.code());
    if(v!=null)h.append("<div>").append(qr==null?"":qr).append("<b>").append(l.apply("scanVerify")).append("</b><br>").append(l.apply("documentNo")).append(": ").append(esc(v.documentId())).append("<br>").append(l.apply("verificationCode")).append(": ").append(esc(v.code())).append("<br>/verify?doc=").append(esc(v.documentId())).append("&amp;sig=").append(esc(v.code())).append("</div>");
    h.append("<div class=\"lh-m\">");
    if(bi){Map<String,Object> enT="en".equals(primary)?t:otherT,frT="fr".equals(primary)?t:otherT;footerSection(h,enT,"en");footerSection(h,frT,"fr");}
    else footerSection(h,t,primary);
    if(bi)h.append("<p lang=\"en\">").append(esc(L.get("confidential")[0])).append("</p><p lang=\"fr\">").append(esc(L.get("confidential")[1])).append("</p>");
    else h.append("<p>").append(l.apply("confidential")).append("</p>");
    h.append("<p>").append(l.apply("printedBy")).append(" ").append(s.get("printedByRef")==null?"":person(l,s.get("printedByRef"))+" · ").append(esc(STAMP.format(Instant.now().atZone(o.zone())))).append(" · ").append(l.apply("copyNo")).append(" ").append(copy).append("</p>");
    h.append("</div><div class=\"lh-pg\"><b>").append(l.apply("page")).append(" 1 / ").append(approxPages(code,s)).append("</b><br>Medicuria</div></footer>");
    String bandName=lh1.name()==null?"":lh1.name()+(lh1.address()==null?"":" · "+lh1.address());
    if(!bandName.isEmpty()||lh1.phone()!=null)h.append("<div class=\"lh-band\"><span>").append(esc(bandName)).append("</span><span>").append(esc(lh1.phone()==null?"":lh1.phone())).append("</span></div>");
   // (legal notice and footer text now print in the drawn footer above, per language)
   h.append("</article></body></html>");
   return h.toString();
  }
  private static String rowMoney(Map<String,String> names,Map<String,Object> r,String key){
   Object v=r.get(key);if(v==null)return "";
   return money(v,((Number)r.get("minorDigits")).intValue(),shown(names,r.get("currency")));
  }
  @SuppressWarnings("unchecked") private static List<Map<String,Object>> rows(Object o){return o==null?List.of():(List<Map<String,Object>>)o;}
  private static final Set<String> REF_KEYS=Set.of("shift","journal"),PERSON_KEYS=Set.of("cashier","closedBy","requestedBy","decidedBy","settledBy");
  private static final java.util.regex.Pattern UUID_RE=java.util.regex.Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");
  static Object shortRef(Object v){String t=String.valueOf(v);return UUID_RE.matcher(t).matches()?t.substring(0,8):v;}
  /** A person on the paper: the name, or the words that no name could be read; never the reference of the account. */
  private static String person(java.util.function.Function<String,String> l,Object v){return v!=null&&UUID_RE.matcher(String.valueOf(v)).matches()?l.apply("nameUnknown"):esc(v);}
  /** The state of a charge or an invoice in words; a state without words stays as stored. */
  private static String stateWord(java.util.function.Function<String,String> l,Object state){return L.containsKey("st."+state)?l.apply("st."+state):esc(state);}
  /** The way of paying on a patient's paper: the hospital's own code when it is a plain word (CASH, ORANGE_MONEY: written as words on the paper), otherwise its
   * kind (cash, mobile money, card, bank transfer), so a technical code such as "SYN-CASH" is never printed. A copy made before the kind was kept prints as before. */
  static Object tenderShown(Map<String,Object> s){
   Object code=s.get("tenderCode"),kind=s.get("tenderKind");
   return code==null||kind==null||String.valueOf(code).matches("[A-Z][A-Z0-9_]*")?code:kind;
  }
  /** Whose paper it is: the patient, or the customer of a pharmacy counter sale. */
  private static void who(StringBuilder h,java.util.function.Function<String,String> l,Map<String,Object> s){
   if(s.get("customerName")==null)kv(h,l,"patient",s.get("patientRef"));
   else kv(h,l,"customer",s.get("customerPhone")==null?s.get("customerName"):s.get("customerName")+" · "+s.get("customerPhone"));
  }
  private static void kv(StringBuilder h,java.util.function.Function<String,String> l,String k,Object v){
   if(v==null||"".equals(v))return;   // a figure that does not apply (change on a mobile money payment) is left out, never printed blank
   // What still is an internal identifier here (the journal, a shift without its number) is shown as a short reference, never in full.
   if(REF_KEYS.contains(k))v=shortRef(v);
   h.append("<p><span>").append(l.apply(k)).append("</span>: <span>").append(PERSON_KEYS.contains(k)?person(l,v):esc(v)).append("</span></p>");
  }
 }
}
