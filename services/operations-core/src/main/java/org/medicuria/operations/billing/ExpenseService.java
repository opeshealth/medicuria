package org.medicuria.operations.billing;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.billing.BillingCore.Line;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Vendor bills and operating expenses (V506). DRAFT (recorded, m19:post) -> APPROVED (a different person, m19:refund_approve: the same money-out
 * approval as refunds) -> PAID (m19:cashier). Paying posts one balanced journal through {@link BillingCore#post}: Dr the EXPENSE account of the
 * bill for its total (net + tax), Cr the ledger account of the tender used. All reads and writes are scoped to the caller's cell and facility.
 */
@Service
public class ExpenseService {
 static final Set<String> STATUSES=Set.of("DRAFT","APPROVED","PAID");
 private final BillingCore core;
 public ExpenseService(BillingCore core){this.core=core;}

 static final String SELECT="SELECT e.expense_id AS \"expenseId\",e.voucher_number AS \"voucherNumber\","+
  "COALESCE(e.bill_number,'EXP-'||e.voucher_number) AS \"billNumber\",e.bill_number AS \"vendorBillNumber\",e.vendor_name AS \"vendorName\","+
  "e.category_code AS \"categoryCode\",l.name AS \"categoryName\",e.description,e.bill_date AS \"billDate\",e.due_date AS \"dueDate\","+
  "e.net_minor AS \"netMinor\",e.tax_minor AS \"taxMinor\",(e.net_minor+e.tax_minor) AS \"totalMinor\",e.currency,e.status,e.version,"+
  "e.created_by AS \"createdBy\",e.created_at AS \"createdAt\",e.approved_by AS \"approvedBy\",e.approved_at AS \"approvedAt\","+
  "e.paid_by AS \"paidBy\",e.paid_at AS \"paidAt\",e.paid_tender_code AS \"paidTenderCode\",e.payment_ref AS \"paymentRef\",e.journal_id AS \"journalId\",e.accrual_journal_id AS \"accrualJournalId\",e.accrued_by AS \"accruedBy\",e.accrued_at AS \"accruedAt\","+
  "(e.created_by=?) AS \"recordedByMe\" FROM medicuria_operations.m19_expenses e "+
  "LEFT JOIN medicuria_operations.m19_ledger_accounts l ON l.cell_id=e.cell_id AND l.facility_id=e.facility_id AND l.code=e.category_code ";

 static Map<String,Object> clean(Map<String,Object> r){
  Map<String,Object> m=new LinkedHashMap<>(r);
  if(m.get("currency")!=null)m.put("currency",m.get("currency").toString().trim());
  return m;
 }
 private Map<String,Object> row(OperationWorkflow.Actor a,UUID id){
  List<Map<String,Object>> r=core.jdbc.queryForList(SELECT+"WHERE e.cell_id=? AND e.facility_id=? AND e.expense_id=?",a.actor(),a.cell(),a.facility(),id);
  if(r.isEmpty())throw BillingException.notFound("not_found");
  return clean(r.getFirst());
 }
 private Map<String,Object> lock(OperationWorkflow.Actor a,UUID id){
  List<Map<String,Object>> r=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_expenses WHERE cell_id=? AND facility_id=? AND expense_id=? FOR UPDATE",a.cell(),a.facility(),id);
  if(r.isEmpty())throw BillingException.notFound("not_found");
  return r.getFirst();
 }
 private static void expected(Body b,Map<String,Object> r){
  Long v=b.optMinor("expectedVersion");
  if(v!=null&&v!=((Number)r.get("version")).longValue())throw BillingException.conflict("stale_version");
 }

 /** GET expenses: newest first, at most 200; {@code currency} is given only when every listed bill is in one currency. */
 public Map<String,Object> list(OperationWorkflow.Actor a,String status,int limit){
  a.require("m19:read");
  if(status!=null&&status.isBlank())status=null;
  if(status!=null&&!STATUSES.contains(status))throw BillingException.bad("invalid_status");
  if(limit<1||limit>200)throw BillingException.bad("invalid_limit");
  String st=status;
  return core.scoped(a,()->{
   List<Map<String,Object>> items=core.jdbc.queryForList(SELECT+"WHERE e.cell_id=? AND e.facility_id=? AND (?::text IS NULL OR e.status=?::text) "+
    "ORDER BY e.created_at DESC,e.voucher_number DESC LIMIT ?",a.actor(),a.cell(),a.facility(),st,st,limit).stream().map(ExpenseService::clean).toList();
   Set<String> cur=new TreeSet<>();for(Map<String,Object> i:items)cur.add(String.valueOf(i.get("currency")));
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("currency",cur.size()==1?cur.iterator().next():"");
   out.put("items",items);
   return out;
  });
 }
 /** GET expenses/{id}. */
 public Map<String,Object> detail(OperationWorkflow.Actor a,UUID id){
  a.require("m19:read");
  return core.scoped(a,()->row(a,id));
 }
 /**
  * Read for the voucher print (the caller checks m19:print). Package-level so the print helper can use it inside its own scope; it opens its own
  * scoped transaction and fails with not_found outside the caller's cell and facility.
  */
 Map<String,Object> expenseForPrint(OperationWorkflow.Actor a,UUID id){
  return core.scoped(a,()->row(a,id));
 }

 /** POST expenses: records a DRAFT bill against an active EXPENSE account. */
 public Map<String,Object> record(Cmd c,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:post");
  Body b=Body.of(raw,"vendorName","billNumber","categoryCode","billDate","dueDate","description","netMinor","taxMinor","currency");
  String vendor=b.text("vendorName",160),billNo=b.optText("billNumber",60),category=b.code("categoryCode"),description=b.text("description",240),currency=b.currency("currency");
  Instant billDate=b.optInstant("billDate"),dueDate=b.optInstant("dueDate");
  long net=b.minor("netMinor");Long tax=b.optMinor("taxMinor");long t=tax==null?0:tax;
  if(net<=0)throw BillingException.bad("invalid_netMinor");
  if(billDate!=null&&dueDate!=null&&dueDate.isBefore(billDate))throw BillingException.bad("invalid_dueDate");
  return core.command(c,BillingCore.fingerprint("expense.record","body",new TreeMap<>(raw)),()->{
   if(!Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_currencies WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE')",
     Boolean.class,a.cell(),a.facility(),currency)))throw BillingException.notConfigured("currency_not_configured");
   List<String> type=core.jdbc.queryForList("SELECT account_type FROM medicuria_operations.m19_ledger_accounts WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE'",
    String.class,a.cell(),a.facility(),category);
   if(type.isEmpty())throw BillingException.notConfigured("ledger_account_not_active");
   if(!"EXPENSE".equals(type.getFirst()))throw BillingException.bad("not_an_expense_account");
   if(billNo!=null&&Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_expenses WHERE cell_id=? AND facility_id=? AND lower(vendor_name)=lower(?) AND bill_number=?)",
     Boolean.class,a.cell(),a.facility(),vendor,billNo)))throw BillingException.conflict("duplicate_vendor_bill");
   UUID id=UUID.randomUUID();
   long voucher=core.nextNumber(a,"EXPENSE");
   core.jdbc.update("INSERT INTO medicuria_operations.m19_expenses(cell_id,facility_id,expense_id,voucher_number,vendor_name,bill_number,category_code,description,bill_date,due_date,net_minor,tax_minor,currency,created_by) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",a.cell(),a.facility(),id,voucher,vendor,billNo,category,description,
    billDate==null?null:Timestamp.from(billDate),dueDate==null?null:Timestamp.from(dueDate),net,t,currency,a.actor());
   core.event(c,"EXPENSE",id,"RECORDED",null,"DRAFT","m19.expense.recorded",Map.of("voucherNumber",voucher,"categoryCode",category,"totalMinor",net+t,"currency",currency));
   return Map.of("expense",row(a,id));
  });
 }

 /** POST expenses/{id}/approve: a second person approves; the recorder never approves their own bill. */
 public Map<String,Object> approve(Cmd c,UUID id,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:refund_approve");
  Body b=Body.of(raw==null?Map.of():raw,"expectedVersion");
  return core.command(c,BillingCore.fingerprint("expense.approve","id",id,"body",new TreeMap<>(raw==null?Map.of():raw)),()->{
   Map<String,Object> r=lock(a,id);
   expected(b,r);
   if(!"DRAFT".equals(r.get("status")))throw BillingException.conflict("invalid_state");
   if(a.actor().equals(r.get("created_by")))throw BillingException.denied("self_approval_refused");
   // Fault 3 (V512): the bill is recognised when approved (Dr expense / Cr SUPPLIER_PAYABLE 4011), unless the hospital turned
   // the accrual setting off; paying then settles the payable instead of posting the expense for the first time.
   UUID accrual=null;
   if(org.medicuria.operations.FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19","expense_accrual_on_approve")==1){
    long total=((Number)r.get("net_minor")).longValue()+((Number)r.get("tax_minor")).longValue();
    String currency=r.get("currency").toString().trim();
    accrual=core.post(a,"EXPENSE_ACCRUAL","EXPENSE",id,currency,null,
     List.of(new Line((String)r.get("category_code"),total,0),new Line(core.systemAccount(a,"SUPPLIER_PAYABLE"),0,total)));
   }
   core.jdbc.update("UPDATE medicuria_operations.m19_expenses SET status='APPROVED',approved_by=?,approved_at=clock_timestamp()," +
    "accrual_journal_id=?,accrued_by=CASE WHEN ? IS NULL THEN NULL ELSE ? END,accrued_at=CASE WHEN ? IS NULL THEN NULL ELSE clock_timestamp() END,version=version+1 WHERE cell_id=? AND facility_id=? AND expense_id=?",
    a.actor(),accrual,accrual,a.actor(),accrual,a.cell(),a.facility(),id);
   core.event(c,"EXPENSE",id,"APPROVED","DRAFT","APPROVED","m19.expense.approved",Map.of("voucherNumber",r.get("voucher_number")));
   return Map.of("expense",row(a,id));
  });
 }

 /** POST expenses/{id}/pay: Dr expense account, Cr the tender's ledger account; records who paid, when, how and the payment reference. */
 public Map<String,Object> pay(Cmd c,UUID id,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:cashier");
  Body b=Body.of(raw,"tenderCode","paymentRef","expectedVersion");
  String tender=b.code("tenderCode"),ref=b.text("paymentRef",160);
  return core.command(c,BillingCore.fingerprint("expense.pay","id",id,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> r=lock(a,id);
   expected(b,r);
   if(!"APPROVED".equals(r.get("status")))throw BillingException.conflict("not_approved");
   List<Map<String,Object>> tt=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_tender_types WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE'",a.cell(),a.facility(),tender);
   if(tt.isEmpty())throw BillingException.notConfigured("tender_not_configured");
   // A provider-confirmed tender (card gateway) is not a way to pay a supplier from here.
   if(Boolean.TRUE.equals(tt.getFirst().get("requires_gateway")))throw BillingException.conflict("expense_tender_needs_gateway");
   String tenderAccount=(String)tt.getFirst().get("ledger_account_code");
   if(!Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_ledger_accounts WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE')",Boolean.class,a.cell(),a.facility(),tenderAccount)))
    throw BillingException.notConfigured("ledger_account_not_active");
   boolean accrued=r.get("accrual_journal_id")!=null;
   String expenseAccount=(String)r.get("category_code");
   if(!Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_ledger_accounts WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE' AND account_type='EXPENSE')",Boolean.class,a.cell(),a.facility(),expenseAccount)))
    throw BillingException.notConfigured("ledger_account_not_active");
   long total=((Number)r.get("net_minor")).longValue()+((Number)r.get("tax_minor")).longValue();
   String currency=r.get("currency").toString().trim();
   // Accrued at approval: paying settles SUPPLIER_PAYABLE. Legacy (setting off, or approved before V512): post the expense now.
   UUID journal=accrued
    ?core.post(a,"EXPENSE_PAYMENT","EXPENSE",id,currency,null,List.of(new Line(core.systemAccount(a,"SUPPLIER_PAYABLE"),total,0),new Line(tenderAccount,0,total)))
    :core.post(a,"EXPENSE_PAYMENT","EXPENSE",id,currency,null,List.of(new Line(expenseAccount,total,0),new Line(tenderAccount,0,total)));
   core.jdbc.update("UPDATE medicuria_operations.m19_expenses SET status='PAID',paid_by=?,paid_at=clock_timestamp(),paid_tender_code=?,payment_ref=?,journal_id=?,version=version+1 "+
    "WHERE cell_id=? AND facility_id=? AND expense_id=?",a.actor(),tender,ref,journal,a.cell(),a.facility(),id);
   core.event(c,"EXPENSE",id,"PAID","APPROVED","PAID","m19.expense.paid",Map.of("voucherNumber",r.get("voucher_number"),"totalMinor",total,"currency",currency,"tender",tender,"journalId",journal.toString()));
   return Map.of("expense",row(a,id));
  });
 }
}
