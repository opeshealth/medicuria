package org.synqoria.operations.billing;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.util.*;
import org.springframework.stereotype.Service;
import org.synqoria.operations.billing.BillingCore.Cmd;
import org.synqoria.operations.domain.OperationWorkflow;

/**
 * M19 printable documents: P10 hospital invoice, P11 payment receipt, DOC-M19-07 patient account statement.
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
 private final BillingCore core;
 private final BillingService billing;
 public BillingPrintService(BillingCore core,BillingService billing){this.core=core;this.billing=billing;}

 // ------------------------------------------------------------------ template configuration (maker-checker)
 public Map<String,Object> createTemplate(Cmd c,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:config");
  Body b=Body.of(raw,"docCode","locale","issuerName","issuerTaxId","issuerAddress","seriesLabel","footerText","legalNoticeText");
  return core.command(c,BillingCore.fingerprint("print.template.create","body",new TreeMap<>(raw)),()->{
   String code=b.text("docCode",16),locale=b.text("locale",2);
   if(!List.of("P10","P11","DOC-M19-07").contains(code))throw BillingException.bad("invalid_docCode");
   if(!List.of("en","fr").contains(locale))throw BillingException.bad("invalid_locale");
   UUID id=UUID.randomUUID();
   core.jdbc.update("INSERT INTO synqoria_operations.m19_print_templates(cell_id,facility_id,template_id,doc_code,locale,issuer_name,issuer_tax_id,issuer_address,series_label,footer_text,legal_notice_text,created_by) "+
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
   Long active=core.jdbc.queryForObject("SELECT count(*) FROM synqoria_operations.m19_print_templates WHERE cell_id=? AND facility_id=? AND doc_code=? AND locale=? AND status='ACTIVE'",
    Long.class,a.cell(),a.facility(),t.get("doc_code"),t.get("locale"));
   if(active!=null&&active>0)throw BillingException.conflict("template_active_exists");
   core.jdbc.update("UPDATE synqoria_operations.m19_print_templates SET status='ACTIVE',approved_by=?,approved_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND template_id=? AND status='DRAFT'",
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
   core.jdbc.update("UPDATE synqoria_operations.m19_print_templates SET status='RETIRED',retired_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND template_id=? AND status='ACTIVE'",a.cell(),a.facility(),id);
   core.event(c,"PRINT_TEMPLATE",id,"RETIRED","ACTIVE","RETIRED",null,Map.of());
   return Map.of("templateId",id.toString(),"status","RETIRED");
  });
 }
 public List<Map<String,Object>> templates(OperationWorkflow.Actor a){
  a.require("m19:read");
  return core.scoped(a,()->core.jdbc.queryForList("SELECT template_id AS \"templateId\",doc_code AS \"docCode\",locale,issuer_name AS \"issuerName\",issuer_tax_id AS \"issuerTaxId\",issuer_address AS \"issuerAddress\","+
   "series_label AS \"seriesLabel\",footer_text AS \"footerText\",legal_notice_text AS \"legalNoticeText\",status,created_by AS \"createdBy\",approved_by AS \"approvedBy\" "+
   "FROM synqoria_operations.m19_print_templates WHERE cell_id=? AND facility_id=? ORDER BY created_at DESC,template_id LIMIT 200",a.cell(),a.facility()));
 }
 private Map<String,Object> template(OperationWorkflow.Actor a,UUID id){
  List<Map<String,Object>> r=core.jdbc.queryForList("SELECT * FROM synqoria_operations.m19_print_templates WHERE cell_id=? AND facility_id=? AND template_id=? FOR UPDATE",a.cell(),a.facility(),id);
  if(r.isEmpty())throw BillingException.notFound("not_found");
  return r.getFirst();
 }
 private Map<String,Object> activeTemplate(OperationWorkflow.Actor a,String docCode,String locale){
  List<Map<String,Object>> r=core.jdbc.queryForList("SELECT * FROM synqoria_operations.m19_print_templates WHERE cell_id=? AND facility_id=? AND doc_code=? AND locale=? AND status='ACTIVE'",a.cell(),a.facility(),docCode,locale);
  if(r.isEmpty())throw BillingException.notConfigured("print_template_not_configured:"+docCode+":"+locale);
  return r.getFirst();
 }
 private static String locale(String l){
  if(!"en".equals(l)&&!"fr".equals(l))throw BillingException.bad("invalid_locale");
  return l;
 }
 private int digits(OperationWorkflow.Actor a,String currency){
  Integer d=core.jdbc.queryForObject("SELECT minor_digits FROM synqoria_operations.m19_currencies WHERE cell_id=? AND facility_id=? AND code=?",Integer.class,a.cell(),a.facility(),currency);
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
   Map<String,Object> account=core.jdbc.queryForMap("SELECT patient_ref,encounter_ref FROM synqoria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=?",a.cell(),a.facility(),inv.get("account_id"));
   List<Map<String,Object>> lines=core.jdbc.queryForList("SELECT line_no,description,quantity,unit_price_minor,discount_minor,tax_code,tax_rate_bp,net_minor,tax_minor FROM synqoria_operations.m19_invoice_lines "+
    "WHERE cell_id=? AND facility_id=? AND invoice_id=? ORDER BY line_no",a.cell(),a.facility(),invoiceId);
   List<Map<String,Object>> pays=core.jdbc.queryForList("SELECT receipt_number,tender_code,amount_minor,created_at FROM synqoria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND invoice_id=? AND status='CONFIRMED' ORDER BY receipt_number",a.cell(),a.facility(),invoiceId);
   long refunded=sumLong("SELECT COALESCE(sum(amount_minor),0) FROM synqoria_operations.m19_refunds WHERE cell_id=? AND facility_id=? AND invoice_id=? AND status='SETTLED'",a,invoiceId);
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

 // ------------------------------------------------------------------ P11 receipt
 public Map<String,Object> printReceipt(Cmd c,UUID paymentId,String loc){
  OperationWorkflow.Actor a=c.actor();a.require("m19:print");String locale=locale(loc);
  return core.command(c,BillingCore.fingerprint("print.receipt","id",paymentId,"loc",locale),()->{
   List<Map<String,Object>> pr=core.jdbc.queryForList("SELECT * FROM synqoria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND payment_id=? FOR UPDATE",a.cell(),a.facility(),paymentId);
   if(pr.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> p=pr.getFirst();
   if(!"CONFIRMED".equals(p.get("status")))throw BillingException.conflict("payment_not_printable");
   Map<String,Object> t=activeTemplate(a,"P11",locale);
   String cur=p.get("currency").toString().trim();int dg=digits(a,cur);
   Map<String,Object> rc=core.jdbc.queryForMap("SELECT receipt_number,invoice_number,amount_minor,tender_code,received_minor,change_minor,balance_after_minor,issued_by,issued_at FROM synqoria_operations.m19_receipts WHERE cell_id=? AND facility_id=? AND payment_id=?",a.cell(),a.facility(),paymentId);
   List<UUID> journal=core.jdbc.queryForList("SELECT journal_id FROM synqoria_operations.m19_journals WHERE cell_id=? AND facility_id=? AND kind='PAYMENT' AND source_id=?",UUID.class,a.cell(),a.facility(),paymentId);
   List<Map<String,Object>> refunds=core.jdbc.queryForList("SELECT status,amount_minor FROM synqoria_operations.m19_refunds WHERE cell_id=? AND facility_id=? AND payment_id=? ORDER BY requested_at",a.cell(),a.facility(),paymentId);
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
   List<Map<String,Object>> ar=core.jdbc.queryForList("SELECT * FROM synqoria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=? FOR UPDATE",a.cell(),a.facility(),accountId);
   if(ar.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> acct=ar.getFirst();
   Map<String,Object> t=activeTemplate(a,"DOC-M19-07",locale);
   String cur=acct.get("currency").toString().trim();int dg=digits(a,cur);
   Timestamp f=from==null?null:Timestamp.from(from),u=until==null?null:Timestamp.from(until);
   List<Map<String,Object>> charges=core.jdbc.queryForList("SELECT charge_code,description,quantity,unit_price_minor,discount_minor,net_minor,tax_minor,status,created_at FROM synqoria_operations.m19_charges "+
    "WHERE cell_id=? AND facility_id=? AND account_id=? AND (?::timestamptz IS NULL OR created_at>=?) AND (?::timestamptz IS NULL OR created_at<?) ORDER BY created_at,charge_id",a.cell(),a.facility(),accountId,f,f,u,u);
   List<Map<String,Object>> invoices=core.jdbc.queryForList("SELECT invoice_number,status,total_minor,paid_minor,payer_allocated_minor,payer_settled_minor,issued_at FROM synqoria_operations.m19_invoices "+
    "WHERE cell_id=? AND facility_id=? AND account_id=? AND status IN('ISSUED','SETTLED') AND (?::timestamptz IS NULL OR issued_at>=?) AND (?::timestamptz IS NULL OR issued_at<?) ORDER BY invoice_number",a.cell(),a.facility(),accountId,f,f,u,u);
   List<Map<String,Object>> pays=core.jdbc.queryForList("SELECT p.receipt_number,p.tender_code,p.amount_minor,p.resolved_at,i.invoice_number FROM synqoria_operations.m19_payments p "+
    "JOIN synqoria_operations.m19_invoices i ON i.cell_id=p.cell_id AND i.facility_id=p.facility_id AND i.invoice_id=p.invoice_id "+
    "WHERE p.cell_id=? AND p.facility_id=? AND i.account_id=? AND p.status='CONFIRMED' AND (?::timestamptz IS NULL OR p.resolved_at>=?) AND (?::timestamptz IS NULL OR p.resolved_at<?) ORDER BY p.receipt_number",a.cell(),a.facility(),accountId,f,f,u,u);
   List<Map<String,Object>> refunds=core.jdbc.queryForList("SELECT r.amount_minor,r.settled_at,i.invoice_number FROM synqoria_operations.m19_refunds r "+
    "JOIN synqoria_operations.m19_invoices i ON i.cell_id=r.cell_id AND i.facility_id=r.facility_id AND i.invoice_id=r.invoice_id "+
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

 // ------------------------------------------------------------------ stored copies
 public Map<String,Object> document(OperationWorkflow.Actor a,UUID documentId){
  a.require("m19:read");
  return core.scoped(a,()->{
   List<Map<String,Object>> r=core.jdbc.queryForList("SELECT document_id AS \"documentId\",doc_code AS \"docCode\",locale,source_type AS \"sourceType\",source_id AS \"sourceId\",copy_no AS \"copyNo\","+
    "content_digest AS \"contentDigest\",body_html AS html,snapshot::text AS snapshot,generated_by AS \"generatedBy\",generated_at AS \"generatedAt\" "+
    "FROM synqoria_operations.m19_print_documents WHERE cell_id=? AND facility_id=? AND document_id=?",a.cell(),a.facility(),documentId);
   if(r.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> out=new LinkedHashMap<>(r.getFirst());
   out.put("snapshot",core.decode((String)out.get("snapshot")));
   out.put("duplicate",((Number)out.get("copyNo")).intValue()>1);
   return out;
  });
 }
 public List<Map<String,Object>> documents(OperationWorkflow.Actor a,String sourceType,UUID sourceId){
  a.require("m19:read");
  return core.scoped(a,()->core.jdbc.queryForList("SELECT document_id AS \"documentId\",doc_code AS \"docCode\",locale,source_type AS \"sourceType\",source_id AS \"sourceId\",copy_no AS \"copyNo\","+
   "content_digest AS \"contentDigest\",generated_at AS \"generatedAt\" FROM synqoria_operations.m19_print_documents WHERE cell_id=? AND facility_id=? AND (?::text IS NULL OR source_type=?) AND (?::uuid IS NULL OR source_id=?) "+
   "ORDER BY generated_at DESC,document_id LIMIT 200",a.cell(),a.facility(),sourceType,sourceType,sourceId,sourceId));
 }

 private long sumLong(String sql,OperationWorkflow.Actor a,Object key){
  Long v=core.jdbc.queryForObject(sql,Long.class,a.cell(),a.facility(),key);return v==null?0:v;
 }

 private Map<String,Object> store(Cmd c,OperationWorkflow.Actor a,String docCode,String sourceType,UUID sourceId,String locale,Map<String,Object> t,Map<String,Object> snapshot,
   Timestamp from,Timestamp until,int digits,String currency){
  Long prior=core.jdbc.queryForObject("SELECT count(*) FROM synqoria_operations.m19_print_documents WHERE cell_id=? AND facility_id=? AND doc_code=? AND source_type=? AND source_id=?",
   Long.class,a.cell(),a.facility(),docCode,sourceType,sourceId);
  int copy=(int)(prior==null?0:prior)+1;
  UUID id=UUID.randomUUID();
  String html=PrintRender.html(docCode,locale,t,snapshot,copy,digits,currency);
  String digest=BillingCore.sha(html);
  core.jdbc.update("INSERT INTO synqoria_operations.m19_print_documents(cell_id,facility_id,document_id,doc_code,locale,source_type,source_id,copy_no,template_id,period_from,period_until,snapshot,body_html,content_digest,generated_by) "+
   "VALUES(?,?,?,?,?,?,?,?,?,?,?,?::jsonb,?,?,?)",a.cell(),a.facility(),id,docCode,locale,sourceType,sourceId,copy,t.get("template_id"),from,until,core.encode(snapshot),html,digest,a.actor());
  core.event(c,"PRINT_DOCUMENT",id,"GENERATED",null,null,null,Map.of("docCode",docCode,"copyNo",copy,"digest",digest));
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("documentId",id.toString());out.put("docCode",docCode);out.put("locale",locale);out.put("copyNo",copy);out.put("duplicate",copy>1);
  out.put("contentDigest",digest);out.put("html",html);
  return out;
 }

 /** Pure rendering: escaping, EN/FR structural labels, money formatting. No policy, no legal wording. */
 static final class PrintRender {
  private PrintRender(){}
  static final Map<String,String[]> L=new HashMap<>();
  static{
   put("P10","Hospital invoice","Facture d'hôpital");put("P11","Payment receipt","Reçu de paiement");put("DOC-M19-07","Account statement","Relevé de compte");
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
  static String html(String code,String loc,Map<String,Object> t,Map<String,Object> s,int copy,int dg,String cur){
   int i="fr".equals(loc)?1:0;
   java.util.function.Function<String,String> l=k->esc(L.get(k)[i]);
   StringBuilder h=new StringBuilder();
   h.append("<!doctype html><html lang=\"").append(loc).append("\"><head><meta charset=\"utf-8\"><title>").append(l.apply(code)).append("</title></head><body>");
   h.append("<article data-doc=\"").append(esc(code)).append("\" data-copy=\"").append(copy).append("\">");
   if(copy>1)h.append("<p><strong>").append(l.apply("duplicate")).append(" ").append(copy).append("</strong></p>");
   h.append("<h1>").append(l.apply(code)).append("</h1>");
   h.append("<section><h2>").append(l.apply("issuer")).append("</h2><p>").append(esc(t.get("issuer_name"))).append("</p>");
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
  @SuppressWarnings("unchecked") private static List<Map<String,Object>> rows(Object o){return o==null?List.of():(List<Map<String,Object>>)o;}
  private static void kv(StringBuilder h,java.util.function.Function<String,String> l,String k,Object v){
   if(v==null)return;
   h.append("<p><span>").append(l.apply(k)).append("</span>: <span>").append(esc(v)).append("</span></p>");
  }
 }
}
