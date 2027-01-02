package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.stereotype.Service;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.billing.BillingCore.Line;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * M19 billing aggregate: accounts, charge capture (calculated -> posted -> invoiced; reversal), invoices
 * (draft -> issued -> settled / cancelled), disputes and the payer-allocation ledger port used by M20.
 * Prices come only from ACTIVE, approved, effective-dated tariff entries; with none configured capture fails closed.
 */
@Service
public class BillingService implements BillingLedgerPort {
 private final BillingCore core;
 final PaymentClearance clearance;
 public BillingService(BillingCore core){this.core=core;this.clearance=new PaymentClearance(core);}
 /** The facility time zone of the ledger's From and To days; UTC while none is known. */
 private java.util.function.BiFunction<UUID,UUID,Optional<java.time.ZoneId>> zones=(cell,facility)->Optional.empty();
 @org.springframework.beans.factory.annotation.Autowired
 public void installZone(@org.springframework.beans.factory.annotation.Value("${medicuria.ops.facility-zone:}") String facilityZone){
  zones=org.medicuria.operations.FacilityZones.operations(facilityZone)::read;
 }
 /** The facility's time zone, UTC while none is known. Read outside any transaction: the source may ask M02. */
 java.time.ZoneId zone(OperationWorkflow.Actor a){return zones.apply(a.cell(),a.facility()).orElse(java.time.ZoneOffset.UTC);}
 /** Reads the zone outside any transaction: the source may ask M02. */
 LedgerSpan span(OperationWorkflow.Actor a,String from,String to){
  if((from==null||from.isBlank())&&(to==null||to.isBlank()))return LedgerSpan.ALL;
  return LedgerSpan.of(from,to,zones.apply(a.cell(),a.facility()).orElse(java.time.ZoneOffset.UTC));
 }

 static final String INVOICE_SQL="SELECT i.invoice_id AS \"invoiceId\",i.account_id AS \"accountId\",a.patient_ref AS \"patientRef\","+BillingCore.customer("a")+"a.encounter_ref AS \"encounterRef\","+
  "i.status,i.invoice_number AS \"invoiceNumber\",i.currency,i.subtotal_minor AS \"subtotalMinor\",i.tax_minor AS \"taxMinor\",i.total_minor AS \"totalMinor\","+
  "i.paid_minor AS \"paidMinor\",i.payer_allocated_minor AS \"payerAllocatedMinor\",i.payer_settled_minor AS \"payerSettledMinor\",i.due_date AS \"dueDate\",i.bill_to_payer_ref AS \"billToPayerRef\","+
  "(i.total_minor-i.paid_minor-i.payer_allocated_minor-i.credited_minor) AS \"patientDueMinor\",i.credited_minor AS \"creditedMinor\",i.dispute_open AS \"disputeOpen\",i.version,"+
  "i.drafted_by AS \"draftedBy\",i.issued_by AS \"issuedBy\",i.issued_at AS \"issuedAt\",i.settled_at AS \"settledAt\" "+
  "FROM medicuria_operations.m19_invoices i JOIN medicuria_operations.m19_accounts a ON a.cell_id=i.cell_id AND a.facility_id=i.facility_id AND a.account_id=i.account_id ";

 // ------------------------------------------------------------------ searching the lists
 /** The patient of account {@code a} has this text in the name billing keeps. One parameter. Searched as written: % and _ are ordinary signs. */
 static final String PATIENT_NAMED="EXISTS(SELECT 1 FROM medicuria_operations.m19_patient_labels pl WHERE pl.cell_id=a.cell_id AND pl.facility_id=a.facility_id AND pl.patient_ref=a.patient_ref AND strpos(lower(pl.display_name),lower(?))>0) ";
 /** The text to look for in small letters, or null for no search. */
 static String search(String q){
  if(q==null||q.isBlank())return null;
  if(q.strip().length()>80)throw BillingException.bad("invalid_search");
  return q.strip().toLowerCase(Locale.ROOT);
 }
 static void page(int offset,int limit){if(offset<0)throw BillingException.bad("invalid_limit");limit(limit);}
 /** A search by name tells whose bill a row is, so it is recorded like a list that shows the names. */
 private List<Map<String,Object>> searched(OperationWorkflow.Actor a,String list,String find,List<Map<String,Object>> rows){
  List<String> patients=find==null?List.of():rows.stream().map(r->String.valueOf(r.get("patientRef"))).distinct().sorted().toList();
  if(!patients.isEmpty())core.event(new Cmd(a,UUID.randomUUID()),"PATIENT_LABELS",a.facility(),"DISCLOSED",null,null,null,Map.of("list",list,"patients",patients));
  return rows;
 }

 // ------------------------------------------------------------------ accounts
 /**
  * Opens the bill of one patient (optionally one admission or one visit) in one configured currency. Needs m19:capture; refuses a second
  * open account for the same patient and visit. Writes m19_accounts and the audit row.
  */
 public Map<String,Object> openAccount(Cmd c,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:capture");
  Body b=Body.of(raw,"patientRef","encounterRef","visitRef","currency");
  return core.command(c,BillingCore.fingerprint("account.open","body",new TreeMap<>(raw)),()->{
   String cur=b.currency("currency");
   if(!active(a,"m19_currencies","code",cur))throw BillingException.notConfigured("currency_not_configured");
   UUID id=UUID.randomUUID();
   try{
    core.jdbc.update("INSERT INTO medicuria_operations.m19_accounts(cell_id,facility_id,account_id,patient_ref,encounter_ref,visit_ref,currency,created_by) VALUES(?,?,?,?,?,?,?,?)",
     a.cell(),a.facility(),id,b.uuid("patientRef"),b.optUuid("encounterRef"),b.optUuid("visitRef"),cur,a.actor());
   }catch(org.springframework.dao.DuplicateKeyException e){throw BillingException.conflict("account_already_open");}
   core.event(c,"ACCOUNT",id,"OPENED",null,"OPEN",null,Map.of("currency",cur));
   clearance.recalculate(c,id);
   return Map.of("accountId",id.toString(),"status","OPEN","currency",cur,"version",1);
  });
 }
 /**
  * Closes an OPEN account for good. Needs m19:invoice; refused while a charge or an invoice is still open, or (hospital setting) while the
  * patient still has money on deposit.
  */
 public Map<String,Object> closeAccount(Cmd c,UUID accountId){
  OperationWorkflow.Actor a=c.actor();a.require("m19:invoice");
  return core.command(c,BillingCore.fingerprint("account.close","id",accountId),()->{
   Map<String,Object> acc=account(a,accountId,true);
   if(!"OPEN".equals(acc.get("status")))throw BillingException.conflict("invalid_state");
   Long open=core.jdbc.queryForObject("SELECT (SELECT count(*) FROM medicuria_operations.m19_charges WHERE cell_id=? AND facility_id=? AND account_id=? AND status IN('CALCULATED','POSTED','INVOICED'))"+
    "+(SELECT count(*) FROM medicuria_operations.m19_invoices WHERE cell_id=? AND facility_id=? AND account_id=? AND status IN('DRAFT','ISSUED'))",Long.class,
    a.cell(),a.facility(),accountId,a.cell(),a.facility(),accountId);
   if(open!=null&&open>0)throw BillingException.conflict("account_has_open_items");
   // Money the patient left on deposit is applied or given back first, unless the hospital chose otherwise (V511 setting).
   if(org.medicuria.operations.FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19","account_close_requires_deposits_settled")==1){
    Long held=core.jdbc.queryForObject("SELECT COALESCE(sum(amount_minor-applied_minor-refunded_minor),0) FROM medicuria_operations.m19_folio_deposits WHERE cell_id=? AND facility_id=? AND account_id=?",
     Long.class,a.cell(),a.facility(),accountId);
    if(held!=null&&held>0)throw BillingException.conflict("account_has_held_deposits");
   }
   core.jdbc.update("UPDATE medicuria_operations.m19_accounts SET status='CLOSED',closed_by=?,closed_at=clock_timestamp(),version=version+1 WHERE cell_id=? AND facility_id=? AND account_id=?",
    a.actor(),a.cell(),a.facility(),accountId);
   core.event(c,"ACCOUNT",accountId,"CLOSED","OPEN","CLOSED",null,Map.of());
   return Map.of("accountId",accountId.toString(),"status","CLOSED");
  });
 }
 /** Accounts, newest first, with what has been charged to each. Needs m19:read. */
 public List<Map<String,Object>> accounts(OperationWorkflow.Actor a,String status,int limit){return accounts(a,status,null,0,limit);}
 /** The same list, one page at a time; {@code q} finds an invoice number, a whole visit or stay reference (a part would match almost any short number), or the patient's name as billing keeps it. */
 public List<Map<String,Object>> accounts(OperationWorkflow.Actor a,String status,String q,int offset,int limit){
  a.require("m19:read");page(offset,limit);String find=search(q);
  return core.scoped(a,()->searched(a,"ACCOUNTS",find,core.jdbc.queryForList("SELECT a.account_id AS \"accountId\",a.patient_ref AS \"patientRef\","+BillingCore.customer("a")+"a.encounter_ref AS \"encounterRef\",a.visit_ref AS \"visitRef\",a.currency,a.status,a.version,a.created_at AS \"createdAt\","+
   "(SELECT COALESCE(sum(c.net_minor+c.tax_minor),0) FROM medicuria_operations.m19_charges c WHERE c.cell_id=a.cell_id AND c.facility_id=a.facility_id AND c.account_id=a.account_id AND c.status IN('POSTED','INVOICED')) AS \"chargedMinor\" "+
   "FROM medicuria_operations.m19_accounts a WHERE a.cell_id=? AND a.facility_id=? AND (?::text IS NULL OR a.status=?) "+
   "AND (?::text IS NULL OR ? IN(a.encounter_ref::text,a.visit_ref::text) OR "+PATIENT_NAMED+
   "OR EXISTS(SELECT 1 FROM medicuria_operations.m19_invoices n WHERE n.cell_id=a.cell_id AND n.facility_id=a.facility_id AND n.account_id=a.account_id AND strpos(n.invoice_number::text,?)>0)) "+
   "ORDER BY a.created_at DESC,a.account_id LIMIT ? OFFSET ?",
   a.cell(),a.facility(),status,status,find,find,find,find,limit,offset)));
 }
 /** One account with its charges and invoices, for m19:read. Used inside this service; a screen a person opens goes through {@link #openedAccount}. */
 public Map<String,Object> accountDetail(OperationWorkflow.Actor a,UUID accountId){
  a.require("m19:read");
  return core.scoped(a,()->{
   Map<String,Object> acc=new LinkedHashMap<>(account(a,accountId,false));
   // Same field names as the account list: screens read these, not the column names.
   acc.put("accountId",acc.get("account_id"));acc.put("patientRef",acc.get("patient_ref"));
   acc.put("encounterRef",acc.get("encounter_ref"));acc.put("visitRef",acc.get("visit_ref"));
   acc.put("accountKind",acc.get("account_kind"));acc.put("customerName",acc.get("customer_name"));acc.put("customerPhone",acc.get("customer_phone"));acc.remove("sale_request_hash");
   acc.put("charges",charges(a,accountId));
   acc.put("invoices",core.jdbc.queryForList(INVOICE_SQL+"WHERE i.cell_id=? AND i.facility_id=? AND i.account_id=? ORDER BY i.drafted_at",a.cell(),a.facility(),accountId));
   return acc;
  });
 }

 // ------------------------------------------------------------------ opened by a person: the same reads, with the line that says who opened the bill
 /** The account detail as a person opens it: the line in m19_bill_reads is written in the same transaction, or nothing is shown. */
 public Map<String,Object> openedAccount(OperationWorkflow.Actor a,UUID accountId){
  return core.scoped(a,()->{var acc=accountDetail(a,accountId);core.opened(a,"ACCOUNT",accountId,acc.get("patientRef"));return acc;});
 }
 public Map<String,Object> openedInvoice(OperationWorkflow.Actor a,UUID invoiceId){
  return core.scoped(a,()->{var inv=invoiceDetail(a,invoiceId);core.opened(a,"INVOICE",invoiceId,inv.get("patientRef"));return inv;});
 }
 public InvoiceView openedLedgerInvoice(OperationWorkflow.Actor a,UUID invoiceId){
  return core.scoped(a,()->{var inv=invoice(a,invoiceId);core.opened(a,"INVOICE",invoiceId,inv.patientRef());return inv;});
 }

 // ------------------------------------------------------------------ charge capture
 /** Calculated charge at the currently approved tariff price. No active tariff entry => fail closed. */
 public Map<String,Object> capture(Cmd c,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:capture");
  Body b=Body.of(raw,"accountId","chargeCode","quantity","sourceKind","sourceRef","notes");
  return core.command(c,BillingCore.fingerprint("charge.capture","body",new TreeMap<>(raw)),()->{
   UUID accountId=b.uuid("accountId");String code=b.code("chargeCode");int qty=b.integer("quantity",1,100000);
   Map<String,Object> acc=account(a,accountId,true);
   if(!"OPEN".equals(acc.get("status")))throw BillingException.conflict("account_closed");
   Map<String,Object> cc=row("SELECT * FROM medicuria_operations.m19_charge_codes WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE'",a,code);
   if(cc==null)throw BillingException.notConfigured("charge_code_not_configured");
   if(!cc.get("currency").toString().equals(acc.get("currency").toString()))throw BillingException.conflict("currency_mismatch");
   Map<String,Object> price=row("SELECT * FROM medicuria_operations.m19_tariff_prices WHERE cell_id=? AND facility_id=? AND charge_code=? AND status='ACTIVE' "+
    "AND effective_from<=clock_timestamp() AND (effective_until IS NULL OR effective_until>clock_timestamp())",a,code);
   if(price==null)throw BillingException.notConfigured("tariff_not_configured");
   Integer rate=null;String taxCode=(String)cc.get("tax_code");
   if(taxCode!=null){
    Map<String,Object> tr=row("SELECT * FROM medicuria_operations.m19_tax_rates WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE'",a,taxCode);
    if(tr==null)throw BillingException.notConfigured("tax_rate_not_configured");
    rate=((Number)tr.get("rate_bp")).intValue();
   }
   long unit=((Number)price.get("unit_price_minor")).longValue(),net,tax;
   try{
    net=Math.multiplyExact((long)qty,unit);
    // Whole minor units only: the rate is in basis points (1/10000), and +5000 rounds half up. No floating point near money.
    tax=Math.addExact(Math.multiplyExact(net,(long)(rate==null?0:rate)),5000L)/10000L;
   }catch(ArithmeticException e){throw BillingException.bad("amount_too_large");}
   if(net+tax<=0)throw BillingException.conflict("zero_value_charge");
   UUID id=UUID.randomUUID();
   try{
    core.jdbc.update("INSERT INTO medicuria_operations.m19_charges(cell_id,facility_id,charge_id,account_id,charge_code,description,quantity,currency,price_id,unit_price_minor,"+
     "tax_code,tax_rate_bp,net_minor,tax_minor,source_kind,source_ref,created_by,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
     a.cell(),a.facility(),id,accountId,code,cc.get("description"),qty,cc.get("currency"),price.get("price_id"),unit,taxCode,rate,net,tax,
     b.code("sourceKind"),b.text("sourceRef",120),a.actor(),b.optText("notes",240));
   }catch(org.springframework.dao.DuplicateKeyException e){throw BillingException.conflict("charge_already_captured");}
   core.event(c,"CHARGE",id,"CALCULATED",null,"CALCULATED",null,Map.of("netMinor",net,"taxMinor",tax));
   clearance.recalculate(c,accountId);
   return Map.of("chargeId",id.toString(),"status","CALCULATED","unitPriceMinor",unit,"netMinor",net,"taxMinor",tax,"version",1);
  });
 }
 /**
  * A billing clerk asks for a discount (amount and recorded basis) on a CALCULATED charge. Nothing is applied yet: an independent
  * approver decides it (decideDiscount). One request may be pending per charge.
  */
 public Map<String,Object> requestDiscount(Cmd c,UUID chargeId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:capture");
  Body b=Body.of(raw,"discountMinor","basisRef","expectedVersion");
  return core.command(c,BillingCore.fingerprint("charge.discount.request","id",chargeId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> ch=charge(a,chargeId,true);
   expectVersion(ch,b);
   if(!"CALCULATED".equals(ch.get("status")))throw BillingException.conflict("invalid_state");
   if("PENDING".equals(ch.get("discount_request_status")))throw BillingException.conflict("discount_already_requested");
   long gross=Math.multiplyExact(((Number)ch.get("quantity")).longValue(),((Number)ch.get("unit_price_minor")).longValue());
   long disc=b.minor("discountMinor");
   if(disc<=0)throw BillingException.bad("invalid_amount");
   if(disc>=gross)throw BillingException.conflict("discount_exceeds_charge");
   String basis=b.text("basisRef",160);
   core.jdbc.update("UPDATE medicuria_operations.m19_charges SET discount_request_status='PENDING',discount_requested_minor=?,discount_request_basis=?,discount_requested_by=?,"+
    "discount_requested_at=clock_timestamp(),discount_decided_by=NULL,discount_decided_at=NULL,discount_decision_note=NULL,version=version+1 WHERE cell_id=? AND facility_id=? AND charge_id=?",
    disc,basis,a.actor(),a.cell(),a.facility(),chargeId);
   core.event(c,"CHARGE",chargeId,"DISCOUNT_REQUESTED","CALCULATED","CALCULATED","m19.charge.discount_requested",Map.of("discountMinor",disc));
   return Map.of("chargeId",chargeId.toString(),"status","CALCULATED","discountRequestStatus","PENDING","version",((Number)ch.get("version")).longValue()+1);
  });
 }
 /**
  * An independent approver (neither the requester nor the person who captured the charge, unless the hospital set discount_needs_second_person to 0;
  * PostgreSQL reads the same setting, V1660) APPROVES the requested discount, which is
  * applied exactly as requested, or REJECTS it. The amount cannot be changed here; a different amount is a new request.
  */
 public Map<String,Object> decideDiscount(Cmd c,UUID chargeId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:discount_approve");
  Body b=Body.of(raw,"decision","note","expectedVersion");
  String decision=b.text("decision",10);
  if(!decision.equals("APPROVE")&&!decision.equals("REJECT"))throw BillingException.bad("invalid_decision");
  return core.command(c,BillingCore.fingerprint("charge.discount.decide","id",chargeId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> ch=charge(a,chargeId,true);
   expectVersion(ch,b);
   if(!"CALCULATED".equals(ch.get("status")))throw BillingException.conflict("invalid_state");
   if(!"PENDING".equals(ch.get("discount_request_status")))throw BillingException.conflict("no_discount_request");
   // Two people: neither the one who captured the charge nor the one who asked for the discount may decide it, unless the hospital lets one person do both.
   boolean alone=a.actor().equals(ch.get("created_by"))||a.actor().equals(ch.get("discount_requested_by"));
   if(alone&&!oneMayDecideDiscount(a))throw BillingException.denied("maker_checker_violation");
   String note=b.optText("note",240);
   long version=((Number)ch.get("version")).longValue()+1;
   if(decision.equals("REJECT")){
    if(note==null)throw BillingException.bad("reason_required");
    core.jdbc.update("UPDATE medicuria_operations.m19_charges SET discount_request_status='REJECTED',discount_decided_by=?,discount_decided_at=clock_timestamp(),discount_decision_note=?,version=version+1 "+
     "WHERE cell_id=? AND facility_id=? AND charge_id=?",a.actor(),note,a.cell(),a.facility(),chargeId);
    core.event(c,"CHARGE",chargeId,"DISCOUNT_REJECTED","CALCULATED","CALCULATED","m19.charge.discount_rejected",Map.of());
    if(alone)decidedAlone(c,chargeId,ch,"REJECTED");
    AskerNotice.tell(core,c,ch.get("discount_requested_by"),AskerNotice.Subject.DISCOUNT,false,(String)ch.get("description"),ch.get("discount_requested_minor"),ch.get("currency"),note);
    return Map.of("chargeId",chargeId.toString(),"status","CALCULATED","discountRequestStatus","REJECTED","version",version);
   }
   long gross=Math.multiplyExact(((Number)ch.get("quantity")).longValue(),((Number)ch.get("unit_price_minor")).longValue());
   long disc=((Number)ch.get("discount_requested_minor")).longValue();
   if(disc>=gross)throw BillingException.conflict("discount_exceeds_charge");
   long net=gross-disc;Number rate=(Number)ch.get("tax_rate_bp");
   // Tax is worked out again on the discounted net, with the same half-up rounding as at capture.
   long tax=(net*(rate==null?0:rate.longValue())+5000L)/10000L;
   core.jdbc.update("UPDATE medicuria_operations.m19_charges SET discount_minor=?,discount_basis_ref=discount_request_basis,discount_approved_by=?,net_minor=?,tax_minor=?,"+
    "discount_request_status='APPROVED',discount_decided_by=?,discount_decided_at=clock_timestamp(),discount_decision_note=?,version=version+1 "+
    "WHERE cell_id=? AND facility_id=? AND charge_id=?",disc,a.actor(),net,tax,a.actor(),note,a.cell(),a.facility(),chargeId);
   core.event(c,"CHARGE",chargeId,"DISCOUNT_APPLIED","CALCULATED","CALCULATED",null,Map.of("discountMinor",disc));
   if(alone)decidedAlone(c,chargeId,ch,"APPROVED");
   AskerNotice.tell(core,c,ch.get("discount_requested_by"),AskerNotice.Subject.DISCOUNT,true,(String)ch.get("description"),disc,ch.get("currency"),note);
   clearance.recalculate(c,(UUID)ch.get("account_id"));
   return Map.of("chargeId",chargeId.toString(),"status","CALCULATED","discountRequestStatus","APPROVED","netMinor",net,"taxMinor",tax,"version",version);
  });
 }
 /** The hospital's choice: may the person who asked for a discount, or recorded the charge, also decide it? Call inside the scoped transaction. */
 private boolean oneMayDecideDiscount(OperationWorkflow.Actor a){return org.medicuria.operations.FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19","discount_needs_second_person")==0;}
 /** A second audit row says that one person asked (or recorded the charge) and decided, so nobody has to compare two rows to see it. */
 private void decidedAlone(Cmd c,UUID chargeId,Map<String,Object> charge,String decision){
  core.event(c,"CHARGE",chargeId,"DISCOUNT_DECIDED_WITHOUT_SECOND_PERSON","CALCULATED","CALCULATED",null,Map.of("decision",decision,"requestedBy",String.valueOf(charge.get("discount_requested_by"))));
 }
 /** Discount requests waiting for a decision, oldest first, with whether the caller asked or recorded the charge, and whether the hospital lets that same person decide. */
 public List<Map<String,Object>> pendingDiscounts(OperationWorkflow.Actor a){
  a.require("m19:read");
  return core.scoped(a,()->core.jdbc.queryForList("SELECT c.charge_id AS \"chargeId\",c.account_id AS \"accountId\",ac.patient_ref AS \"patientRef\","+BillingCore.customer("ac")+"c.charge_code AS \"chargeCode\",c.description,c.quantity,c.currency,"+
   "c.unit_price_minor AS \"unitPriceMinor\",c.discount_requested_minor AS \"discountRequestedMinor\",c.discount_request_basis AS \"discountRequestBasis\",c.discount_requested_at AS \"requestedAt\",c.discount_requested_by AS \"requestedBy\",c.version,"+
   "(c.discount_requested_by=?) AS \"requestedByMe\",(c.created_by=?) AS \"capturedByMe\",(medicuria_operations.hospital_setting(c.cell_id,c.facility_id,'M19','discount_needs_second_person',1)=0) AS \"ownDecisionAllowed\" "+
   "FROM medicuria_operations.m19_charges c JOIN medicuria_operations.m19_accounts ac ON ac.cell_id=c.cell_id AND ac.facility_id=c.facility_id AND ac.account_id=c.account_id "+
   "WHERE c.cell_id=? AND c.facility_id=? AND c.status='CALCULATED' AND c.discount_request_status='PENDING' ORDER BY c.discount_requested_at,c.charge_id LIMIT 200",
   a.actor(),a.actor(),a.cell(),a.facility()));
 }
 /** CALCULATED -> POSTED with the balanced journal (Dr patient receivable; Cr revenue and tax payable). */
 public Map<String,Object> post(Cmd c,UUID chargeId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:post");
  Body b=Body.of(raw,"expectedVersion");
  return core.command(c,BillingCore.fingerprint("charge.post","id",chargeId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> ch=charge(a,chargeId,true);
   expectVersion(ch,b);
   if(!"CALCULATED".equals(ch.get("status")))throw BillingException.conflict("invalid_state");
   if("PENDING".equals(ch.get("discount_request_status")))throw BillingException.conflict("discount_decision_pending");
   long net=((Number)ch.get("net_minor")).longValue(),tax=((Number)ch.get("tax_minor")).longValue();
   String recv=core.systemAccount(a,"PATIENT_RECEIVABLE");
   String rev=core.jdbc.queryForObject("SELECT revenue_account_code FROM medicuria_operations.m19_charge_codes WHERE cell_id=? AND facility_id=? AND code=?",String.class,a.cell(),a.facility(),ch.get("charge_code"));
   List<Line> lines=new ArrayList<>(List.of(new Line(recv,net+tax,0)));
   if(net>0)lines.add(new Line(rev,0,net));
   if(tax>0)lines.add(new Line(core.systemAccount(a,"TAX_PAYABLE"),0,tax));
   core.post(a,"CHARGE_POST","CHARGE",chargeId,(String)ch.get("currency"),null,lines);
   core.jdbc.update("UPDATE medicuria_operations.m19_charges SET status='POSTED',posted_by=?,posted_at=clock_timestamp(),version=version+1 WHERE cell_id=? AND facility_id=? AND charge_id=?",
    a.actor(),a.cell(),a.facility(),chargeId);
   core.event(c,"CHARGE",chargeId,"POSTED","CALCULATED","POSTED","m19.charge.posted",
    Map.of("accountId",ch.get("account_id").toString(),"netMinor",net,"taxMinor",tax,"currency",ch.get("currency").toString()));
   return Map.of("chargeId",chargeId.toString(),"status","POSTED","version",((Number)ch.get("version")).longValue()+1);
  });
 }
 /** Takes back a charge that is only CALCULATED: it never reached the ledger, so there is no journal to mirror.
  * Reverses a POSTED charge with a mirror journal (lineage kept). A charge already INVOICED on a DRAFT invoice (fault 11) is
  * first taken off that draft (the draft's totals fall by its net and tax; its printed lines are append-only history), then
  * reversed the same way. A charge on an ISSUED invoice is removed by a credit note instead ({@link #creditNote}). */
 public Map<String,Object> reverseCharge(Cmd c,UUID chargeId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:reverse_charge");
  Body b=Body.of(raw,"reason","expectedVersion");
  return core.command(c,BillingCore.fingerprint("charge.reverse","id",chargeId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> ch=charge(a,chargeId,true);
   expectVersion(ch,b);
   String before="CALCULATED".equals(ch.get("status"))?"CALCULATED":"POSTED";
   if("INVOICED".equals(ch.get("status"))){
    Map<String,Object> inv=lockInvoice(a,(UUID)ch.get("invoice_id"));
    if(!"DRAFT".equals(inv.get("status")))throw BillingException.conflict("charge_on_issued_invoice_use_credit_note");
    core.jdbc.update("UPDATE medicuria_operations.m19_invoices SET subtotal_minor=subtotal_minor-?,tax_minor=tax_minor-?,total_minor=total_minor-?,version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=?",
     ch.get("net_minor"),ch.get("tax_minor"),((Number)ch.get("net_minor")).longValue()+((Number)ch.get("tax_minor")).longValue(),a.cell(),a.facility(),ch.get("invoice_id"));
    core.jdbc.update("UPDATE medicuria_operations.m19_charges SET status='POSTED',invoice_id=NULL,version=version+1 WHERE cell_id=? AND facility_id=? AND charge_id=?",
     a.cell(),a.facility(),chargeId);
    ch=charge(a,chargeId,true);
   }
   if(!before.equals(ch.get("status")))throw BillingException.conflict("invalid_state");
   if(before.equals("POSTED")){
   UUID orig=core.jdbc.queryForObject("SELECT journal_id FROM medicuria_operations.m19_journals WHERE cell_id=? AND facility_id=? AND source_type='CHARGE' AND source_id=? AND kind='CHARGE_POST'",
    UUID.class,a.cell(),a.facility(),chargeId);
   List<Line> mirror=core.jdbc.query("SELECT account_code,debit_minor,credit_minor FROM medicuria_operations.m19_journal_lines WHERE cell_id=? AND facility_id=? AND journal_id=? ORDER BY line_no",
    (rs,i)->new Line(rs.getString(1),rs.getLong(3),rs.getLong(2)),a.cell(),a.facility(),orig);
   core.post(a,"CHARGE_REVERSAL","CHARGE",chargeId,(String)ch.get("currency"),orig,mirror);
   }
   core.jdbc.update("UPDATE medicuria_operations.m19_charges SET status='REVERSED',reversed_by=?,reversed_at=clock_timestamp(),reverse_reason=?,version=version+1 WHERE cell_id=? AND facility_id=? AND charge_id=?",
    a.actor(),b.text("reason",240),a.cell(),a.facility(),chargeId);
   core.event(c,"CHARGE",chargeId,"REVERSED",before,"REVERSED","m19.charge.reversed",Map.of("accountId",ch.get("account_id").toString()));
   clearance.recalculate(c,(UUID)ch.get("account_id"));
   return Map.of("chargeId",chargeId.toString(),"status","REVERSED");
  });
 }
 /** Every charge of an account (at most 1000), with its discount request and whether the caller asked for it. Needs m19:read. */
 public List<Map<String,Object>> charges(OperationWorkflow.Actor a,UUID accountId){
  a.require("m19:read");
  return core.scoped(a,()->core.jdbc.queryForList("SELECT charge_id AS \"chargeId\",charge_code AS \"chargeCode\",description,quantity,currency,unit_price_minor AS \"unitPriceMinor\","+
   "discount_minor AS \"discountMinor\",discount_basis_ref AS \"discountBasisRef\",tax_code AS \"taxCode\",tax_rate_bp AS \"taxRateBp\",net_minor AS \"netMinor\",tax_minor AS \"taxMinor\","+
   "source_kind AS \"sourceKind\",source_ref AS \"sourceRef\",notes,status,invoice_id AS \"invoiceId\",version,created_at AS \"createdAt\","+
   "discount_request_status AS \"discountRequestStatus\",discount_requested_minor AS \"discountRequestedMinor\",discount_request_basis AS \"discountRequestBasis\","+
   "discount_decision_note AS \"discountDecisionNote\",(discount_requested_by=?) AS \"discountRequestedByMe\",(created_by=?) AS \"capturedByMe\" "+
   "FROM medicuria_operations.m19_charges WHERE cell_id=? AND facility_id=? AND account_id=? ORDER BY created_at,charge_id LIMIT 1000",a.actor(),a.actor(),a.cell(),a.facility(),accountId));
 }

 // ------------------------------------------------------------------ invoices
 /** Collect every POSTED, uninvoiced charge of the account into a DRAFT invoice (charges become INVOICED). */
 public Map<String,Object> draftInvoice(Cmd c,UUID accountId){return draftInvoice(c,accountId,null,null);}
 /**
  * Puts every POSTED charge of an open account on one DRAFT invoice and marks the charges INVOICED. Needs m19:invoice; one draft per account
  * at a time. The lines copy the price and the tax of the charge, so a later tariff change never alters this bill.
  */
 public Map<String,Object> draftInvoice(Cmd c,UUID accountId,UUID billToPayerRef,java.sql.Date dueDate){
  OperationWorkflow.Actor a=c.actor();a.require("m19:invoice");
  return core.command(c,BillingCore.fingerprint("invoice.draft","id",accountId),()->{
   Map<String,Object> acc=account(a,accountId,true);
   if(!"OPEN".equals(acc.get("status")))throw BillingException.conflict("account_closed");
   List<Map<String,Object>> charges=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_charges WHERE cell_id=? AND facility_id=? AND account_id=? AND status='POSTED' ORDER BY created_at,charge_id FOR UPDATE",
    a.cell(),a.facility(),accountId);
   if(charges.isEmpty())throw BillingException.conflict("no_postable_charges");
   long sub=0,tax=0;for(Map<String,Object> ch:charges){sub+=((Number)ch.get("net_minor")).longValue();tax+=((Number)ch.get("tax_minor")).longValue();}
   UUID id=UUID.randomUUID();
   try{
    core.jdbc.update("INSERT INTO medicuria_operations.m19_invoices(cell_id,facility_id,invoice_id,account_id,currency,subtotal_minor,tax_minor,total_minor,drafted_by,bill_to_payer_ref,due_date) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
     a.cell(),a.facility(),id,accountId,acc.get("currency"),sub,tax,sub+tax,a.actor(),billToPayerRef,dueDate);
   }catch(org.springframework.dao.DuplicateKeyException e){throw BillingException.conflict("draft_invoice_exists");}
   int n=1;
   for(Map<String,Object> ch:charges){
    core.jdbc.update("INSERT INTO medicuria_operations.m19_invoice_lines(cell_id,facility_id,invoice_id,line_no,charge_id,description,quantity,unit_price_minor,discount_minor,tax_code,tax_rate_bp,net_minor,tax_minor) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
     a.cell(),a.facility(),id,n++,ch.get("charge_id"),ch.get("description"),ch.get("quantity"),ch.get("unit_price_minor"),ch.get("discount_minor"),ch.get("tax_code"),ch.get("tax_rate_bp"),ch.get("net_minor"),ch.get("tax_minor"));
    core.jdbc.update("UPDATE medicuria_operations.m19_charges SET status='INVOICED',invoice_id=?,version=version+1 WHERE cell_id=? AND facility_id=? AND charge_id=?",id,a.cell(),a.facility(),ch.get("charge_id"));
   }
   core.event(c,"INVOICE",id,"DRAFTED",null,"DRAFT",null,Map.of("totalMinor",sub+tax,"lines",charges.size()));
   return Map.of("invoiceId",id.toString(),"status","DRAFT","subtotalMinor",sub,"taxMinor",tax,"totalMinor",sub+tax,"version",1);
  });
 }
 /** The hospital's choice (invoice_issue_needs_second_person = 0): the person who drafted an invoice may also issue it. PostgreSQL reads the same setting (V1664). */
 private boolean drafterMayIssue(OperationWorkflow.Actor a){return org.medicuria.operations.FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19","invoice_issue_needs_second_person")==0;}
 /** Issues a draft and assigns the gap-free invoice number. Somebody other than the drafter, unless the hospital allows one person; the audit then says so. */
 public Map<String,Object> issueInvoice(Cmd c,UUID invoiceId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:issue");
  Body b=Body.of(raw,"expectedVersion");
  return core.command(c,BillingCore.fingerprint("invoice.issue","id",invoiceId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> inv=lockInvoice(a,invoiceId);expectVersion(inv,b);
   if(!"DRAFT".equals(inv.get("status")))throw BillingException.conflict("invalid_state");
   boolean alone=a.actor().equals(inv.get("drafted_by"));
   if(alone&&!drafterMayIssue(a))throw BillingException.denied("maker_checker_violation");
   long number=core.nextNumber(a,"INVOICE");
   core.jdbc.update("UPDATE medicuria_operations.m19_invoices SET status='ISSUED',invoice_number=?,issued_by=?,issued_at=clock_timestamp(),version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=?",
    number,a.actor(),a.cell(),a.facility(),invoiceId);
   Map<String,Object> p=new LinkedHashMap<>();
   p.put("invoiceNumber",number);p.put("accountId",inv.get("account_id").toString());p.put("currency",inv.get("currency").toString());
   p.put("totalMinor",inv.get("total_minor"));
   Map<String,Object> acc=account(a,(UUID)inv.get("account_id"),false);
   // The bill of a counter sale names its sale, never a patient (V1900).
   if(sale(acc)){p.put("accountKind",CounterSaleService.KIND);p.put("saleId",acc.get("patient_ref").toString());}
   else p.put("patientRef",acc.get("patient_ref").toString());
   if(acc.get("encounter_ref")!=null)p.put("encounterRef",acc.get("encounter_ref").toString());
   core.event(c,"INVOICE",invoiceId,"ISSUED","DRAFT","ISSUED","m19.invoice.issued",p);
   if(alone)core.event(c,"INVOICE",invoiceId,"INVOICE_ISSUED_WITHOUT_SECOND_PERSON","DRAFT","ISSUED",null,Map.of("invoiceNumber",number));
   return Map.of("invoiceId",invoiceId.toString(),"status","ISSUED","invoiceNumber",number,"version",((Number)inv.get("version")).longValue()+1);
  });
 }
 /** Governed M19 setting: 1 (as drawn) = posted charges and drafts are on the cashier desk at once; 0 = only a bill a second person issued. */
 static final String CASHIER_COLLECTS_SETTING="cashier_collects_posted_charges";
 /** True when the hospital lets the cashier collect posted charges directly. Call inside a scoped transaction. */
 static boolean cashierCollects(BillingCore core,OperationWorkflow.Actor a){
  return org.medicuria.operations.FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19",CASHIER_COLLECTS_SETTING)==1;
 }
 /** Governed M19 settings, both 1 as shipped: a cashier may collect a bill holding a charge they posted themselves (audited); charges captured
  *  automatically at the approved tariff are on the cashier desk without a person posting them first. */
 static final String OWN_POSTED_SETTING="cashier_collects_own_posted_charges",READY_SETTING="automatic_charges_go_to_cashier";
 static boolean readyForCashier(BillingCore core,OperationWorkflow.Actor a){
  return cashierCollects(core,a)&&org.medicuria.operations.FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19",READY_SETTING)==1;
 }
 /**
  * Makes what an account still owes payable, at the moment the cashier takes the money (drawing 1: a posted charge is on the cashier desk at once).
  * Posted charges go on the account's draft (or on a new one drafted by the billing service principal, since every amount is the approved tariff's)
  * and the cashier issues it, in one transaction. The two-person rule stays: {@link #issueInvoice} needs m19:issue and refuses whoever drafted the
  * invoice. A cashier who posted one of the charges added here may still collect it, which is audited; a hospital that sets {@value #OWN_POSTED_SETTING} to 0 has
  * another person collect it. Automatic charges that wait only for posting are posted here by the billing service, so a discount stays possible until now. {@code expectedMinor} is the amount the cashier saw; when it is no
  * longer what is owed, nothing is issued and the screen reads the bill again. No money is taken here: that stays the ordinary payment.
  */
 public Map<String,Object> payableInvoice(Cmd c,UUID accountId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:cashier");
  Body b=Body.of(raw,"expectedMinor");Long expected=b.optMinor("expectedMinor");
  return core.command(c,BillingCore.fingerprint("account.payable","id",accountId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> acc=account(a,accountId,true);
   if(!"OPEN".equals(acc.get("status")))throw BillingException.conflict("account_closed");
   boolean collects=cashierCollects(core,a);
   Map<String,Object> draft=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_invoices WHERE cell_id=? AND facility_id=? AND account_id=? AND status='DRAFT' FOR UPDATE",
    a.cell(),a.facility(),accountId).stream().findFirst().orElse(null);
   // Without the setting only the consultation fee, which the service drafts for the cashier, is issued here; every other bill waits for billing.
   if(draft!=null&&!collects&&!ConsultationFeeService.FEE_PRINCIPAL.equals(draft.get("drafted_by")))throw BillingException.conflict("bill_not_issued");
   // A draft billed to an insurer or another payer is not the patient's to pay.
   if(draft!=null&&draft.get("bill_to_payer_ref")!=null)throw BillingException.conflict("draft_invoice_for_payer");
   if(readyForCashier(core,a))for(UUID ready:core.jdbc.queryForList("SELECT c.charge_id FROM medicuria_operations.m19_charges c WHERE c.cell_id=? AND c.facility_id=? AND c.account_id=? AND "+ChargeCaptureService.READY+" ORDER BY c.created_at,c.charge_id FOR UPDATE",
     UUID.class,a.cell(),a.facility(),accountId))post(new Cmd(ConsultationFeeService.principal(a.cell(),a.facility()),payableId(c,"post|"+ready)),ready,Map.of());
   List<Map<String,Object>> posted=!collects?List.of():core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_charges WHERE cell_id=? AND facility_id=? AND account_id=? AND status='POSTED' ORDER BY created_at,charge_id FOR UPDATE",
    a.cell(),a.facility(),accountId);
   if(draft==null&&posted.isEmpty())throw BillingException.conflict("nothing_to_bill");
   long total=draft==null?0:((Number)draft.get("total_minor")).longValue();
   int own=0;
   for(Map<String,Object> ch:posted){
    if(a.actor().equals(ch.get("posted_by")))own++;
    total+=((Number)ch.get("net_minor")).longValue()+((Number)ch.get("tax_minor")).longValue();
   }
   if(own>0&&org.medicuria.operations.FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19",OWN_POSTED_SETTING)!=1)throw BillingException.denied("maker_checker_violation");
   if(total<=0)throw BillingException.conflict("nothing_to_bill");
   if(expected!=null&&expected!=total)throw BillingException.conflict("bill_changed");
   UUID invoice;
   if(draft==null)invoice=UUID.fromString(draftInvoice(new Cmd(ConsultationFeeService.principal(a.cell(),a.facility()),payableId(c,"draft")),accountId).get("invoiceId").toString());
   else{invoice=(UUID)draft.get("invoice_id");if(!posted.isEmpty())addToDraft(c,invoice,posted);}
   if(own>0)core.event(c,"INVOICE",invoice,"OWN_CHARGES_COLLECTED","DRAFT","DRAFT",null,Map.of("charges",own));
   long version=((Number)lockInvoice(a,invoice).get("version")).longValue();
   Map<String,Object> issued=issueInvoice(new Cmd(a,payableId(c,"issue")),invoice,Map.of("expectedVersion",version));
   return Map.of("accountId",accountId.toString(),"invoiceId",invoice.toString(),"status","ISSUED","invoiceNumber",issued.get("invoiceNumber"),"totalMinor",total);
  });
 }
 private static UUID payableId(Cmd c,String step){
  return UUID.nameUUIDFromBytes(("m19-payable|"+c.actor().actor()+"|"+c.id()+"|"+step).getBytes(java.nio.charset.StandardCharsets.UTF_8));
 }
 /** Adds posted charges to an existing DRAFT: new lines and higher totals; the lines already there are never changed. The caller holds the row locks. */
 private void addToDraft(Cmd c,UUID invoice,List<Map<String,Object>> charges){
  OperationWorkflow.Actor a=c.actor();
  int n=core.jdbc.queryForObject("SELECT COALESCE(max(line_no),0)+1 FROM medicuria_operations.m19_invoice_lines WHERE cell_id=? AND facility_id=? AND invoice_id=?",Integer.class,a.cell(),a.facility(),invoice);
  long sub=0,tax=0;
  for(Map<String,Object> ch:charges){
   sub+=((Number)ch.get("net_minor")).longValue();tax+=((Number)ch.get("tax_minor")).longValue();
   core.jdbc.update("INSERT INTO medicuria_operations.m19_invoice_lines(cell_id,facility_id,invoice_id,line_no,charge_id,description,quantity,unit_price_minor,discount_minor,tax_code,tax_rate_bp,net_minor,tax_minor) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),invoice,n++,ch.get("charge_id"),ch.get("description"),ch.get("quantity"),ch.get("unit_price_minor"),ch.get("discount_minor"),ch.get("tax_code"),ch.get("tax_rate_bp"),ch.get("net_minor"),ch.get("tax_minor"));
   core.jdbc.update("UPDATE medicuria_operations.m19_charges SET status='INVOICED',invoice_id=?,version=version+1 WHERE cell_id=? AND facility_id=? AND charge_id=?",invoice,a.cell(),a.facility(),ch.get("charge_id"));
  }
  core.jdbc.update("UPDATE medicuria_operations.m19_invoices SET subtotal_minor=subtotal_minor+?,tax_minor=tax_minor+?,total_minor=total_minor+?,version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=?",
   sub,tax,sub+tax,a.cell(),a.facility(),invoice);
  core.event(c,"INVOICE",invoice,"LINES_ADDED","DRAFT","DRAFT",null,Map.of("addedMinor",sub+tax,"lines",charges.size()));
 }
 /** Cancel a DRAFT, or an ISSUED invoice with no payment, payer allocation or in-flight payment; charges return to POSTED. */
 public Map<String,Object> cancelInvoice(Cmd c,UUID invoiceId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:cancel_invoice");
  Body b=Body.of(raw,"reason","expectedVersion");
  return core.command(c,BillingCore.fingerprint("invoice.cancel","id",invoiceId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> inv=lockInvoice(a,invoiceId);expectVersion(inv,b);
   String st=(String)inv.get("status");
   if(!st.equals("DRAFT")&&!st.equals("ISSUED"))throw BillingException.conflict("invalid_state");
   boolean sale=sale(account(a,(UUID)inv.get("account_id"),false));
   if(sale){
    MoneyHands.require(core,a,MoneyHands.SALE_CANCEL);
    if(CounterSaleService.secondPerson(core,a))throw BillingException.conflict(CounterSaleService.CANCEL_NEEDS_SECOND);
   }
   long busy=core.jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND invoice_id=? AND status IN('INITIATED','UNKNOWN_PENDING_LOOKUP','CONFIRMED')",
    Long.class,a.cell(),a.facility(),invoiceId)
    +core.jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m19_payer_allocations WHERE cell_id=? AND facility_id=? AND invoice_id=? AND status IN('ALLOCATED','SETTLED')",Long.class,a.cell(),a.facility(),invoiceId);
   noUsedDeposit(a,invoiceId);
   if(busy>0||((Number)inv.get("credited_minor")).longValue()>0)throw BillingException.conflict("invoice_has_settlement_activity");
   core.jdbc.update("UPDATE medicuria_operations.m19_charges SET status='POSTED',invoice_id=NULL,version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=? AND status='INVOICED'",a.cell(),a.facility(),invoiceId);
   core.jdbc.update("UPDATE medicuria_operations.m19_invoices SET status='CANCELLED',cancelled_by=?,cancelled_at=clock_timestamp(),cancel_reason=?,version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=?",
    a.actor(),b.text("reason",240),a.cell(),a.facility(),invoiceId);
   core.event(c,"INVOICE",invoiceId,"CANCELLED",st,"CANCELLED","m19.invoice.cancelled",Map.of("accountId",inv.get("account_id").toString()));
   if(sale)endSale(c,(UUID)inv.get("account_id"),b.text("reason",240));
   return Map.of("invoiceId",invoiceId.toString(),"status","CANCELLED");
  });
 }
 /** Is this account the bill of a pharmacy counter sale (V1900), and not a patient's? */
 private static boolean sale(Map<String,Object> account){return CounterSaleService.KIND.equals(account.get("account_kind"));}
 private long salePayments(OperationWorkflow.Actor a,UUID invoice,String states){
  return core.jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND invoice_id=? AND status IN("+states+")",Long.class,a.cell(),a.facility(),invoice);
 }
 /**
  * Ends a counter sale that can no longer be cancelled because money came and went or a credit note stands on it: the service takes the rest off the bill
  * and the audit names the person who decided it. The caller has checked that nothing is paid and that this person may.
  */
 void creditRestOfSale(Cmd c,Map<String,Object> inv,String reason){
  OperationWorkflow.Actor a=c.actor();UUID invoice=(UUID)inv.get("invoice_id");
  creditNote(new Cmd(new OperationWorkflow.Actor(ChargeCaptureService.CAPTURE_PRINCIPAL,a.cell(),a.facility(),Set.of("m19:cancel_invoice")),payableId(c,"sale-credit|"+invoice)),invoice,
   Map.of("amountMinor",((Number)inv.get("total_minor")).longValue()-((Number)inv.get("credited_minor")).longValue(),"reason",reason));
  core.event(c,"ACCOUNT",(UUID)inv.get("account_id"),"COUNTER_SALE_CANCELLED","OPEN","OPEN",null,Map.of("invoiceId",invoice.toString(),"reason",reason));
 }
 /**
  * A cancelled counter sale is over: nobody comes back to pay it. Its charges, back to POSTED, are reversed in the books by the person who cancelled and
  * the account is closed, in the same transaction. Otherwise the cashier would be asked again for a sale that no longer exists.
  */
 private void endSale(Cmd c,UUID accountId,String reason){
  OperationWorkflow.Actor a=c.actor(),hands=new OperationWorkflow.Actor(a.actor(),a.cell(),a.facility(),Set.of("m19:reverse_charge","m19:invoice"));
  for(UUID charge:core.jdbc.queryForList("SELECT charge_id FROM medicuria_operations.m19_charges WHERE cell_id=? AND facility_id=? AND account_id=? AND status='POSTED' ORDER BY created_at,charge_id",UUID.class,a.cell(),a.facility(),accountId))
   reverseCharge(new Cmd(hands,payableId(c,"sale-reverse|"+charge)),charge,Map.of("reason",reason));
  closeAccount(new Cmd(hands,payableId(c,"sale-close")),accountId);
 }
 /** Re-evaluates settlement after paid/payer-settled changed: SETTLED when fully covered, back to ISSUED if a refund reopened it. */
 void reconcile(Cmd c,UUID invoiceId){
  OperationWorkflow.Actor a=c.actor();
  Map<String,Object> inv=core.jdbc.queryForMap("SELECT status,total_minor,paid_minor,payer_settled_minor,credited_minor,version FROM medicuria_operations.m19_invoices WHERE cell_id=? AND facility_id=? AND invoice_id=?",a.cell(),a.facility(),invoiceId);
  boolean covered=((Number)inv.get("paid_minor")).longValue()+((Number)inv.get("payer_settled_minor")).longValue()+((Number)inv.get("credited_minor")).longValue()==((Number)inv.get("total_minor")).longValue();
  String st=(String)inv.get("status");
  if(covered&&"ISSUED".equals(st)){
   core.jdbc.update("UPDATE medicuria_operations.m19_invoices SET status='SETTLED',settled_at=clock_timestamp(),version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=?",a.cell(),a.facility(),invoiceId);
   core.event(c,"INVOICE",invoiceId,"SETTLED","ISSUED","SETTLED","m19.invoice.settled",Map.of("totalMinor",inv.get("total_minor")));
  }else if(!covered&&"SETTLED".equals(st)){
   core.jdbc.update("UPDATE medicuria_operations.m19_invoices SET status='ISSUED',settled_at=NULL,version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=?",a.cell(),a.facility(),invoiceId);
   core.event(c,"INVOICE",invoiceId,"REOPENED","SETTLED","ISSUED","m19.invoice.reopened",Map.of());
  }
 }
 /** Invoices of the facility, newest first. Needs m19:read. */
 public List<Map<String,Object>> invoices(OperationWorkflow.Actor a,String status,int limit){return invoices(a,status,null,0,limit);}
 /** The same list, one page at a time; {@code q} as in {@link #accounts(OperationWorkflow.Actor,String,String,int,int)}. */
 public List<Map<String,Object>> invoices(OperationWorkflow.Actor a,String status,String q,int offset,int limit){
  a.require("m19:read");page(offset,limit);String find=search(q);
  return core.scoped(a,()->searched(a,"INVOICES",find,core.jdbc.queryForList(INVOICE_SQL+"WHERE i.cell_id=? AND i.facility_id=? AND (?::text IS NULL OR i.status=?) "+
   "AND (?::text IS NULL OR strpos(i.invoice_number::text,?)>0 OR ? IN(a.encounter_ref::text,a.visit_ref::text) OR "+PATIENT_NAMED+") ORDER BY i.drafted_at DESC,i.invoice_id LIMIT ? OFFSET ?",
   a.cell(),a.facility(),status,status,find,find,find,find,limit,offset)));
 }
 /** One invoice with its lines, payer shares and payments, for m19:read. A screen a person opens goes through {@link #openedInvoice}. */
 public Map<String,Object> invoiceDetail(OperationWorkflow.Actor a,UUID invoiceId){
  a.require("m19:read");
  return core.scoped(a,()->{
   List<Map<String,Object>> r=core.jdbc.queryForList(INVOICE_SQL+"WHERE i.cell_id=? AND i.facility_id=? AND i.invoice_id=?",a.cell(),a.facility(),invoiceId);
   if(r.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> out=new LinkedHashMap<>(r.getFirst());
   out.put("draftedByMe",a.actor().equals(out.get("draftedBy")));out.put("ownDecisionAllowed",drafterMayIssue(a));
   out.put("lines",core.jdbc.queryForList("SELECT line_no AS \"lineNo\",charge_id AS \"chargeId\",description,quantity,unit_price_minor AS \"unitPriceMinor\",discount_minor AS \"discountMinor\","+
    "tax_code AS \"taxCode\",tax_rate_bp AS \"taxRateBp\",net_minor AS \"netMinor\",tax_minor AS \"taxMinor\" FROM medicuria_operations.m19_invoice_lines WHERE cell_id=? AND facility_id=? AND invoice_id=? ORDER BY line_no",
    a.cell(),a.facility(),invoiceId));
   out.put("allocations",core.jdbc.queryForList("SELECT allocation_id AS \"allocationId\",payer_ref AS \"payerRef\",claim_ref AS \"claimRef\",amount_minor AS \"amountMinor\",status FROM medicuria_operations.m19_payer_allocations WHERE cell_id=? AND facility_id=? AND invoice_id=? ORDER BY allocated_at",
    a.cell(),a.facility(),invoiceId));
   out.put("payments",core.jdbc.queryForList("SELECT payment_id AS \"paymentId\",tender_code AS \"tenderCode\",amount_minor AS \"amountMinor\",status,receipt_number AS \"receiptNumber\" FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND invoice_id=? ORDER BY created_at",
    a.cell(),a.facility(),invoiceId));
   return out;
  });
 }

 // ------------------------------------------------------------------ disputes
 /**
  * Marks an issued or settled invoice as disputed, with a reason. Needs m19:dispute; one open dispute per invoice. While it is open the
  * account is not cleared ({@link PaymentClearance}).
  */
 public Map<String,Object> raiseDispute(Cmd c,UUID invoiceId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:dispute");
  Body b=Body.of(raw,"reason");
  return core.command(c,BillingCore.fingerprint("dispute.raise","id",invoiceId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> inv=lockInvoice(a,invoiceId);
   if(!List.of("ISSUED","SETTLED").contains(inv.get("status")))throw BillingException.conflict("invalid_state");
   UUID id=UUID.randomUUID();
   try{
    core.jdbc.update("INSERT INTO medicuria_operations.m19_disputes(cell_id,facility_id,dispute_id,invoice_id,reason,raised_by) VALUES(?,?,?,?,?,?)",a.cell(),a.facility(),id,invoiceId,b.text("reason",240),a.actor());
   }catch(org.springframework.dao.DuplicateKeyException e){throw BillingException.conflict("dispute_already_open");}
   core.jdbc.update("UPDATE medicuria_operations.m19_invoices SET dispute_open=true,version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=?",a.cell(),a.facility(),invoiceId);
   core.event(c,"DISPUTE",id,"RAISED",null,"OPEN","m19.dispute.raised",Map.of("invoiceId",invoiceId.toString()));
   clearance.recalculateInvoice(c,invoiceId);
   return Map.of("disputeId",id.toString(),"status","OPEN");
  });
 }
 /** Resolution by a different actor (unless the hospital lets one person do both) with a recorded resolution reference. Any monetary adjustment is a separate refund/cancel. */
 public Map<String,Object> resolveDispute(Cmd c,UUID disputeId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:dispute_resolve");
  Body b=Body.of(raw,"outcome","resolutionRef");
  return core.command(c,BillingCore.fingerprint("dispute.resolve","id",disputeId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> d;
   try{d=core.jdbc.queryForMap("SELECT * FROM medicuria_operations.m19_disputes WHERE cell_id=? AND facility_id=? AND dispute_id=? FOR UPDATE",a.cell(),a.facility(),disputeId);}
   catch(EmptyResultDataAccessException e){throw BillingException.notFound("not_found");}
   String outcome=b.text("outcome",10);
   if(!outcome.equals("UPHELD")&&!outcome.equals("REJECTED"))throw BillingException.bad("invalid_outcome");
   if(!"OPEN".equals(d.get("status")))throw BillingException.conflict("invalid_state");
   boolean alone=core.alone(a,"dispute_needs_second_person",d.get("raised_by"),"maker_checker_violation");
   UUID invoiceId=(UUID)d.get("invoice_id");lockInvoice(a,invoiceId);
   core.jdbc.update("UPDATE medicuria_operations.m19_disputes SET status=?,resolved_by=?,resolved_at=clock_timestamp(),resolution_ref=?,version=version+1 WHERE cell_id=? AND facility_id=? AND dispute_id=?",
    outcome,a.actor(),b.text("resolutionRef",160),a.cell(),a.facility(),disputeId);
   core.jdbc.update("UPDATE medicuria_operations.m19_invoices SET dispute_open=false,version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=?",a.cell(),a.facility(),invoiceId);
   core.event(c,"DISPUTE",disputeId,"RESOLVED","OPEN",outcome,"m19.dispute.resolved",Map.of("invoiceId",invoiceId.toString(),"outcome",outcome));
   if(alone)core.decidedAlone(c,"DISPUTE",disputeId,outcome,"RESOLVED");
   clearance.recalculateInvoice(c,invoiceId);
   return Map.of("disputeId",disputeId.toString(),"status",outcome);
  });
 }
 /** Disputes of one invoice, or of all when none is named, newest first. Needs m19:read. */
 public List<Map<String,Object>> disputes(OperationWorkflow.Actor a,UUID invoiceId){
  a.require("m19:read");
  return core.scoped(a,()->core.jdbc.queryForList("SELECT dispute_id AS \"disputeId\",invoice_id AS \"invoiceId\",reason,status,raised_at AS \"raisedAt\",resolved_at AS \"resolvedAt\",resolution_ref AS \"resolutionRef\" "+
   "FROM medicuria_operations.m19_disputes WHERE cell_id=? AND facility_id=? AND (?::uuid IS NULL OR invoice_id=?) ORDER BY raised_at DESC LIMIT 200",a.cell(),a.facility(),invoiceId,invoiceId));
 }

 // ------------------------------------------------------------------ ledger reads
 /** Cash and bank balances: ledger accounts whose code starts with a prefix of the cash_bank_account_prefixes setting (default SYSCOHADA
  *  52 and 57), debit less credit per account and currency. m19:read, or m19:cash_bank_read (director overview, read only, no patient data). */
 public List<Map<String,Object>> cashAndBank(OperationWorkflow.Actor a){
  if(!a.permissions().contains("m19:read"))a.require("m19:cash_bank_read");
  return core.scoped(a,()->{
   java.util.Set<String> prefixes=org.medicuria.operations.FacilitySettings.codes(core.jdbc,a.cell(),a.facility(),"M19","cash_bank_account_prefixes");
   if(prefixes.isEmpty())return List.<Map<String,Object>>of();
   String[] arr=prefixes.toArray(String[]::new);
   return core.jdbc.queryForList("SELECT j.currency,l.account_code AS \"accountCode\","+LedgerAccountNames.shown("x.name")+" AS name,sum(l.debit_minor)-sum(l.credit_minor) AS \"balanceMinor\" "+
    "FROM medicuria_operations.m19_journal_lines l JOIN medicuria_operations.m19_journals j ON j.cell_id=l.cell_id AND j.facility_id=l.facility_id AND j.journal_id=l.journal_id "+
    "JOIN medicuria_operations.m19_ledger_accounts x ON x.cell_id=l.cell_id AND x.facility_id=l.facility_id AND x.code=l.account_code "+
    "WHERE l.cell_id=? AND l.facility_id=? AND EXISTS(SELECT 1 FROM unnest(?::text[]) p WHERE l.account_code LIKE p||'%') "+
    "GROUP BY j.currency,l.account_code,x.name ORDER BY j.currency,l.account_code",a.cell(),a.facility(),arr);
  });
 }
 public List<Map<String,Object>> trialBalance(OperationWorkflow.Actor a){return trialBalance(a,null,null);}
 /** Debits and credits per account and currency. With a From day, what was posted before it comes as openingDebitMinor and openingCreditMinor. */
 public List<Map<String,Object>> trialBalance(OperationWorkflow.Actor a,String from,String to){
  a.require("m19:read");
  LedgerSpan span=span(a,from,to);
  if(span.from()!=null||span.until()!=null)return core.scoped(a,()->core.jdbc.queryForList("SELECT j.currency,l.account_code AS \"accountCode\","+LedgerAccountNames.shown("x.name")+" AS name,x.account_type AS \"accountType\","+
   (span.from()==null?"":"coalesce(sum(l.debit_minor) FILTER(WHERE j.posted_at<s.f),0) AS \"openingDebitMinor\",coalesce(sum(l.credit_minor) FILTER(WHERE j.posted_at<s.f),0) AS \"openingCreditMinor\",")+
   "coalesce(sum(l.debit_minor) FILTER(WHERE s.f IS NULL OR j.posted_at>=s.f),0) AS \"debitMinor\",coalesce(sum(l.credit_minor) FILTER(WHERE s.f IS NULL OR j.posted_at>=s.f),0) AS \"creditMinor\" "+
   "FROM (SELECT ?::timestamptz AS f,?::timestamptz AS u) s CROSS JOIN medicuria_operations.m19_journal_lines l JOIN medicuria_operations.m19_journals j ON j.cell_id=l.cell_id AND j.facility_id=l.facility_id AND j.journal_id=l.journal_id "+
   "JOIN medicuria_operations.m19_ledger_accounts x ON x.cell_id=l.cell_id AND x.facility_id=l.facility_id AND x.code=l.account_code "+
   "WHERE l.cell_id=? AND l.facility_id=? AND (s.u IS NULL OR j.posted_at<s.u) GROUP BY j.currency,l.account_code,x.name,x.account_type ORDER BY j.currency,l.account_code",
   span.from(),span.until(),a.cell(),a.facility()));
  // The whole ledger: a line has no currency, its journal has. While every journal is in one currency the lines are added up alone; only a hospital with two
  // reads the journal of each line. PostgreSQL runs one of the two parts. The accounts are named after the adding up.
  return core.scoped(a,()->core.jdbc.queryForList("WITH k AS MATERIALIZED (SELECT min(currency) AS lo,max(currency) AS hi FROM medicuria_operations.m19_journals WHERE cell_id=? AND facility_id=?),"+
   "t AS (SELECT (SELECT lo FROM k) AS currency,l.account_code,sum(l.debit_minor) AS debit,sum(l.credit_minor) AS credit FROM medicuria_operations.m19_journal_lines l "+
   "WHERE l.cell_id=? AND l.facility_id=? AND (SELECT lo=hi FROM k) GROUP BY l.account_code "+
   "UNION ALL SELECT j.currency,l.account_code,sum(l.debit_minor),sum(l.credit_minor) FROM medicuria_operations.m19_journal_lines l JOIN medicuria_operations.m19_journals j ON j.cell_id=l.cell_id AND j.facility_id=l.facility_id AND j.journal_id=l.journal_id "+
   "WHERE l.cell_id=? AND l.facility_id=? AND (SELECT lo<>hi FROM k) GROUP BY j.currency,l.account_code) "+
   "SELECT t.currency,t.account_code AS \"accountCode\","+LedgerAccountNames.shown("x.name")+" AS name,x.account_type AS \"accountType\",t.debit AS \"debitMinor\",t.credit AS \"creditMinor\" "+
   "FROM t JOIN medicuria_operations.m19_ledger_accounts x ON x.cell_id=? AND x.facility_id=? AND x.code=t.account_code ORDER BY t.currency,t.account_code",
   a.cell(),a.facility(),a.cell(),a.facility(),a.cell(),a.facility(),a.cell(),a.facility()));
 }
 public List<Map<String,Object>> journals(OperationWorkflow.Actor a,String sourceType,UUID sourceId){return journals(a,sourceType,sourceId,null,null);}
 /** Journals, newest first; optionally only one kind (CHARGE_POST, PAYMENT, REFUND, ...) or only journals with a line on one ledger account. */
 public List<Map<String,Object>> journals(OperationWorkflow.Actor a,String sourceType,UUID sourceId,String kind,String accountCode){
  return journals(a,sourceType,sourceId,kind,accountCode,null,null,0,200);
 }
 /** The same list for a From and To day, one page at a time (at most 200 journals). */
 public List<Map<String,Object>> journals(OperationWorkflow.Actor a,String sourceType,UUID sourceId,String kind,String accountCode,String from,String to,int offset,int limit){
  a.require("m19:read");limit(limit);
  if(offset<0)throw BillingException.bad("invalid_limit");
  LedgerSpan span=span(a,from,to);
  if(kind!=null&&!kind.matches("[A-Z_]{1,40}"))throw BillingException.bad("invalid_kind");
  if(accountCode!=null&&!accountCode.matches("[A-Za-z0-9_.:-]{1,40}"))throw BillingException.bad("invalid_accountCode");
  return core.scoped(a,()->{
   List<Map<String,Object>> rows=core.jdbc.queryForList("SELECT j.journal_id AS \"journalId\",j.journal_id AS \"entryId\",j.kind,j.source_type AS \"sourceType\",j.source_id AS \"sourceId\",j.currency,j.reverses_journal_id AS \"reversesJournalId\",j.posted_by AS \"postedBy\",j.posted_at AS \"postedAt\","+
    // Why this entry takes no reversing entry from this reader; null when it does (the same rules as LedgerReportService.reverseJournal).
    "CASE WHEN j.reverses_journal_id IS NOT NULL THEN 'IS_REVERSAL' WHEN j.kind<>'MANUAL_JOURNAL' THEN 'OTHER_DOCUMENT' "+
    "WHEN EXISTS(SELECT 1 FROM medicuria_operations.m19_journals r WHERE r.cell_id=j.cell_id AND r.facility_id=j.facility_id AND r.reverses_journal_id=j.journal_id) THEN 'REVERSED' "+
    "WHEN j.posted_by=? THEN 'SAME_PERSON' END AS \"reversalBlock\","+
    // Ticked in a finished reconciliation of the account asked for; null when no account was named, because an entry is cleared per account.
    "CASE WHEN ?::text IS NOT NULL THEN EXISTS(SELECT 1 FROM medicuria_operations.m19_reconciliations rc WHERE rc.cell_id=j.cell_id AND rc.facility_id=j.facility_id AND rc.account_code=? AND rc.status='CLOSED' AND j.journal_id=ANY(rc.cleared_entry_ids)) END AS \"cleared\" "+
    "FROM medicuria_operations.m19_journals j WHERE j.cell_id=? AND j.facility_id=? AND (?::text IS NULL OR j.source_type=?) AND (?::uuid IS NULL OR j.source_id=?) "+
    "AND (?::text IS NULL OR j.kind=?) AND (?::text IS NULL OR EXISTS(SELECT 1 FROM medicuria_operations.m19_journal_lines l WHERE l.cell_id=j.cell_id AND l.facility_id=j.facility_id AND l.journal_id=j.journal_id AND l.account_code=?)) "+
    "AND (?::timestamptz IS NULL OR j.posted_at>=?::timestamptz) AND (?::timestamptz IS NULL OR j.posted_at<?::timestamptz) "+
    "ORDER BY j.posted_at DESC,j.journal_id LIMIT ? OFFSET ?",
    a.actor(),accountCode,accountCode,a.cell(),a.facility(),sourceType,sourceType,sourceId,sourceId,kind,kind,accountCode,accountCode,span.from(),span.from(),span.until(),span.until(),limit,offset);
   return withLines(a,rows);
  });
 }
 /** Adds each journal's lines as a JSON array [{lineNo,accountCode,debitMinor,creditMinor}], in line order (one query for the whole page). */
 List<Map<String,Object>> withLines(OperationWorkflow.Actor a,List<Map<String,Object>> journals){
  if(journals.isEmpty())return journals;
  Map<UUID,List<Map<String,Object>>> byJournal=new LinkedHashMap<>();
  List<Map<String,Object>> out=new ArrayList<>(journals.size());
  for(Map<String,Object> j:journals){
   Map<String,Object> m=new LinkedHashMap<>(j);List<Map<String,Object>> lines=new ArrayList<>();
   m.put("lines",lines);byJournal.put((UUID)j.get("journalId"),lines);out.add(m);
  }
  StringBuilder ids=new StringBuilder("{");
  for(UUID id:byJournal.keySet()){if(ids.length()>1)ids.append(',');ids.append(id);}
  ids.append('}');
  core.jdbc.query("SELECT journal_id,line_no,account_code,debit_minor,credit_minor FROM medicuria_operations.m19_journal_lines WHERE cell_id=? AND facility_id=? AND journal_id=ANY(?::uuid[]) ORDER BY journal_id,line_no",
   rs->{
    Map<String,Object> l=new LinkedHashMap<>();
    l.put("lineNo",rs.getInt(2));l.put("accountCode",rs.getString(3));l.put("debitMinor",rs.getLong(4));l.put("creditMinor",rs.getLong(5));
    byJournal.get(rs.getObject(1,UUID.class)).add(l);
   },a.cell(),a.facility(),ids.toString());
  return out;
 }

 // ------------------------------------------------------------------ BillingLedgerPort (M20)
 private InvoiceView view(Map<String,Object> m){
  return new InvoiceView((UUID)m.get("invoiceId"),(UUID)m.get("accountId"),(UUID)m.get("patientRef"),(UUID)m.get("encounterRef"),(String)m.get("status"),
   m.get("invoiceNumber")==null?null:((Number)m.get("invoiceNumber")).longValue(),m.get("currency").toString(),((Number)m.get("totalMinor")).longValue(),
   ((Number)m.get("paidMinor")).longValue(),((Number)m.get("payerAllocatedMinor")).longValue(),((Number)m.get("payerSettledMinor")).longValue(),
   ((Number)m.get("patientDueMinor")).longValue(),(Boolean)m.get("disputeOpen"),((Number)m.get("version")).longValue());
 }
 @Override public InvoiceView invoice(OperationWorkflow.Actor a,UUID invoiceId){
  a.require("m19:read");
  return core.scoped(a,()->{
   List<Map<String,Object>> r=core.jdbc.queryForList(INVOICE_SQL+"WHERE i.cell_id=? AND i.facility_id=? AND i.invoice_id=?",a.cell(),a.facility(),invoiceId);
   if(r.isEmpty())throw BillingException.notFound("not_found");
   return view(r.getFirst());
  });
 }
 @Override public List<InvoiceView> invoicesForAccount(OperationWorkflow.Actor a,UUID accountId){
  a.require("m19:read");
  return core.scoped(a,()->core.jdbc.queryForList(INVOICE_SQL+"WHERE i.cell_id=? AND i.facility_id=? AND i.account_id=? ORDER BY i.drafted_at",a.cell(),a.facility(),accountId).stream().map(this::view).toList());
 }
 private AllocationView alloc(Map<String,Object> m){
  return new AllocationView((UUID)m.get("allocation_id"),(UUID)m.get("invoice_id"),(String)m.get("payer_ref"),(String)m.get("claim_ref"),((Number)m.get("amount_minor")).longValue(),
   m.get("currency").toString(),(String)m.get("business_key"),(String)m.get("status"),(String)m.get("settlement_ref"),((Number)m.get("version")).longValue());
 }
 @Override public List<AllocationView> allocationsForInvoice(OperationWorkflow.Actor a,UUID invoiceId){
  a.require("m19:read");
  return core.scoped(a,()->core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_payer_allocations WHERE cell_id=? AND facility_id=? AND invoice_id=? ORDER BY allocated_at",a.cell(),a.facility(),invoiceId).stream().map(this::alloc).toList());
 }
 /** Billing an insurer's share, or giving it back to the patient's bill: the insurance service (m19:payer) or a job of the hospital (m19:payer_share). Settling one stays m19:payer. */
 static void requireShare(OperationWorkflow.Actor a){if(!a.permissions().contains("m19:payer_share"))a.require("m19:payer");}
 @Override public AllocationView allocatePayerShare(Cmd c,UUID invoiceId,String payerRef,String claimRef,long amountMinor,String businessKey){
  return allocatePayerShare(c,invoiceId,payerRef,claimRef,amountMinor,businessKey,null);
 }
 /** {@code rule}: for a share typed by a person, compares it with the agreed one ({@link AgreedShare}); given the invoice total, inside the transaction. */
 public AllocationView allocatePayerShare(Cmd c,UUID invoiceId,String payerRef,String claimRef,long amountMinor,String businessKey,java.util.function.LongFunction<AgreedShare.Check> rule){
  OperationWorkflow.Actor a=c.actor();requireShare(a);
  if(payerRef==null||payerRef.isBlank()||payerRef.length()>120)throw BillingException.bad("invalid_payerRef");
  if(claimRef!=null&&(claimRef.isBlank()||claimRef.length()>120))throw BillingException.bad("invalid_claimRef");
  if(businessKey==null||businessKey.isBlank()||businessKey.length()>120)throw BillingException.bad("invalid_businessKey");
  if(amountMinor<=0)throw BillingException.bad("invalid_amountMinor");
  String req=BillingCore.fingerprint("payer.allocate","invoice",invoiceId,"payer",payerRef,"claim",claimRef,"amount",amountMinor,"bk",businessKey);
  Map<String,Object> out=core.command(c,req,()->{
   Map<String,Object> inv=lockInvoice(a,invoiceId);
   // stable business key: a repeat (e.g. after a lost response) returns the original allocation
   Map<String,Object> existing=row("SELECT * FROM medicuria_operations.m19_payer_allocations WHERE cell_id=? AND facility_id=? AND business_key=?",a,businessKey);
   if(existing!=null){
    if(!invoiceId.equals(existing.get("invoice_id"))||!payerRef.equals(existing.get("payer_ref"))||((Number)existing.get("amount_minor")).longValue()!=amountMinor)
     throw BillingException.conflict("idempotency_collision");
    return Map.of("allocationId",existing.get("allocation_id").toString());
   }
   if(!"ISSUED".equals(inv.get("status")))throw BillingException.conflict("invoice_not_issued");
   long total=((Number)inv.get("total_minor")).longValue(),paid=((Number)inv.get("paid_minor")).longValue(),al=((Number)inv.get("payer_allocated_minor")).longValue(),cr=((Number)inv.get("credited_minor")).longValue();
   long pending=pending(a,invoiceId);
   if(amountMinor>total-paid-al-cr-pending)throw BillingException.conflict("allocation_exceeds_balance");
   AgreedShare.Check share=rule==null?null:rule.apply(total);
   String payer=core.systemAccount(a,"PAYER_RECEIVABLE"),patient=core.systemAccount(a,"PATIENT_RECEIVABLE");
   UUID id=UUID.randomUUID();
   core.jdbc.update("INSERT INTO medicuria_operations.m19_payer_allocations(cell_id,facility_id,allocation_id,invoice_id,payer_ref,claim_ref,amount_minor,currency,business_key,allocated_by) VALUES(?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),id,invoiceId,payerRef,claimRef,amountMinor,inv.get("currency"),businessKey,a.actor());
   core.post(a,"PAYER_ALLOCATION","PAYER_ALLOCATION",id,inv.get("currency").toString(),null,List.of(new Line(payer,amountMinor,0),new Line(patient,0,amountMinor)));
   core.jdbc.update("UPDATE medicuria_operations.m19_invoices SET payer_allocated_minor=payer_allocated_minor+?,version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=?",amountMinor,a.cell(),a.facility(),invoiceId);
   core.event(c,"PAYER_ALLOCATION",id,"ALLOCATED",null,"ALLOCATED","m19.payer_allocation.allocated",Map.of("invoiceId",invoiceId.toString(),"payerRef",payerRef,"amountMinor",amountMinor));
   if(share!=null)AgreedShare.keep(core,c,id,share);
   clearance.recalculateInvoice(c,invoiceId);
   return Map.of("allocationId",id.toString());
  });
  return allocation(a,UUID.fromString((String)out.get("allocationId")));
 }

 AgreedShare.Check checkShare(Cmd c,UUID invoiceId,long total,String payerRef,long amount,AgreedShare.Answer agreed,String reason){
  return AgreedShare.check(core,c.actor(),invoiceId,total,payerRef,amount,agreed,reason);
 }

 // ------------------------------------------------------------------ M20 feed and claim settlement
 @Override public EncounterChargesView chargesForEncounter(OperationWorkflow.Actor a,UUID encounterRef){
  a.require("m19:read");
  return core.scoped(a,()->{
   // All bills of the visit: the consultation record, the arrival that pays the fee, and the medicines (VisitBills).
   String[] charges=VisitBills.of(core,a,encounterRef).stream().map(x->x.charge().toString()).toArray(String[]::new);
   Set<String> currencies=new TreeSet<>(core.jdbc.queryForList("SELECT currency::text FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND encounter_ref=? "+
    "UNION SELECT currency::text FROM medicuria_operations.m19_charges WHERE cell_id=? AND facility_id=? AND charge_id=ANY(?::uuid[])",String.class,a.cell(),a.facility(),encounterRef,a.cell(),a.facility(),charges));
   if(currencies.isEmpty())throw BillingException.notFound("encounter_not_found");
   if(currencies.size()!=1)throw BillingException.conflict("mixed_currency");
   List<Map<String,Object>> rows=core.jdbc.queryForList("SELECT c.charge_id,c.charge_code,c.description,c.quantity,c.unit_price_minor,c.net_minor,c.tax_minor,c.version,cc.code_system "+
    "FROM medicuria_operations.m19_charges c "+
    "LEFT JOIN medicuria_operations.m19_charge_codes cc ON cc.cell_id=c.cell_id AND cc.facility_id=c.facility_id AND cc.code=c.charge_code "+
    "WHERE c.cell_id=? AND c.facility_id=? AND c.charge_id=ANY(?::uuid[]) ORDER BY c.created_at,c.charge_id",a.cell(),a.facility(),charges);
   List<ChargeView> out=new ArrayList<>();StringBuilder snap=new StringBuilder();
   for(Map<String,Object> r:rows){
    String system=(String)r.get("code_system");
    if(system==null)throw BillingException.notConfigured("code_system_not_configured:"+r.get("charge_code"));
    int q=((Number)r.get("quantity")).intValue();long net=((Number)r.get("net_minor")).longValue();
    if(q<=0||net%q!=0)throw BillingException.conflict("charge_not_representable");
    UUID id=(UUID)r.get("charge_id");
    out.add(new ChargeView(id,system,(String)r.get("charge_code"),(String)r.get("description"),q,net/q,net,((Number)r.get("tax_minor")).longValue()));
    snap.append(id).append(':').append(r.get("version")).append(':').append(net).append(';');
   }
   return new EncounterChargesView(currencies.iterator().next(),BillingCore.sha(snap.toString()),out);
  });
 }
 /** Governed M19 setting: what happens to the part of a claim the insurer does not pay. 0 (shipped) = the patient owes it; 1 = a credit note takes it off the bill. */
 static final String REFUSED_PART_SETTING="claim_refused_part_written_off";
 private static UUID claimStep(String claimRef,String step){return UUID.nameUUIDFromBytes(("m19-claim|"+claimRef+"|"+step).getBytes(java.nio.charset.StandardCharsets.UTF_8));}
 private List<Map<String,Object>> liveShares(OperationWorkflow.Actor a,String claimRef){
  return core.jdbc.queryForList("SELECT allocation_id,amount_minor,currency,invoice_id,payer_ref FROM medicuria_operations.m19_payer_allocations WHERE cell_id=? AND facility_id=? AND lower(claim_ref)=lower(?) AND status='ALLOCATED' ORDER BY allocated_at,allocation_id FOR UPDATE",
   a.cell(),a.facility(),claimRef);
 }
 private static long sum(List<Map<String,Object>> shares){long t=0;for(Map<String,Object> s:shares)t+=((Number)s.get("amount_minor")).longValue();return t;}
 /** Puts up to {@code wanted} of a claim on the issued invoices of its admission or visit ({@link VisitBills}), never more than each still owes, and on
  * a bill that also holds services of other days never more than the services of this visit. A share billing had
  * already typed for the same insurer without a claim becomes the claim's. {@code careful}: an invoice that carries another insurer's share is left to people. Returns what was put. */
 private long share(Cmd c,String claimRef,UUID encounterRef,String payerRef,long wanted,String currency,boolean careful){return share(c,claimRef,encounterRef,payerRef,wanted,currency,careful,List.of());}
 /** The bills of one patient whose visit starts with these eight characters. Refused when there is none, or when two visits of the patient start the same. */
 private List<UUID> visitInvoices(OperationWorkflow.Actor a,UUID patientRef,String visitCode){
  if(patientRef==null||!visitCode.matches("[0-9a-fA-F]{8}"))throw BillingException.conflict("claim_visit_not_found");
  List<Map<String,Object>> bills=core.jdbc.queryForList("SELECT account_id,CASE WHEN left(visit_ref::text,8)=lower(?) THEN visit_ref::text ELSE encounter_ref::text END AS visit FROM medicuria_operations.m19_accounts "+
   "WHERE cell_id=? AND facility_id=? AND patient_ref=? AND (left(visit_ref::text,8)=lower(?) OR left(encounter_ref::text,8)=lower(?))",visitCode,a.cell(),a.facility(),patientRef,visitCode,visitCode);
  if(bills.stream().map(b->b.get("visit")).distinct().count()!=1)throw BillingException.conflict("claim_visit_not_found");
  return core.jdbc.queryForList("SELECT invoice_id FROM medicuria_operations.m19_invoices WHERE cell_id=? AND facility_id=? AND account_id=ANY(?::uuid[]) AND status='ISSUED' ORDER BY issued_at,invoice_id",
   UUID.class,a.cell(),a.facility(),bills.stream().map(b->b.get("account_id").toString()).toArray(String[]::new));
 }
 private long share(Cmd c,String claimRef,UUID encounterRef,String payerRef,long wanted,String currency,boolean careful,List<UUID> named){
  OperationWorkflow.Actor a=c.actor();long left=wanted;
  Map<UUID,Long> most=new HashMap<>();
  for(UUID invoice:named)most.put(invoice,Long.MAX_VALUE);
  if(encounterRef!=null)for(VisitBills.Item x:VisitBills.of(core,a,encounterRef))if(x.invoice()!=null)most.merge(x.invoice(),x.shared()?x.amount():Long.MAX_VALUE,(p,q)->p==Long.MAX_VALUE||q==Long.MAX_VALUE?Long.MAX_VALUE:Math.addExact(p,q));
  String[] bills=most.keySet().stream().map(UUID::toString).toArray(String[]::new);
  for(UUID invoice:core.jdbc.queryForList("SELECT i.invoice_id FROM medicuria_operations.m19_invoices i JOIN medicuria_operations.m19_accounts ac ON ac.cell_id=i.cell_id AND ac.facility_id=i.facility_id AND ac.account_id=i.account_id "+
    "WHERE i.cell_id=? AND i.facility_id=? AND (ac.encounter_ref=?::uuid OR i.invoice_id=ANY(?::uuid[])) AND i.status='ISSUED' AND i.currency=? ORDER BY i.issued_at,i.invoice_id",UUID.class,a.cell(),a.facility(),encounterRef,bills,currency)){
   if(left<=0)break;
   lockInvoice(a,invoice);
   List<Map<String,Object>> typed=core.jdbc.queryForList("SELECT allocation_id,payer_ref FROM medicuria_operations.m19_payer_allocations WHERE cell_id=? AND facility_id=? AND invoice_id=? AND status='ALLOCATED' AND claim_ref IS NULL ORDER BY allocation_id",a.cell(),a.facility(),invoice);
   if(careful&&typed.stream().anyMatch(t->!payerRef.equalsIgnoreCase(String.valueOf(t.get("payer_ref")).strip())))continue;
   for(Map<String,Object> t:typed)if(payerRef.equalsIgnoreCase(String.valueOf(t.get("payer_ref")).strip()))writeOffInner(c,(UUID)t.get("allocation_id"),"Carried by the claim");
   Map<String,Object> inv=lockInvoice(a,invoice);
   long due=((Number)inv.get("total_minor")).longValue()-((Number)inv.get("paid_minor")).longValue()-((Number)inv.get("payer_allocated_minor")).longValue()-((Number)inv.get("credited_minor")).longValue()-pending(a,invoice);
   long part=Math.min(left,due),limit=most.getOrDefault(invoice,Long.MAX_VALUE);
   if(limit!=Long.MAX_VALUE)part=Math.min(part,limit-liveShares(a,claimRef).stream().filter(x->invoice.equals(x.get("invoice_id"))).mapToLong(x->((Number)x.get("amount_minor")).longValue()).sum());
   if(part<=0||!"ISSUED".equals(inv.get("status")))continue;
   allocatePayerShare(new Cmd(a,claimStep(claimRef,"share|"+c.id()+"|"+invoice)),invoice,payerRef,claimRef,part,"CLAIM|"+claimStep(claimRef,c.id()+"|"+invoice));
   left-=part;
  }
  return wanted-left;
 }
 /** The checks every claim request shares: claim and payer references, a positive amount and a currency code. */
 private static void claimBody(String claimRef,String payerRef,long amountMinor,String currency){
  if(claimRef==null||claimRef.isBlank()||claimRef.length()>120)throw BillingException.bad("invalid_claimRef");
  if(payerRef!=null&&(payerRef.isBlank()||payerRef.length()>120))throw BillingException.bad("invalid_payerRef");
  if(amountMinor<=0)throw BillingException.bad("invalid_amountMinor");
  if(currency==null||!currency.matches("[A-Z]{3}"))throw BillingException.bad("invalid_currency");
 }
 /**
  * M20, when a claim is sent: the insurer's part of the admission's issued invoices is billed to the insurer, so the patient is asked only for the rest.
  * The claim's live shares are brought up to {@code amountMinor}, never lowered. An invoice not issued yet takes its share when the claim is settled. Grant m19:payer.
  */
 public Map<String,Object> shareClaim(Cmd c,String claimRef,UUID encounterRef,String payerRef,long amountMinor,String currency){
  OperationWorkflow.Actor a=c.actor();a.require("m19:payer");
  claimBody(claimRef,payerRef,amountMinor,currency);
  if(payerRef==null)throw BillingException.bad("invalid_payerRef");
  return core.command(c,BillingCore.fingerprint("payer.share_claim","claim",claimRef,"encounter",encounterRef,"payer",payerRef,"amount",amountMinor,"cur",currency),()->{
   long live=sum(liveShares(a,claimRef));
   long added=live>=amountMinor?0:share(c,claimRef,encounterRef,payerRef,amountMinor-live,currency,true);
   return Map.of("claimRef",claimRef,"allocatedMinor",live+added);
  });
 }
 @Override public ClaimSettlementView settleClaim(Cmd c,String claimRef,long amountMinor,String currency,String paymentRef){return settleClaim(c,claimRef,amountMinor,currency,paymentRef,null,null);}
 /**
  * The insurer paid {@code amountMinor} of a claim. Shares of the claim above it go back: the patient owes the refused part, or a credit note takes it off
  * when the hospital chose so. Shares below it are completed on the issued invoices of {@code encounterRef}. The total settled is always exactly the amount paid.
  */
 public ClaimSettlementView settleClaim(Cmd c,String claimRef,long amountMinor,String currency,String paymentRef,UUID encounterRef,String payerRef){return settleClaim(c,claimRef,amountMinor,currency,paymentRef,encounterRef,payerRef,null,null);}
 /** As above for a claim of the insurance desk, which names the patient and the first eight characters of the visit as the bill shows them. */
 public ClaimSettlementView settleClaim(Cmd c,String claimRef,long amountMinor,String currency,String paymentRef,UUID encounterRef,String payerRef,UUID patientRef,String visitCode){
  OperationWorkflow.Actor a=c.actor();a.require("m19:payer");
  claimBody(claimRef,payerRef,amountMinor,currency);
  if(paymentRef==null||paymentRef.isBlank()||paymentRef.length()>160)throw BillingException.bad("invalid_paymentRef");
  Map<String,Object> out=core.command(c,BillingCore.fingerprint("payer.settle_claim","claim",claimRef,"amount",amountMinor,"cur",currency,"ref",paymentRef),()->{
   List<UUID> named=visitCode==null?List.of():visitInvoices(a,patientRef,visitCode);
   List<Map<String,Object>> live=liveShares(a,claimRef);
   for(Map<String,Object> al:live)if(!currency.equals(al.get("currency").toString().trim()))throw BillingException.conflict("settlement_amount_mismatch");
   long over=sum(live)-amountMinor;
   for(int i=live.size()-1;i>=0&&over>0;i--){
    Map<String,Object> al=live.get(i);long amt=((Number)al.get("amount_minor")).longValue(),off=Math.min(over,amt);UUID id=(UUID)al.get("allocation_id"),invoice=(UUID)al.get("invoice_id");
    writeOffInner(c,id,"Not paid by the insurer");
    if(amt>off)allocatePayerShare(new Cmd(a,claimStep(claimRef,"rest|"+id)),invoice,(String)al.get("payer_ref"),claimRef,amt-off,"CLAIM|"+claimStep(claimRef,"rest|"+id));
    if(org.medicuria.operations.FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19",REFUSED_PART_SETTING)==1)
     creditNote(new Cmd(new OperationWorkflow.Actor(ChargeCaptureService.CAPTURE_PRINCIPAL,a.cell(),a.facility(),Set.of("m19:cancel_invoice")),claimStep(claimRef,"credit|"+id)),invoice,Map.of("amountMinor",off,"reason","Not paid by the insurer"));
    over-=off;
   }
   if(over<0&&(encounterRef!=null||!named.isEmpty())&&payerRef!=null)over+=share(c,claimRef,encounterRef,payerRef,-over,currency,false,named);
   live=liveShares(a,claimRef);
   if(live.isEmpty())throw BillingException.notFound("claim_allocation_not_found");
   if(over!=0)throw BillingException.conflict("settlement_amount_mismatch");
   for(Map<String,Object> al:live)settleInner(c,(UUID)al.get("allocation_id"),paymentRef);
   Map<String,Object> first=live.getFirst();
   UUID journal=core.jdbc.queryForObject("SELECT journal_id FROM medicuria_operations.m19_journals WHERE cell_id=? AND facility_id=? AND source_type='PAYER_ALLOCATION' AND source_id=? AND kind='PAYER_SETTLEMENT'",
    UUID.class,a.cell(),a.facility(),first.get("allocation_id"));
   Map<String,Object> r=new LinkedHashMap<>();
   r.put("allocationId",first.get("allocation_id").toString());r.put("invoiceId",first.get("invoice_id").toString());r.put("claimRef",claimRef);r.put("postingRef",journal.toString());r.put("status","SETTLED");
   return r;
  });
  return new ClaimSettlementView(UUID.fromString((String)out.get("allocationId")),UUID.fromString((String)out.get("invoiceId")),(String)out.get("claimRef"),(String)out.get("postingRef"),(String)out.get("status"));
 }
 /** A payer share as it is stored now, read again after a command so a replay gives the current state. */
 private AllocationView allocation(OperationWorkflow.Actor a,UUID id){
  return core.scoped(a,()->{
   Map<String,Object> r=row("SELECT * FROM medicuria_operations.m19_payer_allocations WHERE cell_id=? AND facility_id=? AND allocation_id=?",a,id);
   if(r==null)throw BillingException.notFound("not_found");
   return alloc(r);
  });
 }
 @Override public AllocationView settlePayerShare(Cmd c,UUID allocationId,String settlementRef){
  OperationWorkflow.Actor a=c.actor();a.require("m19:payer");
  if(settlementRef==null||settlementRef.isBlank()||settlementRef.length()>160)throw BillingException.bad("invalid_settlementRef");
  core.command(c,BillingCore.fingerprint("payer.settle","id",allocationId,"ref",settlementRef),()->settleInner(c,allocationId,settlementRef));
  return allocation(a,allocationId);
 }
 /**
  * Settles one payer share inside the caller's command: the insurer's debt moves to the clearing account (Dr PAYER_SETTLEMENT_CLEARING,
  * Cr PAYER_RECEIVABLE) until the money is matched to a real tender account. Refuses a share that is not ALLOCATED.
  */
 private Map<String,Object> settleInner(Cmd c,UUID allocationId,String settlementRef){
  OperationWorkflow.Actor a=c.actor();

   Map<String,Object> al=lockAllocation(a,allocationId);
   if(!"ALLOCATED".equals(al.get("status")))throw BillingException.conflict("invalid_state");
   UUID invoiceId=(UUID)al.get("invoice_id");lockInvoice(a,invoiceId);
   long amt=((Number)al.get("amount_minor")).longValue();
   core.post(a,"PAYER_SETTLEMENT","PAYER_ALLOCATION",allocationId,al.get("currency").toString(),null,
    List.of(new Line(core.systemAccount(a,"PAYER_SETTLEMENT_CLEARING"),amt,0),new Line(core.systemAccount(a,"PAYER_RECEIVABLE"),0,amt)));
   core.jdbc.update("UPDATE medicuria_operations.m19_payer_allocations SET status='SETTLED',closed_by=?,closed_at=clock_timestamp(),settlement_ref=?,version=version+1 WHERE cell_id=? AND facility_id=? AND allocation_id=?",
    a.actor(),settlementRef,a.cell(),a.facility(),allocationId);
   core.jdbc.update("UPDATE medicuria_operations.m19_invoices SET payer_settled_minor=payer_settled_minor+?,version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=?",amt,a.cell(),a.facility(),invoiceId);
   core.event(c,"PAYER_ALLOCATION",allocationId,"SETTLED","ALLOCATED","SETTLED","m19.payer_allocation.settled",Map.of("invoiceId",invoiceId.toString(),"amountMinor",amt));
   reconcile(c,invoiceId);clearance.recalculateInvoice(c,invoiceId);
   return Map.of("allocationId",allocationId.toString());
 }
 @Override public AllocationView releasePayerShare(Cmd c,UUID allocationId,String reason){
  OperationWorkflow.Actor a=c.actor();requireShare(a);
  if(reason==null||reason.isBlank()||reason.length()>240)throw BillingException.bad("invalid_reason");
  core.command(c,BillingCore.fingerprint("payer.release","id",allocationId,"reason",reason),()->{
   Map<String,Object> al=lockAllocation(a,allocationId);
   if(!"ALLOCATED".equals(al.get("status")))throw BillingException.conflict("invalid_state");
   UUID invoiceId=(UUID)al.get("invoice_id");lockInvoice(a,invoiceId);
   long amt=((Number)al.get("amount_minor")).longValue();
   core.post(a,"PAYER_ALLOCATION_RELEASE","PAYER_ALLOCATION",allocationId,al.get("currency").toString(),null,
    List.of(new Line(core.systemAccount(a,"PATIENT_RECEIVABLE"),amt,0),new Line(core.systemAccount(a,"PAYER_RECEIVABLE"),0,amt)));
   core.jdbc.update("UPDATE medicuria_operations.m19_payer_allocations SET status='RELEASED',closed_by=?,closed_at=clock_timestamp(),release_reason=?,version=version+1 WHERE cell_id=? AND facility_id=? AND allocation_id=?",
    a.actor(),reason,a.cell(),a.facility(),allocationId);
   core.jdbc.update("UPDATE medicuria_operations.m19_invoices SET payer_allocated_minor=payer_allocated_minor-?,version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=?",amt,a.cell(),a.facility(),invoiceId);
   core.event(c,"PAYER_ALLOCATION",allocationId,"RELEASED","ALLOCATED","RELEASED","m19.payer_allocation.released",Map.of("invoiceId",invoiceId.toString(),"amountMinor",amt));
   clearance.recalculateInvoice(c,invoiceId);
   return Map.of("allocationId",allocationId.toString());
  });
  return allocation(a,allocationId);
 }


 // ------------------------------------------------------------------ drawn billing: whole-bill discount, credit notes, cancellations, clearing, write-off (V512-V518)
 /**
  * Whole-bill discount (Cashier desk, as drawn): one requested discount spread over the account's CALCULATED charges in
  * proportion to their gross, each becoming an ordinary per-charge discount request for the existing maker-checker decision
  * ({@link #decideDiscount}). Charges already posted stay untouched: their correction is a credit note after invoicing.
  */
 public Map<String,Object> requestWholeBillDiscount(Cmd c,UUID accountId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:capture");
  Body b=Body.of(raw,"discountMinor","basisRef","reasonCode");
  return core.command(c,BillingCore.fingerprint("account.discount.request","id",accountId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> acc=account(a,accountId,true);
   if(!"OPEN".equals(acc.get("status")))throw BillingException.conflict("account_closed");
   List<Map<String,Object>> charges=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_charges WHERE cell_id=? AND facility_id=? AND account_id=? AND status='CALCULATED' ORDER BY created_at,charge_id FOR UPDATE",
    a.cell(),a.facility(),accountId);
   if(charges.isEmpty())throw BillingException.conflict("no_calculated_charges");
   for(Map<String,Object> ch:charges)if("PENDING".equals(ch.get("discount_request_status")))throw BillingException.conflict("discount_decision_pending");
   long disc=b.minor("discountMinor");
   if(disc<=0)throw BillingException.bad("invalid_amount");
   long totalGross=0;List<Long> grosses=new ArrayList<>();
   for(Map<String,Object> ch:charges){long g=Math.multiplyExact(((Number)ch.get("quantity")).longValue(),((Number)ch.get("unit_price_minor")).longValue());grosses.add(g);totalGross+=g;}
   if(disc>=totalGross)throw BillingException.conflict("discount_exceeds_charge");
   String basis=b.text("basisRef",160);
   // Drawn "Reason": a coded reason from the M19 setting discount_reasons, kept in front of what supports it.
   if(raw.get("reasonCode")!=null){
    String code=String.valueOf(raw.get("reasonCode"));
    if(!org.medicuria.operations.FacilitySettings.codes(core.jdbc,a.cell(),a.facility(),"M19","discount_reasons").contains(code))throw BillingException.bad("invalid_reasonCode");
    basis=(code+": "+basis);if(basis.length()>160)basis=basis.substring(0,160);
   }
   List<Map<String,Object>> out=new ArrayList<>();long given=0;
   for(int i=0;i<charges.size();i++){
    Map<String,Object> ch=charges.get(i);
    long share=i==charges.size()-1?disc-given:disc*grosses.get(i)/totalGross;
    if(share<=0)continue;
    if(share>=grosses.get(i))throw BillingException.conflict("discount_exceeds_charge");
    given+=share;
    core.jdbc.update("UPDATE medicuria_operations.m19_charges SET discount_request_status='PENDING',discount_requested_minor=?,discount_request_basis=?,discount_requested_by=?,"+
     "discount_requested_at=clock_timestamp(),discount_decided_by=NULL,discount_decided_at=NULL,discount_decision_note=NULL,version=version+1 WHERE cell_id=? AND facility_id=? AND charge_id=?",
     share,basis,a.actor(),a.cell(),a.facility(),ch.get("charge_id"));
    core.event(c,"CHARGE",(UUID)ch.get("charge_id"),"DISCOUNT_REQUESTED","CALCULATED","CALCULATED","m19.charge.discount_requested",Map.of("discountMinor",share,"accountId",accountId.toString()));
    Map<String,Object> row=new LinkedHashMap<>();row.put("chargeId",ch.get("charge_id").toString());row.put("discountMinor",share);out.add(row);
   }
   if(out.isEmpty())throw BillingException.conflict("discount_exceeds_charge");
   return Map.of("accountId",accountId.toString(),"discountMinor",disc,"charges",out);
  });
 }
 /**
  * Credit note (V517, fault 11): reduces what the patient owes on an ISSUED invoice by a reversing journal. The amount is
  * credited over the invoice's lines in order, going on where the credit notes before it stopped; each line's tax share is
  * its pro-rata tax in whole minor units (half up on the running total, so a line fully credited gives back exactly its tax), and debits mirror the original
  * postings (Dr each line's revenue account and Dr TAX_PAYABLE / Cr PATIENT_RECEIVABLE). The invoice totals never change;
  * {@code credited_minor} only grows, and the note keeps its own gap-free number.
  */
 public Map<String,Object> creditNote(Cmd c,UUID invoiceId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:cancel_invoice");
  Body b=Body.of(raw,"amountMinor","reason");
  return core.command(c,BillingCore.fingerprint("invoice.credit_note","id",invoiceId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> inv=lockInvoice(a,invoiceId);
   if(!"ISSUED".equals(inv.get("status")))throw BillingException.conflict("invoice_not_issued");
   long amount=b.minor("amountMinor");
   if(amount<=0)throw BillingException.bad("invalid_amountMinor");
   long due=((Number)inv.get("total_minor")).longValue()-((Number)inv.get("paid_minor")).longValue()-((Number)inv.get("payer_allocated_minor")).longValue()-((Number)inv.get("credited_minor")).longValue()-pending(a,invoiceId);
   if(amount>due)throw BillingException.conflict("credit_note_exceeds_balance");
   List<Map<String,Object>> lines=core.jdbc.queryForList("SELECT l.*,c.charge_code FROM medicuria_operations.m19_invoice_lines l "+
    "JOIN medicuria_operations.m19_charges c ON c.cell_id=l.cell_id AND c.facility_id=l.facility_id AND c.charge_id=l.charge_id "+
    "WHERE l.cell_id=? AND l.facility_id=? AND l.invoice_id=? ORDER BY l.line_no",a.cell(),a.facility(),invoiceId);
   Map<String,Long> byRevenue=new TreeMap<>();long netTotal=0,taxTotal=0,left=amount,before=((Number)inv.get("credited_minor")).longValue();
   for(Map<String,Object> l:lines){
    if(left<=0)break;
    long lineGross=((Number)l.get("net_minor")).longValue()+((Number)l.get("tax_minor")).longValue();
    long already=Math.min(before,lineGross);before-=already;
    long take=Math.min(left,lineGross-already);if(take<=0)continue;
    long lineTax=((Number)l.get("tax_minor")).longValue();
    long tax=taxShare(lineTax,already+take,lineGross)-taxShare(lineTax,already,lineGross),net=take-tax;
    String rev=core.jdbc.queryForObject("SELECT revenue_account_code FROM medicuria_operations.m19_charge_codes WHERE cell_id=? AND facility_id=? AND code=?",String.class,a.cell(),a.facility(),l.get("charge_code"));
    if(rev==null)throw BillingException.notConfigured("charge_code_not_configured");
    byRevenue.merge(rev,net,Long::sum);netTotal+=net;taxTotal+=tax;left-=take;
   }
   if(left>0)throw BillingException.conflict("credit_note_exceeds_balance");
   List<Line> journal=new ArrayList<>();
   for(Map.Entry<String,Long> e:byRevenue.entrySet())if(e.getValue()>0)journal.add(new Line(e.getKey(),e.getValue(),0));
   if(taxTotal>0)journal.add(new Line(core.systemAccount(a,"TAX_PAYABLE"),taxTotal,0));
   journal.add(new Line(core.systemAccount(a,"PATIENT_RECEIVABLE"),0,amount));
   UUID noteId=UUID.randomUUID();
   UUID journalId=core.post(a,"CREDIT_NOTE","CREDIT_NOTE",noteId,inv.get("currency").toString().trim(),null,journal);
   long number=core.nextNumber(a,"CREDIT_NOTE");
   core.jdbc.update("INSERT INTO medicuria_operations.m19_credit_notes(cell_id,facility_id,credit_note_id,credit_note_number,invoice_id,account_id,amount_minor,currency,reason,net_minor,tax_minor,journal_id,credited_by) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",a.cell(),a.facility(),noteId,number,invoiceId,inv.get("account_id"),amount,inv.get("currency"),b.text("reason",240),netTotal,taxTotal,journalId,a.actor());
   core.jdbc.update("UPDATE medicuria_operations.m19_invoices SET credited_minor=credited_minor+?,version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=?",
    amount,a.cell(),a.facility(),invoiceId);
   core.event(c,"CREDIT_NOTE",noteId,"ISSUED",null,"ISSUED","m19.invoice.credit_note",Map.of("invoiceId",invoiceId.toString(),"amountMinor",amount,"creditNoteNumber",number,"journalId",journalId.toString()));
   reconcile(c,invoiceId);clearance.recalculateInvoice(c,invoiceId);
   return Map.of("creditNoteId",noteId.toString(),"creditNoteNumber",number,"invoiceId",invoiceId.toString(),"amountMinor",amount,"netMinor",netTotal,"taxMinor",taxTotal,"journalId",journalId.toString());
  });
 }
 /** The tax in {@code part} of a line of {@code gross} (tax included), rounded half up, in whole minor units without floating point. */
 static long taxShare(long tax,long part,long gross){
  if(gross<=0||tax<=0||part<=0)return 0;
  var two=java.math.BigInteger.TWO;var g=java.math.BigInteger.valueOf(gross);
  return java.math.BigInteger.valueOf(tax).multiply(java.math.BigInteger.valueOf(part)).multiply(two).add(g).divide(g.multiply(two)).longValueExact();
 }
 /** Credit notes of one invoice, newest first. */
 public List<Map<String,Object>> creditNotes(OperationWorkflow.Actor a,UUID invoiceId){
  a.require("m19:read");
  return core.scoped(a,()->core.jdbc.queryForList("SELECT credit_note_id AS \"creditNoteId\",invoice_id AS \"invoiceId\",credit_note_number AS \"creditNoteNumber\",amount_minor AS \"amountMinor\",currency,reason,net_minor AS \"netMinor\",tax_minor AS \"taxMinor\",journal_id AS \"journalId\",credited_by AS \"creditedBy\",credited_at AS \"creditedAt\" "+
   "FROM medicuria_operations.m19_credit_notes WHERE cell_id=? AND facility_id=? AND (?::uuid IS NULL OR invoice_id=?) ORDER BY credited_at DESC,credit_note_number DESC LIMIT 200",a.cell(),a.facility(),invoiceId,invoiceId));
 }
 /**
  * Cancellation request (V516): a reason is required; one open request per invoice. Decided by {@link #decideCancellation}. Needs m19:cancel_invoice; for
  * the bill of a counter sale the jobs picked in counter_sale_cancel_by may ask as well, so the pharmacy counter asks for its own sale.
  */
 public Map<String,Object> requestCancellation(Cmd c,UUID invoiceId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();CounterSaleService.require(a,"m19:cancel_invoice","m19:counter_sale","m19:cashier","m19:finance_manager","m19:cash_bank_read");
  Body b=Body.of(raw,"reason");
  return core.command(c,BillingCore.fingerprint("invoice.cancellation.request","id",invoiceId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> inv=lockInvoice(a,invoiceId);
   if(!a.permissions().contains("m19:cancel_invoice")){
    if(!sale(account(a,(UUID)inv.get("account_id"),false)))a.require("m19:cancel_invoice");
    MoneyHands.require(core,a,MoneyHands.SALE_CANCEL);
   }
   if(!List.of("DRAFT","ISSUED").contains(inv.get("status")))throw BillingException.conflict("invalid_state");
   UUID id=UUID.randomUUID();
   try{
    core.jdbc.update("INSERT INTO medicuria_operations.m19_cancellation_requests(cell_id,facility_id,request_id,invoice_id,account_id,reason,requested_by) VALUES(?,?,?,?,?,?,?)",
     a.cell(),a.facility(),id,invoiceId,inv.get("account_id"),b.text("reason",240),a.actor());
   }catch(org.springframework.dao.DuplicateKeyException e){throw BillingException.conflict("cancellation_already_requested");}
   core.event(c,"CANCELLATION_REQUEST",id,"REQUESTED",null,"REQUESTED",null,Map.of("invoiceId",invoiceId.toString()));
   return Map.of("requestId",id.toString(),"status","REQUESTED","version",1);
  });
 }
 /**
  * Cancellation decision by a different person (m19:refund_approve). APPROVE runs the direct-cancellation guards and returns
  * the invoice's charges to POSTED; the requester decides only when the hospital lets one person do both.
  */
 public Map<String,Object> decideCancellation(Cmd c,UUID requestId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:refund_approve");
  Body b=Body.of(raw,"decision","note","expectedVersion");
  String decision=b.text("decision",10);
  if(!decision.equals("APPROVE")&&!decision.equals("REJECT"))throw BillingException.bad("invalid_decision");
  return core.command(c,BillingCore.fingerprint("invoice.cancellation.decide","id",requestId,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> r;
   try{r=core.jdbc.queryForMap("SELECT * FROM medicuria_operations.m19_cancellation_requests WHERE cell_id=? AND facility_id=? AND request_id=? FOR UPDATE",a.cell(),a.facility(),requestId);}
   catch(EmptyResultDataAccessException e){throw BillingException.notFound("not_found");}
   expectVersion(r,b);
   if(!"REQUESTED".equals(r.get("status")))throw BillingException.conflict("invalid_state");
   boolean alone=core.alone(a,"invoice_cancellation_needs_second_person",r.get("requested_by"),"maker_checker_violation");
   boolean sale=sale(account(a,(UUID)r.get("account_id"),false));
   // A counter sale has its own setting: where it asks for two people, the one for other invoices does not lift it.
   if(alone&&sale&&CounterSaleService.secondPerson(core,a))throw BillingException.denied("maker_checker_violation");
   String next=decision.equals("APPROVE")?"APPROVED":"REJECTED";
   String note=b.optText("note",240);
   if(decision.equals("REJECT")&&note==null)throw BillingException.bad("reason_required");
   UUID invoiceId=(UUID)r.get("invoice_id");
   if(decision.equals("APPROVE")){
    Map<String,Object> inv=lockInvoice(a,invoiceId);
    String st=(String)inv.get("status");
    if(!st.equals("DRAFT")&&!st.equals("ISSUED"))throw BillingException.conflict("invalid_state");
    boolean givenBack=false;
    if(sale){
     // Money still held, or under way, is a refund first. A sale on which money came and went cannot be cancelled: the rest is taken off by a credit note.
     if(((Number)inv.get("paid_minor")).longValue()>0||salePayments(a,invoiceId,"'INITIATED','UNKNOWN_PENDING_LOOKUP'")>0)throw BillingException.conflict("counter_sale_paid");
     givenBack=((Number)inv.get("credited_minor")).longValue()>0||salePayments(a,invoiceId,"'CONFIRMED'")>0;
    }
    long busy=givenBack?0:core.jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND invoice_id=? AND status IN('INITIATED','UNKNOWN_PENDING_LOOKUP','CONFIRMED')",
     Long.class,a.cell(),a.facility(),invoiceId)
     +core.jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m19_payer_allocations WHERE cell_id=? AND facility_id=? AND invoice_id=? AND status IN('ALLOCATED','SETTLED')",Long.class,a.cell(),a.facility(),invoiceId);
    if(!givenBack)noUsedDeposit(a,invoiceId);
    if(busy>0||!givenBack&&((Number)inv.get("credited_minor")).longValue()>0)throw BillingException.conflict("invoice_has_settlement_activity");
    if(givenBack)creditRestOfSale(c,inv,(String)r.get("reason"));
    else{
    core.jdbc.update("UPDATE medicuria_operations.m19_charges SET status='POSTED',invoice_id=NULL,version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=? AND status='INVOICED'",a.cell(),a.facility(),invoiceId);
    core.jdbc.update("UPDATE medicuria_operations.m19_invoices SET status='CANCELLED',cancelled_by=?,cancelled_at=clock_timestamp(),cancel_reason=?,version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=?",
     a.actor(),r.get("reason"),a.cell(),a.facility(),invoiceId);
    core.event(c,"INVOICE",invoiceId,"CANCELLED",st,"CANCELLED","m19.invoice.cancelled",Map.of("accountId",r.get("account_id").toString(),"cancellationRequestId",requestId.toString()));
    if(sale)endSale(c,(UUID)inv.get("account_id"),(String)r.get("reason"));
    }
   }
   core.jdbc.update("UPDATE medicuria_operations.m19_cancellation_requests SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,version=version+1 WHERE cell_id=? AND facility_id=? AND request_id=?",
    next,a.actor(),note,a.cell(),a.facility(),requestId);
   core.event(c,"CANCELLATION_REQUEST",requestId,decision,"REQUESTED",next,"m19.cancellation."+next.toLowerCase(Locale.ROOT),Map.of("invoiceId",invoiceId.toString()));
   if(alone)core.decidedAlone(c,"CANCELLATION_REQUEST",requestId,next,decision);
   Map<String,Object> bill=core.jdbc.queryForMap("SELECT total_minor,currency FROM medicuria_operations.m19_invoices WHERE cell_id=? AND facility_id=? AND invoice_id=?",a.cell(),a.facility(),invoiceId);
   AskerNotice.tell(core,c,r.get("requested_by"),AskerNotice.Subject.INVOICE_CANCELLATION,next.equals("APPROVED"),null,bill.get("total_minor"),bill.get("currency"),note);
   clearance.recalculateInvoice(c,invoiceId);
   return Map.of("requestId",requestId.toString(),"status",next,"invoiceId",invoiceId.toString(),"version",((Number)r.get("version")).longValue()+1);
  });
 }
 /** Cancellation requests, newest first, with whether the caller may decide each one. */
 public List<Map<String,Object>> cancellationRequests(OperationWorkflow.Actor a,String status){
  a.require("m19:read");
  if(status!=null&&!status.isBlank()&&!List.of("REQUESTED","APPROVED","REJECTED").contains(status))throw BillingException.bad("invalid_status");
  return core.scoped(a,()->core.jdbc.queryForList("SELECT r.request_id AS \"requestId\",r.invoice_id AS \"invoiceId\",r.account_id AS \"accountId\",ac.patient_ref AS \"patientRef\","+BillingCore.customer("ac")+"r.reason,r.status,r.requested_by AS \"requestedBy\",r.requested_at AS \"requestedAt\",r.decided_at AS \"decidedAt\",r.decision_note AS \"decisionNote\",r.version,(r.requested_by=?) AS \"requestedByMe\","+"("+BillingCore.cancelAlone("r")+") AS \"ownDecisionAllowed\","+"r.decided_by AS \"decidedBy\" "+
   "FROM medicuria_operations.m19_cancellation_requests r JOIN medicuria_operations.m19_accounts ac ON ac.cell_id=r.cell_id AND ac.facility_id=r.facility_id AND ac.account_id=r.account_id "+
   "WHERE r.cell_id=? AND r.facility_id=? AND (?::text IS NULL OR r.status=?) ORDER BY r.requested_at DESC,r.request_id LIMIT 200",a.actor(),a.cell(),a.facility(),status,status));
 }
 /**
  * Fault 4 (V513): clear a SETTLED payer share out of PAYER_SETTLEMENT_CLEARING into the tender's ledger account
  * (Dr tender / Cr clearing). The tender is the hospital's own configuration; a provider-confirmed (gateway) tender is
  * refused here because its settlement is the provider's own file, never guessed. One clearing row per allocation.
  */
 public Map<String,Object> clearSettlement(Cmd c,UUID allocationId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:payer");
  Body b=Body.of(raw,"tenderCode","settlementRef");
  String tender=b.code("tenderCode"),ref=b.text("settlementRef",160);
  return core.command(c,BillingCore.fingerprint("payer.clear_settlement","id",allocationId,"tender",tender,"ref",ref),()->{
   Map<String,Object> al=lockAllocation(a,allocationId);
   if(!"SETTLED".equals(al.get("status")))throw BillingException.conflict("allocation_not_settled");
   List<Map<String,Object>> prior=core.jdbc.queryForList("SELECT clearing_id AS \"clearingId\",journal_id AS \"journalId\",tender_code AS \"tenderCode\" FROM medicuria_operations.m19_settlement_clearings WHERE cell_id=? AND facility_id=? AND allocation_id=?",a.cell(),a.facility(),allocationId);
   if(!prior.isEmpty())return Map.of("allocationId",allocationId.toString(),"clearingId",String.valueOf(prior.getFirst().get("clearingId")),"journalId",String.valueOf(prior.getFirst().get("journalId")),"tenderCode",String.valueOf(prior.getFirst().get("tenderCode")),"alreadyCleared",true);
   List<Map<String,Object>> tt=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_tender_types WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE'",a.cell(),a.facility(),tender);
   if(tt.isEmpty())throw BillingException.notConfigured("tender_not_configured");
   if(Boolean.TRUE.equals(tt.getFirst().get("requires_gateway")))throw BillingException.conflict("clearing_tender_needs_gateway");
   String tenderAccount=(String)tt.getFirst().get("ledger_account_code");
   if(!Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_ledger_accounts WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE')",Boolean.class,a.cell(),a.facility(),tenderAccount)))
    throw BillingException.notConfigured("ledger_account_not_active");
   long amt=((Number)al.get("amount_minor")).longValue();
   UUID clearingId=UUID.randomUUID();
   UUID journal=core.post(a,"PAYER_SETTLEMENT_CLEARING","PAYER_ALLOCATION",allocationId,al.get("currency").toString().trim(),null,
    List.of(new Line(tenderAccount,amt,0),new Line(core.systemAccount(a,"PAYER_SETTLEMENT_CLEARING"),0,amt)));
   core.jdbc.update("INSERT INTO medicuria_operations.m19_settlement_clearings(cell_id,facility_id,clearing_id,allocation_id,amount_minor,currency,tender_code,settlement_ref,journal_id,cleared_by) VALUES(?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),clearingId,allocationId,amt,al.get("currency"),tender,ref,journal,a.actor());
   core.event(c,"PAYER_ALLOCATION",allocationId,"CLEARED","SETTLED","SETTLED","m19.payer_allocation.cleared",Map.of("invoiceId",al.get("invoice_id").toString(),"amountMinor",amt,"tenderCode",tender,"journalId",journal.toString()));
   clearance.recalculateInvoice(c,(UUID)al.get("invoice_id"));
   return Map.of("allocationId",allocationId.toString(),"clearingId",clearingId.toString(),"journalId",journal.toString(),"tenderCode",tender,"alreadyCleared",false);
  });
 }
 /** Settlements still sitting in clearing (settled but not yet cleared to a tender account), oldest first. */
 public List<Map<String,Object>> unclearedSettlements(OperationWorkflow.Actor a){
  a.require("m19:read");
  return core.scoped(a,()->core.jdbc.queryForList("SELECT al.allocation_id AS \"allocationId\",al.invoice_id AS \"invoiceId\",al.payer_ref AS \"payerRef\",al.claim_ref AS \"claimRef\",al.amount_minor AS \"amountMinor\",al.currency,al.settlement_ref AS \"settlementRef\",al.closed_at AS \"settledAt\" "+
   "FROM medicuria_operations.m19_payer_allocations al WHERE al.cell_id=? AND al.facility_id=? AND al.status='SETTLED' "+
   "AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_settlement_clearings k WHERE k.cell_id=al.cell_id AND k.facility_id=al.facility_id AND k.allocation_id=al.allocation_id) "+
   "ORDER BY al.closed_at,al.allocation_id LIMIT 200",a.cell(),a.facility()));
 }
 /**
  * Claim write-off (fault 12, M19 side): giving up on the insurer's share of an ALLOCATED payer allocation. The allocation is
  * released back to the patient receivable (the reversing journal of the allocation), so the patient owes the amount again
  * instead of the claim sitting allocated forever after a refusal. Distinct event so write-offs are countable.
  */
 public AllocationView writeOffAllocation(Cmd c,UUID allocationId,String reason){
  OperationWorkflow.Actor a=c.actor();a.require("m19:payer");
  if(reason==null||reason.isBlank()||reason.length()>240)throw BillingException.bad("invalid_reason");
  core.command(c,BillingCore.fingerprint("payer.writeoff","id",allocationId,"reason",reason),()->writeOffInner(c,allocationId,reason));
  return allocation(a,allocationId);
 }
 /**
  * M20 write-off by claim: every live payer share carrying this claimRef goes back to what the patient owes. No live share is not an error (0 released).
  * Shares already released by this same write-off (an earlier try whose answer was lost) are counted, never released twice. Grant m19:payer.
  */
 public Map<String,Object> writeOffClaim(Cmd c,String claimRef,String reason){
  OperationWorkflow.Actor a=c.actor();a.require("m19:payer");
  if(claimRef==null||claimRef.isBlank()||claimRef.length()>120)throw BillingException.bad("invalid_claimRef");
  if(reason==null||reason.isBlank()||reason.length()>240)throw BillingException.bad("invalid_reason");
  return core.command(c,BillingCore.fingerprint("payer.writeoff_claim","claim",claimRef,"reason",reason),()->{
   List<Map<String,Object>> live=core.jdbc.queryForList("SELECT allocation_id FROM medicuria_operations.m19_payer_allocations WHERE cell_id=? AND facility_id=? AND lower(claim_ref)=lower(?) AND status='ALLOCATED' ORDER BY allocation_id FOR UPDATE",
    a.cell(),a.facility(),claimRef);
   for(Map<String,Object> al:live)writeOffInner(c,(UUID)al.get("allocation_id"),reason);
   Long released=core.jdbc.queryForObject("SELECT COALESCE(sum(amount_minor),0)::bigint FROM medicuria_operations.m19_payer_allocations WHERE cell_id=? AND facility_id=? AND lower(claim_ref)=lower(?) AND status='RELEASED' AND release_reason=?",
    Long.class,a.cell(),a.facility(),claimRef,reason);
   return Map.of("claimRef",claimRef,"releasedMinor",released==null?0L:released,"postingRef","WRITEOFF-"+c.id());
  });
 }
 /** One share released to the patient, inside the caller's command. */
 private Map<String,Object> writeOffInner(Cmd c,UUID allocationId,String reason){
   OperationWorkflow.Actor a=c.actor();
   Map<String,Object> al=lockAllocation(a,allocationId);
   if(!"ALLOCATED".equals(al.get("status")))throw BillingException.conflict("invalid_state");
   UUID invoiceId=(UUID)al.get("invoice_id");lockInvoice(a,invoiceId);
   long amt=((Number)al.get("amount_minor")).longValue();
   core.post(a,"PAYER_ALLOCATION_RELEASE","PAYER_ALLOCATION",allocationId,al.get("currency").toString(),null,
    List.of(new Line(core.systemAccount(a,"PATIENT_RECEIVABLE"),amt,0),new Line(core.systemAccount(a,"PAYER_RECEIVABLE"),0,amt)));
   core.jdbc.update("UPDATE medicuria_operations.m19_payer_allocations SET status='RELEASED',closed_by=?,closed_at=clock_timestamp(),release_reason=?,version=version+1 WHERE cell_id=? AND facility_id=? AND allocation_id=?",
    a.actor(),reason,a.cell(),a.facility(),allocationId);
   core.jdbc.update("UPDATE medicuria_operations.m19_invoices SET payer_allocated_minor=payer_allocated_minor-?,version=version+1 WHERE cell_id=? AND facility_id=? AND invoice_id=?",amt,a.cell(),a.facility(),invoiceId);
   core.event(c,"PAYER_ALLOCATION",allocationId,"WRITTEN_OFF","ALLOCATED","RELEASED","m19.payer_allocation.written_off",Map.of("invoiceId",invoiceId.toString(),"amountMinor",amt,"reason",reason));
   clearance.recalculateInvoice(c,invoiceId);
   return Map.of("allocationId",allocationId.toString());
 }

 // ------------------------------------------------------------------ helpers shared with the cashier service
 /** A bill that still holds money of a deposit is not cancelled: the deposit is taken off it first (DepositService.release), and is then free again. */
 private void noUsedDeposit(OperationWorkflow.Actor a,UUID invoiceId){
  if(Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_deposit_applications x WHERE x.cell_id=? AND x.facility_id=? AND x.invoice_id=? AND "+DepositService.LIVE+")",
   Boolean.class,a.cell(),a.facility(),invoiceId)))throw BillingException.conflict("invoice_has_used_deposit");
 }
 /** Money of payments started but not yet confirmed or failed. It stays reserved, so the same balance is never collected twice. */
 long pending(OperationWorkflow.Actor a,UUID invoiceId){
  return core.jdbc.queryForObject("SELECT COALESCE(sum(amount_minor),0) FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND invoice_id=? AND status IN('INITIATED','UNKNOWN_PENDING_LOOKUP')",
   Long.class,a.cell(),a.facility(),invoiceId);
 }
 /** The invoice row, locked until the transaction ends. Everything that changes a balance takes this lock first. */
 Map<String,Object> lockInvoice(OperationWorkflow.Actor a,UUID id){
  try{return core.jdbc.queryForMap("SELECT * FROM medicuria_operations.m19_invoices WHERE cell_id=? AND facility_id=? AND invoice_id=? FOR UPDATE",a.cell(),a.facility(),id);}
  catch(EmptyResultDataAccessException e){throw BillingException.notFound("not_found");}
 }
 private Map<String,Object> lockAllocation(OperationWorkflow.Actor a,UUID id){
  try{return core.jdbc.queryForMap("SELECT * FROM medicuria_operations.m19_payer_allocations WHERE cell_id=? AND facility_id=? AND allocation_id=? FOR UPDATE",a.cell(),a.facility(),id);}
  catch(EmptyResultDataAccessException e){throw BillingException.notFound("not_found");}
 }
 private Map<String,Object> account(OperationWorkflow.Actor a,UUID id,boolean lock){
  try{return core.jdbc.queryForMap("SELECT * FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=?"+(lock?" FOR NO KEY UPDATE":""),a.cell(),a.facility(),id);}
  catch(EmptyResultDataAccessException e){throw BillingException.notFound("not_found");}
 }
 private Map<String,Object> charge(OperationWorkflow.Actor a,UUID id,boolean lock){
  try{return core.jdbc.queryForMap("SELECT * FROM medicuria_operations.m19_charges WHERE cell_id=? AND facility_id=? AND charge_id=?"+(lock?" FOR UPDATE":""),a.cell(),a.facility(),id);}
  catch(EmptyResultDataAccessException e){throw BillingException.notFound("not_found");}
 }
 private Map<String,Object> row(String sql,OperationWorkflow.Actor a,Object key){
  List<Map<String,Object>> r=core.jdbc.queryForList(sql,a.cell(),a.facility(),key);
  return r.isEmpty()?null:r.getFirst();
 }
 private boolean active(OperationWorkflow.Actor a,String table,String col,Object key){
  return Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations."+table+" WHERE cell_id=? AND facility_id=? AND "+col+"=? AND status='ACTIVE')",Boolean.class,a.cell(),a.facility(),key));
 }
 private static void expectVersion(Map<String,Object> row,Body b){
  if(b.optMinor("expectedVersion")!=null&&b.optMinor("expectedVersion")!=((Number)row.get("version")).longValue())throw BillingException.conflict("stale_version");
 }
 private static void limit(int l){if(l<1||l>200)throw BillingException.bad("invalid_limit");}
}
