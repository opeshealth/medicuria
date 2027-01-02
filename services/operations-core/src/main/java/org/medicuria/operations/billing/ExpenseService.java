package org.medicuria.operations.billing;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.operations.api.FacilitySettingValues;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.billing.BillingCore.Line;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Vendor bills and operating expenses (V506). DRAFT (recorded, m19:post) -> APPROVED (a different person, m19:refund_approve: the same money-out
 * approval as refunds) -> PAID (m19:cashier). A DRAFT may be REFUSED instead, with a reason, by that second person (V1410). Paying posts one balanced journal through {@link BillingCore#post}: Dr the EXPENSE account of the
 * bill for its total (net + tax), Cr the ledger account of the tender used. All reads and writes are scoped to the caller's cell and facility.
 * Above the hospital's limit for two signatures (the one of purchases, off as shipped) a first person signs and a different one approves.
 * The VAT of a bill (V1280) is the hospital's rate, exempt, or the bill's own where the hospital allows it; the rule used is stamped on the bill.
 */
@Service
public class ExpenseService {
 static final Set<String> STATUSES=Set.of("DRAFT","APPROVED","PAID","REFUSED"),VAT_MODES=Set.of("STANDARD","EXEMPT","CUSTOM");
 /** Governed M19 settings: the hospital's VAT rate in basis points, whether a bill may carry its own VAT, and which bills a cashier sees. */
 static final String VAT_RATE="expense_vat_rate_bp",CUSTOM_VAT="expense_allow_custom_vat",CASHIER_LIST="expense_cashier_can_list";
 /** The limit above which money leaving the hospital needs two signatures: one setting (M21) for purchases and supplier bills; 0 = off. */
 static final String TWO_SIGNATURES="two_signatures_above_minor";
 /** Another person than the one who recorded a bill signs, approves or refuses it (ships 1). */
 static final String BILL="supplier_bill_needs_second_person";
 /** 1 (shipped): the payer is another person than the one who recorded, signed or approved the bill. The database reads the same rule from its stamp on the bill (V1880). */
 static final String PAYER_SEPARATE="supplier_bill_payer_separate";
 private final BillingCore core;
 public ExpenseService(BillingCore core){this.core=core;}

 static final String SELECT="SELECT e.expense_id AS \"expenseId\",e.voucher_number AS \"voucherNumber\","+
  "COALESCE(e.bill_number,'EXP-'||e.voucher_number) AS \"billNumber\",e.bill_number AS \"vendorBillNumber\",e.vendor_name AS \"vendorName\","+
  "e.category_code AS \"categoryCode\","+LedgerAccountNames.shown("l.name")+" AS \"categoryName\",e.description,e.bill_date AS \"billDate\",e.due_date AS \"dueDate\","+
  "e.net_minor AS \"netMinor\",e.tax_minor AS \"taxMinor\",(e.net_minor+e.tax_minor) AS \"totalMinor\",e.vat_mode AS \"vatMode\",e.vat_rate_bp AS \"vatRateBp\",e.currency,e.status,e.version,"+
  "e.created_by AS \"createdBy\",e.created_at AS \"createdAt\",e.approved_by AS \"approvedBy\",e.approved_at AS \"approvedAt\","+
  "e.paid_by AS \"paidBy\",e.paid_at AS \"paidAt\",e.paid_tender_code AS \"paidTenderCode\",e.payment_ref AS \"paymentRef\",e.shift_id AS \"shiftId\",e.journal_id AS \"journalId\",e.accrual_journal_id AS \"accrualJournalId\",e.accrued_by AS \"accruedBy\",e.accrued_at AS \"accruedAt\","+
  "e.refused_by AS \"refusedBy\",e.refused_at AS \"refusedAt\",e.refusal_reason AS \"refusalReason\",sg.signer AS \"firstSignedBy\",sg.signed_at AS \"firstSignedAt\","+
  "(e.created_by=?) AS \"recordedByMe\" FROM medicuria_operations.m19_expenses e "+
  "LEFT JOIN medicuria_operations.m19_expense_signatures sg ON sg.cell_id=e.cell_id AND sg.facility_id=e.facility_id AND sg.expense_id=e.expense_id "+
  "LEFT JOIN medicuria_operations.m19_ledger_accounts l ON l.cell_id=e.cell_id AND l.facility_id=e.facility_id AND l.code=e.category_code ";

 static Map<String,Object> clean(Map<String,Object> r){
  Map<String,Object> m=new LinkedHashMap<>(r);
  if(m.get("currency")!=null)m.put("currency",m.get("currency").toString().trim());
  return m;
 }
 private Map<String,Object> row(OperationWorkflow.Actor a,UUID id){
  List<Map<String,Object>> r=core.jdbc.queryForList(SELECT+"WHERE e.cell_id=? AND e.facility_id=? AND e.expense_id=?",a.actor(),a.cell(),a.facility(),id);
  if(r.isEmpty())throw BillingException.notFound("not_found");
  return view(a,r.getFirst(),limit(core,a),core.oneMay(a,BILL),MoneyHands.may(core,a,MoneyHands.PAYER),core.oneMay(a,PAYER_SEPARATE));
 }
 /**
  * One bill as the caller sees it, with the steps the service will accept from them: a person who may sign, approve or refuse, not the one who
  * recorded the bill unless the hospital lets one person do both, and a person who may pay once it is approved. The screen offers only those steps; every command checks them again.
  */
 private static Map<String,Object> view(OperationWorkflow.Actor a,Map<String,Object> r,long limit,boolean oneMay,boolean picked,boolean payerMayBeSame){
  Map<String,Object> m=clean(r);
  boolean draft="DRAFT".equals(m.get("status")),decides=draft&&(oneMay||!Boolean.TRUE.equals(m.get("recordedByMe")))&&a.permissions().contains("m19:refund_approve");
  String stage=draft?stage(limit,((Number)m.get("totalMinor")).longValue(),m.get("firstSignedBy")):null;
  m.put("stage",stage);
  m.put("canSign",decides&&"FIRST_SIGNATURE".equals(stage));
  m.put("canApprove",decides&&!"FIRST_SIGNATURE".equals(stage)&&!a.actor().equals(m.get("firstSignedBy")));
  m.put("canRefuse",decides);
  m.put("ownDecisionAllowed",oneMay);
  // Paying: a person whose job the hospital picked (supplier_bill_payer), and not the one who recorded, signed or approved this bill while
  // supplier_bill_payer_separate is on. The reason a closed button shows is said, so the screen can say it too.
  boolean approved="APPROVED".equals(m.get("status"));
  boolean own=a.actor().equals(m.get("createdBy"))||a.actor().equals(m.get("approvedBy"))||a.actor().equals(m.get("firstSignedBy"));
  String closed=!approved?null:!picked?"NOT_PICKED":own&&!payerMayBeSame?"OWN_BILL":null;
  m.put("canPay",approved&&closed==null);
  m.put("payClosedReason",closed);
  // Cash leaves a drawer only: a person without the cashier's right pays by bank or mobile money.
  m.put("canPayCash",a.permissions().contains("m19:cashier"));
  return m;
 }
 /**
  * Which bills this person may read. The setting expense_cashier_can_list (ALL ships, OWN, NONE) narrows a cashier only; whoever approves bills or
  * billing configuration reads them all. Call inside the scoped transaction.
  */
 private String readScope(OperationWorkflow.Actor a){return readScope(core,a);}
 private static String readScope(BillingCore core,OperationWorkflow.Actor a){
  Set<String> p=a.permissions();
  if(!p.contains("m19:cashier")||p.contains("m19:refund_approve")||p.contains("m19:config_approve"))return "ALL";
  return String.valueOf(org.medicuria.operations.FacilitySettings.valueOrDefault(core.jdbc,a.cell(),a.facility(),"M19",CASHIER_LIST));
 }
 /** Whether this person may read this bill (a row of SELECT). Call inside the scoped transaction. */
 static boolean mayRead(BillingCore core,OperationWorkflow.Actor a,Map<String,Object> r){
  String scope=readScope(core,a);
  return "ALL".equals(scope)||("OWN".equals(scope)&&(Boolean.TRUE.equals(r.get("recordedByMe"))||a.actor().equals(r.get("paidBy"))));
 }
 /** The hospital's limit for two signatures, 0 while it asks for one only. Call inside the scoped transaction. */
 static long limit(BillingCore core,OperationWorkflow.Actor a){return FacilitySettingValues.number(core.jdbc,a.cell(),a.facility(),"M21",TWO_SIGNATURES);}
 /** What a recorded bill waits for, in the words the purchases use too: APPROVE (one is enough), FIRST_SIGNATURE or SECOND_SIGNATURE. */
 static String stage(long limit,long total,Object firstSigner){
  if(limit==0||total<=limit)return "APPROVE";
  return firstSigner==null?"FIRST_SIGNATURE":"SECOND_SIGNATURE";
 }
 private static long total(Map<String,Object> r){return ((Number)r.get("net_minor")).longValue()+((Number)r.get("tax_minor")).longValue();}
 private UUID firstSigner(OperationWorkflow.Actor a,UUID id){
  return core.jdbc.queryForList("SELECT signer FROM medicuria_operations.m19_expense_signatures WHERE cell_id=? AND facility_id=? AND expense_id=?",UUID.class,a.cell(),a.facility(),id)
   .stream().findFirst().orElse(null);
 }
 /** The bill, locked, when this person may decide it now: still a DRAFT, unchanged since it was read, and recorded by somebody else
  *  (or the hospital lets one person do both). */
 private Map<String,Object> undecided(OperationWorkflow.Actor a,UUID id,Body b){
  Map<String,Object> r=lock(a,id);
  expected(b,r);
  if(!"DRAFT".equals(r.get("status")))throw BillingException.conflict("invalid_state");
  core.alone(a,BILL,r.get("created_by"),"self_approval_refused");
  return r;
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

 /**
  * GET expenses: newest first, at most 200; {@code currency} is given only when every listed bill is in one currency. A cashier limited to OWN gets
  * the bills they recorded or paid; one limited to NONE is refused. {@code scope} says which of the three applied.
  */
 public Map<String,Object> list(OperationWorkflow.Actor a,String status,int limit){return list(a,status,0,limit);}
 /** One page; {@code status} may name several states with commas, so the bills still open can be read to the oldest. */
 public Map<String,Object> list(OperationWorkflow.Actor a,String status,int offset,int limit){
  a.require("m19:read");BillingService.page(offset,limit);
  String st=status==null||status.isBlank()?null:status;
  if(st!=null&&!STATUSES.containsAll(List.of(st.split(",",-1))))throw BillingException.bad("invalid_status");
  return core.scoped(a,()->{
   String scope=readScope(a);
   if("NONE".equals(scope))throw BillingException.denied("expense_list_not_allowed");
   UUID own="OWN".equals(scope)?a.actor():null;long signatures=limit(core,a);boolean one=core.oneMay(a,BILL),picked=MoneyHands.may(core,a,MoneyHands.PAYER),same=core.oneMay(a,PAYER_SEPARATE);
   List<Map<String,Object>> items=core.jdbc.queryForList(SELECT+"WHERE e.cell_id=? AND e.facility_id=? AND (?::text IS NULL OR e.status=ANY(string_to_array(?::text,','))) AND (?::uuid IS NULL OR e.created_by=?::uuid OR e.paid_by=?::uuid) "+
    "ORDER BY e.created_at DESC,e.voucher_number DESC LIMIT ? OFFSET ?",a.actor(),a.cell(),a.facility(),st,st,own,own,own,limit,offset).stream().map(r->view(a,r,signatures,one,picked,same)).toList();
   Set<String> cur=new TreeSet<>();for(Map<String,Object> i:items)cur.add(String.valueOf(i.get("currency")));
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("currency",cur.size()==1?cur.iterator().next():"");
   out.put("scope",scope);
   // Whether this person's job is one the hospital picked to pay supplier bills (supplier_bill_payer): the menu shows Expenses to a picked cashier.
   out.put("canPayBills",picked);
   out.put("items",items);
   return out;
  });
 }
 /** GET expenses/{id}: the same limit as the list, so a bill outside it answers as not found. */
 public Map<String,Object> detail(OperationWorkflow.Actor a,UUID id){
  a.require("m19:read");
  return core.scoped(a,()->readable(a,id));
 }
 private Map<String,Object> readable(OperationWorkflow.Actor a,UUID id){
  Map<String,Object> r=row(a,id);
  if(mayRead(core,a,r))return r;
  throw BillingException.notFound("not_found");
 }

 // ------------------------------------------------------------------ VAT of a bill (V1280)
 /** The VAT rule stamped on a bill: mode, the rate used (null when exempt, or when the bill states an amount without a rate) and the tax. */
 record Vat(String mode,Integer rateBp,long tax){}
 /** Tax of a net amount at a rate in basis points, rounded half up to the smallest unit (the rule of every M19 charge). */
 static long taxOf(long net,long rateBp){
  try{return Math.addExact(Math.multiplyExact(net,rateBp),5000L)/10000L;}catch(ArithmeticException e){throw BillingException.bad("amount_too_large");}
 }
 /**
  * The tax is always worked out here. STANDARD: the hospital's rate; EXEMPT: none; CUSTOM (only where the hospital allows it): the bill's own rate, or
  * the VAT amount printed on it. An amount sent with STANDARD, EXEMPT or a rate must equal the result, so nobody saves a figure the screen did not
  * show. Without a mode (an earlier screen) the amount says which one it is.
  */
 static Vat vat(String mode,Long sentTax,Integer sentRate,long net,int hospitalRate,boolean customAllowed){
  long standard=taxOf(net,hospitalRate);
  if(mode==null){
   if(sentRate!=null)throw BillingException.bad("invalid_vatMode");
   mode=sentTax==null||sentTax==0?"EXEMPT":sentTax==standard?"STANDARD":"CUSTOM";
  }
  if(!"CUSTOM".equals(mode)&&sentRate!=null)throw BillingException.bad("invalid_vatRateBp");
  Vat v=switch(mode){
   case "STANDARD"->new Vat(mode,hospitalRate,standard);
   case "EXEMPT"->new Vat(mode,null,0);
   default->{
    if(!customAllowed)throw BillingException.conflict("custom_vat_not_allowed");
    if(sentRate!=null)yield new Vat(mode,sentRate,taxOf(net,sentRate));
    if(sentTax==null)throw BillingException.bad("invalid_taxMinor");
    yield new Vat(mode,null,sentTax);
   }
  };
  if(sentTax!=null&&sentTax!=v.tax())throw BillingException.bad("invalid_taxMinor");
  return v;
 }

 /** POST expenses: records a DRAFT bill against an active EXPENSE account. */
 public Map<String,Object> record(Cmd c,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:post");
  Body b=Body.of(raw,"vendorName","billNumber","categoryCode","billDate","dueDate","description","netMinor","taxMinor","vatMode","vatRateBp","currency");
  String vendor=b.text("vendorName",160),billNo=b.optText("billNumber",60),category=b.code("categoryCode"),description=b.text("description",240),currency=b.currency("currency");
  Instant billDate=b.optInstant("billDate"),dueDate=b.optInstant("dueDate");
  long net=b.minor("netMinor");Long sentTax=b.optMinor("taxMinor");
  if(net<=0)throw BillingException.bad("invalid_netMinor");
  String vatMode=b.optText("vatMode",8);
  if(vatMode!=null&&!VAT_MODES.contains(vatMode))throw BillingException.bad("invalid_vatMode");
  Integer sentRate=raw.get("vatRateBp")==null?null:b.integer("vatRateBp",0,10000);
  if(billDate!=null&&dueDate!=null&&dueDate.isBefore(billDate))throw BillingException.bad("invalid_dueDate");
  return core.command(c,BillingCore.fingerprint("expense.record","body",new TreeMap<>(raw)),()->{
   // Owner decision 21 December 2026: the finance manager's New bill is a hospital setting (shipped 1, as drawn).
   if(org.medicuria.operations.FacilitySettings.financeManagerRightOff(core.jdbc,a,"finance_manager_may_create_bill"))throw BillingException.denied("finance_manager_bill_off");
   if(!Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_currencies WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE')",
     Boolean.class,a.cell(),a.facility(),currency)))throw BillingException.notConfigured("currency_not_configured");
   List<String> type=core.jdbc.queryForList("SELECT account_type FROM medicuria_operations.m19_ledger_accounts WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE'",
    String.class,a.cell(),a.facility(),category);
   if(type.isEmpty())throw BillingException.notConfigured("ledger_account_not_active");
   if(!"EXPENSE".equals(type.getFirst()))throw BillingException.bad("not_an_expense_account");
   // A refused bill was never owed, so the supplier's number may be recorded again, corrected.
   if(billNo!=null&&Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_expenses WHERE cell_id=? AND facility_id=? AND lower(vendor_name)=lower(?) AND bill_number=? AND status<>'REFUSED')",
     Boolean.class,a.cell(),a.facility(),vendor,billNo)))throw BillingException.conflict("duplicate_vendor_bill");
   int hospitalRate=(int)org.medicuria.operations.FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19",VAT_RATE);
   boolean customAllowed=org.medicuria.operations.FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19",CUSTOM_VAT)==1;
   Vat v=vat(vatMode,sentTax,sentRate,net,hospitalRate,customAllowed);
   UUID id=UUID.randomUUID();
   long voucher=core.nextNumber(a,"EXPENSE");
   core.jdbc.update("INSERT INTO medicuria_operations.m19_expenses(cell_id,facility_id,expense_id,voucher_number,vendor_name,bill_number,category_code,description,bill_date,due_date,net_minor,tax_minor,vat_mode,vat_rate_bp,custom_vat_allowed,currency,created_by) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",a.cell(),a.facility(),id,voucher,vendor,billNo,category,description,
    billDate==null?null:Timestamp.from(billDate),dueDate==null?null:Timestamp.from(dueDate),net,v.tax(),v.mode(),v.rateBp(),customAllowed,currency,a.actor());
   // The VAT rule used, above all a custom one, is part of the audit record of the bill.
   Map<String,Object> detail=new LinkedHashMap<>(Map.of("voucherNumber",voucher,"categoryCode",category,"totalMinor",net+v.tax(),"currency",currency,"taxMinor",v.tax(),"vatMode",v.mode()));
   if(v.rateBp()!=null)detail.put("vatRateBp",v.rateBp());
   core.event(c,"EXPENSE",id,"RECORDED",null,"DRAFT","m19.expense.recorded",detail);
   return Map.of("expense",row(a,id));
  });
 }

 /**
  * POST expenses/{id}/first-signature {expectedVersion?}: the first of two signatures on a bill above the hospital's limit, never by the person who
  * recorded it. A different person then approves. Refused when one approval is enough or when the bill is already signed.
  */
 public Map<String,Object> firstSignature(Cmd c,UUID id,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:refund_approve");
  Body b=Body.of(raw==null?Map.of():raw,"expectedVersion");
  return core.command(c,BillingCore.fingerprint("expense.sign","id",id,"body",new TreeMap<>(raw==null?Map.of():raw)),()->{
   Map<String,Object> r=undecided(a,id,b);
   long limit=limit(core,a),total=total(r);
   if("APPROVE".equals(stage(limit,total,null)))throw BillingException.conflict("second_signature_not_needed");
   if(firstSigner(a,id)!=null)throw BillingException.conflict("already_signed");
   core.jdbc.update("INSERT INTO medicuria_operations.m19_expense_signatures(cell_id,facility_id,expense_id,signer,amount_minor,threshold_minor) VALUES(?,?,?,?,?,?)",
    a.cell(),a.facility(),id,a.actor(),total,limit);
   core.event(c,"EXPENSE",id,"FIRST_SIGNATURE","DRAFT","DRAFT","m19.expense.first_signature",Map.of("voucherNumber",r.get("voucher_number"),"totalMinor",total,"limitMinor",limit));
   if(a.actor().equals(r.get("created_by")))core.decidedAlone(c,"EXPENSE",id,"DRAFT","FIRST_SIGNATURE");
   return Map.of("expense",row(a,id));
  });
 }

 /** POST expenses/{id}/refuse {reason, expectedVersion?}: a second person refuses the bill. Nothing is booked and nothing will be paid. */
 public Map<String,Object> refuse(Cmd c,UUID id,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:refund_approve");
  Body b=Body.of(raw==null?Map.of():raw,"reason","expectedVersion");
  String reason=b.optText("reason",240);
  if(reason==null)throw BillingException.bad("reason_required");
  return core.command(c,BillingCore.fingerprint("expense.refuse","id",id,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> r=undecided(a,id,b);
   core.jdbc.update("UPDATE medicuria_operations.m19_expenses SET status='REFUSED',refused_by=?,refused_at=clock_timestamp(),refusal_reason=?,version=version+1 WHERE cell_id=? AND facility_id=? AND expense_id=?",
    a.actor(),reason,a.cell(),a.facility(),id);
   core.event(c,"EXPENSE",id,"REFUSED","DRAFT","REFUSED","m19.expense.refused",Map.of("voucherNumber",r.get("voucher_number")));
   if(a.actor().equals(r.get("created_by")))core.decidedAlone(c,"EXPENSE",id,"REFUSED","REFUSED");
   AskerNotice.tell(core,c,r.get("created_by"),AskerNotice.Subject.EXPENSE,false,(String)r.get("vendor_name"),total(r),r.get("currency"),reason);
   return Map.of("expense",row(a,id));
  });
 }

 /**
  * POST expenses/{id}/approve: a second person approves; the recorder never approves their own bill. Above the hospital's limit for two signatures
  * another person must have signed first.
  */
 public Map<String,Object> approve(Cmd c,UUID id,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:refund_approve");
  Body b=Body.of(raw==null?Map.of():raw,"expectedVersion");
  return core.command(c,BillingCore.fingerprint("expense.approve","id",id,"body",new TreeMap<>(raw==null?Map.of():raw)),()->{
   Map<String,Object> r=undecided(a,id,b);
   UUID signer=firstSigner(a,id);
   String stage=stage(limit(core,a),total(r),signer);
   if("FIRST_SIGNATURE".equals(stage))throw BillingException.conflict("second_signature_required");
   if("SECOND_SIGNATURE".equals(stage)&&a.actor().equals(signer))throw BillingException.denied("same_person_cannot_sign_twice");
   // Fault 3 (V512): the bill is recognised when approved (Dr expense / Cr SUPPLIER_PAYABLE 4011), unless the hospital turned
   // the accrual setting off; paying then settles the payable instead of posting the expense for the first time.
   UUID accrual=null;
   if(org.medicuria.operations.FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19","expense_accrual_on_approve")==1){
    long total=total(r);
    String currency=r.get("currency").toString().trim();
    accrual=core.post(a,"EXPENSE_ACCRUAL","EXPENSE",id,currency,null,
     List.of(new Line((String)r.get("category_code"),total,0),new Line(core.systemAccount(a,"SUPPLIER_PAYABLE"),0,total)));
   }
   core.jdbc.update("UPDATE medicuria_operations.m19_expenses SET status='APPROVED',approved_by=?,approved_at=clock_timestamp()," +
    "accrual_journal_id=?,accrued_by=CASE WHEN ? IS NULL THEN NULL ELSE ? END,accrued_at=CASE WHEN ? IS NULL THEN NULL ELSE clock_timestamp() END,version=version+1 WHERE cell_id=? AND facility_id=? AND expense_id=?",
    a.actor(),accrual,accrual,a.actor(),accrual,a.cell(),a.facility(),id);
   core.event(c,"EXPENSE",id,"APPROVED","DRAFT","APPROVED","m19.expense.approved",Map.of("voucherNumber",r.get("voucher_number")));
   if(a.actor().equals(r.get("created_by")))core.decidedAlone(c,"EXPENSE",id,"APPROVED","APPROVED");
   AskerNotice.tell(core,c,r.get("created_by"),AskerNotice.Subject.EXPENSE,true,(String)r.get("vendor_name"),total(r),r.get("currency"),null);
   return Map.of("expense",row(a,id));
  });
 }

 /**
  * POST expenses/{id}/pay: Dr expense account, Cr the tender's ledger account; records who paid, when, how and the payment reference. A bill paid in
  * cash is paid from the payer's own open shift, never with more than its drawer holds. The payer holds one of the jobs the hospital picked
  * (supplier_bill_payer) and, while supplier_bill_payer_separate is on, is not the person who recorded, signed or approved the bill (V1880).
  */
 public Map<String,Object> pay(Cmd c,UUID id,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:read");
  Body b=Body.of(raw,"tenderCode","paymentRef","expectedVersion");
  String tender=b.code("tenderCode"),ref=b.text("paymentRef",160);
  return core.command(c,BillingCore.fingerprint("expense.pay","id",id,"body",new TreeMap<>(raw)),()->{
   Map<String,Object> r=lock(a,id);
   expected(b,r);
   MoneyHands.require(core,a,MoneyHands.PAYER);
   if(!"APPROVED".equals(r.get("status")))throw BillingException.conflict("not_approved");
   if(!core.oneMay(a,PAYER_SEPARATE)&&(a.actor().equals(r.get("created_by"))||a.actor().equals(r.get("approved_by"))||Boolean.TRUE.equals(core.jdbc.queryForObject(
     "SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_expense_signatures WHERE cell_id=? AND facility_id=? AND expense_id=? AND signer=?)",Boolean.class,a.cell(),a.facility(),id,a.actor()))))
    throw BillingException.denied("payer_recorded_or_approved");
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
   // Cash leaves the payer's own open drawer, which must hold it; the expected cash of that shift falls by the same amount (V1326).
   UUID shift="CASH".equals(tt.getFirst().get("kind"))?CashDrawer.takeOut(core,a,currency,total):null;
   // Accrued at approval: paying settles SUPPLIER_PAYABLE. Legacy (setting off, or approved before V512): post the expense now.
   UUID journal=accrued
    ?core.post(a,"EXPENSE_PAYMENT","EXPENSE",id,currency,null,List.of(new Line(core.systemAccount(a,"SUPPLIER_PAYABLE"),total,0),new Line(tenderAccount,0,total)))
    :core.post(a,"EXPENSE_PAYMENT","EXPENSE",id,currency,null,List.of(new Line(expenseAccount,total,0),new Line(tenderAccount,0,total)));
   core.jdbc.update("UPDATE medicuria_operations.m19_expenses SET status='PAID',paid_by=?,paid_at=clock_timestamp(),paid_tender_code=?,payment_ref=?,journal_id=?,shift_id=?,version=version+1 "+
    "WHERE cell_id=? AND facility_id=? AND expense_id=?",a.actor(),tender,ref,journal,shift,a.cell(),a.facility(),id);
   core.event(c,"EXPENSE",id,"PAID","APPROVED","PAID","m19.expense.paid",Map.of("voucherNumber",r.get("voucher_number"),"totalMinor",total,"currency",currency,"tender",tender,"journalId",journal.toString()));
   return Map.of("expense",row(a,id));
  });
 }
}
